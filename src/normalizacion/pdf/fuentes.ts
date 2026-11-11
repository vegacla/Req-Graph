// Fuentes tipográficas de un PDF: cómo pasar los códigos que muestra el texto a caracteres y cuánto mide cada uno.

import { Documento, esFlujo } from "./objetos.ts";
import { Cad, Nom, type Dic } from "./sintaxis.ts";

export interface Glifo {
  /** El texto del código (puede ser vacío o varios caracteres). */
  texto: string;
  /** Ancho en milésimas de em. */
  ancho: number;
  /** Es el carácter de espacio (el que recibe el espaciado de palabras). */
  espacio: boolean;
  /** No se pudo traducir a un carácter. */
  desconocido: boolean;
}

// Nombres de glifos (los de Differences) para letras con tilde y símbolos habituales.
const NOMBRES_GLIFO: Record<string, string> = {
  space: " ", exclam: "!", quotedbl: '"', numbersign: "#", dollar: "$", percent: "%", ampersand: "&", quotesingle: "'",
  parenleft: "(", parenright: ")", asterisk: "*", plus: "+", comma: ",", hyphen: "-", minus: "−", period: ".", slash: "/",
  colon: ":", semicolon: ";", less: "<", equal: "=", greater: ">", question: "?", at: "@", bracketleft: "[", backslash: "\\",
  bracketright: "]", underscore: "_", braceleft: "{", bar: "|", braceright: "}", asciitilde: "~", bullet: "•", endash: "–",
  emdash: "—", quoteleft: "‘", quoteright: "’", quotedblleft: "“", quotedblright: "”", guillemotleft: "«", guillemotright: "»",
  ellipsis: "…", degree: "°", section: "§", ordfeminine: "ª", ordmasculine: "º", exclamdown: "¡", questiondown: "¿",
  multiply: "×", divide: "÷", periodcentered: "·", Euro: "€", fi: "ﬁ", fl: "ﬂ", copyright: "©", registered: "®",
  ntilde: "ñ", Ntilde: "Ñ", ccedilla: "ç", Ccedilla: "Ç", germandbls: "ß",
};
for (const [base, marcas] of Object.entries({
  acute: ["áéíóúýÁÉÍÓÚÝ", "aeiouyAEIOUY"],
  grave: ["àèìòùÀÈÌÒÙ", "aeiouAEIOU"],
  circumflex: ["âêîôûÂÊÎÔÛ", "aeiouAEIOU"],
  dieresis: ["äëïöüÿÄËÏÖÜ", "aeiouyAEIOU"],
  tilde: ["ãõÃÕ", "aoAO"],
})) {
  const [con, sin] = marcas as [string, string];
  [...con].forEach((ch, i) => (NOMBRES_GLIFO[`${sin[i]}${base}`] = ch));
}

function nombreAGlifo(n: string): string {
  if (NOMBRES_GLIFO[n]) return NOMBRES_GLIFO[n]!;
  if (n.length === 1) return n;
  const u = /^uni([0-9A-Fa-f]{4})$/.exec(n);
  if (u) return String.fromCharCode(parseInt(u[1]!, 16));
  return "";
}

const hexAUtf16 = (hex: string): string => {
  let out = "";
  for (let i = 0; i + 3 < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  if (hex.length === 2) out = String.fromCharCode(parseInt(hex, 16));
  return out;
};

/** Una tabla ToUnicode: código → texto, y cuántos bytes mide un código. */
export function leerCMap(texto: string): { mapa: Map<number, string>; bytes: number } {
  const mapa = new Map<number, string>();
  let bytes = 1;
  for (const m of texto.matchAll(/begincodespacerange([\s\S]*?)endcodespacerange/g)) {
    const h = /<([0-9A-Fa-f]+)>/.exec(m[1]!);
    if (h) bytes = Math.max(bytes, h[1]!.length / 2);
  }
  for (const m of texto.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const p of m[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g)) mapa.set(parseInt(p[1]!, 16), hexAUtf16(p[2]!));
  }
  for (const m of texto.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const p of m[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]*>|\[[^\]]*\])/g)) {
      const lo = parseInt(p[1]!, 16);
      const hi = parseInt(p[2]!, 16);
      const destino = p[3]!;
      if (destino.startsWith("[")) {
        [...destino.matchAll(/<([0-9A-Fa-f]*)>/g)].forEach((d, k) => mapa.set(lo + k, hexAUtf16(d[1]!)));
      } else {
        const base = hexAUtf16(/<([0-9A-Fa-f]*)>/.exec(destino)![1]!);
        for (let c = lo; c <= hi; c++) {
          const ult = base.charCodeAt(base.length - 1) + (c - lo);
          mapa.set(c, base.slice(0, -1) + String.fromCharCode(ult));
        }
      }
    }
  }
  return { mapa, bytes };
}

