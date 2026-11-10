<script setup lang="ts">
export type NombreIcono = "caret" | "search" | "close" | "plus" | "minus" | "fit";
defineProps<{ nombre: NombreIcono }>();
</script>

<template>
  <svg
    class="rg-icon"
    viewBox="0 0 16 16"
    width="14"
    height="14"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-if="nombre === 'caret'" d="M3.5 6l4.5 4.5L12.5 6" />
    <template v-else-if="nombre === 'search'">
      <circle cx="7" cy="7" r="5" />
      <path d="M11 11l4 4" />
    </template>
    <path v-else-if="nombre === 'close'" d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
    <path v-else-if="nombre === 'plus'" d="M8 3v10M3 8h10" />
    <path v-else-if="nombre === 'minus'" d="M3 8h10" />
    <path v-else d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
  </svg>
</template>
