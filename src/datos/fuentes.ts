// Fuentes: los archivos de entrada (documentos, transcripciones, correos) y el JSON que entregó el agente, registrados
// con su hash para saber si cambiaron. Append-only: una fuente no se modifica.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Fuente, TipoFuente } from "../dominio/modelo.ts";
import type { Store } from "./store.ts";

export const sha256 = (datos: string | Uint8Array) => createHash("sha256").update(datos).digest("hex");

/** Carpeta del proyecto (la de la base); null si la base es en memoria. */
export const carpetaProyecto = (store: Store): string | null =>
  store.db.filename && store.db.filename !== ":memory:" ? dirname(resolve(store.db.filename)) : null;

export function fuentePorRuta(store: Store, ruta: string): Fuente | null {
  return (store.db.query("SELECT * FROM fuentes WHERE ruta = ?").get(ruta) as Fuente | null) ?? null;
}

/** Una fuente original (no normalizada ni propuesta) con ese contenido, si ya está registrada. */
export function originalPorHash(store: Store, sha: string): Fuente | null {
  return (store.db.query("SELECT * FROM fuentes WHERE sha256 = ? AND tipo NOT IN ('normalizado','propuesta') ORDER BY id LIMIT 1").get(sha) as Fuente | null) ?? null;
}

export function fuentes(store: Store): Fuente[] {
  return store.db.query("SELECT * FROM fuentes ORDER BY id").all() as Fuente[];
}

/** Registra un archivo (con su contenido, para calcular el hash) o devuelve el ya registrado con esa ruta. */
export function registrarFuente(
  store: Store,
  ruta: string,
  tipo: TipoFuente,
  contenido: string | Uint8Array,
  fecha = new Date().toISOString(),
  normalizacion: { de: number; herramienta: string } | null = null,
): Fuente {
  const previa = fuentePorRuta(store, ruta);
  if (previa) return previa;
  return store.db
    .query("INSERT INTO fuentes (ruta, tipo, sha256, bytes, fecha, normalizada_de, herramienta) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *")
    .get(ruta, tipo, sha256(contenido), typeof contenido === "string" ? Buffer.byteLength(contenido) : contenido.byteLength, fecha, normalizacion?.de ?? null, normalizacion?.herramienta ?? null) as Fuente;
}

/** El tipo de fuente que corresponde a una ruta dentro de `imports/`. */
export function tipoDeRuta(ruta: string): TipoFuente {
  if (/(^|\/)imports\/transcripciones\//.test(ruta)) return "transcripcion";
  if (/(^|\/)imports\/correos\//.test(ruta)) return "correo";
  if (/(^|\/)imports\/propuestas\//.test(ruta)) return "propuesta";
  if (/(^|\/)imports\/normalizados\//.test(ruta)) return "normalizado";
  return "documento";
}

/**
 * Id de la fuente que corresponde a una ruta (relativa al proyecto). Si ya está registrada, es esa. Si no, pero el
 * archivo existe dentro de la carpeta del proyecto, se registra ahora. Si no, null.
 */
export function resolverFuente(store: Store, ruta: string): number | null {
  const previa = fuentePorRuta(store, ruta);
  if (previa) return previa.id;
  const dir = carpetaProyecto(store);
  if (!dir || isAbsolute(ruta)) return null;
  const abs = resolve(dir, ruta);
  const rel = relative(dir, abs);
  if (rel.startsWith("..") || isAbsolute(rel) || !existsSync(abs) || !statSync(abs).isFile()) return null;
  return registrarFuente(store, ruta.replace(/\\/g, "/"), tipoDeRuta(ruta), readFileSync(abs)).id;
}

export const rutaAbsoluta = (store: Store, f: Fuente): string | null => {
  const dir = carpetaProyecto(store);
  return dir ? join(dir, f.ruta) : null;
};

/** Como `resolverFuente`, pero sin registrar nada: para un dry-run. Devuelve -1 si el archivo existe y aún no está registrado. */
export function existeFuente(store: Store, ruta: string): number | null {
  const previa = fuentePorRuta(store, ruta);
  if (previa) return previa.id;
  const dir = carpetaProyecto(store);
  if (!dir || isAbsolute(ruta)) return null;
  const abs = resolve(dir, ruta);
  const rel = relative(dir, abs);
  return !rel.startsWith("..") && !isAbsolute(rel) && existsSync(abs) && statSync(abs).isFile() ? -1 : null;
}
