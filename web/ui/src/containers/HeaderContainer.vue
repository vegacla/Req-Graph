<script setup lang="ts">
import { computed } from "vue";
import AppHeader from "@/components/layout/AppHeader.vue";
import BrandMark from "@/components/layout/BrandMark.vue";
import MomentSelect from "@/components/header/MomentSelect.vue";
import ProjectSelect from "@/components/header/ProjectSelect.vue";
import ProposalsButton from "@/components/header/ProposalsButton.vue";
import SearchBox from "@/components/header/SearchBox.vue";
import SessionMenu from "@/components/header/SessionMenu.vue";
import SettingsMenu from "@/components/header/SettingsMenu.vue";
import ThemeSwitch from "@/components/header/ThemeSwitch.vue";
import SwitchField from "@/components/ui/SwitchField.vue";
import { useGraph } from "@/stores/graph";
import { usePreferences } from "@/stores/preferences";
import { salirConConfirmacion } from "@/stores/salida";
import { useSearch } from "@/stores/search";
import { useSession } from "@/stores/session";
import { useTheme } from "@/stores/theme";
import { useWorkspace } from "@/stores/workspace";
import { TEXTOS } from "@/ui/labels";
import { proyectoOpciones } from "@/viewmodels/header";

const { prefs } = usePreferences();
const graph = useGraph();
const workspace = useWorkspace();
const session = useSession();
const buscador = useSearch();
const tema = useTheme();

const proyectos = computed(() => proyectoOpciones(workspace.estado.proyectos));
const cantidadPropuestas = computed(() => graph.estado.datos?.propuestas ?? 0);
// Sin propuestas el botón no se muestra, salvo que el panel ya esté abierto.
const hayPropuestas = computed(() => cantidadPropuestas.value > 0 || prefs.verProp);
</script>

<template>
  <AppHeader>
    <BrandMark />
    <ProjectSelect :model-value="workspace.estado.ref" :proyectos="proyectos" @update:model-value="workspace.cambiar" />
    <SearchBox
      :model-value="buscador.estado.texto"
      :resultados="buscador.estado.resultados"
      :activo="buscador.estado.activo"
      :abierto="buscador.estado.abierto"
      @update:model-value="buscador.escribir"
      @elegir="buscador.elegir"
      @mover="buscador.mover"
      @cerrar="buscador.cerrar"
      @abrir="buscador.abrir"
    />
    <MomentSelect v-model="prefs.at" etiqueta="Ver" :vacio="TEXTOS.momentoActual" :opciones="graph.opciones.value" />
    <MomentSelect
      v-model="prefs.since"
      etiqueta="Comparar con"
      :vacio="TEXTOS.momentoNinguno"
      :opciones="graph.opciones.value"
    />
    <SwitchField v-model="prefs.elim" etiqueta="eliminados" />
    <ProposalsButton
      v-if="hayPropuestas"
      :cantidad="cantidadPropuestas"
      :activo="prefs.verProp"
      @alternar="prefs.verProp = !prefs.verProp"
    />
    <template #aside>
      <SettingsMenu :etiqueta="TEXTOS.ajustes">
        <SessionMenu :nombre="session.estado.nombre" :rol="session.estado.rol" @salir="salirConConfirmacion" />
        <ThemeSwitch :model-value="tema.estado.tema" @update:model-value="tema.fijar" />
      </SettingsMenu>
    </template>
  </AppHeader>
</template>
