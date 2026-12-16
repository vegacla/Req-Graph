// Propuestas: los casos de uso (crear, responder, revisar, aprobar, rechazar). Las reglas puras están en
// dominio/propuesta.ts y la persistencia en datos/propuestas.ts.
//
// La propuesta vive en la base (propuestas, propuesta_ops, preguntas, triage, propuesta_estados). El JSON que entrega
// el agente se archiva tal cual en imports/propuestas/ como evidencia, registrado en `fuentes` con su hash.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aplicar } from "./aplicar.ts";
import { carpetaProyecto, resolverFuente } from "../datos/fuentes.ts";
import { cerrarPropuesta, hiloDe, insertarPropuesta, leerPropuestas, siguienteIdPropuesta } from "../datos/propuestas.ts";
import type { Store } from "../datos/store.ts";
import type { ContextoTextos, Resultado } from "../dominio/changeset.ts";
import { citador } from "./citas.ts";
import type { Anotacion, Rol } from "../dominio/modelo.ts";
import {
  clave,
  fase,
  normalizarPreguntas,
  normalizarTriage,
  textoDecision,
  vistaPreguntas,
  type Incorporada,
  type Pregunta,
  type Propuesta,
  type VistaPregunta,
} from "../dominio/propuesta.ts";
import { nombreSeguro, relativo } from "../workspace/workspace.ts";

export const PROPUESTAS = "propuestas";

export const pendientes = (store: Store) => leerPropuestas(store).filter((p) => p.estado === "pendiente");
export const procesadas = (store: Store) => leerPropuestas(store).filter((p) => p.estado !== "pendiente");

/** Busca por "P-0001", "p-1" o "1", entre pendientes y procesadas. */
export function buscarPropuesta(store: Store, ref: string): Propuesta | null {
  const n = Number(/^(?:p-?)?0*(\d+)$/i.exec(ref.trim())?.[1]);
  if (!n) return null;
  return leerPropuestas(store).find((p) => Number(p.id.slice(2)) === n) ?? null;
}

// ---------------------------------------------------------------- respuestas, decisiones y comentarios

type Res = { ok: true; id: number } | { ok: false; error: string };
const fallo = (error: string): Res => ({ ok: false, error });

function contexto(store: Store, p: Propuesta, qid: string | null, rol: Rol): { q?: VistaPregunta } | { error: string } {
  if (p.estado !== "pendiente") return { error: `la propuesta ${p.id} ya está ${p.estado}` };
  if (qid === null) return {};
  const v = vistaPreguntas(p, store.anotaciones(p.id)).find((x) => x.pregunta.id === qid.toUpperCase());
  if (!v) return { error: `la propuesta ${p.id} no tiene la pregunta ${qid}. Preguntas: ${p.preguntas.map((x) => x.id).join(", ") || "ninguna"}` };
  if (rol === "cliente" && v.asignadaA !== "cliente") return { error: `la pregunta ${v.pregunta.id} no está dirigida al cliente` };
  return { q: v };
}

/**
 * Responde una pregunta. Si quien responde es admin, es una DECISIÓN. Si es el cliente, es solo una RESPUESTA:
 * el admin debe confirmarla con su propia decisión para que cuente.
 */
export function responder(store: Store, p: Propuesta, qid: string, r: { opcion?: string; texto?: string }, autor: string | null, rol: Rol): Res {
  const c = contexto(store, p, qid, rol);
  if ("error" in c) return fallo(c.error);
  const q = c.q!.pregunta;
  const opcion = r.opcion?.toLowerCase() ?? null;
  const texto = r.texto?.trim() || null;
  if (opcion && !q.opciones?.some((o) => o.id === opcion)) {
    return fallo(`la pregunta ${q.id} no tiene la opción "${opcion}". Opciones: ${q.opciones?.map((o) => o.id).join(", ") || "ninguna (responde con texto)"}`);
  }
  if (!opcion && !texto) return fallo(`indica una opción (${q.opciones?.map((o) => o.id).join(", ") || "—"}) o un texto`);
  if (!opcion && !q.libre) return fallo(`la pregunta ${q.id} exige elegir una opción: ${q.opciones?.map((o) => `${o.id}) ${o.texto}`).join(" · ")}`);
  const id = store.anotar({ propuesta: p.id, pregunta: q.id, tipo: rol === "admin" ? "decision" : "respuesta", opcion, texto, autor, rol });
  return { ok: true, id };
}

