// Normalizar un archivo suelto (sin proyecto): para ver su Markdown antes de incorporarlo.

import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { normalizar, type Normalizado } from "../normalizacion/index.ts";

export function normalizarArchivo(ruta: string): Normalizado {
  const abs = resolve(ruta);
  if (!existsSync(abs)) throw new Error(`no existe ${ruta}`);
  return normalizar(readFileSync(abs), basename(abs));
}
