<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";
import type { OpcionMomento } from "@/ui/types";
import SelectField from "@/components/ui/SelectField.vue";

// Sirve para «Ver» (con «Actual» como valor vacío) y para «Comparar con» (con «— nada —»).
defineProps<{ modelValue: string; etiqueta: string; vacio: string; opciones: OpcionMomento[] }>();
const emit = defineEmits<{ "update:modelValue": [valor: string] }>();
const grupos = { baselines: TEXTOS.grupoBaselines, changesets: TEXTOS.grupoChangesets };
</script>

<template>
  <SelectField
    :model-value="modelValue"
    :etiqueta="etiqueta"
    :vacio="vacio"
    :opciones="opciones"
    :grupos="grupos"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
