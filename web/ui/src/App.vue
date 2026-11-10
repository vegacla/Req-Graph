<script setup lang="ts">
import ThemeSwitch from "@/components/header/ThemeSwitch.vue";
import { useTheme } from "@/stores/theme";

const tema = useTheme();
</script>

<template>
  <ThemeSwitch :model-value="tema.estado.tema" @update:model-value="tema.fijar" />
</template>
