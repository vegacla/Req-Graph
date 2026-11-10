// Guardas del repositorio: reglas de arquitectura del plan (docs/Plan de migración del visor a Vue.md).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, test } from "vitest";

const SRC = join(import.meta.dirname, "..", "src");

function archivos(dir: string, ext: RegExp): string[] {
  if (!existsSync(dir)) return []; // la capa aún no existe
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === "generated" ? [] : archivos(p, ext);
    return ext.test(n) ? [p] : [];
  });
}
const leer = (p: string) => readFileSync(p, "utf8");
const rel = (p: string) => relative(SRC, p).replaceAll("\\", "/");
const sinTests = (ps: string[]) => ps.filter((p) => !p.endsWith(".test.ts"));

describe("sin estilos en los componentes", () => {
  test.each(archivos(SRC, /\.vue$/).map((p) => [rel(p), p]))("%s", (_n, p) => {
    const t = leer(p);
    expect(t, "<style>").not.toMatch(/<style[\s>]/);
    expect(t, "style=").not.toMatch(/\sstyle\s*=/);
    expect(t, ":style").not.toMatch(/:style\s*=|v-bind:style/);
  });
});

describe("capas", () => {
  const importes = (t: string) => [...t.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);
  const resuelve = (desde: string, imp: string) =>
    imp.startsWith("@/")
      ? imp.slice(2)
      : imp.startsWith(".")
        ? join(desde, "..", imp).replace(SRC, "").replaceAll("\\", "/").replace(/^\//, "")
        : imp;

  test("components/ no importa api/, stores/ ni domain/", () => {
    for (const p of archivos(join(SRC, "components"), /\.(vue|ts)$/)) {
      if (p.endsWith(".test.ts")) continue;
      for (const imp of importes(leer(p))) {
        expect(resuelve(p, imp), rel(p)).not.toMatch(/^(api|stores|domain)(\/|$)/);
      }
    }
  });

  test("domain/ y viewmodels/ no conocen Vue ni el DOM", () => {
    for (const d of ["domain", "viewmodels", "api"]) {
      for (const p of sinTests(archivos(join(SRC, d), /\.ts$/))) {
        const t = leer(p);
        expect(importes(t), rel(p)).not.toContain("vue");
        if (d !== "api") expect(t, rel(p)).not.toMatch(/\b(document|window|localStorage)\b/);
      }
    }
  });
});

describe("controles y diálogos propios", () => {
  test("no hay checkbox fuera de SwitchField", () => {
    for (const p of archivos(SRC, /\.vue$/)) {
      if (p.endsWith("SwitchField.vue")) continue;
      expect(leer(p), rel(p)).not.toMatch(/type\s*=\s*["']checkbox["']/);
    }
  });

  test("no se usan alert(), prompt() ni confirm() del navegador", () => {
    for (const p of sinTests(archivos(SRC, /\.(vue|ts)$/))) {
      expect(leer(p), rel(p)).not.toMatch(/(?<![.\w])(alert|prompt|confirm)\s*\(/);
    }
  });
});

describe("estilos", () => {
  const css = archivos(join(SRC, "styles"), /\.css$/);

  test("no hay colores literales fuera de tokens.json", () => {
    for (const p of css) {
      expect(leer(p), rel(p)).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/);
    }
  });

  test("las clases rg-* de los componentes y las del CSS coinciden", () => {
    const usadas = new Set<string>();
    for (const p of archivos(SRC, /\.(vue|ts)$/)) {
      if (p.endsWith(".test.ts")) continue;
      for (const m of leer(p).matchAll(/\brg-[a-z0-9_-]*/g)) usadas.add(m[0]);
    }
    const definidas = new Set<string>();
    for (const p of css) for (const m of leer(p).matchAll(/\.(rg-[a-z0-9_-]+)/g)) definidas.add(m[1]!);
    // una clase que termina en "-" viene de una plantilla dinámica (`rg-chip--${variante}`) y vale como prefijo
    const cubierta = (clase: string) => [...usadas].some((u) => (u.endsWith("-") ? clase.startsWith(u) : u === clase));
    for (const u of usadas) {
      const existe = u.endsWith("-") ? [...definidas].some((d) => d.startsWith(u)) : definidas.has(u);
      expect(existe, `clase usada sin CSS: ${u}`).toBe(true);
    }
    for (const d of definidas) expect(cubierta(d), `CSS sin uso: ${d}`).toBe(true);
  });
});
