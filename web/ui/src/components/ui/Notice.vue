<script setup lang="ts">
import type { Tono } from "@/ui/types";

withDefaults(defineProps<{ tono?: Tono; alerta?: boolean }>(), { tono: "info" });
</script>

<template>
  <div :class="['rg-notice', `rg-notice--${tono}`]" :role="alerta ? 'alert' : undefined">
    <slot />
  </div>
</template>
