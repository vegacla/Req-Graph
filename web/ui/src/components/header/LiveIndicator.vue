<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";

// Punto verde de «actualización en vivo»: late un instante cada vez que `pulso` sube.
const props = defineProps<{ pulso: number; titulo: string }>();
const latiendo = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;

watch(
  () => props.pulso,
  () => {
    latiendo.value = true;
    clearTimeout(timer);
    timer = setTimeout(() => (latiendo.value = false), 900);
  },
);
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <span :class="['rg-live', { 'rg-live--pulse': latiendo }]" :title="titulo" role="img" :aria-label="titulo" />
</template>
