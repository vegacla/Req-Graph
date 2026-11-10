<script setup lang="ts">
defineProps<{ autor: string | null; texto: string }>();
</script>

<template>
  <div class="rg-client-answer">
    Respuesta del cliente<template v-if="autor"> ({{ autor }})</template>: {{ texto }}
    <i>— no es una decisión</i>
  </div>
</template>
