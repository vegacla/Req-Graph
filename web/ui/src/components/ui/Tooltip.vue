<script setup lang="ts">
import { nextTick, ref, watch } from "vue";
import { posicionarFlotante } from "@/composables/useCssVars";

const props = defineProps<{ visible: boolean; ancla: HTMLElement | null; id?: string }>();
const flotante = ref<HTMLElement | null>(null);

watch(
  () => [props.visible, props.ancla],
  async () => {
    if (!props.visible) return;
    await nextTick();
    posicionarFlotante(flotante.value, props.ancla);
  },
  { immediate: true },
);
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" :id="id" ref="flotante" class="rg-tooltip" role="tooltip"><slot /></div>
  </Teleport>
</template>
