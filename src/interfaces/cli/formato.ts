// Salida de texto compacta (pensada para que un LLM la lea con pocos tokens).

import type { Resultado } from "../../dominio/changeset.ts";
import type { EntradaDiff, EntradaHistorial, ResultadoBusqueda } from "../../dominio/consultas.ts";
import type { Grafo } from "../../dominio/grafo.ts";
import type { Baseline, Changeset, Nodo, ReferenciaVista } from "../../dominio/modelo.ts";

const ESTADO_DEFECTO = "propuesto";

function corto(v: unknown, max = 70): string {
  if (v === undefined || v === null) return "∅";
  if (Array.isArray(v)) return v.length ? `[${v.map((x) => corto(x, 30)).join("; ")}]` : "[]";
  const s = String(v).replace(/\s+/g, " ");
  return s.length > max ? JSON.stringify(s.slice(0, max - 1) + "…") : JSON.stringify(s);
}

export function fechaCorta(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

function etiquetaNodo(n: Nodo): string {
  const extras: string[] = [];
  if (n.estado && n.estado !== ESTADO_DEFECTO) extras.push(n.estado);
  if (n.etiquetas.length) extras.push(n.etiquetas.map((e) => `#${e}`).join(" "));
  return `${n.id}  ${n.titulo}${extras.length ? `  [${extras.join(" · ")}]` : ""}`;
}

export interface OpcionesArbol {
  raiz?: string;
  profundidad?: number;
  incluirEliminados?: boolean;
  diff?: Map<string, EntradaDiff>;
}

export function arbol(g: Grafo, o: OpcionesArbol = {}): string {
  const lineas: string[] = [];
  const maxProf = o.profundidad ?? Infinity;
  const marca = (n: Nodo): string => {
    const d = o.diff?.get(n.id);
    if (!d) return o.diff ? "  " : "";
    if (d.tipo === "creado" || d.tipo === "restaurado") return "+ ";
    if (d.tipo === "eliminado") return "✗ ";
    return d.movido && !d.campos.length ? "↷ " : "~ ";
  };
  const visitar = (n: Nodo, prof: number) => {
    const sufijo = n.eliminado ? "  (eliminado)" : "";
    lineas.push(`${marca(n)}${"  ".repeat(prof)}${etiquetaNodo(n)}${sufijo}`);
    const hijos = g
      .hijos(n.id, true)
      .filter((h) => !h.eliminado || o.incluirEliminados || o.diff?.get(h.id)?.tipo === "eliminado");
    if (prof + 1 >= maxProf && hijos.length) {
      const total = g.descendientes(n.id, o.incluirEliminados).length;
      lineas.push(`${o.diff ? "  " : ""}${"  ".repeat(prof + 1)}… ${total} nodos más (usa --root ${n.id})`);
      return;
    }
    for (const h of hijos) visitar(h, prof + 1);
  };
  if (o.raiz) {
    const n = g.get(o.raiz);
    if (!n) return `no existe ${o.raiz}`;
    visitar(n, 0);
  } else {
    for (const r of g.raices(true)) {
      if (!r.eliminado || o.incluirEliminados || o.diff?.get(r.id)?.tipo === "eliminado") visitar(r, 0);
    }
  }
  if (!lineas.length) return "(grafo vacío)";
  return lineas.join("\n");
}

export function resumenGrafo(g: Grafo): string {
  const vivos = g.vivos();
  const m = vivos.filter((n) => n.tipo === "modulo").length;
  const eliminados = g.nodos.size - vivos.length;
  return `${m} módulos · ${vivos.length - m} tareas · ${eliminados} eliminados`;
}

export function detalle(g: Grafo, n: Nodo, cs: (id: number) => Changeset | null, refPorId: (id: number) => ReferenciaVista | undefined = () => undefined): string {
  const l: string[] = [];
  l.push(`${n.id} · ${n.tipo} · v${n.version} · estado: ${n.estado}${n.eliminado ? " · ELIMINADO" : ""}`);
  l.push(n.titulo);
  const ruta = g.ruta(n.id);
  l.push(`Ruta: ${ruta.length ? ruta.map((r) => `${r.id} ${r.titulo}`).join(" › ") : "(raíz)"}`);
  if (n.descripcion) l.push("Descripción:", ...n.descripcion.split("\n").map((x) => `  ${x}`));
  if (n.criterios.length) l.push("Criterios de aceptación:", ...n.criterios.map((c) => `  - ${c}`));
  if (n.etiquetas.length) l.push(`Etiquetas: ${n.etiquetas.join(", ")}`);
  const atributos = Object.entries(n.atributos);
  if (atributos.length) l.push(`Atributos: ${atributos.map(([k, v]) => `${k}=${v}`).join(", ")}`);
  if (n.fuentes.length) {
    l.push("Fuentes:");
    for (const id of n.fuentes) {
      const r = refPorId(id);
      l.push(r ? `  ${r.ref}  [${r.ruta}:${r.desde === r.hasta ? r.desde : `${r.desde}-${r.hasta}`}]  «${r.cita}»` : `  referencia ${id}`);
    }
  }
  if (n.tipo === "modulo") {
    const hijos = g.hijos(n.id);
    const elim = g.hijos(n.id, true).length - hijos.length;
    l.push(`Hijos (${hijos.length}${elim ? `, +${elim} eliminados` : ""}):`);
    for (const h of hijos) l.push(`  ${h.tipo === "modulo" ? "▸" : "·"} ${etiquetaNodo(h)}`);
  }
  const c1 = cs(n.creadoEn);
  const c2 = cs(n.modificadoEn);
  l.push(`Creado ${fechaCorta(n.creado)} (#${n.creadoEn}${c1 ? `: ${c1.motivo}` : ""})`);
  if (n.version > 1) l.push(`Modificado ${fechaCorta(n.modificado)} (#${n.modificadoEn}${c2 ? `: ${c2.motivo}` : ""})`);
  return l.join("\n");
}

export function historialTexto(id: string, h: EntradaHistorial[]): string {
  if (!h.length) return `no hay historial para ${id}`;
  const l: string[] = [];
  for (const e of h) {
    l.push(
      `v${e.version}  ${fechaCorta(e.fecha)}  #${e.changeset}  ${e.op.padEnd(9)} ${JSON.stringify(e.motivo)}${e.origen ? `  [${e.origen}]` : ""}${e.autor ? `  (${e.autor})` : ""}`,
    );
    if (e.razon) l.push(`      razón: ${e.razon}`);
    if (e.cascadaDesde) l.push(`      en cascada desde ${e.cascadaDesde}`);
    if (e.fuente) l.push(`      fuente: ${e.fuente}`);
    if (e.nota?.resumen) l.push(`      resumen: ${e.nota.resumen}`);
    for (const c of e.nota?.criterios ?? []) l.push(`      criterio: ${c}`);
    for (const c of e.nota?.pendientes ?? []) l.push(`      pendiente: ${c}`);
    for (const d of e.decisiones) {
      const elegida = d.opcion ? `${d.opcion.id}) ${d.opcion.texto}` : "";
      l.push(`      decisión ${d.pregunta} (${d.propuesta}): ${[elegida, d.comentario].filter(Boolean).join(" — ")}${d.autor ? ` (${d.autor})` : ""}`);
    }
    for (const c of e.cambios) {
      if (c.campo === "eliminado") continue;
      l.push(e.op === "crear" ? `      ${c.campo}: ${corto(c.despues)}` : `      ${c.campo}: ${corto(c.antes)} → ${corto(c.despues)}`);
    }
  }
  return l.join("\n");
}

export function busquedaTexto(r: ResultadoBusqueda[]): string {
  if (!r.length) return "sin resultados";
  return r
    .map(
      (x) =>
        `${x.nodo.id}  ${x.nodo.titulo}  (${x.nodo.tipo}${x.nodo.eliminado ? ", ELIMINADO" : ""})  en ${
          x.ruta.length ? x.ruta.map((n) => n.id).join(" › ") : "raíz"
        }`,
    )
    .join("\n");
}

export function diffTexto(desde: string, hasta: string, d: EntradaDiff[]): string {
  const cuenta = (t: string) => d.filter((x) => x.tipo === t).length;
  const l = [
    `Diferencias ${desde} → ${hasta}: ${cuenta("creado")} creados, ${cuenta("restaurado")} restaurados, ${cuenta("modificado")} modificados, ${cuenta("eliminado")} eliminados`,
  ];
  for (const x of d) {
    const s = { creado: "+", restaurado: "+", modificado: "~", eliminado: "-" }[x.tipo];
    let linea = `${s} ${x.id}  ${x.titulo}  (${x.nodoTipo}${x.tipo === "restaurado" ? ", restaurado" : ""})`;
    const partes: string[] = [];
    if (x.movido) partes.push(`movido ${x.movido.desde ?? "raíz"} → ${x.movido.hacia ?? "raíz"}`);
    for (const c of x.campos) partes.push(`${c.campo}: ${corto(c.antes, 40)} → ${corto(c.despues, 40)}`);
    if (partes.length) linea += `\n    ${partes.join("\n    ")}`;
    l.push(linea);
  }
  return l.join("\n");
}

export function resultadoTexto(r: Resultado): string {
  const l: string[] = [];
  const icono = { crear: "+", editar: "~", mover: "↷", eliminar: "-", restaurar: "+" };
  if (r.errores.length) {
    l.push(`ERROR: el changeset no se aplicó (${r.errores.length} errores). Corrige y vuelve a intentar.`);
    for (const e of r.errores) l.push(`  ${e.op === null ? "[changeset]" : `[op ${e.op}]`} ${e.mensaje}`);
  } else if (r.dryRun) {
    l.push("DRY-RUN válido: no se escribió nada. Ejecuta sin --dry-run para aplicar.");
  } else if (r.aplicado) {
    l.push(`Aplicado como changeset #${r.changeset}.`);
  }
  if (r.cambios.length && !r.errores.length) {
    l.push(`Cambios (${r.cambios.length}):`);
    for (const c of r.cambios)
      l.push(`  ${icono[c.accion]} ${c.accion} ${c.id} ${JSON.stringify(c.titulo)}${c.detalle ? ` — ${c.detalle}` : ""}`);
  }
  if (r.advertencias.length) {
    l.push(`Advertencias (${r.advertencias.length}):`);
    for (const a of r.advertencias) l.push(`  ${a.op === null ? "[changeset]" : `[op ${a.op}]`} ${a.mensaje}`);
  }
  const refs = Object.entries(r.refs);
  if (refs.length && !r.errores.length) l.push(`Refs: ${refs.map(([k, v]) => `${k} → ${v}`).join(", ")}`);
  return l.join("\n");
}

export function logTexto(cs: Changeset[], eventosPorCs: Map<number, number>, baselines: Baseline[]): string {
  if (!cs.length) return "sin changesets";
  const porCs = new Map<number, string[]>();
  for (const b of baselines) porCs.set(b.changeset, [...(porCs.get(b.changeset) ?? []), b.nombre]);
  return cs
    .map((c) => {
      const b = porCs.get(c.id);
      return `#${c.id}  ${fechaCorta(c.fecha)}  ${c.motivo}${c.origen ? `  [${c.origen}]` : ""}  · ${eventosPorCs.get(c.id) ?? 0} eventos${
        b ? `  ⚑ ${b.join(", ")}` : ""
      }`;
    })
    .join("\n");
}
