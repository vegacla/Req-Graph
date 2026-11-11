<script setup lang="ts">
import type { DetalleVM, EventoVM } from "@/ui/types";
import Notice from "@/components/ui/Notice.vue";
import AttributeList from "./AttributeList.vue";
import ChildrenList from "./ChildrenList.vue";
import CriteriaList from "./CriteriaList.vue";
import DescriptionSection from "./DescriptionSection.vue";
import HistoryTimeline from "./HistoryTimeline.vue";
import NodeHeader from "./NodeHeader.vue";
import SourceList from "./SourceList.vue";
import TagList from "./TagList.vue";

// El detalle completo de un nodo: cabecera, avisos, secciones y su historial.
defineProps<{ detalle: DetalleVM; eventos: EventoVM[]; cargando: boolean; error: string | null }>();
const emit = defineEmits<{ ir: [id: string] }>();
</script>

<template>
  <article class="rg-detail">
    <NodeHeader :detalle="detalle" @ir="emit('ir', $event)" />
    <Notice v-if="detalle.avisoEliminado" tono="peligro">{{ detalle.avisoEliminado }}</Notice>
    <Notice v-if="detalle.avisoCambio" tono="aviso">{{ detalle.avisoCambio }}</Notice>
    <DescriptionSection :texto="detalle.descripcion" />
    <CriteriaList :criterios="detalle.criterios" />
    <TagList :etiquetas="detalle.etiquetas" />
    <AttributeList :atributos="detalle.atributos" />
    <SourceList :fuentes="detalle.fuentes" />
    <ChildrenList v-if="detalle.contiene" :contiene="detalle.contiene" @ir="emit('ir', $event)" />
    <HistoryTimeline :eventos="eventos" :cargando="cargando" :error="error" @ir="emit('ir', $event)" />
  </article>
</template>
