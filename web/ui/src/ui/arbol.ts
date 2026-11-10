// Recorrido del árbol para la navegación con teclado. Puro.

import type { FilaArbol } from "./types";

export interface FilaPlana {
  id: string;
  padre: string | null;
  nivel: number; // 1 = raíz
  plegable: boolean;
  cerrado: boolean;
  seleccionado: boolean;
}

/** Las filas visibles en el orden en que se ven en pantalla (los hijos de un módulo cerrado no están). */
export function aplanarFilas(filas: FilaArbol[], padre: string | null = null, nivel = 1): FilaPlana[] {
  return filas.flatMap((f) => [
    {
      id: f.id,
      padre,
      nivel,
      plegable: f.plegable,
      cerrado: f.cerrado,
      seleccionado: f.seleccionado,
    },
    ...aplanarFilas(f.hijos, f.id, nivel + 1),
  ]);
}

export type DestinoTeclado =
  | { tipo: "foco"; id: string }
  | { tipo: "alternar"; id: string }
  | { tipo: "seleccionar"; id: string }
  | null;

/** Qué hace una tecla sobre la fila con el foco, según el patrón WAI-ARIA de un árbol. */
export function teclaEnArbol(plana: FilaPlana[], actual: string, tecla: string): DestinoTeclado {
  const i = plana.findIndex((f) => f.id === actual);
  const f = plana[i];
  if (!f) return null;
  switch (tecla) {
    case "ArrowDown":
      return plana[i + 1] ? { tipo: "foco", id: plana[i + 1]!.id } : null;
    case "ArrowUp":
      return plana[i - 1] ? { tipo: "foco", id: plana[i - 1]!.id } : null;
    case "Home":
      return { tipo: "foco", id: plana[0]!.id };
    case "End":
      return { tipo: "foco", id: plana[plana.length - 1]!.id };
    case "ArrowRight":
      if (f.plegable && f.cerrado) return { tipo: "alternar", id: f.id };
      return f.plegable && plana[i + 1]?.padre === f.id ? { tipo: "foco", id: plana[i + 1]!.id } : null;
    case "ArrowLeft":
      if (f.plegable && !f.cerrado) return { tipo: "alternar", id: f.id };
      return f.padre ? { tipo: "foco", id: f.padre } : null;
    case "Enter":
    case " ":
      return { tipo: "seleccionar", id: f.id };
    default:
      return null;
  }
}
