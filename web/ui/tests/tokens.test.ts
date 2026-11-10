import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { aplanar, contraste, generarCss, resolverTokens, resolverTema, type Tokens } from "../scripts/tokens";

const raiz = join(import.meta.dirname, "..");
const tokens = JSON.parse(readFileSync(join(raiz, "tokens", "tokens.json"), "utf8")) as Tokens;
const { light, dark } = resolverTokens(tokens);

describe("design tokens", () => {
  test("el tema claro y el oscuro definen exactamente los mismos tokens", () => {
    expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort());
  });

  test("todas las referencias se resuelven a un color o a un valor concreto", () => {
    for (const tema of [light, dark]) {
      for (const [k, v] of Object.entries(tema)) expect(v, k).not.toContain("{");
    }
  });

  test("una referencia a un token que no existe falla con un error claro", () => {
    expect(() => resolverTema({ "color.a": "{color.nada}" }, {})).toThrow(/token inexistente/);
    expect(() => resolverTema({ "color.a": "{color.b}", "color.b": "{color.a}" }, {})).toThrow(/circular/);
  });

  test("aplanar convierte la jerarquía en claves con punto", () => {
    expect(aplanar({ a: { b: "1", c: { d: "2" } } })).toEqual({ "a.b": "1", "a.c.d": "2" });
  });

  describe.each([
    ["claro", light],
    ["oscuro", dark],
  ])("contraste WCAG en el tema %s", (_nombre, tema) => {
    test.each(tokens.contrast.map(([fg, bg, min]) => [`${fg} sobre ${bg}`, fg, bg, min] as const))(
      "%s",
      (_t, fg, bg, min) => {
        expect(contraste(tema[fg]!, tema[bg]!), `${tema[fg]} sobre ${tema[bg]}`).toBeGreaterThanOrEqual(min);
      },
    );
  });

  test("el CSS generado está al día respecto de tokens.json (ejecuta `bun run web:tokens`)", () => {
    const actual = readFileSync(join(raiz, "src", "styles", "generated", "tokens.css"), "utf8").replaceAll(
      "\r\n",
      "\n",
    );
    expect(actual).toBe(generarCss(tokens));
  });

  test("el CSS declara cada token semántico en el tema claro, el oscuro y el automático", () => {
    const css = generarCss(tokens);
    for (const k of Object.keys(light)) {
      const variable = `--${k.replaceAll(".", "-")}:`;
      expect(css.split(variable).length - 1, variable).toBe(3);
    }
  });
});
