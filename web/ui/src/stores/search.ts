import { reactive } from "vue";
import { api } from "@/api/endpoints";
import type { ResultadoBusquedaVM } from "@/ui/types";
import { resultadosVM } from "@/viewmodels/header";
import { usePreferences } from "./preferences";
import { useSelection } from "./selection";

export const RETARDO_BUSQUEDA_MS = 140;

const estado = reactive({
  texto: "",
  resultados: [] as ResultadoBusquedaVM[],
  activo: -1,
  abierto: false,
});
let timer: ReturnType<typeof setTimeout> | undefined;
let version = 0;

async function buscar(): Promise<void> {
  const t = estado.texto.trim();
  const mia = ++version;
  if (!t) {
    estado.resultados = [];
    estado.abierto = false;
    return;
  }
  try {
    const r = await api.buscar(t, usePreferences().prefs.at);
    if (mia !== version) return;
    estado.resultados = resultadosVM(r);
    estado.activo = estado.resultados.length ? 0 : -1;
    estado.abierto = true;
  } catch {
    if (mia === version) estado.abierto = false;
  }
}

export function useSearch() {
  return {
    estado,
    /** Se busca cuando el usuario deja de escribir un instante. */
    escribir(texto: string) {
      estado.texto = texto;
      clearTimeout(timer);
      timer = setTimeout(buscar, RETARDO_BUSQUEDA_MS);
    },
    abrir() {
      if (estado.resultados.length) estado.abierto = true;
    },
    cerrar() {
      estado.abierto = false;
    },
    mover(delta: -1 | 1) {
      estado.activo = Math.max(0, Math.min(estado.resultados.length - 1, estado.activo + delta));
    },
    /** Sin id elige el resultado activo (Enter). */
    elegir(id: string | null) {
      const elegido = id ?? estado.resultados[Math.max(0, estado.activo)]?.id;
      if (!elegido) return;
      estado.abierto = false;
      useSelection().seleccionar(elegido);
    },
  };
}
