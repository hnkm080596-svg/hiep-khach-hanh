<script setup lang="ts">
// Compact F9 Live Tuner developer section for inspecting & force-spawning Wave 6A Ky Ngo encounters.

import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { KyNgoStepId } from '@/core/ky-ngo/KyNgoContracts'
import { getActiveWorldKyNgoController } from './useWorldKyNgoController'

const { t, te } = useI18n()
const statusText = ref('')

const QUICK_STEPS: readonly KyNgoStepId[] = ['kn_01', 'kn_02', 'kn_04a', 'kn_08b', 'kn_09a']

function tr(key: string): string {
  return te(key) ? t(key) : key
}

function spawnStep(stepId: KyNgoStepId): void {
  const ctrl = getActiveWorldKyNgoController()
  const spawned = ctrl?.forceSpawnNearHero(stepId)
  statusText.value = spawned ? `${stepId} @ ${spawned.zoneId}` : 'unavailable'
}

function triggerPose(clipName: 'kneel_pray' | 'drink_wine'): void {
  const ok = getActiveWorldKyNgoController()?.triggerHeroPoseClip(clipName, 2.8)
  statusText.value = ok ? `clip: ${clipName}` : 'unavailable'
}

function runDailyKarma(): void {
  const res = getActiveWorldKyNgoController()?.performDailyKarma()
  statusText.value = res?.ok ? '+2 Fu Yuan (0 Wu Xing)' : (res?.reason ?? 'unavailable')
}
</script>

<template>
  <div class="ws3d-ky-ngo-tuner" data-testid="ws3d-ky-ngo-tuner">
    <div class="ws3d-ky-ngo-tuner__label">{{ tr('kyNgo.ui.tunerTitle') }}</div>
    <div class="ws3d-ky-ngo-tuner__chips">
      <button
        v-for="stepId in QUICK_STEPS"
        :key="stepId"
        type="button"
        class="ws3d-ky-ngo-tuner__chip"
        :data-testid="`btn-tuner-ky-ngo-${stepId}`"
        @click="spawnStep(stepId)"
      >
        {{ stepId }}
      </button>
      <button
        type="button"
        class="ws3d-ky-ngo-tuner__chip"
        data-testid="btn-tuner-clip-kneel-pray"
        @click="triggerPose('kneel_pray')"
      >
        kneel_pray
      </button>
      <button
        type="button"
        class="ws3d-ky-ngo-tuner__chip"
        data-testid="btn-tuner-clip-drink-wine"
        @click="triggerPose('drink_wine')"
      >
        drink_wine
      </button>
      <button
        type="button"
        class="ws3d-ky-ngo-tuner__chip"
        data-testid="btn-tuner-daily-karma"
        @click="runDailyKarma"
      >
        {{ tr('kyNgo.ui.dailyKarmaBtn') }}
      </button>
    </div>
    <div v-if="statusText" class="ws3d-ky-ngo-tuner__status">{{ statusText }}</div>
  </div>
</template>

<style scoped>
.ws3d-ky-ngo-tuner {
  display: flex; flex-direction: column; gap: 4px;
  padding-top: 5px; border-top: 1px dashed rgba(182, 145, 76, 0.3);
}
.ws3d-ky-ngo-tuner__label { font-size: 10.5px; font-weight: 700; color: #a7f3d0; }
.ws3d-ky-ngo-tuner__chips { display: flex; flex-wrap: wrap; gap: 4px; }
.ws3d-ky-ngo-tuner__chip {
  padding: 3px 7px; border-radius: 5px; border: 1px solid rgba(126, 227, 184, 0.45);
  background: rgba(24, 48, 39, 0.9); color: #e2f9ee; font-size: 10px; font-weight: 600; cursor: pointer;
}
.ws3d-ky-ngo-tuner__status { font-size: 10px; color: #f6dc9b; }
</style>
