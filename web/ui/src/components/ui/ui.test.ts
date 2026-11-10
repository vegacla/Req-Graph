import { mount } from "@vue/test-utils";
import { axe } from "vitest-axe";
import { beforeAll, describe, expect, test } from "vitest";
import { nextTick } from "vue";
import Button from "./Button.vue";
import Chip from "./Chip.vue";
import ConfirmDialog from "./ConfirmDialog.vue";
import Dialog from "./Dialog.vue";
import EmptyState from "./EmptyState.vue";
import ErrorState from "./ErrorState.vue";
import Icon from "./Icon.vue";
import Kbd from "./Kbd.vue";
import LoadingState from "./LoadingState.vue";
import Notice from "./Notice.vue";
import PromptDialog from "./PromptDialog.vue";
import RadioGroup from "./RadioGroup.vue";
import SegmentedControl from "./SegmentedControl.vue";
import SelectField from "./SelectField.vue";
import SwitchField from "./SwitchField.vue";
import TextAreaField from "./TextAreaField.vue";
import TextField from "./TextField.vue";
import Toast from "./Toast.vue";
import ToastRegion from "./ToastRegion.vue";
import Tooltip from "./Tooltip.vue";

/** Sin infracciones de accesibilidad (roles, nombres, ARIA). El contraste lo cubren los tests de tokens. */
async function accesible(w: ReturnType<typeof mount>) {
  document.body.appendChild(w.element);
  const r = await axe(w.element as Element, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(r.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

beforeAll(() => {
  // happy-dom no implementa el elemento <dialog> modal por completo
  const d = HTMLDialogElement.prototype as HTMLDialogElement & { open: boolean };
  if (!d.showModal) {
    d.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    d.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
});

describe("Button", () => {
  test("variante, tamaño, tipo y estado deshabilitado", async () => {
    const w = mount(Button, { props: { variante: "primary", pequeno: true }, slots: { default: "Decidir" } });
    expect(w.classes()).toEqual(expect.arrayContaining(["rg-button", "rg-button--primary", "rg-button--small"]));
    expect(w.attributes("type")).toBe("button");
    expect(mount(Button, { props: { disabled: true } }).attributes("disabled")).toBeDefined();
    await accesible(w);
  });
});

describe("Chip", () => {
  test("tono y marca", async () => {
    const w = mount(Chip, { props: { tono: "peligro", marca: true }, slots: { default: "eliminado" } });
    expect(w.classes()).toEqual(expect.arrayContaining(["rg-chip--peligro", "rg-chip--mark"]));
    expect(mount(Chip).classes()).toContain("rg-chip--neutro");
  });
});

describe("Icon", () => {
  test("es decorativo y dibuja el ícono pedido", async () => {
    const w = mount(Icon, { props: { nombre: "search" } });
    expect(w.attributes("aria-hidden")).toBe("true");
    expect(w.find("circle").exists()).toBe(true);
    expect(
      mount(Icon, { props: { nombre: "caret" } })
        .find("path")
        .exists(),
    ).toBe(true);
  });
});

describe("SegmentedControl", () => {
  const props = {
    modelValue: "arbol",
    etiqueta: "Vista",
    opciones: [
      { valor: "arbol", etiqueta: "Árbol" },
      { valor: "grafo", etiqueta: "Grafo" },
    ],
  };
  test("marca la opción activa y emite al elegir otra", async () => {
    const w = mount(SegmentedControl, { props });
    expect(w.findAll("[role=radio]").map((o) => o.attributes("aria-checked"))).toEqual(["true", "false"]);
    await w.findAll("button")[1]!.trigger("click");
    expect(w.emitted("update:modelValue")![0]).toEqual(["grafo"]);
    await accesible(w);
  });
});

describe("SelectField", () => {
  test("opciones sueltas y agrupadas, y emite el valor elegido", async () => {
    const w = mount(SelectField, {
      props: {
        modelValue: "",
        etiqueta: "Ver",
        vacio: "Actual",
        opciones: [
          { valor: "v1", etiqueta: "⚑ v1", grupo: "b" },
          { valor: "cs:1", etiqueta: "#1", grupo: "c" },
        ],
        grupos: { b: "Baselines", c: "Changesets" },
      },
    });
    expect(w.findAll("optgroup").map((g) => g.attributes("label"))).toEqual(["Baselines", "Changesets"]);
    expect(w.findAll("option")).toHaveLength(3);
    await w.find("select").setValue("cs:1");
    expect(w.emitted("update:modelValue")![0]).toEqual(["cs:1"]);
    await accesible(w);
  });
});

describe("campos de texto", () => {
  test("TextField emite lo escrito y puede ocultar la etiqueta sin quitarla", async () => {
    const w = mount(TextField, {
      props: { modelValue: "", etiqueta: "Buscar", ocultarEtiqueta: true, placeholder: "Buscar…" },
    });
    await w.find("input").setValue("gasto");
    expect(w.emitted("update:modelValue")![0]).toEqual(["gasto"]);
    expect(w.find(".rg-field__label").classes()).toContain("rg-visually-hidden");
    await accesible(w);
  });

  test("TextAreaField emite lo escrito", async () => {
    const w = mount(TextAreaField, { props: { modelValue: "", etiqueta: "Nota" } });
    await w.find("textarea").setValue("hola");
    expect(w.emitted("update:modelValue")![0]).toEqual(["hola"]);
    await accesible(w);
  });
});

describe("RadioGroup", () => {
  test("agrupa por nombre, marca la opción y emite el id", async () => {
    const w = mount(RadioGroup, {
      props: {
        nombre: "q1",
        leyenda: "Opciones",
        modelValue: "a",
        opciones: [
          { id: "a", texto: "Sí" },
          { id: "b", texto: "No" },
        ],
      },
    });
    const radios = w.findAll("input");
    expect(radios.map((r) => (r.element as HTMLInputElement).checked)).toEqual([true, false]);
    expect(w.text()).toContain("a) Sí");
    await radios[1]!.setValue(true);
    expect(w.emitted("update:modelValue")![0]).toEqual(["b"]);
    await accesible(w);
  });
});

describe("SwitchField", () => {
  test("es un interruptor accesible que refleja y cambia su valor", async () => {
    const w = mount(SwitchField, {
      props: { modelValue: false, etiqueta: "Eliminados", descripcion: "Muestra lo borrado" },
    });
    const input = w.find("input");
    expect(input.attributes("role")).toBe("switch");
    expect(input.attributes("aria-checked")).toBe("false");
    expect(w.text()).toContain("Muestra lo borrado");
    await input.setValue(true);
    expect(w.emitted("update:modelValue")![0]).toEqual([true]);
    await w.setProps({ modelValue: true });
    expect((input.element as HTMLInputElement).checked).toBe(true);
    expect(input.attributes("aria-checked")).toBe("true");
    await accesible(w);
  });
});

describe("Kbd, Notice y estados", () => {
  test("renderizan su contenido con el rol adecuado", async () => {
    expect(mount(Kbd, { slots: { default: "/" } }).element.tagName).toBe("KBD");
    expect(
      mount(Notice, { props: { tono: "peligro", alerta: true }, slots: { default: "Eliminado" } }).attributes("role"),
    ).toBe("alert");
    expect(mount(Notice, { slots: { default: "x" } }).classes()).toContain("rg-notice--info");
    expect(mount(LoadingState).text()).toBe("Cargando…");
    expect(mount(LoadingState).attributes("role")).toBe("status");
    expect(mount(ErrorState, { slots: { default: "Falló" } }).attributes("role")).toBe("alert");
    expect(mount(EmptyState, { slots: { default: "Vacío" } }).text()).toBe("Vacío");
  });
});

describe("Tooltip", () => {
  test("se dibuja en el body solo cuando es visible, con rol tooltip", async () => {
    const ancla = document.createElement("button");
    document.body.appendChild(ancla);
    const w = mount(Tooltip, {
      props: { visible: false, ancla },
      slots: { default: "Texto original" },
      attachTo: document.body,
    });
    expect(document.body.querySelector("[role=tooltip]")).toBeNull();
    await w.setProps({ visible: true });
    await nextTick();
    const t = document.body.querySelector("[role=tooltip]") as HTMLElement;
    expect(t.textContent).toContain("Texto original");
    expect(t.style.getPropertyValue("--float-x")).toBe("8px"); // dentro de la ventana
    w.unmount();
  });
});

describe("Dialog", () => {
  test("se abre y se cierra con la propiedad, y Esc pide cerrar", async () => {
    const w = mount(Dialog, {
      props: { abierto: false, titulo: "Título" },
      slots: { default: "Cuerpo", acciones: "<button>Ok</button>" },
    });
    const d = w.find("dialog").element as HTMLDialogElement;
    expect(d.open).toBe(false);
    await w.setProps({ abierto: true });
    expect(d.open).toBe(true);
    expect(d.getAttribute("aria-labelledby")).toBe(w.find("h2").attributes("id"));
    await w.find("dialog").trigger("cancel");
    expect(w.emitted("cerrar")).toHaveLength(1);
    await w.find("dialog").trigger("click"); // clic en el fondo
    expect(w.emitted("cerrar")).toHaveLength(2);
    await w.find(".rg-dialog__panel").trigger("click"); // clic dentro no cierra
    expect(w.emitted("cerrar")).toHaveLength(2);
    await w.setProps({ abierto: false });
    expect(d.open).toBe(false);
  });
});

describe("ConfirmDialog", () => {
  const props = {
    abierto: true,
    titulo: "Cambiar la decisión",
    mensaje: "Reemplaza la vigente.",
    confirmar: "Cambiar",
  };

  test("emite aceptar o cancelar", async () => {
    const w = mount(ConfirmDialog, { props });
    const botones = w.findAll("button");
    expect(botones.map((b) => b.text())).toEqual(["Cancelar", "Cambiar"]);
    await botones[1]!.trigger("click");
    await botones[0]!.trigger("click");
    expect(w.emitted("aceptar")).toHaveLength(1);
    expect(w.emitted("cancelar")).toHaveLength(1);
    await accesible(w);
  });

  test("en la variante destructiva el foco inicial va a Cancelar", () => {
    const destructiva = mount(ConfirmDialog, { props: { ...props, variante: "destructiva" } });
    const [cancelar, aceptar] = destructiva.findAll("button");
    expect(cancelar!.attributes("autofocus")).toBeDefined();
    expect(aceptar!.attributes("autofocus")).toBeUndefined();
    const normal = mount(ConfirmDialog, { props });
    expect(normal.findAll("button")[1]!.attributes("autofocus")).toBeDefined();
  });
});

describe("PromptDialog", () => {
  test("no deja aceptar sin texto, y devuelve el texto recortado", async () => {
    const w = mount(PromptDialog, {
      props: { abierto: true, titulo: "Comentar", etiqueta: "Comentario", confirmar: "Comentar" },
    });
    const aceptar = w.findAll("button")[1]!;
    expect(aceptar.attributes("disabled")).toBeDefined();
    await w.find("textarea").setValue("  ojo con esto ");
    expect(aceptar.attributes("disabled")).toBeUndefined();
    await aceptar.trigger("click");
    expect(w.emitted("aceptar")![0]).toEqual(["ojo con esto"]);
    await w.findAll("button")[0]!.trigger("click");
    expect(w.emitted("cancelar")).toHaveLength(1);
    await accesible(w);
  });

  test("al volver a abrirse empieza vacío", async () => {
    const w = mount(PromptDialog, { props: { abierto: true, titulo: "t", etiqueta: "e" } });
    await w.find("textarea").setValue("algo");
    await w.setProps({ abierto: false });
    await w.setProps({ abierto: true });
    expect((w.find("textarea").element as HTMLTextAreaElement).value).toBe("");
  });
});

describe("Toast", () => {
  test("los errores usan role=alert, el resto status; pausan con el mouse y el foco, y se cierran", async () => {
    const error = mount(Toast, { props: { tono: "peligro", mensaje: "Falló" } });
    expect(error.attributes("role")).toBe("alert");
    const w = mount(Toast, { props: { tono: "exito", mensaje: "Guardado", repeticiones: 3 } });
    expect(w.attributes("role")).toBe("status");
    expect(w.text()).toContain("×3");
    await w.trigger("mouseenter");
    await w.trigger("mouseleave");
    await w.trigger("focusin");
    await w.trigger("focusout");
    expect(w.emitted("pausar")).toHaveLength(2);
    expect(w.emitted("reanudar")).toHaveLength(2);
    await w.find("button").trigger("click");
    expect(w.emitted("cerrar")).toHaveLength(1);
    expect(w.find("button").attributes("aria-label")).toBe("Cerrar aviso");
    await accesible(w);
  });

  test("ToastRegion es una región aria-live y reenvía los eventos con el id", async () => {
    const w = mount(ToastRegion, { props: { toasts: [{ id: 7, tono: "info", mensaje: "Hola", repeticiones: 1 }] } });
    expect(w.attributes("aria-live")).toBe("polite");
    await w.find("button").trigger("click");
    expect(w.emitted("cerrar")![0]).toEqual([7]);
    await w.find(".rg-toast").trigger("mouseenter");
    expect(w.emitted("pausar")![0]).toEqual([7]);
    await accesible(w);
  });
});
