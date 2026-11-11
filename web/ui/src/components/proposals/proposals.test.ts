import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test } from "vitest";
import { nextTick } from "vue";
import { axe } from "vitest-axe";
import type { AvisoVM, FormularioVM, ItemVM, PreguntaVM, PropuestaVM } from "@/ui/types";
import AffectedItems from "./AffectedItems.vue";
import AnswerForm from "./AnswerForm.vue";
import ChangeList from "./ChangeList.vue";
import ClientAnswer from "./ClientAnswer.vue";
import CliCommand from "./CliCommand.vue";
import CommentItem from "./CommentItem.vue";
import DecisionBlock from "./DecisionBlock.vue";
import ItemLink from "./ItemLink.vue";
import NoticeItem from "./NoticeItem.vue";
import ProposalCard from "./ProposalCard.vue";
import ProposalsPanel from "./ProposalsPanel.vue";
import QuestionCard from "./QuestionCard.vue";
import SignAsField from "./SignAsField.vue";

afterEach(() => document.body.replaceChildren());

const sinContraste = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };

const item = (extra: Partial<ItemVM> = {}): ItemVM => ({
  id: "R-1",
  etiqueta: "11.3 · Registrar gastos",
  titulo: "Registrar gastos",
  descripcion: "Anexo, ítem 11.3. «Registrar el gasto»",
  criterios: ["Datos de la factura"],
  enGrafo: false,
  ...extra,
});

const formulario = (extra: Partial<FormularioVM> = {}): FormularioVM => ({
  reabre: false,
  opciones: [
    { id: "a", texto: "Mantener separados" },
    { id: "b", texto: "Fusionar" },
  ],
  placeholder: "Nota (opcional)",
  etiquetaPrincipal: "Decidir",
  puedeComentar: true,
  puedeRedirigir: true,
  destinoRedireccion: "cliente",
  etiquetaRedireccion: "Dirigir al cliente",
  ...extra,
});

const pregunta = (extra: Partial<PreguntaVM> = {}): PreguntaVM => ({
  clave: "P-0001/Q1",
  propuesta: "P-0001",
  id: "Q1",
  texto: "¿Son lo mismo?",
  estadoEtiqueta: "abierta",
  estadoTono: "neutro",
  dirigidaCliente: false,
  contexto: "Ítems 11.3 y 13.19 del anexo",
  sugerencia: null,
  items: [item()],
  decision: null,
  respuestas: [],
  comentarios: [],
  formulario: formulario(),
  puedeEditar: false,
  ...extra,
});

const propuesta = (extra: Partial<PropuestaVM> = {}): PropuestaVM => ({
  id: "P-0001",
  fecha: "5 nov 2026",
  autor: "claude",
  nota: null,
  desactualizada: false,
  noAplicable: false,
  motivo: "Extracción del anexo",
  origen: "imports/anexo.pdf",
  fase: "esperando respuesta",
  cambios: [{ accion: "crear", texto: "R-1 Registrar gastos — tarea en M-A" }],
  errores: [],
  avisos: [],
  preguntas: [pregunta()],
  sinPreguntas: null,
  comentarios: [],
  puedeComentar: true,
  comando: "req propuesta aplicar P-0001 -p acme/tienda",
  ...extra,
});

