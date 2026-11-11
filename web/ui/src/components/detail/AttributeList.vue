<script setup lang="ts">
defineProps<{ atributos: { clave: string; valor: string }[] }>();
</script>

<template>
  <section v-if="atributos.length" class="rg-detail-section">
    <h4 class="rg-detail-section__title">Atributos</h4>
    <dl class="rg-attribute-list">
      <div v-for="a in atributos" :key="a.clave" class="rg-attribute">
        <dt class="rg-attribute__key">{{ a.clave }}</dt>
        <dd class="rg-attribute__value">{{ a.valor }}</dd>
      </div>
    </dl>
  </section>
</template>
