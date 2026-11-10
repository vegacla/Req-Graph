<script setup lang="ts">
defineProps<{ comando: string }>();
</script>

<template>
  <div class="rg-cli">
    <code>{{ comando }}</code>
  </div>
</template>
