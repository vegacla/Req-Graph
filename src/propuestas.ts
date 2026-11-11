// Propuestas: changesets que el agente deja listos para que una persona los revise antes de aplicarlos.
//
//   imports/propuestas/P-0001-<nombre>.json              pendientes
//   imports/propuestas/procesadas/P-0001-<nombre>.json   aplicadas, rechazadas o reemplazadas (se conservan)
//
// Una propuesta puede traer PREGUNTAS del agente (ambigüedades, alternativas). Las personas las responden:
//   · el admin toma DECISIONES (lo único que pasa al grafo, en la siguiente pasada del agente);
//   · el cliente solo da RESPUESTAS, que el admin debe convertir en decisión;
//   · cualquiera puede dejar COMENTARIOS, que orientan al agente pero no son decisiones.
// El estado de cada pregunta y de la propuesta se calcula con esos registros, así el agente puede
// retomar el trabajo desde donde quedó (ver `fase`).

import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aplicar } from "./aplicar.ts";
import type { Mensaje, Resultado } from "./dominio/changeset.ts";
import type { Store } from "./datos/store.ts";
import type { Anotacion, Rol } from "./dominio/modelo.ts";
import { archivarChangeset, nombreSeguro } from "./workspace.ts";

export const PROPUESTAS = "propuestas";

export type EstadoPropuesta = "pendiente" | "aplicada" | "rechazada" | "reemplazada";

export interface Opcion {
  id: string;
  texto: string;
}

/** Duda que el agente deja para que una persona la resuelva. */
export interface Pregunta {
  id: string; // Q1
  texto: string;
  contexto?: string; // por qué surge (p. ej. ítems del documento)
  refs?: string[]; // IDs de nodos u operaciones afectadas
  opciones?: Opcion[]; // alternativas propuestas
  libre?: boolean; // admite texto libre (siempre, si no hay opciones)
  clienteSugerido?: boolean; // el agente cree que el cliente puede responderla
  motivoCliente?: string;
}

export interface Incorporada {
  pregunta: string;
  desde: string; // propuesta de origen
  texto: string; // la decisión, ya legible
  autor: string | null;
  fecha: string;
}

/**
 * Veredicto del agente sobre un aviso de parecido. El detector solo propone candidatos (compara títulos y no entiende
 * el significado); quien decide si dos requisitos son lo mismo es el agente, y lo deja escrito aquí.
 *  · distintos: no es un duplicado. Se oculta de la vista salvo que el admin pida los avisos crudos.
 *  · solape: parece repetido de verdad. Se muestra, con su nota y la pregunta que lo aclara.
 */
export interface Triage {
  nodo: string; // el nodo que se crea
  otro: string; // el nodo existente al que se parece
  veredicto: "distintos" | "solape";
  nota: string;
  pregunta?: string; // Q1… (solo con solape)
}

export interface Propuesta {
  id: string; // P-0001
  estado: EstadoPropuesta;
  creada: string;
  baseChangeset: number; // último changeset del grafo cuando se propuso
  changeset: Record<string, any>;
  preguntas: Pregunta[];
  triage?: Triage[];
  reemplaza?: string;
  incorporadas?: Incorporada[]; // decisiones de la propuesta anterior ya reflejadas en esta
  resolucion?: { fecha: string; por: string | null; changeset?: number; razon?: string; reemplazadaPor?: string };
  archivo: string; // ruta absoluta (no se guarda en el JSON)
}

const dirPendientes = (proy: string) => join(proy, "imports", PROPUESTAS);
const dirProcesadas = (proy: string) => join(dirPendientes(proy), "procesadas");

