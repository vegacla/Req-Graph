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
  const falso = entornoFalso(opts);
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
  const { default: TreeContainer } = await import("./TreeContainer.vue");
  const { usePreferences } = await import("@/stores/preferences");
  const w = mount(TreeContainer, { attachTo: document.body });
  await flushPromises();
  return { w, api, prefs: usePreferences().prefs, ...falso };
}

beforeEach(() => localStorage.clear());
afterEach(() => document.body.replaceChildren());

const ids = (w: Awaited<ReturnType<typeof montar>>["w"]) =>
  w.findAll("[role=treeitem]").map((r) => r.attributes("data-id"));

describe("TreeContainer", () => {
  test("dibuja el árbol del grafo con sus cuentas y sin los eliminados", async () => {
    const { w } = await montar();
    expect(ids(w)).toEqual(["M-A", "T-1", "M-B", "T-3"]);
    expect(w.find("[data-id='M-A'] .rg-tree-node__count").text()).toBe("1");
    expect(w.find("[data-id='M-B']").text()).toContain("aprobado");
  });

  test("«eliminados» muestra los nodos eliminados tachados", async () => {
    const { w, prefs } = await montar();
    prefs.elim = true;
    await flushPromises();
    expect(ids(w)).toContain("T-2");
    expect(w.find("[data-id='T-2']").classes()).toContain("rg-tree-node--deleted");
  });

  test("un clic selecciona y se recuerda; el caret pliega el módulo y también se recuerda", async () => {
    const { w, prefs, almacen } = await montar();
    await w.find("[data-id='T-1']").trigger("click");
    expect(prefs.sel).toBe("T-1");
    expect(w.find("[data-id='T-1']").attributes("aria-selected")).toBe("true");
    expect(almacen.datos.get("p.acme/tienda.sel")).toBe("T-1");
    await w.find("[data-id='M-A'] .rg-tree-node__caret").trigger("click");
    expect(ids(w)).toEqual(["M-A", "M-B", "T-3"]);
    expect([...prefs.colapsados]).toEqual(["M-A"]);
    expect(almacen.datos.get("p.acme/tienda.colapsados")).toBe('["M-A"]');
    await w.find("[data-id='M-A']").trigger("dblclick");
    expect(ids(w)).toContain("T-1");
  });

  test("con las preferencias guardadas arranca con la selección y los módulos cerrados", async () => {
    const { w } = await montar({
      guardado: { "p.acme/tienda.sel": "T-3", "p.acme/tienda.colapsados": '["M-A"]' },
    });
    expect(ids(w)).toEqual(["M-A", "M-B", "T-3"]);
    expect(w.find("[data-id='T-3']").attributes("aria-selected")).toBe("true");
    expect(w.find("[data-id='M-A']").attributes("aria-expanded")).toBe("false");
  });

  test("al comparar marca los cambios y nombra el momento en la leyenda", async () => {
    const { w } = await montar(
      { guardado: { "p.acme/tienda.since": "v1" } },
      { diff: [diff("T-1", { tipo: "creado" })] },
    );
    expect(w.find("[data-id='T-1']").classes()).toContain("rg-tree-node--diff-creado");
    expect(w.find("[data-id='T-1']").text()).toContain("nuevo");
    expect(w.find(".rg-legend").text()).toContain("Cambios desde ⚑ v1 (#1)");
  });

  test("seleccionar desde otro lugar (búsqueda) abre los ancestros y lleva la fila a la vista", async () => {
    const { w, prefs } = await montar({ guardado: { "p.acme/tienda.colapsados": '["M-A"]' } });
    const visto: string[] = [];
    const { useSelection } = await import("@/stores/selection");
    useSelection().seleccionar("T-1");
    await flushPromises();
    for (const f of w.findAll("[data-id]"))
      (f.element as HTMLElement).scrollIntoView = () => void visto.push(f.attributes("data-id")!);
    expect(prefs.colapsados.has("M-A")).toBe(false);
    expect(ids(w)).toContain("T-1");
    useSelection().seleccionar("T-1");
    await flushPromises();
    expect(visto).toEqual(["T-1"]);
  });

  test("un grafo sin nodos muestra el estado vacío", async () => {
    const { w } = await montar({}, { nodos: [] });
    expect(w.text()).toContain("El grafo está vacío.");
  });
});