describe("ItemLink y AffectedItems", () => {
  test("al pasar el mouse o enfocar muestra el texto original del ítem, y al salir lo oculta", async () => {
    const w = mount(ItemLink, { props: { item: item() }, attachTo: document.body });
    const boton = w.find("button");
    expect(document.body.querySelector("[role=tooltip]")).toBeNull();
    await boton.trigger("mouseenter");
    await nextTick();
    const tip = document.body.querySelector("[role=tooltip]") as HTMLElement;
    expect(tip.textContent).toContain("R-1 · Registrar gastos");
    expect(tip.textContent).toContain("Anexo, ítem 11.3. «Registrar el gasto»");
    expect(tip.textContent).toContain("Datos de la factura");
    expect(boton.attributes("aria-describedby")).toBe(tip.id);
    await boton.trigger("mouseleave");
    expect(document.body.querySelector("[role=tooltip]")).toBeNull();
    await boton.trigger("focus");
    await nextTick();
    expect(document.body.querySelector("[role=tooltip]")).not.toBeNull();
    await boton.trigger("blur");
    expect(document.body.querySelector("[role=tooltip]")).toBeNull();
    w.unmount();
  });

  test("solo lleva al nodo si ya existe en el grafo", async () => {
    const pendiente = mount(ItemLink, { props: { item: item() } });
    await pendiente.find("button").trigger("click");
    expect(pendiente.emitted("ir")).toBeUndefined();
    expect(pendiente.find("button").classes()).not.toContain("rg-item-link--graph");
    const enGrafo = mount(ItemLink, { props: { item: item({ enGrafo: true }) } });
    await enGrafo.find("button").trigger("click");
    expect(enGrafo.emitted("ir")![0]).toEqual(["R-1"]);
  });

  test("AffectedItems no se dibuja sin ítems y rotula la lista", () => {
    expect(
      mount(AffectedItems, { props: { items: [] } })
        .find(".rg-affected")
        .exists(),
    ).toBe(false);
    const w = mount(AffectedItems, { props: { items: [item(), item({ id: "R-2", etiqueta: "13.19 · Otro" })] } });
    expect(w.text()).toContain("Ítems afectados:");
    expect(w.findAll("button").map((b) => b.text())).toEqual(["11.3 · Registrar gastos", "13.19 · Otro"]);
  });
});

describe("piezas simples", () => {
  test("decisión, respuesta del cliente, comentario, comando y firma", async () => {
    expect(mount(DecisionBlock, { props: { autor: "claudio", texto: "b) Fusionar" } }).text()).toBe(
      "Decisión (claudio): b) Fusionar",
    );
    expect(mount(DecisionBlock, { props: { autor: null, texto: "a" } }).text()).toBe("Decisión: a");
    expect(
      mount(ClientAnswer, { props: { autor: "Ana", texto: "a) Separados" } })
        .text()
        .replace(/ {2,}/g, " "),
    ).toBe("Respuesta del cliente (Ana): a) Separados — no es una decisión");
    expect(mount(CommentItem, { props: { autor: "admin", texto: "ojo" } }).text()).toContain("admin: ojo");
    expect(
      mount(CliCommand, { props: { comando: "req propuesta aplicar P-0001" } })
        .find("code")
        .text(),
    ).toBe("req propuesta aplicar P-0001");
    const firma = mount(SignAsField, { props: { modelValue: "" } });
    await firma.find("input").setValue("Claudio");
    expect(firma.emitted("update:modelValue")![0]).toEqual(["Claudio"]);
    expect(firma.text()).toContain("Firmas como");
  });
});

describe("ChangeList y NoticeItem", () => {
  const aviso = (extra: Partial<AvisoVM>): AvisoVM => ({
    mensaje: "«B» se parece a A",
    veredicto: null,
    nota: null,
    pregunta: null,
    ...extra,
  });

  test("un solape muestra su pregunta y su nota; un descartado, el motivo; sin veredicto queda pendiente", () => {
    const solape = mount(NoticeItem, {
      props: { aviso: aviso({ veredicto: "solape", nota: "mismo texto", pregunta: "Q2" }) },
    });
    expect(solape.find(".rg-notice-item__verdict").text()).toBe("→ solape (Q2):");
    expect(solape.text()).toContain("mismo texto");
    expect(solape.classes()).toContain("rg-notice-item--solape");
    const distintos = mount(NoticeItem, { props: { aviso: aviso({ veredicto: "distintos", nota: "otro perfil" }) } });
    expect(distintos.find(".rg-notice-item__note").text()).toBe("— el agente lo descartó (distintos): otro perfil");
    expect(mount(NoticeItem, { props: { aviso: aviso({}) } }).classes()).toContain("rg-notice-item--pending");
  });

  test("lista errores, avisos y cambios, y no se dibuja si no hay nada", () => {
    expect(
      mount(ChangeList, { props: { cambios: [], errores: [], avisos: [] } })
        .find("ul")
        .exists(),
    ).toBe(false);
    const w = mount(ChangeList, {
      props: {
        cambios: [{ accion: "crear", texto: "R-1 Uno" }],
        errores: ["ya no se puede aplicar"],
        avisos: [aviso({})],
      },
    });
    expect(w.findAll("li").map((l) => l.text().replace(/ {2,}/g, " "))).toEqual([
      "ya no se puede aplicar",
      "«B» se parece a A",
      "crear R-1 Uno",
    ]);
    expect(w.find(".rg-change-list__error").exists()).toBe(true);
  });
});

