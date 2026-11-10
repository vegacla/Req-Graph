<script setup lang="ts">
import { ref } from "vue";
import { api } from "@/api/endpoints";
import LoginForm from "@/components/auth/LoginForm.vue";
import { navegar } from "@/stores/navegacion";

const enviando = ref(false);
const error = ref<string | null>(null);

async function entrar(datos: { nombre: string; clave: string }) {
  enviando.value = true;
  error.value = null;
  try {
    await api.login(datos.nombre, datos.clave);
    navegar.ir("/"); // la raíz reabre el último proyecto
  } catch (e) {
    error.value = (e as Error).message || "No se pudo iniciar sesión";
    enviando.value = false;
  }
}
</script>

<template>
  <main class="rg-login">
    <LoginForm :enviando="enviando" :error="error" @entrar="entrar" />
  </main>
</template>
