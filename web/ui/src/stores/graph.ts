import { computed, reactive, shallowRef, watch } from "vue";
import { api } from "@/api/endpoints";
import type { Estado } from "@/api/types";
import { construirGrafo, grafoVacio, resumenGrafo, type GrafoVista } from "@/domain/graph";
import { momentoExiste, opcionesMomento, resumenTexto } from "@/viewmodels/header";
import { usePreferences } from "./preferences";

const estado = reactive({
  datos: null as Estado | null,
  seq: -1,
  etiquetaMomento: "actual",
  pulso: 0, // sube cada vez que llegan cambios en vivo (no en la primera carga)
  error: null as string | null,
  cargando: false,
});
const grafo = shallowRef<GrafoVista>(grafoVacio());
let version = 0; // descarta respuestas de pedidos viejos

async function recargar(): Promise<void> {
  const { prefs } = usePreferences();
  const mia = ++version;
  estado.cargando = true;
  try {
    const g = await api.grafo(prefs.at, prefs.since);
    if (mia !== version) return;
    grafo.value = construirGrafo(g.nodos, g.diff);
    estado.etiquetaMomento = g.momento.etiqueta;
    estado.error = null;
  } catch (e) {
    if (mia === version) estado.error = (e as Error).message;
  } finally {
    if (mia === version) estado.cargando = false;
  }
}

export function useGraph() {
  const { prefs } = usePreferences();
  const opciones = computed(() => (estado.datos ? opcionesMomento(estado.datos) : []));
  return {
    estado,
    grafo,
    opciones,
    resumen: computed(() => resumenTexto(resumenGrafo([...grafo.value.nodos.values()]), estado.etiquetaMomento)),
    recargar,
    /**
     * Una ronda del sondeo: pide el estado y, si cambió la base, el grafo. Devuelve el estado para que otros
     * stores (propuestas) decidan si refrescarse.
     */
    async sondear(): Promise<Estado> {
      const e = await api.estado();
      const primera = estado.seq === -1;
      estado.datos = e;
      // un momento guardado que ya no existe (baseline o changeset) vuelve a «Actual»
      const ops = opcionesMomento(e);
      if (!momentoExiste(ops, prefs.at)) prefs.at = "";
      if (!momentoExiste(ops, prefs.since)) prefs.since = "";
      if (e.ultimoSeq !== estado.seq) {
        estado.seq = e.ultimoSeq;
        await recargar();
        if (!primera) estado.pulso++;
      }
      return e;
    },
    /** Cambiar «Ver» o «Comparar con» vuelve a pedir el grafo. */
    observarMomento() {
      return watch(
        () => [prefs.at, prefs.since],
        () => {
          if (estado.seq !== -1) void recargar();
        },
      );
    },
  };
}
