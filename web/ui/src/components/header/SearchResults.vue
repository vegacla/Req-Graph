<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";
import type { ResultadoBusquedaVM } from "@/ui/types";
import Chip from "@/components/ui/Chip.vue";

defineProps<{ resultados: ResultadoBusquedaVM[]; activo: number }>();
const emit = defineEmits<{ elegir: [id: string] }>();
</script>

<template>
  <ul class="rg-results" role="listbox" aria-label="Resultados de la búsqueda">
    <li v-if="!resultados.length" class="rg-results__empty">{{ TEXTOS.sinResultados }}</li>
    <li
      v-for="(r, i) in resultados"
      :key="r.id"
      :class="[
        'rg-results__item',
        { 'rg-results__item--active': i === activo, 'rg-results__item--deleted': r.eliminado },
      ]"
      role="option"
      :aria-selected="i === activo"
      @click="emit('elegir', r.id)"
    >
      <span class="rg-results__id">{{ r.id }}</span>
      <span class="rg-results__title">{{ r.titulo }}</span>
      <Chip v-if="r.eliminado">eliminado</Chip>
      <div class="rg-results__path">{{ r.ruta }}</div>
    </li>
  </ul>
</template>
