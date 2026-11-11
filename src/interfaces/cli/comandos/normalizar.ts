// req normalizar: pasa el material original a Markdown, de forma determinista y sin cambiar el contenido.

import { normalizarArchivo } from "../../../servicios/normalizar.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function normalizar(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const origen = pos[1];
  if (!origen) fallar("uso: req normalizar ARCHIVO [--stdout] [--json]   (formatos: pdf, docx, md, txt, vtt, srt, eml, html)");
  try {
    if (flags.stdout) return void process.stdout.write(normalizarArchivo(origen).markdown);
    const s = ctx.abrir();
    const r = s.normalizar(origen);
    const { resultado: n } = r;
    return salida(
      json,
      { original: r.original, normalizada: r.normalizada, lineas: n.lineas, paginas: n.paginas ?? null, herramienta: n.herramienta, advertencias: n.advertencias, nueva: r.nueva },
      () =>
        [
          `original:    ${r.original.ruta}  (sha256 ${r.original.sha256.slice(0, 12)}…)`,
          `normalizado: ${r.normalizada.ruta}  (${n.lineas} líneas, sha256 ${r.normalizada.sha256.slice(0, 12)}…)${r.nueva ? "" : "  — ya existía, sin cambios"}`,
          `herramienta: ${n.herramienta}${n.paginas ? ` · ${n.paginas.length} páginas` : ""}`,
          ...(n.paginas ? [`páginas → líneas: ${n.paginas.map((p) => `${p.numero}→${p.desde}-${p.hasta}`).join("  ")}`] : []),
          ...n.advertencias.map((a) => `aviso: ${a}`),
          "(el agente lee solo el normalizado; cita las líneas por su número)",
        ].join("\n"),
    );
  } catch (e) {
    fallar((e as Error).message);
  }
}
