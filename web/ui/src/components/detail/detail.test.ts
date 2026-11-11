import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, test } from "vitest";
import { axe } from "vitest-axe";
import type { DetalleVM, EventoVM } from "@/ui/types";
import Breadcrumbs from "./Breadcrumbs.vue";
import ChildrenList from "./ChildrenList.vue";
import CriteriaList from "./CriteriaList.vue";
import DescriptionSection from "./DescriptionSection.vue";
import FieldChange from "./FieldChange.vue";
import HelpPanel from "./HelpPanel.vue";
import HistoryEvent from "./HistoryEvent.vue";
import HistoryTimeline from "./HistoryTimeline.vue";
import NodeDetail from "./NodeDetail.vue";
import NodeHeader from "./NodeHeader.vue";
import AttributeList from "./AttributeList.vue";
import NodeRef from "./NodeRef.vue";
import NoteBlock from "./NoteBlock.vue";
import SourceList from "./SourceList.vue";
import TagList from "./TagList.vue";
import ValorView from "./ValorView.vue";

afterEach(() => document.body.replaceChildren());

const sinContraste = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };

const detalle = (extra: Partial<DetalleVM> = {}): DetalleVM => ({
  id: "M-A",
  tipo: "modulo",
  version: 3,
  estado: "aprobado",
  titulo: "Pagos",
  eliminado: false,
  migas: [{ id: "M-RAIZ", titulo: "Tienda" }],
  avisoEliminado: null,
  avisoCambio: null,
  descripcion: "Cobrar al cliente.\nCon tarjeta.",
  criterios: ["Acepta Visa", "Acepta Mastercard"],
  etiquetas: ["cliente-pidio", "fase-2"],
  atributos: [],
  fuentes: [],
  contiene: {
    titulo: "Contiene (2 + 1 eliminados)",
    items: [
      { id: "T-1", titulo: "Pagar con tarjeta", eliminado: false, estadoChip: "hecho" },
      { id: "T-2", titulo: "Pagar con cheque", eliminado: true, estadoChip: null },
    ],
  },
  ...extra,
});

const evento = (extra: Partial<EventoVM> = {}): EventoVM => ({
  clave: "1",
  op: "editar",
  titulo: "v2 · Editado",
  fecha: "2 nov 2026, 10:00",
  changeset: 2,
  autor: "ana",
  motivo: "Cambia el título",
  nota: null,
  decisiones: [],
  origen: "imports/reunion.md",
  fuente: null,
  lineas: [
    { etiqueta: "titulo:", antes: { tipo: "texto", texto: "Pago" }, despues: { tipo: "texto", texto: "Pagos" } },
  ],
  ...extra,
});

describe("referencias y breadcrumbs", () => {
  test("NodeRef muestra el título como enlace y el ID, y emite el ID", async () => {
    const w = mount(NodeRef, { props: { id: "T-1", titulo: "Pagar" } });
    expect(w.find(".rg-id").text()).toBe("T-1");
    await w.find("button").trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["T-1"]);
  });

  test("Breadcrumbs separa con › y lleva a cada antecesor; sin antecesores dice «raíz»", async () => {
    const w = mount(Breadcrumbs, {
      props: {
        migas: [
          { id: "M-1", titulo: "Tienda" },
          { id: "M-2", titulo: "Pagos" },
        ],
      },
    });
    expect(w.text()).toBe("Tienda › Pagos");
    await w.findAll("button")[1]!.trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["M-2"]);
    expect(mount(Breadcrumbs, { props: { migas: [] } }).text()).toBe("raíz");
  });
});

