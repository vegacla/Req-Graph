<script setup lang="ts">
import Kbd from "@/components/ui/Kbd.vue";
</script>

<template>
  <div class="rg-help">
    <p>Selecciona un nodo para ver su detalle y su historial completo.</p>
    <p>
      El grafo se modifica con la CLI <code>req</code>, normalmente desde un LLM. Se actualiza solo cuando hay cambios.
    </p>
    <p><Kbd>/</Kbd> buscar · <Kbd>Esc</Kbd> cerrar búsqueda · <Kbd>↑</Kbd><Kbd>↓</Kbd> navegar resultados</p>
    <p>
      En el árbol: <Kbd>↑</Kbd><Kbd>↓</Kbd> mueven el foco, <Kbd>→</Kbd><Kbd>←</Kbd> abren y cierran, y
      <Kbd>Enter</Kbd> selecciona.
    </p>
  </div>
</template>
