import { mount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { estadoEjemplo, nodosEjemplo } from "@/testing/fixtures";
import { simularDialogo } from "@/testing/dom";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

async function entorno(opts: Parameters<typeof entornoFalso>[0] = {}) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("@/stores/preferences");
  const falso = entornoFalso(opts);
  reiniciarPreferencias(falso.entorno);
  api.estado.mockResolvedValue(estadoEjemplo({ propuestas: 2 }));
  api.grafo.mockResolvedValue({
    momento: { changeset: 2, etiqueta: "actual" },
    nodos: nodosEjemplo(),
    diff: null,
  });
  api.historial.mockResolvedValue([]);
  api.proyectos.mockResolvedValue({
    activo: null,
    proyectos: [
      { ref: "acme/tienda", clienteNombre: "ACME", nombre: "Tienda" },
      { ref: "beta/app", clienteNombre: "Beta", nombre: "App" },
    ],
  });
  const { useGraph } = await import("@/stores/graph");
  const { useWorkspace } = await import("@/stores/workspace");
  useWorkspace().iniciar("acme/tienda");
  await useWorkspace().cargar();
  await useGraph().sondear();
  return { api, ...falso, graph: useGraph() };
}

beforeEach(() => {
  simularDialogo();
  localStorage.clear();
});
afterEach(() => document.body.replaceChildren());

describe("FeedbackHost", () => {
  test("muestra los toasts y permite cerrarlos", async () => {
    await entorno();
    const { default: FeedbackHost } = await import("./FeedbackHost.vue");
    const { useToasts } = await import("@/stores/toasts");
    const w = mount(FeedbackHost, { attachTo: document.body });
    const t = useToasts();
    t.error("No se pudo guardar");
    await flushPromises();
    expect(w.find("[role=alert]").text()).toContain("No se pudo guardar");
    await w.find("button[aria-label='Cerrar aviso']").trigger("click");
    expect(w.find("[role=alert]").exists()).toBe(false);
    t.vaciar();
  });

  test("abre la confirmación y devuelve lo que se eligió", async () => {
    await entorno();
    const { default: FeedbackHost } = await import("./FeedbackHost.vue");
    const { useConfirm } = await import("@/stores/confirm");
    const w = mount(FeedbackHost, { attachTo: document.body });
    const respuesta = useConfirm().confirmar({
      titulo: "Dirigir al cliente",
      mensaje: "¿Seguro?",
      confirmar: "Sí, dirigir",
    });
    await flushPromises();
    expect(w.find("dialog").attributes("open")).toBeDefined();
    expect(w.find("h2").text()).toBe("Dirigir al cliente");
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Sí, dirigir")!
      .trigger("click");
    expect(await respuesta).toBe(true);
    await flushPromises();
    expect(w.find("dialog").exists()).toBe(false);
  });

  test("pide texto con el diálogo propio y devuelve null al cancelar", async () => {
    await entorno();
    const { default: FeedbackHost } = await import("./FeedbackHost.vue");
    const { useConfirm } = await import("@/stores/confirm");
    const w = mount(FeedbackHost, { attachTo: document.body });
    const texto = useConfirm().pedirTexto({
      titulo: "Comentar la propuesta",
      etiqueta: "Comentario",
    });
    await flushPromises();
    await w.find("textarea").setValue("ojo con esto");
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Aceptar")!
      .trigger("click");
    expect(await texto).toBe("ojo con esto");
    await flushPromises();
    const cancelado = useConfirm().pedirTexto({ titulo: "Otro", etiqueta: "x" });
    await flushPromises();
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Cancelar")!
      .trigger("click");
    expect(await cancelado).toBeNull();
  });
});

