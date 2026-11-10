// Jerarquía, comparación y resumen del grafo. Funciones puras: sin Vue ni DOM.

import type { EntradaDiff, Nodo } from "@/api/types";

export type VarianteDiff = "creado" | "restaurado" | "modificado" | "movido" | "eliminado";

export interface GrafoVista {
  nodos: Map<string, Nodo>;
  hijos: Map<string, Nodo[]>; // clave "" = raíz
  diff: Map<string, EntradaDiff>;
}

export function construirGrafo(nodos: Nodo[], diff: EntradaDiff[] | null): GrafoVista {
  const hijos = new Map<string, Nodo[]>();
  for (const n of nodos) {
    const k = n.padre ?? "";
    const lista = hijos.get(k);
    if (lista) lista.push(n);
    else hijos.set(k, [n]);
  }
  for (const l of hijos.values()) l.sort((a, b) => a.orden - b.orden);
  return {
    nodos: new Map(nodos.map((n) => [n.id, n])),
    hijos,
    diff: new Map((diff ?? []).map((d) => [d.id, d])),
  };
}

export const grafoVacio = (): GrafoVista => construirGrafo([], null);

/** Un nodo que solo cambió de padre se muestra como «movido». */
export function estadoDiff(g: GrafoVista, id: string): VarianteDiff | null {
  const d = g.diff.get(id);
  if (!d) return null;
  if (d.tipo === "modificado" && d.movido && !d.campos.length) return "movido";
  return d.tipo;
}

/** Un eliminado se ve si se piden los eliminados o si acaba de eliminarse respecto de la comparación. */
export function esVisible(g: GrafoVista, n: Nodo, mostrarEliminados: boolean): boolean {
  return !n.eliminado || mostrarEliminados || estadoDiff(g, n.id) === "eliminado";
}

export function hijosVisibles(g: GrafoVista, id: string | null, mostrarEliminados: boolean): Nodo[] {
  return (g.hijos.get(id ?? "") ?? []).filter((n) => esVisible(g, n, mostrarEliminados));
}

/** Los ancestros de un nodo, de la raíz hacia abajo (sin incluirlo). */
export function ruta(g: GrafoVista, id: string): Nodo[] {
  const out: Nodo[] = [];
  const vistos = new Set<string>();
  let p = g.nodos.get(id)?.padre;
  while (p && !vistos.has(p)) {
    vistos.add(p);
    const n = g.nodos.get(p);
    if (!n) break;
    out.unshift(n);
    p = n.padre;
  }
  return out;
}

export function contarTareas(g: GrafoVista, id: string, mostrarEliminados: boolean): number {
  let c = 0;
  for (const h of hijosVisibles(g, id, mostrarEliminados))
    c += h.tipo === "tarea" ? (h.eliminado ? 0 : 1) : contarTareas(g, h.id, mostrarEliminados);
  return c;
}

export function resumenGrafo(nodos: Nodo[]) {
  const vivos = nodos.filter((n) => !n.eliminado);
  const modulos = vivos.filter((n) => n.tipo === "modulo").length;
  return { modulos, tareas: vivos.length - modulos, eliminados: nodos.length - vivos.length };
}
