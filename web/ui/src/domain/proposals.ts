// Reglas de las propuestas que el visor necesita. Puro.

import type { Aviso, ItemAfectado, Propuesta } from "@/api/types";

/** Los avisos de parecido que el agente descartó como «distintos» se ocultan salvo que el admin pida verlos. */
export function avisosVisibles(avisos: Aviso[], crudo: boolean): Aviso[] {
  return crudo ? avisos : avisos.filter((a) => a.veredicto !== "distintos");
}

export const contarDescartados = (propuestas: Propuesta[]): number =>
  propuestas.reduce((n, p) => n + p.avisos.filter((a) => a.veredicto === "distintos").length, 0);

/** Número del ítem en el anexo («13.19»), que está en la descripción; si no aparece, el ID del nodo. */
export function numeroItem(it: Pick<ItemAfectado, "id" | "descripcion">): string {
  return /[íi]tem\s+(\d+(?:\.\d+)*)/i.exec(it.descripcion || "")?.[1] ?? it.id;
}

/** Identifica una pregunta dentro de todas las propuestas. */
export const clavePregunta = (propuesta: string, pregunta: string) => `${propuesta}/${pregunta}`;