function leerDir(dir: string): Propuesta[] {
  if (!existsSync(dir)) return [];
  const out: Propuesta[] = [];
  for (const f of readdirSync(dir)) {
    if (!/^P-\d+.*\.json$/.test(f)) continue;
    try {
      const datos = JSON.parse(readFileSync(join(dir, f), "utf8").replace(/^﻿/, ""));
      out.push({ preguntas: [], ...datos, archivo: join(dir, f) });
    } catch {
      // archivo ilegible: se ignora
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export const pendientes = (proy: string) => leerDir(dirPendientes(proy));
export const procesadas = (proy: string) => leerDir(dirProcesadas(proy));

/** Busca por "P-0001", "p-1" o "1", entre pendientes y procesadas. */
export function buscarPropuesta(proy: string, ref: string): Propuesta | null {
  const n = Number(/^(?:p-?)?0*(\d+)$/i.exec(ref.trim())?.[1]);
  if (!n) return null;
  return [...pendientes(proy), ...procesadas(proy)].find((p) => Number(p.id.slice(2)) === n) ?? null;
}

function siguienteId(proy: string): string {
  const max = Math.max(0, ...[...pendientes(proy), ...procesadas(proy)].map((p) => Number(p.id.slice(2))));
  return `P-${String(max + 1).padStart(4, "0")}`;
}

function guardar(p: Propuesta, destinoDir: string, anterior?: string) {
  mkdirSync(destinoDir, { recursive: true });
  const { archivo, ...datos } = p;
  const nombre = anterior ?? `${p.id}-${nombreSeguro(String(p.changeset.motivo ?? "propuesta").normalize("NFD").replace(/[̀-ͯ]/g, "")).toLowerCase().slice(0, 40)}.json`;
  const ruta = join(destinoDir, nombre);
  writeFileSync(ruta, JSON.stringify(datos, null, 2) + "\n", "utf8");
  return ruta;
}

// ---------------------------------------------------------------- preguntas y estados

/** Valida y normaliza las preguntas que trae el agente. Asigna Q1, Q2… si faltan. */
export function normalizarPreguntas(raw: unknown): { preguntas: Pregunta[]; errores: string[] } {
  const errores: string[] = [];
  if (raw === undefined) return { preguntas: [], errores };
  if (!Array.isArray(raw)) return { preguntas: [], errores: ['"preguntas" debe ser una lista'] };
  const vistos = new Set<string>();
  const preguntas: Pregunta[] = raw.map((r: any, i) => {
    const q: Pregunta = { id: String(r?.id ?? `Q${i + 1}`).trim().toUpperCase(), texto: String(r?.texto ?? "").trim() };
    const n = `pregunta ${i + 1}`;
    if (!/^Q\d+$/.test(q.id)) errores.push(`${n}: el id debe ser Q1, Q2… (recibido "${q.id}")`);
    if (vistos.has(q.id)) errores.push(`${n}: id repetido ${q.id}`);
    vistos.add(q.id);
    if (!q.texto) errores.push(`${n} (${q.id}): "texto" es obligatorio`);
    if (r?.contexto) q.contexto = String(r.contexto);
    if (Array.isArray(r?.refs)) q.refs = r.refs.map(String);
    if (r?.opciones !== undefined) {
      if (!Array.isArray(r.opciones) || r.opciones.length < 2) errores.push(`${n} (${q.id}): "opciones" necesita al menos 2 alternativas`);
      else {
        const ids = new Set<string>();
        q.opciones = r.opciones.map((o: any, j: number) => {
          const op = { id: String(o?.id ?? String.fromCharCode(97 + j)).trim().toLowerCase(), texto: String(o?.texto ?? "").trim() };
          if (!op.texto) errores.push(`${n} (${q.id}): la opción ${op.id} no tiene texto`);
          if (ids.has(op.id)) errores.push(`${n} (${q.id}): opción repetida "${op.id}"`);
          ids.add(op.id);
          return op;
        });
      }
    }
    q.libre = q.opciones ? !!r?.libre : true;
    if (r?.clienteSugerido) {
      q.clienteSugerido = true;
      if (r.motivoCliente) q.motivoCliente = String(r.motivoCliente);
    }
    return q;
  });
  return { preguntas, errores };
}

// ---------------------------------------------------------------- triage de avisos de parecido

const clave = (x: { nodo?: string; otro?: string }) => `${x.nodo}|${x.otro}`;

/** Valida el triage que trae el agente. */
export function normalizarTriage(raw: unknown, preguntas: Pregunta[]): { triage: Triage[]; errores: string[] } {
  const errores: string[] = [];
  if (raw === undefined) return { triage: [], errores };
  if (!Array.isArray(raw)) return { triage: [], errores: ['"triage" debe ser una lista'] };
  const ids = new Set(preguntas.map((q) => q.id));
  const vistos = new Set<string>();
  const triage: Triage[] = [];
  raw.forEach((r: any, i) => {
    const n = `triage ${i + 1}`;
    const t: Triage = {
      nodo: String(r?.nodo ?? "").trim().toUpperCase(),
      otro: String(r?.otro ?? "").trim().toUpperCase(),
      veredicto: r?.veredicto,
      nota: String(r?.nota ?? "").trim(),
    };
    if (!t.nodo || !t.otro) errores.push(`${n}: indica "nodo" (el que se crea) y "otro" (al que se parece)`);
    if (t.veredicto !== "distintos" && t.veredicto !== "solape") errores.push(`${n} (${t.nodo}/${t.otro}): "veredicto" debe ser "distintos" o "solape"`);
    if (!t.nota) errores.push(`${n} (${t.nodo}/${t.otro}): "nota" es obligatoria: explica en una frase por qué`);
    if (r?.pregunta !== undefined) {
      const q = String(r.pregunta).trim().toUpperCase();
      if (t.veredicto !== "solape") errores.push(`${n} (${t.nodo}/${t.otro}): "pregunta" solo va con veredicto "solape"`);
      else if (!ids.has(q)) errores.push(`${n} (${t.nodo}/${t.otro}): la pregunta ${q} no existe en "preguntas"`);
      else t.pregunta = q;
    }
    if (vistos.has(clave(t))) errores.push(`${n}: ${t.nodo}/${t.otro} está repetido`);
    vistos.add(clave(t));
    triage.push(t);
  });
  return { triage, errores };
}

export interface Aviso extends Mensaje {
  veredicto: Triage["veredicto"] | null; // null: sin triage (no es de parecido, o es nuevo)
  nota: string | null;
  pregunta: string | null;
}

/** Los avisos del detector con el veredicto del agente. */
export function avisos(res: Resultado, triage: Triage[] = []): Aviso[] {
  const por = new Map(triage.map((t) => [clave(t), t]));
  return res.advertencias.map((a) => {
    const t = a.nodo && a.otro ? por.get(clave(a)) : undefined;
    return { ...a, veredicto: t?.veredicto ?? null, nota: t?.nota ?? null, pregunta: t?.pregunta ?? null };
  });
}

/** Lo que se muestra por defecto: se ocultan los avisos que el agente descartó como "distintos". */
export function vistaResultado(res: Resultado, triage: Triage[] = [], crudo = false): { res: Resultado; ocultos: number } {
  if (crudo) return { res, ocultos: 0 };
  const a = avisos(res, triage);
  const visibles = a.filter((x) => x.veredicto !== "distintos");
  const notas = a.filter((x) => x.veredicto === "solape").map((x) => ({ op: x.op, mensaje: `${x.mensaje}  → SOLAPE: ${x.nota}${x.pregunta ? ` (pregunta ${x.pregunta})` : ""}` }));
  const resto = visibles.filter((x) => x.veredicto !== "solape").map(({ op, mensaje }) => ({ op, mensaje }));
  return { res: { ...res, advertencias: [...notas, ...resto] }, ocultos: a.length - visibles.length };
}

export type EstadoPregunta = "abierta" | "respondida-cliente" | "decidida";
export type FasePropuesta = "lista" | "esperando-respuesta" | "revisar";

export interface VistaPregunta {
  pregunta: Pregunta;
  estado: EstadoPregunta;
  asignadaA: Rol; // quién debe responderla; el admin puede redirigirla al cliente
  decision: Anotacion | null; // la última decisión del admin
  respuestasCliente: Anotacion[];
  comentarios: Anotacion[];
}

export function vistaPreguntas(p: Propuesta, anots: Anotacion[]): VistaPregunta[] {
  return p.preguntas.map((q) => {
    const mias = anots.filter((a) => a.propuesta === p.id && a.pregunta === q.id);
    const redir = [...mias].reverse().find((a) => a.tipo === "redirigir");
    const decision = [...mias].reverse().find((a) => a.tipo === "decision") ?? null;
    const respuestasCliente = mias.filter((a) => a.tipo === "respuesta");
    const estado: EstadoPregunta = decision ? "decidida" : respuestasCliente.length ? "respondida-cliente" : "abierta";
    return {
      pregunta: q,
      estado,
      asignadaA: redir?.opcion === "cliente" ? "cliente" : "admin",
      decision,
      respuestasCliente,
      comentarios: mias.filter((a) => a.tipo === "comentario"),
    };
  });
}

/**
 * En qué punto está una propuesta pendiente:
 *  · revisar: hay decisiones que el agente aún no incorporó → le toca una nueva pasada;
 *  · esperando-respuesta: quedan preguntas sin decidir → le toca a una persona;
 *  · lista: sin preguntas pendientes → se puede aprobar.
 */
export function fase(p: Propuesta, anots: Anotacion[]): FasePropuesta {
  const v = vistaPreguntas(p, anots);
  if (v.some((x) => x.estado === "decidida")) return "revisar";
  if (v.length) return "esperando-respuesta";
  return "lista";
}

/** Texto legible de una decisión: la alternativa elegida y/o el texto escrito. */
export function textoDecision(q: Pregunta, a: Anotacion): string {
  const op = q.opciones?.find((o) => o.id === a.opcion);
  return [op ? `${op.id}) ${op.texto}` : null, a.texto].filter(Boolean).join(" — ");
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
  proy: string,
  entrada: any,
  autor?: string,
  opts: { reemplaza?: string } = {},
): { ok: true; propuesta: Propuesta; resultado: Resultado } | { ok: false; resultado: Resultado } {
  const esObjeto = entrada && typeof entrada === "object" && !Array.isArray(entrada);
  const { preguntas: rawPreguntas, triage: rawTriage, reemplaza: reemplazaJson, ...input } = esObjeto ? entrada : ({} as any);
  const resultado = aplicar(store, esObjeto ? input : entrada, { dryRun: true, autor });
  const { preguntas, errores } = normalizarPreguntas(rawPreguntas);
  for (const e of errores) resultado.errores.push({ op: null, mensaje: e });
  const { triage: triageNuevo, errores: erroresTriage } = normalizarTriage(rawTriage, preguntas);
  for (const e of erroresTriage) resultado.errores.push({ op: null, mensaje: e });

  // Continuación de una propuesta anterior: las decisiones se incorporan y las preguntas abiertas no se pierden.
  let anterior: Propuesta | null = null;
  let incorporadas: Incorporada[] = [];
  const refAnterior = opts.reemplaza ?? reemplazaJson;
  if (refAnterior) {
    anterior = buscarPropuesta(proy, String(refAnterior));
    if (!anterior) resultado.errores.push({ op: null, mensaje: `no existe la propuesta ${refAnterior} que se quiere reemplazar` });
    else if (anterior.estado !== "pendiente") resultado.errores.push({ op: null, mensaje: `${anterior.id} ya está ${anterior.estado}: no se puede reemplazar` });
    else {
      const idsNuevos = new Set(preguntas.map((q) => q.id));
      for (const v of vistaPreguntas(anterior, store.anotaciones(anterior.id))) {
        if (v.estado === "decidida") {
          if (idsNuevos.has(v.pregunta.id)) resultado.errores.push({ op: null, mensaje: `${v.pregunta.id} ya fue decidida en ${anterior.id}: no la vuelvas a preguntar, incorpora la decisión` });
          incorporadas.push({ pregunta: v.pregunta.id, desde: anterior.id, texto: textoDecision(v.pregunta, v.decision!), autor: v.decision!.autor, fecha: v.decision!.fecha });
        } else if (!idsNuevos.has(v.pregunta.id)) {
          resultado.errores.push({ op: null, mensaje: `${v.pregunta.id} de ${anterior.id} sigue sin decidirse y no está en la nueva propuesta: inclúyela en "preguntas" (con el mismo id) o decídela antes` });
        }
      }
      incorporadas = [...(anterior.incorporadas ?? []), ...incorporadas];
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

  const p: Propuesta = {
    id: siguienteId(proy),
    estado: "pendiente",
    creada: new Date().toISOString(),
    baseChangeset: store.ultimoChangeset(),
    changeset: autor && !input.autor ? { ...input, autor } : input,
    preguntas,
    ...(triageFinal.length ? { triage: triageFinal } : {}),
    archivo: "",
  };
  if (anterior) {
    p.reemplaza = anterior.id;
    p.incorporadas = incorporadas;
    // las preguntas que siguen abiertas conservan lo ya anotado (respuestas, comentarios, redirección)
    for (const a of store.anotaciones(anterior.id)) {
      if (a.pregunta && preguntas.some((q) => q.id === a.pregunta)) {
        store.anotar({ propuesta: p.id, pregunta: a.pregunta, tipo: a.tipo, opcion: a.opcion, texto: a.texto, autor: a.autor, rol: a.rol, fecha: a.fecha });
      }
    }
  }
  p.archivo = guardar(p, dirPendientes(proy));
  if (anterior) {
    cerrar(proy, anterior, { estado: "reemplazada", resolucion: { fecha: new Date().toISOString(), por: autor ?? null, reemplazadaPor: p.id } });
  }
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

/** Aplica la propuesta: valida de nuevo, escribe, archiva el changeset y mueve la propuesta a procesadas/. */
export function aprobarPropuesta(
  store: Store,
  proy: string,
  p: Propuesta,
  por: string | null,
  opts: { forzar?: boolean } = {},
): { resultado: Resultado | null; archivo: string | null; bloqueo?: string } {
  if (!opts.forzar) {
    const f = fase(p, store.anotaciones(p.id));
    if (f === "revisar") {
      return { resultado: null, archivo: null, bloqueo: `${p.id} tiene decisiones que el agente aún no incorporó: pide la nueva pasada (\`req propuesta revisar ${p.id}\`) o usa --forzar para aplicarla tal cual` };
    }
    if (f === "esperando-respuesta") {
      return { resultado: null, archivo: null, bloqueo: `${p.id} tiene preguntas sin decidir: resuélvelas (\`req propuesta ver ${p.id}\`) o usa --forzar` };
    }
  }
  // las decisiones incorporadas quedan escritas en el motivo del changeset, y por tanto en el historial de los nodos
  let cs = p.changeset;
  if (p.incorporadas?.length) {
    const lineas = p.incorporadas.map((d) => `- ${d.pregunta} (${d.desde}): ${d.texto}${d.autor ? ` — ${d.autor}` : ""}`);
    cs = { ...cs, motivo: `${cs.motivo}\nDecisiones incorporadas:\n${lineas.join("\n")}` };
  }
  const resultado = aplicar(store, cs);
  if (!resultado.ok || !resultado.changeset) return { resultado, archivo: null };
  const archivo = archivarChangeset(proy, resultado.changeset, cs);
  cerrar(proy, p, { estado: "aplicada", resolucion: { fecha: new Date().toISOString(), por, changeset: resultado.changeset } });
  return { resultado, archivo };
}

export function rechazarPropuesta(proy: string, p: Propuesta, razon: string, por: string | null) {
  cerrar(proy, p, { estado: "rechazada", resolucion: { fecha: new Date().toISOString(), por, razon } });
}

function cerrar(proy: string, p: Propuesta, cambios: Pick<Propuesta, "estado" | "resolucion">) {
  const nombre = p.archivo.split(/[\\/]/).pop()!;
  const nueva = { ...p, ...cambios };
  guardar(nueva, dirProcesadas(proy), nombre);
  unlinkSync(p.archivo);
}
