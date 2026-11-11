<script setup lang="ts">
import LiveIndicator from "@/components/header/LiveIndicator.vue";
import SummaryText from "@/components/header/SummaryText.vue";
import { useGraph } from "@/stores/graph";
import { TEXTOS } from "@/ui/labels";

// Indicador de actualización en vivo y resumen del grafo, junto al título del panel principal.
const graph = useGraph();
</script>

<template>
  <LiveIndicator :pulso="graph.estado.pulso" :titulo="TEXTOS.vivo" />
  <SummaryText :texto="graph.resumen.value" />
</template>
