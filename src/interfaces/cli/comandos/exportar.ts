// req exportar: informe de cambios, especificación y CSV.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { csvNodos, informeMarkdown, specMarkdown } from "../../../servicios/informes.ts";
import * as W from "../../../workspace/workspace.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function exportar(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const que = pos[1];
  const dir = ctx.dir();
  const s = ctx.abrir();
  const titulo = s.titulo;
  let contenido: string;
  let sub: string;
  let nombre: string;
  const hoy = W.fechaHoy();
  if (que === "informe") {
    const desde = (flags.desde as string) ?? pos[2];
    if (!desde) fallar("uso: req exportar informe --desde BASELINE|cs:N|fecha [--hasta M]");
    const hasta = (flags.hasta as string) ?? "actual";
    contenido = informeMarkdown(s, desde, hasta, titulo ? `Cambios de alcance — ${titulo}` : "");
    sub = "informes";
    nombre = `${hoy}-${W.nombreSeguro(desde)}-a-${W.nombreSeguro(hasta)}.md`;
  } else if (que === "spec") {
    contenido = specMarkdown(s, flags.at as string, titulo ? `Especificación — ${titulo}` : "");
    sub = "specs";
    nombre = `${hoy}-spec-${W.nombreSeguro((flags.at as string) ?? "actual")}.md`;
  } else if (que === "csv") {
    contenido = csvNodos(s, flags.at as string, !!flags.deleted);
    sub = "csv";
    nombre = `${hoy}-nodos-${W.nombreSeguro((flags.at as string) ?? "actual")}.csv`;
  } else fallar("uso: req exportar informe|spec|csv  (ver `req help`)");
  if (flags.stdout) return void process.stdout.write(contenido);
  mkdirSync(join(dir, "exports", sub), { recursive: true });
  const destino = W.rutaLibre(join(dir, "exports", sub), nombre);
  writeFileSync(destino, contenido, "utf8");
  const rel = W.relativo(dir, destino);
  return salida(json, { ruta: rel, absoluta: destino }, () => `generado ${rel}`);
}
