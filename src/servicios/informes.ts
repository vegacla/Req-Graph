// Informes: cada uno se arma como un modelo de datos (JSON) desde la base y una plantilla lo presenta en Markdown, HTML
// o PDF. El CSV es un volcado de datos y no pasa por plantilla. Ver docs/Modelo de datos.md, sección 6.

import { mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { resumenAtributos } from "../dominio/atributos.ts";
import { diferencias, type EntradaDiff } from "../dominio/consultas.ts";
import type { Grafo } from "../dominio/grafo.ts";
import type { DecisionIncorporada, Nodo, Nota } from "../dominio/modelo.ts";
import { avisos, textoDecision } from "../dominio/propuesta.ts";
import { comoMarkdown, comoTexto, type ParaTexto } from "../dominio/enlaces.ts";
import { htmlAPdf } from "../plantillas/pdf.ts";
import { aHtml, aMarkdown, leerPlantilla, type NombrePlantilla } from "../plantillas/render.ts";
import { fechaHoy, home, nombreSeguro, relativo, rutaLibre } from "../workspace/workspace.ts";
import type { Proyecto } from "./proyecto.ts";

const dia = (iso: string) => iso.slice(0, 10);

const distribucionTexto = (d: { clave: string; valores: { valor: string; cantidad: number }[] }[]) =>
  d.map((x) => ({ clave: x.clave, lista: x.valores.map((v) => `${v.valor} (${v.cantidad})`).join(", ") }));

/** Un valor de campo como texto: las listas con «; » y los mapas como clave=valor. */
function texto(v: unknown): string {
  if (Array.isArray(v)) return v.map(texto).join("; ");
  if (v && typeof v === "object") return Object.entries(v).map(([k, x]) => `${k}=${texto(x)}`).join(", ");
  return v === null || v === undefined ? "" : String(v);
}

/** La nota de un changeset para una plantilla: siempre un objeto, con marcas para las secciones que traen algo. */
const notaModelo = (n: Nota | null | undefined, enlazar: Enlazador) => ({
  resumen: enlazar(n?.resumen ?? ""),
  hayCriterios: !!n?.criterios.length,
  criterios: (n?.criterios ?? []).map(enlazar),
  hayPendientes: !!n?.pendientes.length,
  pendientes: (n?.pendientes ?? []).map(enlazar),
});

/** Cada referencia que nombra un texto («13.20») se vuelve un enlace con el texto original. */
type Enlazador = (texto: string) => string;
const buscador = (p: Proyecto) => {
  const m = new Map<string, ParaTexto>(p.referencias().map((r) => [String(r.id), r]));
  return (clave: string) => m.get(clave);
};
function enlazador(p: Proyecto): Enlazador {
  const buscar = buscador(p);
  return (t) => comoMarkdown(t, buscar);
}

const rutaDe = (p: Proyecto) => {
  const m = new Map(p.fuentes().map((f) => [f.id, f]));
  return (id: number | null) => (id === null ? null : (m.get(id)?.ruta ?? null));
};

const decision = (d: DecisionIncorporada, enlazar: Enlazador) => ({
  pregunta: d.pregunta,
  propuesta: d.propuesta,
  textoPregunta: enlazar(d.textoPregunta ?? ""),
  opcion: d.opcion ? { id: d.opcion.id, texto: enlazar(d.opcion.texto) } : null,
  comentario: d.comentario ? enlazar(d.comentario) : null,
  autor: d.autor,
});

const rutaNodo = (g: Grafo, id: string) => g.ruta(id).map((n) => n.titulo).join(" › ");

function atributosNodo(n: Nodo) {
  return Object.entries(n.atributos).map(([clave, valor]) => ({ clave, valor: String(valor) }));
}

// ---------------------------------------------------------------- modelos

const TITULO_GRUPO = { creado: "Nuevos", restaurado: "Restaurados", modificado: "Modificados", eliminado: "Eliminados" } as const;

/** Qué cambió entre dos momentos, y por qué: cada changeset con su fuente y las decisiones que incorporó. */
export function modeloInformeCambios(p: Proyecto, desde: string, hasta = "actual", titulo = "") {
  const a = p.grafoEn(desde);
  const b = p.grafoEn(hasta);
  const d = diferencias(a.grafo, b.grafo);
  const fuente = rutaDe(p);
  const enlazar = enlazador(p);
  const cuenta = (t: EntradaDiff["tipo"]) => d.filter((x) => x.tipo === t).length;
  const grupos = (Object.keys(TITULO_GRUPO) as (keyof typeof TITULO_GRUPO)[])
    .map((t) => {
      const items = d
        .filter((x) => x.tipo === t)
        .map((x) => ({
          id: x.id,
          titulo: x.titulo,
          tipo: x.nodoTipo,
          ruta: rutaNodo(b.grafo.get(x.id) ? b.grafo : a.grafo, x.id),
          movido: x.movido ? { desde: x.movido.desde ?? "raíz", hacia: x.movido.hacia ?? "raíz" } : null,
          campos: x.campos.map((c) => ({ campo: c.campo, antes: texto(c.antes) || "—", despues: texto(c.despues) || "—" })),
          historial: p
            .historial(x.id)
            .filter((h) => h.changeset > a.momento.changeset && h.changeset <= b.momento.changeset)
            .map((h) => ({ fecha: dia(h.fecha), changeset: h.changeset, motivo: h.motivo, razon: h.razon })),
        }));
      return { clave: t, titulo: TITULO_GRUPO[t], cantidad: items.length, items };
    })
    .filter((g) => g.cantidad > 0);
  const changesets = p
    .changesets()
    .filter((c) => c.id > a.momento.changeset && c.id <= b.momento.changeset)
    .map((c) => ({ id: c.id, fecha: dia(c.fecha), motivo: enlazar(c.motivo), nota: notaModelo(c.nota, enlazar), origen: c.origen, fuente: fuente(c.fuente), propuesta: c.propuesta, autor: c.autor, decisiones: p.decisionesDe(c.id).map((x) => decision(x, enlazar)) }));
  return {
    titulo: titulo || (p.titulo ? `Cambios de alcance — ${p.titulo}` : "Informe de cambios de alcance"),
    proyecto: { nombre: p.titulo },
    desde: a.momento,
    hasta: b.momento,
    resumen: { creados: cuenta("creado"), restaurados: cuenta("restaurado"), modificados: cuenta("modificado"), eliminados: cuenta("eliminado") },
    hayCambios: d.length > 0,
    grupos,
    hayChangesets: changesets.length > 0,
    changesets,
  };
}

/** El alcance completo con descripciones, criterios, atributos y fuentes, y los totales de atributos. */
export function modeloEspecificacion(p: Proyecto, at?: string, titulo = "") {
  const { grafo, momento } = p.grafoEn(at);
  const refs = new Map(p.referencias().map((r) => [r.id, r]));
  const nodos: object[] = [];
  const recorrer = (n: Nodo, prof: number) => {
    nodos.push({
      h: "#".repeat(Math.min(prof + 2, 6)),
      id: n.id,
      titulo: n.titulo,
      tipo: n.tipo,
      estado: n.estado,
      meta: [n.tipo, n.estado, ...n.etiquetas.map((e) => `#${e}`)].join(" · "),
      descripcion: n.descripcion,
      criterios: n.criterios,
      hayCriterios: n.criterios.length > 0,
      hayAtributos: Object.keys(n.atributos).length > 0,
      hayFuentes: n.fuentes.length > 0,
      atributos: atributosNodo(n),
      fuentes: n.fuentes.map((id) => ({ ref: refs.get(id)?.ref ?? `ref ${id}`, ruta: refs.get(id)?.ruta ?? "", cita: refs.get(id)?.cita ?? "" })),
    });
    for (const h of grafo.hijos(n.id)) recorrer(h, prof + 1);
  };
  for (const r of grafo.raices()) recorrer(r, 0);
  const { totales, distribucion } = resumenAtributos(grafo);
  return {
    titulo: titulo || (p.titulo ? `Especificación — ${p.titulo}` : "Especificación de requerimientos"),
    proyecto: { nombre: p.titulo },
    momento,
    nodos,
    hayTotales: totales.length + distribucion.length > 0,
    totales,
    distribucion: distribucionTexto(distribucion),
  };
}

/** De qué fuente salió cada nodo, agrupado por documento, y qué nodos no tienen fuente. */
export function modeloTrazabilidad(p: Proyecto, at?: string, titulo = "") {
  const { grafo, momento } = p.grafoEn(at);
  const registradas = new Map(p.fuentes().map((f) => [f.id, f]));
  const refs = new Map(p.referencias().map((r) => [r.id, r]));
  const porFuente = new Map<number, { ruta: string; tipo: string; sha256: string; nodos: object[] }>();
  const sinFuente: { id: string; titulo: string }[] = [];
  for (const n of grafo.vivos()) {
    if (!n.fuentes.length) sinFuente.push({ id: n.id, titulo: n.titulo });
    for (const id of n.fuentes) {
      const f = refs.get(id);
      if (!f) continue;
      const r = registradas.get(f.fuente);
      const g = porFuente.get(f.fuente) ?? porFuente.set(f.fuente, { ruta: r?.ruta ?? `fuente ${f.fuente}`, tipo: r?.tipo ?? "", sha256: r?.sha256 ?? "", nodos: [] }).get(f.fuente)!;
      g.nodos.push({ id: n.id, titulo: n.titulo, ref: f.ref, cita: f.cita });
    }
  }
  const total = grafo.vivos().length;
  return {
    titulo: titulo || (p.titulo ? `Trazabilidad — ${p.titulo}` : "Trazabilidad de requerimientos"),
    proyecto: { nombre: p.titulo },
    momento,
    resumen: { total, conFuente: total - sinFuente.length, sinFuente: sinFuente.length, porcentaje: total ? Math.round(((total - sinFuente.length) / total) * 100) : 100 },
    fuentes: [...porFuente.values()],
    haySinFuente: sinFuente.length > 0,
    sinFuente,
  };
}

/** Una propuesta: qué cambia, qué falta decidir y qué avisó el detector. */
export function modeloPropuesta(p: Proyecto, ref: string) {
  const pr = p.buscarPropuesta(ref);
  if (!pr) throw new Error(`no existe la propuesta ${ref}`);
  const rev = pr.estado === "pendiente" ? p.revisar(pr) : null;
  const enlazar = enlazador(p);
  const preguntas = p.vistaPreguntas(pr).map((v) => ({
    id: v.pregunta.id,
    texto: enlazar(v.pregunta.texto),
    contexto: enlazar(v.pregunta.contexto ?? ""),
    estado: v.estado,
    asignadaA: v.asignadaA,
    opciones: (v.pregunta.opciones ?? []).map((o) => ({ id: o.id, texto: enlazar(o.texto) })),
    decision: v.decision ? enlazar(textoDecision(v.pregunta, v.decision)) : "",
    respuestasCliente: v.respuestasCliente.map((r) => enlazar(textoDecision(v.pregunta, r))),
    comentarios: v.comentarios.map((c) => ({ autor: c.autor ?? c.rol, texto: enlazar(c.texto ?? "") })),
  }));
  return {
    titulo: `Propuesta ${pr.id} — ${pr.changeset.motivo}`,
    proyecto: { nombre: p.titulo },
    id: pr.id,
    estado: pr.estado,
    fase: pr.estado === "pendiente" ? p.fase(pr) : "",
    motivo: enlazar(pr.changeset.motivo),
    nota: notaModelo(pr.changeset.nota, enlazar),
    origen: pr.changeset.origen ?? "",
    fuente: pr.changeset.fuente ?? "",
    autor: pr.changeset.autor ?? "",
    creada: dia(pr.creada),
    cantidadOps: (pr.changeset.ops ?? []).length,
    hayPreguntas: preguntas.length > 0,
    preguntas,
    hayCambios: !!rev,
    cambios: rev ? rev.cambios.map((c) => ({ accion: c.accion, id: c.id, titulo: c.titulo, detalle: c.detalle })) : [],
    hayErrores: !!rev && rev.errores.length > 0,
    errores: rev ? rev.errores.map((e) => ({ mensaje: e.mensaje })) : [],
    hayAvisos: !!rev && avisos(rev, pr.triage).some((a) => a.veredicto !== "distintos"),
    avisos: rev ? avisos(rev, pr.triage).filter((a) => a.veredicto !== "distintos").map((a) => ({ mensaje: a.mensaje, veredicto: a.veredicto ?? "sin clasificar", nota: a.nota ?? "" })) : [],
  };
}

/** El alcance firmado (una baseline), lo que creció desde entonces y los totales de atributos. */
export function modeloAlcanceBaseline(p: Proyecto, nombre: string, titulo = "") {
  const baseline = p.baselines().find((b) => b.nombre === nombre);
  if (!baseline) throw new Error(`no existe la baseline "${nombre}". Baselines: ${p.baselines().map((b) => b.nombre).join(", ") || "ninguna"}`);
  const cambios = modeloInformeCambios(p, nombre, "actual", titulo || `Alcance ${nombre}${p.titulo ? ` — ${p.titulo}` : ""}`);
  const base = p.grafoEn(nombre).grafo;
  const actual = p.grafoEn("actual").grafo;
  const cuenta = (g: Grafo) => ({ modulos: g.vivos().filter((n) => n.tipo === "modulo").length, tareas: g.vivos().filter((n) => n.tipo === "tarea").length });
  const cb = cuenta(base);
  const ca = cuenta(actual);
  const rb = resumenAtributos(base);
  const ra = resumenAtributos(actual);
  return {
    ...cambios,
    baseline: { nombre: baseline.nombre, changeset: baseline.changeset, fecha: dia(baseline.fecha), descripcion: baseline.descripcion ?? "" },
    conteo: { base: cb, actual: ca, deltaModulos: ca.modulos - cb.modulos, deltaTareas: ca.tareas - cb.tareas },
    hayTotales: ra.totales.length + ra.distribucion.length > 0,
    totales: ra.totales.map((t) => ({ ...t, base: rb.totales.find((x) => x.clave === t.clave)?.suma ?? 0, delta: t.suma - (rb.totales.find((x) => x.clave === t.clave)?.suma ?? 0) })),
    distribucion: distribucionTexto(ra.distribucion),
  };
}

// ---------------------------------------------------------------- CSV

const csvCelda = (v: unknown): string => {
  const s = texto(v);
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV de los nodos vivos (o todos con `incluirEliminados`). */
export function csvNodos(p: Proyecto, at?: string, incluirEliminados = false): string {
  const { grafo } = p.grafoEn(at);
  const refs = new Map(p.referencias().map((r) => [r.id, r]));
  const cab = ["id", "tipo", "titulo", "padre", "ruta", "estado", "etiquetas", "atributos", "fuentes", "descripcion", "criterios", "eliminado", "version", "creado", "modificado"];
  const filas: string[] = [cab.join(",")];
  const recorrer = (id: string | null) => {
    for (const n of grafo.hijos(id, incluirEliminados)) {
      filas.push(
        [
          n.id,
          n.tipo,
          n.titulo,
          n.padre ?? "",
          grafo.ruta(n.id).map((x) => x.titulo).join(" > "),
          n.estado,
          n.etiquetas,
          n.atributos,
          n.fuentes.map((id) => `${refs.get(id)?.ref ?? id} (${refs.get(id)?.ruta ?? ""})`),
          n.descripcion,
          n.criterios,
          n.eliminado ? "si" : "no",
          n.version,
          n.creado,
          n.modificado,
        ]
          .map(csvCelda)
          .join(","),
      );
      recorrer(n.id);
    }
  };
  recorrer(null);
  return "﻿" + filas.join("\r\n") + "\r\n"; // BOM para que Excel respete UTF-8
}

// ---------------------------------------------------------------- generación de archivos

export type QueInforme = "informe" | "spec" | "trazabilidad" | "propuesta" | "alcance" | "csv";
export type FormatoSalida = "md" | "html" | "pdf";

export interface PedidoInforme {
  que: QueInforme;
  desde?: string;
  hasta?: string;
  at?: string;
  id?: string; // propuesta
  baseline?: string; // alcance
  eliminados?: boolean; // csv
  plantilla?: string; // nombre o ruta de un .md; por defecto, la incluida
  formatos?: FormatoSalida[]; // por defecto, solo Markdown
}

export interface Archivo {
  formato: FormatoSalida | "csv";
  ruta: string; // relativa al proyecto
  absoluta: string;
}

const PLANTILLA_DE: Record<Exclude<QueInforme, "csv">, NombrePlantilla> = {
  informe: "informe-cambios",
  spec: "especificacion",
  trazabilidad: "trazabilidad",
  propuesta: "propuesta",
  alcance: "alcance-baseline",
};
const CARPETA_DE: Record<QueInforme, string> = { informe: "informes", alcance: "informes", propuesta: "informes", spec: "specs", trazabilidad: "specs", csv: "csv" };

function modeloDe(p: Proyecto, pedido: PedidoInforme) {
  switch (pedido.que) {
    case "informe":
      if (!pedido.desde) throw new Error("uso: req exportar informe --desde BASELINE|cs:N|fecha [--hasta M]");
      return modeloInformeCambios(p, pedido.desde, pedido.hasta ?? "actual");
    case "spec":
      return modeloEspecificacion(p, pedido.at);
    case "trazabilidad":
      return modeloTrazabilidad(p, pedido.at);
    case "propuesta":
      if (!pedido.id) throw new Error("uso: req exportar propuesta ID");
      return modeloPropuesta(p, pedido.id);
    case "alcance":
      if (!pedido.baseline) throw new Error("uso: req exportar alcance BASELINE");
      return modeloAlcanceBaseline(p, pedido.baseline);
    default:
      throw new Error(`no se puede exportar "${pedido.que}"`);
  }
}

const nombreBase = (pedido: PedidoInforme) => {
  const s = nombreSeguro;
  switch (pedido.que) {
    case "informe": return `${fechaHoy()}-${s(pedido.desde ?? "")}-a-${s(pedido.hasta ?? "actual")}`;
    case "spec": return `${fechaHoy()}-spec-${s(pedido.at ?? "actual")}`;
    case "trazabilidad": return `${fechaHoy()}-trazabilidad-${s(pedido.at ?? "actual")}`;
    case "propuesta": return `${fechaHoy()}-propuesta-${s(pedido.id ?? "")}`;
    case "alcance": return `${fechaHoy()}-alcance-${s(pedido.baseline ?? "")}`;
    default: return `${fechaHoy()}-nodos-${s(pedido.at ?? "actual")}`;
  }
};

/** Dibuja un informe como Markdown (sin escribir nada). */
export function markdownDe(p: Proyecto, pedido: PedidoInforme): string {
  if (pedido.que === "csv") throw new Error("el CSV no usa plantilla");
  const dir = p.dir;
  const carpetas = dir ? [join(dir, "plantillas"), join(home(), "plantillas")] : [join(home(), "plantillas")];
  const { texto: plantilla } = leerPlantilla(pedido.plantilla ?? PLANTILLA_DE[pedido.que], carpetas);
  return aMarkdown(plantilla, modeloDe(p, pedido));
}

/** Genera el informe y lo guarda en exports/ del proyecto, en los formatos pedidos. */
export async function generar(p: Proyecto, pedido: PedidoInforme): Promise<Archivo[]> {
  const dir = p.dir;
  if (!dir) throw new Error("exportar: el proyecto no está en una carpeta");
  const destino = join(dir, "exports", CARPETA_DE[pedido.que]);
  mkdirSync(destino, { recursive: true });
  const archivos: Archivo[] = [];
  const guardar = (formato: Archivo["formato"], ruta: string) => archivos.push({ formato, ruta: relativo(dir, ruta), absoluta: ruta });

  if (pedido.que === "csv") {
    const ruta = rutaLibre(destino, `${nombreBase(pedido)}.csv`);
    writeFileSync(ruta, csvNodos(p, pedido.at, !!pedido.eliminados), "utf8");
    guardar("csv", ruta);
    return archivos;
  }

  const formatos = new Set(pedido.formatos?.length ? pedido.formatos : ["md"]);
  const markdown = markdownDe(p, pedido);
  const titulo = (markdown.match(/^#\s+(.+)$/m)?.[1] ?? nombreBase(pedido)).trim();
  const md = rutaLibre(destino, `${nombreBase(pedido)}.md`);
  const raiz = join(destino, basename(md, extname(md)));
  if (formatos.has("md")) {
    writeFileSync(md, markdown, "utf8");
    guardar("md", md);
  }
  if (formatos.has("html") || formatos.has("pdf")) {
    const html = `${raiz}.html`;
    writeFileSync(html, aHtml(markdown, titulo), "utf8");
    guardar("html", html);
    if (formatos.has("pdf")) {
      const pdf = `${raiz}.pdf`;
      await htmlAPdf(html, pdf);
      guardar("pdf", pdf);
    }
  }
  return archivos;
}
