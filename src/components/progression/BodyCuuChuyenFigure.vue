<script setup lang="ts">
// Chapter 3 Cuu Chuyen Chan Khi figure (36 steps = 4 tiers x 9 turns):
// Softly dimmed seated silhouette behind the expanding golden Qi Sea Galaxy at Dantian,
// with a compact bottom tier/turn indicator ("Tang X · Chuyen Y/9").

import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_CUU_CHUYEN_STEPS } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import BodyGalaxyCore from './BodyGalaxyCore.vue'
import { BODY_POUR_VISUAL, trBodyWithFallback } from './bodyPourChannel'

const props = defineProps<{
  cuuChuyenStep: number
}>()

const { t, te } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')

const effectiveStep = computed(() => {
  const realStep = Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, props.cuuChuyenStep))
  const spec = pourVisual?.spec
  if (
    spec &&
    spec.chapter === 'cycle' &&
    pourVisual &&
    realStep >= spec.visualFromAbs &&
    realStep <= spec.visualToAbs
  ) {
    return Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, pourVisual.progressAbs))
  }
  return realStep
})

const stepInt = computed(() => Math.floor(effectiveStep.value + 1e-6))
const tier = computed(() => (stepInt.value <= 0 ? 1 : Math.min(4, Math.floor((stepInt.value - 1) / 9) + 1)))
const turnInTier = computed(() => (stepInt.value <= 0 ? 0 : ((stepInt.value - 1) % 9) + 1))

const floorTurnLabel = computed(() =>
  trBodyWithFallback(t, te, 'body.cuuChuyenFloorTurnBadge', 'Tầng {tier} · Chuyển {turn}/9', {
    tier: tier.value,
    turn: turnInTier.value,
  }),
)
</script>

<template>
  <div
    class="chapter-layer cycle-stage"
    :class="`tier-${tier}`"
    :data-tier="tier"
    :data-step="stepInt"
    data-testid="body-cuu-chuyen-figure"
  >
    <img class="body-silhouette-dim" :src="seatedArt" alt="" />
    <BodyGalaxyCore :step="effectiveStep" />
    <div class="cycle-bottom-pill" data-testid="cuu-chuyen-tier-pill">
      <span>{{ floorTurnLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; overflow: visible; }
.body-silhouette-dim {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 0.34;
  pointer-events: none;
  z-index: 1;
}
.cycle-bottom-pill {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 14px;
  border-radius: 999px;
  background: rgba(248, 241, 224, 0.94);
  border: 1px solid rgba(176, 126, 40, 0.65);
  color: #54350f;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}
</style>
