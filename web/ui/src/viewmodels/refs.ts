import type { Nodo, Referencia } from "@/api/types";
import type { IndiceRefs } from "@/ui/refs";

/** Cada referencia con los nodos vivos que la citan. */
export function indiceRefs(nodos: Iterable<Nodo>, referencias: Referencia[]): IndiceRefs {
  const indice: IndiceRefs = new Map(referencias.map((r) => [r.id, { ...r, nodos: [] }]));
  for (const n of nodos) {
    if (n.eliminado) continue;
    for (const id of n.fuentes) indice.get(id)?.nodos.push({ id: n.id, titulo: n.titulo });
  }
  return indice;
}
