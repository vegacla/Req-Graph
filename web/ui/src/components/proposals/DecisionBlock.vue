<script setup lang="ts">
defineProps<{ autor: string | null; texto: string }>();
</script>

<template>
  <div class="rg-decision">
    <b>Decisión</b><template v-if="autor"> ({{ autor }})</template>: {{ texto }}
  </div>
</template>
