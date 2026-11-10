import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test } from "vitest";
import { nextTick, ref } from "vue";
import { axe } from "vitest-axe";
import { useGraphViewport } from "@/composables/useGraphViewport";
import type { CajaGrafo, GrafoVM } from "@/ui/types";
import GraphEdge from "./GraphEdge.vue";
import GraphNode from "./GraphNode.vue";
import GraphView from "./GraphView.vue";
import ZoomControls from "./ZoomControls.vue";

afterEach(() => document.body.replaceChildren());

const caja = (id: string, extra: Partial<CajaGrafo> = {}): CajaGrafo => ({
  id,
  x: 0,
  y: 0,
  tipo: id.startsWith("M") ? "modulo" : "tarea",
  titulo: `Título ${id}`,
  tituloCompleto: `Título completo ${id}`,
  sub: id,
  eliminado: false,
  seleccionado: false,
  diff: null,
  toggle: null,
  ...extra,
});

const grafo = (): GrafoVM => ({
  cajas: [caja("M-A", { toggle: { cerrado: false } }), caja("T-1", { x: 270, y: 0, seleccionado: true })],
  aristas: [{ id: "T-1", d: "M230,23 C250,23 250,23 270,23", eliminada: false }],
  ancho: 500,
  alto: 46,
  cajaAncho: 230,
  cajaAlto: 46,
});

/** Un contenedor con medidas, como el de un navegador. */
function conMedidas(el: HTMLElement, ancho = 1000, alto = 600) {
  Object.defineProperty(el, "clientWidth", { value: ancho, configurable: true });
  Object.defineProperty(el, "clientHeight", { value: alto, configurable: true });
}

describe("useGraphViewport", () => {
  const preparar = (medidas = { ancho: 500, alto: 100 }) => {
    const el = document.createElement("div");
    conMedidas(el);
    return useGraphViewport(ref(el), () => medidas);
  };

  test("encaja el grafo en el área visible; sin medidas no hace nada", () => {
    const vp = preparar();
    expect(vp.encajar()).toBe(true);
    expect(vp.zoom.value.k).toBeCloseTo(1.2); // tope del encuadre
    expect(vp.transform.value).toMatch(/^translate\(.+\) scale\(1\.2\)$/);
    expect(useGraphViewport(ref(null), () => ({ ancho: 1, alto: 1 })).encajar()).toBe(false);
    expect(preparar({ ancho: 0, alto: 0 }).encajar()).toBe(false);
  });

  test("acercar y alejar escalan alrededor del centro y se detienen en los topes", () => {
    const vp = preparar();
    vp.acercar();
    expect(vp.zoom.value.k).toBeCloseTo(1.25);
    vp.alejar();
    vp.alejar();
    expect(vp.zoom.value.k).toBeCloseTo(0.8);
    for (let i = 0; i < 40; i++) vp.acercar();
    expect(vp.zoom.value.k).toBe(2.5);
  });

  test("la rueda escala alrededor del puntero", () => {
    const vp = preparar();
    const svg = document.createElement("svg");
    const e = Object.assign(new Event("wheel"), { deltaY: -200, clientX: 300, clientY: 200 }) as WheelEvent;
    Object.defineProperty(e, "currentTarget", { value: svg });
    const antes = vp.zoom.value;
    vp.rueda(e);
    expect(vp.zoom.value.k).toBeGreaterThan(antes.k);
    // el punto bajo el puntero (300, 200) no se mueve
    expect(vp.zoom.value.x + ((300 - antes.x) * vp.zoom.value.k) / antes.k).toBeCloseTo(300);
  });

  test("arrastrar desplaza el lienzo, salvo que se arrastre una caja", () => {
    const vp = preparar();
    const svg = document.createElement("svg");
    svg.setPointerCapture = () => {};
    const ev = (tipo: string, x: number, y: number, target: Element = svg) => {
      const e = Object.assign(new Event(tipo), { clientX: x, clientY: y, pointerId: 1 }) as PointerEvent;
      Object.defineProperty(e, "currentTarget", { value: svg });
      Object.defineProperty(e, "target", { value: target });
      return e;
    };
    const { x, y } = vp.zoom.value;
    vp.empezar(ev("pointerdown", 100, 100));
    expect(vp.arrastrando.value).toBe(true);
    vp.mover(ev("pointermove", 130, 80));
    expect(vp.zoom.value).toMatchObject({ x: x + 30, y: y - 20 });
    vp.terminar();
    expect(vp.arrastrando.value).toBe(false);
    vp.mover(ev("pointermove", 500, 500)); // soltado: no sigue
    expect(vp.zoom.value.x).toBe(x + 30);

    const g = document.createElement("g");
    g.setAttribute("data-no-pan", "");
    const hijo = document.createElement("text");
    g.appendChild(hijo);
    vp.empezar(ev("pointerdown", 0, 0, hijo));
    expect(vp.arrastrando.value).toBe(false);
  });

  test("centrar lleva una caja al centro del área", () => {
    const vp = preparar();
    vp.centrar({ x: 270, y: 58 });
    const { k, x, y } = vp.zoom.value;
    expect(x + (270 + 115) * k).toBeCloseTo(500);
    expect(y + (58 + 23) * k).toBeCloseTo(300);
  });
});

