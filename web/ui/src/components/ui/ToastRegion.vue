<script setup lang="ts">
import Toast from "./Toast.vue";

defineProps<{
  toasts: {
    id: number;
    tono: "exito" | "info" | "peligro";
    mensaje: string;
    repeticiones: number;
  }[];
}>();
const emit = defineEmits<{ cerrar: [id: number]; pausar: [id: number]; reanudar: [id: number] }>();
</script>

<template>
  <div class="rg-toast-region" aria-live="polite" aria-label="Avisos">
    <Toast
      v-for="t in toasts"
      :key="t.id"
      :tono="t.tono"
      :mensaje="t.mensaje"
      :repeticiones="t.repeticiones"
      @cerrar="emit('cerrar', t.id)"
      @pausar="emit('pausar', t.id)"
      @reanudar="emit('reanudar', t.id)"
    />
  </div>
</template>
