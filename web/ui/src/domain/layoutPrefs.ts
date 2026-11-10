// Límites del ancho del panel y de la escala de letra. Puro.

export const PANEL_W = { def: 400, min: 280, max: 900, paso: 24, margen: 320 };
export const FZ = { min: 0.8, max: 1.6, paso: 0.1 };

/** El ancho se limita al rango y a lo que deje libre el panel izquierdo (`anchoTotal` es el ancho del <main>). */
export function limitarAncho(px: number, anchoTotal: number): number {
  const tope = Math.max(PANEL_W.min, Math.min(PANEL_W.max, anchoTotal - PANEL_W.margen));
  return Math.round(Math.min(tope, Math.max(PANEL_W.min, px)));
}

export const limitarFuente = (k: number): number => Math.round(Math.min(FZ.max, Math.max(FZ.min, k)) * 100) / 100;
