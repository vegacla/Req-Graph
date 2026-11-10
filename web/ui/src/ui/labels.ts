// Textos y etiquetas de la interfaz. Aquí viven las correspondencias dato → texto, fuera de las plantillas.

export type Tema = "auto" | "claro" | "oscuro";

export const TEMAS: { valor: Tema; etiqueta: string }[] = [
  { valor: "auto", etiqueta: "Auto" },
  { valor: "claro", etiqueta: "Claro" },
  { valor: "oscuro", etiqueta: "Oscuro" },
];

/** Etiqueta de cada tipo de cambio respecto de la comparación. */
export const ETIQUETA_DIFF = {
  creado: "nuevo",
  restaurado: "restaurado",
  modificado: "modificado",
  movido: "movido",
  eliminado: "eliminado",
} as const;

export const ETIQUETA_OP = {
  crear: "Creado",
  editar: "Editado",
  mover: "Movido",
  eliminar: "Eliminado",
  restaurar: "Restaurado",
} as const;

export const ETIQUETA_FASE = {
  lista: "lista para aprobar",
  "esperando-respuesta": "esperando respuesta",
  revisar: "decisiones por incorporar (nueva pasada del agente)",
} as const;

export const ETIQUETA_ACCION_CAMBIO = {
  crear: "crear",
  editar: "editar",
  mover: "mover",
  eliminar: "eliminar",
  restaurar: "restaurar",
} as const;

export const TEXTOS = {
  marca: ["Req", "·", "Graph"],
  buscarPlaceholder: "Buscar por título, descripción, criterio o ID  ( / )",
  sinResultados: "Sin resultados",
  momentoActual: "Actual",
  momentoNinguno: "— nada —",
  grupoBaselines: "Baselines",
  grupoChangesets: "Changesets",
  grafoVacio: "El grafo está vacío.",
  grafoVacioAyuda: "Crea nodos con `req apply` (ver `req help apply`).",
  leyendaAyuda: "Clic en un nodo para ver su detalle e historial · doble clic en un módulo para plegarlo",
  vivo: "Se actualiza solo cuando cambia la base",
  propuestasTitulo: "Propuestas pendientes",
  propuestasAyuda:
    "Cambios que el agente dejó listos para revisar. Aún no están en el grafo. Aquí puedes responder, decidir, comentar y redirigir preguntas; solo las decisiones del admin cuentan. Aprobar o rechazar se hace con la CLI (copia el comando).",
  sinPropuestas: "No hay propuestas pendientes.",
  sinPreguntasAdmin: "Sin preguntas.",
  sinPreguntasCliente: "No hay preguntas dirigidas a ti.",
  cargando: "Cargando…",
  avisosDescartados: "Mostrar los avisos de parecido que el agente descartó",
  firmaComo: "Firmas como",
  nombrePlaceholder: "tu nombre",
} as const;

export const ETIQUETA_ESTADO_PREGUNTA = {
  abierta: "abierta",
  "respondida-cliente": "respondió el cliente",
  decidida: "decidida",
} as const;

/** Mensajes de los toasts y de las confirmaciones. */
export const MENSAJES = {
  decisionGuardada: (q: string) => `Decisión guardada en ${q}`,
  decisionCambiada: (q: string) => `Decisión de ${q} actualizada`,
  respuestaRegistrada: (q: string) => `Respuesta registrada en ${q}`,
  comentarioAgregado: "Comentario agregado",
  dirigidaCliente: (q: string) => `${q} dirigida al cliente`,
  devueltaAdmin: (q: string) => `${q} vuelve al admin`,
  faltaRespuesta: "Elige una opción o escribe un texto.",
  faltaComentario: "Escribe el comentario.",
  errorGenerico: "No se pudo completar la acción",
  confirmarDirigir: {
    titulo: "Dirigir la pregunta al cliente",
    mensaje: "El cliente verá esta pregunta y sus opciones, pero no tu decisión ni tus comentarios internos.",
    confirmar: "Dirigir al cliente",
  },
  confirmarCambio: {
    titulo: "Cambiar la decisión",
    mensaje:
      "Reemplaza la decisión vigente. La anterior queda en el historial y, si el agente ya la incorporó, hará falta otra pasada.",
    confirmar: "Cambiar decisión",
  },
  confirmarSalir: {
    titulo: "Salir con respuestas sin enviar",
    mensaje: "Tienes respuestas escritas que no se han enviado. Si sales se pierden.",
    confirmar: "Salir",
    variante: "destructiva" as const,
  },
  comentarPropuesta: {
    titulo: "Comentar la propuesta",
    mensaje: "Orienta al agente; no es una decisión.",
    etiqueta: "Comentario",
    confirmar: "Comentar",
  },
} as const;
