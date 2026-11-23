<script setup lang="ts">
// Root shell composing the world viewport.
import WorldViewport from '@/components/world/WorldViewport.vue'
</script>

<template>
  <WorldViewport />
</template>

<style>
html,
body,
#app {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: #101412;
}
</style>
