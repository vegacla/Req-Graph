// PDF a Markdown: texto, posiciones y maqueta, sin dependencias. Soporta PDF con capa de texto (los que genera un
// procesador de texto); un PDF escaneado no tiene texto y se rechaza.

import { extraerPagina } from "./contenido.ts";
import { Documento } from "./objetos.ts";
import { maquetar, type Maquetado } from "./maqueta.ts";

export interface ResultadoPdf extends Maquetado {
  /** Caracteres que no se pudieron traducir (una fuente sin tabla de caracteres). */
  desconocidos: number;
  paginasTotal: number;
}

export function pdfAMarkdown(buf: Buffer): ResultadoPdf {
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("no es un PDF");
  const doc = new Documento(buf);
  if (/\/Encrypt\s/.test(buf.toString("latin1", Math.max(0, buf.length - 4096)))) throw new Error("el PDF está cifrado: no se puede normalizar");
  const paginas = doc.paginas();
  if (!paginas.length) throw new Error("no se encontraron páginas en el PDF");
  let desconocidos = 0;
  const extraidas = paginas.map(({ pagina, recursos }, i) => {
    const r = extraerPagina(doc, doc.contenido(pagina), recursos);
    desconocidos += r.desconocidos;
    return { numero: i + 1, piezas: r.piezas, bordes: r.bordes };
  });
  if (!extraidas.some((p) => p.piezas.length)) {
    throw new Error("el PDF no tiene texto (¿está escaneado?). No se puede normalizar sin OCR, que no es determinista");
  }
  return { ...maquetar(extraidas), desconocidos, paginasTotal: paginas.length };
}
