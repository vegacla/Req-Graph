import { describe, expect, test } from "vitest";
import type { Anotacion, EventoHistorial } from "@/api/types";
import { construirGrafo } from "@/domain/graph";
import { diff, estadoEjemplo, nodo, nodosEjemplo, pregunta, propuesta } from "@/testing/fixtures";
import { detalleVM } from "./detail";
import { grafoVM } from "./graph";
import {
  opcionesMomento,
  etiquetaMomento,
  momentoExiste,
  proyectoOpciones,
  resultadosVM,
  resumenTexto,
} from "./header";
import { eventoVM, historialVM, valorVM } from "./history";
import { notaVM } from "./nota";
import { indiceRefs } from "./refs";
import { preguntaVM, propuestaVM } from "./proposals";
import { filasArbol } from "./tree";

const g = (d = null as Parameters<typeof construirGrafo>[1]) => construirGrafo(nodosEjemplo(), d);
const sinCerrar = new Set<string>();

describe("árbol", () => {
  test("filas anidadas con cuenta de tareas, chip de estado y selección", () => {
    const f = filasArbol(g(), { seleccionado: "T-1", eliminados: false, colapsados: sinCerrar });
    expect(f.map((x) => x.id)).toEqual(["M-A", "M-B"]);
    expect(f[0]!).toMatchObject({
      tipo: "modulo",
      cuenta: 1,
      plegable: true,
      cerrado: false,
      estadoChip: null,
    });
    expect(f[0]!.hijos.map((x) => [x.id, x.seleccionado])).toEqual([["T-1", true]]);
    expect(f[1]!.estadoChip).toBe("aprobado");
    expect(f[0]!.hijos[0]!.cuenta).toBeNull();
  });

  test("con eliminados visibles aparecen tachados; un módulo cerrado no trae hijos", () => {
    const f = filasArbol(g(), {
      seleccionado: null,
      eliminados: true,
      colapsados: new Set(["M-A"]),
    });
    expect(f[0]!).toMatchObject({ cerrado: true, plegable: true, hijos: [] });
    const abierto = filasArbol(g(), {
      seleccionado: null,
      eliminados: true,
      colapsados: sinCerrar,
    });
    expect(abierto[0]!.hijos.map((x) => [x.id, x.eliminado])).toEqual([
      ["T-1", false],
      ["T-2", true],
    ]);
  });

  test("la comparación pone etiqueta y variante a cada fila", () => {
    const f = filasArbol(
      g([diff("T-1", { tipo: "creado" }), diff("T-3", { movido: { desde: "M-A", hacia: "M-B" } })]),
      { seleccionado: null, eliminados: false, colapsados: sinCerrar },
    );
    expect(f[0]!.hijos[0]!).toMatchObject({ diff: "creado", diffEtiqueta: "nuevo" });
    expect(f[1]!.hijos[0]!).toMatchObject({ diff: "movido", diffEtiqueta: "movido" });
  });
});

describe("grafo", () => {
  test("cajas con subtítulo, título recortado y marca de plegado solo en módulos con hijos", () => {
    const largo = construirGrafo(
      [nodo("M-A", { titulo: "x".repeat(40), estado: "hecho" }), nodo("T-1", { padre: "M-A", orden: 1 })],
      null,
    );
    const vm = grafoVM(largo, { seleccionado: "M-A", eliminados: false, colapsados: sinCerrar });
    const m = vm.cajas.find((c) => c.id === "M-A")!;
    expect(m.titulo).toHaveLength(30);
    expect(m.titulo.endsWith("…")).toBe(true);
    expect(m.tituloCompleto).toHaveLength(40);
    expect(m.sub).toBe("M-A · hecho");
    expect(m).toMatchObject({ seleccionado: true, toggle: { cerrado: false } });
    expect(vm.cajas.find((c) => c.id === "T-1")!.toggle).toBeNull();
    expect(vm.aristas).toHaveLength(1);
    expect([vm.cajaAncho, vm.cajaAlto]).toEqual([230, 46]);
  });
});

