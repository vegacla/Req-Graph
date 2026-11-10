import { cortar } from "@/domain/format";
import { estadoDiff, esVisible, type GrafoVista } from "@/domain/graph";
import { disponer, NH, NW } from "@/domain/layout";
import { ETIQUETA_DIFF } from "@/ui/labels";
import type { CajaGrafo, GrafoVM } from "@/ui/types";
import { chipEstado } from "./tree";

export interface ContextoGrafo {
  seleccionado: string | null;
  eliminados: boolean;
  colapsados: ReadonlySet<string>;
}

export function grafoVM(g: GrafoVista, ctx: ContextoGrafo): GrafoVM {
  const d = disponer(g, ctx.eliminados, ctx.colapsados);
  const cajas: CajaGrafo[] = d.posiciones.map((p) => {
    const n = g.nodos.get(p.id)!;
    const diff = estadoDiff(g, n.id);
    const hijosVisibles =
      n.tipo === "modulo" ? (g.hijos.get(n.id) ?? []).filter((h) => esVisible(g, h, ctx.eliminados)).length : 0;
    return {
      id: n.id,
      x: p.x,
      y: p.y,
      tipo: n.tipo,
      titulo: cortar(n.titulo, 30),
      tituloCompleto: n.titulo,
      sub: [n.id, chipEstado(n) ?? "", diff ? ETIQUETA_DIFF[diff] : ""].filter(Boolean).join(" · "),
      eliminado: n.eliminado,
      seleccionado: ctx.seleccionado === n.id,
      diff,
      toggle: hijosVisibles ? { cerrado: ctx.colapsados.has(n.id) } : null,
    };
  });
  return { cajas, aristas: d.aristas, ancho: d.ancho, alto: d.alto, cajaAncho: NW, cajaAlto: NH };
}
