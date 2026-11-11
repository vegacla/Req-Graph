<script setup lang="ts">
import RefText from "@/components/ui/RefText.vue";
defineProps<{ autor: string; texto: string }>();
</script>

<template>
  <div class="rg-comment"><span aria-hidden="true">💬</span> {{ autor }}: <RefText :texto="texto" /></div>
</template>
