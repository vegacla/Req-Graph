<script setup lang="ts">
import type { ItemVM } from "@/ui/types";
import ItemLink from "./ItemLink.vue";

defineProps<{ items: ItemVM[] }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <div v-if="items.length" class="rg-affected">
    <span class="rg-affected__label">Ítems afectados:</span>
    <ItemLink v-for="it in items" :key="it.id" :item="it" @ir="emit('ir', $event)" />
  </div>
</template>
