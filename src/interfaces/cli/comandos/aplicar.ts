// req apply: valida y aplica un changeset (todo o nada).

import { leerEntrada, fallar, salida, type Contexto } from "../contexto.ts";
import * as F from "../formato.ts";

export async function apply(ctx: Contexto) {
  const { pos, flags, json } = ctx;
  const texto = await leerEntrada(pos[1]);
  let input: unknown;
  try {
    input = JSON.parse(texto);
  } catch (e) {
    fallar(`apply: JSON inválido: ${(e as Error).message}`);
  }
  const s = ctx.abrir();
  const r = s.aplicar(input, {
    dryRun: !!flags["dry-run"],
    autor: (flags.autor as string) ?? process.env.REQ_AUTOR,
  });
  salida(json, r, () => F.resultadoTexto(r));
  if (!r.ok) process.exit(2);
  return;
}