describe("AnswerForm", () => {
  const props = (extra = {}) => ({
    formulario: formulario(),
    nombre: "op-q1",
    opcion: null as string | null,
    texto: "",
    error: null as string | null,
    ...extra,
  });

  test("muestra las alternativas y la nota, y avisa lo que el usuario escribe y elige", async () => {
    const w = mount(AnswerForm, { props: props({ opcion: "a" }), attachTo: document.body });
    expect(w.findAll("input[type=radio]").map((r) => (r.element as HTMLInputElement).checked)).toEqual([true, false]);
    await w.findAll("input[type=radio]")[1]!.setValue(true);
    expect(w.emitted("update:opcion")![0]).toEqual(["b"]);
    await w.find("textarea").setValue("porque sí");
    expect(w.emitted("update:texto")![0]).toEqual(["porque sí"]);
    expect(w.find("textarea").attributes("placeholder")).toBe("Nota (opcional)");
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });

  test("enviar el formulario decide; Comentar y la redirección emiten lo suyo", async () => {
    const w = mount(AnswerForm, { props: props() });
    await w.find("form").trigger("submit");
    expect(w.emitted("responder")).toHaveLength(1);
    const botones = w.findAll("button").map((b) => b.text());
    expect(botones).toEqual(["Decidir", "Comentar", "Dirigir al cliente"]);
    await w.findAll("button")[1]!.trigger("click");
    await w.findAll("button")[2]!.trigger("click");
    expect(w.emitted("comentar")).toHaveLength(1);
    expect(w.emitted("redirigir")![0]).toEqual(["cliente"]);
  });

  test("en modo editar ofrece «Guardar cambio» y «Cancelar», sin comentar ni dirigir", async () => {
    const w = mount(AnswerForm, {
      props: props({
        formulario: formulario({
          reabre: true,
          etiquetaPrincipal: "Guardar cambio",
          puedeComentar: false,
          puedeRedirigir: false,
        }),
      }),
    });
    expect(w.findAll("button").map((b) => b.text())).toEqual(["Guardar cambio", "Cancelar"]);
    await w.findAll("button")[1]!.trigger("click");
    expect(w.emitted("cancelar")).toHaveLength(1);
  });

  test("sin alternativas solo hay texto; un error aparece como alerta", () => {
    const w = mount(AnswerForm, {
      props: props({ formulario: formulario({ opciones: [] }), error: "Elige una opción o escribe un texto." }),
    });
    expect(w.find("fieldset").exists()).toBe(false);
    expect(w.find("[role=alert]").text()).toBe("Elige una opción o escribe un texto.");
  });
});

