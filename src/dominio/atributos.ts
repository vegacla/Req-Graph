// Totales de los atributos de los nodos vivos: la suma de los numéricos (p. ej. el puntaje) y cuántos nodos tiene
// cada valor de los demás (p. ej. cuántos son «indispensable» y cuántos «deseable»). Puro.

import type { Grafo } from "./grafo.ts";

export interface TotalAtributo {
  clave: string;
  nodos: number; // cuántos nodos lo tienen
  suma: number;
}

export interface DistribucionAtributo {
  clave: string;
  valores: { valor: string; cantidad: number }[];
}

export interface ResumenAtributos {
  totales: TotalAtributo[];
  distribucion: DistribucionAtributo[];
}

export function resumenAtributos(g: Grafo): ResumenAtributos {
  const sumas = new Map<string, TotalAtributo>();
  const cuentas = new Map<string, Map<string, number>>();
  for (const n of g.vivos()) {
    for (const [clave, valor] of Object.entries(n.atributos)) {
      if (typeof valor === "number") {
        const t = sumas.get(clave) ?? sumas.set(clave, { clave, nodos: 0, suma: 0 }).get(clave)!;
        t.nodos++;
        t.suma += valor;
      } else {
        const m = cuentas.get(clave) ?? cuentas.set(clave, new Map()).get(clave)!;
        const v = String(valor);
        m.set(v, (m.get(v) ?? 0) + 1);
      }
    }
  }
  const porClave = (a: { clave: string }, b: { clave: string }) => a.clave.localeCompare(b.clave);
  return {
    totales: [...sumas.values()].sort(porClave),
    distribucion: [...cuentas].map(([clave, m]) => ({ clave, valores: [...m].map(([valor, cantidad]) => ({ valor, cantidad })).sort((a, b) => b.cantidad - a.cantidad || a.valor.localeCompare(b.valor)) })).sort(porClave),
  };
}
