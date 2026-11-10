<script setup lang="ts">
import { computed } from "vue";
import TreeView from "@/components/graph/TreeView.vue";
import { useGraph } from "@/stores/graph";
import { usePreferences } from "@/stores/preferences";
import { pedidoCentrado, useSelection } from "@/stores/selection";
import { etiquetaMomento } from "@/viewmodels/header";
import { filasArbol } from "@/viewmodels/tree";

const { prefs, alternarPlegado } = usePreferences();
const graph = useGraph();
const seleccion = useSelection();

const filas = computed(() =>
  filasArbol(graph.grafo.value, {
    seleccionado: prefs.sel,
    eliminados: prefs.elim,
    colapsados: prefs.colapsados,
  }),
);
const desde = computed(() => (prefs.since ? etiquetaMomento(graph.opciones.value, prefs.since) : null));
</script>

<template>
  <TreeView
    :filas="filas"
    :vacio="graph.grafo.value.nodos.size === 0"
    :desde="desde"
    :mostrar="pedidoCentrado"
    @seleccionar="seleccion.seleccionar($event, false)"
    @alternar="alternarPlegado"
  />
</template>
