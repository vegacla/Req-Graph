// HTML a Markdown, sin dependencias: títulos, párrafos, listas, tablas y el texto, sin estilos ni scripts.

const ENTIDADES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", iexcl: "¡", iquest: "¿", aacute: "á", eacute: "é", iacute: "í",
  oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", ntilde: "ñ", Ntilde: "Ñ",
  uuml: "ü", Uuml: "Ü", ordm: "º", ordf: "ª", deg: "°", laquo: "«", raquo: "»", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", copy: "©", reg: "®", euro: "€", middot: "·", bull: "•",
};

export function decodificarEntidades(t: string): string {
  return t.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTIDADES[e] ?? m;
  });
}

const ESPACIOS = (t: string) => t.replace(/\s+/g, " ").trim();

/** El HTML como líneas de Markdown, una unidad por línea. */
export function htmlAMarkdown(html: string): string[] {
  let h = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|head|noscript)[\s\S]*?<\/\1>/gi, "");
  const bloques: string[] = [];
  const fila: string[] = [];
  let celdas: string[] | null = null;
  let filasTabla = 0;
  let texto = "";
  let prefijo = "";
  const vaciar = () => {
    const t = ESPACIOS(decodificarEntidades(texto));
    if (t) bloques.push(prefijo + t);
    texto = "";
    prefijo = "";
  };
  for (const m of h.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*>|([^<]+)/g)) {
    if (m[3] !== undefined) {
      texto += m[3];
      continue;
    }
    const cierre = m[1] === "/";
    const tag = m[2]!.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      vaciar();
      if (!cierre) prefijo = `${"#".repeat(Number(tag[1]))} `;
      else vaciar();
    } else if (tag === "li") {
      vaciar();
      if (!cierre) prefijo = "- ";
    } else if (tag === "td" || tag === "th") {
      if (cierre && celdas) {
        celdas.push(ESPACIOS(decodificarEntidades(texto)).replace(/\|/g, "\\|"));
        texto = "";
      } else vaciar();
    } else if (tag === "tr") {
      if (!cierre) {
        vaciar();
        celdas = fila;
        celdas.length = 0;
      } else if (celdas) {
        bloques.push(`| ${celdas.join(" | ")} |`);
        if (filasTabla++ === 0) bloques.push(`| ${celdas.map(() => "---").join(" | ")} |`);
        celdas = null;
      }
    } else if (tag === "table") {
      vaciar();
      if (!cierre) filasTabla = 0;
    } else if (/^(p|div|br|ul|ol|section|article|blockquote|pre|header|footer|tr|dt|dd)$/.test(tag)) vaciar();
  }
  vaciar();
  // las filas de una tabla van seguidas; lo demás, separado por una línea en blanco
  const out: string[] = [];
  for (const b of bloques) {
    const tabla = b.startsWith("| ");
    const antes = out[out.length - 1];
    if (out.length && !(tabla && antes?.startsWith("| "))) out.push("");
    out.push(b);
  }
  return out;
}
