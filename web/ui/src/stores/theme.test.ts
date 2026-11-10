import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, test } from "vitest";
import ThemeSwitch from "@/components/header/ThemeSwitch.vue";
import { useTheme } from "./theme";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("tema", () => {
  test("oscuro y claro fijan data-theme y se recuerdan; auto lo quita", () => {
    const t = useTheme();
    t.fijar("oscuro");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("req.tema")).toBe("oscuro");
    t.fijar("claro");
    expect(document.documentElement.dataset.theme).toBe("light");
    t.fijar("auto");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  test("iniciar recupera lo guardado y descarta valores inválidos", () => {
    localStorage.setItem("req.tema", "oscuro");
    const t = useTheme();
    t.iniciar();
    expect(t.estado.tema).toBe("oscuro");
    localStorage.setItem("req.tema", "rosa");
    t.iniciar();
    expect(t.estado.tema).toBe("auto");
  });

  test("theme-init.js aplica el tema guardado antes de pintar, con las mismas claves", () => {
    const codigo = readFileSync(join(import.meta.dirname, "..", "..", "public", "theme-init.js"), "utf8");
    localStorage.setItem("req.tema", "oscuro");
    new Function(codigo)();
    expect(document.documentElement.dataset.theme).toBe("dark");
    localStorage.setItem("req.tema", "auto");
    delete document.documentElement.dataset.theme;
    new Function(codigo)();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});

describe("ThemeSwitch", () => {
  test("marca la opción activa y emite el cambio", async () => {
    const w = mount(ThemeSwitch, { props: { modelValue: "claro" } });
    const opciones = w.findAll("[role=radio]");
    expect(opciones.map((o) => o.attributes("aria-checked"))).toEqual(["false", "true", "false"]);
    await opciones[2]!.trigger("click");
    expect(w.emitted("update:modelValue")![0]).toEqual(["oscuro"]);
  });
});
