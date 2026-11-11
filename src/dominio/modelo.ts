// Tipos del dominio.

export type Tipo = "modulo" | "tarea";
export const TIPOS: Tipo[] = ["modulo", "tarea"];

/** Valor de un atributo: campo propio del proyecto (p. ej. clasificacion: "indispensable", puntaje: 10). */
export type ValorAtributo = string | number | boolean;
export type Atributos = Record<string, ValorAtributo>;

/** De qué fuente salió un nodo, en qué parte y con qué cita. */
export interface FuenteNodo {
  fuente: number; // id en la tabla fuentes
  ref: string; // p. ej. "10.9"
  cita?: string;
}

/** Declaración opcional de los atributos de un proyecto (en proyecto.json). */
export type TipoAtributo = "texto" | "numero" | "booleano" | "opcion";
export type DefinicionAtributos = Record<string, { tipo: TipoAtributo; valores?: string[] }>;

/** Estado proyectado de un nodo en un momento dado. */
export interface Nodo {
  id: string;
  tipo: Tipo;
  titulo: string;
  descripcion: string;
  estado: string; // texto libre: propuesto, aprobado, en-curso, hecho...
  criterios: string[]; // criterios de aceptación
  etiquetas: string[];
  atributos: Atributos;
  fuentes: FuenteNodo[];
  padre: string | null;
  eliminado: boolean;
  version: number; // nº de eventos aplicados al nodo
  creado: string; // fecha ISO
  modificado: string; // fecha ISO del último evento
  creadoEn: number; // changeset que lo creó
  orden: number; // orden de creación (para listar hermanos)
  modificadoEn: number; // último changeset que lo tocó
}

export type OpNombre = "crear" | "editar" | "mover" | "eliminar" | "restaurar";

/** Fila de la tabla eventos (append-only). */
export interface Evento {
  seq: number;
  changeset: number;
  nodo: string;
  op: OpNombre;
  datos: Record<string, unknown>;
  fecha: string;
}

/** El detalle de un changeset, en campos fijos: qué se hizo, con qué criterios y qué queda pendiente. */
export interface Nota {
  resumen?: string;
  criterios: string[];
  pendientes: string[];
}

export interface Changeset {
  id: number;
  motivo: string;
  nota: Nota | null;
  origen: string | null;
  fuente: number | null;
  propuesta: string | null;
  autor: string | null;
  fecha: string;
}

export interface Baseline {
  nombre: string;
  changeset: number;
  descripcion: string | null;
  fecha: string;
}

/** Campos editables de un nodo. */
export const CAMPOS_EDITABLES = ["titulo", "descripcion", "tipo", "estado", "criterios", "etiquetas", "atributos", "fuentes"] as const;
export type CampoEditable = (typeof CAMPOS_EDITABLES)[number];

// ---- Entrada de `req apply` ----

/** Referencia a la fuente tal como la escribe el agente: `fuente` es la ruta del archivo (por defecto, la del changeset). */
export interface FuenteOp {
  ref: string;
  cita?: string;
  fuente?: string;
}

export interface OpCrear {
  op: "crear";
  ref?: string; // "$algo": referencia temporal usable por ops posteriores
  id?: string; // ID explícito opcional (p. ej. "M-REPORTES")
  padre?: string | null;
  tipo: Tipo;
  titulo: string;
  descripcion?: string;
  estado?: string;
  criterios?: string[];
  etiquetas?: string[];
  atributos?: Atributos;
  fuentes?: FuenteOp[];
}
export interface OpEditar {
  op: "editar";
  id: string;
  titulo?: string;
  descripcion?: string;
  tipo?: Tipo;
  estado?: string;
  criterios?: string[];
  etiquetas?: string[];
  atributos?: Atributos;
  fuentes?: FuenteOp[];
}
export interface OpMover {
  op: "mover";
  id: string;
  padre: string | null;
}
export interface OpEliminar {
  op: "eliminar";
  id: string;
  razon?: string;
  cascada?: boolean;
}
export interface OpRestaurar {
  op: "restaurar";
  id: string;
}
export type Op = OpCrear | OpEditar | OpMover | OpEliminar | OpRestaurar;

export interface ChangesetInput {
  motivo: string;
  /** {resumen, criterios[], pendientes[]}: el detalle del motivo, cada campo una frase. */
  nota?: { resumen?: string; criterios?: string[]; pendientes?: string[] };
  origen?: string;
  /** Ruta (relativa al proyecto) del archivo del que se extrajo el changeset. */
  fuente?: string;
  autor?: string;
  ops: Op[];
}

/** Una decisión del admin incorporada a un changeset, con el texto de su pregunta y de la opción elegida. */
export interface DecisionIncorporada {
  anotacion: number;
  propuesta: string; // P-0001
  pregunta: string; // Q1
  textoPregunta: string | null;
  opcion: { id: string; texto: string } | null;
  comentario: string | null;
  autor: string | null;
  fecha: string;
}

/** Archivo de entrada registrado: su ruta (relativa al proyecto) y su hash. */
export type TipoFuente = "transcripcion" | "correo" | "documento" | "propuesta" | "normalizado";
export interface Fuente {
  id: number;
  ruta: string;
  tipo: TipoFuente;
  sha256: string;
  bytes: number;
  fecha: string;
  /** Si es un archivo normalizado: la fuente original de la que sale. */
  normalizada_de: number | null;
  /** Con qué versión de la herramienta se normalizó (p. ej. req-normalizar/1). */
  herramienta: string | null;
}

/** Respuesta, decisión o comentario de una persona sobre una propuesta (tabla append-only). */
export type Rol = "admin" | "cliente";
export interface Anotacion {
  id: number;
  propuesta: string; // P-0001
  pregunta: string | null; // Q1; null = comentario general de la propuesta
  tipo: "comentario" | "respuesta" | "decision" | "redirigir";
  opcion: string | null;
  texto: string | null;
  autor: string | null;
  rol: Rol;
  fecha: string;
}
