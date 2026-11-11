// Elegir la plantilla (la del proyecto, la del workspace o la incluida) y dibujarla en Markdown, HTML o PDF.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { documentoHtml } from "./markdown.ts";
import { renderizar } from "./motor.ts";

/** Carpeta de las plantillas que trae Req-Graph. */
export const PLANTILLAS_INCLUIDAS = join(import.meta.dir, "defecto");

export const NOMBRES_PLANTILLA = ["informe-cambios", "especificacion", "trazabilidad", "propuesta", "alcance-baseline"] as const;
export type NombrePlantilla = (typeof NOMBRES_PLANTILLA)[number];

/**
 * El texto de una plantilla. Se busca `<nombre>.md` en cada carpeta de `carpetas` (la del proyecto primero, luego la
 * del workspace) y, si no está, la incluida. `nombre` también puede ser la ruta de un archivo .md.
 */
export function leerPlantilla(nombre: string, carpetas: string[]): { texto: string; origen: string } {
  const candidatos = nombre.toLowerCase().endsWith(".md") ? [nombre] : [...carpetas.map((c) => join(c, `${nombre}.md`)), join(PLANTILLAS_INCLUIDAS, `${nombre}.md`)];
  for (const ruta of candidatos) {
    if (existsSync(ruta)) return { texto: readFileSync(ruta, "utf8").replace(/^﻿/, ""), origen: ruta };
  }
  throw new Error(`no existe la plantilla "${nombre}". Incluidas: ${NOMBRES_PLANTILLA.join(", ")}`);
}

export const aMarkdown = (plantilla: string, modelo: unknown): string => renderizar(plantilla, modelo);

export const aHtml = (markdown: string, titulo: string): string => documentoHtml(markdown, titulo);