describe("cabecera y secciones", () => {
  test("NodeHeader: meta, título tachado si está eliminado y breadcrumbs", async () => {
    const w = mount(NodeHeader, { props: { detalle: detalle({ eliminado: true }) } });
    expect(w.findAll(".rg-node-header__meta > *").map((e) => e.text())).toEqual([
      "M-A",
      "· modulo",
      "· v3",
      "aprobado",
    ]);
    expect(w.find("h3").classes()).toContain("rg-node-header__title--deleted");
    expect(w.find("h3").text()).toBe("Pagos");
    await w.find(".rg-breadcrumbs button").trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["M-RAIZ"]);
  });

  test("las secciones vacías no se dibujan", () => {
    expect(
      mount(DescriptionSection, { props: { texto: "" } })
        .find("section")
        .exists(),
    ).toBe(false);
    expect(
      mount(CriteriaList, { props: { criterios: [] } })
        .find("section")
        .exists(),
    ).toBe(false);
    expect(
      mount(TagList, { props: { etiquetas: [] } })
        .find("section")
        .exists(),
    ).toBe(false);
    expect(
      mount(DescriptionSection, { props: { texto: "Hola\nmundo" } })
        .find(".rg-detail-section__text")
        .text(),
    ).toBe("Hola\nmundo");
    expect(
      mount(CriteriaList, { props: { criterios: ["a", "b"] } })
        .findAll("li")
        .map((l) => l.text()),
    ).toEqual(["a", "b"]);
    expect(
      mount(TagList, { props: { etiquetas: ["x", "y"] } })
        .findAll(".rg-chip")
        .map((c) => c.text()),
    ).toEqual(["#x", "#y"]);
  });

  test("ChildrenList: estado de cada hijo, los eliminados tachados y enlaces", async () => {
    const w = mount(ChildrenList, { props: { contiene: detalle().contiene! } });
    expect(w.find("h4").text()).toBe("Contiene (2 + 1 eliminados)");
    const items = w.findAll("li");
    expect(items[0]!.text()).toContain("hecho");
    expect(items[1]!.classes()).toContain("rg-children__item--deleted");
    expect(items[1]!.text()).toContain("eliminado");
    await items[0]!.find("button").trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["T-1"]);
    expect(mount(ChildrenList, { props: { contiene: { titulo: "Contiene (0)", items: [] } } }).text()).toContain(
      "Sin hijos.",
    );
  });
});

