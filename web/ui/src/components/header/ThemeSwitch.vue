<script setup lang="ts">
import { TEMAS, type Tema } from "@/ui/labels";

defineProps<{ modelValue: Tema }>();
const emit = defineEmits<{ "update:modelValue": [tema: Tema] }>();
</script>

<template>
  <div class="rg-theme-switch" role="radiogroup" aria-label="Tema de color">
    <button
      v-for="t in TEMAS"
      :key="t.valor"
      type="button"
      class="rg-theme-switch__option"
      role="radio"
      :aria-checked="modelValue === t.valor"
      @click="emit('update:modelValue', t.valor)"
    >
      {{ t.etiqueta }}
    </button>
  </div>
</template>
