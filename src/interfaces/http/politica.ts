// Quién hace la petición y qué puede hacer.

import type { Rol } from "../../dominio/modelo.ts";
import { puedeVer, type Usuario } from "../../workspace/auth.ts";

/** Quién hace la petición. Sin usuarios configurados es el acceso local de confianza (admin, sin nombre). */
export interface Identidad {
  nombre: string | null;
  rol: Rol;
  usuario: Usuario | null;
}
export const LOCAL: Identidad = { nombre: null, rol: "admin", usuario: null };

/** ¿Puede esta identidad abrir el proyecto `ref`? Sin sesión (acceso local de confianza) siempre. */
export const puedeAbrir = (yo: Identidad, ref: string | null): boolean => !yo.usuario || puedeVer(yo.usuario, ref);

/** Solo el admin dirige preguntas al cliente y ve las propuestas completas. */
export const esAdmin = (yo: Identidad): boolean => yo.rol === "admin";
