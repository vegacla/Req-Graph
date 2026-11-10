<script setup lang="ts">
import type { DetalleVM } from "@/ui/types";
import Chip from "@/components/ui/Chip.vue";
import Breadcrumbs from "./Breadcrumbs.vue";

defineProps<{ detalle: Pick<DetalleVM, "id" | "tipo" | "version" | "estado" | "titulo" | "eliminado" | "migas"> }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <header class="rg-node-header">
    <div class="rg-node-header__meta">
      <span>{{ detalle.id }}</span>
      <span>· {{ detalle.tipo }}</span>
      <span>· v{{ detalle.version }}</span>
      <Chip>{{ detalle.estado }}</Chip>
    </div>
    <h3 :class="['rg-node-header__title', { 'rg-node-header__title--deleted': detalle.eliminado }]">
      {{ detalle.titulo }}
    </h3>
    <Breadcrumbs :migas="detalle.migas" @ir="emit('ir', $event)" />
  </header>
</template>
