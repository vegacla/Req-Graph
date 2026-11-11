// Markdown y texto plano: una unidad por línea. Los párrafos partidos en varias líneas se unen en una sola, y cada
// título, elemento de lista, fila de tabla o línea de código ocupa la suya; el contenido no cambia.

const FUNDAS = /^\s*(```|~~~)/;

export function decodificar(buf: Buffer): string {
  const sinBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf ? buf.subarray(3) : buf;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(sinBom);
  } catch {
    return new TextDecoder("windows-1252").decode(sinBom);
  }
}

/** Saltos de línea unificados, sin espacios al final y sin líneas en blanco al principio ni al final. */
export const limpiar = (t: string): string => t.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");

/** Junta líneas en bloques de una línea cada uno, separados por una línea en blanco. */
export function aBloques(texto: string, markdown: boolean): string[] {
  const lineas = limpiar(texto).split("\n");
  const bloques: string[] = [];
  let actual: string[] = [];
  let enCodigo = false;
  const cerrar = () => {
    if (actual.length) bloques.push(actual.join(" ").replace(/\s+/g, " ").trim());
    actual = [];
  };
  for (const l of lineas) {
    if (markdown && FUNDAS.test(l)) {
      cerrar();
      enCodigo = !enCodigo;
      bloques.push(l.trim());
      continue;
    }
    if (enCodigo) {
      bloques.push(l);
      continue;
    }
    if (l.trim() === "") {
      cerrar();
      continue;
    }
    const nuevo =
      /^\s*([-*+]|\d+[.)])\s+/.test(l) ||
      (markdown && (/^#{1,6}\s/.test(l) || /^\s*\|/.test(l) || /^\s*>/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l)));
    if (nuevo) {
      cerrar();
      actual = [l.trim()];
      // un título, una fila de tabla, una cita o una línea horizontal no admite continuación
      if (markdown && (/^#{1,6}\s/.test(l) || /^\s*\|/.test(l) || /^\s*>/.test(l) || /^\s*([-*_])(\s*\1){2,}\s*$/.test(l))) cerrar();
    } else actual.push(l.trim());
  }
  cerrar();
  return bloques;
}

/** Une los bloques con una línea en blanco entre ellos; las líneas de código seguidas no se separan. */
export function unirBloques(bloques: string[]): string[] {
  const out: string[] = [];
  let codigo = false;
  for (const b of bloques) {
    const marca = FUNDAS.test(b);
    const filaDeTabla = b.startsWith("|") && out.length > 0 && out[out.length - 1]!.startsWith("|");
    if (out.length && !codigo && !filaDeTabla) out.push(""); // dentro de un bloque de código no se separa nada
    out.push(b);
    if (marca) codigo = !codigo;
  }
  return out;
}

export function textoAMarkdown(buf: Buffer, markdown: boolean): string[] {
  return unirBloques(aBloques(decodificar(buf), markdown));
}
