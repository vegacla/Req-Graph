<script setup lang="ts">
defineProps<{ modelValue: boolean; etiqueta: string; descripcion?: string }>();
const emit = defineEmits<{ "update:modelValue": [valor: boolean] }>();
</script>

<template>
  <label class="rg-switch">
    <input
      class="rg-switch__input"
      type="checkbox"
      role="switch"
      :checked="modelValue"
      :aria-checked="modelValue"
      @change="emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="rg-switch__track" aria-hidden="true"><span class="rg-switch__thumb" /></span>
    <span class="rg-switch__text">
      {{ etiqueta }}
      <small v-if="descripcion" class="rg-switch__hint">{{ descripcion }}</small>
    </span>
  </label>
</template>