describe("GraphNode", () => {
  const montar = (c: CajaGrafo, tabulable = false) =>
    mount(GraphNode, { props: { caja: c, ancho: 230, alto: 46, tabulable }, attachTo: document.body });

  test("dibuja la caja con su título, su subtítulo y los atributos de un botón", () => {
    const w = montar(caja("T-1", { seleccionado: true, diff: "modificado", sub: "T-1 · aprobado" }), true);
    const g = w.find("g[role=button]");
    expect(g.classes()).toEqual(
      expect.arrayContaining(["rg-graph-node--tarea", "rg-graph-node--selected", "rg-graph-node--diff-modificado"]),
    );
    expect(g.attributes()).toMatchObject({
      tabindex: "0",
      "aria-pressed": "true",
      "aria-label": "T-1: Título completo T-1",
      "data-no-pan": "",
    });
    expect(w.find("title").text()).toBe("Título completo T-1");
    expect(w.find(".rg-graph-node__title").text()).toBe("Título T-1");
    expect(w.find(".rg-graph-node__sub").text()).toBe("T-1 · aprobado");
    expect(w.find("rect").attributes()).toMatchObject({ width: "230", height: "46" });
    expect(montar(caja("T-2")).find("g[role=button]").attributes("tabindex")).toBe("-1");
    expect(
      montar(caja("T-3", { eliminado: true }))
        .find("g[role=button]")
        .classes(),
    ).toContain("rg-graph-node--deleted");
  });

  test("clic, Enter y espacio seleccionan; el doble clic pliega solo los módulos", async () => {
    const w = montar(caja("M-A"));
    const g = w.find("g[role=button]");
    await g.trigger("click");
    await g.trigger("keydown", { key: "Enter" });
    await g.trigger("keydown", { key: " " });
    expect(w.emitted("seleccionar")!.map((e) => e[0])).toEqual(["M-A", "M-A", "M-A"]);
    await g.trigger("dblclick");
    expect(w.emitted("alternar")).toHaveLength(1);
    const tarea = montar(caja("T-1"));
    await tarea.find("g[role=button]").trigger("dblclick");
    expect(tarea.emitted("alternar")).toBeUndefined();
  });

  test("el botón de plegado muestra − o +, alterna sin seleccionar y declara su estado", async () => {
    const abierto = montar(caja("M-A", { toggle: { cerrado: false } }));
    const boton = abierto.find(".rg-graph-toggle");
    expect(boton.text()).toBe("−");
    expect(boton.attributes()).toMatchObject({ "aria-expanded": "true", "aria-label": "Cerrar M-A" });
    await boton.trigger("click");
    expect(abierto.emitted("alternar")![0]).toEqual(["M-A"]);
    expect(abierto.emitted("seleccionar")).toBeUndefined();
    const cerrado = montar(caja("M-B", { toggle: { cerrado: true } }));
    expect(cerrado.find(".rg-graph-toggle").text()).toBe("+");
    expect(cerrado.find(".rg-graph-toggle").attributes("aria-expanded")).toBe("false");
    expect(montar(caja("T-1")).find(".rg-graph-toggle").exists()).toBe(false);
  });
});

describe("GraphEdge y ZoomControls", () => {
  test("la arista usa su trazo y se punteó si es de un nodo eliminado", () => {
    const w = mount(GraphEdge, { props: { arista: { id: "T-1", d: "M0,0 C1,1 2,2 3,3", eliminada: true } } });
    expect(w.attributes("d")).toBe("M0,0 C1,1 2,2 3,3");
    expect(w.classes()).toContain("rg-graph-edge--deleted");
  });

  test("los tres botones tienen nombre accesible y emiten", async () => {
    const w = mount(ZoomControls);
    expect(w.findAll("button").map((b) => b.attributes("aria-label"))).toEqual(["Acercar", "Alejar", "Ajustar"]);
    for (const b of w.findAll("button")) await b.trigger("click");
    expect([w.emitted("acercar"), w.emitted("alejar"), w.emitted("ajustar")].map((e) => e?.length)).toEqual([1, 1, 1]);
    document.body.appendChild(w.element);
    expect(
      (await axe(w.element as Element, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } }))
        .violations,
    ).toEqual([]);
  });
});

