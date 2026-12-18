<script setup lang="ts">
// Circular gold-rimmed Wuxia corner (?) help seal button displaying mechanics guide via global Tooltip.
// Hovering opens transiently; clicking pins open until second click, outside click, or Escape.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip, type WuxiaTooltipPayload } from '@/composables/useTooltip'

const props = withDefaults(
  defineProps<{
    tooltip: WuxiaTooltipPayload
    variant?: 'paper' | 'dark'
    testId?: string
  }>(),
  {
    variant: 'dark',
    testId: 'wx-panel-help-btn',
  },
)

const { t, te } = useI18n()
const { content, reference, showTooltip, hideTooltip } = useTooltip()
const btnRef = ref<HTMLButtonElement | null>(null)
const pinned = ref(false)
let detachOutsideListener: (() => void) | null = null

const isActive = computed(() => content.value !== null && reference.value === btnRef.value)
const ariaLabel = computed(() => (te('common.helpGuideLabel') ? t('common.helpGuideLabel') : '?'))

function clearOutsideListener(): void {
  detachOutsideListener?.()
  detachOutsideListener = null
}

function openHelpTooltip(): void {
  showTooltip(btnRef.value, props.tooltip)
}

function onTransientClose(): void {
  if (!pinned.value) hideTooltip()
}

function onToggleClick(): void {
  if (pinned.value && isActive.value) {
    pinned.value = false
    hideTooltip()
    return
  }
  pinned.value = true
  openHelpTooltip()
}

function closeAndUnpin(): void {
  pinned.value = false
  clearOutsideListener()
  if (isActive.value) hideTooltip()
}

watch(isActive, (active) => {
  if (!active) {
    pinned.value = false
    clearOutsideListener()
  }
})

watch(pinned, (isPinned) => {
  clearOutsideListener()
  if (!isPinned || typeof window === 'undefined') return
  const onOutsidePointerDown = (event: PointerEvent) => {
    const target = event.target
    if (btnRef.value && target instanceof Node && btnRef.value.contains(target)) return
    pinned.value = false
    hideTooltip()
  }
  window.addEventListener('pointerdown', onOutsidePointerDown, true)
  detachOutsideListener = () => {
    window.removeEventListener('pointerdown', onOutsidePointerDown, true)
  }
})

onDeactivated(closeAndUnpin)
onBeforeUnmount(closeAndUnpin)
</script>

<template>
  <button
    ref="btnRef"
    type="button"
    class="wx-help-btn"
    :class="[variant === 'paper' ? 'wx-help-btn--paper' : 'wx-help-btn--dark', { 'is-active': isActive }]"
    :aria-label="ariaLabel"
    :aria-expanded="isActive"
    :data-testid="testId"
    @mouseenter="openHelpTooltip"
    @focus="openHelpTooltip"
    @mouseleave="onTransientClose"
    @blur="onTransientClose"
    @click.stop="onToggleClick"
  >
    <span class="wx-help-btn__glyph" aria-hidden="true">?</span>
  </button>
</template>

<style scoped>
.wx-help-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 50%;
  cursor: pointer;
  flex-shrink: 0;
  font-family: var(--hk-font-display, 'PC Paper Serif', serif);
  font-size: 15px;
  font-weight: 800;
  line-height: 1;
  transition:
    transform 130ms ease,
    border-color 130ms ease,
    box-shadow 130ms ease,
    color 130ms ease,
    filter 130ms ease;
}

.wx-help-btn--dark {
  border: 1.5px solid #c9a640;
  background: radial-gradient(circle at 38% 32%, #312718 0%, #141916 100%);
  color: #f6dc93;
  box-shadow:
    inset 0 0 0 1px rgba(245, 211, 126, 0.22),
    0 2px 7px rgba(0, 0, 0, 0.45);
}

.wx-help-btn--dark:hover,
.wx-help-btn--dark:focus-visible,
.wx-help-btn--dark.is-active {
  outline: none;
  border-color: #ffe39c;
  color: #fff6dc;
  transform: scale(1.06);
  box-shadow:
    inset 0 0 0 1px rgba(255, 232, 168, 0.45),
    0 0 12px rgba(235, 195, 96, 0.45);
}

.wx-help-btn--paper {
  border: 1.5px solid #966f2b;
  background: radial-gradient(circle at 38% 32%, #fcf2dc 0%, #e4cfa2 100%);
  color: #3d2810;
  box-shadow:
    inset 0 0 0 1px rgba(255, 248, 228, 0.72),
    0 2px 6px rgba(52, 36, 16, 0.24);
}

.wx-help-btn--paper:hover,
.wx-help-btn--paper:focus-visible,
.wx-help-btn--paper.is-active {
  outline: none;
  border-color: #c28e2e;
  color: #261606;
  transform: scale(1.06);
  box-shadow:
    inset 0 0 0 1px rgba(255, 250, 236, 0.9),
    0 0 10px rgba(196, 146, 52, 0.46);
}

.wx-help-btn__glyph {
  display: block;
  transform: translateY(-0.5px);
}
</style>
