// Consultas puras sobre el grafo: historial de un nodo, búsqueda y diferencias entre dos momentos.

import { Grafo } from "./grafo.ts";
import type { Changeset, Evento, Nodo } from "./modelo.ts";
import { puntaje } from "./texto.ts";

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

/** Reconstruye las versiones de un nodo a partir de sus eventos y de los changesets que los originaron. */
export function construirHistorial(evs: Evento[], changesets: Changeset[]): EntradaHistorial[] {
  const cs = new Map<number, Changeset>(changesets.map((c) => [c.id, c]));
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
