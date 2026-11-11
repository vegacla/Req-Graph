import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test } from "vitest";
import { nextTick } from "vue";
import { axe } from "vitest-axe";
import FontSizeControl from "./FontSizeControl.vue";
import AppHeader from "./AppHeader.vue";
import AppShell from "./AppShell.vue";
import BrandMark from "./BrandMark.vue";
import Pane from "./Pane.vue";
import PaneSplitter from "./PaneSplitter.vue";

afterEach(() => document.body.replaceChildren());

describe("AppShell", () => {
  test("pasa el ancho del panel como variable CSS", async () => {
    const w = mount(AppShell, {
      props: { anchoPanel: 420 },
      slots: { default: "<p>contenido</p>", header: "<header>h</header>" },
    });
    const main = w.find("main").element as HTMLElement;
    expect(main.style.getPropertyValue("--panel-w")).toBe("420px");
    await w.setProps({ anchoPanel: 500 });
    expect(main.style.getPropertyValue("--panel-w")).toBe("500px");
    expect(w.text()).toContain("contenido");
    expect(w.vm.caja()).not.toBeNull();
  });
});

describe("AppHeader y BrandMark", () => {
  test("separa lo principal de lo lateral, y la marca lleva su punto", () => {
    const w = mount(AppHeader, { slots: { default: "<span>a</span>", aside: "<span>b</span>" } });
    expect(w.find(".rg-header__main").text()).toBe("a");
    expect(w.find(".rg-header__aside").text()).toBe("b");
    expect(mount(BrandMark).text()).toBe("Req·Graph");
  });
});

describe("Pane", () => {
  test("título, acciones y escala de letra como variable --k", async () => {
    const w = mount(Pane, {
      props: { titulo: "Árbol", escala: 1.2 },
      slots: { default: "cuerpo", acciones: "<b>acc</b>" },
    });
    expect(w.find("h2").text()).toBe("Árbol");
    expect(w.find(".rg-pane__bar").text()).toContain("acc");
    const cuerpo = w.find(".rg-pane__body").element as HTMLElement;
    expect(cuerpo.style.getPropertyValue("--k")).toBe("1.2");
    await w.setProps({ escala: 0.8 });
    expect(cuerpo.style.getPropertyValue("--k")).toBe("0.8");
    expect(w.classes()).toContain("rg-pane--lienzo");
    expect(mount(Pane, { props: { titulo: "D", variante: "detalle" } }).classes()).toContain("rg-pane--detalle");
  });

  test("el slot titulo reemplaza al encabezado y el panel conserva su nombre accesible", () => {
    const w = mount(Pane, { props: { titulo: "Grafo" }, slots: { titulo: "<i class='t'>sel</i>" } });
    expect(w.find("h2").exists()).toBe(false);
    expect(w.find(".t").exists()).toBe(true);
    expect(w.attributes("aria-label")).toBe("Grafo");
    expect(mount(Pane, { props: { titulo: "T" } }).attributes("aria-label")).toBeUndefined();
  });

  test("el slot meta va a la derecha del título y las acciones al final", () => {
    const w = mount(Pane, { props: { titulo: "T" }, slots: { meta: "<i>m</i>", acciones: "<b>a</b>" } });
    const hijos = [...w.find(".rg-pane__bar").element.children].map((e) => e.className);
    expect(hijos).toEqual(["rg-pane__title", "rg-pane__meta", "rg-pane__actions"]);
    expect(mount(Pane, { props: { titulo: "T" } }).find(".rg-pane__meta").exists()).toBe(false);
  });
});

describe("FontSizeControl", () => {
  test("muestra el porcentaje y emite -1, 0 o +1", async () => {
    const w = mount(FontSizeControl, { props: { valor: 1.1, etiqueta: "Letra del árbol" } });
    expect(w.text()).toContain("110%");
    const [menos, valor, mas] = w.findAll("button");
    await menos!.trigger("click");
    await valor!.trigger("click");
    await mas!.trigger("click");
    expect(w.emitted("cambiar")!.map((e) => e[0])).toEqual([-1, 0, 1]);
    expect(mount(FontSizeControl, { props: { valor: 1, etiqueta: "x", deshabilitado: true } }).classes()).toContain(
      "rg-font-size--off",
    );
    document.body.appendChild(w.element);
    expect((await axe(w.element as Element, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual(
      [],
    );
  });
});

describe("PaneSplitter", () => {
  const montar = () => mount(PaneSplitter, { props: { valor: 400, min: 280, max: 900 }, attachTo: document.body });

  test("es un separador accesible con su valor y sus límites", async () => {
    const w = montar();
    expect(w.attributes()).toMatchObject({
      role: "separator",
      "aria-valuenow": "400",
      "aria-valuemin": "280",
      "aria-valuemax": "900",
      tabindex: "0",
    });
    expect((await axe(w.element as Element, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual(
      [],
    );
  });

  test("arrastrar emite la posición del puntero y marca el documento mientras dura", async () => {
    const w = montar();
    const el = w.element as HTMLElement;
    el.setPointerCapture = () => {};
    el.releasePointerCapture = () => {};
    await w.trigger("pointermove", { clientX: 50 }); // sin arrastrar no hace nada
    expect(w.emitted("mover")).toBeUndefined();
    await w.trigger("pointerdown", { pointerId: 1 });
    expect(document.body.classList.contains("rg-is-dragging")).toBe(true);
    expect(w.classes()).toContain("rg-splitter--active");
    await w.trigger("pointermove", { clientX: 700 });
    expect(w.emitted("mover")![0]).toEqual([700]);
    await w.trigger("pointerup", { pointerId: 1 });
    expect(w.emitted("terminar")).toHaveLength(1);
    expect(document.body.classList.contains("rg-is-dragging")).toBe(false);
    await nextTick();
    expect(w.classes()).not.toContain("rg-splitter--active");
  });

  test("con el teclado: izquierda ensancha, derecha estrecha, Inicio y doble clic restablecen", async () => {
    const w = montar();
    await w.trigger("keydown", { key: "ArrowLeft" });
    await w.trigger("keydown", { key: "ArrowRight" });
    await w.trigger("keydown", { key: "Home" });
    await w.trigger("keydown", { key: "a" });
    await w.trigger("dblclick");
    expect(w.emitted("paso")!.map((e) => e[0])).toEqual([1, -1]);
    expect(w.emitted("restablecer")).toHaveLength(2);
  });
});
