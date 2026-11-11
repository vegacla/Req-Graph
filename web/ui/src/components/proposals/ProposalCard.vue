<script setup lang="ts">
import type { Borrador, PreguntaVM, PropuestaVM, Rol } from "@/ui/types";
import Button from "@/components/ui/Button.vue";
import Chip from "@/components/ui/Chip.vue";
import RefText from "@/components/ui/RefText.vue";
import NoteBlock from "@/components/detail/NoteBlock.vue";
import ChangeList from "./ChangeList.vue";
import CliCommand from "./CliCommand.vue";
import CommentItem from "./CommentItem.vue";
import QuestionCard from "./QuestionCard.vue";

// Una propuesta del agente: qué cambiaría, sus avisos de parecido y sus preguntas. Aprobarla o rechazarla se hace
// con la CLI, y por eso el admin ve el comando.
defineProps<{
  propuesta: PropuestaVM;
  borradores: Record<string, Borrador>;
  errores: Record<string, string>;
}>();
const emit = defineEmits<{
  cambiar: [clave: string, cambio: Partial<Borrador>];
  responder: [pregunta: PreguntaVM];
  comentar: [pregunta: PreguntaVM];
  redirigir: [pregunta: PreguntaVM, destino: Rol];
  editar: [pregunta: PreguntaVM];
  cancelar: [clave: string];
  comentarPropuesta: [id: string];
  ir: [id: string];
}>();

const vacio: Borrador = { opcion: null, texto: "" };
</script>

<template>
  <article class="rg-proposal" :aria-label="`Propuesta ${propuesta.id}`">
    <header class="rg-proposal__head">
      <span>{{ propuesta.id }}</span>
      <span>· {{ propuesta.fecha }}</span>
      <span v-if="propuesta.autor">· {{ propuesta.autor }}</span>
      <Chip v-if="propuesta.desactualizada" tono="aviso">el grafo cambió desde entonces</Chip>
      <Chip v-if="propuesta.noAplicable" tono="peligro">ya no se puede aplicar</Chip>
      <Chip v-if="propuesta.fase">{{ propuesta.fase }}</Chip>
    </header>
    <div class="rg-proposal__motive"><RefText :texto="propuesta.motivo" /></div>
    <NoteBlock v-if="propuesta.nota" :nota="propuesta.nota" />
    <div v-if="propuesta.origen" class="rg-proposal__origin">{{ propuesta.origen }}</div>
    <ChangeList :cambios="propuesta.cambios" :errores="propuesta.errores" :avisos="propuesta.avisos" />
    <div class="rg-proposal__questions">
      <CommentItem v-for="(c, i) in propuesta.comentarios" :key="`c${i}`" :autor="c.autor" :texto="c.texto" />
      <Button v-if="propuesta.puedeComentar" pequeno @click="emit('comentarPropuesta', propuesta.id)"
        >Comentar la propuesta</Button
      >
      <p v-if="propuesta.sinPreguntas" class="rg-proposal__empty">{{ propuesta.sinPreguntas }}</p>
      <QuestionCard
        v-for="q in propuesta.preguntas"
        :key="q.clave"
        :pregunta="q"
        :opcion="(borradores[q.clave] ?? vacio).opcion"
        :texto="(borradores[q.clave] ?? vacio).texto"
        :error="errores[q.clave] ?? null"
        @update:opcion="emit('cambiar', q.clave, { opcion: $event })"
        @update:texto="emit('cambiar', q.clave, { texto: $event })"
        @responder="emit('responder', q)"
        @comentar="emit('comentar', q)"
        @redirigir="emit('redirigir', q, $event)"
        @editar="emit('editar', q)"
        @cancelar="emit('cancelar', q.clave)"
        @ir="emit('ir', $event)"
      />
    </div>
    <CliCommand v-if="propuesta.puedeComentar" :comando="propuesta.comando" />
  </article>
</template>
