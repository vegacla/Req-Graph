<script setup lang="ts">
import type { CajaGrafo } from "@/ui/types";

// Una caja del grafo. Es un grupo SVG con rol de botón: se activa con clic, Enter o espacio, y su botón de plegado
// (+ / −) es otro botón. `data-no-pan` evita que arrastrar una caja desplace el lienzo.
const props = defineProps<{ caja: CajaGrafo; ancho: number; alto: number; tabulable: boolean }>();
const emit = defineEmits<{ seleccionar: [id: string]; alternar: [id: string] }>();

const clases = () => [
  "rg-graph-node",
  `rg-graph-node--${props.caja.tipo}`,
  {
    "rg-graph-node--deleted": props.caja.eliminado,
    "rg-graph-node--selected": props.caja.seleccionado,
    [`rg-graph-node--diff-${props.caja.diff}`]: !!props.caja.diff,
  },
];
</script>

<template>
  <g
    :class="clases()"
    role="button"
    data-no-pan
    :data-id="caja.id"
    :tabindex="tabulable ? 0 : -1"
    :aria-pressed="caja.seleccionado"
    :aria-label="`${caja.id}: ${caja.tituloCompleto}`"
    @click="emit('seleccionar', caja.id)"
    @dblclick="caja.tipo === 'modulo' && emit('alternar', caja.id)"
    @keydown.enter.prevent="emit('seleccionar', caja.id)"
    @keydown.space.prevent="emit('seleccionar', caja.id)"
  >
    <title>{{ caja.tituloCompleto }}</title>
    <rect :x="caja.x" :y="caja.y" :width="ancho" :height="alto" rx="8" />
    <text class="rg-graph-node__title" :x="caja.x + 12" :y="caja.y + 19">{{ caja.titulo }}</text>
    <text class="rg-graph-node__sub" :x="caja.x + 12" :y="caja.y + 35">{{ caja.sub }}</text>
  </g>
  <g
    v-if="caja.toggle"
    class="rg-graph-toggle"
    role="button"
    data-no-pan
    tabindex="-1"
    :aria-label="`${caja.toggle.cerrado ? 'Abrir' : 'Cerrar'} ${caja.id}`"
    :aria-expanded="!caja.toggle.cerrado"
    @click.stop="emit('alternar', caja.id)"
  >
    <circle class="rg-graph-toggle__circle" :cx="caja.x + ancho" :cy="caja.y + alto / 2" r="8" />
    <text class="rg-graph-toggle__sign" :x="caja.x + ancho" :y="caja.y + alto / 2 + 4" text-anchor="middle">{{
      caja.toggle.cerrado ? "+" : "−"
    }}</text>
  </g>
</template>
