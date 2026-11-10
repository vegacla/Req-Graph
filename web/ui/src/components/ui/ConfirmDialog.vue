<script setup lang="ts">
import Button from "./Button.vue";
import Dialog from "./Dialog.vue";

withDefaults(
  defineProps<{
    abierto: boolean;
    titulo: string;
    mensaje: string;
    confirmar?: string;
    cancelar?: string;
    variante?: "normal" | "destructiva";
  }>(),
  { confirmar: "Confirmar", cancelar: "Cancelar", variante: "normal" },
);
const emit = defineEmits<{ aceptar: []; cancelar: [] }>();
</script>

<template>
  <Dialog :abierto="abierto" :titulo="titulo" @cerrar="emit('cancelar')">
    <p class="rg-dialog__message">{{ mensaje }}</p>
    <template #acciones>
      <!-- en una confirmación destructiva el foco inicial va a Cancelar, para que Enter no destruya nada -->
      <Button :autofocus="variante === 'destructiva'" @click="emit('cancelar')">{{ cancelar }}</Button>
      <Button variante="primary" :autofocus="variante !== 'destructiva'" @click="emit('aceptar')">{{
        confirmar
      }}</Button>
    </template>
  </Dialog>
</template>
