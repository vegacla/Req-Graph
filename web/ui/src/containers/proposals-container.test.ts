import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { defineComponent, h } from "vue";
import type { Anotacion, Propuesta, Rol } from "@/api/types";
import { estadoEjemplo, nodosEjemplo, pregunta, propuesta } from "@/testing/fixtures";
import { simularDialogo } from "@/testing/dom";
import { entornoFalso } from "@/testing/stores";

vi.mock("@/api/endpoints", async () => {
  const { apiSimulada } = await import("@/testing/stores");
  return { api: apiSimulada() };
});

type Simulada = ReturnType<typeof import("@/testing/stores").apiSimulada>;

const decision = (opcion: string, texto: string | null = null): Anotacion => ({
  id: 1,
  propuesta: "P-0001",
  pregunta: "Q1",
  tipo: "decision",
  opcion,
  texto,
  autor: "claudio",
  rol: "admin",
  fecha: "",
});

/** El panel de propuestas junto con los avisos y diálogos globales, como en la aplicación. */
async function montar(
  rol: Rol = "admin",
  lista: Propuesta[] = [propuesta()],
  opts: Parameters<typeof entornoFalso>[0] = {},
) {
  vi.resetModules();
  const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
  const { reiniciarPreferencias } = await import("@/stores/preferences");
  const falso = entornoFalso(opts);
  reiniciarPreferencias(falso.entorno);
  api.estado.mockResolvedValue(estadoEjemplo({ propuestas: lista.length, anotaciones: 0 }));
  api.grafo.mockResolvedValue({ momento: { changeset: 2, etiqueta: "actual" }, nodos: nodosEjemplo(), diff: null });
  api.historial.mockResolvedValue([]);
  api.propuestas.mockResolvedValue(lista);
  api.anotar.mockResolvedValue({ ok: true, id: 1, fase: "revisar" });
  const { useGraph } = await import("@/stores/graph");
  await useGraph().sondear();
  (await import("@/stores/workspace")).useWorkspace().iniciar("acme/tienda");
  const { useSession } = await import("@/stores/session");
  const sesion = useSession();
  Object.assign(sesion.estado, {
    rol,
    abierto: rol === "admin" ? sesion.estado.abierto : false,
    nombre: rol === "cliente" ? "Ana" : null,
  });
  const { default: ProposalsContainer } = await import("./ProposalsContainer.vue");
  const { default: FeedbackHost } = await import("./FeedbackHost.vue");
  const { useProposals } = await import("@/stores/proposals");
  const { usePreferences } = await import("@/stores/preferences");
  const raiz = defineComponent({ render: () => [h(ProposalsContainer), h(FeedbackHost)] });
  const w = mount(raiz, { attachTo: document.body });
  await flushPromises();
  return { w, api, store: useProposals(), prefs: usePreferences().prefs, sesion, ...falso };
}

beforeEach(() => {
  simularDialogo();
  localStorage.clear();
});
afterEach(() => document.body.replaceChildren());

const boton = (
  w: { findAll: (s: string) => Array<{ text: () => string; trigger: (e: string) => Promise<void> }> },
  texto: string,
) => w.findAll("button").find((b) => b.text() === texto)!;

