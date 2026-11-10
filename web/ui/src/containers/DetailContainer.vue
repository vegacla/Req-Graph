<script setup lang="ts">
import HelpPanel from "@/components/detail/HelpPanel.vue";
import NodeDetail from "@/components/detail/NodeDetail.vue";
import ProposalsContainer from "./ProposalsContainer.vue";
import { usePreferences } from "@/stores/preferences";
import { useSelection } from "@/stores/selection";

// El panel de la derecha: las propuestas (si se abrieron), el detalle del nodo seleccionado o la ayuda.
const { prefs } = usePreferences();
const seleccion = useSelection();
</script>

<template>
  <ProposalsContainer v-if="prefs.verProp" />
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
