<script setup lang="ts">
defineProps<{ cantidad: number; activo: boolean }>();
const emit = defineEmits<{ alternar: [] }>();
</script>

<template>
  <button
    type="button"
    :class="['rg-proposals-button', { 'rg-proposals-button--on': activo }]"
    :aria-pressed="activo"
    title="Cambios propuestos por el agente, pendientes de aprobación"
    @click="emit('alternar')"
  >
    Propuestas ({{ cantidad }})
  </button>
</template>
