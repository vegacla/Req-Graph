<script setup lang="ts">
import Button from "@/components/ui/Button.vue";

defineProps<{ nombre: string | null; rol: string }>();
const emit = defineEmits<{ salir: [] }>();
</script>

<template>
  <div v-if="nombre" class="rg-session">
    <span class="rg-session__who">{{ nombre }} · {{ rol }}</span>
    <Button pequeno @click="emit('salir')">Salir</Button>
  </div>
</template>
