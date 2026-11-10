<script setup lang="ts">
import Icon from "@/components/ui/Icon.vue";

const emit = defineEmits<{ acercar: []; alejar: []; ajustar: [] }>();
</script>

<template>
  <div class="rg-zoom" role="group" aria-label="Zoom del grafo">
    <button type="button" class="rg-zoom__button" title="Acercar" aria-label="Acercar" @click="emit('acercar')">
      <Icon nombre="plus" />
    </button>
    <button type="button" class="rg-zoom__button" title="Alejar" aria-label="Alejar" @click="emit('alejar')">
      <Icon nombre="minus" />
    </button>
    <button type="button" class="rg-zoom__button" title="Ajustar" aria-label="Ajustar" @click="emit('ajustar')">
      <Icon nombre="fit" />
    </button>
  </div>
</template>
