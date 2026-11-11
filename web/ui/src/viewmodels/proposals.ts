import type { Anotacion, Pregunta, PreguntaVista, Propuesta } from "@/api/types";
import { fecha } from "@/domain/format";
import { avisosVisibles, clavePregunta, numeroItem } from "@/domain/proposals";
import { ETIQUETA_ESTADO_PREGUNTA, ETIQUETA_FASE, TEXTOS } from "@/ui/labels";
import { notaVM } from "./nota";
import type { FormularioVM, ItemVM, PreguntaVM, PropuestaVM, Rol, Tono } from "@/ui/types";

export interface ContextoPropuestas {
  rol: Rol;
  editando: ReadonlySet<string>; // claves de preguntas decididas que el admin reabrió
  crudo: boolean; // mostrar también los avisos que el agente descartó
  proyecto: string; // «cliente/proyecto», para el comando de la CLI
}

const TONOS: Record<PreguntaVista["estado"], Tono> = {
  abierta: "neutro",
  "respondida-cliente": "info",
  decidida: "exito",
};

/** «a) PDF — nota escrita» */
function textoRespuesta(q: Pregunta, a: Pick<Anotacion, "opcion" | "texto">): string {
  const op = q.opciones?.find((o) => o.id === a.opcion);
  return [op ? `${op.id}) ${op.texto}` : "", a.texto ?? ""].filter(Boolean).join(" — ");
}

function formulario(v: PreguntaVista, reabre: boolean, ctx: ContextoPropuestas): FormularioVM {
  const q = v.pregunta;
  const admin = ctx.rol === "admin";
  const cliente = v.asignadaA === "cliente";
  return {
    reabre,
    opciones: (q.opciones ?? []).map((o) => ({ id: o.id, texto: o.texto })),
    placeholder: q.opciones?.length && !q.libre ? "Nota (opcional)" : "Respuesta o comentario…",
    etiquetaPrincipal: reabre ? "Guardar cambio" : admin ? "Decidir" : "Responder",
    puedeComentar: !reabre,
    puedeRedirigir: admin && !reabre,
    destinoRedireccion: cliente ? "admin" : "cliente",
    etiquetaRedireccion: cliente ? "Recoger (volver al admin)" : "Dirigir al cliente",
  };
}

export function preguntaVM(p: Propuesta, v: PreguntaVista, ctx: ContextoPropuestas): PreguntaVM {
  const q = v.pregunta;
  const clave = clavePregunta(p.id, q.id);
  const admin = ctx.rol === "admin";
  const decidida = v.estado === "decidida";
  const reabre = admin && decidida && ctx.editando.has(clave);
  const items: ItemVM[] = (q.refs ?? [])
    .map((id) => p.items[id.toUpperCase()])
    .filter((it): it is NonNullable<typeof it> => !!it)
    .map((it) => ({
      id: it.id,
      etiqueta: `${numeroItem(it)} · ${it.titulo}`,
      titulo: it.titulo,
      descripcion: it.descripcion,
      criterios: it.criterios,
      enGrafo: it.enGrafo,
    }));

  return {
    clave,
    propuesta: p.id,
    id: q.id,
    texto: q.texto,
    estadoEtiqueta: ETIQUETA_ESTADO_PREGUNTA[v.estado],
    estadoTono: TONOS[v.estado],
    dirigidaCliente: v.asignadaA === "cliente",
    contexto: q.contexto ?? null,
    sugerencia:
      admin && q.clienteSugerido && v.asignadaA !== "cliente"
        ? `El agente sugiere dirigirla al cliente${q.motivoCliente ? ": " + q.motivoCliente : ""}.`
        : null,
    items,
    decision: v.decision
      ? {
          autor: v.decision.autor,
          texto: textoRespuesta(q, v.decision),
          opcion: v.decision.opcion,
          textoCrudo: v.decision.texto ?? "",
        }
      : null,
    respuestas: v.respuestasCliente.map((r) => ({ autor: r.autor, texto: textoRespuesta(q, r) })),
    comentarios: v.comentarios.map((c) => ({ autor: c.autor || c.rol, texto: c.texto ?? "" })),
    formulario: (admin ? !decidida || reabre : !decidida) ? formulario(v, reabre, ctx) : null,
    puedeEditar: admin && decidida && !reabre,
  };
}

export function propuestaVM(p: Propuesta, ctx: ContextoPropuestas): PropuestaVM {
  const vista = ctx.rol === "cliente" ? p.preguntas.filter((v) => v.asignadaA === "cliente") : p.preguntas;
  const admin = ctx.rol === "admin";
  return {
    id: p.id,
    fecha: fecha(p.creada),
    autor: p.autor,
    desactualizada: p.desactualizada,
    noAplicable: !p.aplicable,
    motivo: p.motivo,
    nota: notaVM(p.nota),
    origen: p.origen,
    fase: p.fase ? ETIQUETA_FASE[p.fase] : null,
    cambios: p.cambios.map((c) => ({
      accion: c.accion,
      texto: `${c.id} ${c.titulo}${c.detalle ? ` — ${c.detalle}` : ""}`,
    })),
    errores: p.errores.map((e) => e.mensaje),
    avisos: avisosVisibles(p.avisos, ctx.crudo).map((a) => ({
      mensaje: a.mensaje,
      veredicto: a.veredicto,
      nota: a.nota,
      pregunta: a.pregunta,
    })),
    preguntas: vista.map((v) => preguntaVM(p, v, ctx)),
    sinPreguntas: vista.length ? null : admin ? TEXTOS.sinPreguntasAdmin : TEXTOS.sinPreguntasCliente,
    comentarios: admin ? p.comentarios.map((c) => ({ autor: c.autor || c.rol, texto: c.texto ?? "" })) : [],
    puedeComentar: admin,
    comando: `req propuesta aplicar ${p.id}${ctx.proyecto ? " -p " + ctx.proyecto : ""}`,
  };
}