/** Un comentario aclara la idea, pero no es una decisión y no pasa al grafo. */
export function comentar(store: Store, p: Propuesta, qid: string | null, texto: string, autor: string | null, rol: Rol): Res {
  if (!texto.trim()) return fallo("el comentario no puede estar vacío");
  if (rol === "cliente" && qid === null) return fallo("el cliente solo puede comentar las preguntas que se le dirigieron");
  const c = contexto(store, p, qid, rol);
  if ("error" in c) return fallo(c.error);
  return { ok: true, id: store.anotar({ propuesta: p.id, pregunta: qid?.toUpperCase() ?? null, tipo: "comentario", opcion: null, texto: texto.trim(), autor, rol }) };
}

/** Solo el admin: dirige una pregunta al cliente (o la recoge de vuelta). */
export function redirigir(store: Store, p: Propuesta, qid: string, a: Rol, nota: string | null, autor: string | null): Res {
  const c = contexto(store, p, qid, "admin");
  if ("error" in c) return fallo(c.error);
  return { ok: true, id: store.anotar({ propuesta: p.id, pregunta: c.q!.pregunta.id, tipo: "redirigir", opcion: a, texto: nota, autor, rol: "admin" }) };
}

// ---------------------------------------------------------------- crear, revisar, aprobar

