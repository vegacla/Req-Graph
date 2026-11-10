<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useGraphViewport } from "@/composables/useGraphViewport";
import { TEXTOS } from "@/ui/labels";
import type { GrafoVM } from "@/ui/types";
import EmptyState from "@/components/ui/EmptyState.vue";
import DiffLegend from "./DiffLegend.vue";
import GraphEdge from "./GraphEdge.vue";
import GraphNode from "./GraphNode.vue";
import ZoomControls from "./ZoomControls.vue";

// Grafo en forma de árbol horizontal sobre SVG. La rueda hace zoom, arrastrar desplaza y los botones acercan,
// alejan y encajan. Se encaja solo al aparecer; después se respeta el zoom del usuario.
const props = defineProps<{
  grafo: GrafoVM;
  desde: string | null;
  /** Cada vez que `n` sube, la caja `id` se centra (búsqueda, enlaces del detalle). */
  mostrar: { id: string | null; n: number };
}>();
const emit = defineEmits<{ seleccionar: [id: string]; alternar: [id: string] }>();

const lienzo = ref<HTMLElement | null>(null);
const vp = useGraphViewport(lienzo, () => ({ ancho: props.grafo.ancho, alto: props.grafo.alto }));

const vacio = computed(() => props.grafo.cajas.length === 0);
const tabulable = computed(() => props.grafo.cajas.find((c) => c.seleccionado)?.id ?? props.grafo.cajas[0]?.id ?? null);

onMounted(async () => {
  await nextTick();
  vp.encajar();
});

// el primer grafo que llega después de montar también se encaja
watch(vacio, async (ahoraVacio, estabaVacio) => {
  if (estabaVacio && !ahoraVacio) {
    await nextTick();
    vp.encajar();
  }
});

watch(
  () => props.mostrar.n,
  async () => {
    if (!props.mostrar.id) return;
    await nextTick();
    const c = props.grafo.cajas.find((x) => x.id === props.mostrar.id);
    if (c) vp.centrar(c);
  },
);
</script>

<template>
  <div class="rg-graph">
    <DiffLegend :desde="desde" />
    <EmptyState v-if="vacio">
      {{ TEXTOS.grafoVacio }}<br /><br />Crea nodos con <code>req apply</code> (ver <code>req help apply</code>).
    </EmptyState>
    <div v-else ref="lienzo" :class="['rg-graph__canvas', { 'rg-graph__canvas--dragging': vp.arrastrando.value }]">
      <svg
        class="rg-graph__svg"
        role="group"
        aria-label="Grafo de módulos y tareas"
        @pointerdown="vp.empezar"
        @pointermove="vp.mover"
        @pointerup="vp.terminar"
        @pointercancel="vp.terminar"
        @wheel.prevent="vp.rueda"
      >
        <g :transform="vp.transform.value">
          <GraphEdge v-for="a in grafo.aristas" :key="a.id" :arista="a" />
          <GraphNode
            v-for="c in grafo.cajas"
            :key="c.id"
            :caja="c"
            :ancho="grafo.cajaAncho"
            :alto="grafo.cajaAlto"
            :tabulable="tabulable === c.id"
            @seleccionar="emit('seleccionar', $event)"
            @alternar="emit('alternar', $event)"
          />
        </g>
      </svg>
      <ZoomControls @acercar="vp.acercar" @alejar="vp.alejar" @ajustar="vp.encajar" />
    </div>
  </div>
</template>
