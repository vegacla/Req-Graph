<script setup lang="ts">
import { ref } from "vue";
const n = ref(1);
</script>
<template>
  <button @click="n++">{{ n }}</button>
</template>
