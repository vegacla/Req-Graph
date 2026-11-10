<script setup lang="ts">
import type { FormularioVM, Rol } from "@/ui/types";
import Button from "@/components/ui/Button.vue";
import RadioGroup from "@/components/ui/RadioGroup.vue";
import TextAreaField from "@/components/ui/TextAreaField.vue";

// Formulario de una pregunta: alternativas, nota y acciones. No guarda nada: muestra lo que le llega
// (`opcion` y `texto` son el borrador) y avisa lo que el usuario hace.
defineProps<{ formulario: FormularioVM; nombre: string; opcion: string | null; texto: string; error: string | null }>();
const emit = defineEmits<{
  "update:opcion": [id: string];
  "update:texto": [texto: string];
  responder: [];
  comentar: [];
  redirigir: [destino: Rol];
  cancelar: [];
}>();
</script>

<template>
  <form class="rg-answer-form" @submit.prevent="emit('responder')">
    <RadioGroup
      v-if="formulario.opciones.length"
      :nombre="nombre"
      leyenda="Opciones de la pregunta"
      :opciones="formulario.opciones"
      :model-value="opcion"
      @update:model-value="emit('update:opcion', $event)"
    />
    <TextAreaField
      :model-value="texto"
      etiqueta="Respuesta o comentario"
      ocultar-etiqueta
      :placeholder="formulario.placeholder"
      @update:model-value="emit('update:texto', $event)"
    />
    <p v-if="error" class="rg-answer-form__error" role="alert">{{ error }}</p>
    <div class="rg-answer-form__actions">
      <Button type="submit" variante="primary" pequeno>{{ formulario.etiquetaPrincipal }}</Button>
      <Button v-if="formulario.reabre" pequeno @click="emit('cancelar')">Cancelar</Button>
      <Button v-if="formulario.puedeComentar" pequeno @click="emit('comentar')">Comentar</Button>
      <Button v-if="formulario.puedeRedirigir" pequeno @click="emit('redirigir', formulario.destinoRedireccion)">{{
        formulario.etiquetaRedireccion
      }}</Button>
    </div>
  </form>
</template>
