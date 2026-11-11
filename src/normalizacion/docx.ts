// Word (.docx): un zip con XML. Se lee el cuerpo del documento: párrafos, títulos, listas y tablas.

import { inflateRawSync } from "node:zlib";
import { decodificarEntidades } from "./html.ts";

/** Los archivos de un zip, por nombre. Soporta los métodos «almacenado» y «deflate». */
export function leerZip(buf: Buffer): Map<string, Buffer> {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error("no es un archivo zip válido");
  const n = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const out = new Map<string, Buffer>();
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("el zip está dañado");
    const metodo = buf.readUInt16LE(p + 10);
    const comprimido = buf.readUInt32LE(p + 20);
    const nombreLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const comentarioLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nombre = buf.toString("utf8", p + 46, p + 46 + nombreLen);
    const datos = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const crudo = buf.subarray(datos, datos + comprimido);
    if (metodo === 0) out.set(nombre, crudo);
    else if (metodo === 8) out.set(nombre, inflateRawSync(crudo));
    p += 46 + nombreLen + extraLen + comentarioLen;
  }
  return out;
}

/** El texto de un párrafo o celda: lo que hay en los <w:t>, con un espacio por cada tabulación o salto de línea. */
const texto = (xml: string): string => {
  let out = "";
  for (const m of xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:(?:tab|br|cr)\b[^>]*\/>/g)) out += m[1] !== undefined ? m[1] : " ";
  return decodificarEntidades(out).replace(/\s+/g, " ").trim();
};

function parrafo(xml: string): string {
  const estilo = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(xml)?.[1] ?? "";
  const t = texto(xml);
  if (!t) return "";
  const titulo = /^(?:Heading|Ttulo|Titre|Titel)\s*(\d)$/i.exec(estilo) ?? /^(?:Heading|Ttulo)(\d)$/i.exec(estilo);
  if (titulo) return `${"#".repeat(Math.min(6, Number(titulo[1])))} ${t}`;
  if (/^Title$/i.test(estilo)) return `# ${t}`;
  if (/<w:numPr>/.test(xml) || /^(ListParagraph|Listaconvietas|Prrafodelista)/i.test(estilo)) return `- ${t}`;
  return t;
}

export function docxAMarkdown(buf: Buffer): string[] {
  const zip = leerZip(buf);
  const doc = zip.get("word/document.xml");
  if (!doc) throw new Error("no es un documento de Word (falta word/document.xml)");
  const xml = doc.toString("utf8");
  const cuerpo = /<w:body>([\s\S]*)<\/w:body>/.exec(xml)?.[1] ?? xml;
  const bloques: string[] = [];
  for (const m of cuerpo.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>|<w:p\b[^>]*\/>/g)) {
    if (m[1] !== undefined) {
      const filas = [...m[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((r) =>
        [...r[1]!.matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((c) =>
          [...c[1]!.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((p) => texto(p[1]!)).filter(Boolean).join(" ").replace(/\|/g, "\\|"),
        ),
      );
      if (!filas.length) continue;
      const fila = (f: string[]) => `| ${f.join(" | ")} |`;
      bloques.push([fila(filas[0]!), `| ${filas[0]!.map(() => "---").join(" | ")} |`, ...filas.slice(1).map(fila)].join("\n"));
    } else if (m[2] !== undefined) {
      const p = parrafo(m[2]);
      if (p) bloques.push(p);
    }
  }
  if (!bloques.length) throw new Error("el documento de Word no tiene texto");
  const out: string[] = [];
  for (const b of bloques) {
    const lista = b.startsWith("- ") && out[out.length - 1]?.startsWith("- ");
    if (out.length && !lista) out.push("");
    out.push(...b.split("\n"));
  }
  return out;
}
