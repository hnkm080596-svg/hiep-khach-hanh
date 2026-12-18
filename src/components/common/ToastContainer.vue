<script setup lang="ts">
// Frame-scaled non-blocking Wuxia toast stack driven by useUiNotificationStore with bounded auto-dismiss (Owner 19).
import { computed, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLiveGameUiFrame } from '@/composables/gameUiFrame'
import { useUiNotificationStore, type UiToastTone } from '@/stores/uiNotificationStore'
import { wuxiaVar } from '@/ui/wuxiaTokens'
import InkNineSlice from './InkNineSlice.vue'

const props = withDefaults(defineProps<{ suppressed?: boolean }>(), { suppressed: false })
const store = useUiNotificationStore()
const liveFrame = useLiveGameUiFrame()
const { t, te } = useI18n()
const timers = new Map<number, ReturnType<typeof setTimeout>>()

const TONE_ACCENT: Record<UiToastTone, string> = {
  info: wuxiaVar('gold'),
  success: wuxiaVar('jade'),
  warning: wuxiaVar('goldBright'),
  error: wuxiaVar('cinnabarBright'),
}

const TONE_GLYPH: Record<UiToastTone, string> = {
  info: 'i',
  success: '\u2713',
  warning: '!',
  error: '\u2715',
}

const stackStyle = computed(() => {
  const frame = liveFrame.value
  if (!frame) return undefined
  const posScale = frame.scale
  const boxScale = Math.max(0.82, Math.min(1.55, posScale))
  const topPx = Math.round(frame.top + 56 * posScale)
  const rightPx = Math.max(12, Math.round(frame.left + 14 * posScale))
  return {
    top: `${topPx}px`,
    right: `${rightPx}px`,
    transform: `scale(${boxScale})`,
    transformOrigin: 'top right',
  }
})

function formatToastLabel(key: string, params?: Readonly<Record<string, string | number>>): string {
  return te(key) ? t(key, params ?? {}) : key
}

watch(
  [() => props.suppressed, () => store.toasts.map((item) => item.id)] as const,
  ([suppressed, ids]) => {
    if (suppressed) {
      for (const handle of timers.values()) clearTimeout(handle)
      timers.clear()
      if (ids.length > 0) store.clearAll()
      return
    }
    const activeSet = new Set(ids)
    for (const [id, handle] of timers) {
      if (!activeSet.has(id)) {
        clearTimeout(handle)
        timers.delete(id)
      }
    }
    for (const item of store.toasts) {
      if (timers.has(item.id)) continue
      const handle = setTimeout(() => {
        timers.delete(item.id)
        store.dismissToast(item.id)
      }, Math.max(800, item.durationMs))
      timers.set(item.id, handle)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  for (const handle of timers.values()) clearTimeout(handle)
  timers.clear()
})
</script>

<template>
  <div v-if="!suppressed" class="wx-toast-stack" :style="stackStyle" data-testid="wx-toast-container" aria-live="polite">
    <TransitionGroup name="wx-toast">
      <div
        v-for="item in store.toasts"
        :key="item.id"
        class="wx-toast-item"
        :style="{ '--wx-toast-accent': TONE_ACCENT[item.tone] }"
        role="status"
        :data-testid="`wx-toast-${item.tone}`"
      >
        <InkNineSlice chrome-id="frame-xs-tooltip" layer="surface" :thickness="14" />
        <span class="wx-toast-glyph" aria-hidden="true">{{ TONE_GLYPH[item.tone] }}</span>
        <span class="wx-toast-text">{{ formatToastLabel(item.key, item.params) }}</span>
        <button
          type="button"
          class="wx-toast-close"
          :aria-label="t('common.close')"
          @click="store.dismissToast(item.id)"
        >
          x
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.wx-toast-stack {
  position: fixed;
  top: 62px;
  right: 16px;
  z-index: 65;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 360px;
  pointer-events: none;
}

.wx-toast-item {
  position: relative;
  isolation: isolate;
  pointer-events: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px;
  border-left: 3px solid var(--wx-toast-accent);
  border-radius: var(--hk-radius-sm);
  background: var(--hk-surface-overlay);
  color: var(--hk-text-primary);
  font-size: 13.5px;
  line-height: 1.35;
  box-shadow: 0 8px 22px var(--hk-shadow-high);
}

.wx-toast-glyph {
  position: relative;
  z-index: 3;
  flex: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid var(--wx-toast-accent);
  background: rgba(14, 18, 15, 0.85);
  color: var(--wx-toast-accent);
  font-size: 11px;
  font-weight: 800;
  display: inline-grid;
  place-items: center;
}

.wx-toast-text {
  position: relative;
  z-index: 3;
  flex: 1 1 auto;
}

.wx-toast-close {
  position: relative;
  z-index: 3;
  pointer-events: auto;
  border: 0;
  background: transparent;
  color: var(--hk-text-secondary);
  cursor: pointer;
  font-size: 13px;
  font-weight: 700;
}

.wx-toast-enter-active,
.wx-toast-leave-active {
  transition: opacity var(--hk-motion-micro) ease, transform var(--hk-motion-micro) ease;
}

.wx-toast-enter-from,
.wx-toast-leave-to {
  opacity: 0;
  transform: translateX(14px);
}
</style>
