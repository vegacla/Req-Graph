import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ref } from "vue";
import { nodo } from "@/testing/fixtures";
import { REFS, segmentar, type IndiceRefs } from "@/ui/refs";
import { indiceRefs } from "@/viewmodels/refs";
import RefText from "./RefText.vue";

afterEach(() => document.body.replaceChildren());

const indice = (): IndiceRefs =>
  indiceRefs(
    [
      nodo("R-1", { titulo: "Informe de gastos", fuentes: [{ fuente: 1, ref: "10.9", cita: "Informe configurable de gastos." }, { fuente: 1, ref: "13.20", cita: "Reporte del gasto." }] }),
      nodo("R-2", { titulo: "Borrado", eliminado: true, fuentes: [{ fuente: 1, ref: "5.5", cita: "x" }] }),
    ],
    (id) => `imports/documentos/anexo-${id}.pdf`,
  );

describe("segmentar", () => {
  test("parte el texto en tramos y referencias conocidas", () => {
    expect(segmentar("¿Es lo mismo el 10.9 y el 13.20?", indice())).toEqual([
      { texto: "¿Es lo mismo el " },
      { ref: "10.9", entradas: [expect.objectContaining({ nodo: "R-1" })] },
      { texto: " y el " },
      { ref: "13.20", entradas: [expect.objectContaining({ nodo: "R-1" })] },
      { texto: "?" },
    ]);
  });

  test("no toca números que no son referencias, códigos de nodo ni fechas, y acepta el punto final", () => {
    const i = indice();
    expect(segmentar("versión 2.5 del 2026-11-07, nodo R-13.20 y 99.9", i)).toEqual([{ texto: "versión 2.5 del 2026-11-07, nodo R-13.20 y 99.9" }]);
    expect(segmentar("Ver el ítem 10.9.", i)).toEqual([{ texto: "Ver el ítem " }, { ref: "10.9", entradas: expect.any(Array) }, { texto: "." }]);
    expect(segmentar("10.9.1 no es 10.9", i)).toEqual([{ texto: "10.9.1 no es " }, { ref: "10.9", entradas: expect.any(Array) }]);
  });

  test("sin índice o sin referencias devuelve el texto tal cual", () => {
    expect(segmentar("13.20", new Map())).toEqual([{ texto: "13.20" }]);
    expect(segmentar("", indice())).toEqual([{ texto: "" }]);
  });

  test("el índice solo trae nodos vivos y junta las entradas de una misma referencia", () => {
    const i = indiceRefs([nodo("A", { fuentes: [{ fuente: 1, ref: "1.1", cita: "a" }] }), nodo("B", { fuentes: [{ fuente: 2, ref: "1.1", cita: "b" }] }), nodo("C", { eliminado: true, fuentes: [{ fuente: 1, ref: "9.9" }] })], (id) => `f${id}`);
    expect(i.get("1.1")!.map((e) => [e.nodo, e.ruta, e.cita])).toEqual([["A", "f1", "a"], ["B", "f2", "b"]]);
    expect(i.has("9.9")).toBe(false);
  });
});

describe("RefText", () => {
  const montar = (texto: string, ir = vi.fn()) =>
    mount(RefText, { props: { texto }, global: { provide: { [REFS as symbol]: { indice: ref(indice()), ir } } }, attachTo: document.body });

  test("las referencias conocidas son enlaces y el resto es texto", () => {
    const w = montar("El 10.9 y 3 deseables");
    expect(w.findAll("button.rg-ref").map((b) => b.text())).toEqual(["10.9"]);
    expect(w.text()).toBe("El 10.9 y 3 deseables");
  });

  test("al pasar el mouse muestra el texto original, el archivo y el nodo; al salir se oculta", async () => {
    const w = montar("Ver 13.20");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
    await w.find("button").trigger("mouseenter");
    const tip = document.body.querySelector(".rg-tooltip")!;
    expect(tip.textContent).toContain("13.20 · imports/documentos/anexo-1.pdf");
    expect(tip.querySelector(".rg-ref__quote")!.textContent).toBe("Reporte del gasto.");
    expect(tip.querySelector(".rg-ref__node")!.textContent).toBe("R-1 · Informe de gastos");
    await w.find("button").trigger("mouseleave");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
  });

  test("con el teclado también: el foco lo muestra", async () => {
    const w = montar("Ver 13.20");
    await w.find("button").trigger("focus");
    expect(document.body.querySelector(".rg-tooltip")).not.toBeNull();
    expect(w.find("button").attributes("aria-describedby")).toBeTruthy();
    await w.find("button").trigger("blur");
    expect(document.body.querySelector(".rg-tooltip")).toBeNull();
  });

  test("un clic lleva al nodo que cita la referencia", async () => {
    const ir = vi.fn();
    await montar("Ver 10.9", ir).find("button").trigger("click");
    expect(ir).toHaveBeenCalledWith("R-1");
  });

  test("sin índice inyectado es texto plano", () => {
    const w = mount(RefText, { props: { texto: "Ver 10.9" } });
    expect(w.find("button").exists()).toBe(false);
    expect(w.text()).toBe("Ver 10.9");
  });
});
