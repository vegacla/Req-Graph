<script setup lang="ts">
// Referencia a otro nodo: su título como enlace y su ID al lado.
defineProps<{ id: string; titulo: string }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <span class="rg-node-ref">
    <button type="button" class="rg-link" @click="emit('ir', id)">{{ titulo }}</button>
    <span class="rg-id">{{ id }}</span>
  </span>
</template>
