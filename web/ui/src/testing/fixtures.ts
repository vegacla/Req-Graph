// Datos de ejemplo para los tests.
import type { EntradaDiff, Estado, Nodo, Propuesta, PreguntaVista } from "@/api/types";

export const nodo = (id: string, extra: Partial<Nodo> = {}): Nodo => ({
  id,
  tipo: id.startsWith("M") ? "modulo" : "tarea",
  titulo: `Título ${id}`,
  descripcion: "",
  estado: "propuesto",
  criterios: [],
  etiquetas: [],
  atributos: {},
  fuentes: [],
  padre: null,
  eliminado: false,
  version: 1,
  creado: "2026-11-01T10:00:00.000Z",
  modificado: "2026-11-01T10:00:00.000Z",
  creadoEn: 1,
  orden: 0,
  modificadoEn: 1,
  ...extra,
});

/** M-A { T-1, T-2 (eliminada) }, M-B { T-3 } */
export const nodosEjemplo = (): Nodo[] => [
  nodo("M-A", { orden: 0 }),
  nodo("T-1", { padre: "M-A", orden: 1 }),
  nodo("T-2", { padre: "M-A", orden: 2, eliminado: true, modificadoEn: 3 }),
  nodo("M-B", { orden: 3, estado: "aprobado" }),
  nodo("T-3", { padre: "M-B", orden: 4 }),
];

export const diff = (id: string, extra: Partial<EntradaDiff> = {}): EntradaDiff => ({
  id,
  titulo: `Título ${id}`,
  nodoTipo: "tarea",
  tipo: "modificado",
  movido: null,
  campos: [],
  ...extra,
});

export const estadoEjemplo = (extra: Partial<Estado> = {}): Estado => ({
  ultimoSeq: 5,
  ultimoChangeset: 2,
  anotaciones: 0,
  propuestas: 0,
  fuentes: [],
  referencias: [],
  baselines: [{ nombre: "v1", changeset: 1, descripcion: null, fecha: "2026-11-01T10:00:00.000Z" }],
  changesets: [
    {
      id: 1,
      motivo: "Primero",
      nota: null,
      origen: null,
      fuente: null,
      propuesta: null,
      autor: null,
      fecha: "2026-11-01T10:00:00.000Z",
      eventos: 3,
    },
    {
      id: 2,
      motivo: "Segundo cambio con un motivo bastante largo que se recorta al mostrarlo",
      nota: null,
      origen: null,
      fuente: null,
      propuesta: null,
      autor: null,
      fecha: "2026-11-02T10:00:00.000Z",
      eventos: 2,
    },
  ],
  ...extra,
});

export const pregunta = (
  id: string,
  extra: Partial<PreguntaVista> = {},
  texto = `¿Pregunta ${id}?`,
): PreguntaVista => ({
  pregunta: {
    id,
    texto,
    opciones: [
      { id: "a", texto: "Sí" },
      { id: "b", texto: "No" },
    ],
    libre: false,
    refs: ["R-1"],
  },
  estado: "abierta",
  asignadaA: "admin",
  decision: null,
  respuestasCliente: [],
  comentarios: [],
  ...extra,
});

export const propuesta = (extra: Partial<Propuesta> = {}): Propuesta => ({
  id: "P-0001",
  creada: "2026-11-05T10:00:00.000Z",
  motivo: "Extracción del anexo",
  nota: null,
  origen: "imports/documentos/anexo.pdf",
  autor: "claude",
  desactualizada: false,
  fase: "esperando-respuesta",
  preguntas: [pregunta("Q1"), pregunta("Q2")],
  items: {
    "R-1": {
      id: "R-1",
      titulo: "Registrar gastos",
      descripcion: "Anexo, ítem 11.3. «Registrar el gasto»",
      criterios: ["Datos de la factura"],
      enGrafo: false,
    },
  },
  comentarios: [],
  aplicable: true,
  errores: [],
  avisos: [
    {
      op: 3,
      mensaje: "«B» se parece a A",
      nodo: "R-2",
      otro: "R-1",
      veredicto: "distintos",
      nota: "otro perfil",
      pregunta: null,
    },
    {
      op: 4,
      mensaje: "«C» se parece a D",
      nodo: "R-3",
      otro: "R-4",
      veredicto: "solape",
      nota: "mismo texto",
      pregunta: "Q1",
    },
  ],
  cambios: [{ op: 0, accion: "crear", id: "R-1", titulo: "Registrar gastos", detalle: "tarea en M-A" }],
  ...extra,
});
