<script setup lang="ts">
// Chamfered zero-seam vector tab/chip/toggle button implementing all 6 interactive visual states (Owner 19).
import { wuxiaControlSvgUrl } from '@/ui/wuxiaChrome'

withDefaults(
  defineProps<{
    selected?: boolean
    locked?: boolean
    disabled?: boolean
  }>(),
  {
    selected: false,
    locked: false,
    disabled: false,
  },
)

const emit = defineEmits<{ (e: 'click', event: MouseEvent): void }>()
const normalFrame = wuxiaControlSvgUrl('tab-frame-normal-v2')
const selectedFrame = wuxiaControlSvgUrl('tab-frame-selected-v2')
</script>

<template>
  <button
    type="button"
    class="wx-tab-btn"
    :class="{ selected, locked }"
    :aria-pressed="selected"
    :disabled="disabled || locked"
    :style="{
      '--tab-frame': `url('${normalFrame}')`,
      '--tab-selected-art': `url('${selectedFrame}')`,
    }"
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>

<style scoped>
.wx-tab-btn {
  position: relative;
  isolation: isolate;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #f3dfb5;
  font: 700 14px/1.28 var(--pc-font-body, 'PC Paper Serif', serif);
  white-space: nowrap;
  cursor: pointer;
}

.wx-tab-btn::after {
  content: '';
  position: absolute;
  inset: 1px;
  z-index: -2;
  background: linear-gradient(180deg, rgba(28, 34, 30, 0.96) 0%, rgba(14, 19, 16, 0.98) 58%, rgba(20, 25, 22, 0.96) 100%);
  box-shadow:
    inset 0 1px 0 rgba(242, 211, 138, 0.14),
    inset 0 -1px 0 rgba(0, 0, 0, 0.48);
  clip-path: polygon(
    7px 0,
    calc(100% - 7px) 0,
    100% 7px,
    100% calc(100% - 7px),
    calc(100% - 7px) 100%,
    7px 100%,
    0 calc(100% - 7px),
    0 7px
  );
  pointer-events: none;
  transition: filter 140ms ease, background 140ms ease;
}

.wx-tab-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border: 12px solid transparent;
  border-image: var(--tab-frame) 12 / 12px stretch;
  pointer-events: none;
  transition: filter 140ms ease;
}

.wx-tab-btn:is(.selected, [aria-pressed='true']) {
  color: #30210e;
}

.wx-tab-btn:is(.selected, [aria-pressed='true'])::before {
  border-image-source: var(--tab-selected-art);
}

.wx-tab-btn:is(.selected, [aria-pressed='true'])::after {
  background: linear-gradient(180deg, #faf0d4 0%, #f1daa7 55%, #e4c17a 100%);
  box-shadow:
    inset 0 1px 0 rgba(255, 252, 238, 0.85),
    inset 0 -2px 5px rgba(158, 112, 36, 0.24);
}

.wx-tab-btn:not(:disabled):hover::before {
  filter: brightness(1.16) drop-shadow(0 0 4px rgba(239, 195, 100, 0.5));
}

.wx-tab-btn:not(:disabled):hover::after {
  filter: brightness(1.08);
}

.wx-tab-btn:not(:disabled):active {
  transform: translateY(1px);
}

.wx-tab-btn:not(:disabled):active::before,
.wx-tab-btn:not(:disabled):active::after {
  filter: brightness(0.88);
}

.wx-tab-btn:focus-visible {
  outline: 2px solid var(--hk-gold-bright);
  outline-offset: 2px;
}

.wx-tab-btn:is(:disabled, .locked) {
  opacity: 0.42;
  cursor: default;
}
</style>
