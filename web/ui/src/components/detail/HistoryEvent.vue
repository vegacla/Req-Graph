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
    <div class="rg-event__motive">{{ evento.motivo }}</div>
    <div v-if="evento.origen" class="rg-event__origin">{{ evento.origen }}</div>
    <FieldChange v-for="(l, i) in evento.lineas" :key="i" :linea="l" @ir="emit('ir', $event)" />
  </li>
</template>
