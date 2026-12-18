<script setup lang="ts">
// Ornate dialog info-card slice preserving 627:234 aspect with icon square and detail body (Owner 19).
import { wuxiaDialogUrl } from '@/ui/wuxiaChrome'

const cardUrl = wuxiaDialogUrl('info-card-v1')
</script>

<template>
  <div class="wx-ornate-info-card">
    <img class="wx-ornate-info-card__art" :src="cardUrl" alt="" aria-hidden="true" draggable="false" />
    <div v-if="$slots.icon" class="wx-ornate-info-card__icon"><slot name="icon" /></div>
    <div class="wx-ornate-info-card__content"><slot /></div>
  </div>
</template>

<style scoped>
.wx-ornate-info-card {
  position: relative;
  flex: none;
  width: var(--ornate-info-card-width, 100%);
  aspect-ratio: 627 / 234;
}

.wx-ornate-info-card__art {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}

.wx-ornate-info-card__icon {
  position: absolute;
  left: 13.5%;
  top: 14%;
  width: 25%;
  height: 70%;
  display: grid;
  place-items: center;
}

.wx-ornate-info-card__icon :deep(img) {
  max-width: 82%;
  max-height: 82%;
  object-fit: contain;
}

.wx-ornate-info-card__content {
  position: absolute;
  left: 42.5%;
  right: 8.5%;
  top: 30%;
  bottom: 12%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  overflow: hidden;
  color: #302719;
  font-family: var(--hk-font-ui);
  font-size: min(2.7cqh, 14px);
  line-height: 1.45;
}
</style>