describe("GraphView", () => {
  const props = () => ({ grafo: grafo(), desde: null as string | null, mostrar: { id: null as string | null, n: 0 } });
  const montar = (p = props()) => {
    const w = mount(GraphView, { props: p, attachTo: document.body });
    return w;
  };

  test("dibuja aristas y cajas dentro de un grupo transformado, con una sola caja en el orden de tabulación", () => {
    const w = montar();
    expect(w.findAll("path.rg-graph-edge")).toHaveLength(1);
    expect(w.findAll("g[role=button][data-id]").map((g) => g.attributes("data-id"))).toEqual(["M-A", "T-1"]);
    expect(w.findAll("g[data-id][tabindex='0']").map((g) => g.attributes("data-id"))).toEqual(["T-1"]); // la seleccionada
    expect(w.find("svg > g").attributes("transform")).toMatch(/^translate\(/);
    expect(w.text()).toContain("Clic en un nodo");
  });

  test("se encaja al aparecer cuando hay medidas, y no vuelve a hacerlo al recibir datos nuevos", async () => {
    const w = mount(GraphView, { props: props(), attachTo: document.body });
    await nextTick();
    const canvas = w.find(".rg-graph__canvas").element as HTMLElement;
    conMedidas(canvas);
    await w.findAll("button")[2]!.trigger("click"); // Ajustar
    const t = w.find("svg > g").attributes("transform");
    expect(t).toContain("scale(1.2)");
    await w.findAll("button")[0]!.trigger("click"); // Acercar
    const acercado = w.find("svg > g").attributes("transform");
    expect(acercado).not.toBe(t);
    await w.setProps({ grafo: { ...grafo(), cajas: [...grafo().cajas, caja("T-2", { x: 270, y: 58 })] } });
    expect(w.find("svg > g").attributes("transform")).toBe(acercado); // se respeta el zoom del usuario
  });

  test("la rueda hace zoom y arrastrar desplaza", async () => {
    const w = montar();
    const svg = w.find("svg");
    const antes = w.find("svg > g").attributes("transform");
    await svg.trigger("wheel", { deltaY: -300, clientX: 10, clientY: 10 });
    expect(w.find("svg > g").attributes("transform")).not.toBe(antes);
    (svg.element as unknown as SVGElement).setPointerCapture = () => {};
    const t0 = w.find("svg > g").attributes("transform");
    await svg.trigger("pointerdown", { clientX: 0, clientY: 0, pointerId: 1 });
    expect(w.find(".rg-graph__canvas").classes()).toContain("rg-graph__canvas--dragging");
    await svg.trigger("pointermove", { clientX: 40, clientY: 10 });
    expect(w.find("svg > g").attributes("transform")).not.toBe(t0);
    await svg.trigger("pointerup");
    expect(w.find(".rg-graph__canvas").classes()).not.toContain("rg-graph__canvas--dragging");
  });

  test("reenvía la selección y el plegado de las cajas", async () => {
    const w = montar();
    await w.find("g[data-id='T-1']").trigger("click");
    expect(w.emitted("seleccionar")![0]).toEqual(["T-1"]);
    await w.find(".rg-graph-toggle").trigger("click");
    expect(w.emitted("alternar")![0]).toEqual(["M-A"]);
  });

  test("centra la caja pedida cuando sube el contador", async () => {
    const w = montar();
    await nextTick();
    conMedidas(w.find(".rg-graph__canvas").element as HTMLElement, 800, 600);
    const antes = w.find("svg > g").attributes("transform");
    await w.setProps({ mostrar: { id: "T-1", n: 1 } });
    await nextTick();
    await nextTick();
    const despues = w.find("svg > g").attributes("transform")!;
    expect(despues).not.toBe(antes);
    const [, x] = /translate\(([-\d.]+),/.exec(despues)!;
    const k = Number(/scale\(([\d.]+)\)/.exec(despues)![1]);
    expect(Number(x) + (270 + 115) * k).toBeCloseTo(400);
  });

  test("vacío muestra cómo crear nodos, y con comparación la leyenda de colores", () => {
    const w = montar({ grafo: { ...grafo(), cajas: [], aristas: [] }, desde: "⚑ v1", mostrar: { id: null, n: 0 } });
    expect(w.find("svg").exists()).toBe(false);
    expect(w.text()).toContain("El grafo está vacío.");
    expect(w.text()).toContain("Cambios desde ⚑ v1");
  });

  test("el primer grafo que llega después de montar también se encaja", async () => {
    const w = montar({ grafo: { ...grafo(), cajas: [], aristas: [] }, desde: null, mostrar: { id: null, n: 0 } });
    await w.setProps({ grafo: grafo() });
    await nextTick();
    expect(w.find("svg").exists()).toBe(true);
  });

  test("es accesible", async () => {
    const w = montar();
    expect(
      (await axe(w.element as Element, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } }))
        .violations,
    ).toEqual([]);
  });
});
