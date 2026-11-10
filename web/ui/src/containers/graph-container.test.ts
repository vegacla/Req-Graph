import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { diff, estadoEjemplo, nodosEjemplo } from "@/testing/fixtures";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

async function montar(opts: Parameters<typeof entornoFalso>[0] = {}, grafo: Record<string, unknown> = {}) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("@/stores/preferences");
  const falso = entornoFalso({ search: "?vista=grafo", ...opts });
  reiniciarPreferencias(falso.entorno);
  api.estado.mockResolvedValue(estadoEjemplo());
  api.grafo.mockResolvedValue({
    momento: { changeset: 2, etiqueta: "actual" },
    nodos: nodosEjemplo(),
    diff: null,
    ...grafo,
  });
  api.historial.mockResolvedValue([]);
  const { useGraph } = await import("@/stores/graph");
  await useGraph().sondear();
  const { default: LienzoContainer } = await import("./LienzoContainer.vue");
  const { usePreferences } = await import("@/stores/preferences");
  const w = mount(LienzoContainer, { attachTo: document.body });
  await flushPromises();
  return { w, api, prefs: usePreferences().prefs, ...falso };
}

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

const ids = (w: Awaited<ReturnType<typeof montar>>["w"]) =>
  w.findAll("g[role=button][data-id]").map((g) => g.attributes("data-id"));

describe("GraphContainer (vista de grafo)", () => {
  test("el contenedor elige el grafo cuando la vista es «grafo» y el árbol cuando es «arbol»", async () => {
    const { w, prefs } = await montar();
    expect(w.find(".rg-graph__svg").exists()).toBe(true);
    expect(w.find("[role=tree]").exists()).toBe(false);
    prefs.vista = "arbol";
    await flushPromises();
    expect(w.find(".rg-graph__svg").exists()).toBe(false);
    expect(w.find("[role=tree]").exists()).toBe(true);
  });

  test("dibuja una caja por nodo visible y una arista por cada hijo", async () => {
    const { w } = await montar();
    expect(ids(w)).toEqual(["M-A", "T-1", "M-B", "T-3"]);
    expect(w.findAll("path.rg-graph-edge")).toHaveLength(2);
    expect(w.find("g[data-id='M-B'] .rg-graph-node__sub").text()).toBe("M-B · aprobado");
  });

  test("«eliminados» agrega las cajas eliminadas, punteadas", async () => {
    const { w, prefs } = await montar();
    prefs.elim = true;
    await flushPromises();
    expect(ids(w)).toContain("T-2");
    expect(w.find("g[data-id='T-2']").classes()).toContain("rg-graph-node--deleted");
  });

  test("un clic selecciona y se recuerda; el botón − pliega el módulo", async () => {
    const { w, prefs, almacen } = await montar();
    await w.find("g[data-id='T-3']").trigger("click");
    expect(prefs.sel).toBe("T-3");
    expect(w.find("g[data-id='T-3']").attributes("aria-pressed")).toBe("true");
    expect(almacen.datos.get("p.acme/tienda.sel")).toBe("T-3");
    await w.find("g[data-id='M-A'] + .rg-graph-toggle, .rg-graph-toggle").trigger("click");
    expect(prefs.colapsados.size).toBe(1);
    expect(ids(w).length).toBeLessThan(4);
  });

  test("con una comparación marca las cajas y nombra el momento", async () => {
    const { w } = await montar(
      { guardado: { "p.acme/tienda.since": "v1" } },
      { diff: [diff("T-1", { tipo: "creado" })] },
    );
    expect(w.find("g[data-id='T-1']").classes()).toContain("rg-graph-node--diff-creado");
    expect(w.find("g[data-id='T-1'] .rg-graph-node__sub").text()).toBe("T-1 · nuevo");
    expect(w.find(".rg-legend").text()).toContain("Cambios desde ⚑ v1 (#1)");
  });

  test("seleccionar desde la búsqueda centra la caja en el grafo", async () => {
    const { w } = await montar();
    const canvas = w.find(".rg-graph__canvas").element as HTMLElement;
    Object.defineProperty(canvas, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 600, configurable: true });
    const antes = w.find("svg > g").attributes("transform");
    const { useSelection } = await import("@/stores/selection");
    useSelection().seleccionar("T-3");
    await flushPromises();
    expect(w.find("svg > g").attributes("transform")).not.toBe(antes);
  });
});
