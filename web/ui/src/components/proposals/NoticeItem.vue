<script setup lang="ts">
import type { AvisoVM } from "@/ui/types";

// Un aviso de parecido del detector, con el veredicto del agente: «solape» (con su pregunta) o «distintos».
defineProps<{ aviso: AvisoVM }>();
</script>

<template>
  <li :class="['rg-notice-item', aviso.veredicto ? `rg-notice-item--${aviso.veredicto}` : 'rg-notice-item--pending']">
    {{ aviso.mensaje }}
    <template v-if="aviso.veredicto === 'solape'">
      <b class="rg-notice-item__verdict"
        >→ solape<template v-if="aviso.pregunta"> ({{ aviso.pregunta }})</template>:</b
      >
      {{ aviso.nota }}
    </template>
    <span v-else-if="aviso.veredicto === 'distintos'" class="rg-notice-item__note">
      — el agente lo descartó (distintos): {{ aviso.nota }}
    </span>
  </li>
</template>
