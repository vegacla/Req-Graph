// Zoom, desplazamiento y encuadre del grafo. La matemática vive en domain/layout.ts; aquí se conecta con los eventos
// del puntero y con las medidas del contenedor.

import { computed, ref, type Ref } from "vue";
import { ajustar, centrarEn, escalarEn, factorRueda, zoomInicial, ZOOM, type Zoom } from "@/domain/layout";

export interface Medidas {
  ancho: number;
  alto: number;
}

export function useGraphViewport(contenedor: Ref<HTMLElement | null>, medidas: () => Medidas) {
  const zoom = ref<Zoom>(zoomInicial());
  const arrastrando = ref(false);
  let origen: { x: number; y: number; zx: number; zy: number } | null = null;

  const area = () => ({ W: contenedor.value?.clientWidth ?? 0, H: contenedor.value?.clientHeight ?? 0 });

  /** Encaja todo el grafo en el área visible. Devuelve false si todavía no hay medidas. */
  function encajar(): boolean {
    const { W, H } = area();
    const m = medidas();
    if (!W || !H || !m.ancho || !m.alto) return false;
    zoom.value = ajustar(m, W, H);
    return true;
  }

  function centrar(p: { x: number; y: number }): void {
    const { W, H } = area();
    if (W && H) zoom.value = centrarEn(zoom.value, p, W, H);
  }

  /** Botones de acercar y alejar: escalan alrededor del centro del área. */
  function escalar(factor: number): void {
    const { W, H } = area();
    zoom.value = escalarEn(zoom.value, factor, W / 2, H / 2);
  }

  function empezar(e: PointerEvent): void {
    // arrastrar un nodo o un botón de plegado no desplaza el lienzo
    if ((e.target as Element).closest("[data-no-pan]")) return;
    origen = { x: e.clientX, y: e.clientY, zx: zoom.value.x, zy: zoom.value.y };
    arrastrando.value = true;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  }
  function mover(e: PointerEvent): void {
    if (!origen) return;
    zoom.value = { ...zoom.value, x: origen.zx + e.clientX - origen.x, y: origen.zy + e.clientY - origen.y };
  }
  function terminar(): void {
    origen = null;
    arrastrando.value = false;
  }

  /** La rueda escala alrededor del puntero. */
  function rueda(e: WheelEvent): void {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    zoom.value = escalarEn(zoom.value, factorRueda(e.deltaY), e.clientX - r.left, e.clientY - r.top);
  }

  return {
    zoom,
    arrastrando,
    transform: computed(() => `translate(${zoom.value.x},${zoom.value.y}) scale(${zoom.value.k})`),
    encajar,
    centrar,
    acercar: () => escalar(ZOOM.paso),
    alejar: () => escalar(1 / ZOOM.paso),
    empezar,
    mover,
    terminar,
    rueda,
  };
}
