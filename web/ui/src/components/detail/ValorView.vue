<script setup lang="ts">
import type { ValorVM } from "@/ui/types";
import NodeRef from "./NodeRef.vue";

// Un valor de un cambio: vacío (∅), texto o una referencia a otro nodo.
defineProps<{ valor: ValorVM }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <span v-if="valor.tipo === 'vacio'" class="rg-value rg-value--empty">∅</span>
  <NodeRef v-else-if="valor.tipo === 'nodo'" :id="valor.id" :titulo="valor.titulo" @ir="emit('ir', $event)" />
  <span v-else class="rg-value">{{ valor.texto }}</span>
</template>
