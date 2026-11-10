import type { Nodo } from "@/api/types";
import { contarTareas, estadoDiff, hijosVisibles, type GrafoVista } from "@/domain/graph";
import { ETIQUETA_DIFF } from "@/ui/labels";
import type { FilaArbol } from "@/ui/types";

export interface ContextoArbol {
  seleccionado: string | null;
  eliminados: boolean;
  colapsados: ReadonlySet<string>;
}

/** El estado se muestra como chip salvo el valor por defecto («propuesto»). */
export const chipEstado = (n: Pick<Nodo, "estado">): string | null =>
  n.estado && n.estado !== "propuesto" ? n.estado : null;

export function filasArbol(g: GrafoVista, ctx: ContextoArbol): FilaArbol[] {
  const fila = (n: Nodo): FilaArbol => {
    const diff = estadoDiff(g, n.id);
    const hijos = n.tipo === "modulo" ? hijosVisibles(g, n.id, ctx.eliminados) : [];
    const cerrado = ctx.colapsados.has(n.id);
    return {
      id: n.id,
      titulo: n.titulo,
      tipo: n.tipo,
      eliminado: n.eliminado,
      seleccionado: ctx.seleccionado === n.id,
      diff,
      diffEtiqueta: diff ? ETIQUETA_DIFF[diff] : null,
      estadoChip: chipEstado(n),
      cuenta: n.tipo === "modulo" ? contarTareas(g, n.id, ctx.eliminados) : null,
      plegable: hijos.length > 0,
      cerrado,
      hijos: hijos.length && !cerrado ? hijos.map(fila) : [],
    };
  };
  return hijosVisibles(g, null, ctx.eliminados).map(fila);
}
