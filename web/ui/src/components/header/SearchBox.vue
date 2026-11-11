<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { TEXTOS } from "@/ui/labels";
import type { ResultadoBusquedaVM } from "@/ui/types";
import Icon from "@/components/ui/Icon.vue";
import TextField from "@/components/ui/TextField.vue";
import SearchResults from "./SearchResults.vue";

// Buscador con lista de resultados. «/» lo enfoca desde cualquier parte; Esc lo cierra; flechas y Enter eligen.
const props = defineProps<{
  modelValue: string;
  resultados: ResultadoBusquedaVM[];
  activo: number;
  abierto: boolean;
}>();
const emit = defineEmits<{
  "update:modelValue": [texto: string];
  elegir: [id: string | null];
  mover: [delta: -1 | 1];
  cerrar: [];
  abrir: [];
}>();

const raiz = ref<HTMLElement | null>(null);
const campo = ref<InstanceType<typeof TextField> | null>(null);

function teclear(e: KeyboardEvent) {
  if (e.key === "Escape") {
    emit("cerrar");
    (e.target as HTMLElement).blur();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    emit("mover", e.key === "ArrowDown" ? 1 : -1);
  } else if (e.key === "Enter" && props.resultados.length) emit("elegir", null);
}

const enCampo = () => campo.value?.$el.querySelector("input") as HTMLInputElement | null;

function atajo(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  const escribiendo = el && /^(input|textarea|select)$/i.test(el.tagName);
  if (e.key === "/" && !escribiendo) {
    e.preventDefault();
    const i = enCampo();
    i?.focus();
    i?.select();
  }
}
function clicFuera(e: MouseEvent) {
  if (!raiz.value?.contains(e.target as Node)) emit("cerrar");
}

onMounted(() => {
  document.addEventListener("keydown", atajo);
  document.addEventListener("click", clicFuera);
});
onBeforeUnmount(() => {
  document.removeEventListener("keydown", atajo);
  document.removeEventListener("click", clicFuera);
});
</script>

<template>
  <div ref="raiz" class="rg-search">
    <Icon nombre="search" />
    <TextField
      ref="campo"
      :model-value="modelValue"
      etiqueta="Buscar por título, descripción, criterio o ID"
      ocultar-etiqueta
      :placeholder="TEXTOS.buscarPlaceholder"
      autocomplete="off"
      ancho="completo"
      tipo="search"
      @update:model-value="emit('update:modelValue', $event)"
      @enfocar="emit('abrir')"
      @teclear="teclear"
    />
    <SearchResults v-if="abierto" :resultados="resultados" :activo="activo" @elegir="emit('elegir', $event)" />
  </div>
</template>
