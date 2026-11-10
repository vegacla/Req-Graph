<script setup lang="ts">
import type { AvisoVM } from "@/ui/types";
import NoticeItem from "./NoticeItem.vue";

// Lo que la propuesta haría en el grafo: errores que impiden aplicarla, avisos de parecido y los cambios.
defineProps<{ cambios: { texto: string; accion: string }[]; errores: string[]; avisos: AvisoVM[] }>();
</script>

<template>
  <ul v-if="cambios.length || errores.length || avisos.length" class="rg-change-list">
    <li v-for="(e, i) in errores" :key="`e${i}`" class="rg-change-list__error">{{ e }}</li>
    <NoticeItem v-for="(a, i) in avisos" :key="`a${i}`" :aviso="a" />
    <li v-for="(c, i) in cambios" :key="`c${i}`">
      <b>{{ c.accion }}</b> {{ c.texto }}
    </li>
  </ul>
</template>
