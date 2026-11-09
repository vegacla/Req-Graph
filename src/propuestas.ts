// Propuestas: changesets que el agente deja listos para que una persona los revise antes de aplicarlos.
//
//   imports/propuestas/P-0001-<nombre>.json              pendientes
//   imports/propuestas/procesadas/P-0001-<nombre>.json   aplicadas o rechazadas (se conservan)

import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { aplicar, type Resultado } from "./aplicar.ts";
import type { Store } from "./db.ts";
import { archivarChangeset, nombreSeguro } from "./workspace.ts";

export const PROPUESTAS = "propuestas";

export type EstadoPropuesta = "pendiente" | "aplicada" | "rechazada";

export interface Propuesta {
  id: string; // P-0001
  estado: EstadoPropuesta;
  creada: string;
  baseChangeset: number; // último changeset del grafo cuando se propuso
  changeset: Record<string, any>;
  resolucion?: { fecha: string; por: string | null; changeset?: number; razon?: string };
  archivo: string; // ruta absoluta (no se guarda en el JSON)
}

const dirPendientes = (proy: string) => join(proy, "imports", PROPUESTAS);
const dirProcesadas = (proy: string) => join(dirPendientes(proy), "procesadas");

function leerDir(dir: string): Propuesta[] {
  if (!existsSync(dir)) return [];
  const out: Propuesta[] = [];
  for (const f of readdirSync(dir)) {
    if (!/^P-\d+.*\.json$/.test(f)) continue;
    try {
      out.push({ ...JSON.parse(readFileSync(join(dir, f), "utf8").replace(/^﻿/, "")), archivo: join(dir, f) });
    } catch {
      // archivo ilegible: se ignora
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export const pendientes = (proy: string) => leerDir(dirPendientes(proy));
export const procesadas = (proy: string) => leerDir(dirProcesadas(proy));

/** Busca por "P-0001", "p-1" o "1", entre pendientes y procesadas. */
export function buscarPropuesta(proy: string, ref: string): Propuesta | null {
  const n = Number(/^(?:p-?)?0*(\d+)$/i.exec(ref.trim())?.[1]);
  if (!n) return null;
  return [...pendientes(proy), ...procesadas(proy)].find((p) => Number(p.id.slice(2)) === n) ?? null;
}

function siguienteId(proy: string): string {
  const max = Math.max(0, ...[...pendientes(proy), ...procesadas(proy)].map((p) => Number(p.id.slice(2))));
  return `P-${String(max + 1).padStart(4, "0")}`;
}

function guardar(p: Propuesta, destinoDir: string, anterior?: string) {
  mkdirSync(destinoDir, { recursive: true });
  const { archivo, ...datos } = p;
  const nombre = anterior ?? `${p.id}-${nombreSeguro(String(p.changeset.motivo ?? "propuesta").normalize("NFD").replace(/[̀-ͯ]/g, "")).toLowerCase().slice(0, 40)}.json`;
  const ruta = join(destinoDir, nombre);
  writeFileSync(ruta, JSON.stringify(datos, null, 2) + "\n", "utf8");
  return ruta;
}

/** Valida con dry-run y, si no hay errores, deja la propuesta pendiente. */
export function crearPropuesta(
  store: Store,
  proy: string,
  input: any,
  autor?: string,
): { ok: true; propuesta: Propuesta; resultado: Resultado } | { ok: false; resultado: Resultado } {
  const resultado = aplicar(store, input, { dryRun: true, autor });
  if (!resultado.ok) return { ok: false, resultado };
  const p: Propuesta = {
    id: siguienteId(proy),
    estado: "pendiente",
    creada: new Date().toISOString(),
    baseChangeset: store.ultimoChangeset(),
    changeset: autor && !input.autor ? { ...input, autor } : input,
    archivo: "",
  };
  p.archivo = guardar(p, dirPendientes(proy));
  return { ok: true, propuesta: p, resultado };
}

/** Resultado de validar la propuesta contra el grafo actual (sin escribir). */
export const revisar = (store: Store, p: Propuesta): Resultado => aplicar(store, p.changeset, { dryRun: true });

export const desactualizada = (store: Store, p: Propuesta) => p.estado === "pendiente" && p.baseChangeset !== store.ultimoChangeset();

/** Aplica la propuesta: valida de nuevo, escribe, archiva el changeset y mueve la propuesta a procesadas/. */
export function aprobarPropuesta(
  store: Store,
  proy: string,
  p: Propuesta,
  por: string | null,
): { resultado: Resultado; archivo: string | null } {
  const resultado = aplicar(store, p.changeset);
  if (!resultado.ok || !resultado.changeset) return { resultado, archivo: null };
  const archivo = archivarChangeset(proy, resultado.changeset, p.changeset);
  cerrar(proy, p, { estado: "aplicada", resolucion: { fecha: new Date().toISOString(), por, changeset: resultado.changeset } });
  return { resultado, archivo };
}

export function rechazarPropuesta(proy: string, p: Propuesta, razon: string, por: string | null) {
  cerrar(proy, p, { estado: "rechazada", resolucion: { fecha: new Date().toISOString(), por, razon } });
}

function cerrar(proy: string, p: Propuesta, cambios: Pick<Propuesta, "estado" | "resolucion">) {
  const nombre = p.archivo.split(/[\\/]/).pop()!;
  const nueva = { ...p, ...cambios };
  guardar(nueva, dirProcesadas(proy), nombre);
  unlinkSync(p.archivo);
}
