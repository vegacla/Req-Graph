<script setup lang="ts">
import type { ProyectoOpcion } from "@/ui/types";
import SelectField from "@/components/ui/SelectField.vue";

defineProps<{ modelValue: string; proyectos: ProyectoOpcion[] }>();
const emit = defineEmits<{ "update:modelValue": [ref: string] }>();
</script>

<template>
  <SelectField
    v-if="proyectos.length"
    :model-value="modelValue"
    etiqueta="Proyecto"
    :opciones="proyectos.map((p) => ({ valor: p.ref, etiqueta: p.etiqueta }))"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
