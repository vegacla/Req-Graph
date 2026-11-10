<script setup lang="ts">
import { tonoDiff } from "@/ui/tonos";
import type { FilaArbol } from "@/ui/types";
import Chip from "@/components/ui/Chip.vue";
import Icon from "@/components/ui/Icon.vue";

// Una fila del árbol y, debajo, sus hijos (el componente se llama a sí mismo). Todo llega ya calculado en `fila`.
defineOptions({ name: "TreeNode" });
const props = defineProps<{ fila: FilaArbol; nivel: number; tabulable: string | null }>();
const emit = defineEmits<{
  seleccionar: [id: string];
  alternar: [id: string];
  foco: [id: string];
}>();

const clases = () => [
  "rg-tree-node",
  `rg-tree-node--${props.fila.tipo}`,
  {
    "rg-tree-node--deleted": props.fila.eliminado,
    "rg-tree-node--selected": props.fila.seleccionado,
    [`rg-tree-node--diff-${props.fila.diff}`]: !!props.fila.diff,
  },
];
</script>

<template>
  <li role="none">
    <div
      :class="clases()"
      role="treeitem"
      :data-id="fila.id"
      :aria-level="nivel"
      :aria-selected="fila.seleccionado"
      :aria-expanded="fila.plegable ? !fila.cerrado : undefined"
      :tabindex="tabulable === fila.id ? 0 : -1"
      @click="emit('seleccionar', fila.id)"
      @dblclick="fila.tipo === 'modulo' && emit('alternar', fila.id)"
      @focus="emit('foco', fila.id)"
    >
      <span
        v-if="fila.plegable"
        :class="['rg-tree-node__caret', { 'rg-tree-node__caret--closed': fila.cerrado }]"
        aria-hidden="true"
        @click.stop="emit('alternar', fila.id)"
      >
        <Icon nombre="caret" />
      </span>
      <span v-else class="rg-tree-node__caret" aria-hidden="true" />
      <span class="rg-tree-node__id">{{ fila.id }}</span>
      <span class="rg-tree-node__title">{{ fila.titulo }}</span>
      <Chip v-if="fila.estadoChip">{{ fila.estadoChip }}</Chip>
      <Chip v-if="fila.diff && fila.diffEtiqueta" marca :tono="tonoDiff(fila.diff)">{{ fila.diffEtiqueta }}</Chip>
      <span v-if="fila.cuenta !== null" class="rg-tree-node__count">{{ fila.cuenta }}</span>
    </div>
    <ul v-if="fila.hijos.length" class="rg-tree-node__children" role="group">
      <TreeNode
        v-for="h in fila.hijos"
        :key="h.id"
        :fila="h"
        :nivel="nivel + 1"
        :tabulable="tabulable"
        @seleccionar="emit('seleccionar', $event)"
        @alternar="emit('alternar', $event)"
        @foco="emit('foco', $event)"
      />
    </ul>
  </li>
</template>
