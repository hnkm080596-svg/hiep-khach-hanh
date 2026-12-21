<script setup lang="ts">
// Circular Heart Method slot with single gold ring, 6-tier Chat meteor groove, and floating hover Tooltip.
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '@/composables/useTooltip'
import type { XinfaScrollDef } from '@/core/xinfa/XinfaContracts'
import { wuxiaXinfaBookUrl } from '@/ui/wuxiaChrome'
import { XINFA_QUALITY_STYLES } from './tamPhapViewModel'
import { buildScrollSynergyTooltip } from './xinfaSynergyTooltip'

const CIRCLE_RING_SVG =
  `data:image/svg+xml;utf8,` +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">` +
      `<defs>` +
      `<radialGradient id="bg" cx="50%" cy="46%" r="54%">` +
      `<stop offset="0%" stop-color="#28221c"/>` +
      `<stop offset="72%" stop-color="#171411"/>` +
      `<stop offset="100%" stop-color="#0f0d0a"/>` +
      `</radialGradient>` +
      `<linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">` +
      `<stop offset="0%" stop-color="#f2d68e"/>` +
      `<stop offset="50%" stop-color="#c8a258"/>` +
      `<stop offset="100%" stop-color="#8f6c2f"/>` +
      `</linearGradient>` +
      `</defs>` +
      `<circle cx="120" cy="120" r="115" fill="url(#bg)"/>` +
      `<circle cx="120" cy="120" r="115" fill="none" stroke="url(#gold)" stroke-width="3"/>` +
      `</svg>`,
  )

interface Props {
  scroll: XinfaScrollDef | null
  roleLabel: string
  caption: string
  size: 'main' | 'sub'
  selected?: boolean
  targetHighlighted?: boolean
  dropActive?: boolean
  meteorSeedDeg?: number
}

const props = withDefaults(defineProps<Props>(), {
  selected: false,
  targetHighlighted: false,
  dropActive: false,
  meteorSeedDeg: 38,
})

const emit = defineEmits<{
  (e: 'select'): void
  (e: 'dropScroll', event: DragEvent): void
  (e: 'dragEnterSlot'): void
  (e: 'dragLeaveSlot'): void
}>()
const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFallback(key: string, fallback: string): string {
  return te(key) ? t(key) : fallback
}

const qualityStyle = computed(() =>
  props.scroll ? XINFA_QUALITY_STYLES[props.scroll.quality] : null,
)
const bookSrc = computed(() =>
  props.scroll ? wuxiaXinfaBookUrl(props.scroll.primaryPianxiang, props.scroll.scrollId) : null,
)

function onHoverSlot(event: MouseEvent | FocusEvent): void {
  const el = event.currentTarget as HTMLElement | null
  if (props.scroll) {
    showTooltip(el, buildScrollSynergyTooltip(props.scroll, tr))
    return
  }
  const emptyKey =
    props.size === 'main' ? 'v3.xinfa.ui.emptySlotLiveDescMain' : 'v3.xinfa.ui.emptySlotLiveDescSub'
  const emptyFallback =
    props.size === 'main'
      ? 'Chưa vận hành Chủ Tâm Pháp — cần lắp để vận chuyển Chu Thiên và kích hoạt Thiên Phú Chủ.'
      : 'Chưa vận hành Phụ Tâm Pháp.'
  showTooltip(el, {
    title: props.caption,
    badge: props.roleLabel,
    description: trFallback(emptyKey, emptyFallback),
  })
}

function onSelectSlot(): void {
  hideTooltip()
  emit('select')
}

function onDragOver(event: DragEvent): void {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  emit('dragEnterSlot')
}

function onDragLeave(event: DragEvent): void {
  const current = event.currentTarget as HTMLElement | null
  const related = event.relatedTarget as Node | null
  if (current && related && current.contains(related)) return
  emit('dragLeaveSlot')
}

function onDrop(event: DragEvent): void {
  event.preventDefault()
  hideTooltip()
  emit('dropScroll', event)
}

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <button
    type="button"
    class="tp-circle-node"
    :class="[
      `tp-circle-node--${size}`,
      {
        'is-selected': selected,
        'is-empty': !scroll,
        'is-target-highlighted': targetHighlighted,
        'is-drop-active': dropActive,
      },
    ]"
    :aria-label="caption"
    @click="onSelectSlot"
    @mouseenter="onHoverSlot"
    @focus="onHoverSlot"
    @mouseleave="hideTooltip"
    @blur="hideTooltip"
    @dragenter.prevent="emit('dragEnterSlot')"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <span
      class="tp-circle-slot"
      :class="{ 'tp-circle-slot--rainbow': Boolean(qualityStyle?.isRainbow) }"
      :style="
        qualityStyle
          ? {
              '--slot-rarity-color': qualityStyle.color,
              '--slot-meteor-start': `${meteorSeedDeg}deg`,
            }
          : undefined
      "
    >
      <img class="tp-circle-slot__ring" :src="CIRCLE_RING_SVG" alt="" aria-hidden="true" />
      <span v-if="scroll" class="tp-circle-slot__meteor" aria-hidden="true" />
      <span class="tp-circle-slot__icon-wrap">
        <img v-if="bookSrc" class="tp-circle-slot__icon" :src="bookSrc" :alt="caption" />
        <span v-else class="tp-circle-slot__plus">+</span>
      </span>
      <span class="tp-circle-slot__role">{{ roleLabel }}</span>
    </span>
    <span class="sr-only">{{ caption }}</span>
  </button>