/** Valida con dry-run y, si no hay errores, deja la propuesta pendiente. Con `reemplaza` continúa una anterior. */
export function crearPropuesta(
  store: Store,
  entrada: any,
  autor?: string,
  opts: { reemplaza?: string } = {},
): { ok: true; propuesta: Propuesta; resultado: Resultado } | { ok: false; resultado: Resultado } {
  const esObjeto = entrada && typeof entrada === "object" && !Array.isArray(entrada);
  const { preguntas: rawPreguntas, triage: rawTriage, reemplaza: reemplazaJson, ...input } = esObjeto ? entrada : ({} as any);
  const resultado = aplicar(store, esObjeto ? input : entrada, { dryRun: true, autor, citar: citador(store, false) });
  const ctxTextos: ContextoTextos = {
    conocidas: new Set(Object.keys(input.referencias && typeof input.referencias === "object" ? input.referencias : {})),
    usadas: new Set(),
    etiqueta: (a) => resultado.referencias.find((r) => r.alias === a)?.ref ?? a,
  };
  const { preguntas, errores } = normalizarPreguntas(rawPreguntas, ctxTextos);
  // las referencias que solo usan las preguntas no sobran: el dry-run no las veía
  resultado.advertencias = resultado.advertencias.filter((a) => {
    const m = /^la referencia "(.*)" se define pero no se usa/.exec(a.mensaje);
    return !(m && ctxTextos.usadas.has(m[1]!));
  });
  for (const e of errores) resultado.errores.push({ op: null, mensaje: e });
  const { triage: triageNuevo, errores: erroresTriage } = normalizarTriage(rawTriage, preguntas);
  for (const e of erroresTriage) resultado.errores.push({ op: null, mensaje: e });

  // Continuación de una propuesta anterior: las decisiones se incorporan y las preguntas abiertas no se pierden.
  let anterior: Propuesta | null = null;
  const refAnterior = opts.reemplaza ?? reemplazaJson;
  if (refAnterior) {
    anterior = buscarPropuesta(store, String(refAnterior));
    if (!anterior) resultado.errores.push({ op: null, mensaje: `no existe la propuesta ${refAnterior} que se quiere reemplazar` });
    else if (anterior.estado !== "pendiente") resultado.errores.push({ op: null, mensaje: `${anterior.id} ya está ${anterior.estado}: no se puede reemplazar` });
    else {
      const idsNuevos = new Set(preguntas.map((q) => q.id));
      for (const v of vistaPreguntas(anterior, store.anotaciones(anterior.id))) {
        if (v.estado === "decidida") {
          if (idsNuevos.has(v.pregunta.id)) resultado.errores.push({ op: null, mensaje: `${v.pregunta.id} ya fue decidida en ${anterior.id}: no la vuelvas a preguntar, incorpora la decisión` });
        } else if (!idsNuevos.has(v.pregunta.id)) {
          resultado.errores.push({ op: null, mensaje: `${v.pregunta.id} de ${anterior.id} sigue sin decidirse y no está en la nueva propuesta: inclúyela en "preguntas" (con el mismo id) o decídela antes` });
        }
      }
    }
  }

  // Triage: cada aviso de parecido necesita el veredicto del agente. Lo ya clasificado en la propuesta anterior se conserva.
  const candidatos = new Set(resultado.advertencias.filter((a) => a.nodo && a.otro).map(clave));
  for (const t of triageNuevo) {
    if (!candidatos.has(clave(t))) resultado.errores.push({ op: null, mensaje: `triage ${t.nodo}/${t.otro}: el detector no avisó de ese parecido (revisa los IDs)` });
  }
  const dadas = new Set(triageNuevo.map(clave));
  const preguntasFinales = new Set(preguntas.map((q) => q.id));
  const heredado = (anterior?.triage ?? []).filter((t) => !dadas.has(clave(t)) && candidatos.has(clave(t)) && (!t.pregunta || preguntasFinales.has(t.pregunta)));
  const triageFinal = [...triageNuevo, ...heredado];
  const clasificados = new Set(triageFinal.map(clave));
  const sinTriage = resultado.advertencias.filter((a) => a.nodo && a.otro && !clasificados.has(clave(a)));
  if (sinTriage.length) {
    resultado.errores.push({
      op: null,
      mensaje:
        `${sinTriage.length} aviso(s) de parecido sin clasificar. Para cada uno decide si los requisitos son "distintos" o hay un "solape" (con pregunta si hace falta) y agrégalo a "triage": ` +
        `{"nodo":"ID","otro":"ID","veredicto":"distintos|solape","nota":"por qué","pregunta":"Q1"}. Pendientes: ` +
        sinTriage.map((a) => `${a.nodo}/${a.otro}`).join(", "),
    });
  }
  resultado.ok = resultado.errores.length === 0;
  if (!resultado.ok) return { ok: false, resultado };

  const id = siguienteIdPropuesta(store);
  const nota = resultado.nota; // ya validada por el dry-run (los textos con referencias, con sus marcas)
  const { nota: _cruda, ...sinNota } = autor && !input.autor ? { ...input, autor } : input;
  const changeset = nota ? { ...sinNota, nota } : sinNota;
  // El JSON tal como lo entregó el agente queda archivado como evidencia, registrado con su hash (si la base está en
  // la carpeta de un proyecto).
  const proy = carpetaProyecto(store);
  const contenido = JSON.stringify(esObjeto ? entrada : input, null, 2) + "\n";
  let evidencia: { ruta: string; contenido: string } | null = null;
  if (proy) {
    const dirPropuestas = join(proy, "imports", PROPUESTAS);
    mkdirSync(dirPropuestas, { recursive: true });
    const slug = nombreSeguro(String(changeset.motivo ?? "propuesta").normalize("NFD").replace(/[̀-ͯ]/g, "")).toLowerCase().slice(0, 40);
    const rutaEvidencia = join(dirPropuestas, `${id}-${slug}.json`);
    writeFileSync(rutaEvidencia, contenido, "utf8");
    evidencia = { ruta: relativo(proy, rutaEvidencia), contenido };
  }
  insertarPropuesta(store, {
    id,
    hilo: (anterior && hiloDe(store, anterior.id)) || id,
    reemplaza: anterior?.id ?? null,
    baseChangeset: store.ultimoChangeset(),
    changeset,
    preguntas,
    triage: triageFinal,
    referencias: resultado.referencias,
    creada: new Date().toISOString(),
    evidencia,
    fuente: typeof changeset.fuente === "string" ? resolverFuente(store, changeset.fuente) : null,
    // las preguntas que siguen abiertas conservan lo ya anotado (respuestas, comentarios, redirección)
    anotacionesHeredadas: anterior ? store.anotaciones(anterior.id).filter((a) => a.pregunta && preguntas.some((q) => q.id === a.pregunta)) : [],
    cierraAnterior: anterior ? { id: anterior.id, por: autor ?? null } : null,
  });
  const p = buscarPropuesta(store, id)!;
  return { ok: true, propuesta: p, resultado };
}

