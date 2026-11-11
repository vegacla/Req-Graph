// Normalización: del material en su formato original a Markdown, de forma determinista y sin cambiar el contenido.
// El mismo archivo con la misma versión de la herramienta da siempre el mismo Markdown, byte a byte. Solo se agrega
// estructura (títulos, listas, tablas) y se quita lo que el propio formato declara como no-contenido (pies de página
// marcados como tales, cabeceras de subtítulos). Un bloque por línea, separados por una línea en blanco: una línea es la
// unidad que se puede citar.

import { correoAMarkdown } from "./correo.ts";
import { docxAMarkdown } from "./docx.ts";
import { htmlAMarkdown } from "./html.ts";
import { pdfAMarkdown } from "./pdf/index.ts";
import { subtitulosAMarkdown } from "./subtitulos.ts";
import { decodificar, textoAMarkdown } from "./texto.ts";

/** Sube cuando cambia algo que altera la salida; se guarda junto al archivo normalizado. */
export const VERSION_NORMALIZADOR = 1;
export const HERRAMIENTA = `req-normalizar/${VERSION_NORMALIZADOR}`;

export const FORMATOS = [".pdf", ".docx", ".md", ".markdown", ".txt", ".vtt", ".srt", ".eml", ".html", ".htm"] as const;

export interface Normalizado {
  markdown: string;
  formato: string;
  herramienta: string;
  lineas: number;
  /** Para un PDF, el rango de líneas donde está el contenido de cada página. */
  paginas?: { numero: number; desde: number; hasta: number }[];
  advertencias: string[];
}

const extension = (nombre: string) => (/\.[^./\\]+$/.exec(nombre.toLowerCase())?.[0] ?? "");

export function esNormalizable(nombre: string): boolean {
  return (FORMATOS as readonly string[]).includes(extension(nombre));
}

export function normalizar(contenido: Buffer, nombre: string): Normalizado {
  const ext = extension(nombre);
  let lineas: string[];
  let paginas: Normalizado["paginas"];
  let advertencias: string[] = [];
  switch (ext) {
    case ".pdf": {
      const r = pdfAMarkdown(contenido);
      lineas = r.lineas;
      paginas = r.paginas;
      advertencias = r.advertencias;
      if (r.desconocidos) advertencias.push(`${r.desconocidos} carácter(es) no se pudieron traducir (marcados con �)`);
      break;
    }
    case ".docx":
      lineas = docxAMarkdown(contenido);
      break;
    case ".md":
    case ".markdown":
      lineas = textoAMarkdown(contenido, true);
      break;
    case ".txt":
      lineas = textoAMarkdown(contenido, false);
      break;
    case ".vtt":
    case ".srt":
      lineas = subtitulosAMarkdown(contenido);
      break;
    case ".eml":
      lineas = correoAMarkdown(contenido);
      break;
    case ".html":
    case ".htm":
      lineas = htmlAMarkdown(decodificar(contenido));
      break;
    default:
      throw new Error(`no se puede normalizar "${nombre}": formato ${ext || "sin extensión"} no soportado. Soportados: ${FORMATOS.join(", ")}`);
  }
  if (!lineas.some((l) => l.trim())) throw new Error(`"${nombre}" no tiene texto que normalizar`);
  return {
    markdown: lineas.join("\n") + "\n",
    formato: ext.slice(1),
    herramienta: HERRAMIENTA,
    lineas: lineas.length,
    paginas,
    advertencias,
  };
}
