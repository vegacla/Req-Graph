<script setup lang="ts">
import { computed } from "vue";
import GraphView from "@/components/graph/GraphView.vue";
import { useGraph } from "@/stores/graph";
import { usePreferences } from "@/stores/preferences";
import { pedidoCentrado, useSelection } from "@/stores/selection";
import { grafoVM } from "@/viewmodels/graph";
import { etiquetaMomento } from "@/viewmodels/header";

const { prefs, alternarPlegado } = usePreferences();
const graph = useGraph();
const seleccion = useSelection();

const vm = computed(() =>
  grafoVM(graph.grafo.value, { seleccionado: prefs.sel, eliminados: prefs.elim, colapsados: prefs.colapsados }),
);
const desde = computed(() => (prefs.since ? etiquetaMomento(graph.opciones.value, prefs.since) : null));
</script>

<template>
  <GraphView
    :grafo="vm"
    :desde="desde"
    :mostrar="pedidoCentrado"
    @seleccionar="seleccion.seleccionar($event, false)"
    @alternar="alternarPlegado"
  />
</template>
