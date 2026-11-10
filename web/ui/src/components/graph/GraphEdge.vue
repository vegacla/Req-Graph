<script setup lang="ts">
import type { AristaGrafo } from "@/ui/types";

defineProps<{ arista: AristaGrafo }>();
</script>

<template>
  <path :class="['rg-graph-edge', { 'rg-graph-edge--deleted': arista.eliminada }]" :d="arista.d" />
</template>
