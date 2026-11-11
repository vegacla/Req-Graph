// Datos ya listos para pintar: los producen los viewmodels y los reciben los componentes por props.
// Este archivo es lo único que comparten ambos lados, así que los componentes no necesitan conocer la API.

export type VarianteDiff = "creado" | "restaurado" | "modificado" | "movido" | "eliminado";
export type TipoNodo = "modulo" | "tarea";
export type Tono = "neutro" | "exito" | "info" | "aviso" | "peligro";
export type Rol = "admin" | "cliente";

// ---------------------------------------------------------------- árbol y grafo

export interface FilaArbol {
  id: string;
  titulo: string;
  tipo: TipoNodo;
  eliminado: boolean;
  seleccionado: boolean;
  diff: VarianteDiff | null;
  diffEtiqueta: string | null;
  estadoChip: string | null;
  cuenta: number | null;
  plegable: boolean;
  cerrado: boolean;
  hijos: FilaArbol[];
}

export interface CajaGrafo {
  id: string;
  x: number;
  y: number;
  tipo: TipoNodo;
  titulo: string; // recortado para la caja
  tituloCompleto: string;
  sub: string;
  eliminado: boolean;
  seleccionado: boolean;
  diff: VarianteDiff | null;
  toggle: { cerrado: boolean } | null;
}

export interface AristaGrafo {
  id: string;
  d: string;
  eliminada: boolean;
}

export interface GrafoVM {
  cajas: CajaGrafo[];
  aristas: AristaGrafo[];
  ancho: number;
  alto: number;
  cajaAncho: number;
  cajaAlto: number;
}

export interface LeyendaVM {
  desde: string | null; // nombre del momento con el que se compara; null = sin comparación
}

// ---------------------------------------------------------------- detalle e historial

export interface DetalleVM {
  id: string;
  tipo: TipoNodo;
  version: number;
  estado: string;
  titulo: string;
  eliminado: boolean;
  migas: { id: string; titulo: string }[];
  avisoEliminado: string | null;
  avisoCambio: string | null;
  descripcion: string;
  criterios: string[];
  etiquetas: string[];
  atributos: { clave: string; valor: string }[];
  fuentes: { ref: string; ruta: string; cita: string | null }[];
  contiene: {
    titulo: string;
    items: { id: string; titulo: string; eliminado: boolean; estadoChip: string | null }[];
  } | null;
}

export type ValorVM =
  | { tipo: "vacio" }
  | { tipo: "texto"; texto: string }
  | { tipo: "nodo"; id: string; titulo: string };

export interface LineaEventoVM {
  etiqueta: string;
  valor?: ValorVM;
  antes?: ValorVM;
  despues?: ValorVM;
  nodo?: string; // enlace a otro nodo
}

/** Una decisión del admin incorporada al changeset: la pregunta, lo que se eligió y lo que se comentó. */
export interface DecisionMotivo {
  pregunta: string;
  textoPregunta: string;
  desde: string;
  opcion: { letra: string; texto: string } | null;
  nota: string | null;
  autor: string | null;
}

/** La nota de un changeset o propuesta: qué se hizo, con qué criterios y qué queda pendiente. */
export interface NotaVM {
  resumen: string | null;
  criterios: string[];
  pendientes: string[];
}

export interface EventoVM {
  clave: string;
  op: "crear" | "editar" | "mover" | "eliminar" | "restaurar";
  titulo: string;
  fecha: string;
  changeset: number;
  autor: string | null;
  motivo: string; // el titular, una línea
  nota: NotaVM | null;
  decisiones: DecisionMotivo[];
  origen: string | null;
  fuente: string | null; // archivo del que se extrajo el changeset
  lineas: LineaEventoVM[];
}

// ---------------------------------------------------------------- cabecera

export interface OpcionMomento {
  valor: string;
  etiqueta: string;
  grupo: "baselines" | "changesets";
}

export interface ResultadoBusquedaVM {
  id: string;
  titulo: string;
  eliminado: boolean;
  ruta: string;
}

export interface ProyectoOpcion {
  ref: string;
  etiqueta: string;
}

// ---------------------------------------------------------------- propuestas

export interface ItemVM {
  id: string;
  etiqueta: string; // «13.19 · Registrar el gasto…»
  titulo: string;
  descripcion: string;
  criterios: string[];
  enGrafo: boolean; // ya existe en el grafo: el enlace puede llevar a él
}

/** Lo que se está escribiendo en el formulario de una pregunta (sobrevive a recargas del panel). */
export interface Borrador {
  opcion: string | null;
  texto: string;
}

export interface OpcionRespuestaVM {
  id: string;
  texto: string;
}

export interface FormularioVM {
  reabre: boolean;
  opciones: OpcionRespuestaVM[];
  placeholder: string;
  etiquetaPrincipal: string;
  puedeComentar: boolean;
  puedeRedirigir: boolean;
  destinoRedireccion: Rol;
  etiquetaRedireccion: string;
}

export interface PreguntaVM {
  clave: string;
  propuesta: string;
  id: string;
  texto: string;
  estadoEtiqueta: string;
  estadoTono: Tono;
  dirigidaCliente: boolean;
  contexto: string | null;
  sugerencia: string | null;
  items: ItemVM[];
  decision: {
    autor: string | null;
    texto: string;
    opcion: string | null;
    textoCrudo: string;
  } | null;
  respuestas: { autor: string | null; texto: string }[];
  comentarios: { autor: string; texto: string }[];
  formulario: FormularioVM | null;
  puedeEditar: boolean;
}

export interface AvisoVM {
  mensaje: string;
  veredicto: "distintos" | "solape" | null;
  nota: string | null;
  pregunta: string | null;
}

export interface PropuestaVM {
  id: string;
  fecha: string;
  autor: string | null;
  desactualizada: boolean;
  noAplicable: boolean;
  motivo: string;
  nota: NotaVM | null;
  origen: string | null;
  fase: string | null;
  cambios: { texto: string; accion: string }[];
  errores: string[];
  avisos: AvisoVM[];
  preguntas: PreguntaVM[];
  sinPreguntas: string | null;
  comentarios: { autor: string; texto: string }[];
  puedeComentar: boolean;
  comando: string;
}
