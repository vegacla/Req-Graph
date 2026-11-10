// Entorno aislado para probar los stores: módulos nuevos en cada test, la API simulada y un almacén en memoria.
import { vi } from "vitest";
import type { Entorno } from "@/stores/preferences";

export function almacenEnMemoria(inicial: Record<string, string> = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    get: (k: string) => datos.get(k) ?? null,
    set: (k: string, v: string) => void datos.set(k, v),
  };
}

export function entornoFalso(opts: { ref?: string; search?: string; guardado?: Record<string, string> } = {}) {
  const almacen = almacenEnMemoria(opts.guardado);
  const urls: string[] = [];
  const entorno: Entorno = {
    ref: opts.ref ?? "acme/tienda",
    search: opts.search ?? "",
    escribirUrl: (q) => void urls.push(q),
    almacen,
  };
  return { entorno, almacen, urls };
}

export const apiSimulada = () => ({
  yo: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  proyectos: vi.fn(),
  estado: vi.fn(),
  grafo: vi.fn(),
  historial: vi.fn(),
  buscar: vi.fn(),
  propuestas: vi.fn(),
  anotar: vi.fn(),
});
