import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test, vi } from "vitest";
import { axe } from "vitest-axe";
import LiveIndicator from "./LiveIndicator.vue";
import MomentSelect from "./MomentSelect.vue";
import ProjectSelect from "./ProjectSelect.vue";
import ProposalsButton from "./ProposalsButton.vue";
import SearchBox from "./SearchBox.vue";
import SearchResults from "./SearchResults.vue";
import SessionMenu from "./SessionMenu.vue";
import SettingsMenu from "./SettingsMenu.vue";
import SummaryText from "./SummaryText.vue";

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

const sinContraste = {
  rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
};
const resultados = [
  { id: "T-1", titulo: "Pagar con tarjeta", eliminado: false, ruta: "Pagos" },
  { id: "T-2", titulo: "Pagar con cheque", eliminado: true, ruta: "Pagos › Antiguos" },
];

describe("ProjectSelect", () => {
  test("sin proyectos no se dibuja; con proyectos emite la referencia elegida", async () => {
    expect(
      mount(ProjectSelect, { props: { modelValue: "", proyectos: [] } })
        .find("select")
        .exists(),
    ).toBe(false);
    const w = mount(ProjectSelect, {
      props: {
        modelValue: "a/uno",
        proyectos: [
          { ref: "a/uno", etiqueta: "ACME · Uno" },
          { ref: "b/dos", etiqueta: "Beta · Dos" },
        ],
      },
    });
    await w.find("select").setValue("b/dos");
    expect(w.emitted("update:modelValue")![0]).toEqual(["b/dos"]);
  });
});

describe("MomentSelect", () => {
  test("separa baselines y changesets y respeta el texto del valor vacío", async () => {
    const w = mount(MomentSelect, {
      props: {
        modelValue: "",
        etiqueta: "Ver",
        vacio: "Actual",
        opciones: [
          { valor: "v1", etiqueta: "⚑ v1 (#1)", grupo: "baselines" },
          { valor: "cs:2", etiqueta: "#2 · Segundo", grupo: "changesets" },
        ],
      },
    });
    expect(w.findAll("optgroup").map((g) => g.attributes("label"))).toEqual(["Baselines", "Changesets"]);
    expect(w.find("option").text()).toBe("Actual");
    await w.find("select").setValue("v1");
    expect(w.emitted("update:modelValue")![0]).toEqual(["v1"]);
  });
});

describe("ProposalsButton, SessionMenu, SummaryText", () => {
  test("el botón muestra la cantidad, se marca activo y emite", async () => {
    const w = mount(ProposalsButton, { props: { cantidad: 3, activo: true } });
    expect(w.text()).toBe("Propuestas (3)");
    expect(w.attributes("aria-pressed")).toBe("true");
    expect(w.classes()).toContain("rg-proposals-button--on");
    await w.trigger("click");
    expect(w.emitted("alternar")).toHaveLength(1);
  });

  test("la sesión solo se muestra con usuario y permite salir", async () => {
    expect(
      mount(SessionMenu, { props: { nombre: null, rol: "admin" } })
        .find(".rg-session")
        .exists(),
    ).toBe(false);
    const w = mount(SessionMenu, { props: { nombre: "Ana", rol: "cliente" } });
    expect(w.text()).toContain("Ana · cliente");
    await w.find("button").trigger("click");
    expect(w.emitted("salir")).toHaveLength(1);
    expect(mount(SummaryText, { props: { texto: "2 módulos" } }).text()).toBe("2 módulos");
  });
});

describe("SettingsMenu", () => {
  const montar = () =>
    mount(SettingsMenu, { props: { etiqueta: "Ajustes" }, slots: { default: "<p class='x'>contenido</p>" }, attachTo: document.body });

  test("está cerrado, se abre con el engranaje y expone aria-expanded", async () => {
    const w = montar();
    const boton = w.find("button");
    expect(boton.attributes("aria-label")).toBe("Ajustes");
    expect(boton.attributes("aria-expanded")).toBe("false");
    expect(w.find(".x").exists()).toBe(false);
    await boton.trigger("click");
    expect(boton.attributes("aria-expanded")).toBe("true");
    expect(w.find(".x").text()).toBe("contenido");
    await boton.trigger("click");
    expect(w.find(".x").exists()).toBe(false);
    w.unmount();
  });

  test("se cierra con Esc (devolviendo el foco) y con un clic fuera", async () => {
    const w = montar();
    await w.find("button").trigger("click");
    await w.find(".x").trigger("keydown", { key: "Escape" });
    expect(w.find(".x").exists()).toBe(false);
    expect(document.activeElement).toBe(w.find("button").element);
    await w.find("button").trigger("click");
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await w.vm.$nextTick();
    expect(w.find(".x").exists()).toBe(false);
    w.unmount();
  });
});

