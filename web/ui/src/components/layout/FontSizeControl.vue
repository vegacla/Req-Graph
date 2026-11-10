<script setup lang="ts">
defineProps<{ valor: number; deshabilitado?: boolean; etiqueta: string }>();
const emit = defineEmits<{ cambiar: [delta: -1 | 0 | 1] }>();
</script>

<template>
  <div :class="['rg-font-size', { 'rg-font-size--off': deshabilitado }]" role="group" :aria-label="etiqueta">
    <button type="button" class="rg-font-size__button" aria-label="Reducir letra" @click="emit('cambiar', -1)">
      A−
    </button>
    <button
      type="button"
      class="rg-font-size__button rg-font-size__value"
      aria-label="Restablecer tamaño"
      @click="emit('cambiar', 0)"
    >
      {{ Math.round(valor * 100) }}%
    </button>
    <button type="button" class="rg-font-size__button" aria-label="Aumentar letra" @click="emit('cambiar', 1)">
      A+
    </button>
  </div>
</template>
