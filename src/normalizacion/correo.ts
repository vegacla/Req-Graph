// Correo (.eml): los encabezados que importan y el cuerpo en texto. Los adjuntos no se incluyen.

import { htmlAMarkdown } from "./html.ts";
import { aBloques, unirBloques } from "./texto.ts";

interface Parte {
  cabeceras: Map<string, string>;
  cuerpo: Buffer;
}

function dividir(buf: Buffer): Parte {
  const s = buf.toString("latin1");
  const m = /\r?\n\r?\n/.exec(s);
  const cab = m ? s.slice(0, m.index) : s;
  const cuerpo = m ? buf.subarray(m.index + m[0].length) : Buffer.alloc(0);
  const cabeceras = new Map<string, string>();
  for (const l of cab.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = l.indexOf(":");
    if (i > 0) cabeceras.set(l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim());
  }
  return { cabeceras, cuerpo };
}

const decodificarCharset = (b: Buffer, charset: string | undefined) => {
  try {
    return new TextDecoder((charset ?? "utf-8").toLowerCase().replace(/^iso-8859-1$/, "windows-1252")).decode(b);
  } catch {
    return new TextDecoder("utf-8").decode(b);
  }
};

/** «=?utf-8?B?…?=» y «=?iso-8859-1?Q?…?=» en un encabezado. */
function palabras(v: string): string {
  return v.replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, cs: string, tipo: string, dato: string) => {
    const bytes = tipo.toLowerCase() === "b" ? Buffer.from(dato, "base64") : Buffer.from(dato.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_x, h) => String.fromCharCode(parseInt(h, 16))), "latin1");
    return decodificarCharset(bytes, cs);
  });
}

function aBytes(parte: Parte): Buffer {
  const cte = (parte.cabeceras.get("content-transfer-encoding") ?? "").toLowerCase();
  if (cte === "base64") return Buffer.from(parte.cuerpo.toString("latin1").replace(/\s+/g, ""), "base64");
  if (cte === "quoted-printable") {
    const s = parte.cuerpo.toString("latin1").replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(s, "latin1");
  }
  return parte.cuerpo;
}

/** El texto del cuerpo: la parte text/plain, o el HTML convertido si solo hay HTML. */
function cuerpoTexto(parte: Parte): string[] | null {
  const tipo = parte.cabeceras.get("content-type") ?? "text/plain";
  const mime = tipo.split(";")[0]!.trim().toLowerCase();
  if (mime.startsWith("multipart/")) {
    const borde = /boundary="?([^";]+)"?/i.exec(tipo)?.[1];
    if (!borde) return null;
    const partes = parte.cuerpo
      .toString("latin1")
      .split(`--${borde}`)
      .slice(1)
      .filter((p) => !p.startsWith("--"))
      .map((p) => dividir(Buffer.from(p.replace(/^\r?\n/, ""), "latin1")));
    let html: string[] | null = null;
    for (const p of partes) {
      const r = cuerpoTexto(p);
      if (!r) continue;
      if ((p.cabeceras.get("content-type") ?? "").toLowerCase().startsWith("text/plain") || (p.cabeceras.get("content-type") ?? "").toLowerCase().startsWith("multipart/")) return r;
      html ??= r;
    }
    return html;
  }
  if (!mime.startsWith("text/")) return null;
  if ((parte.cabeceras.get("content-disposition") ?? "").toLowerCase().startsWith("attachment")) return null;
  const charset = /charset="?([^";]+)"?/i.exec(tipo)?.[1];
  const texto = decodificarCharset(aBytes(parte), charset);
  return mime === "text/html" ? htmlAMarkdown(texto) : unirBloques(aBloques(texto, false));
}

export function correoAMarkdown(buf: Buffer): string[] {
  const raiz = dividir(buf);
  const dato = (k: string) => palabras(raiz.cabeceras.get(k) ?? "").trim();
  const cabecera = [
    ["De", dato("from")],
    ["Para", dato("to")],
    ["Cc", dato("cc")],
    ["Fecha", dato("date")],
    ["Asunto", dato("subject")],
  ].filter(([, v]) => v);
  if (!cabecera.length) throw new Error("no parece un correo: faltan los encabezados (De, Para, Fecha, Asunto)");
  const cuerpo = cuerpoTexto(raiz) ?? [];
  const out: string[] = [];
  cabecera.forEach(([k, v], i) => {
    if (i) out.push("");
    out.push(`**${k}:** ${v}`);
  });
  if (cuerpo.length) out.push("", ...cuerpo);
  return out;
}