describe("historial", () => {
  test("ValorView: vacío, texto y referencia a nodo", async () => {
    expect(mount(ValorView, { props: { valor: { tipo: "vacio" } } }).text()).toBe("∅");
    expect(mount(ValorView, { props: { valor: { tipo: "texto", texto: "a; b" } } }).text()).toBe("a; b");
    const w = mount(ValorView, { props: { valor: { tipo: "nodo", id: "M-A", titulo: "Pagos" } } });
    await w.find("button").trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["M-A"]);
  });

  test("FieldChange: antes → después, valor simple y enlace de cascada", async () => {
    const cambio = mount(FieldChange, { props: { linea: evento().lineas[0]! } });
    expect(cambio.text().replace(/\s+/g, " ")).toBe("titulo: Pago → Pagos");
    expect(cambio.find(".rg-field-change__before").text()).toBe("Pago");
    expect(cambio.find(".rg-field-change__after").text()).toBe("Pagos");
    const razon = mount(FieldChange, {
      props: { linea: { etiqueta: "razón:", valor: { tipo: "texto", texto: "ya no aplica" } } },
    });
    expect(razon.text().replace(/ {2,}/g, " ")).toBe("razón: ya no aplica");
    const cascada = mount(FieldChange, {
      props: { linea: { etiqueta: "en cascada desde", nodo: "M-A", valor: { tipo: "texto", texto: "M-A" } } },
    });
    await cascada.find("button").trigger("click");
    expect(cascada.emitted("ir")![0]).toEqual(["M-A"]);
  });

  test("HistoryEvent: encabezado, motivo, origen y sus líneas", () => {
    const w = mount(HistoryEvent, { props: { evento: evento() } });
    expect(w.classes()).toContain("rg-event--editar");
    expect(w.find(".rg-event__head").text()).toBe("v2 · Editado · 2 nov 2026, 10:00 · #2 · ana");
    expect(w.find(".rg-event__motive").text()).toBe("Cambia el título");
    expect(w.find(".rg-event__origin").text()).toBe("imports/reunion.md");
    expect(w.findAll(".rg-field-change")).toHaveLength(1);
    const sin = mount(HistoryEvent, { props: { evento: evento({ autor: null, origen: null, lineas: [] }) } });
    expect(sin.find(".rg-event__origin").exists()).toBe(false);
    expect(sin.find(".rg-event__head").text()).toBe("v2 · Editado · 2 nov 2026, 10:00 · #2");
  });

  test("AttributeList: lista los atributos y no se muestra sin ninguno", () => {
    expect(mount(AttributeList, { props: { atributos: [] } }).find("section").exists()).toBe(false);
    const w = mount(AttributeList, { props: { atributos: [{ clave: "clasificacion", valor: "indispensable" }, { clave: "puntaje", valor: "10" }] } });
    expect(w.findAll(".rg-attribute__key").map((a) => a.text())).toEqual(["clasificacion", "puntaje"]);
    expect(w.findAll(".rg-attribute__value").map((a) => a.text())).toEqual(["indispensable", "10"]);
    expect(w.find("h4").text()).toBe("Atributos");
  });

  test("SourceList: la referencia, el archivo y la cita (si la hay)", () => {
    expect(mount(SourceList, { props: { fuentes: [] } }).find("section").exists()).toBe(false);
    const w = mount(SourceList, {
      props: { fuentes: [{ ref: "10.9", ruta: "imports/documentos/anexo.pdf", cita: "Informe configurable." }, { ref: "2", ruta: "imports/correos/c.md", cita: null }] },
    });
    const [a, b] = w.findAll(".rg-source");
    expect(a!.find(".rg-source__ref").text()).toBe("10.9");
    expect(a!.find(".rg-source__path").text()).toBe("imports/documentos/anexo.pdf");
    expect(a!.find(".rg-source__quote").text()).toBe("Informe configurable.");
    expect(b!.find(".rg-source__quote").exists()).toBe(false);
  });

  test("NoteBlock: el resumen y las listas de criterios y pendientes, solo las que traen algo", () => {
    const completa = mount(NoteBlock, { props: { nota: { resumen: "Se extrajeron 140.", criterios: ["Uno.", "Dos."], pendientes: ["Algo."] } } });
    expect(completa.find(".rg-note__summary").text()).toBe("Se extrajeron 140.");
    expect(completa.findAll(".rg-note__title").map((t) => t.text())).toEqual(["Criterios", "Pendientes"]);
    expect(completa.findAll(".rg-note__list li").map((l) => l.text())).toEqual(["Uno.", "Dos.", "Algo."]);
    const solo = mount(NoteBlock, { props: { nota: { resumen: null, criterios: [], pendientes: ["Algo."] } } });
    expect(solo.find(".rg-note__summary").exists()).toBe(false);
    expect(solo.findAll(".rg-note__title").map((t) => t.text())).toEqual(["Pendientes"]);
  });

  test("HistoryEvent: el motivo es el titular, la nota va debajo y cada decisión incorporada tiene su lugar", () => {
    const decisiones = [
      {
        pregunta: "Q1",
        textoPregunta: "¿Es el mismo informe?",
        desde: "P-0003",
        opcion: { letra: "b", texto: "Es lo mismo" },
        nota: "Dejar 13.19\nque es más detallado",
        autor: "claudio",
      },
      { pregunta: "Q2", textoPregunta: "", desde: "P-0003", opcion: null, nota: null, autor: null },
    ];
    const nota = { resumen: "Segunda pasada.", criterios: ["Releído el PDF."], pendientes: [] };
    const w = mount(HistoryEvent, { props: { evento: evento({ motivo: "Extracción del anexo", nota, decisiones }) } });
    expect(w.find(".rg-event__motive").text()).toBe("Extracción del anexo");
    expect(w.find(".rg-note__summary").text()).toBe("Segunda pasada.");
    expect(w.find(".rg-event__decisions-title").text()).toBe("Decisiones incorporadas");
    const [q1, q2] = w.findAll(".rg-event__decision");
    expect(q1!.find(".rg-event__decision-q").text()).toBe("Q1");
    expect(q1!.find(".rg-event__decision-from").text()).toBe("P-0003");
    expect(q1!.find(".rg-event__decision-question").text()).toBe("¿Es el mismo informe?");
    expect(q2!.find(".rg-event__decision-question").exists()).toBe(false);
    expect(q1!.find(".rg-event__decision-by").text()).toBe("claudio");
    expect(q1!.find(".rg-event__decision-choice").text()).toBe("b) Es lo mismo");
    expect(q1!.find(".rg-event__decision-note").text()).toContain("que es más detallado");
    expect(q2!.find(".rg-event__decision-choice").exists()).toBe(false);
    expect(q2!.find(".rg-event__decision-by").exists()).toBe(false);
  });

  test("HistoryEvent: muestra el archivo del que se extrajo el changeset", () => {
    const w = mount(HistoryEvent, { props: { evento: evento({ fuente: "imports/documentos/anexo.pdf" }) } });
    expect(w.findAll(".rg-event__origin").map((o) => o.text())).toEqual(["imports/documentos/anexo.pdf", "imports/reunion.md"]);
  });

  test("HistoryTimeline: lista, carga y error", () => {
    const eventos = [
      evento({ clave: "2", titulo: "v2 · Editado" }),
      evento({ clave: "1", titulo: "v1 · Creado", op: "crear" }),
    ];
    const lista = mount(HistoryTimeline, { props: { eventos, cargando: false, error: null } });
    expect(lista.findAll(".rg-event").map((e) => e.classes()[1])).toEqual(["rg-event--editar", "rg-event--crear"]);
    expect(mount(HistoryTimeline, { props: { eventos: [], cargando: true, error: null } }).text()).toContain(
      "Cargando…",
    );
    expect(mount(HistoryTimeline, { props: { eventos, cargando: true, error: null } }).text()).not.toContain(
      "Cargando…",
    ); // ya hay datos: no parpadea
    const error = mount(HistoryTimeline, { props: { eventos: [], cargando: false, error: "sin red" } });
    expect(error.find("[role=alert]").text()).toBe("sin red");
  });
});