const decodificadorWin = new TextDecoder("windows-1252");

export class Fuente {
  bytes = 1;
  negrita = false;
  private mapa: Map<number, string> | null = null;
  private encoding: string[] | null = null; // para fuentes simples: código → texto por nombre de glifo
  private anchos = new Map<number, number>();
  private anchoDefecto = 0;
  private primero = 0;
  private cid = false;

  constructor(readonly doc: Documento, readonly dic: Dic) {
    const base = doc.nombre(dic.get("BaseFont")) ?? "";
    this.negrita = /bold|black|heavy|semibold/i.test(base);
    const subtipo = doc.nombre(dic.get("Subtype"));
    this.cid = subtipo === "Type0";

    const tu = doc.resolver(dic.get("ToUnicode"));
    if (esFlujo(tu)) {
      const c = leerCMap(doc.datos(tu).toString("latin1"));
      this.mapa = c.mapa;
      if (this.cid) this.bytes = Math.max(2, c.bytes);
    } else if (this.cid) this.bytes = 2;

    if (this.cid) {
      const desc = doc.dic(doc.lista(dic.get("DescendantFonts"))?.[0]);
      if (desc) {
        this.anchoDefecto = doc.numero(desc.get("DW"), 1000);
        this.leerW(doc.lista(desc.get("W")) ?? []);
        if (/bold|black|heavy/i.test(doc.nombre(desc.get("BaseFont")) ?? "")) this.negrita = true;
      }
    } else {
      this.primero = doc.numero(dic.get("FirstChar"));
      const anchos = doc.lista(dic.get("Widths")) ?? [];
      anchos.forEach((w, i) => this.anchos.set(this.primero + i, doc.numero(w)));
      const descr = doc.dic(dic.get("FontDescriptor"));
      this.anchoDefecto = descr ? doc.numero(descr.get("MissingWidth"), 0) : 0;
      this.leerEncoding(dic.get("Encoding"));
    }
  }

  private leerW(w: unknown[]) {
    for (let i = 0; i < w.length; ) {
      const a = this.doc.numero(w[i]);
      const sig = this.doc.resolver(w[i + 1]);
      if (Array.isArray(sig)) {
        sig.forEach((x, k) => this.anchos.set(a + k, this.doc.numero(x)));
        i += 2;
      } else {
        const b = this.doc.numero(w[i + 1]);
        const ancho = this.doc.numero(w[i + 2]);
        for (let c = a; c <= b && c - a < 70000; c++) this.anchos.set(c, ancho);
        i += 3;
      }
    }
  }

  private leerEncoding(enc: unknown) {
    const e = this.doc.resolver(enc);
    const base = new Array<string>(256);
    const nombre = e instanceof Nom ? e.n : this.doc.nombre(this.doc.dic(e)?.get("BaseEncoding"));
    for (let c = 0; c < 256; c++) base[c] = nombre === "MacRomanEncoding" ? new TextDecoder("macintosh").decode(Uint8Array.of(c)) : decodificadorWin.decode(Uint8Array.of(c));
    const dic = this.doc.dic(e);
    const dif = dic ? this.doc.lista(dic.get("Differences")) : null;
    if (dif) {
      let cod = 0;
      for (const d of dif) {
        const r = this.doc.resolver(d);
        if (typeof r === "number") cod = r;
        else if (r instanceof Nom) {
          const t = nombreAGlifo(r.n);
          if (t) base[cod] = t;
          cod++;
        }
      }
    }
    this.encoding = base;
  }

  /** Los glifos de una cadena mostrada con esta fuente. */
  glifos(c: Cad): Glifo[] {
    const out: Glifo[] = [];
    const b = c.b;
    for (let i = 0; i < b.length; i += this.bytes) {
      let cod = b.charCodeAt(i);
      if (this.bytes === 2) cod = (cod << 8) | (b.charCodeAt(i + 1) || 0);
      let texto = this.mapa?.get(cod);
      let desconocido = false;
      if (texto === undefined) {
        if (this.encoding && !this.cid) texto = this.encoding[cod] ?? "";
        else {
          texto = "�";
          desconocido = true;
        }
      }
      const ancho = this.anchos.get(cod) ?? this.anchoDefecto;
      out.push({ texto, ancho, espacio: this.bytes === 1 && cod === 32, desconocido });
    }
    return out;
  }
}
