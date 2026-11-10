<script setup lang="ts">
defineProps<{ texto: string }>();
</script>

<template>
  <span class="rg-summary">{{ texto }}</span>
</template>
