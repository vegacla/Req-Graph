// req exportar: informes desde plantillas (Markdown, HTML o PDF) y CSV.

import { csvNodos, generar, markdownDe, type FormatoSalida, type PedidoInforme, type QueInforme } from "../../../servicios/informes.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

const QUE: QueInforme[] = ["informe", "spec", "trazabilidad", "propuesta", "alcance", "csv"];

export async function exportar(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const que = pos[1] as QueInforme | undefined;
  if (!que || !QUE.includes(que)) fallar("uso: req exportar informe|spec|trazabilidad|propuesta|alcance|csv  (ver `req help`)");
  const s = ctx.abrir();
  const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
  const formatos: FormatoSalida[] = ["md", ...(flags.pdf ? (["pdf"] as const) : flags.html ? (["html"] as const) : [])];
  const pedido: PedidoInforme = {
    que,
    desde: texto(flags.desde) ?? (que === "informe" ? pos[2] : undefined),
    hasta: texto(flags.hasta),
    at: texto(flags.at),
    id: que === "propuesta" ? pos[2] : undefined,
    baseline: que === "alcance" ? (pos[2] ?? texto(flags.baseline)) : undefined,
    eliminados: !!flags.deleted,
    plantilla: texto(flags.plantilla),
    formatos,
  };
  try {
    if (flags.stdout) return void process.stdout.write(que === "csv" ? csvNodos(s, pedido.at, !!pedido.eliminados) : markdownDe(s, pedido));
    const archivos = await generar(s, pedido);
    return salida(json, { archivos }, () => archivos.map((a) => `generado ${a.ruta}`).join("\n"));
  } catch (e) {
    fallar((e as Error).message);
  }
}
