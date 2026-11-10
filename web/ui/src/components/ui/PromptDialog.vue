<script setup lang="ts">
import { ref, watch } from "vue";
import Button from "./Button.vue";
import Dialog from "./Dialog.vue";
import TextAreaField from "./TextAreaField.vue";

const props = withDefaults(
  defineProps<{
    abierto: boolean;
    titulo: string;
    mensaje?: string;
    etiqueta: string;
    placeholder?: string;
    confirmar?: string;
    cancelar?: string;
  }>(),
  { confirmar: "Aceptar", cancelar: "Cancelar" },
);
const emit = defineEmits<{ aceptar: [texto: string]; cancelar: [] }>();

const texto = ref("");
watch(
  () => props.abierto,
  (v) => {
    if (v) texto.value = "";
  },
);
</script>

<template>
  <Dialog :abierto="abierto" :titulo="titulo" @cerrar="emit('cancelar')">
    <p v-if="mensaje" class="rg-dialog__message">{{ mensaje }}</p>
    <TextAreaField v-model="texto" :etiqueta="etiqueta" :placeholder="placeholder" :filas="4" />
    <template #acciones>
      <Button @click="emit('cancelar')">{{ cancelar }}</Button>
      <Button variante="primary" :disabled="!texto.trim()" @click="emit('aceptar', texto.trim())">{{
        confirmar
      }}</Button>
    </template>
  </Dialog>
</template>
