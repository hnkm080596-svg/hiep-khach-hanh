<script setup lang="ts">
// Minimal non-blocking zero-spoiler countdown pill for Wave 6F Ky Ngo #8C (Sat Tran Hut Khi).
// Shows strictly the diegetic formation title, remaining seconds, and survival progress bar.

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  readonly remainingSec: number
  readonly durationSec: number
}>()

const { t, te } = useI18n()

const clampedRemaining = computed(() => Math.max(0, Math.min(props.durationSec || 20, props.remainingSec)))
const remainingLabel = computed(() => clampedRemaining.value.toFixed(1))
const progressPct = computed(() => {
  const dur = Math.max(0.1, props.durationSec || 20)
  const elapsed = Math.max(0, dur - clampedRemaining.value)
  return Math.max(0, Math.min(100, Math.round((elapsed / dur) * 1000) / 10))
})
const labelText = computed(() =>
  te('kyNgo.satTran.pillLabel')
    ? t('kyNgo.satTran.pillLabel', { sec: remainingLabel.value })
    : `${remainingLabel.value}s`,
)
</script>

<template>
  <aside
    class="sat-tran-pill-wrap"
    role="status"
    aria-live="off"
    data-testid="sat-tran-countdown-pill"
  >
    <div class="sat-tran-pill">
      <div class="sat-tran-header">
        <span class="sat-tran-pulse-dot" aria-hidden="true" />
        <span class="sat-tran-label" data-testid="sat-tran-countdown-label">
          {{ labelText }}
        </span>
      </div>
      <div class="sat-tran-progress-track" aria-hidden="true">
        <div class="sat-tran-progress-fill" :style="{ transform: `scaleX(${progressPct / 100})` }" />
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sat-tran-pill-wrap {
  position: absolute;
  top: 112px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 28;
  pointer-events: none;
}

.sat-tran-pill {
  min-width: 248px;
  padding: 9px 18px 10px;
  border-radius: 999px;
  border: 1px solid rgba(165, 180, 252, 0.58);
  background: linear-gradient(180deg, rgba(16, 20, 38, 0.92), rgba(10, 13, 26, 0.95));
  box-shadow:
    0 6px 22px rgba(8, 11, 24, 0.72),
    inset 0 0 12px rgba(99, 102, 241, 0.22);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.sat-tran-header {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.sat-tran-pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #c7d2fe;
  box-shadow: 0 0 10px rgba(165, 180, 252, 0.95);
  animation: sat-tran-pulse 1.1s ease-in-out infinite;
}

.sat-tran-label {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #e8edff;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.8);
  font-variant-numeric: tabular-nums;
}

.sat-tran-progress-track {
  height: 5px;
  border-radius: 999px;
  background: rgba(148, 163, 184, 0.22);
  overflow: hidden;
}

.sat-tran-progress-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #6366f1 0%, #a5b4fc 58%, #f8fafc 100%);
  box-shadow: 0 0 10px rgba(165, 180, 252, 0.75);
  transform-origin: left center;
  transition: transform 0.08s linear;
}

@keyframes sat-tran-pulse {
  0%,
  100% {
    opacity: 0.55;
    transform: scale(0.9);
  }
  50% {
    opacity: 1;
    transform: scale(1.18);
  }
}
</style>