describe("QuestionCard", () => {
  const props = (p: PreguntaVM) => ({
    pregunta: p,
    opcion: null as string | null,
    texto: "",
    error: null as string | null,
  });

  test("una pregunta abierta muestra ítems, contexto y formulario", () => {
    const w = mount(QuestionCard, {
      props: props(pregunta({ sugerencia: "El agente sugiere dirigirla al cliente." })),
    });
    expect(w.find(".rg-question__head").text()).toContain("Q1 · ¿Son lo mismo?");
    expect(w.find(".rg-question__head .rg-chip--neutro").text()).toBe("abierta");
    expect(w.find(".rg-affected").exists()).toBe(true);
    expect(w.findAll(".rg-question__context").map((c) => c.text())).toEqual([
      "Ítems 11.3 y 13.19 del anexo",
      "El agente sugiere dirigirla al cliente.",
    ]);
    expect(w.find("form").exists()).toBe(true);
    expect(w.find(".rg-question__actions").exists()).toBe(false);
  });

  test("una decidida no muestra formulario: muestra la decisión y un botón Editar", async () => {
    const w = mount(QuestionCard, {
      props: props(
        pregunta({
          estadoEtiqueta: "decidida",
          estadoTono: "exito",
          decision: { autor: "claudio", texto: "b) Fusionar", opcion: "b", textoCrudo: "" },
          formulario: null,
          puedeEditar: true,
        }),
      ),
    });
    expect(w.find("form").exists()).toBe(false);
    expect(w.find(".rg-decision").text()).toContain("b) Fusionar");
    expect(w.findAll("button").map((b) => b.text())).toContain("Editar");
    await w.findAll(".rg-question__actions button")[0]!.trigger("click");
    expect(w.emitted("editar")).toHaveLength(1);
    expect(w.find(".rg-chip--exito").text()).toBe("decidida");
  });

  test("el cliente ve su respuesta y su comentario; una decidida no le muestra controles", () => {
    const w = mount(QuestionCard, {
      props: props(
        pregunta({
          dirigidaCliente: true,
          respuestas: [{ autor: "Ana", texto: "a) Separados" }],
          comentarios: [{ autor: "Ana", texto: "no lo sé" }],
          formulario: null,
          puedeEditar: false,
        }),
      ),
    });
    expect(w.find(".rg-client-answer").exists()).toBe(true);
    expect(w.find(".rg-comment").text()).toContain("no lo sé");
    expect(w.text()).toContain("dirigida al cliente");
    expect(w.find("form").exists()).toBe(false);
    expect(w.find(".rg-question__actions").exists()).toBe(false);
  });

  test("reenvía los eventos del formulario y de los ítems", async () => {
    const w = mount(QuestionCard, { props: props(pregunta({ items: [item({ enGrafo: true })] })) });
    await w.find("textarea").setValue("x");
    await w.find("form").trigger("submit");
    await w.find(".rg-item-link").trigger("click");
    expect(w.emitted("update:texto")![0]).toEqual(["x"]);
    expect(w.emitted("responder")).toHaveLength(1);
    expect(w.emitted("ir")![0]).toEqual(["R-1"]);
  });
});

describe("ProposalCard", () => {
  const props = (p: PropuestaVM, extra = {}) => ({ propuesta: p, borradores: {}, errores: {}, ...extra });

  test("encabezado, motivo, origen, cambios, avisos, preguntas y comando", () => {
    const w = mount(ProposalCard, {
      props: props(
        propuesta({
          desactualizada: true,
          noAplicable: true,
          avisos: [{ mensaje: "aviso", veredicto: "solape", nota: "n", pregunta: "Q1" }],
        }),
      ),
    });
    expect(w.find(".rg-proposal__head").text()).toContain("P-0001");
    expect(w.find(".rg-proposal__head").text()).toContain("claude");
    expect(w.find(".rg-chip--aviso").text()).toBe("el grafo cambió desde entonces");
    expect(w.find(".rg-chip--peligro").text()).toBe("ya no se puede aplicar");
    expect(w.find(".rg-proposal__motive").text()).toBe("Extracción del anexo");
    expect(w.find(".rg-proposal__origin").text()).toBe("imports/anexo.pdf");
    expect(w.findAll(".rg-notice-item")).toHaveLength(1);
    expect(w.findAll(".rg-question")).toHaveLength(1);
    expect(w.find(".rg-cli").text()).toBe("req propuesta aplicar P-0001 -p acme/tienda");
  });

  test("el cliente no ve comando ni botón de comentar la propuesta", () => {
    const w = mount(ProposalCard, {
      props: props(propuesta({ puedeComentar: false, fase: null, autor: null, origen: null })),
    });
    expect(w.find(".rg-cli").exists()).toBe(false);
    expect(w.text()).not.toContain("Comentar la propuesta");
  });

  test("el borrador y el error de cada pregunta llegan a su formulario, y los eventos suben con su clave", async () => {
    const w = mount(ProposalCard, {
      props: props(propuesta(), {
        borradores: { "P-0001/Q1": { opcion: "b", texto: "nota" } },
        errores: { "P-0001/Q1": "Falta algo" },
      }),
    });
    expect((w.find("textarea").element as HTMLTextAreaElement).value).toBe("nota");
    expect((w.find("input[type=radio][value=b]").element as HTMLInputElement).checked).toBe(true);
    expect(w.find("[role=alert]").text()).toBe("Falta algo");
    await w.find("textarea").setValue("otra");
    await w.find("input[type=radio][value=a]").setValue(true);
    expect(w.emitted("cambiar")).toEqual([
      ["P-0001/Q1", { texto: "otra" }],
      ["P-0001/Q1", { opcion: "a" }],
    ]);
    await w.find("form").trigger("submit");
    expect((w.emitted("responder")![0]![0] as PreguntaVM).clave).toBe("P-0001/Q1");
    await w.findAll(".rg-answer-form button")[2]!.trigger("click"); // Dirigir al cliente
    expect(w.emitted("redirigir")![0]![1]).toBe("cliente");
    await w
      .findAll("button")
      .find((b) => b.text() === "Comentar la propuesta")!
      .trigger("click");
    expect(w.emitted("comentarPropuesta")![0]).toEqual(["P-0001"]);
  });

  test("sin preguntas lo dice, y los comentarios generales se muestran", () => {
    const w = mount(ProposalCard, {
      props: props(
        propuesta({
          preguntas: [],
          sinPreguntas: "Sin preguntas.",
          comentarios: [{ autor: "admin", texto: "interno" }],
        }),
      ),
    });
    expect(w.find(".rg-proposal__empty").text()).toBe("Sin preguntas.");
    expect(w.find(".rg-comment").text()).toContain("interno");
  });
});

