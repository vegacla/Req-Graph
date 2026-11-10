<script setup lang="ts">
import { ref } from "vue";

// Manija para cambiar el ancho del panel de detalle: con el mouse (arrastrar; doble clic restablece) y con el
// teclado (flechas y Inicio). No conoce los límites: emite lo que ocurrió y quien la usa decide el ancho.
defineProps<{ valor: number; min: number; max: number }>();
const emit = defineEmits<{
  mover: [clientX: number];
  terminar: [];
  paso: [direccion: -1 | 1];
  restablecer: [];
}>();

const arrastrando = ref(false);
const manija = ref<HTMLElement | null>(null);

function iniciar(e: PointerEvent) {
  manija.value?.setPointerCapture(e.pointerId);
  arrastrando.value = true;
  document.body.classList.add("rg-is-dragging");
}
function mover(e: PointerEvent) {
  if (arrastrando.value) emit("mover", e.clientX);
}
function soltar(e: PointerEvent) {
  if (!arrastrando.value) return;
  manija.value?.releasePointerCapture(e.pointerId);
  arrastrando.value = false;
  document.body.classList.remove("rg-is-dragging");
  emit("terminar");
}
function teclear(e: KeyboardEvent) {
  if (e.key === "ArrowLeft") emit("paso", 1);
  else if (e.key === "ArrowRight") emit("paso", -1);
  else if (e.key === "Home") emit("restablecer");
  else return;
  e.preventDefault();
}
</script>

<template>
  <div
    ref="manija"
    :class="['rg-splitter', { 'rg-splitter--active': arrastrando }]"
    role="separator"
    aria-orientation="vertical"
    aria-label="Ancho del panel"
    tabindex="0"
    title="Arrastra para cambiar el ancho (doble clic: restablecer)"
    :aria-valuenow="valor"
    :aria-valuemin="min"
    :aria-valuemax="max"
    @pointerdown="iniciar"
    @pointermove="mover"
    @pointerup="soltar"
    @pointercancel="soltar"
    @dblclick="emit('restablecer')"
    @keydown="teclear"
  />
</template>
