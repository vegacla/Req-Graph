// Tipos del dominio.

export type Tipo = "modulo" | "tarea";
export const TIPOS: Tipo[] = ["modulo", "tarea"];

/** Estado proyectado de un nodo en un momento dado. */
export interface Nodo {
  id: string;
  tipo: Tipo;
  titulo: string;
  descripcion: string;
  estado: string; // texto libre: propuesto, aprobado, en-curso, hecho...
  criterios: string[]; // criterios de aceptación
  etiquetas: string[];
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

export interface Changeset {
  id: number;
  motivo: string;
  origen: string | null;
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
export const CAMPOS_EDITABLES = ["titulo", "descripcion", "tipo", "estado", "criterios", "etiquetas"] as const;
export type CampoEditable = (typeof CAMPOS_EDITABLES)[number];

// ---- Entrada de `req apply` ----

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
  origen?: string;
  autor?: string;
  ops: Op[];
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
