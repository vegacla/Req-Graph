<script setup lang="ts">
import type { EventoVM } from "@/ui/types";
import ErrorState from "@/components/ui/ErrorState.vue";
import LoadingState from "@/components/ui/LoadingState.vue";
import HistoryEvent from "./HistoryEvent.vue";

defineProps<{ eventos: EventoVM[]; cargando: boolean; error: string | null }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <section class="rg-detail-section">
    <h4 class="rg-detail-section__title">Historial</h4>
    <ErrorState v-if="error">{{ error }}</ErrorState>
    <LoadingState v-else-if="cargando && !eventos.length" />
    <ol v-else class="rg-timeline">
      <HistoryEvent v-for="e in eventos" :key="e.clave" :evento="e" @ir="emit('ir', $event)" />
    </ol>
  </section>
</template>
