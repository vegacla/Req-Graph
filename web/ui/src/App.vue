<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, ref } from "vue";
import AppShell from "@/components/layout/AppShell.vue";
import FontSizeControl from "@/components/layout/FontSizeControl.vue";
import Pane from "@/components/layout/Pane.vue";
import PaneSplitter from "@/components/layout/PaneSplitter.vue";
import DetailContainer from "@/containers/DetailContainer.vue";
import FeedbackHost from "@/containers/FeedbackHost.vue";
import HeaderContainer from "@/containers/HeaderContainer.vue";
import LienzoMetaContainer from "@/containers/LienzoMetaContainer.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import LienzoContainer from "@/containers/LienzoContainer.vue";
import { useGraph } from "@/stores/graph";
import { useLayoutPrefs } from "@/stores/layout";
import { useSelection } from "@/stores/selection";
import { REFS } from "@/ui/refs";
import { indiceRefs } from "@/viewmodels/refs";
import { usePreferences } from "@/stores/preferences";
import { useWorkspace } from "@/stores/workspace";

const layout = useLayoutPrefs();
const graph = useGraph();
const seleccion = useSelection();
const workspace = useWorkspace();
const esRaiz = location.pathname === "/";

// Las referencias que nombra un texto («13.20») son enlaces con el texto original; el servidor las marca, aquí no se buscan.
provide(REFS, {
  indice: computed(() => indiceRefs(graph.grafo.value.nodos.values(), graph.estado.datos?.referencias ?? [])),
  ir: (nodo) => seleccion.seleccionar(nodo, true),
});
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
const vistas = [
  { valor: "arbol" as const, etiqueta: "Árbol" },
  { valor: "grafo" as const, etiqueta: "Grafo" },
];
const tituloLienzo = computed(() => (prefs.vista === "grafo" ? "Grafo" : "Árbol"));
</script>

<template>
  <main v-if="esRaiz && workspace.estado.ref === ''" class="rg-workspace-picker">
    <h1>Elige un proyecto</h1>
    <button
      v-for="proyecto in workspace.estado.proyectos"
      :key="proyecto.ref"
      type="button"
      @click="workspace.cambiar(proyecto.ref)"
    >
      {{ proyecto.clienteNombre }} · {{ proyecto.nombre }}
    </button>
  </main>
  <AppShell v-else ref="shell" :ancho-panel="layout.estado.ancho">
    <template #header><HeaderContainer /></template>

    <Pane :titulo="tituloLienzo" :escala="layout.estado.fuente.arbol">
      <template #titulo>
        <SegmentedControl v-model="prefs.vista" etiqueta="Vista" :opciones="vistas" />
      </template>
      <template #meta><LienzoMetaContainer /></template>
      <template #acciones>
        <FontSizeControl
          :valor="layout.estado.fuente.arbol"
          :deshabilitado="prefs.vista === 'grafo'"
          etiqueta="Tamaño de letra del árbol"
          @cambiar="layout.cambiarFuente('arbol', $event)"
        />
      </template>
      <LienzoContainer />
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
      <DetailContainer />
    </Pane>

    <template #overlay><FeedbackHost /></template>
  </AppShell>
</template>
