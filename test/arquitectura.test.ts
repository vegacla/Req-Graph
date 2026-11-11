// Reglas de dependencia entre las capas del backend (ver docs/Plan de refactor del backend.md, sección 2).
// Cada capa solo puede importar a las que se indican; lo demás es un error. Las carpetas que aún no existen se
// ignoran, así la regla se activa sola a medida que avanza el refactor.

import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";

const SRC = join(import.meta.dir, "..", "src");

/** capa → capas del proyecto que puede importar (además de sí misma). */
const PERMITIDO: Record<string, string[]> = {
  dominio: [],
  datos: ["dominio"],
  servicios: ["dominio", "datos", "workspace", "plantillas", "normalizacion"],
  normalizacion: ["dominio"],
  plantillas: ["dominio"],
  workspace: ["dominio"],
  contrato: ["dominio"],
  interfaces: ["servicios", "contrato", "dominio", "workspace"],
};

/** Módulos de Bun o de Node que el dominio puro no puede usar. */
const PROHIBIDO_EN_DOMINIO = /^(bun:|node:)/;

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    return statSync(ruta).isDirectory() ? archivos(ruta) : ruta.endsWith(".ts") ? [ruta] : [];
  });
}

const importaciones = (ruta: string) =>
  [...readFileSync(ruta, "utf8").matchAll(/(?:import|export)\s[^"']*?from\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)].map(
    (m) => m[1] ?? m[2]!,
  );

describe("capas del backend", () => {
  for (const [capa, permitidas] of Object.entries(PERMITIDO)) {
    const dir = join(SRC, capa);
    if (!existsSync(dir)) continue;
    test(`${capa} solo importa ${permitidas.length ? permitidas.join(", ") : "tipos y a sí misma"}`, () => {
      const faltas: string[] = [];
      for (const f of archivos(dir)) {
        for (const imp of importaciones(f)) {
          if (capa === "dominio" && PROHIBIDO_EN_DOMINIO.test(imp)) faltas.push(`${relative(SRC, f)} importa ${imp}`);
          if (!imp.startsWith(".")) continue;
          const destino = relative(SRC, resolve(dirname(f), imp)).split(/[\/]/)[0]!;
          const esCapa = destino in PERMITIDO;
          if (esCapa && destino !== capa && !permitidas.includes(destino)) faltas.push(`${relative(SRC, f)} importa ${imp} (${destino})`);
        }
      }
      expect(faltas).toEqual([]);
    });
  }

  test("el analizador de imports funciona", () => {
    const hay = archivos(SRC).some((f) => importaciones(f).length > 0);
    expect(hay).toBe(true);
  });
});
