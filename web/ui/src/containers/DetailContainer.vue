<script setup lang="ts">
import HelpPanel from "@/components/detail/HelpPanel.vue";
import NodeDetail from "@/components/detail/NodeDetail.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import { usePreferences } from "@/stores/preferences";
import { useSelection } from "@/stores/selection";

// El panel de la derecha: las propuestas (si se abrieron), el detalle del nodo seleccionado o la ayuda.
const { prefs } = usePreferences();
const seleccion = useSelection();
</script>

<template>
  <EmptyState v-if="prefs.verProp">Las propuestas llegan en la fase 8 de la migración.</EmptyState>
  <NodeDetail
    v-else-if="seleccion.detalle.value"
    :detalle="seleccion.detalle.value"
    :eventos="seleccion.eventos.value"
    :cargando="seleccion.historial.cargando"
    :error="seleccion.historial.error"
    @ir="seleccion.seleccionar($event)"
  />
  <HelpPanel v-else />
</template>