describe("HeaderContainer", () => {
  async function montar(opts?: Parameters<typeof entorno>[0]) {
    const e = await entorno(opts);
    const { default: HeaderContainer } = await import("./HeaderContainer.vue");
    const { usePreferences } = await import("@/stores/preferences");
    const w = mount(HeaderContainer, { attachTo: document.body });
    await flushPromises();
    return { ...e, w, prefs: usePreferences().prefs };
  }

  test("muestra el proyecto, los momentos y la cantidad de propuestas", async () => {
    const { w } = await montar();
    expect(w.text()).toContain("Req·Graph");
    expect((w.find("select").element as HTMLSelectElement).value).toBe("acme/tienda");
    expect(w.text()).not.toContain("módulos ·");
    expect(w.text()).toContain("Propuestas (2)");
    expect(w.findAll("optgroup").map((g) => g.attributes("label"))).toEqual([
      "Baselines",
      "Changesets",
      "Baselines",
      "Changesets",
    ]);
  });

  test("cambiar «eliminados» y los momentos actualiza las preferencias", async () => {
    const { w, prefs } = await montar();
    await w.find("input[role=switch]").setValue(true);
    expect(prefs.elim).toBe(true);
    const [, ver, comparar] = w.findAll("select");
    await ver!.setValue("v1");
    await comparar!.setValue("cs:1");
    expect(prefs).toMatchObject({ at: "v1", since: "cs:1" });
  });

  test("el botón de propuestas alterna el panel y desaparece sin propuestas (salvo con el panel abierto)", async () => {
    const { w, prefs, api, graph } = await montar();
    await w.find(".rg-proposals-button").trigger("click");
    expect(prefs.verProp).toBe(true);
    api.estado.mockResolvedValue(estadoEjemplo({ propuestas: 0, ultimoSeq: 5 }));
    await graph.sondear();
    await flushPromises();
    expect(w.find(".rg-proposals-button").exists()).toBe(true);
    prefs.verProp = false;
    await flushPromises();
    expect(w.find(".rg-proposals-button").exists()).toBe(false);
  });

  test("buscar y elegir un resultado selecciona el nodo", async () => {
    vi.useFakeTimers();
    try {
      const { w, prefs, api } = await montar();
      api.buscar.mockResolvedValue([
        { id: "T-3", titulo: "Título T-3", tipo: "tarea", eliminado: false, ruta: ["M-B"] },
      ]);
      await w.find("input[type=search]").setValue("t-3");
      await vi.advanceTimersByTimeAsync(200);
      await flushPromises();
      expect(w.find("[role=listbox]").text()).toContain("Título T-3");
      await w.find("[role=option]").trigger("click");
      expect(prefs.sel).toBe("T-3");
      expect(w.find("[role=listbox]").exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test("con sesión muestra al usuario y sale sin pedir confirmación si no hay borradores", async () => {
    const { w } = await montar();
    const { useSession } = await import("@/stores/session");
    const { navegar } = await import("@/stores/navegacion");
    const ir = vi.spyOn(navegar, "ir").mockImplementation(() => {});
    const { api } = await import("@/api/endpoints");
    (api as unknown as Simulada).logout.mockResolvedValue({ ok: true });
    Object.assign(useSession().estado, { nombre: "Claudio", rol: "admin" });
    await flushPromises();
    expect(w.text()).not.toContain("Claudio · admin");
    await w.find(".rg-settings__button").trigger("click");
    expect(w.text()).toContain("Claudio · admin");
    await w
      .findAll("button")
      .find((b) => b.text() === "Salir")!
      .trigger("click");
    await flushPromises();
    expect(ir).toHaveBeenCalledWith("/login");
  });

  test("el cambio de tema se aplica al documento", async () => {
    const { w } = await montar();
    await w.find(".rg-settings__button").trigger("click");
    await w
      .findAll("[role=radio]")
      .find((r) => r.text() === "Oscuro")!
      .trigger("click");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("req.tema")).toBe("oscuro");
    delete document.documentElement.dataset.theme;
  });
});

describe("LienzoMetaContainer", () => {
  test("muestra el resumen del grafo y el indicador en vivo", async () => {
    await entorno();
    const { default: Meta } = await import("./LienzoMetaContainer.vue");
    const w = mount(Meta);
    await flushPromises();
    expect(w.text()).toContain("2 módulos · 2 tareas · 1 eliminados");
    expect(w.find(".rg-live").exists()).toBe(true);
  });
});

describe("App", () => {
  test("el selector de vista ocupa el lugar del título del panel principal", async () => {
    const { prefs } = await (async () => {
      await entorno();
      const { usePreferences } = await import("@/stores/preferences");
      return usePreferences();
    })();
    const { default: App } = await import("@/App.vue");
    const w = mount(App, { attachTo: document.body });
    await flushPromises();
    const barra = w.findAll(".rg-pane__bar")[0]!;
    expect(barra.find(".rg-pane__meta").text()).toContain("2 módulos · 2 tareas · 1 eliminados");
    expect(barra.find(".rg-pane__title").exists()).toBe(false);
    expect(barra.element.children[0]!.classList.contains("rg-segmented")).toBe(true);
    expect(barra.element.children[1]!.classList.contains("rg-pane__meta")).toBe(true);
    expect(barra.find(".rg-pane__actions .rg-font-size").exists()).toBe(true);
    expect(w.find("header .rg-segmented").exists()).toBe(false);
    await barra
      .findAll("[role=radio]")
      .find((r) => r.text() === "Grafo")!
      .trigger("click");
    expect(prefs.vista).toBe("grafo");
  });


  test("la manija y el control de letra cambian el ancho y la escala, y se recuerdan", async () => {
    await entorno();
    const { default: App } = await import("@/App.vue");
    const w = mount(App, { attachTo: document.body });
    await flushPromises();
    const main = w.find("main").element as HTMLElement;
    const ancho = () => Number.parseInt(main.style.getPropertyValue("--panel-w"));
    expect(ancho()).toBe(400);
    await w.find("[role=separator]").trigger("keydown", { key: "ArrowLeft" });
    expect(ancho()).toBeGreaterThan(400);
    expect(localStorage.getItem("req.panelW")).toBe(String(ancho()));
    await w.find("[role=separator]").trigger("dblclick");
    expect(ancho()).toBe(400);

    await w.find("button[aria-label='Aumentar letra']").trigger("click");
    expect((w.findAll(".rg-pane__body")[0]!.element as HTMLElement).style.getPropertyValue("--k")).toBe("1.1");
    expect(localStorage.getItem("req.fz.arbol")).toBe("1.1");
  });

  test("en la vista de grafo el control de letra del árbol queda apagado", async () => {
    await entorno({ search: "?vista=grafo" });
    const { default: App } = await import("@/App.vue");
    const w = mount(App, { attachTo: document.body });
    await flushPromises();
    expect(w.findAll(".rg-pane__title").map((t) => t.text())).toEqual(["Detalle"]);
    expect(w.findAll(".rg-pane")[0]!.attributes("aria-label")).toBe("Grafo");
    expect(w.findAll(".rg-font-size")[0]!.classes()).toContain("rg-font-size--off");
    expect(w.findAll(".rg-font-size")[1]!.classes()).not.toContain("rg-font-size--off");
  });
});
