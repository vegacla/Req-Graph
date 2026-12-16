// Referencias a partes de un archivo: un texto que las nombra las muestra como enlaces que, al pasar el mouse,
// enseñan el texto original. El servidor entrega los textos con una marca ⟦id⟧ en cada referencia y la lista de
// referencias (id → etiqueta, cita, archivo y líneas): aquí no se reconoce nada en el texto, solo se parte por la marca.
// El índice llega a los componentes por inyección. Puro, salvo la llave de inyección.

import type { InjectionKey, Ref } from "vue";

/** Una referencia y los nodos que la citan. */
export interface EntradaRef {
  id: number;
  ref: string;
  ruta: string;
  desde: number;
  hasta: number;
  cita: string;
  nodos: { id: string; titulo: string }[];
}

export type IndiceRefs = Map<number, EntradaRef>;

export interface ContextoRefs {
  indice: Ref<IndiceRefs>;
  /** Lleva al nodo que cita la referencia. */
  ir: (nodo: string) => void;
}

export const REFS: InjectionKey<ContextoRefs> = Symbol("refs");

export type Segmento = { texto: string } | { entrada: EntradaRef };

const MARCA = /⟦(\d+)⟧/g;

/** Parte un texto en tramos de texto y referencias. Una marca de una referencia desconocida se omite. */
export function segmentar(texto: string, indice: IndiceRefs): Segmento[] {
  const out: Segmento[] = [];
  let desde = 0;
  for (const m of texto.matchAll(MARCA)) {
    if (m.index! > desde) out.push({ texto: texto.slice(desde, m.index) });
    const entrada = indice.get(Number(m[1]));
    if (entrada) out.push({ entrada });
    desde = m.index! + m[0].length;
  }
  if (desde < texto.length) out.push({ texto: texto.slice(desde) });
  return out.length ? out : [{ texto }];
}
