<script setup lang="ts">
// Whole-image ornate gold/dark dialog action button keeping native aspect ratio and states (Owner 19).
import { computed } from 'vue'
import { wuxiaDialogUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    variant?: 'gold' | 'dark'
    type?: 'button' | 'submit'
    disabled?: boolean
    loading?: boolean
  }>(),
  {
    variant: 'gold',
    type: 'button',
    disabled: false,
    loading: false,
  },
)

const emit = defineEmits<{ (e: 'click', event: MouseEvent): void }>()

const artUrl = computed(() =>
  wuxiaDialogUrl(props.variant === 'gold' ? 'button-gold-v1' : 'button-dark-v1'),
)
const aspectRatio = computed(() => (props.variant === 'gold' ? '269 / 120' : '219 / 120'))
</script>

<template>
  <button
    class="wx-ornate-btn"
    :class="[`wx-ornate-btn--${variant}`, { 'is-loading': loading }]"
    :style="{ aspectRatio }"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
    @click="emit('click', $event)"
  >
    <img class="wx-ornate-btn__art" :src="artUrl" alt="" aria-hidden="true" draggable="false" />
    <span class="wx-ornate-btn__label"><slot /></span>
  </button>
</template>

<style scoped>
.wx-ornate-btn {
  position: relative;
  display: inline-grid;
  place-items: center;
  height: var(--ornate-button-h, 100%);
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  user-select: none;
  transition:
    transform var(--hk-motion-micro) var(--hk-ease-standard),
    opacity var(--hk-motion-micro) var(--hk-ease-standard),
    filter var(--hk-motion-micro) var(--hk-ease-standard);
}

.wx-ornate-btn__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}

.wx-ornate-btn__label {
  position: relative;
  max-width: 88%;
  transform: translateY(-12%);
  font-family: var(--hk-font-display);
  font-weight: 700;
  font-size: var(--ornate-button-label-size, min(4.6cqh, 3.8cqw, 24px));
  letter-spacing: 0.02em;
  line-height: 1.3;
  padding-block: 2px;
  white-space: var(--ornate-button-wrap, nowrap);
  overflow: hidden;
  text-overflow: ellipsis;
}

.wx-ornate-btn--gold .wx-ornate-btn__label {
  color: #fff6dd;
  text-shadow:
    0 1px 2px rgba(74, 38, 0, 0.65),
    0 0 8px rgba(120, 60, 0, 0.35);
}

.wx-ornate-btn--dark .wx-ornate-btn__label {
  color: #f3e7c8;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
}

.wx-ornate-btn:hover:not(:disabled) {
  transform: scale(1.045);
  filter: brightness(1.1) drop-shadow(0 0 8px rgba(232, 195, 90, 0.45));
}

.wx-ornate-btn:active:not(:disabled) {
  transform: scale(0.96);
  filter: brightness(0.88);
}

.wx-ornate-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.wx-ornate-btn:focus-visible {
  outline: 2px solid var(--hk-gold-bright, #e8c35a);
  outline-offset: 2px;
  border-radius: 10px;
}
</style>
