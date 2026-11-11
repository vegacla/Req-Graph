<script setup lang="ts">
import RefText from "@/components/ui/RefText.vue";
defineProps<{ autor: string | null; texto: string }>();
</script>

<template>
  <div class="rg-client-answer">
    Respuesta del cliente<template v-if="autor"> ({{ autor }})</template>: <RefText :texto="texto" />{{ " " }}
    <i>— no es una decisión</i>
  </div>
</template>
