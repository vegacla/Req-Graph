// Ancho del panel de detalle y tamaño de letra de cada panel. Los guarda; aplicarlos al DOM es cosa de los componentes
// de layout (variables CSS), no de este store.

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
    limites: { min: PANEL_W.min, max: PANEL_W.max },
    /** `anchoTotal` es el ancho del contenedor: el panel nunca deja menos de PANEL_W.margen al resto. */
    fijarAncho(px: number, anchoTotal: number, guardar: boolean): number {
      estado.ancho = limitarAncho(px, anchoTotal);
      if (guardar) almacen.set("panelW", String(estado.ancho));
      return estado.ancho;
    },
    restablecerAncho(anchoTotal: number) {
      return this.fijarAncho(PANEL_W.def, anchoTotal, true);
    },
    /** Arrastre con el mouse: el borde derecho del contenedor menos la posición del puntero es el ancho nuevo. */
    arrastrar(clientX: number, caja: { right: number; width: number }) {
      return this.fijarAncho(caja.right - clientX, caja.width, false);
    },
    terminarArrastre(anchoTotal: number) {
      return this.fijarAncho(estado.ancho, anchoTotal, true);
    },
    /** Teclado: +1 ensancha el panel y -1 lo estrecha, de a PANEL_W.paso píxeles. */
    paso(direccion: -1 | 1, anchoTotal: number) {
      return this.fijarAncho(estado.ancho + direccion * PANEL_W.paso, anchoTotal, true);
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
