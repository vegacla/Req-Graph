// Tipos de lo que devuelve el servidor (src/interfaces/http). Los que comparte con el backend vienen de src/contrato.

import type { Anotacion, Baseline, Changeset, EntradaHistorial, Fuente, Nodo, Nota, OpNombre, ReferenciaVista, Rol } from "../../../../src/contrato";

export type { Anotacion, Baseline, Nodo, Nota, OpNombre, Rol };

/** Una parte citada de un archivo normalizado, con su archivo (como la lista /api/estado). */
export type Referencia = ReferenciaVista;

/** Una fuente tal como la lista /api/estado (sin su hash). */
export type FuenteResumen = Pick<Fuente, "id" | "ruta" | "tipo">;

export interface Yo {
  abierto: boolean; // sin usuarios configurados: acceso local de confianza
  nombre: string | null;
  rol: Rol;
  csrf: string;
  proyectos: string[];
}

export interface CambioCampo {
  campo: string;
  antes: unknown;
  despues: unknown;
}

export type TipoDiff = "creado" | "restaurado" | "modificado" | "eliminado";

export interface EntradaDiff {
  id: string;
  titulo: string;
  nodoTipo: Nodo["tipo"];
  tipo: TipoDiff;
  movido: { desde: string | null; hacia: string | null } | null;
  campos: CambioCampo[];
}

export interface Estado {
  ultimoSeq: number;
  ultimoChangeset: number;
  anotaciones: number;
  propuestas: number;
  baselines: Baseline[];
  fuentes: FuenteResumen[];
  referencias: Referencia[];
  changesets: (Changeset & { eventos: number })[];
}

export interface GrafoRespuesta {
  momento: { changeset: number; etiqueta: string };
  nodos: Nodo[];
  diff: EntradaDiff[] | null;
}

export type EventoHistorial = EntradaHistorial;

export interface ResultadoBusqueda {
  id: string;
  titulo: string;
  tipo: Nodo["tipo"];
  eliminado: boolean;
  ruta: string[];
}

export interface ResumenProyecto {
  ref: string;
  cliente: string;
  proyecto: string;
  nombre: string;
  clienteNombre: string;
  descripcion: string;
  modulos: number;
  tareas: number;
  eliminados: number;
  changesets: number;
  ultimoCambio: string | null;
}

export interface Proyectos {
  activo: string | null;
  proyectos: ResumenProyecto[];
}

// ---------------------------------------------------------------- propuestas

export interface Opcion {
  id: string;
  texto: string;
}

export interface Pregunta {
  id: string;
  texto: string;
  contexto?: string;
  refs?: string[];
  opciones?: Opcion[];
  libre?: boolean;
  clienteSugerido?: boolean;
  motivoCliente?: string;
}

export type EstadoPregunta = "abierta" | "respondida-cliente" | "decidida";

export interface PreguntaVista {
  pregunta: Pregunta;
  estado: EstadoPregunta;
  asignadaA: Rol;
  decision: Anotacion | null;
  respuestasCliente: Anotacion[];
  comentarios: Anotacion[];
}

export type FasePropuesta = "lista" | "esperando-respuesta" | "revisar";

export interface Aviso {
  op: number | null;
  mensaje: string;
  nodo?: string;
  otro?: string;
  veredicto: "distintos" | "solape" | null;
  nota: string | null;
  pregunta: string | null;
}

export interface CambioPropuesto {
  op: number;
  accion: "crear" | "editar" | "mover" | "eliminar" | "restaurar";
  id: string;
  titulo: string;
  detalle: string;
}

export interface ItemAfectado {
  id: string;
  titulo: string;
  descripcion: string;
  criterios: string[];
  enGrafo: boolean;
}

export interface Propuesta {
  id: string;
  creada: string;
  motivo: string;
  nota: Nota | null;
  origen: string | null;
  autor: string | null;
  desactualizada: boolean;
  fase: FasePropuesta | null; // null para el cliente
  preguntas: PreguntaVista[];
  items: Record<string, ItemAfectado>;
  comentarios: Anotacion[];
  aplicable: boolean;
  errores: { op: number | null; mensaje: string }[];
  avisos: Aviso[];
  cambios: CambioPropuesto[];
}

export interface RespuestaAnotacion {
  ok: true;
  id: number;
  fase: FasePropuesta;
}

export type AccionPropuesta = "responder" | "comentar" | "redirigir";

export interface CuerpoAnotacion {
  pregunta?: string;
  opcion?: string;
  texto?: string;
  a?: Rol;
  nota?: string;
  autor?: string;
}
