import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ref } from "vue";
import { nodo } from "@/testing/fixtures";
import { REFS, segmentar, type IndiceRefs } from "@/ui/refs";
import { indiceRefs } from "@/viewmodels/refs";
import RefText from "./RefText.vue";

afterEach(() => document.body.replaceChildren());

const refDe = (id: number, ref: string, cita: string, desde = id, hasta = id) => ({ id, fuente: 1, ref, desde, hasta, celda: null, cita, ruta: "imports/normalizados/anexo.md" });
const referencias = [refDe(1, "10.9", "Informe configurable de gastos."), refDe(2, "13.20", "Reporte del gasto.", 20, 22), refDe(3, "5.5", "x")];

const indice = (): IndiceRefs =>
  indiceRefs(
    [nodo("R-1", { titulo: "Informe de gastos", fuentes: [1, 2] }), nodo("R-2", { titulo: "Borrado", eliminado: true, fuentes: [3] })],
    referencias,
  );

describe("segmentar", () => {
  test("parte el texto por las marcas de referencia", () => {
    expect(segmentar("¿Es lo mismo el ⟦1⟧ y el ⟦2⟧?", indice())).toEqual([
      { texto: "¿Es lo mismo el " },
      { entrada: expect.objectContaining({ ref: "10.9" }) },
      { texto: " y el " },
      { entrada: expect.objectContaining({ ref: "13.20" }) },
      { texto: "?" },
    ]);
  });

  test("un número con puntos sin marca es texto: el visor no reconoce referencias", () => {
    expect(segmentar("Ver el ítem 10.9 y 13.20.", indice())).toEqual([{ texto: "Ver el ítem 10.9 y 13.20." }]);
  });

  test("una marca de una referencia desconocida se omite; sin texto devuelve un tramo vacío", () => {
    expect(segmentar("a ⟦99⟧ b", indice())).toEqual([{ texto: "a " }, { texto: " b" }]);
    expect(segmentar("", indice())).toEqual([{ texto: "" }]);
  });

  test("el índice junta los nodos vivos que citan cada referencia", () => {
    const i = indiceRefs([nodo("A", { fuentes: [1] }), nodo("B", { fuentes: [1] }), nodo("C", { eliminado: true, fuentes: [3] })], referencias);
    expect(i.get(1)!.nodos.map((n) => n.id)).toEqual(["A", "B"]);
    expect(i.get(3)!.nodos).toEqual([]);
  });
});

describe("RefText", () => {
  const montar = (texto: string, ir = vi.fn()) =>
    mount(RefText, { props: { texto }, global: { provide: { [REFS as symbol]: { indice: ref(indice()), ir } } }, attachTo: document.body });

  test("las referencias conocidas son enlaces y el resto es texto", () => {
    const w = montar("El ⟦1⟧ y 3 deseables");
    expect(w.findAll("button.rg-ref").map((b) => b.text())).toEqual(["10.9"]);
    expect(w.text()).toBe("El 10.9 y 3 deseables");
  });

  test("al pasar el mouse muestra el texto original, el archivo y el nodo; al salir se oculta", async () => {
    const w = montar("Ver ⟦2⟧");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
    await w.find("button").trigger("mouseenter");
    const tip = document.body.querySelector(".rg-tooltip")!;
    expect(tip.textContent).toContain("13.20 · imports/normalizados/anexo.md:20-22");
    expect(tip.querySelector(".rg-ref__quote")!.textContent).toBe("Reporte del gasto.");
    expect(tip.querySelector(".rg-ref__node")!.textContent).toBe("R-1 · Informe de gastos");
    await w.find("button").trigger("mouseleave");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
  });

  test("con el teclado también: el foco lo muestra", async () => {
    const w = montar("Ver ⟦2⟧");
    await w.find("button").trigger("focus");
    expect(document.body.querySelector(".rg-tooltip")).not.toBeNull();
    expect(w.find("button").attributes("aria-describedby")).toBeTruthy();
    await w.find("button").trigger("blur");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
  });

  test("un clic lleva al nodo que cita la referencia", async () => {
    const ir = vi.fn();
    await montar("Ver ⟦1⟧", ir).find("button").trigger("click");
    expect(ir).toHaveBeenCalledWith("R-1");
  });

  test("sin índice inyectado es texto plano", () => {
    const w = mount(RefText, { props: { texto: "Ver 10.9" } });
    expect(w.find("button").exists()).toBe(false);
    expect(w.text()).toBe("Ver 10.9");
  });
});
