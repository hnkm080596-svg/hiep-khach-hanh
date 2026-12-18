<script setup lang="ts">
// Reusable golden Qi Sea Galaxy compositor using public/assets/ui/wuxia-ui/body/galaxy-* PNGs.
// Used full-scale enveloping the seated body in Ch.3 Cuu Chuyen (steps 0..36)
// and scaled down at Dantian center in Ch.5 Hon Nguyen Cuu Trung keeping all spin animations.

import { computed } from 'vue'
import { MAX_CUU_CHUYEN_STEPS } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    step: number
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)

const safeStep = computed(() => Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, props.step)))
const frac = computed(() => safeStep.value / MAX_CUU_CHUYEN_STEPS)
const lit = computed(() => props.compact || safeStep.value >= 1)

const coreUrl = computed(() => wuxiaBodyArtUrl(lit.value ? 'galaxy-core-lit-v1' : 'galaxy-core-unlit-v1'))
const dustUrl = computed(() => wuxiaBodyArtUrl(lit.value ? 'galaxy-dust-lit-v1' : 'galaxy-dust-unlit-v1'))
const spiralUrl = computed(() => wuxiaBodyArtUrl(lit.value ? 'galaxy-spiral-lit-v1' : 'galaxy-spiral-unlit-v1'))
const ribbonUrl = computed(() =>
  wuxiaBodyArtUrl(props.compact || safeStep.value >= 10 ? 'galaxy-ribbon-lit-v1' : 'galaxy-ribbon-unlit-v1'),
)
const orbitCircleUrl = computed(() =>
  wuxiaBodyArtUrl(props.compact || safeStep.value >= 10 ? 'galaxy-orbit-circle-lit-v1' : 'galaxy-orbit-circle-unlit-v1'),
)
const orbitEllipseUrl = computed(() =>
  wuxiaBodyArtUrl(props.compact || safeStep.value >= 19 ? 'galaxy-orbit-ellipse-lit-v1' : 'galaxy-orbit-ellipse-unlit-v1'),
)
const orbitArcUrl = computed(() =>
  wuxiaBodyArtUrl(props.compact || safeStep.value >= 19 ? 'galaxy-orbit-arc-lit-v1' : 'galaxy-orbit-arc-unlit-v1'),
)
const starsUrl = computed(() =>
  wuxiaBodyArtUrl(props.compact || safeStep.value >= 28 ? 'galaxy-stars-lit-v1' : 'galaxy-stars-unlit-v1'),
)

const galaxyScale = computed(() => {
  if (props.compact) return 0.24
  return Number((0.42 + frac.value * 0.72).toFixed(3))
})

const containerOpacity = computed(() => {
  if (props.compact) return 0.96
  return Number((0.5 + frac.value * 0.5).toFixed(2))
})

const tier2Opacity = computed(() => {
  if (props.compact) return 0.88
  return Number(Math.min(0.92, Math.max(0.18, (safeStep.value - 4) / 14)).toFixed(2))
})

const tier3Opacity = computed(() => {
  if (props.compact) return 0.9
  return Number(Math.min(0.95, Math.max(0.12, (safeStep.value - 13) / 14)).toFixed(2))
})

const tier4Opacity = computed(() => {
  if (props.compact) return 0.94
  return Number(Math.min(1, Math.max(0.15, (safeStep.value - 22) / 14)).toFixed(2))
})
</script>

<template>
  <div
    class="galaxy-core-wrap"
    :class="{ compact, lit }"
    :data-compact="compact ? 'true' : 'false'"
    :style="{
      transform: `translate(-50%, -50%) scale(${galaxyScale})`,
      opacity: containerOpacity,
    }"
    aria-hidden="true"
  >
    <div class="galaxy-aura-bed" :class="{ lit }" />
    <img class="gx-layer gx-dust" :src="dustUrl" alt="" />
    <img class="gx-layer gx-spiral" :src="spiralUrl" alt="" />
    <img class="gx-layer gx-ribbon" :src="ribbonUrl" :style="{ opacity: tier2Opacity }" alt="" />
    <img class="gx-layer gx-orbit-circle" :src="orbitCircleUrl" :style="{ opacity: tier2Opacity }" alt="" />
    <img class="gx-layer gx-orbit-ellipse" :src="orbitEllipseUrl" :style="{ opacity: tier3Opacity }" alt="" />
    <img class="gx-layer gx-orbit-arc" :src="orbitArcUrl" :style="{ opacity: tier3Opacity }" alt="" />
    <img class="gx-layer gx-core" :src="coreUrl" alt="" />
    <img class="gx-layer gx-stars" :src="starsUrl" :style="{ opacity: tier4Opacity }" alt="" />
  </div>
</template>

<style scoped>
.galaxy-core-wrap {
  position: absolute;
  left: 50%;
  top: 60.5%;
  width: 82%;
  aspect-ratio: 3 / 2;
  pointer-events: none;
  z-index: 3;
  transition: transform 0.4s ease, opacity 0.35s ease;
}
.galaxy-core-wrap.compact {
  top: 47.9%;
  width: 82%;
}
.galaxy-aura-bed {
  position: absolute;
  inset: 8% 18%;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(255, 224, 128, 0.34) 0%,
    rgba(226, 162, 46, 0.16) 48%,
    transparent 74%
  );
  opacity: 0.45;
}
.galaxy-aura-bed.lit { opacity: 0.92; }

.gx-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  transform-origin: center center;
  pointer-events: none;
}
.gx-dust { animation: gxSpinCw 52s linear infinite; opacity: 0.78; }
.gx-spiral { animation: gxSpinCw 26s linear infinite; opacity: 0.94; }
.gx-ribbon { animation: gxSpinCcw 32s linear infinite; }
.gx-orbit-circle { animation: gxSpinCcw 38s linear infinite; }
.gx-orbit-ellipse { animation: gxSpinCw 42s linear infinite; }
.gx-orbit-arc { animation: gxSpinCw 20s linear infinite; }
.gx-core { animation: gxCoreSpin 16s linear infinite; }
.gx-stars { animation: gxStarsTwinkle 4.2s ease-in-out infinite; }

@keyframes gxSpinCw { to { transform: rotate(360deg); } }
@keyframes gxSpinCcw { to { transform: rotate(-360deg); } }
@keyframes gxCoreSpin {
  0% { transform: rotate(0deg) scale(0.96); }
  50% { transform: rotate(180deg) scale(1.06); }
  100% { transform: rotate(360deg) scale(0.96); }
}
@keyframes gxStarsTwinkle {
  0%, 100% { opacity: 0.62; transform: scale(0.97); }
  50% { opacity: 1; transform: scale(1.05); }
}

@media (prefers-reduced-motion: reduce) {
  .gx-layer { animation: none; }
}
</style>