</template>

<style scoped>
@property --slot-meteor {
  syntax: '<angle>';
  initial-value: 38deg;
  inherits: false;
}

.tp-circle-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
}

.tp-circle-slot {
  position: relative;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.16s ease, filter 0.16s ease;
}

.tp-circle-node--main .tp-circle-slot {
  width: 106px;
  height: 106px;
}

.tp-circle-node--sub .tp-circle-slot {
  width: 70px;
  height: 70px;
}

.tp-circle-node:hover .tp-circle-slot {
  transform: scale(1.04);
}

.tp-circle-node.is-selected .tp-circle-slot {
  filter: drop-shadow(0 0 9px rgba(235, 174, 52, 0.72));
}

.tp-circle-node.is-target-highlighted .tp-circle-slot {
  filter: drop-shadow(0 0 11px rgba(105, 224, 154, 0.85));
}

.tp-circle-node.is-drop-active .tp-circle-slot {
  transform: scale(1.09);
  filter: drop-shadow(0 0 14px rgba(255, 224, 128, 0.96));
}

.tp-circle-slot__ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  filter: drop-shadow(0 3px 7px rgba(36, 23, 8, 0.35));
}

.tp-circle-slot__meteor {
  --slot-meteor: var(--slot-meteor-start, 38deg);
  position: absolute;
  inset: 0;
  z-index: 3;
  pointer-events: none;
  background: conic-gradient(
    from var(--slot-meteor) at 50% 50%,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 0%, transparent) 0deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 0%, transparent) 30deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 45%, transparent) 85deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 85%, transparent) 130deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 100%, transparent) 160deg,
    #fffbe6 172deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 0%, transparent) 183deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 0%, transparent) 210deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 45%, transparent) 265deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 85%, transparent) 310deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 100%, transparent) 340deg,
    #fffbe6 352deg,
    color-mix(in srgb, var(--slot-rarity-color, #8b9296) 0%, transparent) 360deg
  );
  -webkit-mask-image: radial-gradient(
    circle closest-side at 50% 50%,
    transparent 89.5%,
    #000 92%,
    #000 96.5%,
    transparent 98.8%
  );
  mask-image: radial-gradient(
    circle closest-side at 50% 50%,
    transparent 89.5%,
    #000 92%,
    #000 96.5%,
    transparent 98.8%
  );
  filter: drop-shadow(0 0 4px var(--slot-rarity-color, #8b9296));
  animation: tp-meteor-spin 2.4s linear infinite;
}

.tp-circle-slot--rainbow .tp-circle-slot__meteor {
  background: conic-gradient(
    from var(--slot-meteor) at 50% 50%,
    transparent 0deg,
    transparent 28deg,
    rgba(90, 224, 255, 0.72) 78deg,
    rgba(166, 138, 255, 0.86) 114deg,
    rgba(255, 102, 118, 0.94) 144deg,
    rgba(255, 214, 107, 1) 164deg,
    #ffffff 172deg,
    transparent 183deg,
    transparent 208deg,
    rgba(90, 224, 255, 0.72) 258deg,
    rgba(166, 138, 255, 0.86) 294deg,
    rgba(255, 102, 118, 0.94) 324deg,
    rgba(255, 214, 107, 1) 344deg,
    #ffffff 352deg,
    transparent 360deg
  );
  filter: drop-shadow(0 0 5px rgba(255, 214, 107, 0.95));
}

@keyframes tp-meteor-spin {
  to {
    --slot-meteor: 398deg;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tp-circle-slot__meteor {
    animation: none;
  }
}

.tp-circle-slot__icon-wrap {
  position: relative;
  z-index: 4;
  width: 72%;
  height: 72%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.tp-circle-slot__icon {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.78));
}

.tp-circle-slot__plus {
  font-size: 20px;
  font-weight: 700;
  color: rgba(235, 198, 116, 0.55);
}

.tp-circle-slot__role {
  position: absolute;
  bottom: -5px;
  z-index: 5;
  padding: 1px 6px;
  border-radius: 999px;
  background: #1a140d;
  border: 1px solid #d5ab59;
  color: #ffe299;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
