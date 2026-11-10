<script setup lang="ts">
import type { LineaEventoVM } from "@/ui/types";
import ValorView from "./ValorView.vue";

// Una línea del detalle de un evento: «campo: antes → después», «en M-A» o «razón: …».
defineProps<{ linea: LineaEventoVM }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <div class="rg-field-change">
    <span class="rg-field-change__label">{{ linea.etiqueta }}</span
    >{{ " " }}
    <template v-if="linea.antes && linea.despues">
      <span class="rg-field-change__before"><ValorView :valor="linea.antes" @ir="emit('ir', $event)" /></span>
      →
      <span class="rg-field-change__after"><ValorView :valor="linea.despues" @ir="emit('ir', $event)" /></span>
    </template>
    <button v-else-if="linea.nodo" type="button" class="rg-link" @click="emit('ir', linea.nodo)">
      {{ linea.nodo }}
    </button>
    <ValorView v-else-if="linea.valor" :valor="linea.valor" @ir="emit('ir', $event)" />
  </div>
</template>
