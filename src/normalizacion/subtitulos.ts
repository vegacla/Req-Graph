// Subtítulos y transcripciones (.vtt y .srt): una línea por intervención, con su tiempo.

import { decodificar, limpiar } from "./texto.ts";

const TIEMPO = /^((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{3})/;

export function subtitulosAMarkdown(buf: Buffer): string[] {
  const bloques = limpiar(decodificar(buf)).split(/\n{2,}/);
  const out: string[] = [];
  for (const b of bloques) {
    const lineas = b.split("\n");
    const i = lineas.findIndex((l) => TIEMPO.test(l));
    if (i < 0) continue; // cabecera WEBVTT, NOTE, STYLE: no es contenido hablado
    const m = TIEMPO.exec(lineas[i]!)!;
    const texto = lineas
      .slice(i + 1)
      .join(" ")
      .replace(/<v\s+([^>]+)>/g, (_, quien) => `${quien.trim()}: `)
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!texto) continue;
    if (out.length) out.push("");
    out.push(`[${m[1]} → ${m[2]}] ${texto}`);
  }
  if (!out.length) throw new Error("no se encontraron intervenciones con tiempo en el archivo de subtítulos");
  return out;
}
