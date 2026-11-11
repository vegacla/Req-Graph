<script setup lang="ts">
import type { NotaVM } from "@/ui/types";
import RefText from "@/components/ui/RefText.vue";

// La nota de un changeset o de una propuesta: qué se hizo, con qué criterios y qué queda pendiente.
defineProps<{ nota: NotaVM }>();
</script>

<template>
  <div class="rg-note">
    <p v-if="nota.resumen" class="rg-note__summary"><RefText :texto="nota.resumen" /></p>
    <section v-if="nota.criterios.length" class="rg-note__section">
      <h5 class="rg-note__title">Criterios</h5>
      <ul class="rg-note__list">
        <li v-for="(c, i) in nota.criterios" :key="i"><RefText :texto="c" /></li>
      </ul>
    </section>
    <section v-if="nota.pendientes.length" class="rg-note__section">
      <h5 class="rg-note__title">Pendientes</h5>
      <ul class="rg-note__list">
        <li v-for="(c, i) in nota.pendientes" :key="i"><RefText :texto="c" /></li>
      </ul>
    </section>
  </div>
</template>
