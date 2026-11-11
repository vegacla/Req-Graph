// Resumen de un proyecto del workspace, de solo lectura (no modifica la base).

import { existsSync } from "node:fs";
import { Proyecto } from "./proyecto.ts";
import type { InfoProyecto, ResumenProyecto } from "../workspace/workspace.ts";

export function resumenProyecto(info: InfoProyecto): ResumenProyecto {
  const vacio = { modulos: 0, tareas: 0, eliminados: 0, changesets: 0, ultimoCambio: null as string | null };
  if (!existsSync(info.db)) return { ...info, ...vacio };
  let p: Proyecto | null = null;
  try {
    p = Proyecto.soloLectura(info.db);
    const { grafo } = p.grafoEn();
    const vivos = grafo.vivos();
    const cs = p.changesets();
    const modulos = vivos.filter((n) => n.tipo === "modulo").length;
    return {
      ...info,
      modulos,
      tareas: vivos.length - modulos,
      eliminados: grafo.nodos.size - vivos.length,
      changesets: cs.length,
      ultimoCambio: cs.reduce<string | null>((m, c) => (m === null || c.fecha > m ? c.fecha : m), null),
    };
  } catch {
    return { ...info, ...vacio };
  } finally {
    p?.close();
  }
}
