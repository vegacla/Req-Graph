// Sintaxis de PDF: valores de objetos y operadores de los flujos de contenido. Un solo lector para ambos.

export class Nom {
  constructor(readonly n: string) {}
}
export class Ref {
  constructor(readonly num: number) {}
}
/** Cadena de bytes (en latin1): su significado depende de la fuente que la muestre. */
export class Cad {
  constructor(readonly b: string) {}
}
export class Op {
  constructor(readonly op: string) {}
}
export type Dic = Map<string, unknown>;
export type Valor = number | boolean | null | Nom | Ref | Cad | Op | Dic | Valor[];

const ESPACIO = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

const esEspacio = (c: number) => ESPACIO.has(c);
const esRegular = (c: number) => !ESPACIO.has(c) && !DELIM.has(c);

export function saltar(s: string, i: number): number {
  while (i < s.length) {
    const c = s.charCodeAt(i);
    if (esEspacio(c)) i++;
    else if (c === 0x25) {
      while (i < s.length && s.charCodeAt(i) !== 10 && s.charCodeAt(i) !== 13) i++;
    } else break;
  }
  return i;
}

function leerCadenaLiteral(s: string, i: number): [Cad, number] {
  let nivel = 1;
  let out = "";
  i++;
  while (i < s.length && nivel > 0) {
    const c = s[i]!;
    if (c === "\\") {
      const n = s[i + 1]!;
      i += 2;
      if (n === "n") out += "\n";
      else if (n === "r") out += "\r";
      else if (n === "t") out += "\t";
      else if (n === "b") out += "\b";
      else if (n === "f") out += "\f";
      else if (n >= "0" && n <= "7") {
        let oct = n;
        while (oct.length < 3 && s[i]! >= "0" && s[i]! <= "7") oct += s[i++];
        out += String.fromCharCode(parseInt(oct, 8) & 255);
      } else if (n === "\r") {
        if (s[i] === "\n") i++;
      } else if (n !== "\n") out += n;
    } else {
      i++;
      if (c === "(") {
        nivel++;
        out += c;
      } else if (c === ")") {
        nivel--;
        if (nivel > 0) out += c;
      } else out += c;
    }
  }
  return [new Cad(out), i];
}

function leerCadenaHex(s: string, i: number): [Cad, number] {
  const fin = s.indexOf(">", i);
  let hex = s.slice(i + 1, fin).replace(/[^0-9a-fA-F]/g, "");
  if (hex.length % 2) hex += "0";
  let out = "";
  for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt(hex.slice(k, k + 2), 16));
  return [new Cad(out), fin + 1];
}

/**
 * Lee un valor. En un flujo de contenido (`contenido = true`) no hay referencias y toda palabra que no es un número ni
 * una constante es un operador.
 */
export function leerValor(s: string, i: number, contenido = false): [Valor, number] {
  i = saltar(s, i);
  const c = s.charCodeAt(i);
  if (c === 0x28) return leerCadenaLiteral(s, i);
  if (c === 0x3c && s.charCodeAt(i + 1) === 0x3c) {
    const d: Dic = new Map();
    i += 2;
    while (true) {
      i = saltar(s, i);
      if (i >= s.length) break;
      if (s.charCodeAt(i) === 0x3e && s.charCodeAt(i + 1) === 0x3e) {
        i += 2;
        break;
      }
      const [k, j] = leerValor(s, i, contenido);
      if (!(k instanceof Nom)) {
        i = j;
        continue;
      }
      const [v, j2] = leerValor(s, j, contenido);
      d.set(k.n, v);
      i = j2;
    }
    return [d, i];
  }
  if (c === 0x3c) return leerCadenaHex(s, i);
  if (c === 0x5b) {
    const a: Valor[] = [];
    i++;
    while (true) {
      i = saltar(s, i);
      if (i >= s.length) break;
      if (s.charCodeAt(i) === 0x5d) {
        i++;
        break;
      }
      const [v, j] = leerValor(s, i, contenido);
      a.push(v);
      i = j;
    }
    return [a, i];
  }
  if (c === 0x2f) {
    let j = i + 1;
    while (j < s.length && esRegular(s.charCodeAt(j))) j++;
    const n = s.slice(i + 1, j).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return [new Nom(n), j];
  }
  // número, constante u operador
  let j = i;
  while (j < s.length && esRegular(s.charCodeAt(j))) j++;
  if (j === i) return [new Op(s[i] ?? ""), i + 1]; // delimitador suelto (p. ej. «)» o «>»): se salta
  const palabra = s.slice(i, j);
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(palabra)) {
    const n = Number(palabra);
    if (!contenido && Number.isInteger(n) && n >= 0) {
      const m = /^\s+(\d+)\s+R(?![\w])/.exec(s.slice(j, j + 24));
      if (m) return [new Ref(n), j + m[0].length];
    }
    return [n, j];
  }
  if (palabra === "true") return [true, j];
  if (palabra === "false") return [false, j];
  if (palabra === "null") return [null, j];
  return [new Op(palabra), j];
}
