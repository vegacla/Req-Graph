import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test } from "vitest";
import { nextTick } from "vue";
import { axe } from "vitest-axe";
import { aplanarFilas, teclaEnArbol } from "@/ui/arbol";
import type { FilaArbol } from "@/ui/types";
import DiffLegend from "./DiffLegend.vue";
import TreeNode from "./TreeNode.vue";
import TreeView from "./TreeView.vue";

afterEach(() => document.body.replaceChildren());

const fila = (id: string, extra: Partial<FilaArbol> = {}): FilaArbol => ({
  id,
  titulo: `Título ${id}`,
  tipo: id.startsWith("M") ? "modulo" : "tarea",
  eliminado: false,
  seleccionado: false,
  diff: null,
  diffEtiqueta: null,
  estadoChip: null,
  cuenta: null,
  plegable: false,
  cerrado: false,
  hijos: [],
  ...extra,
});

/** M-A { T-1, T-2 }, M-B (cerrado, con hijos ocultos) */
const arbol = (): FilaArbol[] => [
  fila("M-A", {
    cuenta: 2,
    plegable: true,
    hijos: [fila("T-1", { seleccionado: true }), fila("T-2")],
  }),
  fila("M-B", { cuenta: 1, plegable: true, cerrado: true, estadoChip: "aprobado" }),
];

describe("recorrido del árbol", () => {
  test("aplana en el orden visible y omite lo que está dentro de un módulo cerrado", () => {
    const p = aplanarFilas(arbol());
    expect(p.map((f) => [f.id, f.nivel, f.padre])).toEqual([
      ["M-A", 1, null],
      ["T-1", 2, "M-A"],
      ["T-2", 2, "M-A"],
      ["M-B", 1, null],
    ]);
    expect(p.find((f) => f.seleccionado)!.id).toBe("T-1");
  });

  test("las teclas siguen el patrón WAI-ARIA de un árbol", () => {
    const p = aplanarFilas(arbol());
    const t = (id: string, tecla: string) => teclaEnArbol(p, id, tecla);
    expect(t("M-A", "ArrowDown")).toEqual({ tipo: "foco", id: "T-1" });
    expect(t("T-2", "ArrowDown")).toEqual({ tipo: "foco", id: "M-B" });
    expect(t("M-B", "ArrowDown")).toBeNull();
    expect(t("M-A", "ArrowUp")).toBeNull();
    expect(t("T-1", "ArrowUp")).toEqual({ tipo: "foco", id: "M-A" });
    expect(t("T-2", "Home")).toEqual({ tipo: "foco", id: "M-A" });
    expect(t("M-A", "End")).toEqual({ tipo: "foco", id: "M-B" });
    // derecha: abre un módulo cerrado; en uno abierto baja al primer hijo; en una hoja no hace nada
    expect(t("M-B", "ArrowRight")).toEqual({ tipo: "alternar", id: "M-B" });
    expect(t("M-A", "ArrowRight")).toEqual({ tipo: "foco", id: "T-1" });
    expect(t("T-1", "ArrowRight")).toBeNull();
    // izquierda: cierra un módulo abierto; si no, sube al padre
    expect(t("M-A", "ArrowLeft")).toEqual({ tipo: "alternar", id: "M-A" });
    expect(t("T-2", "ArrowLeft")).toEqual({ tipo: "foco", id: "M-A" });
    expect(t("M-B", "ArrowLeft")).toBeNull();
    expect(t("T-1", "Enter")).toEqual({ tipo: "seleccionar", id: "T-1" });
    expect(t("T-1", " ")).toEqual({ tipo: "seleccionar", id: "T-1" });
    expect(t("T-1", "a")).toBeNull();
    expect(t("no-existe", "ArrowDown")).toBeNull();
  });
});

describe("DiffLegend", () => {
  test("sin comparación muestra la ayuda; con comparación, los cuatro colores", () => {
    expect(mount(DiffLegend, { props: { desde: null } }).text()).toContain("Clic en un nodo");
    const w = mount(DiffLegend, { props: { desde: "⚑ v1 (#1)" } });
    expect(w.text()).toContain("Cambios desde ⚑ v1 (#1)");
    expect(w.findAll(".rg-legend__item").map((i) => i.text())).toEqual(["nuevo", "modificado", "movido", "eliminado"]);
  });
});

