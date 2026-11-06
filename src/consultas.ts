// Consultas de lectura: momentos, historial, búsqueda y diferencias.

import type { Store } from "./db.ts";
import { Grafo } from "./grafo.ts";
import type { Changeset, Nodo } from "./model.ts";
import { puntaje } from "./texto.ts";

export interface Momento {
  changeset: number; // incluye todos los changesets <= este
  etiqueta: string;
}

/**
 * Interpreta un momento: nombre de baseline, "cs:N" / "#N", fecha (YYYY-MM-DD[THH:MM]) o "actual".
 */
export function resolverMomento(store: Store, at?: string | null): Momento {
  if (!at || at === "actual" || at === "now") return { changeset: store.ultimoChangeset(), etiqueta: "actual" };
  const b = store.baseline(at);
  if (b) return { changeset: b.changeset, etiqueta: `baseline ${b.nombre}` };
  const m = /^(?:cs:|#)?(\d+)$/.exec(at);
  if (m) {
    const n = Number(m[1]);
    if (n > store.ultimoChangeset()) throw new Error(`no existe el changeset ${n} (último: ${store.ultimoChangeset()})`);
    return { changeset: n, etiqueta: `changeset #${n}` };
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(at)) {
    const fecha = at.length === 10 ? `${at}T23:59:59.999Z` : new Date(at).toISOString();
    return { changeset: store.changesetEnFecha(fecha), etiqueta: `al ${at}` };
  }
  const nombres = store.baselines().map((x) => x.nombre);
  throw new Error(
    `momento "${at}" no reconocido. Usa una baseline (${nombres.join(", ") || "no hay"}), cs:N o una fecha YYYY-MM-DD`,
  );
}

export function grafoEn(store: Store, at?: string | null): { grafo: Grafo; momento: Momento } {
  const momento = resolverMomento(store, at);
  return { grafo: Grafo.desdeEventos(store.eventos(momento.changeset)), momento };
}

// ---- historial ----

export interface CambioCampo {
  campo: string;
  antes: unknown;
  despues: unknown;
}

export interface EntradaHistorial {
  version: number;
  seq: number;
  op: string;
  fecha: string;
  changeset: number;
  motivo: string;
  origen: string | null;
  autor: string | null;
  cambios: CambioCampo[];
  razon: string | null;
  cascadaDesde: string | null;
}

export function historial(store: Store, id: string): EntradaHistorial[] {
  const evs = store.eventosDeNodo(id.toUpperCase());
  const cs = new Map<number, Changeset>(store.changesets().map((c) => [c.id, c]));
  const g = new Grafo();
  let previo: Nodo | null = null;
  return evs.map((e, idx) => {
    g.aplicar(e);
    const actual = { ...g.get(e.nodo)! };
    const cambios: CambioCampo[] = [];
    for (const k of ["tipo", "titulo", "descripcion", "estado", "criterios", "etiquetas", "padre", "eliminado"] as const) {
      const a = previo ? (previo as any)[k] : undefined;
      const d = (actual as any)[k];
      if (JSON.stringify(a) !== JSON.stringify(d)) {
        if (!previo && (d === "" || (Array.isArray(d) && !d.length) || d === false)) continue;
        cambios.push({ campo: k, antes: a, despues: d });
      }
    }
    previo = actual;
    const c = cs.get(e.changeset)!;
    const d = e.datos as any;
    return {
      version: idx + 1,
      seq: e.seq,
      op: e.op,
      fecha: e.fecha,
      changeset: e.changeset,
      motivo: c.motivo,
      origen: c.origen,
      autor: c.autor,
      cambios,
      razon: d.razon ?? null,
      cascadaDesde: d.cascadaDesde ?? null,
    };
  });
}

// ---- búsqueda ----

export interface ResultadoBusqueda {
  nodo: Nodo;
  ruta: Nodo[];
  puntaje: number;
}

export function buscar(
  g: Grafo,
  q: string,
  opts: { incluirEliminados?: boolean; tipo?: string; limite?: number } = {},
): ResultadoBusqueda[] {
  const out: ResultadoBusqueda[] = [];
  for (const n of g.nodos.values()) {
    if (n.eliminado && !opts.incluirEliminados) continue;
    if (opts.tipo && n.tipo !== opts.tipo) continue;
    const p = puntaje(q, {
      id: n.id,
      titulo: n.titulo,
      resto: [n.descripcion, ...n.criterios, ...n.etiquetas, n.estado].join(" "),
    });
    if (p > 0) out.push({ nodo: n, ruta: g.ruta(n.id), puntaje: n.eliminado ? p * 0.8 : p });
  }
  out.sort((a, b) => b.puntaje - a.puntaje || a.nodo.id.localeCompare(b.nodo.id, undefined, { numeric: true }));
  return out.slice(0, opts.limite ?? 30);
}

// ---- diferencias ----

export type TipoDiff = "creado" | "eliminado" | "restaurado" | "modificado";

export interface EntradaDiff {
  id: string;
  tipo: TipoDiff;
  titulo: string;
  nodoTipo: string;
  movido: { desde: string | null; hacia: string | null } | null;
  campos: CambioCampo[];
}

export function diferencias(a: Grafo, b: Grafo): EntradaDiff[] {
  const ids = new Set([...a.nodos.keys(), ...b.nodos.keys()]);
  const out: EntradaDiff[] = [];
  for (const id of ids) {
    const na = a.get(id);
    const nb = b.get(id);
    const vivoA = !!na && !na.eliminado;
    const vivoB = !!nb && !nb.eliminado;
    if (!vivoA && !vivoB) continue;
    const ref = (nb ?? na)!;
    const base = { id, titulo: ref.titulo, nodoTipo: ref.tipo, movido: null, campos: [] as CambioCampo[] };
    if (!vivoA && vivoB) {
      out.push({ ...base, tipo: na ? "restaurado" : "creado" });
      continue;
    }
    if (vivoA && !vivoB) {
      out.push({ ...base, tipo: "eliminado", titulo: na!.titulo });
      continue;
    }
    const campos: CambioCampo[] = [];
    for (const k of ["tipo", "titulo", "descripcion", "estado", "criterios", "etiquetas"] as const) {
      if (JSON.stringify(na![k]) !== JSON.stringify(nb![k])) campos.push({ campo: k, antes: na![k], despues: nb![k] });
    }
    const movido = na!.padre !== nb!.padre ? { desde: na!.padre, hacia: nb!.padre } : null;
    if (campos.length || movido) out.push({ ...base, tipo: "modificado", campos, movido });
  }
  const orden: Record<TipoDiff, number> = { creado: 0, restaurado: 1, modificado: 2, eliminado: 3 };
  return out.sort((x, y) => orden[x.tipo] - orden[y.tipo] || x.id.localeCompare(y.id, undefined, { numeric: true }));
}
