<script setup lang="ts">
import { computed, onMounted } from "vue";
import ProposalsPanel from "@/components/proposals/ProposalsPanel.vue";
import { usePreferences } from "@/stores/preferences";
import { useProposals } from "@/stores/proposals";
import { useSelection } from "@/stores/selection";
import { useSession } from "@/stores/session";
import { TEXTOS } from "@/ui/labels";
import type { Borrador } from "@/ui/types";

const { prefs } = usePreferences();
const propuestas = useProposals();
const session = useSession();
const seleccion = useSelection();

onMounted(() => propuestas.cargar());

const etiquetaCrudo = computed(() => `${TEXTOS.avisosDescartados} (${propuestas.descartados.value})`);
const cambiar = (clave: string, cambio: Partial<Borrador>) => Object.assign(propuestas.borrador(clave), cambio);
</script>

<template>
  <ProposalsPanel
    :propuestas="propuestas.vm.value"
    :cargando="propuestas.datos.cargando"
    :error="propuestas.datos.error"
    :puede-ver-descartados="session.estado.rol === 'admin'"
    :crudo="prefs.crudo"
    :etiqueta-crudo="etiquetaCrudo"
    :firma="session.estado.abierto ? session.estado.autor : null"
    :borradores="propuestas.borradores"
    :errores="propuestas.errores"
    @update:crudo="prefs.crudo = $event"
    @firmar="session.firmar"
    @cambiar="cambiar"
    @responder="propuestas.responder"
    @comentar="propuestas.comentar"
    @redirigir="propuestas.redirigir"
    @editar="propuestas.empezarEdicion"
    @cancelar="propuestas.cancelarEdicion"
    @comentar-propuesta="propuestas.comentarPropuesta"
    @ir="seleccion.seleccionar"
  />
</template>
