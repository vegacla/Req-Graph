<script setup lang="ts">
import type { Tono } from "@/ui/types";

withDefaults(defineProps<{ tono?: Tono; marca?: boolean }>(), { tono: "neutro" });
</script>

<template>
  <span :class="['rg-chip', `rg-chip--${tono}`, { 'rg-chip--mark': marca }]"><slot /></span>
</template>
