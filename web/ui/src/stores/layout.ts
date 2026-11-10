// Ancho del panel de detalle y tamaño de letra de cada panel. Los guarda; aplicarlos al DOM es cosa de useCssVars.

import { reactive } from "vue";
import { FZ, limitarAncho, limitarFuente, PANEL_W } from "@/domain/layoutPrefs";
import { almacen } from "./storage";

export type PanelFuente = "arbol" | "panel";

const numero = (k: string, def: number) => {
  const v = Number(almacen.get(k));
  return Number.isFinite(v) && v > 0 ? v : def;
};

const estado = reactive({
  ancho: numero("panelW", PANEL_W.def),
  fuente: { arbol: numero("fz.arbol", 1), panel: numero("fz.panel", 1) } as Record<PanelFuente, number>,
});

export function useLayoutPrefs() {
  return {
    estado,
    /** `anchoTotal` es el ancho del contenedor: el panel nunca deja menos de PANEL_W.margen al resto. */
    fijarAncho(px: number, anchoTotal: number, guardar: boolean): number {
      estado.ancho = limitarAncho(px, anchoTotal);
      if (guardar) almacen.set("panelW", String(estado.ancho));
      return estado.ancho;
    },
    restablecerAncho(anchoTotal: number) {
      return this.fijarAncho(PANEL_W.def, anchoTotal, true);
    },
    fijarFuente(cual: PanelFuente, k: number, guardar = true): number {
      estado.fuente[cual] = limitarFuente(k);
      if (guardar) almacen.set(`fz.${cual}`, String(estado.fuente[cual]));
      return estado.fuente[cual];
    },
    cambiarFuente(cual: PanelFuente, delta: -1 | 0 | 1) {
      return this.fijarFuente(cual, delta === 0 ? 1 : estado.fuente[cual] + delta * FZ.paso);
    },
  };
}
