// Avisos breves. Los de éxito e información se cierran solos (y se pausan con el mouse o el foco); los de error
// quedan hasta que se cierran. Hay un máximo de visibles y los mensajes idénticos seguidos se agrupan.

import { computed, reactive } from "vue";

export type TonoToast = "exito" | "info" | "peligro";

export interface Toast {
  id: number;
  tono: TonoToast;
  mensaje: string;
  repeticiones: number;
}

export const TOAST = { maxVisibles: 3, autocierreMs: 4000 };

interface Interno extends Toast {
  restante: number;
  desde: number | null; // instante en que arrancó el temporizador; null = pausado o sin autocierre
  timer: ReturnType<typeof setTimeout> | null;
}

const cola = reactive<Interno[]>([]);
let siguiente = 1;

const autocierra = (t: Interno) => t.tono !== "peligro";
const visibles = () => cola.slice(0, TOAST.maxVisibles);

function arrancar(t: Interno): void {
  if (!autocierra(t) || t.timer) return;
  t.desde = Date.now();
  t.timer = setTimeout(() => descartar(t.id), t.restante);
}

function detener(t: Interno): void {
  if (t.timer) clearTimeout(t.timer);
  if (t.desde !== null) t.restante = Math.max(0, t.restante - (Date.now() - t.desde));
  t.timer = null;
  t.desde = null;
}

/** Los que entran en la ventana de visibles arrancan su temporizador. */
function programar(): void {
  for (const t of visibles()) arrancar(t);
}

function agregar(tono: TonoToast, mensaje: string): number {
  const ultimo = cola[cola.length - 1];
  if (ultimo && ultimo.tono === tono && ultimo.mensaje === mensaje) {
    ultimo.repeticiones++;
    detener(ultimo);
    ultimo.restante = TOAST.autocierreMs;
    programar();
    return ultimo.id;
  }
  const t: Interno = {
    id: siguiente++,
    tono,
    mensaje,
    repeticiones: 1,
    restante: TOAST.autocierreMs,
    desde: null,
    timer: null,
  };
  cola.push(t);
  programar();
  return t.id;
}

export function descartar(id: number): void {
  const i = cola.findIndex((t) => t.id === id);
  if (i < 0) return;
  detener(cola[i]!);
  cola.splice(i, 1);
  programar();
}

export function useToasts() {
  return {
    visibles: computed<Toast[]>(() =>
      visibles().map(({ id, tono, mensaje, repeticiones }) => ({
        id,
        tono,
        mensaje,
        repeticiones,
      })),
    ),
    pendientes: computed(() => Math.max(0, cola.length - TOAST.maxVisibles)),
    exito: (mensaje: string) => agregar("exito", mensaje),
    info: (mensaje: string) => agregar("info", mensaje),
    error: (mensaje: string) => agregar("peligro", mensaje),
    descartar,
    pausar(id: number) {
      const t = cola.find((x) => x.id === id);
      if (t) detener(t);
    },
    reanudar(id: number) {
      const t = cola.find((x) => x.id === id);
      if (t) arrancar(t);
    },
    vaciar() {
      for (const t of cola.slice()) descartar(t.id);
    },
  };
}