describe("NodeDetail y HelpPanel", () => {
  test("arma el detalle completo con sus avisos y es accesible", async () => {
    const w = mount(NodeDetail, {
      props: {
        detalle: detalle({ avisoEliminado: "Eliminado el 3 nov", avisoCambio: "Desde la comparación: nuevo" }),
        eventos: [evento()],
        cargando: false,
        error: null,
      },
      attachTo: document.body,
    });
    expect(w.findAll(".rg-notice").map((n) => n.text())).toEqual(["Eliminado el 3 nov", "Desde la comparación: nuevo"]);
    expect(w.find(".rg-notice--peligro").exists()).toBe(true);
    expect(w.find(".rg-notice--aviso").exists()).toBe(true);
    expect(w.findAll("h4").map((h) => h.text())).toEqual([
      "Descripción",
      "Criterios de aceptación",
      "Etiquetas",
      "Contiene (2 + 1 eliminados)",
      "Historial",
    ]);
    await w.find(".rg-breadcrumbs button").trigger("click");
    expect(w.emitted("ir")![0]).toEqual(["M-RAIZ"]);
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });

  test("una tarea sin hijos ni descripción solo muestra lo que tiene", () => {
    const w = mount(NodeDetail, {
      props: {
        detalle: detalle({ tipo: "tarea", descripcion: "", criterios: [], etiquetas: [], contiene: null }),
        eventos: [],
        cargando: false,
        error: null,
      },
    });
    expect(w.findAll("h4").map((h) => h.text())).toEqual(["Historial"]);
  });

  test("la ayuda explica el uso, incluido el teclado del árbol", async () => {
    const w = mount(HelpPanel, { attachTo: document.body });
    expect(w.text()).toContain("Selecciona un nodo");
    expect(w.findAll("kbd").length).toBeGreaterThan(6);
    expect((await axe(w.element as Element, sinContraste)).violations).toEqual([]);
  });
});
