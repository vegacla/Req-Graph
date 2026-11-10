// Disposición del grafo en forma de árbol horizontal y matemática del zoom. Funciones puras.

import { hijosVisibles, type GrafoVista } from "./graph";

export const NW = 230; // ancho de una caja
export const NH = 46; // alto de una caja
export const CX = 270; // separación horizontal entre niveles
export const RY = 58; // separación vertical entre filas

export interface Posicion {
  id: string;
  x: number;
  y: number;
  padre: string | null;
}

export interface Arista {
  id: string; // el nodo hijo
  d: string;
  eliminada: boolean;
}

export interface Disposicion {
  posiciones: Posicion[];
  aristas: Arista[];
  ancho: number;
  alto: number;
}

export function disponer(g: GrafoVista, mostrarEliminados: boolean, colapsados: ReadonlySet<string>): Disposicion {
  const pos = new Map<string, Posicion>();
  const preorden: string[] = []; // el padre antes que sus hijos: es el orden del DOM y de tabulación
  let fila = 0;
  const visitar = (id: string, prof: number): void => {
    const n = g.nodos.get(id)!;
    const hijos = n.tipo === "modulo" && !colapsados.has(id) ? hijosVisibles(g, id, mostrarEliminados) : [];
    preorden.push(id);
    if (!hijos.length) {
      pos.set(id, { id, x: prof * CX, y: fila++ * RY, padre: n.padre });
      return;
    }
    const ys = hijos.map((h) => {
      visitar(h.id, prof + 1);
      return pos.get(h.id)!.y;
    });
    pos.set(id, { id, x: prof * CX, y: (ys[0]! + ys[ys.length - 1]!) / 2, padre: n.padre });
  };
  for (const r of hijosVisibles(g, null, mostrarEliminados)) {
    visitar(r.id, 0);
    fila += 0.4;
  }

  const posiciones = preorden.map((id) => pos.get(id)!);
  const aristas: Arista[] = [];
  for (const p of posiciones) {
    const padre = p.padre ? pos.get(p.padre) : undefined;
    if (!padre) continue;
    const x1 = padre.x + NW;
    const y1 = padre.y + NH / 2;
    const y2 = p.y + NH / 2;
    const mx = (x1 + p.x) / 2;
    aristas.push({
      id: p.id,
      d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${p.x},${y2}`,
      eliminada: !!g.nodos.get(p.id)?.eliminado,
    });
  }
  return {
    posiciones,
    aristas,
    ancho: posiciones.reduce((m, p) => Math.max(m, p.x + NW), 0),
    alto: posiciones.reduce((m, p) => Math.max(m, p.y + NH), 0),
  };
}

// ---------------------------------------------------------------- zoom y desplazamiento

export interface Zoom {
  k: number;
  x: number;
  y: number;
}

export const ZOOM = {
  min: 0.15,
  max: 2.5,
  ajusteMin: 0.2,
  ajusteMax: 1.2,
  rueda: 0.0015,
  paso: 1.25,
};

export const zoomInicial = (): Zoom => ({ k: 1, x: 40, y: 40 });

const acotar = (k: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, k));

/** Encaja toda la disposición en el área visible. */
export function ajustar(d: Pick<Disposicion, "ancho" | "alto">, W: number, H: number): Zoom {
  const k = Math.min(ZOOM.ajusteMax, Math.max(ZOOM.ajusteMin, Math.min((W - 60) / d.ancho, (H - 60) / d.alto)));
  return { k, x: (W - d.ancho * k) / 2, y: Math.max(20, (H - d.alto * k) / 2) };
}

/** Lleva el nodo al centro del área visible, acercando si hacía falta. */
export function centrarEn(z: Zoom, p: { x: number; y: number }, W: number, H: number): Zoom {
  const k = Math.max(z.k, 0.8);
  return { k, x: W / 2 - (p.x + NW / 2) * k, y: H / 2 - (p.y + NH / 2) * k };
}

/** Cambia la escala manteniendo fijo el punto (cx, cy) de la pantalla. */
export function escalarEn(z: Zoom, factor: number, cx: number, cy: number): Zoom {
  const k = acotar(z.k * factor);
  return { k, x: cx - ((cx - z.x) * k) / z.k, y: cy - ((cy - z.y) * k) / z.k };
}

export const factorRueda = (deltaY: number) => Math.exp(-deltaY * ZOOM.rueda);
