import type { Estado, ResultadoBusqueda, ResumenProyecto } from "@/api/types";
import type { OpcionMomento, ProyectoOpcion, ResultadoBusquedaVM } from "@/ui/types";

/** Opciones de los selectores «Ver» y «Comparar con»: primero los baselines, luego los changesets del más nuevo al más antiguo. */
export function opcionesMomento(e: Pick<Estado, "baselines" | "changesets">): OpcionMomento[] {
  return [
    ...e.baselines.map((b) => ({
      valor: b.nombre,
      etiqueta: `⚑ ${b.nombre} (#${b.changeset})`,
      grupo: "baselines" as const,
    })),
    ...[...e.changesets].reverse().map((c) => ({
      valor: `cs:${c.id}`,
      etiqueta: `#${c.id} · ${c.motivo.slice(0, 48)}${c.motivo.length > 48 ? "…" : ""}`,
      grupo: "changesets" as const,
    })),
  ];
}

export const momentoExiste = (opciones: OpcionMomento[], valor: string) =>
  valor === "" || opciones.some((o) => o.valor === valor);

export const etiquetaMomento = (opciones: OpcionMomento[], valor: string): string =>
  opciones.find((o) => o.valor === valor)?.etiqueta ?? valor;

export function resumenTexto(
  r: { modulos: number; tareas: number; eliminados: number },
  etiquetaMomentoGrafo: string,
): string {
  return (
    `${r.modulos} módulos · ${r.tareas} tareas · ${r.eliminados} eliminados` +
    (etiquetaMomentoGrafo !== "actual" ? ` · ${etiquetaMomentoGrafo}` : "")
  );
}

export const proyectoOpciones = (ps: ResumenProyecto[]): ProyectoOpcion[] =>
  ps.map((p) => ({ ref: p.ref, etiqueta: `${p.clienteNombre} · ${p.nombre}` }));

export const resultadosVM = (rs: ResultadoBusqueda[]): ResultadoBusquedaVM[] =>
  rs.map((r) => ({
    id: r.id,
    titulo: r.titulo,
    eliminado: r.eliminado,
    ruta: r.ruta.join(" › ") || "raíz",
  }));
