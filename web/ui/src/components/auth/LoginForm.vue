<script setup lang="ts">
import { ref } from "vue";
import BrandMark from "@/components/layout/BrandMark.vue";
import Button from "@/components/ui/Button.vue";
import TextField from "@/components/ui/TextField.vue";

// Formulario de inicio de sesión. No sabe cómo se autentica: avisa los datos y muestra el error y el estado de envío.
defineProps<{ enviando: boolean; error: string | null }>();
const emit = defineEmits<{ entrar: [datos: { nombre: string; clave: string }] }>();

const nombre = ref("");
const clave = ref("");
</script>

<template>
  <form class="rg-login__card" @submit.prevent="emit('entrar', { nombre, clave })">
    <BrandMark />
    <p class="rg-login__lead">Inicia sesión para ver tus proyectos.</p>
    <TextField v-model="nombre" etiqueta="Usuario" autocomplete="username" autofocus required ancho="completo" />
    <TextField
      v-model="clave"
      etiqueta="Contraseña"
      tipo="password"
      autocomplete="current-password"
      required
      ancho="completo"
    />
    <p v-if="error" class="rg-login__error" role="alert">{{ error }}</p>
    <Button type="submit" variante="primary" :disabled="enviando">{{ enviando ? "Entrando…" : "Entrar" }}</Button>
  </form>
</template>
