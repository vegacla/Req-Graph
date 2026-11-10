<script setup lang="ts">
defineProps<{
  modelValue: string;
  etiqueta: string;
  ocultarEtiqueta?: boolean;
  placeholder?: string;
  filas?: number;
}>();
const emit = defineEmits<{ "update:modelValue": [valor: string] }>();
</script>

<template>
  <label class="rg-field rg-field--full">
    <span :class="['rg-field__label', { 'rg-visually-hidden': ocultarEtiqueta }]">{{ etiqueta }}</span>
    <textarea
      class="rg-textarea"
      :rows="filas ?? 2"
      :value="modelValue"
      :placeholder="placeholder"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
  </label>
</template>
