import type { Nota } from "@/api/types";
import type { NotaVM } from "@/ui/types";

/** La nota de un changeset o propuesta, lista para mostrar; null si no trae nada. */
export function notaVM(n: Nota | null | undefined): NotaVM | null {
  if (!n || (!n.resumen && !n.criterios.length && !n.pendientes.length)) return null;
  return { resumen: n.resumen ?? null, criterios: n.criterios, pendientes: n.pendientes };
}
