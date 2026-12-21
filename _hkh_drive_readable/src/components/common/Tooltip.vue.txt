<script setup lang="ts">
// Floating global Wuxia tooltip host using @floating-ui/vue + Teleport + WuxiaCard 9-slice bounded to live UI frame (Owner 19).
import { autoUpdate, flip, offset, shift, size, useFloating } from '@floating-ui/vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { readGameUiFrame, useLiveGameUiFrame } from '@/composables/gameUiFrame'
import { useTooltip } from '@/composables/useTooltip'
import WuxiaCard from './WuxiaCard.vue'
import WuxiaRichText from './WuxiaRichText.vue'

const { content, reference, hideTooltip } = useTooltip()
const liveFrame = useLiveGameUiFrame()
const floating = ref<HTMLElement | null>(null)
const open = computed(() => content.value !== null)

function isReferenceVisible(el: HTMLElement | null): boolean {
  if (!el || !el.isConnected) return false
  if (typeof el.getBoundingClientRect !== 'function') return true
  const r = el.getBoundingClientRect()
  // In jsdom tests all elements have 0x0 rects; only prune collapsed refs when real layout exists.
  const hasRealViewport = typeof window !== 'undefined' && window.innerWidth > 0 && document.documentElement.clientWidth > 0
  if (!hasRealViewport) return true
  if (r.width === 0 && r.height === 0 && typeof el.getClientRects === 'function' && el.getClientRects().length === 0) {
    return false
  }
  return true
}

function readBoundaryRect() {
  const f = readGameUiFrame()
  return { x: f.left, y: f.top, width: f.width, height: f.height }
}

const uiTextScale = computed(() => {
  const s = liveFrame.value?.scale ?? 1
  if (!Number.isFinite(s)) return 1
  return Math.max(0.9, Math.min(1.45, Number(s.toFixed(3))))
})

const { floatingStyles } = useFloating(reference, floating, {
  open,
  placement: 'right-start',
  strategy: 'fixed',
  whileElementsMounted: (refEl, floatEl, update) =>
    autoUpdate(refEl, floatEl, () => {
      if (refEl instanceof HTMLElement && !isReferenceVisible(refEl)) {
        hideTooltip()
        return
      }
      update()
    }),
  middleware: [
    offset(10),
    flip(() => ({
      rootBoundary: readBoundaryRect(),
      fallbackPlacements: ['left-start', 'top-start', 'bottom-start'],
    })),
    shift(() => ({
      rootBoundary: readBoundaryRect(),
      padding: 12,
    })),
    size(() => ({
      rootBoundary: readBoundaryRect(),
      padding: 12,
      apply({ availableWidth, availableHeight, elements }) {
        const capWidth = Math.round((content.value?.maxWidthPx ?? 380) * uiTextScale.value)
        Object.assign(elements.floating.style, {
          maxWidth: `${Math.min(capWidth, Math.max(180, availableWidth))}px`,
          maxHeight: `${Math.max(120, availableHeight)}px`,
        })
      },
    })),
  ],
})

let detachGuardListeners: (() => void) | null = null

watch(open, (isOpen) => {
  detachGuardListeners?.()
  detachGuardListeners = null
  if (!isOpen || typeof window === 'undefined') return
  const checkAnchor = () => {
    if (!isReferenceVisible(reference.value)) hideTooltip()
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') hideTooltip()
  }
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('pointerdown', checkAnchor, true)
  const interval = window.setInterval(checkAnchor, 180)
  detachGuardListeners = () => {
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('pointerdown', checkAnchor, true)
    window.clearInterval(interval)
  }
})

onBeforeUnmount(() => {
  detachGuardListeners?.()
  detachGuardListeners = null
})

const cardAccentStyle = computed(() => ({
  '--wx-tip-scale': String(uiTextScale.value),
  ...(content.value?.rarityColor ? { '--wx-tip-accent': content.value.rarityColor } : {}),
}))

const isInlineNeedMode = computed(() =>
  /^(?:Cần|Need|Required)\s*:?\s*$/i.test((content.value?.resourcesTitle ?? '').trim()),
)
</script>

