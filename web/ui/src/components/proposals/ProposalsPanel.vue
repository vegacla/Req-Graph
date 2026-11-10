<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";
import type { Borrador, PreguntaVM, PropuestaVM, Rol } from "@/ui/types";
import ErrorState from "@/components/ui/ErrorState.vue";
import LoadingState from "@/components/ui/LoadingState.vue";
import SwitchField from "@/components/ui/SwitchField.vue";
import ProposalCard from "./ProposalCard.vue";
import SignAsField from "./SignAsField.vue";

// El panel de propuestas pendientes. Solo presenta: los datos, los borradores y los errores llegan por props, y
// todo lo que el usuario hace sale como evento.
defineProps<{
  propuestas: PropuestaVM[];
  cargando: boolean;
  error: string | null;
  /** Solo el admin puede ver los avisos de parecido que el agente descartó. */
  puedeVerDescartados: boolean;
  crudo: boolean;
  etiquetaCrudo: string;
  /** Nombre con que se firma en el acceso local sin usuarios; null cuando hay sesión. */
  firma: string | null;
  borradores: Record<string, Borrador>;
  errores: Record<string, string>;
}>();
const emit = defineEmits<{
  "update:crudo": [valor: boolean];
  firmar: [nombre: string];
  cambiar: [clave: string, cambio: Partial<Borrador>];
  responder: [pregunta: PreguntaVM];
  comentar: [pregunta: PreguntaVM];
  redirigir: [pregunta: PreguntaVM, destino: Rol];
  editar: [pregunta: PreguntaVM];
  cancelar: [clave: string];
  comentarPropuesta: [id: string];
  ir: [id: string];
}>();
</script>

<template>
  <section class="rg-proposals" aria-label="Propuestas pendientes">
    <h3 class="rg-proposals__title">{{ TEXTOS.propuestasTitulo }}</h3>
    <p class="rg-proposals__help">{{ TEXTOS.propuestasAyuda }}</p>
    <SwitchField
      v-if="puedeVerDescartados"
      :model-value="crudo"
      :etiqueta="etiquetaCrudo"
      @update:model-value="emit('update:crudo', $event)"
    />
    <SignAsField v-if="firma !== null" :model-value="firma" @update:model-value="emit('firmar', $event)" />
    <ErrorState v-if="error">{{ error }}</ErrorState>
    <LoadingState v-else-if="cargando && !propuestas.length" />
    <p v-else-if="!propuestas.length" class="rg-proposals__empty">{{ TEXTOS.sinPropuestas }}</p>
    <ProposalCard
      v-for="p in propuestas"
      :key="p.id"
      :propuesta="p"
      :borradores="borradores"
      :errores="errores"
      @cambiar="(c, x) => emit('cambiar', c, x)"
      @responder="emit('responder', $event)"
      @comentar="emit('comentar', $event)"
      @redirigir="(q, d) => emit('redirigir', q, d)"
      @editar="emit('editar', $event)"
      @cancelar="emit('cancelar', $event)"
      @comentar-propuesta="emit('comentarPropuesta', $event)"
      @ir="emit('ir', $event)"
    />
  </section>
</template>