describe("TreeNode", () => {
  const montar = (f: FilaArbol, extra = {}) =>
    mount(TreeNode, {
      props: { fila: f, nivel: 1, tabulable: "M-A", ...extra },
      global: { stubs: {} },
    });

  test("muestra id, título, estado, marca de comparación y cuenta, con sus clases y atributos ARIA", () => {
    const w = montar(
      fila("M-A", {
        cuenta: 2,
        plegable: true,
        estadoChip: "aprobado",
        diff: "creado",
        diffEtiqueta: "nuevo",
        seleccionado: true,
      }),
    );
    const item = w.find("[role=treeitem]");
    expect(item.classes()).toEqual(
      expect.arrayContaining(["rg-tree-node--modulo", "rg-tree-node--selected", "rg-tree-node--diff-creado"]),
    );
    expect(item.attributes()).toMatchObject({
      "aria-level": "1",
      "aria-selected": "true",
      "aria-expanded": "true",
      tabindex: "0",
      "data-id": "M-A",
    });
    expect(item.text()).toContain("M-A");
    expect(item.text()).toContain("Título M-A");
    expect(item.text()).toContain("aprobado");
    expect(item.text()).toContain("nuevo");
    expect(w.find(".rg-tree-node__count").text()).toBe("2");
    expect(w.find(".rg-chip--exito").exists()).toBe(true);
  });

  test("una tarea no declara expandible, está fuera del orden de tabulación y se tacha si fue eliminada", () => {
    const item = montar(fila("T-1", { eliminado: true })).find("[role=treeitem]");
    expect(item.attributes("aria-expanded")).toBeUndefined();
    expect(item.attributes("tabindex")).toBe("-1");
    expect(item.classes()).toContain("rg-tree-node--deleted");
    expect(item.find(".rg-tree-node__count").exists()).toBe(false);
  });

  test("clic selecciona, el caret alterna sin seleccionar, y el doble clic pliega solo los módulos", async () => {
    const w = montar(fila("M-A", { plegable: true }));
    await w.find("[role=treeitem]").trigger("click");
    expect(w.emitted("seleccionar")![0]).toEqual(["M-A"]);
    await w.find(".rg-tree-node__caret").trigger("click");
    expect(w.emitted("alternar")![0]).toEqual(["M-A"]);
    expect(w.emitted("seleccionar")).toHaveLength(1);
    await w.find("[role=treeitem]").trigger("dblclick");
    expect(w.emitted("alternar")).toHaveLength(2);
    const tarea = montar(fila("T-1"));
    await tarea.find("[role=treeitem]").trigger("dblclick");
    expect(tarea.emitted("alternar")).toBeUndefined();
    await tarea.find("[role=treeitem]").trigger("focus");
    expect(tarea.emitted("foco")![0]).toEqual(["T-1"]);
  });

  test("un módulo cerrado gira su caret y los hijos se anidan un nivel más", () => {
    const cerrado = montar(fila("M-B", { plegable: true, cerrado: true }));
    expect(cerrado.find(".rg-tree-node__caret").classes()).toContain("rg-tree-node__caret--closed");
    expect(cerrado.find("[role=treeitem]").attributes("aria-expanded")).toBe("false");
    const abierto = montar(arbol()[0]!);
    expect(abierto.findAll("[role=treeitem]").map((i) => i.attributes("aria-level"))).toEqual(["1", "2", "2"]);
    expect(abierto.find("[role=group]").exists()).toBe(true);
  });
});

describe("TreeView", () => {
  const props = () => ({ filas: arbol(), vacio: false, desde: null, mostrar: { id: null, n: 0 } });

  test("es un árbol accesible y reenvía selección y plegado", async () => {
    const w = mount(TreeView, { props: props(), attachTo: document.body });
    expect(w.find("[role=tree]").exists()).toBe(true);
    expect(w.findAll("[role=treeitem]")).toHaveLength(4);
    await w.find("[data-id='T-2']").trigger("click");
    expect(w.emitted("seleccionar")![0]).toEqual(["T-2"]);
    await w.find("[data-id='M-B'] .rg-tree-node__caret").trigger("click");
    expect(w.emitted("alternar")![0]).toEqual(["M-B"]);
    expect(
      (
        await axe(w.element as Element, {
          rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
        })
      ).violations,
    ).toEqual([]);
  });

  test("solo una fila entra en el orden de tabulación: la seleccionada, o la primera", () => {
    const w = mount(TreeView, { props: props() });
    expect(w.findAll("[tabindex='0']").map((f) => f.attributes("data-id"))).toEqual(["T-1"]);
    const sin = mount(TreeView, {
      props: { ...props(), filas: [fila("M-A", { plegable: true, hijos: [fila("T-1")] })] },
    });
    expect(sin.findAll("[tabindex='0']").map((f) => f.attributes("data-id"))).toEqual(["M-A"]);
  });

  test("las flechas mueven el foco sin seleccionar, y Enter selecciona la fila con el foco", async () => {
    const w = mount(TreeView, { props: props(), attachTo: document.body });
    const t1 = w.find("[data-id='T-1']");
    (t1.element as HTMLElement).focus();
    await t1.trigger("keydown", { key: "ArrowDown" });
    await nextTick();
    expect(document.activeElement).toBe(w.find("[data-id='T-2']").element);
    expect(w.emitted("seleccionar")).toBeUndefined();
    expect(w.findAll("[tabindex='0']").map((f) => f.attributes("data-id"))).toEqual(["T-2"]);
    await w.find("[data-id='T-2']").trigger("keydown", { key: "Enter" });
    expect(w.emitted("seleccionar")![0]).toEqual(["T-2"]);
    await w.find("[data-id='T-2']").trigger("keydown", { key: "ArrowLeft" });
    expect(w.emitted("alternar")).toBeUndefined(); // T-2 es hoja: sube al padre
    await nextTick();
    expect(document.activeElement).toBe(w.find("[data-id='M-A']").element);
    await w.find("[data-id='M-A']").trigger("keydown", { key: "ArrowLeft" });
    expect(w.emitted("alternar")![0]).toEqual(["M-A"]);
  });

  test("lleva a la vista la fila pedida cuando sube el contador", async () => {
    const w = mount(TreeView, { props: props(), attachTo: document.body });
    const visto: string[] = [];
    for (const f of w.findAll("[data-id]"))
      (f.element as HTMLElement).scrollIntoView = () => void visto.push(f.attributes("data-id")!);
    await w.setProps({ mostrar: { id: "T-2", n: 1 } });
    await nextTick();
    expect(visto).toEqual(["T-2"]);
    await w.setProps({ mostrar: { id: "T-2", n: 1 } });
    expect(visto).toEqual(["T-2"]); // sin cambio de contador no se repite
  });

  test("vacío muestra cómo crear nodos; con comparación, la leyenda de colores", () => {
    const w = mount(TreeView, { props: { ...props(), filas: [], vacio: true, desde: "⚑ v1" } });
    expect(w.text()).toContain("El grafo está vacío.");
    expect(w.find("code").text()).toBe("req apply");
    expect(w.find("[role=tree]").exists()).toBe(false);
    expect(w.text()).toContain("Cambios desde ⚑ v1");
  });
});
