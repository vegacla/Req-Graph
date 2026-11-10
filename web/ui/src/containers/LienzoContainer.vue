<script setup lang="ts">
import { usePreferences } from "@/stores/preferences";
import GraphContainer from "./GraphContainer.vue";
import TreeContainer from "./TreeContainer.vue";

// El panel principal muestra el árbol o el grafo según la vista elegida.
const { prefs } = usePreferences();
</script>

<template>
  <TreeContainer v-if="prefs.vista === 'arbol'" />
  <GraphContainer v-else />
</template>
