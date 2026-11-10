<script setup lang="ts">
defineProps<{ autor: string; texto: string }>();
</script>

<template>
  <div class="rg-comment"><span aria-hidden="true">💬</span> {{ autor }}: {{ texto }}</div>
</template>
