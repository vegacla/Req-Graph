// Referencias: partes citadas de un archivo normalizado (líneas y texto original). Append-only; se definen una vez y
// los nodos y los textos las nombran por su id.

import { reemplazar } from "../dominio/enlaces.ts";
import type { ReferenciaPlan, ReferenciaVista } from "../dominio/modelo.ts";
import type { Store } from "./store.ts";

/** Guarda las referencias de un changeset (o reutiliza las que ya existen) y devuelve alias → id. */
export function asegurarReferencias(store: Store, refs: ReferenciaPlan[], fecha: string): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const r of refs) {
    const existente = store.db
      .query("SELECT id FROM referencias WHERE fuente = ? AND ref = ? AND desde = ? AND hasta = ? AND IFNULL(celda, 0) = IFNULL(?, 0)")
      .get(r.fuente, r.ref, r.desde, r.hasta, r.celda) as { id: number } | null;
    const id =
      existente?.id ??
      (store.db
        .query("INSERT INTO referencias (fuente, ref, desde, hasta, celda, cita, fecha) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
        .get(r.fuente, r.ref, r.desde, r.hasta, r.celda, r.cita, fecha) as { id: number }).id;
    mapa.set(r.alias, id);
  }
  return mapa;
}

export function referencias(store: Store): ReferenciaVista[] {
  return store.db.query("SELECT r.*, f.ruta FROM referencias r JOIN fuentes f ON f.id = r.fuente ORDER BY r.id").all() as ReferenciaVista[];
}

/** Cambia en un texto guardado las marcas `@alias` por el id de la referencia. */
export const conIds = (texto: string, mapa: Map<string, number>): string => reemplazar(texto, (c) => (c.startsWith("@") ? (mapa.get(c.slice(1)) ?? null) : null));

/** Lo mismo para los alias `@alias` de la lista de fuentes de un nodo (en los datos de un evento). */
export function datosConIds(datos: Record<string, unknown>, mapa: Map<string, number>): Record<string, unknown> {
  if (!Array.isArray(datos.fuentes)) return datos;
  return { ...datos, fuentes: (datos.fuentes as string[]).map((a) => mapa.get(a.replace(/^@/, "")) ?? a) };
}
