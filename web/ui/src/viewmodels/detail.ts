import type { Referencia } from "@/api/types";
import { fecha } from "@/domain/format";
import { ruta, type GrafoVista } from "@/domain/graph";
import { ETIQUETA_DIFF } from "@/ui/labels";
import type { DetalleVM } from "@/ui/types";
import { chipEstado } from "./tree";

/** Todo lo que el panel de detalle muestra de un nodo, o null si el nodo no existe en este momento del grafo. */
export function detalleVM(g: GrafoVista, id: string, mostrarEliminados: boolean, referencia: (id: number) => Referencia | undefined = () => undefined): DetalleVM | null {
  const n = g.nodos.get(id);
  if (!n) return null;

  let avisoCambio: string | null = null;
  const d = g.diff.get(id);
  if (d) {
    const partes: string[] = [];
    if (d.tipo !== "modificado") partes.push(ETIQUETA_DIFF[d.tipo]);
    if (d.movido) partes.push(`movido desde ${g.nodos.get(d.movido.desde ?? "")?.titulo || d.movido.desde || "raíz"}`);
    for (const c of d.campos) partes.push(`${c.campo} cambió`);
    avisoCambio = `Desde la comparación: ${partes.join(" · ")}`;
  }

  let contiene: DetalleVM["contiene"] = null;
  if (n.tipo === "modulo") {
    const hijos = g.hijos.get(n.id) ?? [];
    const vivos = hijos.filter((h) => !h.eliminado);
    const eliminados = hijos.length - vivos.length;
    contiene = {
      titulo: `Contiene (${vivos.length}${eliminados ? ` + ${eliminados} eliminados` : ""})`,
      items: hijos
        .filter((h) => !h.eliminado || mostrarEliminados)
        .map((h) => ({
          id: h.id,
          titulo: h.titulo,
          eliminado: h.eliminado,
          estadoChip: chipEstado(h),
        })),
    };
  }

  return {
    id: n.id,
    tipo: n.tipo,
    version: n.version,
    estado: n.estado,
    titulo: n.titulo,
    eliminado: n.eliminado,
    migas: ruta(g, id).map((x) => ({ id: x.id, titulo: x.titulo })),
    avisoEliminado: n.eliminado
      ? `Eliminado el ${fecha(n.modificado)} (changeset #${n.modificadoEn}). Se conserva con su historial.`
      : null,
    avisoCambio,
    descripcion: n.descripcion,
    criterios: n.criterios,
    etiquetas: n.etiquetas,
    atributos: Object.entries(n.atributos).map(([clave, valor]) => ({ clave, valor: String(valor) })),
    fuentes: n.fuentes.flatMap((id) => {
      const r = referencia(id);
      return r ? [{ ref: r.ref, ruta: `${r.ruta}:${r.desde === r.hasta ? r.desde : `${r.desde}-${r.hasta}`}`, cita: r.cita }] : [];
    }),
    contiene,
  };
}