describe("ProposalsContainer (admin)", () => {
  test("carga las propuestas al abrirse y las muestra con sus preguntas e ítems", async () => {
    const { w, api } = await montar();
    expect(api.propuestas).toHaveBeenCalledTimes(1);
    expect(w.find("h3").text()).toBe("Propuestas pendientes");
    expect(w.findAll(".rg-question")).toHaveLength(2);
    expect(w.find(".rg-affected").text()).toContain("11.3 · Registrar gastos");
    expect(w.find(".rg-cli").text()).toBe("req propuesta aplicar P-0001 -p acme/tienda");
  });

  test("los avisos descartados se ocultan y el interruptor los muestra; la preferencia se recuerda", async () => {
    const { w, prefs, almacen } = await montar();
    expect(w.findAll(".rg-notice-item")).toHaveLength(1);
    expect(w.text()).toContain("descartó (1)");
    await w.find("input[role=switch]").setValue(true);
    expect(prefs.crudo).toBe(true);
    expect(w.findAll(".rg-notice-item")).toHaveLength(2);
    expect(w.find(".rg-notice-item__note").text()).toContain("otro perfil");
    expect(almacen.datos.get("crudo")).toBe("1");
  });

  test("decidir: valida en línea, guarda con la firma, avisa con un toast y deja la pregunta decidida con su botón Editar", async () => {
    const { w, api, sesion } = await montar();
    sesion.estado.abierto = true;
    await flushPromises();
    await w.find(".rg-sign-as input").setValue("Claudio");
    const q1 = w.findAll(".rg-question")[0]!;
    await q1.find("form").trigger("submit");
    expect(q1.find("[role=alert]").text()).toBe("Elige una opción o escribe un texto.");
    expect(api.anotar).not.toHaveBeenCalled();

    await q1.find("input[type=radio][value=b]").setValue(true);
    api.propuestas.mockResolvedValue([
      propuesta({
        preguntas: [pregunta("Q1", { estado: "decidida", decision: decision("b") }), pregunta("Q2")],
        fase: "revisar",
      }),
    ]);
    await q1.find("form").trigger("submit");
    await flushPromises();
    expect(api.anotar).toHaveBeenCalledWith("P-0001", "responder", {
      pregunta: "Q1",
      opcion: "b",
      texto: undefined,
      autor: "Claudio",
    });
    expect(w.find("[role=status]").text()).toContain("Decisión guardada en Q1");
    const despues = w.findAll(".rg-question")[0]!;
    expect(despues.find("form").exists()).toBe(false);
    expect(despues.find(".rg-decision").text()).toContain("b) No");
    expect(boton(despues as never, "Editar")).toBeDefined();
    expect(w.findAll(".rg-question")[1]!.find("form").exists()).toBe(true);
  });

  test("editar una decisión: reabre el formulario con lo decidido, pide confirmar y guarda", async () => {
    const decidida = propuesta({
      preguntas: [pregunta("Q1", { estado: "decidida", decision: decision("a", "nota previa") })],
    });
    const { w, api } = await montar("admin", [decidida]);
    await boton(w.findAll(".rg-question")[0] as never, "Editar").trigger("click");
    const q = w.findAll(".rg-question")[0]!;
    expect((q.find("input[type=radio][value=a]").element as HTMLInputElement).checked).toBe(true);
    expect((q.find("textarea").element as HTMLTextAreaElement).value).toBe("nota previa");
    expect(q.findAll(".rg-answer-form button").map((b) => b.text())).toEqual(["Guardar cambio", "Cancelar"]);

    await q.find("input[type=radio][value=b]").setValue(true);
    await q.find("form").trigger("submit");
    await flushPromises();
    expect(w.find("dialog").attributes("open")).toBeDefined();
    expect(w.find("dialog h2").text()).toBe("Cambiar la decisión");
    expect(api.anotar).not.toHaveBeenCalled();
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Cambiar decisión")!
      .trigger("click");
    await flushPromises();
    expect(api.anotar).toHaveBeenCalledWith(
      "P-0001",
      "responder",
      expect.objectContaining({ pregunta: "Q1", opcion: "b", texto: "nota previa" }),
    );
    expect(w.text()).toContain("Decisión de Q1 actualizada");
  });

  test("cancelar la edición vuelve a mostrar la decisión sin formulario", async () => {
    const decidida = propuesta({ preguntas: [pregunta("Q1", { estado: "decidida", decision: decision("a") })] });
    const { w } = await montar("admin", [decidida]);
    await boton(w.findAll(".rg-question")[0] as never, "Editar").trigger("click");
    await boton(w.findAll(".rg-question")[0] as never, "Cancelar").trigger("click");
    expect(w.find(".rg-question form").exists()).toBe(false);
    expect(w.find(".rg-decision").exists()).toBe(true);
  });

  test("dirigir al cliente pide confirmación y, si se cancela, no envía nada", async () => {
    const { w, api } = await montar();
    await boton(w.findAll(".rg-question")[0] as never, "Dirigir al cliente").trigger("click");
    await flushPromises();
    expect(w.find("dialog h2").text()).toBe("Dirigir la pregunta al cliente");
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Cancelar")!
      .trigger("click");
    await flushPromises();
    expect(api.anotar).not.toHaveBeenCalled();
    await boton(w.findAll(".rg-question")[0] as never, "Dirigir al cliente").trigger("click");
    await flushPromises();
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Dirigir al cliente")!
      .trigger("click");
    await flushPromises();
    expect(api.anotar).toHaveBeenCalledWith(
      "P-0001",
      "redirigir",
      expect.objectContaining({ pregunta: "Q1", a: "cliente" }),
    );
    expect(w.text()).toContain("Q1 dirigida al cliente");
  });

  test("comentar la propuesta usa el diálogo de texto propio", async () => {
    const { w, api } = await montar();
    await boton(w as never, "Comentar la propuesta").trigger("click");
    await flushPromises();
    expect(w.find("dialog h2").text()).toBe("Comentar la propuesta");
    await w.find("dialog textarea").setValue("revisar el 13.4");
    await w
      .findAll("dialog button")
      .find((b) => b.text() === "Comentar")!
      .trigger("click");
    await flushPromises();
    expect(api.anotar).toHaveBeenCalledWith("P-0001", "comentar", { texto: "revisar el 13.4", autor: undefined });
  });

  test("un error del servidor se avisa con un toast que no se cierra y lo escrito se conserva", async () => {
    const { w, api } = await montar();
    api.anotar.mockRejectedValue(new Error("la propuesta P-0001 ya está aplicada"));
    const q1 = w.findAll(".rg-question")[0]!;
    await q1.find("input[type=radio][value=a]").setValue(true);
    await q1.find("textarea").setValue("mi nota");
    await q1.find("form").trigger("submit");
    await flushPromises();
    expect(w.find("[role=alert]").text()).toContain("la propuesta P-0001 ya está aplicada");
    expect((w.findAll(".rg-question")[0]!.find("textarea").element as HTMLTextAreaElement).value).toBe("mi nota");
  });

  test("un borrador a medio escribir sobrevive a la recarga del panel y a abrir otra edición", async () => {
    const { w, store } = await montar();
    await w.findAll(".rg-question")[1]!.find("textarea").setValue("a medio escribir");
    await store.cargar();
    await flushPromises();
    expect((w.findAll(".rg-question")[1]!.find("textarea").element as HTMLTextAreaElement).value).toBe(
      "a medio escribir",
    );
    expect(store.hayBorradores).toBe(true);
  });

  test("al pasar el mouse por un ítem aparece su texto original", async () => {
    const { w } = await montar();
    await w.find(".rg-item-link").trigger("mouseenter");
    await flushPromises();
    const tip = document.body.querySelector("[role=tooltip]") as HTMLElement;
    expect(tip.textContent).toContain("Anexo, ítem 11.3. «Registrar el gasto»");
  });

  test("un ítem que ya está en el grafo lleva a su nodo al hacer clic", async () => {
    const lista = [
      propuesta({
        items: { "R-1": { id: "R-1", titulo: "Título T-1", descripcion: "ítem 1.1", criterios: [], enGrafo: true } },
      }),
    ];
    const { w, prefs, api } = await montar("admin", lista);
    api.grafo.mockResolvedValue({
      momento: { changeset: 2, etiqueta: "actual" },
      nodos: [...nodosEjemplo()].map((n) => (n.id === "T-1" ? { ...n, id: "R-1" } : n)),
      diff: null,
    });
    const { useGraph } = await import("@/stores/graph");
    await useGraph().recargar();
    prefs.verProp = true;
    await w.find(".rg-item-link").trigger("click");
    expect(prefs.sel).toBe("R-1");
    expect(prefs.verProp).toBe(false);
  });
});

