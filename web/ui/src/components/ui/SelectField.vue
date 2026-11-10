<script setup lang="ts">
import { computed } from "vue";

export interface OpcionSelect {
  valor: string;
  etiqueta: string;
  grupo?: string;
}

const props = defineProps<{
  modelValue: string;
  etiqueta: string;
  opciones: OpcionSelect[];
  vacio?: string; // texto de la opción con valor ""
  grupos?: Record<string, string>; // id de grupo → título
}>();
const emit = defineEmits<{ "update:modelValue": [valor: string] }>();

const sueltas = computed(() => props.opciones.filter((o) => !o.grupo));
const agrupadas = computed(() =>
  Object.entries(props.grupos ?? {})
    .map(([id, titulo]) => ({ id, titulo, opciones: props.opciones.filter((o) => o.grupo === id) }))
    .filter((g) => g.opciones.length),
);
</script>

<template>
  <label class="rg-field rg-field--inline">
    <span class="rg-field__label">{{ etiqueta }}</span>
    <select
      class="rg-select"
      :value="modelValue"
      @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-if="vacio !== undefined" value="">{{ vacio }}</option>
      <option v-for="o in sueltas" :key="o.valor" :value="o.valor">{{ o.etiqueta }}</option>
      <optgroup v-for="g in agrupadas" :key="g.id" :label="g.titulo">
        <option v-for="o in g.opciones" :key="o.valor" :value="o.valor">{{ o.etiqueta }}</option>
      </optgroup>
    </select>
  </label>
</template>
