<script setup lang="ts">
import { TEXTOS } from "@/ui/labels";
</script>

<template>
  <div class="rg-brand">
    {{ TEXTOS.marca[0] }}<span class="rg-brand__dot">{{ TEXTOS.marca[1] }}</span
    >{{ TEXTOS.marca[2] }}
  </div>
</template>
