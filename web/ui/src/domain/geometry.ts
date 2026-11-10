// Geometría de elementos flotantes. Pura.

export interface Caja {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Coloca un elemento flotante (tooltip) junto a su ancla: debajo si cabe y si no, encima, y siempre dentro de la
 * ventana con un margen.
 */
export function posicionFlotante(
  ancla: Caja,
  tam: { ancho: number; alto: number },
  ventana: { ancho: number; alto: number },
  margen = 8,
  separacion = 6,
): { x: number; y: number } {
  const x = Math.max(margen, Math.min(ancla.left, ventana.ancho - tam.ancho - margen));
  const cabeAbajo = ancla.bottom + tam.alto + margen <= ventana.alto;
  const y = cabeAbajo ? ancla.bottom + separacion : Math.max(margen, ancla.top - tam.alto - separacion);
  return { x, y };
}
