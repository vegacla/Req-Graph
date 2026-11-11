// req serve: levanta el visor.

import { existsSync } from "node:fs";
import * as W from "../../../workspace/workspace.ts";
import { fallar, type Contexto } from "../contexto.ts";

export async function serve(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const { servir, servirWorkspace } = await import("../../http/servidor.ts");
  const puerto = flags.port ? Number(flags.port) : 3000;
  const explicito = flags.db || process.env.REQ_DB || flags.proyecto || process.env.REQ_PROYECTO;
  const p = explicito ? ctx.rutaDb() : null;
  if (p) {
    if (!existsSync(p)) fallar(`no existe la base ${p}`);
    servir(p, puerto);
  } else if (W.listarProyectos().length) {
    servirWorkspace(puerto);
  } else {
    const local = ctx.rutaDb();
    if (!local || !existsSync(local)) fallar(`no hay proyectos. Crea uno con \`req proyecto crear cliente/proyecto\``);
    servir(local, puerto);
  }
  return;
}
