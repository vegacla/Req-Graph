// Prueba de humo contra un servidor real (no corre por defecto): monta la aplicación completa y la hace hablar con la API
// verdadera, para comprobar que los tipos de src/api/types.ts coinciden con lo que responde src/servidor.ts.
//
//   bun src/cli.ts serve --port 3952            (en la raíz, con el workspace de demostración)
//   REQ_SMOKE_URL=http://127.0.0.1:3952 vp test tests/contract.test.ts
import { flushPromises, mount } from "@vue/test-utils";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const base = process.env.REQ_SMOKE_URL;
const proyecto = process.env.REQ_SMOKE_PROYECTO ?? "demo/autopartes";
const suite = base ? describe : describe.skip;

suite("contra el servidor real", () => {
  const fetchReal = globalThis.fetch;
  let parar: (() => void) | undefined;

  beforeAll(async () => {
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => fetchReal(new URL(url, base), init));
    (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(`${base}/p/${proyecto}/`);
    const { iniciarApp } = await import("@/stores/app");
    parar = await iniciarApp(`/p/${proyecto}/`);
  });
  afterAll(() => {
    parar?.();
    vi.unstubAllGlobals();
  });

  test("la aplicación carga el grafo real y dibuja el árbol, la cabecera y el resumen", async () => {
    const { default: App } = await import("@/App.vue");
    const w = mount(App, { attachTo: document.body });
    await vi.waitFor(() => expect(w.findAll("[role=treeitem]").length).toBeGreaterThan(3), { timeout: 5000 });
    expect(w.text()).toMatch(/\d+ módulos · \d+ tareas · \d+ eliminados/);
    expect((w.find("header select").element as HTMLSelectElement).value).toBe(proyecto);
    expect(w.findAll("option").some((o) => o.text().startsWith("⚑"))).toBe(true); // baselines reales

    // seleccionar un nodo trae su historial real
    await w.findAll("[role=treeitem]")[1]!.trigger("click");
    await vi.waitFor(() => expect(w.findAll(".rg-event").length).toBeGreaterThan(0), { timeout: 5000 });
    expect(w.find(".rg-node-header__title").text().length).toBeGreaterThan(0);
    expect(w.find(".rg-event__head").text()).toMatch(/v\d+ · (Creado|Editado|Movido|Eliminado|Restaurado)/);

    // la vista de grafo dibuja una caja por nodo visible
    await w
      .findAll("[role=radio]")
      .find((r) => r.text() === "Grafo")!
      .trigger("click");
    await flushPromises();
    expect(w.findAll("g[role=button][data-id]").length).toBeGreaterThan(3);
    w.unmount();
  });

  test("el panel de propuestas lee las propuestas pendientes reales", async () => {
    const { default: App } = await import("@/App.vue");
    const { usePreferences } = await import("@/stores/preferences");
    const w = mount(App, { attachTo: document.body });
    usePreferences().prefs.verProp = true;
    await vi.waitFor(() => expect(w.find(".rg-proposals").exists()).toBe(true), { timeout: 5000 });
    await vi.waitFor(() => expect(w.find(".rg-proposals__empty, .rg-proposal").exists()).toBe(true), { timeout: 5000 });
    for (const p of w.findAll(".rg-proposal")) {
      expect(p.find(".rg-proposal__motive").text().length).toBeGreaterThan(0);
      expect(p.find(".rg-cli").text()).toContain(`-p ${proyecto}`);
    }
    w.unmount();
  });
});
