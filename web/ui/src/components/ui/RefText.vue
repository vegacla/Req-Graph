<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { REFS, segmentar } from "@/ui/refs";
import Tooltip from "./Tooltip.vue";

// Un texto en el que las partes de un archivo que se nombran («13.20») son enlaces. Al pasar el mouse o enfocarlos
// muestran el texto original; un clic lleva al requerimiento que lo cita. El servidor marca cada referencia en el texto.
const props = defineProps<{ texto: string }>();
const contexto = inject(REFS, null);

const segmentos = computed(() => (contexto ? segmentar(props.texto, contexto.indice.value) : [{ texto: props.texto }]));
const abierto = ref<number | null>(null);
const ancla = ref<HTMLElement | null>(null);
const idTooltip = `ref-${Math.random().toString(36).slice(2, 8)}`;

function mostrar(i: number, e: Event) {
  abierto.value = i;
  ancla.value = e.currentTarget as HTMLElement;
}
const ocultar = () => (abierto.value = null);
const actual = computed(() => {
  const s = abierto.value === null ? null : segmentos.value[abierto.value];
  return s && "entrada" in s ? s.entrada : null;
});
</script>

<template>
  <span class="rg-reftext">
    <template v-for="(s, i) in segmentos" :key="i">
      <button
        v-if="'entrada' in s"
        type="button"
        class="rg-link rg-ref"
        :aria-describedby="abierto === i ? idTooltip : undefined"
        @mouseenter="mostrar(i, $event)"
        @mouseleave="ocultar"
        @focus="mostrar(i, $event)"
        @blur="ocultar"
        @click="s.entrada.nodos[0] && contexto?.ir(s.entrada.nodos[0].id)"
      >
        {{ s.entrada.ref }}
      </button>
      <template v-else>{{ s.texto }}</template>
    </template>
    <Tooltip :visible="!!actual" :ancla="ancla" :id="idTooltip">
      <template v-if="actual">
        <div class="rg-ref__entry">
          <strong class="rg-ref__source">{{ actual.ref }} · {{ actual.ruta }}:{{ actual.desde === actual.hasta ? actual.desde : `${actual.desde}-${actual.hasta}` }}</strong>
          <blockquote class="rg-ref__quote">{{ actual.cita }}</blockquote>
          <div v-for="n in actual.nodos" :key="n.id" class="rg-ref__node">{{ n.id }} · {{ n.titulo }}</div>
        </div>
      </template>
    </Tooltip>
  </span>
</template>
