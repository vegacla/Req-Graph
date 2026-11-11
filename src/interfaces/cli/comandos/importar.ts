// req importar: guarda el material de entrada en el proyecto y lo registra como fuente.

import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as W from "../../../workspace/workspace.ts";
import { fallar, salida, type Contexto } from "../contexto.ts";

export async function importar(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const origen = pos[1];
  if (!origen) fallar("uso: req importar ARCHIVO [--tipo transcripcion|correo|documento|changeset] [--nombre NOMBRE]");
  const dir = ctx.dir();
  let ruta = origen;
  let nombre = flags.nombre as string | undefined;
  if (origen === "-") {
    if (!nombre) fallar("importar: con stdin indica --nombre (p. ej. --nombre reunion-kickoff.md)");
    const tmp = join(dir, ".importando.tmp");
    writeFileSync(tmp, await Bun.stdin.text());
    ruta = tmp;
  } else if (!existsSync(origen)) fallar(`importar: no existe ${origen}`);
  const tipo = (flags.tipo as W.TipoImport | undefined) ?? W.inferirTipoImport(nombre ?? origen);
  if (!(tipo in W.IMPORTS)) fallar(`importar: tipo "${tipo}" no válido. Usa ${Object.keys(W.IMPORTS).join(", ")}`);
  const rel = ctx.abrir().importar(ruta, tipo, nombre);
  if (origen === "-") unlinkSync(ruta);
  return salida(json, { tipo, ruta: rel, absoluta: join(dir, rel) }, () => `${rel}\n(úsalo como "origen" del changeset)`);
}
