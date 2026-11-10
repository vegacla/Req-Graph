// Una función por endpoint, sin estado. Se reutilizan tal cual como `queryFn` si algún día se adopta TanStack Query.

import { cliente, query } from "./client";
import type {
  AccionPropuesta,
  CuerpoAnotacion,
  Estado,
  EventoHistorial,
  GrafoRespuesta,
  Propuesta,
  Proyectos,
  RespuestaAnotacion,
  ResultadoBusqueda,
  Yo,
} from "./types";

export const api = {
  // globales (no dependen del proyecto)
  yo: () => cliente.get<Yo>("/api/yo", { global: true }),
  login: (nombre: string, clave: string) =>
    cliente.post<{ ok: true; rol: string }>("/api/login", { nombre, clave }, { global: true }),
  logout: () => cliente.post<{ ok: true }>("/api/logout", {}, { global: true }),
  proyectos: () => cliente.get<Proyectos>("/api/proyectos", { global: true }),

  // del proyecto
  estado: () => cliente.get<Estado>("/api/estado"),
  grafo: (at: string, since: string) => cliente.get<GrafoRespuesta>("/api/grafo" + query({ at, since })),
  historial: (id: string) => cliente.get<EventoHistorial[]>(`/api/nodo/${encodeURIComponent(id)}/historial`),
  buscar: (q: string, at: string) => cliente.get<ResultadoBusqueda[]>("/api/buscar" + query({ q, deleted: "1", at })),
  propuestas: () => cliente.get<Propuesta[]>("/api/propuestas"),
  anotar: (propuesta: string, accion: AccionPropuesta, cuerpo: CuerpoAnotacion) =>
    cliente.post<RespuestaAnotacion>(`/api/propuestas/${encodeURIComponent(propuesta)}/${accion}`, cuerpo),
};
