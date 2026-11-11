<script setup lang="ts">
import type { PreguntaVM, Rol } from "@/ui/types";
import Button from "@/components/ui/Button.vue";
import Chip from "@/components/ui/Chip.vue";
import RefText from "@/components/ui/RefText.vue";
import AffectedItems from "./AffectedItems.vue";
import AnswerForm from "./AnswerForm.vue";
import ClientAnswer from "./ClientAnswer.vue";
import CommentItem from "./CommentItem.vue";
import DecisionBlock from "./DecisionBlock.vue";

// Una pregunta de una propuesta con sus ítems afectados, lo ya decidido o respondido, y el formulario.
// Si ya está decidida no muestra formulario: solo la decisión y un botón «Editar».
defineProps<{ pregunta: PreguntaVM; opcion: string | null; texto: string; error: string | null }>();
const emit = defineEmits<{
  "update:opcion": [id: string];
  "update:texto": [texto: string];
  responder: [];
  comentar: [];
  redirigir: [destino: Rol];
  editar: [];
  cancelar: [];
  ir: [id: string];
}>();
</script>

<template>
  <section class="rg-question" :aria-label="`Pregunta ${pregunta.id}`">
    <div class="rg-question__head">
      <b>{{ pregunta.id }}</b> · <RefText :texto="pregunta.texto" />
      <Chip :tono="pregunta.estadoTono">{{ pregunta.estadoEtiqueta }}</Chip>
      <Chip v-if="pregunta.dirigidaCliente">dirigida al cliente</Chip>
    </div>
    <AffectedItems :items="pregunta.items" @ir="emit('ir', $event)" />
    <div v-if="pregunta.contexto" class="rg-question__context"><RefText :texto="pregunta.contexto" /></div>
    <div v-if="pregunta.sugerencia" class="rg-question__context">{{ pregunta.sugerencia }}</div>
    <DecisionBlock v-if="pregunta.decision" :autor="pregunta.decision.autor" :texto="pregunta.decision.texto" />
    <ClientAnswer v-for="(r, i) in pregunta.respuestas" :key="`r${i}`" :autor="r.autor" :texto="r.texto" />
    <CommentItem v-for="(c, i) in pregunta.comentarios" :key="`c${i}`" :autor="c.autor" :texto="c.texto" />
    <AnswerForm
      v-if="pregunta.formulario"
      :formulario="pregunta.formulario"
      :nombre="`opcion-${pregunta.clave}`"
      :opcion="opcion"
      :texto="texto"
      :error="error"
      @update:opcion="emit('update:opcion', $event)"
      @update:texto="emit('update:texto', $event)"
      @responder="emit('responder')"
      @comentar="emit('comentar')"
      @redirigir="emit('redirigir', $event)"
      @cancelar="emit('cancelar')"
    />
    <div v-else-if="pregunta.puedeEditar" class="rg-question__actions">
      <Button pequeno @click="emit('editar')">Editar</Button>
    </div>
  </section>
</template>
