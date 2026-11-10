<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { aplanarFilas, teclaEnArbol } from "@/ui/arbol";
import { TEXTOS } from "@/ui/labels";
import type { FilaArbol } from "@/ui/types";
import EmptyState from "@/components/ui/EmptyState.vue";
import DiffLegend from "./DiffLegend.vue";
import TreeNode from "./TreeNode.vue";

// Árbol de módulos y tareas. Teclado (patrón WAI-ARIA): flechas arriba y abajo mueven el foco, derecha e izquierda
// abren, cierran o suben, Inicio y Fin saltan, y Enter selecciona. El foco itinerante deja una sola fila en el orden de tabulación.
const props = defineProps<{
  filas: FilaArbol[];
  vacio: boolean;
  desde: string | null;
  /** Cada vez que `n` sube, la fila `id` se lleva a la vista (búsqueda, enlaces del detalle). */
  mostrar: { id: string | null; n: number };
}>();
const emit = defineEmits<{ seleccionar: [id: string]; alternar: [id: string] }>();

const raiz = ref<HTMLElement | null>(null);
const focoId = ref<string | null>(null);
const plana = computed(() => aplanarFilas(props.filas));

/** La fila que entra en el orden de tabulación: la que tiene el foco, si no la seleccionada y si no la primera. */
const tabulable = computed(() => {
  const ids = new Set(plana.value.map((f) => f.id));
  if (focoId.value && ids.has(focoId.value)) return focoId.value;
  return plana.value.find((f) => f.seleccionado)?.id ?? plana.value[0]?.id ?? null;
});

const fila = (id: string) => raiz.value?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);

watch(
  () => props.mostrar.n,
  async () => {
    if (!props.mostrar.id) return;
    await nextTick();
    fila(props.mostrar.id)?.scrollIntoView?.({ block: "nearest" });
  },
);

function teclear(e: KeyboardEvent) {
  const actual = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;
  if (!actual) return;
  const destino = teclaEnArbol(plana.value, actual, e.key);
  if (!destino) return;
  e.preventDefault();
  if (destino.tipo === "foco") {
    focoId.value = destino.id;
    void nextTick(() => fila(destino.id)?.focus());
  } else if (destino.tipo === "alternar") emit("alternar", destino.id);
  else emit("seleccionar", destino.id);
}
</script>

<template>
  <div class="rg-tree">
    <DiffLegend :desde="desde" />
    <EmptyState v-if="vacio">
      {{ TEXTOS.grafoVacio }}<br /><br />Crea nodos con <code>req apply</code> (ver <code>req help apply</code>).
    </EmptyState>
    <ul v-else ref="raiz" class="rg-tree__root" role="tree" aria-label="Módulos y tareas" @keydown="teclear">
      <TreeNode
        v-for="f in filas"
        :key="f.id"
        :fila="f"
        :nivel="1"
        :tabulable="tabulable"
        @seleccionar="emit('seleccionar', $event)"
        @alternar="emit('alternar', $event)"
        @foco="focoId = $event"
      />
    </ul>
  </div>
</template>
