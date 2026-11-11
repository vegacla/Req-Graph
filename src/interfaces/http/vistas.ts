// Lo que ve cada rol de las propuestas. El admin recibe todo; el cliente solo las preguntas que se le dirigieron, sin
// la decisión del admin ni los comentarios internos.

import { avisos, fase, vistaPreguntas, type Propuesta } from "../../dominio/propuesta.ts";
import type { Proyecto } from "../../servicios/proyecto.ts";
import { esAdmin, type Identidad } from "./politica.ts";

/**
 * Los ítems a los que apuntan las preguntas (`refs`), con su texto original, para mostrarlos al pasar el mouse.
 * Salen de la propia propuesta (los nodos que crea) o, si ya existen, del grafo.
 */
function itemsDe(proyecto: Proyecto, pr: Propuesta, ids: string[]) {
  const enOps = new Map<string, any>((pr.changeset.ops ?? []).filter((o: any) => o?.op === "crear" && o.id).map((o: any) => [String(o.id).toUpperCase(), o]));
  let grafo: ReturnType<Proyecto["grafoEn"]>["grafo"] | null = null;
  const out: Record<string, { id: string; titulo: string; descripcion: string; criterios: string[]; enGrafo: boolean }> = {};
  for (const id of new Set(ids.map((i) => i.toUpperCase()))) {
    const nodo = (grafo ??= proyecto.grafoEn(null).grafo).get(id);
    const op = enOps.get(id);
    const fuente = nodo ?? op;
    if (fuente) out[id] = { id, titulo: fuente.titulo ?? "", descripcion: fuente.descripcion ?? "", criterios: fuente.criterios ?? [], enGrafo: !!nodo };
  }
  return out;
}

export function vistaPropuestas(proyecto: Proyecto, yo: Identidad) {
  const todas = proyecto.pendientes().map((pr) => ({ pr, anots: proyecto.anotaciones(pr.id) }));
  if (esAdmin(yo)) {
    return todas.map(({ pr, anots }) => {
      const rev = proyecto.revisar(pr);
      return {
        id: pr.id,
        creada: pr.creada,
        motivo: pr.changeset.motivo,
        nota: pr.changeset.nota ?? null,
        origen: pr.changeset.origen ?? null,
        autor: pr.changeset.autor ?? null,
        desactualizada: proyecto.desactualizada(pr),
        fase: fase(pr, anots),
        preguntas: vistaPreguntas(pr, anots),
        items: itemsDe(proyecto, pr, pr.preguntas.flatMap((q) => q.refs ?? [])),
        comentarios: anots.filter((a) => a.tipo === "comentario" && !a.pregunta),
        aplicable: rev.ok,
        errores: rev.errores,
        // todos los avisos del detector, cada uno con el veredicto del agente; el visor oculta los "distintos" salvo que se pida
        avisos: avisos(rev, pr.triage),
        cambios: rev.cambios,
      };
    });
  }
  return todas
    .map(({ pr, anots }) => ({
      id: pr.id,
      creada: pr.creada,
      motivo: `Preguntas de la propuesta ${pr.id}`,
      nota: null,
      origen: null,
      autor: null,
      desactualizada: false,
      fase: null,
      // sin la decisión del admin ni sus comentarios internos: solo lo que el cliente dijo y comentó
      preguntas: vistaPreguntas(pr, anots)
        .filter((v) => v.asignadaA === "cliente")
        .map((v) => ({ ...v, decision: null, comentarios: v.comentarios.filter((c) => c.rol === "cliente") })),
      items: itemsDe(proyecto, pr, vistaPreguntas(pr, anots).filter((v) => v.asignadaA === "cliente").flatMap((v) => v.pregunta.refs ?? [])),
      comentarios: [],
      aplicable: true,
      errores: [],
      avisos: [],
      cambios: [],
    }))
    .filter((x) => x.preguntas.length);
}
