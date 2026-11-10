<script setup lang="ts">
withDefaults(
  defineProps<{
    variante?: "default" | "primary" | "ghost";
    type?: "button" | "submit";
    disabled?: boolean;
    pequeno?: boolean;
    autofocus?: boolean;
  }>(),
  { variante: "default", type: "button" },
);
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    :autofocus="autofocus || undefined"
    :class="['rg-button', `rg-button--${variante}`, { 'rg-button--small': pequeno }]"
  >
    <slot />
  </button>
</template>
