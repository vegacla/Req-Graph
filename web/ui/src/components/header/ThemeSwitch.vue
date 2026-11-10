<script setup lang="ts">
import { TEMAS, type Tema } from "@/ui/labels";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";

defineProps<{ modelValue: Tema }>();
const emit = defineEmits<{ "update:modelValue": [tema: Tema] }>();
const opciones = TEMAS.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta }));
</script>

<template>
  <SegmentedControl
    :model-value="modelValue"
    :opciones="opciones"
    etiqueta="Tema de color"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
