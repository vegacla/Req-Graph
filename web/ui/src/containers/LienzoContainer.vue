<script setup lang="ts">
import EmptyState from "@/components/ui/EmptyState.vue";
import { usePreferences } from "@/stores/preferences";
import TreeContainer from "./TreeContainer.vue";

// El panel principal muestra el árbol o el grafo según la vista elegida.
const { prefs } = usePreferences();
</script>

<template>
  <TreeContainer v-if="prefs.vista === 'arbol'" />
  <EmptyState v-else>El grafo llega en la fase 6 de la migración.</EmptyState>
</template>