describe("detalle", () => {
  test("migas, avisos y listado de contenido con los eliminados contados aparte", () => {
    const d = detalleVM(g(), "M-A", false)!;
    expect(d.contiene!.titulo).toBe("Contiene (1 + 1 eliminados)");
    expect(d.contiene!.items.map((x) => x.id)).toEqual(["T-1"]);
    expect(detalleVM(g(), "M-A", true)!.contiene!.items.map((x) => x.id)).toEqual(["T-1", "T-2"]);
    expect(detalleVM(g(), "T-1", false)!.migas).toEqual([{ id: "M-A", titulo: "Título M-A" }]);
    expect(detalleVM(g(), "T-1", false)!.contiene).toBeNull();
    expect(detalleVM(g(), "T-2", false)!.avisoEliminado).toContain("changeset #3");
    expect(detalleVM(g(), "no-existe", false)).toBeNull();
  });

  test("describe qué cambió desde la comparación", () => {
    const grafo = g([
      diff("T-1", {
        movido: { desde: "M-B", hacia: "M-A" },
        campos: [{ campo: "titulo", antes: "a", despues: "b" }],
      }),
    ]);
    expect(detalleVM(grafo, "T-1", false)!.avisoCambio).toBe(
      "Desde la comparación: movido desde Título M-B · titulo cambió",
    );
    expect(detalleVM(g([diff("T-1", { tipo: "creado" })]), "T-1", false)!.avisoCambio).toBe(
      "Desde la comparación: nuevo",
    );
    expect(detalleVM(g(), "T-1", false)!.avisoCambio).toBeNull();
  });
});

describe("historial", () => {
  const ev = (extra: Partial<EventoHistorial>): EventoHistorial => ({
    version: 1,
    seq: 1,
    op: "editar",
    fecha: "2026-11-02T10:00:00.000Z",
    changeset: 2,
    motivo: "m",
    origen: null,
    autor: "ana",
    cambios: [],
    razon: null,
    cascadaDesde: null,
    nota: null,
    fuente: null,
    propuesta: null,
    decisiones: [],
    ...extra,
  });

  test("las decisiones incorporadas y la nota llegan estructuradas", () => {
    const vm = eventoVM(
      ev({
        motivo: "Extracción del anexo",
        nota: { resumen: "Segunda pasada.", criterios: [], pendientes: ["Algo."] },
        fuente: "imports/documentos/anexo.pdf",
        decisiones: [
          { anotacion: 7, propuesta: "P-0003", pregunta: "Q1", textoPregunta: "¿Mismo informe?", opcion: { id: "b", texto: "Es lo mismo" }, comentario: "Dejar 13.19", autor: "ana", fecha: "2026-11-02T10:00:00.000Z" },
          { anotacion: 8, propuesta: "P-0003", pregunta: "Q2", textoPregunta: null, opcion: null, comentario: null, autor: null, fecha: "2026-11-02T10:00:00.000Z" },
        ],
      }),
      g(),
    );
    expect(vm.motivo).toBe("Extracción del anexo");
    expect(vm.nota).toEqual({ resumen: "Segunda pasada.", criterios: [], pendientes: ["Algo."] });
    expect(notaVM({ criterios: [], pendientes: [] })).toBeNull();
    expect(vm.fuente).toBe("imports/documentos/anexo.pdf");
    expect(vm.decisiones).toEqual([
      { pregunta: "Q1", textoPregunta: "¿Mismo informe?", desde: "P-0003", opcion: { letra: "b", texto: "Es lo mismo" }, nota: "Dejar 13.19", autor: "ana" },
      { pregunta: "Q2", textoPregunta: "", desde: "P-0003", opcion: null, nota: null, autor: null },
    ]);
  });

  test("los valores se muestran como vacío, texto, lista o enlace a un nodo", () => {
    expect(valorVM(null, g())).toEqual({ tipo: "vacio" });
    expect(valorVM([], g())).toEqual({ tipo: "vacio" });
    expect(valorVM(["a", "b"], g())).toEqual({ tipo: "texto", texto: "a; b" });
    expect(valorVM("M-A", g())).toEqual({ tipo: "nodo", id: "M-A", titulo: "Título M-A" });
    expect(valorVM("hola", g())).toEqual({ tipo: "texto", texto: "hola" });
    expect(valorVM(false, g())).toEqual({ tipo: "texto", texto: "false" });
  });

  test("un evento de edición lista antes → después y omite el campo eliminado", () => {
    const e = eventoVM(
      ev({
        cambios: [
          { campo: "titulo", antes: "A", despues: "B" },
          { campo: "eliminado", antes: false, despues: true },
        ],
        razon: "ya no aplica",
      }),
      g(),
    );
    expect(e.titulo).toBe("v1 · Editado");
    expect(e.lineas.map((l) => l.etiqueta)).toEqual(["titulo:", "razón:"]);
    expect(e.lineas[0]).toMatchObject({
      antes: { tipo: "texto", texto: "A" },
      despues: { tipo: "texto", texto: "B" },
    });
  });

  test("crear muestra dónde se creó, y la cascada enlaza al nodo de origen", () => {
    expect(
      eventoVM(ev({ op: "crear", cambios: [{ campo: "padre", antes: undefined, despues: "M-A" }] }), g()).lineas[0],
    ).toMatchObject({ etiqueta: "en", valor: { tipo: "nodo", id: "M-A" } });
    expect(eventoVM(ev({ op: "crear" }), g()).lineas[0]).toMatchObject({
      valor: { tipo: "texto", texto: "raíz" },
    });
    expect(eventoVM(ev({ op: "eliminar", cascadaDesde: "M-A" }), g()).lineas[0]).toMatchObject({
      nodo: "M-A",
    });
  });

  test("el historial va del más reciente al más antiguo", () => {
    expect(historialVM([ev({ version: 1, seq: 1 }), ev({ version: 2, seq: 2 })], g()).map((e) => e.titulo)).toEqual([
      "v2 · Editado",
      "v1 · Editado",
    ]);
  });
});

