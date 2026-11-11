import type { EventoHistorial } from "@/api/types";
import { fecha } from "@/domain/format";
import type { GrafoVista } from "@/domain/graph";
import { ETIQUETA_OP } from "@/ui/labels";
import type { EventoVM, LineaEventoVM, ValorVM } from "@/ui/types";

/** Un valor de un cambio: vacío, texto, lista (se une con «; ») o referencia a otro nodo, que se muestra por su título. */
export function valorVM(v: unknown, g: GrafoVista): ValorVM {
  if (v === null || v === undefined || v === "") return { tipo: "vacio" };
  if (Array.isArray(v)) return v.length ? { tipo: "texto", texto: v.join("; ") } : { tipo: "vacio" };
  if (typeof v === "string" && g.nodos.has(v)) return { tipo: "nodo", id: v, titulo: g.nodos.get(v)!.titulo };
  return { tipo: "texto", texto: String(v) };
}

export function eventoVM(e: EventoHistorial, g: GrafoVista): EventoVM {
  const lineas: LineaEventoVM[] = [];
  if (e.op === "editar" || e.op === "mover") {
    for (const c of e.cambios.filter((x) => x.campo !== "eliminado")) {
      lineas.push({
        etiqueta: `${c.campo}:`,
        antes: valorVM(c.antes, g),
        despues: valorVM(c.despues, g),
      });
    }
  }
  if (e.op === "crear") {
    const p = e.cambios.find((x) => x.campo === "padre");
    lineas.push({
      etiqueta: "en",
      valor: p ? valorVM(p.despues, g) : { tipo: "texto", texto: "raíz" },
    });
  }
  if (e.razon) lineas.push({ etiqueta: "razón:", valor: { tipo: "texto", texto: e.razon } });
  if (e.cascadaDesde)
    lineas.push({
      etiqueta: "en cascada desde",
      nodo: e.cascadaDesde,
      valor: { tipo: "texto", texto: e.cascadaDesde },
    });
  return {
    clave: `${e.seq}`,
    op: e.op,
    titulo: `v${e.version} · ${ETIQUETA_OP[e.op]}`,
    fecha: fecha(e.fecha),
    changeset: e.changeset,
    autor: e.autor,
    motivo: e.motivo,
    motivoPartes: {
      parrafos: e.motivo.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
      decisiones: e.decisiones.map((d) => ({
        pregunta: d.pregunta,
        textoPregunta: d.textoPregunta ?? "",
        desde: d.propuesta,
        opcion: d.opcion ? { letra: d.opcion.id, texto: d.opcion.texto } : null,
        nota: d.comentario,
        autor: d.autor,
      })),
    },
    fuente: e.fuente,
    origen: e.origen,
    lineas,
  };
}

/** El más reciente primero. */
export const historialVM = (eventos: EventoHistorial[], g: GrafoVista): EventoVM[] =>
  [...eventos].reverse().map((e) => eventoVM(e, g));
