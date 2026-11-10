<script setup lang="ts">
defineProps<{
  modelValue: string;
  etiqueta: string;
  ocultarEtiqueta?: boolean;
  placeholder?: string;
  ancho?: "auto" | "completo";
  autocomplete?: string;
  tipo?: "text" | "password" | "search";
}>();
const emit = defineEmits<{
  "update:modelValue": [valor: string];
  enfocar: [];
  teclear: [e: KeyboardEvent];
}>();
defineOptions({ inheritAttrs: false });
</script>

<template>
  <label :class="['rg-field', { 'rg-field--full': ancho === 'completo' }]">
    <span :class="['rg-field__label', { 'rg-visually-hidden': ocultarEtiqueta }]">{{ etiqueta }}</span>
    <input
      v-bind="$attrs"
      class="rg-input"
      :type="tipo ?? 'text'"
      :value="modelValue"
      :placeholder="placeholder"
      :autocomplete="autocomplete"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
      @focus="emit('enfocar')"
      @keydown="emit('teclear', $event)"
    />
  </label>
</template>
