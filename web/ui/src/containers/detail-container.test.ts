import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { diff, estadoEjemplo, nodosEjemplo } from "@/testing/fixtures";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

const evento = (extra = {}) => ({
  version: 1,
  seq: 1,
  op: "crear",
  fecha: "2026-11-01T10:00:00.000Z",
  changeset: 1,
  motivo: "Kickoff",
  origen: null,
  autor: "ana",
  cambios: [{ campo: "padre", antes: undefined, despues: "M-A" }],
  razon: null,
  cascadaDesde: null,
  fuente: null,
  propuesta: null,
  decisiones: [],
  ...extra,
});

async function montar(opts: Parameters<typeof entornoFalso>[0] = {}, grafo: Record<string, unknown> = {}) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("@/stores/preferences");
  const falso = entornoFalso(opts);
  reiniciarPreferencias(falso.entorno);
  api.estado.mockResolvedValue(estadoEjemplo());
  api.grafo.mockResolvedValue({
    momento: { changeset: 2, etiqueta: "actual" },
    nodos: nodosEjemplo(),
    diff: null,
    ...grafo,
  });
  api.historial.mockResolvedValue([evento()]);
  api.propuestas.mockResolvedValue([]);
  const { useGraph } = await import("@/stores/graph");
  await useGraph().sondear();
  const { useSelection } = await import("@/stores/selection");
  useSelection().observar();
  const { default: DetailContainer } = await import("./DetailContainer.vue");
  const { usePreferences } = await import("@/stores/preferences");
  const w = mount(DetailContainer, { attachTo: document.body });
  await flushPromises();
  return { w, api, prefs: usePreferences().prefs, seleccion: useSelection(), ...falso };
}

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

describe("DetailContainer", () => {
  test("sin nodo seleccionado muestra la ayuda", async () => {
    const { w, api } = await montar();
    expect(w.find(".rg-help").exists()).toBe(true);
    expect(api.historial).not.toHaveBeenCalled();
  });

  test("al seleccionar un nodo muestra su detalle y pide su historial", async () => {
    const { w, api, seleccion } = await montar();
    seleccion.seleccionar("T-1");
    await flushPromises();
    expect(w.find(".rg-help").exists()).toBe(false);
    expect(w.find(".rg-node-header__title").text()).toBe("Título T-1");
    expect(api.historial).toHaveBeenCalledWith("T-1");
    expect(w.find(".rg-event__head").text()).toContain("v1 · Creado");
    expect(w.find(".rg-field-change").text()).toContain("Título M-A"); // «en» resuelve el padre a su título
  });

  test("las migas, los hijos y los enlaces del historial llevan a otro nodo", async () => {
    const { w, prefs, api } = await montar({ guardado: { "p.acme/tienda.sel": "T-1" } });
    await w.find(".rg-breadcrumbs button").trigger("click");
    await flushPromises();
    expect(prefs.sel).toBe("M-A");
    expect(api.historial).toHaveBeenLastCalledWith("M-A");
    expect(w.find(".rg-detail-section__list .rg-link").text()).toBe("Título T-1");
    await w.find(".rg-detail-section__list .rg-link").trigger("click");
    await flushPromises();
    expect(prefs.sel).toBe("T-1");
  });

  test("un eliminado avisa y su historial sigue visible; los eliminados de un módulo se cuentan", async () => {
    const { w, seleccion } = await montar();
    seleccion.seleccionar("T-2");
    await flushPromises();
    expect(w.find(".rg-notice--peligro").text()).toContain("Eliminado el");
    expect(w.find(".rg-node-header__title--deleted").exists()).toBe(true);
    seleccion.seleccionar("M-A");
    await flushPromises();
    expect(w.text()).toContain("Contiene (1 + 1 eliminados)");
  });

  test("con una comparación explica qué cambió", async () => {
    const { w, seleccion } = await montar(
      { guardado: { "p.acme/tienda.since": "v1" } },
      { diff: [diff("T-1", { movido: { desde: "M-B", hacia: "M-A" } })] },
    );
    seleccion.seleccionar("T-1");
    await flushPromises();
    expect(w.find(".rg-notice--aviso").text()).toBe("Desde la comparación: movido desde Título M-B");
  });

  test("un error del historial se muestra sin romper el detalle", async () => {
    const { w, api, seleccion } = await montar();
    api.historial.mockRejectedValue(new Error("sin red"));
    seleccion.seleccionar("T-1");
    await flushPromises();
    expect(w.find(".rg-node-header__title").text()).toBe("Título T-1");
    expect(w.find("[role=alert]").text()).toBe("sin red");
  });

  test("con el panel de propuestas abierto no se muestra el detalle", async () => {
    const { w } = await montar({ guardado: { "p.acme/tienda.sel": "T-1", "p.acme/tienda.verProp": "1" } });
    expect(w.find(".rg-node-header__title").exists()).toBe(false);
  });

  test("un nodo guardado que ya no existe vuelve a mostrar la ayuda", async () => {
    const { w } = await montar({ guardado: { "p.acme/tienda.sel": "T-999" } });
    expect(w.find(".rg-help").exists()).toBe(true);
  });
});
