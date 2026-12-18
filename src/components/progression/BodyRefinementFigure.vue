<script setup lang="ts">
// Chapter 1 Luyen The anatomical figure: 6-stage thresholds aligned to 1024x936 silhouette,
// progressive 4-tier (steps 1..24) radiance, and zero filter/box-shadow animations.
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_TOI_COT_LEVEL, TOI_COT_STAGE_IDS, TOI_COT_STEPS_24 } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import { VESSEL_PATHS } from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL, trBodyWithFallback } from './bodyPourChannel'

const props = defineProps<{
  toiCotLevel: number
}>()

const { t, te } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)

const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')
const nhucOverlayArt = wuxiaBodyArtUrl('nhuc-gold-overlay-aligned-v2')
const vertebraArt = wuxiaBodyArtUrl('anatomy-vertebra-lit-v1')
const heartArt = wuxiaBodyArtUrl('anatomy-heart-lit-v1')
const foreheadRingArt = wuxiaBodyArtUrl('forehead-ring-lit-v1')
const foreheadNodeArt = wuxiaBodyArtUrl('forehead-node-lit-v1')

// Effective step count rides the live pour progress when pouring Ch.1.
const effectiveSteps = computed(() => {
  const spec = pourVisual?.spec
  if (spec && spec.chapter === 'refinement') {
    return Math.max(0, pourVisual.progressAbs)
  }
  return Math.max(0, props.toiCotLevel)
})

// Exact 6-stage progression (Luyen Bi -> Nhuc -> Cot -> Huyet -> Tang -> Mach):
// Once unlocked in Realm 1 (steps 1..6), subsequent realm ranks keep all forged layers radiant.
const skinLit = computed(() => effectiveSteps.value >= 1)
const muscleLit = computed(() => effectiveSteps.value >= 2)

// Luyen Cot (step 2 -> 3): spine illuminates progressively bottom to top.
const vertebraVisible = computed(() => effectiveSteps.value > 2)
const vertebraLitCount = computed(() => {
  if (effectiveSteps.value >= 3) return 10
  if (effectiveSteps.value <= 2) return 0
  return Math.min(10, Math.floor((effectiveSteps.value - 2) * 10))
})

// Luyen Huyet (step 3 -> 4): blood vessels grow root-out while step 4 is in progress;
// once >= 4, pathLength & stroke-dasharray drop off cleanly so .bv-flow pulses unobstructed.
const vesselVisible = computed(() => effectiveSteps.value > 3)
const vesselGrowing = computed(() => effectiveSteps.value > 3 && effectiveSteps.value < 4)
const vesselProgress = computed(() => {
  if (effectiveSteps.value >= 4) return 1
  return Math.max(0, Math.min(1, effectiveSteps.value - 3))
})
function vesselFrac(index: number): string | undefined {
  if (!vesselGrowing.value) return undefined
  const val = Math.min(1, Math.max(0, vesselProgress.value * VESSEL_PATHS.length - index))
  return `${val} 1`
}

// Luyen Tang (step >= 5): beating golden heart + blood pulse flow.
const heartLit = computed(() => effectiveSteps.value >= 5)

// Luyen Mach (step 5 -> 6): forehead ring & 3 orbiting nodes; spins at >= 6.
const foreheadVisible = computed(() => effectiveSteps.value > 5)
const foreheadDone = computed(() => effectiveSteps.value >= 6)
const foreheadLitCount = computed(() => {
  if (effectiveSteps.value >= 6) return 3
  if (effectiveSteps.value <= 5) return 0
  return Math.min(3, Math.floor(((effectiveSteps.value - 5) * 100) / 30))
})

// Clear Bac 1..4 stage indicator + progressive tier aura across all 24 steps.
const activeStepIdx = computed(() => Math.min(MAX_TOI_COT_LEVEL - 1, Math.floor(effectiveSteps.value)))
const tierRank = computed(() => Math.min(4, Math.floor(activeStepIdx.value / 6) + 1))
const activeStageId = computed(() => {
  const step = TOI_COT_STEPS_24[activeStepIdx.value]
  return step?.stageId ?? TOI_COT_STAGE_IDS[activeStepIdx.value % 6]!
})
const tierPillText = computed(() => {
  const stage = t(`body.toiCotStages.${activeStageId.value}`)
  return trBodyWithFallback(t, te, 'body.toiCotStageBadge', 'Bậc {rank} · {stage}', {
    rank: tierRank.value,
    stage,
  })
})
const completedTier = computed(() => {
  const steps = effectiveSteps.value
  if (steps >= 19) return 4
  if (steps >= 13) return 3
  if (steps >= 7) return 2
  if (steps >= 1) return 1
  return 0
})
const tierAuraOpacity = computed(() => {
  if (effectiveSteps.value <= 0) return 0
  return Math.min(0.95, 0.28 + (effectiveSteps.value / MAX_TOI_COT_LEVEL) * 0.67)
})
</script>

