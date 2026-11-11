// Referencias a partes de un archivo («13.20», «10.9»): un texto que las nombra las muestra como enlaces que, al pasar
// el mouse, enseñan el texto original. Puro. (El visor tiene su propia versión en web/ui/src/ui/refs.ts.)

import type { Grafo } from "./grafo.ts";

/** Dónde aparece una referencia: el nodo que la cita, su archivo y el texto original. */
export interface EntradaRef {
  nodo: string;
  titulo: string;
  ruta: string;
  cita: string | null;
}

export type IndiceRefs = Map<string, EntradaRef[]>;

/** Las referencias que citan los nodos vivos. */
export function indiceRefs(g: Grafo, rutaFuente: (id: number) => string): IndiceRefs {
  const indice: IndiceRefs = new Map();
  for (const n of g.vivos()) {
    for (const f of n.fuentes) {
      const lista = indice.get(f.ref) ?? indice.set(f.ref, []).get(f.ref)!;
      lista.push({ nodo: n.id, titulo: n.titulo, ruta: rutaFuente(f.fuente), cita: f.cita ?? null });
    }
  }
  return indice;
}

// Un número con puntos («13.20»), que no sea parte de otro código («R-13-20», «2026-11-07») ni de un decimal que sigue.
const PATRON = /(?<![\w.-])\d+(?:\.\d+)+(?![\w-]|\.\d)/g;

/** El texto de un `title` de enlace: una línea, sin comillas que lo rompan. */
const paraTitulo = (s: string) => s.replace(/\s+/g, " ").replace(/"/g, "'").replace(/[\[\]]/g, "").trim();

/**
 * Cambia cada referencia conocida por un enlace Markdown cuyo texto al pasar el mouse es el original:
 * `13.20` → `[13.20](#ref-13.20 "Reporte del gasto… (anexo.pdf)")`. Lo que no es una referencia conocida no se toca.
 */
export function enlazarRefs(texto: string, indice: IndiceRefs): string {
  if (!indice.size || !texto) return texto;
  return texto.replace(PATRON, (ref) => {
    const entradas = indice.get(ref);
    if (!entradas) return ref;
    const titulo = entradas.map((e) => paraTitulo(`${e.cita ?? e.titulo} (${e.ruta})`)).join(" — ");
    return `[${ref}](#ref-${ref} "${titulo}")`;
  });
}
