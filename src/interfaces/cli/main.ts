// CLI `req`: herramientas para que un LLM (o una persona) construya y consulte el grafo.

import { AYUDA, AYUDA_APPLY } from "./ayuda.ts";
import { apply } from "./comandos/aplicar.ts";
import { exportar } from "./comandos/exportar.ts";
import { importar } from "./comandos/importar.ts";
import { formato } from "./comandos/formato.ts";
import { normalizar } from "./comandos/normalizar.ts";
import { baseline, diff, history, log, search, show, tree } from "./comandos/lectura.ts";
import { pendiente, propuesta } from "./comandos/propuesta.ts";
import { init, proyecto } from "./comandos/proyecto.ts";
import { serve } from "./comandos/serve.ts";
import { usuario } from "./comandos/usuario.ts";
import { Contexto, fallar, parsear } from "./contexto.ts";

export async function main(argv: string[]) {
  const args = parsear(argv);
  const { pos, flags } = args;
  const cmd = pos[0];

  if (!cmd || cmd === "help" || (flags.help && !cmd)) {
    console.log(pos[1] === "apply" ? AYUDA_APPLY : AYUDA);
    return;
  }
  if (flags.help && cmd === "apply") return console.log(AYUDA_APPLY);
  if (flags.help) return console.log(AYUDA);

  const ctx = new Contexto(args);
  try {
    switch (cmd) {
      case "init": return await init(ctx);
      case "tree": return await tree(ctx);
      case "show": return await show(ctx);
      case "history": return await history(ctx);
      case "search": return await search(ctx);
      case "diff": return await diff(ctx);
      case "apply": return await apply(ctx);
      case "proyecto":
      case "proyectos": return await proyecto(ctx);
      case "usuario":
      case "usuarios": return await usuario(ctx);
      case "pendiente":
      case "pendientes": return await pendiente(ctx);
      case "propuesta":
      case "propuestas": return await propuesta(ctx);
      case "importar": return await importar(ctx);
      case "exportar": return await exportar(ctx);
      case "normalizar": return await normalizar(ctx);
      case "formato": return await formato(ctx);
      case "baseline": return await baseline(ctx);
      case "log": return await log(ctx);
      case "serve": return await serve(ctx);
      default: return fallar(`comando desconocido "${cmd}". Usa \`req help\``);
    }
  } finally {
    // `serve` mantiene el proceso vivo con su propio servidor; el resto cierra las bases volcando el WAL al .db
    ctx.cerrar();
  }
}
