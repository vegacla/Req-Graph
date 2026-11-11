<script setup lang="ts">
import type { EventoVM } from "@/ui/types";
import FieldChange from "./FieldChange.vue";

defineProps<{ evento: EventoVM }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <li :class="['rg-event', `rg-event--${evento.op}`]">
    <div class="rg-event__head">
      <b>{{ evento.titulo }}</b> · {{ evento.fecha }} · #{{ evento.changeset
      }}<template v-if="evento.autor"> · {{ evento.autor }}</template>
    </div>
    <div class="rg-event__motive">
      <p v-for="(p, i) in evento.motivoPartes.parrafos" :key="i" class="rg-event__paragraph">{{ p }}</p>
      <section v-if="evento.motivoPartes.decisiones.length" class="rg-event__decisions">
        <h4 class="rg-event__decisions-title">Decisiones incorporadas</h4>
        <ul class="rg-event__decision-list">
          <li v-for="d in evento.motivoPartes.decisiones" :key="`${d.desde}-${d.pregunta}`" class="rg-event__decision">
            <div class="rg-event__decision-head">
              <b class="rg-event__decision-q">{{ d.pregunta }}</b>
              <span class="rg-event__decision-from">{{ d.desde }}</span>
              <span v-if="d.autor" class="rg-event__decision-by">{{ d.autor }}</span>
            </div>
            <div v-if="d.textoPregunta" class="rg-event__decision-question">{{ d.textoPregunta }}</div>
            <div v-if="d.opcion" class="rg-event__decision-choice">
              <b>{{ d.opcion.letra }})</b> {{ d.opcion.texto }}
            </div>
            <div v-if="d.nota" class="rg-event__decision-note">{{ d.nota }}</div>
          </li>
        </ul>
      </section>
    </div>
    <div v-if="evento.fuente" class="rg-event__origin">{{ evento.fuente }}</div>
    <div v-if="evento.origen" class="rg-event__origin">{{ evento.origen }}</div>
    <FieldChange v-for="(l, i) in evento.lineas" :key="i" :linea="l" @ir="emit('ir', $event)" />
  </li>
</template>
