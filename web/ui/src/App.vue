<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import AppShell from "@/components/layout/AppShell.vue";
import FontSizeControl from "@/components/layout/FontSizeControl.vue";
import Pane from "@/components/layout/Pane.vue";
import PaneSplitter from "@/components/layout/PaneSplitter.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import FeedbackHost from "@/containers/FeedbackHost.vue";
import HeaderContainer from "@/containers/HeaderContainer.vue";
import { useLayoutPrefs } from "@/stores/layout";
import { usePreferences } from "@/stores/preferences";

const layout = useLayoutPrefs();
const { prefs } = usePreferences();
const shell = ref<InstanceType<typeof AppShell> | null>(null);

const caja = () => shell.value?.caja() ?? null;
const anchoTotal = () => caja()?.width || window.innerWidth;

const mover = (x: number) => {
  const c = caja();
  if (c) layout.arrastrar(x, c);
};
const reajustar = () => layout.fijarAncho(layout.estado.ancho, anchoTotal(), false);

onMounted(() => {
  reajustar();
  window.addEventListener("resize", reajustar);
});
onBeforeUnmount(() => window.removeEventListener("resize", reajustar));

// En la vista de grafo el texto va dentro de cajas de tamaño fijo: ahí se usa el zoom del propio grafo.
const tituloLienzo = computed(() => (prefs.vista === "grafo" ? "Grafo" : "Árbol"));
</script>

<template>
  <AppShell ref="shell" :ancho-panel="layout.estado.ancho">
    <template #header><HeaderContainer /></template>

    <Pane :titulo="tituloLienzo" :escala="layout.estado.fuente.arbol">
      <template #acciones>
        <FontSizeControl
          :valor="layout.estado.fuente.arbol"
          :deshabilitado="prefs.vista === 'grafo'"
          etiqueta="Tamaño de letra del árbol"
          @cambiar="layout.cambiarFuente('arbol', $event)"
        />
      </template>
      <EmptyState>El árbol y el grafo llegan en las fases 5 y 6 de la migración.</EmptyState>
    </Pane>

    <PaneSplitter
      :valor="layout.estado.ancho"
      :min="layout.limites.min"
      :max="layout.limites.max"
      @mover="mover"
      @terminar="layout.terminarArrastre(anchoTotal())"
      @paso="layout.paso($event, anchoTotal())"
      @restablecer="layout.restablecerAncho(anchoTotal())"
    />

    <Pane titulo="Detalle" variante="detalle" :escala="layout.estado.fuente.panel">
      <template #acciones>
        <FontSizeControl
          :valor="layout.estado.fuente.panel"
          etiqueta="Tamaño de letra del detalle"
          @cambiar="layout.cambiarFuente('panel', $event)"
        />
      </template>
      <EmptyState>El detalle llega en las fases 7 y 8 de la migración.</EmptyState>
    </Pane>

    <template #overlay><FeedbackHost /></template>
  </AppShell>
</template>
