<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { fijarVariables } from "@/composables/useCssVars";

// Un panel con barra de título y cuerpo desplazable. `escala` es el tamaño de letra del panel (1 = 100%) y se pasa
// como variable CSS (--k).
const props = withDefaults(defineProps<{ titulo: string; escala?: number; variante?: "lienzo" | "detalle" }>(), {
  escala: 1,
  variante: "lienzo",
});
const cuerpo = ref<HTMLElement | null>(null);

const aplicar = () => fijarVariables(cuerpo.value, { "--k": props.escala });
onMounted(aplicar);
watch(() => props.escala, aplicar, { flush: "post" });
defineExpose({ cuerpo: () => cuerpo.value });
</script>

<template>
  <section :class="['rg-pane', `rg-pane--${variante}`]">
    <div class="rg-pane__bar">
      <h2 class="rg-pane__title">{{ titulo }}</h2>
      <slot name="acciones" />
    </div>
    <div ref="cuerpo" class="rg-pane__body"><slot /></div>
  </section>
</template>
