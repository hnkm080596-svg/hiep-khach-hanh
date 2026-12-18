<script setup lang="ts">
// Live 15-Heart-Method aura tester subsection inside Ws3dLiveTunerOverlay.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  HEART_METHOD_AURA_ORDERED_IDS,
  HEART_METHOD_AURA_SPECS,
} from '@/game/ws3d/ws3dHeartMethodAuraSpecs'
import type { Ws3dLiveTunerOverrides } from '@/game/ws3d/ws3dLivingWorldTypes'

interface AuraEntry {
  readonly scrollId: string
  readonly tier: number
  readonly dotColor: string
}

const props = defineProps<{
  readonly overrides: Ws3dLiveTunerOverrides
}>()

const emit = defineEmits<{
  (e: 'update:overrides', patch: Partial<Ws3dLiveTunerOverrides>): void
}>()

const { t, te } = useI18n()

const auraEntries: readonly AuraEntry[] = HEART_METHOD_AURA_ORDERED_IDS.map((scrollId) => {
  const spec = HEART_METHOD_AURA_SPECS[scrollId]!
  const dotColor = `#${spec.accentHex.toString(16).padStart(6, '0')}`
  return { scrollId, tier: spec.tier, dotColor }
})

const selectedId = computed<string | null>(() => props.overrides.heartAuraPreviewScrollId ?? null)
const reactivePct = computed<number>(() => Math.round((props.overrides.heartAuraPreviewReactive01 ?? 0) * 100))
const isPixelSnap = computed<boolean>(() => Boolean(props.overrides.heartAuraPixelSnap))

function formatScrollLabel(scrollId: string): string {
  const key = `xinfa.scrolls.${scrollId}`
  return te(key) ? t(key) : scrollId
}

function handleReactiveInput(event: Event): void {
  const input = event.target as HTMLInputElement | null
  const num = input ? Number(input.value) : 0
  const clamped = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0
  emit('update:overrides', { heartAuraPreviewReactive01: clamped })
}

function triggerPulse(): void {
  const nextSeq = (props.overrides.heartAuraPreviewPulseSeq ?? 0) + 1
  emit('update:overrides', { heartAuraPreviewPulseSeq: nextSeq })
}
</script>

<template>
  <section class="ws3d-aura-tuner" data-testid="live-tuner-aura-section">
    <div class="ws3d-aura-tuner__head">
      <span class="ws3d-aura-tuner__label">{{ t('settings.liveTuner.auraSection') }}</span>
      <div class="ws3d-aura-tuner__style-tabs">
        <button
          type="button"
          class="ws3d-aura-tuner__mini-chip"
          :class="{ 'is-active': !isPixelSnap }"
          data-testid="live-tuner-aura-style-ws"
          @click="emit('update:overrides', { heartAuraPixelSnap: false })"
        >
          {{ t('settings.liveTuner.auraStyleWs') }}
        </button>
        <button
          type="button"
          class="ws3d-aura-tuner__mini-chip"
          :class="{ 'is-active': isPixelSnap }"
          data-testid="live-tuner-aura-style-pixel"
          @click="emit('update:overrides', { heartAuraPixelSnap: true })"
        >
          {{ t('settings.liveTuner.auraStylePixel') }}
        </button>
      </div>
    </div>

    <div class="ws3d-aura-tuner__modes">
      <button
        type="button"
        class="ws3d-aura-tuner__chip"
        :class="{ 'is-active': selectedId === null }"
        data-testid="live-tuner-aura-auto"
        @click="emit('update:overrides', { heartAuraPreviewScrollId: null })"
      >
        {{ t('settings.liveTuner.auraAutoChip') }}
      </button>
      <button
        type="button"
        class="ws3d-aura-tuner__chip"
        :class="{ 'is-active': selectedId === 'off' }"
        data-testid="live-tuner-aura-off"
        @click="emit('update:overrides', { heartAuraPreviewScrollId: 'off' })"
      >
        {{ t('settings.liveTuner.auraOffChip') }}
      </button>
      <button
        type="button"
        class="ws3d-aura-tuner__pulse-btn"
        data-testid="live-tuner-aura-pulse"
        @click="triggerPulse"
      >
        {{ t('settings.liveTuner.auraPulseBtn') }}
      </button>
    </div>

    <div class="ws3d-aura-tuner__grid">
      <button
        v-for="entry in auraEntries"
        :key="entry.scrollId"
        type="button"
        class="ws3d-aura-tuner__scroll-chip"
        :class="{ 'is-active': selectedId === entry.scrollId }"
        :data-testid="`live-tuner-aura-${entry.scrollId}`"
        @click="emit('update:overrides', { heartAuraPreviewScrollId: entry.scrollId })"
      >
        <span class="ws3d-aura-tuner__dot" :style="{ backgroundColor: entry.dotColor }" />
        <span class="ws3d-aura-tuner__tier">T{{ entry.tier }}</span>
        <span class="ws3d-aura-tuner__name">{{ formatScrollLabel(entry.scrollId) }}</span>
      </button>
    </div>

    <label class="ws3d-aura-tuner__slider-row">
      <span class="ws3d-aura-tuner__slider-name">{{ t('settings.liveTuner.auraReactiveLabel') }}</span>
      <input
        type="range"
        class="ws3d-aura-tuner__range"
        min="0"
        max="1"
        step="0.05"
        :value="props.overrides.heartAuraPreviewReactive01 ?? 0"
        data-testid="live-tuner-aura-reactive"
        @input="handleReactiveInput"
      />
      <span class="ws3d-aura-tuner__val">{{ reactivePct }}%</span>
    </label>
  </section>