describe("ProposalsPanel", () => {
  const props = (extra = {}) => ({
    propuestas: [propuesta()],
    cargando: false,
    error: null as string | null,
    puedeVerDescartados: true,
    crudo: false,
    etiquetaCrudo: "Mostrar los avisos de parecido que el agente descartó (2)",
    firma: null as string | null,
    borradores: {},
    errores: {},
    ...extra,
  });

  test("título, ayuda, interruptor de avisos descartados y propuestas", async () => {
    const w = mount(ProposalsPanel, { props: props(), attachTo: document.body });
    expect(w.find("h3").text()).toBe("Propuestas pendientes");
    expect(w.text()).toContain("Aún no están en el grafo");
    const interruptor = w.find("input[role=switch]");
    expect(w.text()).toContain("descartó (2)");
    await interruptor.setValue(true);
    expect(w.emitted("update:crudo")![0]).toEqual([true]);
    expect(w.findAll(".rg-proposal")).toHaveLength(1);
    expect(w.find(".rg-sign-as").exists()).toBe(false);
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });

  test("el cliente no ve el interruptor, y «Firmas como» solo aparece sin sesión", async () => {
    const w = mount(ProposalsPanel, { props: props({ puedeVerDescartados: false, firma: "Claudio" }) });
    expect(w.find("input[role=switch]").exists()).toBe(false);
    const firma = w.find(".rg-sign-as input");
    expect((firma.element as HTMLInputElement).value).toBe("Claudio");
    await firma.setValue("Ana");
    expect(w.emitted("firmar")![0]).toEqual(["Ana"]);
  });

  test("estados: cargando, error y vacío", () => {
    expect(mount(ProposalsPanel, { props: props({ propuestas: [], cargando: true }) }).text()).toContain("Cargando…");
    expect(
      mount(ProposalsPanel, { props: props({ propuestas: [], error: "sin red" }) })
        .find("[role=alert]")
        .text(),
    ).toBe("sin red");
    expect(mount(ProposalsPanel, { props: props({ propuestas: [] }) }).text()).toContain(
      "No hay propuestas pendientes.",
    );
    expect(mount(ProposalsPanel, { props: props({ cargando: true }) }).text()).not.toContain("Cargando…"); // ya hay datos: no parpadea
  });

  test("reenvía los eventos de las tarjetas", async () => {
    const w = mount(ProposalsPanel, { props: props() });
    await w.find("textarea").setValue("x");
    await w.find("form").trigger("submit");
    await w
      .findAll("button")
      .find((b) => b.text() === "Comentar la propuesta")!
      .trigger("click");
    await w.find(".rg-item-link").trigger("click");
    expect(w.emitted("cambiar")![0]).toEqual(["P-0001/Q1", { texto: "x" }]);
    expect(w.emitted("responder")).toHaveLength(1);
    expect(w.emitted("comentarPropuesta")![0]).toEqual(["P-0001"]);
    expect(w.emitted("ir")).toBeUndefined(); // el ítem no está en el grafo
  });
});
