<script setup lang="ts">
defineProps<{ fuentes: { ref: string; ruta: string; cita: string | null }[] }>();
</script>

<template>
  <section v-if="fuentes.length" class="rg-detail-section">
    <h4 class="rg-detail-section__title">Fuentes</h4>
    <ul class="rg-source-list">
      <li v-for="(f, i) in fuentes" :key="i" class="rg-source">
        <span class="rg-source__ref">{{ f.ref }}</span>
        <span class="rg-source__path">{{ f.ruta }}</span>
        <blockquote v-if="f.cita" class="rg-source__quote">{{ f.cita }}</blockquote>
      </li>
    </ul>
  </section>
</template>
