import type { Tono, VarianteDiff } from "./types";

/** El color con que se marca cada tipo de cambio de la comparación. */
export const tonoDiff = (v: VarianteDiff): Tono =>
  ({
    creado: "exito",
    restaurado: "exito",
    modificado: "aviso",
    movido: "info",
    eliminado: "peligro",
  })[v] as Tono;
