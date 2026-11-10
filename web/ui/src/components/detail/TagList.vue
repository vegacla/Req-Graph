<script setup lang="ts">
import Chip from "@/components/ui/Chip.vue";

defineProps<{ etiquetas: string[] }>();
</script>

<template>
  <section v-if="etiquetas.length" class="rg-detail-section">
    <h4 class="rg-detail-section__title">Etiquetas</h4>
    <div class="rg-tag-list">
      <Chip v-for="e in etiquetas" :key="e">#{{ e }}</Chip>
    </div>
  </section>
</template>