<template>
  <Teleport to="body">
    <Transition name="wx-tip-fade">
      <div
        v-if="content"
        ref="floating"
        class="wx-tooltip-host"
        :style="[floatingStyles, cardAccentStyle]"
        role="tooltip"
        data-testid="wx-tooltip"
      >
        <WuxiaCard class="wx-tooltip-card">
          <div class="wx-tooltip__head">
            <strong class="wx-tooltip__title">{{ content.title }}</strong>
            <span v-if="content.badge" class="wx-tooltip__badge">
              <WuxiaRichText :text="content.badge" />
            </span>
          </div>
          <div v-if="content.descriptionLines && content.descriptionLines.length > 0" class="wx-tooltip__desc">
            <div v-for="(line, lIdx) in content.descriptionLines" :key="lIdx" class="wx-tooltip__desc-line">
              <template v-if="line.literal">{{ line.text }}</template>
              <WuxiaRichText v-else :text="line.text" />
            </div>
          </div>
          <p v-else-if="content.description" class="wx-tooltip__desc">
            <WuxiaRichText :text="content.description" />
          </p>
          <div v-if="content.resources && content.resources.length > 0" class="wx-tooltip__res" data-testid="wx-tooltip-resources">
            <div v-if="isInlineNeedMode" class="wx-tooltip__res-inline">
              <span class="wx-tooltip__res-prefix">{{ content.resourcesTitle }}</span>
              <template v-for="(res, rIdx) in content.resources" :key="`${res.label}-${rIdx}`">
                <span v-if="rIdx > 0" class="wx-tooltip__res-sep" aria-hidden="true">&middot;</span>
                <span
                  class="wx-tooltip__res-chip"
                  :class="(res.met ?? res.have >= res.need) ? 'is-met' : 'is-lack'"
                >
                  <img v-if="res.iconUrl" :src="res.iconUrl" alt="" aria-hidden="true" />
                  <strong>{{ Math.ceil(res.need).toLocaleString() }} {{ res.label }}</strong>
                </span>
              </template>
            </div>
            <template v-else>
              <div v-if="content.resourcesTitle" class="wx-tooltip__res-title">{{ content.resourcesTitle }}</div>
              <div
                v-for="(res, rIdx) in content.resources"
                :key="`${res.label}-${rIdx}`"
                class="wx-tooltip__res-row"
                :class="(res.met ?? res.have >= res.need) ? 'is-met' : 'is-lack'"
              >
                <span class="wx-tooltip__res-lbl">
                  <img v-if="res.iconUrl" :src="res.iconUrl" alt="" aria-hidden="true" />
                  <span>{{ res.label }}</span>
                </span>
                <strong class="wx-tooltip__res-val">
                  {{ Math.floor(res.have).toLocaleString() }} / {{ Math.ceil(res.need).toLocaleString() }}
                  {{ (res.met ?? res.have >= res.need) ? '\u2713' : '' }}
                </strong>
              </div>
            </template>
          </div>
        </WuxiaCard>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.wx-tooltip-host {
  z-index: 120;
  width: max-content;
  max-width: none;
  pointer-events: none;
}

.wx-tooltip-card.wx-card {
  padding: calc(12px * var(--wx-tip-scale, 1)) calc(16px * var(--wx-tip-scale, 1));
  color: #f3e4c4;
  box-shadow:
    0 14px 32px rgba(0, 0, 0, 0.78),
    0 0 18px color-mix(in srgb, var(--wx-tip-accent, #e8c35a) 24%, transparent);
}

.wx-tooltip-card :deep(.wx-card__fill) {
  background: rgba(9, 14, 11, 0.96);
}

.wx-tooltip__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(10px * var(--wx-tip-scale, 1));
}

.wx-tooltip__title {
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: calc(15.5px * var(--wx-tip-scale, 1));
  font-weight: 700;
  line-height: 1.2;
  color: var(--wx-tip-accent, #ffe39c);
}

.wx-tooltip__badge {
  font-size: calc(12px * var(--wx-tip-scale, 1));
  font-weight: 600;
  color: #e8d3a1;
  white-space: nowrap;
}

.wx-tooltip__desc {
  margin: calc(7px * var(--wx-tip-scale, 1)) 0 0;
  padding-top: calc(6px * var(--wx-tip-scale, 1));
  border-top: 1px solid rgba(178, 138, 67, 0.28);
  color: #e4d6b6;
  font-size: calc(13.5px * var(--wx-tip-scale, 1));
  line-height: 1.56;
  white-space: pre-line;
}

.wx-tooltip__res {
  margin-top: calc(7px * var(--wx-tip-scale, 1));
  padding-top: calc(6px * var(--wx-tip-scale, 1));
  border-top: 1px solid rgba(178, 138, 67, 0.28);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.wx-tooltip__res-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: calc(12.5px * var(--wx-tip-scale, 1));
  line-height: 1.35;
}

.wx-tooltip__res-prefix {
  color: #d8c6a2;
  font-weight: 600;
}

.wx-tooltip__res-sep {
  color: #9c8c6c;
}

.wx-tooltip__res-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.wx-tooltip__res-chip img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.wx-tooltip__res-chip.is-met strong {
  color: #8cf0b8;
}

.wx-tooltip__res-chip.is-lack strong {
  color: #ff7664;
}

.wx-tooltip__res-title {
  font-size: calc(11px * var(--wx-tip-scale, 1));
  font-weight: 700;
  color: #c7aa6c;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.wx-tooltip__res-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 2px 0;
  font-size: calc(12px * var(--wx-tip-scale, 1));
}

.wx-tooltip__res-lbl {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #eedfb8;
}

.wx-tooltip__res-lbl img {
  width: 18px;
  height: 18px;
  object-fit: contain;
}

.wx-tooltip__res-val {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.wx-tooltip__res-row.is-met .wx-tooltip__res-val {
  color: #8cf0b8;
}

.wx-tooltip__res-row.is-lack .wx-tooltip__res-val {
  color: #ff7664;
}

.wx-tip-fade-enter-active,
.wx-tip-fade-leave-active {
  transition: opacity 110ms ease;
}

.wx-tip-fade-enter-from,
.wx-tip-fade-leave-to {
  opacity: 0;
}
</style>
