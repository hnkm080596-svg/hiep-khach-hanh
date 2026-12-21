<script setup lang="ts">
// Ornate filigree divider slice for modal confirmations and error dialogs (Owner 19).
import { wuxiaDialogUrl } from '@/ui/wuxiaChrome'

const dividerUrl = wuxiaDialogUrl('divider-ornate-v1')
</script>

<template>
  <img class="wx-ornate-divider" :src="dividerUrl" alt="" aria-hidden="true" draggable="false" />
</template>

<style scoped>
.wx-ornate-divider {
  display: block;
  flex: none;
  width: 96%;
  margin: 0.6cqh 0;
  pointer-events: none;
  user-select: none;
}
</style>