</template>

<style scoped>
.ws3d-aura-tuner {
  display: flex; flex-direction: column; gap: 4px;
  padding-top: 4px; border-top: 1px dashed rgba(182, 145, 76, 0.34);
}
.ws3d-aura-tuner__head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
}
.ws3d-aura-tuner__label { font-size: 10.5px; font-weight: 700; color: #dec183; letter-spacing: 0.02em; }
.ws3d-aura-tuner__style-tabs,
.ws3d-aura-tuner__modes { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
.ws3d-aura-tuner__mini-chip,
.ws3d-aura-tuner__chip,
.ws3d-aura-tuner__pulse-btn,
.ws3d-aura-tuner__scroll-chip {
  padding: 3px 7px; border-radius: 5px; border: 1px solid rgba(164, 134, 80, 0.55);
  background: rgba(38, 33, 24, 0.94); color: #e6d5b2; font-size: 10px; font-weight: 600; cursor: pointer;
}
.ws3d-aura-tuner__mini-chip { padding: 2px 6px; font-size: 9.5px; }
.ws3d-aura-tuner__pulse-btn {
  margin-left: auto; border-color: rgba(235, 186, 92, 0.8);
  background: rgba(74, 52, 22, 0.95); color: #ffe7a8;
}
.ws3d-aura-tuner__mini-chip.is-active,
.ws3d-aura-tuner__chip.is-active,
.ws3d-aura-tuner__scroll-chip.is-active {
  border-color: #7ee3b8; background: rgba(25, 68, 52, 0.96); color: #e8fff5;
}
.ws3d-aura-tuner__grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px;
  max-height: 118px; overflow-y: auto; padding-right: 2px;
  scrollbar-width: thin; scrollbar-color: rgba(212, 166, 74, 0.65) rgba(20, 17, 12, 0.45);
}
.ws3d-aura-tuner__scroll-chip {
  display: flex; align-items: center; gap: 4px; text-align: left; padding: 3px 5px; min-width: 0;
}
.ws3d-aura-tuner__dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; border: 1px solid rgba(255, 255, 255, 0.45); }
.ws3d-aura-tuner__tier { color: #e8c474; font-size: 9.5px; flex-shrink: 0; }
.ws3d-aura-tuner__name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ws3d-aura-tuner__slider-row {
  display: grid; grid-template-columns: 90px minmax(0, 1fr) 50px; align-items: center; gap: 6px;
  font-size: 10.5px; line-height: 1.3;
}
.ws3d-aura-tuner__slider-name { color: #e2d1ae; }
.ws3d-aura-tuner__range { width: 100%; accent-color: #d7ad5c; cursor: pointer; }
.ws3d-aura-tuner__val { text-align: right; color: #f6dc9b; font-variant-numeric: tabular-nums; }
</style>
