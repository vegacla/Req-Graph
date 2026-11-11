#!/usr/bin/env bun
// Punto de entrada del comando `req`. Toda la lógica está en src/interfaces/cli/.

import { fallar } from "./interfaces/cli/contexto.ts";
import { main } from "./interfaces/cli/main.ts";

main(process.argv.slice(2)).catch((e) => fallar(e instanceof Error ? e.message : String(e)));
