<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

// Diálogo modal sobre el elemento <dialog> nativo: atrapa el foco, cierra con Esc, deja inerte el fondo
// y devuelve el foco a quien lo abrió, sin librerías.
const props = defineProps<{ abierto: boolean; titulo: string }>();
const emit = defineEmits<{ cerrar: [] }>();

const dialogo = ref<HTMLDialogElement | null>(null);
const idTitulo = `dlg-${Math.random().toString(36).slice(2, 9)}`;

function sincronizar() {
  const d = dialogo.value;
  if (!d) return;
  if (props.abierto && !d.open) d.showModal();
  else if (!props.abierto && d.open) d.close();
}

onMounted(sincronizar);
watch(() => props.abierto, sincronizar, { flush: "post" });
onBeforeUnmount(() => dialogo.value?.open && dialogo.value.close());
</script>

<template>
  <dialog
    ref="dialogo"
    class="rg-dialog"
    :aria-labelledby="idTitulo"
    @cancel.prevent="emit('cerrar')"
    @click.self="emit('cerrar')"
  >
    <div class="rg-dialog__panel">
      <h2 :id="idTitulo" class="rg-dialog__title">{{ titulo }}</h2>
      <div class="rg-dialog__body"><slot /></div>
      <div class="rg-dialog__actions"><slot name="acciones" /></div>
    </div>
  </dialog>
</template>
