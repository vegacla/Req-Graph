<script setup lang="ts">
defineProps<{ texto: string }>();
</script>

<template>
  <section v-if="texto" class="rg-detail-section">
    <h4 class="rg-detail-section__title">Descripción</h4>
    <div class="rg-detail-section__text">{{ texto }}</div>
  </section>
</template>