describe("cabecera", () => {
  test("opciones de momento: baselines primero, changesets del más nuevo al más antiguo, motivo recortado a 48", () => {
    const o = opcionesMomento(estadoEjemplo());
    expect(o.map((x) => x.valor)).toEqual(["v1", "cs:2", "cs:1"]);
    expect(o[0]!.etiqueta).toBe("⚑ v1 (#1)");
    expect(o[1]!.etiqueta).toMatch(/^#2 · .{48}…$/);
    expect(momentoExiste(o, "")).toBe(true);
    expect(momentoExiste(o, "cs:2")).toBe(true);
    expect(momentoExiste(o, "cs:9")).toBe(false);
    expect(etiquetaMomento(o, "v1")).toBe("⚑ v1 (#1)");
  });
  test("resumen, proyectos y resultados de búsqueda", () => {
    expect(resumenTexto({ modulos: 2, tareas: 3, eliminados: 1 }, "actual")).toBe(
      "2 módulos · 3 tareas · 1 eliminados",
    );
    expect(resumenTexto({ modulos: 2, tareas: 3, eliminados: 1 }, "cs:2")).toBe(
      "2 módulos · 3 tareas · 1 eliminados · cs:2",
    );
    expect(proyectoOpciones([{ ref: "a/b", clienteNombre: "ACME", nombre: "Tienda" } as never])).toEqual([
      { ref: "a/b", etiqueta: "ACME · Tienda" },
    ]);
    expect(
      resultadosVM([
        { id: "T-1", titulo: "x", tipo: "tarea", eliminado: false, ruta: ["M-A", "M-B"] },
        { id: "M-A", titulo: "y", tipo: "modulo", eliminado: true, ruta: [] },
      ]).map((r) => r.ruta),
    ).toEqual(["M-A › M-B", "raíz"]);
  });
});

describe("propuestas", () => {
  const ctx = (extra = {}) => ({
    rol: "admin" as const,
    editando: new Set<string>(),
    crudo: false,
    proyecto: "acme/tienda",
    ...extra,
  });
  const decision = (opcion: string | null, texto: string | null): Anotacion => ({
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

  test("una pregunta abierta del admin trae formulario con Decidir, comentar y dirigir al cliente", () => {
    const vm = preguntaVM(propuesta(), pregunta("Q1"), ctx());
    expect(vm.clave).toBe("P-0001/Q1");
    expect(vm.items).toEqual([
      {
        id: "R-1",
        etiqueta: "11.3 · Registrar gastos",
        titulo: "Registrar gastos",
        descripcion: "Anexo, ítem 11.3. «Registrar el gasto»",
        criterios: ["Datos de la factura"],
        enGrafo: false,
      },
    ]);
    expect(vm.formulario).toMatchObject({
      reabre: false,
      etiquetaPrincipal: "Decidir",
      puedeComentar: true,
      puedeRedirigir: true,
      destinoRedireccion: "cliente",
      etiquetaRedireccion: "Dirigir al cliente",
      placeholder: "Nota (opcional)",
    });
    expect(vm.formulario!.opciones).toEqual([
      { id: "a", texto: "Sí" },
      { id: "b", texto: "No" },
    ]);
    expect(vm.puedeEditar).toBe(false);
    expect(vm.estadoEtiqueta).toBe("abierta");
  });

  test("una pregunta decidida no trae formulario: muestra la decisión y permite editar", () => {
    const v = pregunta("Q1", { estado: "decidida", decision: decision("b", "porque sí") });
    const vm = preguntaVM(propuesta(), v, ctx());
    expect(vm.formulario).toBeNull();
    expect(vm.puedeEditar).toBe(true);
    expect(vm.decision).toEqual({
      autor: "claudio",
      texto: "b) No — porque sí",
      opcion: "b",
      textoCrudo: "porque sí",
    });
    expect(vm.estadoTono).toBe("exito");
  });

  test("al editar reaparece el formulario en modo «Guardar cambio», sin comentar ni dirigir", () => {
    const v = pregunta("Q1", { estado: "decidida", decision: decision("a", null) });
    const vm = preguntaVM(propuesta(), v, ctx({ editando: new Set(["P-0001/Q1"]) }));
    expect(vm.formulario).toMatchObject({
      reabre: true,
      etiquetaPrincipal: "Guardar cambio",
      puedeComentar: false,
      puedeRedirigir: false,
    });
    expect(vm.puedeEditar).toBe(false);
  });

  test("el cliente responde (no decide), no ve sugerencias ni comando, y una decidida no le muestra nada", () => {
    const sugerida = pregunta("Q1", { asignadaA: "cliente" }, "¿x?");
    sugerida.pregunta.clienteSugerido = true;
    const cliente = ctx({ rol: "cliente" });
    const vm = propuestaVM(propuesta({ preguntas: [sugerida, pregunta("Q2", { asignadaA: "admin" })] }), cliente);
    expect(vm.preguntas.map((p) => p.id)).toEqual(["Q1"]);
    expect(vm.preguntas[0]!.formulario).toMatchObject({
      etiquetaPrincipal: "Responder",
      puedeRedirigir: false,
    });
    expect(vm.preguntas[0]!.sugerencia).toBeNull();
    expect(vm.puedeComentar).toBe(false);
    const decidida = propuestaVM(
      propuesta({ preguntas: [pregunta("Q1", { asignadaA: "cliente", estado: "decidida" })] }),
      cliente,
    );
    expect(decidida.preguntas[0]!.formulario).toBeNull();
    expect(decidida.preguntas[0]!.puedeEditar).toBe(false);
    expect(propuestaVM(propuesta({ preguntas: [pregunta("Q1")] }), cliente).sinPreguntas).toBe(
      "No hay preguntas dirigidas a ti.",
    );
  });

  test("el admin ve la sugerencia de dirigir al cliente, los avisos filtrados y el comando con el proyecto", () => {
    const q = pregunta("Q1");
    q.pregunta.clienteSugerido = true;
    q.pregunta.motivoCliente = "lo conoce el hospital";
    const vm = propuestaVM(propuesta({ preguntas: [q] }), ctx());
    expect(vm.preguntas[0]!.sugerencia).toBe("El agente sugiere dirigirla al cliente: lo conoce el hospital.");
    expect(vm.avisos.map((a) => a.veredicto)).toEqual(["solape"]);
    expect(propuestaVM(propuesta(), ctx({ crudo: true })).avisos).toHaveLength(2);
    expect(vm.comando).toBe("req propuesta aplicar P-0001 -p acme/tienda");
    expect(propuestaVM(propuesta(), ctx({ proyecto: "" })).comando).toBe("req propuesta aplicar P-0001");
    expect(vm.cambios).toEqual([{ accion: "crear", texto: "R-1 Registrar gastos — tarea en M-A" }]);
    expect(vm.fase).toBe("esperando respuesta");
  });
});