describe("ProposalsContainer (cliente)", () => {
  test("solo ve las preguntas dirigidas a él, sin comando, interruptor ni sugerencias, y responde (no decide)", async () => {
    const delCliente = propuesta({
      fase: null,
      autor: null,
      origen: null,
      cambios: [],
      avisos: [],
      preguntas: [pregunta("Q1", { asignadaA: "cliente" })],
      comentarios: [],
    });
    const { w, api } = await montar("cliente", [delCliente]);
    expect(w.findAll(".rg-question")).toHaveLength(1);
    expect(w.find(".rg-cli").exists()).toBe(false);
    expect(w.find("input[role=switch]").exists()).toBe(false);
    expect(w.find(".rg-sign-as").exists()).toBe(false);
    expect(w.text()).not.toContain("Comentar la propuesta");
    const q = w.find(".rg-question");
    expect(q.findAll("button").map((b) => b.text())).toContain("Responder");
    expect(q.findAll("button").map((b) => b.text())).not.toContain("Dirigir al cliente");
    await q.find("input[type=radio][value=a]").setValue(true);
    await q.find("form").trigger("submit");
    await flushPromises();
    expect(api.anotar).toHaveBeenCalledWith(
      "P-0001",
      "responder",
      expect.objectContaining({ opcion: "a", autor: undefined }),
    );
    expect(w.text()).toContain("Respuesta registrada en Q1");
  });

  test("sin preguntas dirigidas lo dice claramente", async () => {
    const { w } = await montar("cliente", [propuesta({ preguntas: [pregunta("Q1")] })]);
    expect(w.find(".rg-proposal__empty").text()).toBe("No hay preguntas dirigidas a ti.");
  });
});

describe("integración con la cabecera y el detalle", () => {
  test("DetailContainer muestra las propuestas mientras el panel está abierto y vuelve al detalle al cerrarlo", async () => {
    vi.resetModules();
    const { api } = (await import("@/api/endpoints")) as unknown as { api: Simulada };
    const { reiniciarPreferencias } = await import("@/stores/preferences");
    reiniciarPreferencias(
      entornoFalso({ guardado: { "p.acme/tienda.verProp": "1", "p.acme/tienda.sel": "T-1" } }).entorno,
    );
    api.estado.mockResolvedValue(estadoEjemplo({ propuestas: 1 }));
    api.grafo.mockResolvedValue({ momento: { changeset: 2, etiqueta: "actual" }, nodos: nodosEjemplo(), diff: null });
    api.historial.mockResolvedValue([]);
    api.propuestas.mockResolvedValue([propuesta()]);
    const { useGraph } = await import("@/stores/graph");
    await useGraph().sondear();
    const { default: DetailContainer } = await import("./DetailContainer.vue");
    const { usePreferences } = await import("@/stores/preferences");
    const w = mount(DetailContainer, { attachTo: document.body });
    await flushPromises();
    expect(w.find(".rg-proposals").exists()).toBe(true);
    expect(w.find(".rg-node-header__title").exists()).toBe(false);
    usePreferences().prefs.verProp = false;
    await flushPromises();
    expect(w.find(".rg-proposals").exists()).toBe(false);
    expect(w.find(".rg-node-header__title").text()).toBe("Título T-1");
  });
});
