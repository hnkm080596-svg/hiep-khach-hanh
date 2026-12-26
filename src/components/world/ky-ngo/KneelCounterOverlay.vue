<script setup lang="ts">
// Live in-world diegetic 100-Kneel Ritual Overlay for Ky Ngo #7C (Dong Phu Vo Luong Son).
// Non-occluding bottom-center Song-Ming ribbon leaving Hero on Bo Doan & Ngoc Tuong cleanly framed above.
// Enforces 350ms anti-macro cadence on explicit presses, atmospheric whispers at 10/30/50/75/90/99,
// and immediate ritual abort on WASD / Arrow movement or Escape at count < 100.

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import InkNineSlice from '@/components/common/InkNineSlice.vue'

const DEFAULT_KNEEL_TARGET_COUNT = 100
const DEFAULT_KNEEL_CADENCE_MS = 350

const props = withDefaults(
  defineProps<{
    readonly count: number
    readonly targetCount?: number
    readonly stepCooldownMs?: number
  }>(),
  {
    targetCount: DEFAULT_KNEEL_TARGET_COUNT,
    stepCooldownMs: DEFAULT_KNEEL_CADENCE_MS,
  },
)

const emit = defineEmits<{
  (e: 'bow'): void
  (e: 'abort', count: number): void
}>()

const { t, te } = useI18n()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const lastBowAtMs = ref(0)
const pulseActive = ref(false)
const targetSubmitted = ref(false)
let pulseTimer: ReturnType<typeof setTimeout> | null = null

watch(
  () => props.count,
  (next) => {
    if (next <= 0) targetSubmitted.value = false
  },
)

const clampedCount = computed(() => Math.max(0, Math.min(props.targetCount, Math.trunc(props.count))))
const progressPct = computed(() => Math.round((clampedCount.value / Math.max(1, props.targetCount)) * 100))

const whisperKey = computed(() => {
  const c = clampedCount.value
  if (c >= 99) return 'kyNgo.kneel100.whisper99'
  if (c >= 90) return 'kyNgo.kneel100.whisper90'
  if (c >= 75) return 'kyNgo.kneel100.whisper75'
  if (c >= 50) return 'kyNgo.kneel100.whisper50'
  if (c >= 30) return 'kyNgo.kneel100.whisper30'
  if (c >= 10) return 'kyNgo.kneel100.whisper10'
  return 'kyNgo.kneel100.whisperStart'
})

function triggerBow(): void {
  if (targetSubmitted.value || clampedCount.value >= props.targetCount) return
  const now = typeof performance !== 'undefined' ? performance.now() : 0
  if (lastBowAtMs.value > 0 && now - lastBowAtMs.value < props.stepCooldownMs) {
    return
  }
  lastBowAtMs.value = now
  if (clampedCount.value + 1 >= props.targetCount) {
    targetSubmitted.value = true
  }
  pulseActive.value = true
  if (pulseTimer !== null) clearTimeout(pulseTimer)
  pulseTimer = setTimeout(() => {
    pulseActive.value = false
    pulseTimer = null
  }, Math.min(260, props.stepCooldownMs))
  emit('bow')
}

function triggerAbort(): void {
  if (targetSubmitted.value || clampedCount.value >= props.targetCount) return
  emit('abort', clampedCount.value)
}

const ABORT_KEY_CODES = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Escape',
])

function handleKeydown(event: KeyboardEvent): void {
  if (targetSubmitted.value || clampedCount.value >= props.targetCount) return
  if (ABORT_KEY_CODES.has(event.code)) {
    event.preventDefault()
    event.stopPropagation()
    triggerAbort()
    return
  }
  if (event.code === 'KeyE' || event.code === 'Space') {
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    triggerBow()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown, true)
  if (pulseTimer !== null) {
    clearTimeout(pulseTimer)
    pulseTimer = null
  }
})
</script>

