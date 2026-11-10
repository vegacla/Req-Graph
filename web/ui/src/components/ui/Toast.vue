<script setup lang="ts">
import Icon from "./Icon.vue";

defineProps<{ tono: "exito" | "info" | "peligro"; mensaje: string; repeticiones?: number }>();
const emit = defineEmits<{ cerrar: []; pausar: []; reanudar: [] }>();
</script>

<template>
  <div
    :class="['rg-toast', `rg-toast--${tono}`]"
    :role="tono === 'peligro' ? 'alert' : 'status'"
    @mouseenter="emit('pausar')"
    @mouseleave="emit('reanudar')"
    @focusin="emit('pausar')"
    @focusout="emit('reanudar')"
  >
    <span class="rg-toast__message">
      {{ mensaje }}
      <span v-if="(repeticiones ?? 1) > 1" class="rg-toast__count">×{{ repeticiones }}</span>
    </span>
    <button type="button" class="rg-toast__close" aria-label="Cerrar aviso" @click="emit('cerrar')">
      <Icon nombre="close" />
    </button>
  </div>
</template>
