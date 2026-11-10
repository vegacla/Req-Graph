<script setup lang="ts">
defineProps<{ migas: { id: string; titulo: string }[] }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <nav class="rg-breadcrumbs" aria-label="Ubicación del nodo">
    <template v-if="migas.length">
      <template v-for="(m, i) in migas" :key="m.id">
        <span v-if="i" aria-hidden="true"> › </span>
        <button type="button" class="rg-link" @click="emit('ir', m.id)">{{ m.titulo }}</button>
      </template>
    </template>
    <span v-else>raíz</span>
  </nav>
</template>
