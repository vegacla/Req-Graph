<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";
import TextField from "@/components/ui/TextField.vue";

// «Firmas como»: solo en el acceso local sin usuarios, donde nadie inició sesión y el nombre se escribe a mano.
defineProps<{ modelValue: string }>();
const emit = defineEmits<{ "update:modelValue": [nombre: string] }>();
</script>

<template>
  <div class="rg-sign-as">
    <TextField
      :model-value="modelValue"
      :etiqueta="TEXTOS.firmaComo"
      :placeholder="TEXTOS.nombrePlaceholder"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>
