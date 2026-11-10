<script setup lang="ts">
import type { DetalleVM } from "@/ui/types";
import Chip from "@/components/ui/Chip.vue";
import NodeRef from "./NodeRef.vue";

defineProps<{ contiene: NonNullable<DetalleVM["contiene"]> }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <section class="rg-detail-section">
    <h4 class="rg-detail-section__title">{{ contiene.titulo }}</h4>
    <ul v-if="contiene.items.length" class="rg-detail-section__list">
      <li v-for="h in contiene.items" :key="h.id" :class="{ 'rg-children__item--deleted': h.eliminado }">
        <NodeRef :id="h.id" :titulo="h.titulo" @ir="emit('ir', $event)" />
        <Chip v-if="h.estadoChip">{{ h.estadoChip }}</Chip>
        <Chip v-if="h.eliminado" tono="peligro">eliminado</Chip>
      </li>
    </ul>
    <p v-else class="rg-detail-section__empty">Sin hijos.</p>
  </section>
</template>
