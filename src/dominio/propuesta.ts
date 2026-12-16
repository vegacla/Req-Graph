// Propuestas: tipos y reglas puras. Una propuesta es un changeset que el agente deja listo para que una persona lo
// revise antes de aplicarlo, con las PREGUNTAS que haya dejado (ambigüedades, alternativas):
//   · el admin toma DECISIONES (lo único que pasa al grafo, en la siguiente pasada del agente);
//   · el cliente solo da RESPUESTAS, que el admin debe convertir en decisión;
//   · cualquiera puede dejar COMENTARIOS, que orientan al agente pero no son decisiones.
// El estado de cada pregunta y de la propuesta se calcula con esos registros, así el agente puede retomar el trabajo
// desde donde quedó (ver `fase`). Aquí no hay base ni archivos: eso está en datos/propuestas.ts.

import { validarTexto, type ContextoTextos, type Mensaje, type Resultado } from "./changeset.ts";
import { errorDeFrase, LIMITES } from "./limites.ts";
import type { Anotacion, Rol } from "./modelo.ts";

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
  anotacion: number; // id de la anotación del admin (tabla anotaciones)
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

// ---------------------------------------------------------------- preguntas y estados

const SIN_REFERENCIAS: ContextoTextos = { conocidas: new Set(), usadas: new Set(), etiqueta: (a) => a };

/**
 * Valida y normaliza las preguntas que trae el agente. Asigna Q1, Q2… si faltan. Los textos pueden nombrar referencias
 * (`ctx`): se guardan con marcas hasta que las referencias tienen su id.
 */
export function normalizarPreguntas(raw: unknown, ctx: ContextoTextos = SIN_REFERENCIAS): { preguntas: Pregunta[]; errores: string[] } {
  const errores: string[] = [];
  if (raw === undefined) return { preguntas: [], errores };
  if (!Array.isArray(raw)) return { preguntas: [], errores: ['"preguntas" debe ser una lista'] };
  const vistos = new Set<string>();
  const preguntas: Pregunta[] = raw.map((r: any, i) => {
    const q: Pregunta = { id: String(r?.id ?? `Q${i + 1}`).trim().toUpperCase(), texto: "" };
    const n = `pregunta ${i + 1}`;
    if (!/^Q\d+$/.test(q.id)) errores.push(`${n}: el id debe ser Q1, Q2… (recibido "${q.id}")`);
    if (vistos.has(q.id)) errores.push(`${n}: id repetido ${q.id}`);
    vistos.add(q.id);
    const texto = typeof r?.texto === "string" ? r.texto.trim() : r?.texto;
    if (texto === undefined || texto === "") errores.push(`${n} (${q.id}): "texto" es obligatorio`);
    else {
      const g = validarTexto(texto, `${n} (${q.id}): "texto"`, LIMITES.pregunta, "Una pregunta concreta.", ctx, (m) => errores.push(m));
      if (g) q.texto = g;
    }
    if (r?.contexto) {
      const c = typeof r.contexto === "string" ? r.contexto.trim() : r.contexto;
      const g = validarTexto(c, `${n} (${q.id}): "contexto"`, LIMITES.contexto, 'Una frase; los ítems a los que se refiere van en "refs".', ctx, (m) => errores.push(m));
      if (g) q.contexto = g;
    }
    if (Array.isArray(r?.refs)) q.refs = r.refs.map(String);
    if (r?.opciones !== undefined) {
      if (!Array.isArray(r.opciones) || r.opciones.length < 2) errores.push(`${n} (${q.id}): "opciones" necesita al menos 2 alternativas`);
      else {
        const ids = new Set<string>();
        q.opciones = r.opciones.map((o: any, j: number) => {
          const op = { id: String(o?.id ?? String.fromCharCode(97 + j)).trim().toLowerCase(), texto: "" };
          const t = typeof o?.texto === "string" ? o.texto.trim() : o?.texto;
          if (t === undefined || t === "") errores.push(`${n} (${q.id}): la opción ${op.id} no tiene texto`);
          else {
            const g = validarTexto(t, `${n} (${q.id}): opción ${op.id}`, LIMITES.opcion, "Una opción corta.", ctx, (m) => errores.push(m));
            if (g) op.texto = g;
          }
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

export const clave = (x: { nodo?: string; otro?: string }) => `${x.nodo}|${x.otro}`;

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
    else {
      const e = errorDeFrase(`${n} (${t.nodo}/${t.otro}): "nota"`, t.nota, LIMITES.notaTriage, "Una frase.");
      if (e) errores.push(e);
    }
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

