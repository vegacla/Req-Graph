<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";

// Barra fija sobre el árbol y el grafo: la ayuda de uso o, al comparar, qué significa cada color.
defineProps<{ desde: string | null }>();

const marcas = [
  { tono: "exito", texto: "nuevo" },
  { tono: "aviso", texto: "modificado" },
  { tono: "info", texto: "movido" },
  { tono: "peligro", texto: "eliminado" },
] as const;
</script>

<template>
  <div class="rg-legend">
    <template v-if="desde">
      <span
        >Cambios desde <b class="rg-legend__since">{{ desde }}</b></span
      >
      <span v-for="m in marcas" :key="m.tono" class="rg-legend__item">
        <i :class="['rg-legend__swatch', `rg-legend__swatch--${m.tono}`]" aria-hidden="true" />{{ m.texto }}
      </span>
    </template>
    <span v-else>{{ TEXTOS.leyendaAyuda }}</span>
  </div>
</template>
