<script setup lang="ts">
// Chapter 3 Cuu Chuyen Chan Khi figure (36 steps = 4 tiers x 9 turns):
// Full ink-black seated silhouette with violet spirit aura behind the expanding golden Qi Sea Galaxy at Dantian.

import { computed, inject } from 'vue'
import { MAX_CUU_CHUYEN_STEPS } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import BodyGalaxyCore from './BodyGalaxyCore.vue'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = defineProps<{
  cuuChuyenStep: number
}>()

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
</script>

<template>
  <div
    class="chapter-layer cycle-stage"
    :class="`tier-${tier}`"
    :data-tier="tier"
    :data-step="stepInt"
    data-testid="body-cuu-chuyen-figure"
  >
    <img class="body-silhouette" :src="seatedArt" alt="" />
    <BodyGalaxyCore :step="effectiveStep" id-prefix="cc" />
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; overflow: visible; }
.body-silhouette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 1;
  filter: drop-shadow(0 0 18px rgba(150, 120, 255, 0.4)) drop-shadow(0 0 42px rgba(120, 90, 220, 0.22));
  pointer-events: none;
  z-index: 1;
}
</style>
