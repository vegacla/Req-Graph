<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import Icon from "@/components/ui/Icon.vue";

// Menú desplegable de ajustes (engranaje): el contenido llega por el slot. Se cierra con Esc, con un clic fuera o al
// salir el foco del menú, y devuelve el foco al botón.
defineProps<{ etiqueta: string }>();
const abierto = ref(false);
const raiz = ref<HTMLElement | null>(null);
const boton = ref<HTMLButtonElement | null>(null);

const cerrar = (devolverFoco = false) => {
  abierto.value = false;
  if (devolverFoco) void nextTick(() => boton.value?.focus());
};
const fuera = (e: Event) => {
  if (raiz.value && !raiz.value.contains(e.target as Node)) cerrar();
};
const tecla = (e: KeyboardEvent) => {
  if (e.key === "Escape") {
    e.stopPropagation();
    cerrar(true);
  }
};
watch(abierto, (v) => {
  if (v) document.addEventListener("pointerdown", fuera);
  else document.removeEventListener("pointerdown", fuera);
});
onBeforeUnmount(() => document.removeEventListener("pointerdown", fuera));
</script>

<template>
  <div ref="raiz" class="rg-settings" @keydown="tecla">
    <button
      ref="boton"
      type="button"
      class="rg-settings__button"
      :aria-label="etiqueta"
      :title="etiqueta"
      :aria-expanded="abierto"
      aria-controls="ajustes-panel"
      @click="abierto = !abierto"
    >
      <Icon nombre="cog" />
    </button>
    <div v-if="abierto" id="ajustes-panel" class="rg-settings__panel" role="group" :aria-label="etiqueta">
      <slot />
    </div>
  </div>
</template>
