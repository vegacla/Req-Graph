<script setup lang="ts">
export type NombreIcono = "caret" | "search" | "close" | "plus" | "minus" | "fit" | "cog";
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
    <g v-else-if="nombre === 'cog'" transform="translate(8 8) scale(0.6667) translate(-12 -12)" stroke-width="2.7">
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
      />
      <circle cx="12" cy="12" r="3" />
    </g>
    <path v-else d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />
  </svg>
</template>