describe("LiveIndicator", () => {
  test("late casi un segundo cada vez que sube el pulso", async () => {
    vi.useFakeTimers();
    const w = mount(LiveIndicator, { props: { pulso: 0, titulo: "Se actualiza solo" } });
    expect(w.classes()).not.toContain("rg-live--pulse");
    await w.setProps({ pulso: 1 });
    expect(w.classes()).toContain("rg-live--pulse");
    vi.advanceTimersByTime(901);
    await w.vm.$nextTick();
    expect(w.classes()).not.toContain("rg-live--pulse");
    expect(w.attributes("aria-label")).toBe("Se actualiza solo");
  });
});

describe("SearchResults", () => {
  test("lista los resultados con su ruta, marca el activo y los eliminados, y emite el elegido", async () => {
    const w = mount(SearchResults, { props: { resultados, activo: 1 } });
    const items = w.findAll("[role=option]");
    expect(items.map((i) => i.attributes("aria-selected"))).toEqual(["false", "true"]);
    expect(items[1]!.classes()).toEqual(
      expect.arrayContaining(["rg-results__item--active", "rg-results__item--deleted"]),
    );
    expect(items[1]!.text()).toContain("eliminado");
    await items[0]!.trigger("click");
    expect(w.emitted("elegir")![0]).toEqual(["T-1"]);
    document.body.appendChild(w.element);
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });

  test("sin resultados lo dice", () => {
    expect(mount(SearchResults, { props: { resultados: [], activo: -1 } }).text()).toBe("Sin resultados");
  });
});

describe("SearchBox", () => {
  const props = { modelValue: "", resultados, activo: 0, abierto: true };
  const montar = (extra = {}) => mount(SearchBox, { props: { ...props, ...extra }, attachTo: document.body });

  test("escribir, enfocar y las teclas se traducen en eventos", async () => {
    const w = montar();
    const input = w.find("input");
    await input.setValue("pagar");
    expect(w.emitted("update:modelValue")![0]).toEqual(["pagar"]);
    await input.trigger("focus");
    expect(w.emitted("abrir")).toHaveLength(1);
    await input.trigger("keydown", { key: "ArrowDown" });
    await input.trigger("keydown", { key: "ArrowUp" });
    expect(w.emitted("mover")!.map((e) => e[0])).toEqual([1, -1]);
    await input.trigger("keydown", { key: "Enter" });
    expect(w.emitted("elegir")![0]).toEqual([null]); // Enter elige el activo
    await input.trigger("keydown", { key: "Escape" });
    expect(w.emitted("cerrar")).toHaveLength(1);
  });

  test("Enter sin resultados no elige nada", async () => {
    const w = montar({ resultados: [] });
    await w.find("input").trigger("keydown", { key: "Enter" });
    expect(w.emitted("elegir")).toBeUndefined();
  });

  test("«/» enfoca el buscador desde cualquier parte, salvo escribiendo en otro campo; un clic fuera lo cierra", async () => {
    const w = montar();
    const otro = document.createElement("input");
    document.body.appendChild(otro);
    otro.focus();
    otro.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(document.activeElement).toBe(otro);
    otro.blur();
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "/", bubbles: true }));
    expect(document.activeElement).toBe(w.find("input").element);
    document.body.click();
    expect(w.emitted("cerrar")).toHaveLength(1);
    await w.find("input").trigger("click");
    expect(w.emitted("cerrar")).toHaveLength(1); // un clic dentro no lo cierra
    w.unmount();
  });

  test("con la lista cerrada no hay resultados en pantalla, y es accesible", async () => {
    const w = montar({ abierto: false });
    expect(w.findComponent(SearchResults).exists()).toBe(false);
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });
});
