// Referencias a partes de un archivo («13.20», «10.9»): un texto que las nombra las muestra como enlaces que, al pasar
// el mouse, enseñan el texto original. El índice sale de las fuentes de los nodos y llega a los componentes por
// inyección, así ninguno necesita saber de dónde viene. Puro, salvo la llave de inyección.

import type { InjectionKey, Ref } from "vue";

/** Dónde aparece una referencia: el nodo que la cita, su archivo y el texto original. */
export interface EntradaRef {
  nodo: string;
  titulo: string;
  ruta: string;
  cita: string | null;
}

export type IndiceRefs = Map<string, EntradaRef[]>;

export interface ContextoRefs {
  indice: Ref<IndiceRefs>;
  /** Lleva al nodo que cita la referencia. */
  ir: (nodo: string) => void;
}

export const REFS: InjectionKey<ContextoRefs> = Symbol("refs");

export type Segmento = { texto: string } | { ref: string; entradas: EntradaRef[] };

// Un número con puntos («13.20», «1.3.2»), que no sea parte de otro código («R-13-20», «2026-11-07») ni de un decimal
// que sigue («10.9.5.») ni lleve letras pegadas.
const PATRON = /(?<![\w.-])\d+(?:\.\d+)+(?![\w-]|\.\d)/g;

/** Parte un texto en tramos de texto y referencias conocidas. Un número con puntos que no es una referencia queda como texto. */
export function segmentar(texto: string, indice: IndiceRefs): Segmento[] {
  if (!indice.size) return [{ texto }];
  const out: Segmento[] = [];
  let desde = 0;
  for (const m of texto.matchAll(PATRON)) {
    const entradas = indice.get(m[0]);
    if (!entradas) continue;
    if (m.index! > desde) out.push({ texto: texto.slice(desde, m.index) });
    out.push({ ref: m[0], entradas });
    desde = m.index! + m[0].length;
  }
  if (desde < texto.length) out.push({ texto: texto.slice(desde) });
  return out.length ? out : [{ texto }];
}
