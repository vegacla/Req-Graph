// Preferencias de visualización. Se guardan en localStorage con las mismas claves del visor anterior:
//  · generales (valen para todo): vista, eliminados, avisos crudos;
//  · por proyecto: momento, comparación, nodo seleccionado, ramas cerradas y si el panel de propuestas estaba abierto.
// Lo que venga en la URL manda sobre lo guardado, para que un enlace compartido se vea igual.

import { reactive, watch } from "vue";
import { almacen as almacenReal } from "./storage";

export interface Entorno {
  ref: string; // «cliente/proyecto» o ""
  search: string; // location.search
  escribirUrl: (query: string) => void;
  almacen: { get(k: string): string | null; set(k: string, v: string): void };
}

export interface Preferencias {
  vista: "arbol" | "grafo";
  elim: boolean;
  crudo: boolean;
  at: string;
  since: string;
  sel: string | null;
  verProp: boolean;
  colapsados: Set<string>;
}

export function entornoNavegador(ref: string): Entorno {
  return {
    ref,
    search: location.search,
    escribirUrl: (q) => history.replaceState(null, "", "?" + q),
    almacen: almacenReal,
  };
}

function listaGuardada(texto: string | null): string[] {
  try {
    const v = JSON.parse(texto || "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function crearPreferencias(entorno: Entorno) {
  const { almacen } = entorno;
  const params = new URLSearchParams(entorno.search);
  const p = (k: string) => `p.${entorno.ref}.${k}`;

  const prefs: Preferencias = reactive({
    vista: params.get("vista") || (almacen.get("vista") === "grafo" ? "grafo" : "arbol"),
    elim: params.has("elim") ? params.get("elim") === "1" : almacen.get("elim") === "1",
    crudo: almacen.get("crudo") === "1",
    at: params.has("at") ? params.get("at")! : (almacen.get(p("at")) ?? ""),
    since: params.has("since") ? params.get("since")! : (almacen.get(p("since")) ?? ""),
    sel: params.get("sel") || almacen.get(p("sel")) || null,
    verProp: almacen.get(p("verProp")) === "1",
    colapsados: new Set(listaGuardada(almacen.get(p("colapsados")))),
  }) as Preferencias;
  if (prefs.vista !== "grafo") prefs.vista = "arbol";

  function persistir(): void {
    almacen.set("vista", prefs.vista);
    almacen.set("elim", prefs.elim ? "1" : "0");
    almacen.set("crudo", prefs.crudo ? "1" : "0");
    almacen.set(p("at"), prefs.at);
    almacen.set(p("since"), prefs.since);
    almacen.set(p("sel"), prefs.sel ?? "");
    almacen.set(p("verProp"), prefs.verProp ? "1" : "0");
    almacen.set(p("colapsados"), JSON.stringify([...prefs.colapsados]));
    const q = new URLSearchParams();
    if (prefs.at) q.set("at", prefs.at);
    if (prefs.since) q.set("since", prefs.since);
    if (prefs.sel) q.set("sel", prefs.sel);
    if (prefs.vista !== "arbol") q.set("vista", prefs.vista);
    if (prefs.elim) q.set("elim", "1");
    entorno.escribirUrl(q.toString());
  }

  watch(
    () => [
      prefs.vista,
      prefs.elim,
      prefs.crudo,
      prefs.at,
      prefs.since,
      prefs.sel,
      prefs.verProp,
      [...prefs.colapsados].join(","),
    ],
    persistir,
    {
      flush: "sync",
    },
  );

  return {
    prefs,
    persistir,
    alternarPlegado(id: string) {
      if (prefs.colapsados.has(id)) prefs.colapsados.delete(id);
      else prefs.colapsados.add(id);
    },
  };
}

let singleton: ReturnType<typeof crearPreferencias> | null = null;

/** Las del navegador, creadas la primera vez que se piden (con el proyecto de la URL). */
export function usePreferences(ref?: string) {
  singleton ??= crearPreferencias(entornoNavegador(ref ?? ""));
  return singleton;
}

/** Solo para los tests y para volver a empezar. */
export function reiniciarPreferencias(entorno?: Entorno) {
  singleton = entorno ? crearPreferencias(entorno) : null;
  return singleton;
}