/** Lo que el agente necesita para su nueva pasada: decisiones a incorporar, comentarios de orientación y preguntas abiertas. */
export function paqueteRevision(store: Store, p: Propuesta) {
  const anots = store.anotaciones(p.id);
  const v = vistaPreguntas(p, anots);
  const base = (q: Pregunta) => ({ id: q.id, texto: q.texto, opciones: q.opciones ?? [] });
  return {
    propuesta: p.id,
    fase: fase(p, anots),
    motivo: p.changeset.motivo,
    origen: p.changeset.origen ?? null,
    decisiones: v
      .filter((x) => x.estado === "decidida")
      .map((x) => ({ id: x.pregunta.id, pregunta: x.pregunta.texto, decision: textoDecision(x.pregunta, x.decision!), opcion: x.decision!.opcion, escrito: x.decision!.texto, autor: x.decision!.autor, fecha: x.decision!.fecha })),
    comentarios: anots
      .filter((a) => a.tipo === "comentario")
      .map((a) => ({ pregunta: a.pregunta, texto: a.texto, autor: a.autor, rol: a.rol, nota: "orienta, no es una decisión" })),
    respuestasCliente: v.flatMap((x) =>
      x.respuestasCliente.map((r) => ({ ...base(x.pregunta), respuesta: textoDecision(x.pregunta, r), autor: r.autor, nota: "no es una decisión: falta la del admin" })),
    ),
    abiertas: v.filter((x) => x.estado !== "decidida").map((x) => ({ ...x.pregunta, estado: x.estado, asignadaA: x.asignadaA })),
    changeset: p.changeset,
    siguientePaso: `Arma el changeset corregido (incorpora las decisiones; los comentarios solo orientan) y créalo con: req propuesta crear ARCHIVO --reemplaza ${p.id}. Incluye en "preguntas" las abiertas, con el mismo id.`,
  };
}

/** Resultado de validar la propuesta contra el grafo actual (sin escribir). */
export const revisar = (store: Store, p: Propuesta): Resultado => aplicar(store, p.changeset, { dryRun: true });

export const desactualizada = (store: Store, p: Propuesta) => p.estado === "pendiente" && p.baseChangeset !== store.ultimoChangeset();

/** Aplica la propuesta: valida de nuevo, escribe el changeset con sus decisiones y la marca como aplicada. */
export function aprobarPropuesta(
  store: Store,
  p: Propuesta,
  por: string | null,
  opts: { forzar?: boolean } = {},
): { resultado: Resultado | null; bloqueo?: string } {
  if (!opts.forzar) {
    const f = fase(p, store.anotaciones(p.id));
    if (f === "revisar") {
      return { resultado: null, bloqueo: `${p.id} tiene decisiones que el agente aún no incorporó: pide la nueva pasada (\`req propuesta revisar ${p.id}\`) o usa --forzar para aplicarla tal cual` };
    }
    if (f === "esperando-respuesta") {
      return { resultado: null, bloqueo: `${p.id} tiene preguntas sin decidir: resuélvelas (\`req propuesta ver ${p.id}\`) o usa --forzar` };
    }
  }
  // las decisiones incorporadas quedan enlazadas al changeset (decisiones_incorporadas), y por tanto en el historial
  const resultado = aplicar(store, p.changeset, { propuesta: p.id, decisiones: (p.incorporadas ?? []).map((d) => d.anotacion) });
  if (!resultado.ok || !resultado.changeset) return { resultado };
  cerrarPropuesta(store, p.id, { estado: "aplicada", por, changeset: resultado.changeset });
  return { resultado };
}

export function rechazarPropuesta(store: Store, p: Propuesta, razon: string, por: string | null) {
  cerrarPropuesta(store, p.id, { estado: "rechazada", por, razon });
}
