// Claves de consulta. Hoy sirven para identificar qué datos hay que refrescar; con TanStack Query serán sus `queryKey`.

export const keys = {
  estado: (ref: string) => ["estado", ref] as const,
  grafo: (ref: string, at: string, since: string) => ["grafo", ref, at, since] as const,
  historial: (ref: string, id: string) => ["historial", ref, id] as const,
  propuestas: (ref: string) => ["propuestas", ref] as const,
  proyectos: () => ["proyectos"] as const,
  yo: () => ["yo"] as const,
};

export type Clave = ReturnType<(typeof keys)[keyof typeof keys]>;
