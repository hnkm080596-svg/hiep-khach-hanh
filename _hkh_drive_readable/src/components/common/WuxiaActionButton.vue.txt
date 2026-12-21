<script setup lang="ts">
// Action art button backed by zero-stripe 9-slice Wuxia SVG frames (primary gold, secondary ink, danger cinnabar, pressed).
import { wuxiaControlSvgUrl } from '@/ui/wuxiaChrome'

withDefaults(
  defineProps<{
    gold?: boolean
    danger?: boolean
    disabled?: boolean
    filterArt?: boolean
  }>(),
  {
    gold: true,
    danger: false,
    disabled: false,
    filterArt: true,
  },
)

const emit = defineEmits<{ (e: 'click', event: MouseEvent): void }>()
const primaryUrl = wuxiaControlSvgUrl('btn9-primary')
const secondaryUrl = wuxiaControlSvgUrl('btn9-secondary')
const dangerUrl = wuxiaControlSvgUrl('btn9-danger')
const pressedUrl = wuxiaControlSvgUrl('btn9-pressed')
</script>

<template>
  <button
    type="button"
    class="wx-action-btn"
    :class="{
      gold: gold && !danger && !disabled,
      danger,
      'filter-art': filterArt,
    }"
    :style="{
      '--wx-act-primary': `url('${primaryUrl}')`,
      '--wx-act-secondary': `url('${secondaryUrl}')`,
      '--wx-act-danger': `url('${dangerUrl}')`,
      '--wx-act-pressed': `url('${pressedUrl}')`,
    }"
    :disabled="disabled"
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>

<style scoped>
.wx-action-btn {
  position: relative;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  min-width: 0;
  min-height: 36px;
  padding: 7px 16px;
  border: 0;
  background: transparent;
  color: #f2e3c2;
  text-shadow: 0 1px 2px rgba(20, 12, 4, 0.85);
  font: 700 14px/1.28 var(--pc-font-body, 'PC Paper Serif', serif);
  cursor: pointer;
  transition: filter 120ms ease, transform 90ms ease;
}

.wx-action-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  border-style: solid;
  border-color: transparent;
  border-width: 14px 20px;
  border-image-source: var(--wx-act-secondary);
  border-image-slice: 18 26 fill;
  border-image-width: 14px 20px;
  border-image-repeat: stretch;
}

.wx-action-btn.filter-art {
  min-height: 32px;
  padding: 5px 14px;
}

.wx-action-btn.filter-art::before {
  border-width: 11px 16px;
  border-image-width: 11px 16px;
}

.wx-action-btn.gold:not(.filter-art),
.wx-action-btn.filter-art.gold {
  color: #fff6de;
  text-shadow: 0 1px 3px rgba(24, 14, 4, 0.88);
}

.wx-action-btn.gold:not(.filter-art)::before,
.wx-action-btn.filter-art.gold::before {
  border-image-source: var(--wx-act-primary);
}

.wx-action-btn.danger,
.wx-action-btn.filter-art.danger {
  color: #ffe3d8;
  text-shadow: 0 1px 3px rgba(28, 6, 6, 0.88);
}

.wx-action-btn.danger::before,
.wx-action-btn.filter-art.danger::before {
  border-image-source: var(--wx-act-danger);
}

.wx-action-btn:not(:disabled):hover {
  color: #fff9e8;
}

.wx-action-btn:not(:disabled):not(.danger):hover::before {
  border-image-source: var(--wx-act-primary);
  filter: brightness(1.08) drop-shadow(0 0 4px rgba(239, 195, 100, 0.45));
}

.wx-action-btn.danger:not(:disabled):hover::before {
  border-image-source: var(--wx-act-danger);
  filter: brightness(1.12) drop-shadow(0 0 4px rgba(214, 84, 72, 0.45));
}

.wx-action-btn:not(:disabled):active {
  color: #f2e3c2;
  transform: translateY(1px);
}

.wx-action-btn:not(:disabled):active::before {
  border-image-source: var(--wx-act-pressed);
  filter: none;
}

.wx-action-btn:focus-visible {
  outline: 2px solid var(--hk-gold-bright);
  outline-offset: 2px;
}

.wx-action-btn:disabled {
  opacity: 0.72;
  filter: grayscale(1) contrast(0.95) brightness(0.76);
  color: #e0dad0;
  cursor: not-allowed;
}
</style>
