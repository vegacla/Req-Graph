// Genera src/styles/generated/tokens.css desde tokens/tokens.json.  Uso: `bun run web:tokens`
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { generarCss, type Tokens } from "./tokens.ts";

const raiz = join(import.meta.dirname, "..");
const tokens = JSON.parse(readFileSync(join(raiz, "tokens", "tokens.json"), "utf8")) as Tokens;
const destino = join(raiz, "src", "styles", "generated", "tokens.css");
mkdirSync(join(destino, ".."), { recursive: true });
writeFileSync(destino, generarCss(tokens), "utf8");
console.log(`tokens: ${destino}`);
