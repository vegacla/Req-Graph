<script setup lang="ts">
// Galería de componentes (solo en desarrollo: `vp dev` y /gallery.html). Cada variante se muestra en claro y en oscuro.
import { reactive, ref } from "vue";
import Button from "@/components/ui/Button.vue";
import Chip from "@/components/ui/Chip.vue";
import ConfirmDialog from "@/components/ui/ConfirmDialog.vue";
import EmptyState from "@/components/ui/EmptyState.vue";
import ErrorState from "@/components/ui/ErrorState.vue";
import Icon from "@/components/ui/Icon.vue";
import Kbd from "@/components/ui/Kbd.vue";
import LoadingState from "@/components/ui/LoadingState.vue";
import Notice from "@/components/ui/Notice.vue";
import PromptDialog from "@/components/ui/PromptDialog.vue";
import RadioGroup from "@/components/ui/RadioGroup.vue";
import SegmentedControl from "@/components/ui/SegmentedControl.vue";
import SelectField from "@/components/ui/SelectField.vue";
import SwitchField from "@/components/ui/SwitchField.vue";
import TextAreaField from "@/components/ui/TextAreaField.vue";
import TextField from "@/components/ui/TextField.vue";
import Toast from "@/components/ui/Toast.vue";
import Tooltip from "@/components/ui/Tooltip.vue";
import type { Tono } from "@/ui/types";

const TEMAS = ["light", "dark"] as const;
const TONOS: Tono[] = ["neutro", "exito", "info", "aviso", "peligro"];

const estado = reactive({
  vista: "arbol",
  momento: "",
  texto: "",
  nota: "",
  opcion: "a" as string | null,
  encendido: true,
  apagado: false,
});
const confirmacion = ref<"normal" | "destructiva" | null>(null);
const pregunta = ref(false);
const ancla = ref<HTMLElement | null>(null);
const verTooltip = ref(false);
function mostrarTooltip(e: Event) {
  ancla.value = e.currentTarget as HTMLElement;
  verTooltip.value = true;
}
</script>

<template>
  <div class="rg-gallery">
    <section v-for="tema in TEMAS" :key="tema" class="rg-gallery__theme" :data-theme="tema">
      <h1 class="rg-gallery__heading">Tema {{ tema === "light" ? "claro" : "oscuro" }}</h1>

      <h2 class="rg-gallery__title">Botones</h2>
      <div class="rg-gallery__row">
        <Button>Normal</Button>
        <Button variante="primary">Principal</Button>
        <Button variante="ghost">Fantasma</Button>
        <Button pequeno>Pequeño</Button>
        <Button disabled>Deshabilitado</Button>
      </div>

      <h2 class="rg-gallery__title">Chips y marcas</h2>
      <div class="rg-gallery__row">
        <Chip v-for="t in TONOS" :key="t" :tono="t">{{ t }}</Chip>
        <Chip v-for="t in TONOS" :key="`m-${t}`" :tono="t" marca>{{ t }}</Chip>
      </div>

      <h2 class="rg-gallery__title">Avisos</h2>
      <Notice v-for="t in TONOS" :key="t" :tono="t">Aviso de tono {{ t }}</Notice>

      <h2 class="rg-gallery__title">Controles</h2>
      <div class="rg-gallery__row">
        <SegmentedControl
          v-model="estado.vista"
          etiqueta="Vista"
          :opciones="[
            { valor: 'arbol', etiqueta: 'Árbol' },
            { valor: 'grafo', etiqueta: 'Grafo' },
          ]"
        />
        <SelectField
          v-model="estado.momento"
          etiqueta="Ver"
          vacio="Actual"
          :opciones="[
            { valor: 'v1', etiqueta: '⚑ v1', grupo: 'b' },
            { valor: 'cs:2', etiqueta: '#2 · Segundo', grupo: 'c' },
          ]"
          :grupos="{ b: 'Baselines', c: 'Changesets' }"
        />
        <TextField v-model="estado.texto" etiqueta="Nombre" placeholder="tu nombre" />
      </div>
      <TextAreaField v-model="estado.nota" etiqueta="Nota" placeholder="Respuesta o comentario…" />
      <RadioGroup
        v-model="estado.opcion"
        :nombre="`opciones-${tema}`"
        leyenda="Opciones"
        :opciones="[
          { id: 'a', texto: 'Mantener como ítems separados' },
          { id: 'b', texto: 'Es lo mismo: dejar uno solo' },
        ]"
      />
      <div class="rg-gallery__row">
        <SwitchField v-model="estado.encendido" etiqueta="Eliminados" />
        <SwitchField v-model="estado.apagado" etiqueta="Avisos descartados" descripcion="Con una descripción" />
        <span>Atajo <Kbd>/</Kbd> para buscar</span>
        <Icon nombre="caret" /><Icon nombre="search" /><Icon nombre="close" /><Icon nombre="plus" />
        <Icon nombre="minus" /><Icon nombre="fit" />
      </div>

      <h2 class="rg-gallery__title">Estados</h2>
      <EmptyState>El grafo está vacío.</EmptyState>
      <LoadingState />
      <ErrorState>No se pudo cargar.</ErrorState>

      <h2 class="rg-gallery__title">Toasts</h2>
      <div class="rg-gallery__stack">
        <Toast tono="exito" mensaje="Decisión guardada en Q1" />
        <Toast tono="info" mensaje="Pregunta dirigida al cliente" :repeticiones="3" />
        <Toast tono="peligro" mensaje="No se pudo completar la acción" />
      </div>

      <h2 class="rg-gallery__title">Diálogos y tooltip</h2>
      <div class="rg-gallery__row">
        <Button @click="confirmacion = 'normal'">Confirmación</Button>
        <Button @click="confirmacion = 'destructiva'">Confirmación destructiva</Button>
        <Button @click="pregunta = true">Pedir texto</Button>
        <Button @mouseenter="mostrarTooltip" @mouseleave="verTooltip = false">Pasa el mouse</Button>
      </div>
    </section>

    <ConfirmDialog
      :abierto="confirmacion !== null"
      titulo="Dirigir la pregunta al cliente"
      mensaje="El cliente verá esta pregunta y sus opciones, pero no tu decisión ni tus comentarios internos."
      :variante="confirmacion ?? 'normal'"
      confirmar="Dirigir al cliente"
      @aceptar="confirmacion = null"
      @cancelar="confirmacion = null"
    />
    <PromptDialog
      :abierto="pregunta"
      titulo="Comentar la propuesta"
      mensaje="Orienta al agente; no es una decisión."
      etiqueta="Comentario"
      @aceptar="pregunta = false"
      @cancelar="pregunta = false"
    />
    <Tooltip :visible="verTooltip" :ancla="ancla">
      <strong>R-13-19 · Registrar el gasto</strong>
      <p>Anexo Técnico N° 1, ítem 13.19. Clasificación: Indispensable.</p>
    </Tooltip>
  </div>
</template>