<template>
  <aside
    class="kneel-ritual-wrap"
    role="region"
    :aria-label="tr('kyNgo.kneel100.title')"
    data-testid="kneel-counter-overlay"
  >
    <div class="kneel-ritual-bar" :class="{ 'is-pulsing': pulseActive }">
      <InkNineSlice chrome-id="frame-m-modal" layer="frame" :thickness="16" />
      <div class="kneel-ritual-top">
        <div class="kneel-ritual-heading">
          <span class="kneel-ritual-badge">{{ tr('kyNgo.worldBadge') }}</span>
          <strong class="kneel-ritual-title">{{ tr('kyNgo.kneel100.title') }}</strong>
        </div>
        <div class="kneel-ritual-counter" data-testid="kneel-counter-value">
          {{ clampedCount }} / {{ targetCount }}
        </div>
      </div>

      <div class="kneel-progress-track" aria-hidden="true">
        <div class="kneel-progress-fill" :style="{ transform: `scaleX(${progressPct / 100})` }" />
      </div>

      <p class="kneel-whisper" data-testid="kneel-whisper-text">
        {{ tr(whisperKey) }}
      </p>

      <div class="kneel-actions">
        <WuxiaActionButton
          :gold="true"
          :disabled="clampedCount >= targetCount"
          data-testid="btn-kneel-bow"
          @click="triggerBow"
        >
          {{ tr('kyNgo.kneel100.bowBtn') }}
        </WuxiaActionButton>
        <WuxiaActionButton :filter-art="false" :gold="false" :disabled="clampedCount >= targetCount" data-testid="btn-kneel-abort" @click="triggerAbort">{{ tr('kyNgo.kneel100.abortBtn') }}</WuxiaActionButton>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.kneel-ritual-wrap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 24px;
  z-index: 44;
  pointer-events: none;
  display: flex;
  justify-content: center;
  padding: 0 24px;
}

.kneel-ritual-bar {
  pointer-events: auto;
  position: relative; isolation: isolate; overflow: hidden; width: min(588px, calc(100% - 32px));
  padding: 13px 18px 14px;
  border-radius: 5px;
  background: radial-gradient(ellipse 68% 40% at 50% 0%, rgba(164, 118, 42, 0.18), transparent 72%), linear-gradient(180deg, rgba(18, 23, 27, 0.96) 0%, rgba(9, 12, 15, 0.98) 100%);
  border: 1.5px solid #cf9e42;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.72), inset 0 0 0 1px rgba(215, 158, 52, 0.36);
  color: #eee5d0;
  font-family: var(--hk-font-ui);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: box-shadow 0.18s ease, border-color 0.18s ease;
}

.kneel-ritual-bar.is-pulsing {
  border-color: #f4d27c;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.74), 0 0 22px rgba(126, 228, 198, 0.34);
}

.kneel-ritual-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.kneel-ritual-heading {
  display: flex;
  align-items: center;
  gap: 10px;
}

.kneel-ritual-badge {
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(74, 152, 130, 0.22);
  border: 1px solid rgba(126, 224, 196, 0.45);
  color: #a8f0cf;
  font-size: 11px;
  font-weight: 700;
}

.kneel-ritual-title {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display));
  font-size: 24px;
  font-weight: 400;
  line-height: 1.1;
  color: #f6df9e;
}

.kneel-ritual-counter {
  padding: 3px 11px;
  border-radius: 999px;
  background: rgba(154, 48, 36, 0.28);
  border: 1px solid rgba(218, 166, 90, 0.62);
  color: #fce8b5;
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.kneel-progress-track {
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
  border: 1px solid rgba(184, 152, 85, 0.25);
}

.kneel-progress-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #4cb89c 0%, #c89d4e 62%, #f5d882 100%);
  transform-origin: left center;
  transition: transform 0.14s ease-out;
}

.kneel-whisper {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.45;
  color: #cce3d8;
  font-style: italic;
}

.kneel-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
</style>