<template>
  <div class="chapter-layer">
    <div
      class="toicot-tier-pill"
      :class="`tier-${tierRank}`"
      data-testid="toicot-tier-pill"
    >
      <span class="tier-pill-text">{{ tierPillText }}</span>
      <span class="tier-pips" aria-hidden="true">
        <span
          v-for="r in 4"
          :key="r"
          class="tier-pip"
          :class="{ done: Math.floor(effectiveSteps) >= r * 6, active: tierRank === r }"
        />
      </span>
    </div>
    <div
      v-if="completedTier > 0"
      class="toicot-tier-aura"
      :class="`tier-${completedTier}`"
      :data-tier="completedTier"
      :style="{ opacity: tierAuraOpacity }"
      aria-hidden="true"
    >
      <svg class="toicot-aura-svg" viewBox="0 0 1024 936">
        <circle cx="512" cy="468" r="290" class="aura-ring outer" />
        <circle v-if="completedTier >= 2" cx="512" cy="468" r="245" class="aura-ring mid" />
        <circle v-if="completedTier >= 3" cx="512" cy="468" r="198" class="aura-ring inner" />
        <polygon
          v-if="completedTier >= 4"
          points="512,158 765,305 765,631 512,778 259,631 259,305"
          class="aura-crown-hex"
        />
      </svg>
    </div>
    <img class="body-silhouette" :src="seatedArt" alt="" />
    <div v-if="skinLit" class="body-layer body-skin-layer lit">
      <img :src="seatedArt" alt="" />
    </div>
    <div v-if="muscleLit" class="body-layer body-muscle-layer">
      <img class="body-muscle-overlay" :src="nhucOverlayArt" alt="" />
    </div>
    <svg
      v-if="vesselVisible"
      class="body-blood"
      viewBox="0 0 1024 936"
      aria-hidden="true"
      :style="{
        maskImage: `url(${seatedArt})`,
        WebkitMaskImage: `url(${seatedArt})`,
        maskSize: '100% 100%',
        WebkitMaskSize: '100% 100%',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
      }"
    >
      <g transform="scale(0.8428 0.7228)">
        <defs>
          <g id="wuxiaBvessels">
            <path
              v-for="(vessel, i) in VESSEL_PATHS"
              :key="i"
              :stroke-width="vessel.w"
              :d="vessel.d"
              :pathLength="vesselGrowing ? 1 : undefined"
              :stroke-dasharray="vesselFrac(i)"
            />
          </g>
        </defs>
        <use href="#wuxiaBvessels" class="bv-base" />
        <use v-if="heartLit" href="#wuxiaBvessels" class="bv-flow" />
      </g>
    </svg>
    <div v-if="vertebraVisible" class="body-spine" aria-hidden="true">
      <span class="spine-core" :class="{ lit: vertebraLitCount > 0 }" />
      <img
        v-for="n in 10"
        :key="n"
        :class="{ lit: n > 10 - vertebraLitCount }"
        :src="vertebraArt"
        alt=""
      />
    </div>
    <img v-if="heartLit" class="body-heart" :src="heartArt" alt="" />
    <div v-if="foreheadVisible" class="body-forehead" :class="{ done: foreheadDone }" aria-hidden="true">
      <img class="forehead-ring" :src="foreheadRingArt" alt="" />
      <div class="forehead-orbit">
        <img
          v-for="(pt, i) in [{ x: 50, y: 4 }, { x: 10, y: 73 }, { x: 90, y: 73 }]"
          v-show="i < foreheadLitCount"
          :key="i"
          class="forehead-node"
          :style="{ left: `${pt.x}%`, top: `${pt.y}%` }"
          :src="foreheadNodeArt"
          alt=""
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; }
.toicot-tier-pill {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(247, 240, 224, 0.92);
  border: 1px solid rgba(164, 120, 44, 0.55);
  color: #5c3a14;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}
.toicot-tier-pill.tier-2 { border-color: rgba(182, 134, 42, 0.75); color: #52320e; }
.toicot-tier-pill.tier-3 { border-color: rgba(184, 122, 22, 0.85); color: #4a2808; }
.toicot-tier-pill.tier-4 { border-color: rgba(140, 86, 12, 0.95); background: rgba(255, 246, 218, 0.95); color: #3d1f04; }
.tier-pips { display: inline-flex; align-items: center; gap: 3px; }
.tier-pip {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  transform: rotate(45deg);
  border: 1px solid rgba(138, 96, 36, 0.6);
  background: rgba(210, 188, 146, 0.35);
}
.tier-pip.active { border-color: #c8861e; background: rgba(232, 178, 72, 0.65); }
.tier-pip.done { border-color: #9e6510; background: #d69828; }
.toicot-tier-aura {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background: radial-gradient(circle at 50% 52%, rgba(226, 182, 86, 0.24) 0%, rgba(212, 166, 72, 0.08) 46%, transparent 70%);
}
.toicot-tier-aura.tier-2 {
  background: radial-gradient(circle at 50% 52%, rgba(234, 186, 76, 0.32) 0%, rgba(196, 148, 56, 0.14) 50%, transparent 74%);
}
.toicot-tier-aura.tier-3 {
  background: radial-gradient(circle at 50% 52%, rgba(244, 198, 86, 0.42) 0%, rgba(124, 168, 118, 0.16) 54%, transparent 76%);
}
.toicot-tier-aura.tier-4 {
  background: radial-gradient(circle at 50% 50%, rgba(255, 214, 108, 0.5) 0%, rgba(112, 176, 134, 0.22) 56%, transparent 80%);
}
.toicot-aura-svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.aura-ring { fill: none; stroke: rgba(204, 152, 54, 0.45); stroke-width: 2; }
.aura-ring.mid { stroke: rgba(216, 168, 64, 0.55); stroke-dasharray: 10 8; animation: aura-rotate 26s linear infinite; transform-origin: 512px 468px; }
.aura-ring.inner { stroke: rgba(98, 156, 118, 0.6); stroke-dasharray: 16 10; animation: aura-rotate-rev 18s linear infinite; transform-origin: 512px 468px; }
.aura-crown-hex { fill: none; stroke: rgba(232, 184, 72, 0.7); stroke-width: 2.5; }
.body-silhouette { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; z-index: 1; }
.body-layer { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; }
.body-skin-layer { mask-image: linear-gradient(transparent 29%, #000 34%, #000 67%, transparent 74%); }
.body-skin-layer img { width: 100%; height: 100%; object-fit: contain; opacity: 0.92; }
.body-skin-layer.lit img { opacity: 1; }
.body-muscle-layer img.body-muscle-overlay {
  position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain;
  animation: body-pulse-soft 4.6s ease-in-out infinite;
}
.body-blood { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; opacity: 0.9; animation: body-pulse-soft 4.6s ease-in-out infinite; }
.bv-base { fill: none; stroke: #d69c32; stroke-linecap: round; opacity: 0.58; }
.bv-flow { fill: none; stroke: #ffebb6; stroke-linecap: round; stroke-dasharray: 26 124; opacity: 0.95; animation: blood-flow 1.1s linear infinite; }
.body-spine { position: absolute; left: 48.5%; top: 31%; width: 3%; height: 34%; display: flex; flex-direction: column; align-items: center; justify-content: space-between; pointer-events: none; z-index: 3; }
.body-spine img { width: 100%; height: 8%; object-fit: contain; z-index: 1; opacity: 0.3; }
.body-spine img.lit { opacity: 1; animation: body-pulse-soft 4.6s ease-in-out infinite; }
.spine-core { position: absolute; top: 3%; bottom: 3%; width: 1px; background: #8f9397; }
.spine-core.lit { background: #efca6b; box-shadow: 0 0 3px #eec46c; }
.body-heart {
  position: absolute; left: 54%; top: 38%; width: 8%; height: 12%; object-fit: contain;
  pointer-events: none; z-index: 4; transform-origin: center;
  animation: body-pulse-soft 4.6s ease-in-out infinite, heartbeat 1.1s ease-in-out infinite;
}
.body-forehead { position: absolute; left: 45.4%; top: 12.2%; width: 9.2%; aspect-ratio: 1; pointer-events: none; z-index: 4; }
.forehead-ring { width: 100%; height: 100%; object-fit: contain; animation: body-pulse-soft 4.6s ease-in-out infinite; }
.done .forehead-ring { animation: body-pulse-soft 4.6s ease-in-out infinite, forehead-spin 14s linear infinite; }
.forehead-orbit { position: absolute; inset: 0; animation: forehead-orbit-spin 12s linear infinite; }
.forehead-node { position: absolute; width: 17%; height: 17%; object-fit: contain; transform: translate(-50%, -50%); animation: body-pulse-soft 4.6s ease-in-out infinite; }

@keyframes body-pulse-soft { 0%, 100% { opacity: 0.78; } 50% { opacity: 1; } }
@keyframes aura-rotate { to { transform: rotate(360deg); } }
@keyframes aura-rotate-rev { to { transform: rotate(-360deg); } }
@keyframes blood-flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -150; } }
@keyframes heartbeat { 0%, 100% { scale: 1; } 12% { scale: 1.14; } 22% { scale: 1.02; } 34% { scale: 1.08; } 50% { scale: 1; } }
@keyframes forehead-orbit-spin { to { rotate: 360deg; } }
@keyframes forehead-spin { to { rotate: 360deg; } }

@media (prefers-reduced-motion: reduce) {
  .body-muscle-layer img, .body-blood, .body-spine img.lit, .forehead-ring, .forehead-orbit, .forehead-node, .bv-flow, .body-heart, .aura-ring.mid, .aura-ring.inner {
    animation: none;
  }
}
</style>
