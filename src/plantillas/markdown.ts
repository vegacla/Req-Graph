// Markdown a HTML, sin dependencias, para los elementos que usan los informes: títulos, párrafos, listas anidadas,
// tablas, citas, bloques de código, línea horizontal y, en línea, negrita, cursiva, tachado, código y enlaces.

const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Formato en línea. El texto ya se escapa aquí, así que lo que llega no puede inyectar HTML. */
export function enLinea(texto: string): string {
  const codigo: string[] = [];
  let t = escapar(texto).replace(/`([^`]+)`/g, (_, c) => `\u0000${codigo.push(`<code>${c}</code>`) - 1}\u0000`);
  t = t
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|[^)\s:]+)(?:\s+&quot;(.*?)&quot;)?\)/g, (_, txt, url, titulo) => `<a href="${url}"${titulo ? ` title="${titulo}"` : ""}>${txt}</a>`);
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => codigo[Number(i)]!);
}

const reTabla = /^\s*\|.*\|\s*$/;
const reSeparador = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const reItem = /^(\s*)([-*]|\d+\.)\s+(.*)$/;

function celdas(linea: string): string[] {
  return linea.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function tabla(lineas: string[]): string {
  const [cab, sep, ...filas] = lineas as [string, string, ...string[]];
  const alinear = celdas(sep).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : ""));
  const td = (tag: string, c: string, i: number) => `<${tag}${alinear[i] ? ` style="text-align:${alinear[i]}"` : ""}>${enLinea(c)}</${tag}>`;
  return (
    "<table><thead><tr>" + celdas(cab).map((c, i) => td("th", c, i)).join("") + "</tr></thead><tbody>" +
    filas.map((f) => "<tr>" + celdas(f).map((c, i) => td("td", c, i)).join("") + "</tr>").join("") +
    "</tbody></table>"
  );
}

/** Una lista (con sublistas por sangría) que empieza en `lineas[i]`; devuelve el HTML y la línea siguiente. */
function lista(lineas: string[], i: number): [string, number] {
  const base = reItem.exec(lineas[i]!)![1]!.length;
  const ordenada = /\d+\./.test(reItem.exec(lineas[i]!)![2]!);
  const etiqueta = ordenada ? "ol" : "ul";
  let html = `<${etiqueta}>`;
  while (i < lineas.length) {
    const m = reItem.exec(lineas[i]!);
    if (!m || m[1]!.length < base) break;
    if (m[1]!.length > base) {
      // sublista dentro del elemento anterior
      const [sub, sig] = lista(lineas, i);
      html = html.replace(/<\/li>$/, "") + sub + "</li>";
      i = sig;
      continue;
    }
    html += `<li>${enLinea(m[3]!)}</li>`;
    i++;
  }
  return [html + `</${etiqueta}>`, i];
}

export function markdownAHtml(md: string): string {
  const lineas = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lineas.length) {
    const l = lineas[i]!;
    if (l.trim() === "") {
      i++;
      continue;
    }
    if (/^```/.test(l.trim())) {
      const buf: string[] = [];
      i++;
      while (i < lineas.length && !/^```/.test(lineas[i]!.trim())) buf.push(lineas[i++]!);
      i++;
      out.push(`<pre><code>${escapar(buf.join("\n"))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) {
      out.push(`<h${h[1]!.length}>${enLinea(h[2]!)}</h${h[1]!.length}>`);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) {
      out.push("<hr>");
      i++;
      continue;
    }
    if (reTabla.test(l) && i + 1 < lineas.length && reSeparador.test(lineas[i + 1]!)) {
      const buf = [l, lineas[i + 1]!];
      i += 2;
      while (i < lineas.length && reTabla.test(lineas[i]!)) buf.push(lineas[i++]!);
      out.push(tabla(buf));
      continue;
    }
    if (reItem.test(l)) {
      const [html, sig] = lista(lineas, i);
      out.push(html);
      i = sig;
      continue;
    }
    if (/^>\s?/.test(l)) {
      const buf: string[] = [];
      while (i < lineas.length && /^>\s?/.test(lineas[i]!)) buf.push(lineas[i++]!.replace(/^>\s?/, ""));
      out.push(`<blockquote>${markdownAHtml(buf.join("\n"))}</blockquote>`);
      continue;
    }
    const buf: string[] = [];
    while (i < lineas.length && lineas[i]!.trim() !== "" && !/^(#{1,6}\s|```|>)/.test(lineas[i]!) && !reItem.test(lineas[i]!) && !(reTabla.test(lineas[i]!) && i + 1 < lineas.length && reSeparador.test(lineas[i + 1]!))) buf.push(lineas[i++]!.trim());
    out.push(`<p>${enLinea(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}

const ESTILOS = `
  :root { color-scheme: light; }
  body { font: 11pt/1.5 "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif; color: #1c1d21; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; }
  h1 { font-size: 20pt; margin: 0 0 .6rem; } h2 { font-size: 14pt; margin: 1.6rem 0 .4rem; border-bottom: 1px solid #d6d8de; padding-bottom: .2rem; }
  h3 { font-size: 12pt; margin: 1.2rem 0 .3rem; } h4, h5, h6 { font-size: 11pt; margin: 1rem 0 .2rem; }
  p { margin: .4rem 0; } ul, ol { margin: .3rem 0; padding-left: 1.4rem; } li { margin: .15rem 0; }
  code { font: 10pt Consolas, "Cascadia Mono", monospace; background: #f1f2f5; padding: 0 .25rem; border-radius: 3px; }
  pre { background: #f1f2f5; padding: .6rem .8rem; border-radius: 4px; overflow: auto; } pre code { background: none; padding: 0; }
  table { border-collapse: collapse; margin: .6rem 0; } th, td { border: 1px solid #d6d8de; padding: .25rem .6rem; } th { background: #f1f2f5; }
  blockquote { margin: .5rem 0; padding: 0 .9rem; border-left: 3px solid #d6d8de; color: #4a4d55; } hr { border: 0; border-top: 1px solid #d6d8de; }
  del { color: #8a8d96; }
  @page { size: A4; margin: 18mm 16mm; }
  @media print { body { margin: 0; max-width: none; padding: 0; } h1, h2, h3 { break-after: avoid; } li, tr { break-inside: avoid; } }
`;

/** Documento HTML completo (con estilos de impresión) a partir de Markdown. */
export function documentoHtml(md: string, titulo: string): string {
  return `<!doctype html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapar(titulo)}</title>\n<style>${ESTILOS}</style>\n</head>\n<body>\n${markdownAHtml(md)}\n</body>\n</html>\n`;
}
