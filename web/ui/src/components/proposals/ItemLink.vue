<script setup lang="ts">
import { ref } from "vue";
import type { ItemVM } from "@/ui/types";
import Tooltip from "@/components/ui/Tooltip.vue";

// Enlace a un ítem afectado por una pregunta. Al pasar el mouse o enfocarlo muestra el texto original del ítem;
// si el ítem ya está en el grafo, un clic lo selecciona.
const props = defineProps<{ item: ItemVM }>();
const emit = defineEmits<{ ir: [id: string] }>();

const boton = ref<HTMLElement | null>(null);
const visible = ref(false);
const idTooltip = `item-${props.item.id}-${Math.random().toString(36).slice(2, 7)}`;
</script>

<template>
  <button
    ref="boton"
    type="button"
    :class="['rg-link', 'rg-item-link', { 'rg-item-link--graph': item.enGrafo }]"
    :aria-describedby="visible ? idTooltip : undefined"
    @mouseenter="visible = true"
    @mouseleave="visible = false"
    @focus="visible = true"
    @blur="visible = false"
    @click="item.enGrafo && emit('ir', item.id)"
  >
    {{ item.etiqueta }}
  </button>
  <Tooltip :visible="visible" :ancla="boton" :id="idTooltip">
    <strong>{{ item.id }} · {{ item.titulo }}</strong>
    <div v-if="item.descripcion" class="rg-item-link__text">{{ item.descripcion }}</div>
    <ul v-if="item.criterios.length" class="rg-item-link__criteria">
      <li v-for="(c, i) in item.criterios" :key="i">{{ c }}</li>
    </ul>
  </Tooltip>
</template>
