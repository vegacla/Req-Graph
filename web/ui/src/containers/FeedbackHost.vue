<script setup lang="ts">
import ConfirmDialog from "@/components/ui/ConfirmDialog.vue";
import PromptDialog from "@/components/ui/PromptDialog.vue";
import ToastRegion from "@/components/ui/ToastRegion.vue";
import { useConfirm } from "@/stores/confirm";
import { useToasts } from "@/stores/toasts";

// Se monta una vez en AppShell: ninguna pantalla declara sus propios diálogos ni avisos.
const toasts = useToasts();
const { estado } = useConfirm();
</script>

<template>
  <ToastRegion
    :toasts="toasts.visibles.value"
    @cerrar="toasts.descartar"
    @pausar="toasts.pausar"
    @reanudar="toasts.reanudar"
  />
  <ConfirmDialog
    v-if="estado.actual?.tipo === 'confirmar'"
    abierto
    :titulo="estado.actual.opciones.titulo"
    :mensaje="estado.actual.opciones.mensaje"
    :confirmar="estado.actual.opciones.confirmar"
    :cancelar="estado.actual.opciones.cancelar"
    :variante="estado.actual.opciones.variante"
    @aceptar="estado.actual.resolver(true)"
    @cancelar="estado.actual.resolver(false)"
  />
  <PromptDialog
    v-if="estado.actual?.tipo === 'texto'"
    abierto
    :titulo="estado.actual.opciones.titulo"
    :mensaje="estado.actual.opciones.mensaje"
    :etiqueta="estado.actual.opciones.etiqueta"
    :placeholder="estado.actual.opciones.placeholder"
    :confirmar="estado.actual.opciones.confirmar"
    :cancelar="estado.actual.opciones.cancelar"
    @aceptar="estado.actual.resolver($event)"
    @cancelar="estado.actual.resolver(null)"
  />
</template>
