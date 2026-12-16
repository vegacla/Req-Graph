// req formato: imprime el contrato vivo del JSON (JSON Schema y ejemplo), con los atributos y límites del proyecto.

import { EJEMPLO, esquemaChangeset } from "../../../contrato/formato.ts";
import { atributosDeclarados } from "../../../workspace/workspace.ts";
import type { Contexto } from "../contexto.ts";

export async function formato(ctx: Contexto) {
  const { flags } = ctx;
  if (flags.ejemplo) return void console.log(JSON.stringify(EJEMPLO, null, 2));
  let atributos;
  try {
    const dir = ctx.rutaDb() ? ctx.abrir().dir : null;
    atributos = dir ? atributosDeclarados(dir) : undefined;
  } catch {
    atributos = undefined; // sin proyecto: el contrato general
  }
  const esquema = esquemaChangeset(atributos);
  if (flags.schema) return void console.log(JSON.stringify(esquema, null, 2));
  console.log(
    [
      "Contrato del JSON de `req apply` y `req propuesta crear` (es lo que valida el sistema).",
      "Flujo: `req normalizar ARCHIVO` → lee el .md normalizado → cita por número de línea en \"referencias\".",
      "",
      "--- JSON Schema ---",
      JSON.stringify(esquema, null, 2),
      "",
      "--- Ejemplo ---",
      JSON.stringify(EJEMPLO, null, 2),
    ].join("\n"),
  );
}
