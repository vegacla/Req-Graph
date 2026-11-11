import { computed, reactive, ref, watch } from "vue";
import { api } from "@/api/endpoints";
import type { EventoHistorial } from "@/api/types";
import { estadoDiff, ruta } from "@/domain/graph";
import { detalleVM } from "@/viewmodels/detail";
import { historialVM } from "@/viewmodels/history";
import { useGraph } from "./graph";
import { usePreferences } from "./preferences";

const hist = reactive({
  eventos: [] as EventoHistorial[],
  cargando: false,
  error: null as string | null,
});
/** Sube cada vez que algo pide llevar la vista al nodo seleccionado (el grafo lo centra, el árbol lo desplaza). */
export const pedidoCentrado = ref({ id: null as string | null, n: 0 });
let version = 0;

async function cargarHistorial(id: string | null): Promise<void> {
  const mia = ++version;
  if (!id) {
    hist.eventos = [];
    hist.error = null;
    return;
  }
  hist.cargando = true;
  try {
    const e = await api.historial(id);
    if (mia !== version) return;
    hist.eventos = e;
    hist.error = null;
  } catch (err) {
    if (mia === version) hist.error = (err as Error).message;
  } finally {
    if (mia === version) hist.cargando = false;
  }
}

export function useSelection() {
  const { prefs } = usePreferences();
  const graph = useGraph();
  return {
    historial: hist,
    detalle: computed(() => (prefs.sel ? detalleVM(graph.grafo.value, prefs.sel, prefs.elim, (id) => graph.estado.datos?.fuentes.find((f) => f.id === id)?.ruta ?? `fuente ${id}`) : null)),
    eventos: computed(() => historialVM(hist.eventos, graph.grafo.value)),
    /** Selecciona un nodo, abre sus ancestros y, si estaba eliminado, activa «eliminados». */
    seleccionar(id: string, centrar = true): void {
      const g = graph.grafo.value;
      if (!g.nodos.has(id)) return;
      prefs.sel = id;
      prefs.verProp = false;
      for (const a of ruta(g, id)) prefs.colapsados.delete(a.id);
      const n = g.nodos.get(id)!;
      if (n.eliminado && !prefs.elim && estadoDiff(g, id) !== "eliminado") prefs.elim = true;
      if (centrar) pedidoCentrado.value = { id, n: pedidoCentrado.value.n + 1 };
    },
    /** El historial se vuelve a pedir cuando cambia el nodo o cuando llegan cambios a la base. */
    observar() {
      return watch(
        () => [prefs.sel, graph.estado.seq] as const,
        ([id]) => void cargarHistorial(id),
        { immediate: true },
      );
    },
  };
}
