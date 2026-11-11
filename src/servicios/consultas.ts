// Consultas de lectura sobre la base: momentos, grafo en un momento e historial. Las reglas puras están en dominio/.

import type { Store } from "../datos/store.ts";
import { fuentes } from "../datos/fuentes.ts";
import { construirHistorial, type EntradaHistorial } from "../dominio/consultas.ts";
import { Grafo } from "../dominio/grafo.ts";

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

export function historial(store: Store, id: string): EntradaHistorial[] {
  const rutas = new Map(fuentes(store).map((f) => [f.id, f.ruta]));
  return construirHistorial(store.eventosDeNodo(id.toUpperCase()), {
    changesets: store.changesets(),
    decisionesDe: (cs) => store.decisionesDe(cs),
    rutaFuente: (id) => rutas.get(id) ?? null,
  });
}
