import type { Nodo } from "@/api/types";
import type { EntradaRef, IndiceRefs } from "@/ui/refs";

/** Las referencias a partes de un archivo que citan los nodos vivos («13.20» → el texto original y el nodo). */
export function indiceRefs(nodos: Iterable<Nodo>, rutaFuente: (id: number) => string): IndiceRefs {
  const indice: IndiceRefs = new Map();
  for (const n of nodos) {
    if (n.eliminado) continue;
    for (const f of n.fuentes) {
      const e: EntradaRef = { nodo: n.id, titulo: n.titulo, ruta: rutaFuente(f.fuente), cita: f.cita ?? null };
      const lista = indice.get(f.ref) ?? indice.set(f.ref, []).get(f.ref)!;
      lista.push(e);
    }
  }
  return indice;
}
