<script setup lang="ts">
defineProps<{ criterios: string[] }>();
</script>

<template>
  <section v-if="criterios.length" class="rg-detail-section">
    <h4 class="rg-detail-section__title">Criterios de aceptación</h4>
    <ul class="rg-detail-section__list">
      <li v-for="(c, i) in criterios" :key="i">{{ c }}</li>
    </ul>
  </section>
</template>
