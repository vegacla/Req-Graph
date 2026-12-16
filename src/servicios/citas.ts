// Cita: lee de un archivo normalizado las líneas que una referencia señala y devuelve el texto literal.
// Es lo que el dominio recibe como `citar` (el dominio no toca archivos).

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { carpetaProyecto, existeFuente, fuentePorRuta, resolverFuente, rutaAbsoluta, tipoDeRuta } from "../datos/fuentes.ts";
import type { Store } from "../datos/store.ts";
import type { OpcionesAplicar } from "../dominio/changeset.ts";
import { LIMITES } from "../dominio/limites.ts";

/** Las celdas de una fila de tabla Markdown (`| a | b |`), respetando `\|`. */
export function celdasDeFila(linea: string): string[] | null {
  const t = linea.trim();
  if (!t.startsWith("|") || !t.endsWith("|")) return null;
  const celdas: string[] = [];
  let actual = "";
  for (let i = 1; i < t.length - 1; i++) {
    if (t[i] === "\\" && t[i + 1] === "|") {
      actual += "|";
      i++;
    } else if (t[i] === "|") {
      celdas.push(actual.trim());
      actual = "";
    } else actual += t[i];
  }
  celdas.push(actual.trim());
  return celdas;
}

/** El texto de las líneas `desde`-`hasta` (desde 1), sin las líneas en blanco entre bloques; o de una celda. */
export function textoDeLineas(lineas: string[], desde: number, hasta: number, celda?: number): { texto: string } | { error: string } {
  if (hasta > lineas.length) return { error: `el archivo normalizado tiene ${lineas.length} líneas; no existe la ${hasta}` };
  const bloque = lineas.slice(desde - 1, hasta).filter((l) => l.trim());
  if (!bloque.length) return { error: `las líneas ${desde}-${hasta} están vacías` };
  let texto: string;
  if (celda !== undefined) {
    if (bloque.length !== 1) return { error: '"celda" se usa con una sola línea (una fila de tabla)' };
    const celdas = celdasDeFila(bloque[0]!);
    if (!celdas) return { error: `la línea ${desde} no es una fila de tabla; quita "celda"` };
    if (celda > celdas.length) return { error: `la fila tiene ${celdas.length} celdas; no existe la ${celda}` };
    texto = celdas[celda - 1]!;
    if (!texto) return { error: `la celda ${celda} de la línea ${desde} está vacía` };
  } else texto = bloque.join("\n");
  if (texto.length > LIMITES.cita) {
    return { error: `la cita tiene ${texto.length} caracteres (máximo ${LIMITES.cita}); cita menos líneas o una celda` };
  }
  return { texto };
}

/** `citar` para `planificar`: lee el archivo normalizado del proyecto. Con `dryRun` no registra fuentes nuevas. */
export function citador(store: Store, dryRun: boolean): NonNullable<OpcionesAplicar["citar"]> {
  const cache = new Map<string, string[]>();
  return (ruta, desde, hasta, celda) => {
    const id = dryRun ? existeFuente(store, ruta) : resolverFuente(store, ruta);
    if (id === null) return { error: `la fuente ${JSON.stringify(ruta)} no existe en el proyecto; normaliza el archivo con \`req normalizar\`` };
    const f = fuentePorRuta(store, ruta);
    if ((f ? f.tipo : tipoDeRuta(ruta)) !== "normalizado") {
      return { error: `${ruta} no es un archivo normalizado: las referencias apuntan a líneas del Markdown que genera \`req normalizar\`` };
    }
    const dir = carpetaProyecto(store);
    const abs = f ? rutaAbsoluta(store, f) : dir ? resolve(dir, ruta) : null;
    if (!abs || !existsSync(abs)) return { error: `no se encuentra el archivo ${ruta}` };
    let lineas = cache.get(ruta);
    if (!lineas) {
      lineas = readFileSync(abs, "utf8").split(/\r?\n/);
      cache.set(ruta, lineas);
    }
    const r = textoDeLineas(lineas, desde, hasta, celda);
    return "error" in r ? r : { fuente: id, texto: r.texto };
  };
}
