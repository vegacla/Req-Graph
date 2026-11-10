<script setup lang="ts" generic="T extends string">
defineProps<{ modelValue: T; opciones: { valor: T; etiqueta: string }[]; etiqueta: string }>();
const emit = defineEmits<{ "update:modelValue": [valor: T] }>();
</script>

<template>
  <div class="rg-segmented" role="radiogroup" :aria-label="etiqueta">
    <button
      v-for="o in opciones"
      :key="o.valor"
      type="button"
      class="rg-segmented__option"
      role="radio"
      :aria-checked="modelValue === o.valor"
      @click="emit('update:modelValue', o.valor)"
    >
      {{ o.etiqueta }}
    </button>
  </div>
</template>
