<script setup lang="ts">
defineProps<{
  nombre: string;
  leyenda: string;
  opciones: { id: string; texto: string }[];
  modelValue: string | null;
}>();
const emit = defineEmits<{ "update:modelValue": [id: string] }>();
</script>

<template>
  <fieldset class="rg-radio-group">
    <legend class="rg-visually-hidden">{{ leyenda }}</legend>
    <label v-for="o in opciones" :key="o.id" class="rg-radio">
      <input
        class="rg-radio__input"
        type="radio"
        :name="nombre"
        :value="o.id"
        :checked="modelValue === o.id"
        @change="emit('update:modelValue', o.id)"
      />
      <span class="rg-radio__text">{{ o.id }}) {{ o.texto }}</span>
    </label>
  </fieldset>
</template>
