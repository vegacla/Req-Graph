<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { fijarVariables } from "@/composables/useCssVars";

// Estructura de la página: cabecera arriba y, debajo, el panel principal y el de detalle separados por una manija.
// El ancho del panel de detalle se pasa como variable CSS (--panel-w), no como estilo en la plantilla.
const props = defineProps<{ anchoPanel: number }>();
const principal = ref<HTMLElement | null>(null);

const aplicar = () => fijarVariables(principal.value, { "--panel-w": `${props.anchoPanel}px` });
onMounted(aplicar);
watch(() => props.anchoPanel, aplicar, { flush: "post" });

/** Medidas del contenedor para limitar el ancho del panel al arrastrar. */
defineExpose({
  caja: () => principal.value?.getBoundingClientRect() ?? null,
});
</script>

<template>
  <div class="rg-app">
    <slot name="header" />
    <main ref="principal" class="rg-app__main"><slot /></main>
    <slot name="overlay" />
  </div>
</template>
