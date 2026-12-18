<script setup lang="ts">
// Chapter 1 Ren Than anatomical figure (24 steps = 6 stages x 4 progressive tiers):
// Luyen Bi 1..4 -> Nhuc 1..4 -> Cot 1..4 -> Huyet 1..4 -> Tang 1..4 -> Mach 1..4.
// Uses the 6 existing anatomical effects on the seated silhouette (zero added SVG aura rings).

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

const effectiveSteps = computed(() => {
  const realSteps = Math.max(0, Math.min(MAX_TOI_COT_LEVEL, props.toiCotLevel))
  const spec = pourVisual?.spec
  if (
    spec &&
    spec.chapter === 'refinement' &&
    pourVisual &&
    realSteps >= spec.visualFromAbs &&
    realSteps <= spec.visualToAbs
  ) {
    return Math.max(0, Math.min(MAX_TOI_COT_LEVEL, pourVisual.progressAbs))
  }
  return realSteps
})

function stageProgress(stageIndex: number): number {
  return Math.max(0, Math.min(4, effectiveSteps.value - stageIndex * 4))
}

// 1. Luyen Bi (steps 1..4): golden skin radiance expands softly across 4 progressive quarters.
const biProg = computed(() => stageProgress(0))
const skinVisible = computed(() => biProg.value > 0)
const skinRevealStyle = computed(() => {
  const frac = biProg.value / 4
  const opacity = Number((0.46 + frac * 0.54).toFixed(2))
  if (frac >= 0.999) return { opacity }
  const solidStop = Math.round(32 + frac * 54)
  const fadeEnd = Math.min(100, solidStop + 16)
  const mask = `linear-gradient(to bottom, #000 0%, #000 ${solidStop}%, transparent ${fadeEnd}%)`
  return { opacity, maskImage: mask, WebkitMaskImage: mask }
})

// 2. Luyen Nhuc (steps 5..8): golden muscle overlay reveals smoothly across 4 progressive bands.
const nhucProg = computed(() => stageProgress(1))
const muscleVisible = computed(() => nhucProg.value > 0)
const muscleRevealStyle = computed(() => {
  const frac = nhucProg.value / 4
  const opacity = Number((0.48 + frac * 0.52).toFixed(2))
  if (frac >= 0.999) return { opacity }
  const solidStop = Math.round(36 + frac * 52)
  const fadeEnd = Math.min(100, solidStop + 16)
  const mask = `linear-gradient(to bottom, #000 0%, #000 ${solidStop}%, transparent ${fadeEnd}%)`
  return { opacity, maskImage: mask, WebkitMaskImage: mask }
})

// 3. Luyen Cot (steps 9..12): 10 vertebrae ignite bottom-to-top in 4 clear increments (3 -> 5 -> 8 -> 10).
const cotProg = computed(() => stageProgress(2))
const vertebraVisible = computed(() => cotProg.value > 0)
const vertebraLitCount = computed(() => Math.min(10, Math.round((cotProg.value / 4) * 10)))

// 4. Luyen Huyet (steps 13..16): 22 blood vessels grow outward in 4 progressive quarters.
const huyetProg = computed(() => stageProgress(3))
const vesselVisible = computed(() => huyetProg.value > 0)
const vesselGrowing = computed(() => huyetProg.value > 0 && huyetProg.value < 4)
const vesselProgress = computed(() => huyetProg.value / 4)

function vesselGrowthVal(index: number): number {
  if (!vesselGrowing.value) return 1
  return Math.min(1, Math.max(0, vesselProgress.value * VESSEL_PATHS.length - index))
}

function vesselFrac(index: number): string | undefined {
  if (!vesselGrowing.value) return undefined
  return `${vesselGrowthVal(index)} 1`
}

// 5. Luyen Tang (steps 17..20): golden beating heart strengthens across 4 tiers + vessel pulse at tier 3..4.
const tangProg = computed(() => stageProgress(4))
const heartVisible = computed(() => tangProg.value > 0)
const bloodFlowLit = computed(() => tangProg.value >= 3)
const heartStyle = computed(() => {
  const frac = tangProg.value / 4
  return {
    opacity: Number((0.44 + frac * 0.56).toFixed(2)),
    transform: `scale(${(0.78 + frac * 0.24).toFixed(2)})`,
  }
})

// 6. Luyen Mach (steps 21..24): tier 1 lights forehead ring; tiers 2..4 ignite nodes 1..3 & spin at 4.
const machProg = computed(() => stageProgress(5))
const foreheadVisible = computed(() => machProg.value > 0)
const foreheadDone = computed(() => machProg.value >= 4)
const foreheadLitCount = computed(() => Math.min(3, Math.max(0, Math.floor(machProg.value) - 1)))

// Current active stage & tier (1..4) pill indicator.
const activeStepIdx = computed(() => Math.min(MAX_TOI_COT_LEVEL - 1, Math.floor(effectiveSteps.value)))
const activeSpec = computed(() => TOI_COT_STEPS_24[activeStepIdx.value] ?? TOI_COT_STEPS_24[0]!)
const activeStageId = computed(() => activeSpec.value.stageId ?? TOI_COT_STAGE_IDS[0])
const currentStageDoneRanks = computed(() => {
  if (effectiveSteps.value >= MAX_TOI_COT_LEVEL) return 4
  return Math.floor(stageProgress(activeSpec.value.stageIndex))
})
const displayRank = computed(() => Math.min(4, Math.max(1, activeSpec.value.realmRank)))
const tierPillText = computed(() => {
  const stage = t(`body.toiCotStages.${activeStageId.value}`)
  return trBodyWithFallback(t, te, 'body.toiCotStageBadge', '{stage} · {rank}/4', {
    rank: displayRank.value,
    stage,
  })
})
</script>

<template>
  <div class="chapter-layer">
    <div
      class="toicot-tier-pill"
      :class="`tier-${displayRank}`"
      :data-stage="activeStageId"
      data-testid="toicot-tier-pill"
    >
      <span class="tier-pill-text">{{ tierPillText }}</span>
      <span class="tier-pips" aria-hidden="true">
        <span
          v-for="r in 4"
          :key="r"
          class="tier-pip"
          :class="{ done: currentStageDoneRanks >= r, active: displayRank === r && currentStageDoneRanks < r }"
        />
      </span>
    </div>

    <img class="body-silhouette" :src="seatedArt" alt="" />

    <div
      v-if="skinVisible"
      class="body-layer body-skin-layer lit"
      :data-stage-tier="Math.ceil(biProg)"
      :style="skinRevealStyle"
    >
      <img :src="seatedArt" alt="" />
    </div>

    <div
      v-if="muscleVisible"
      class="body-layer body-muscle-layer"
      :data-stage-tier="Math.ceil(nhucProg)"
      :style="muscleRevealStyle"
    >
      <img class="body-muscle-overlay" :src="nhucOverlayArt" alt="" />
    </div>

    <svg
      v-if="vesselVisible"
      class="body-blood"
      :data-stage-tier="Math.ceil(huyetProg)"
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
              :visibility="vesselGrowthVal(i) <= 0 ? 'hidden' : 'visible'"
            />
          </g>
        </defs>
        <use href="#wuxiaBvessels" class="bv-base" />
        <use v-if="bloodFlowLit" href="#wuxiaBvessels" class="bv-flow" />
      </g>
    </svg>

    <div
      v-if="vertebraVisible"
      class="body-spine"
      :data-stage-tier="Math.ceil(cotProg)"
      aria-hidden="true"
    >
      <span class="spine-core" :class="{ lit: vertebraLitCount > 0 }" />
      <img
        v-for="n in 10"
        :key="n"
        :class="{ lit: n > 10 - vertebraLitCount }"
        :src="vertebraArt"
        alt=""
      />
    </div>

    <img
      v-if="heartVisible"
      class="body-heart"
      :data-stage-tier="Math.ceil(tangProg)"
      :style="heartStyle"
      :src="heartArt"
      alt=""
    />

    <div
      v-if="foreheadVisible"
      class="body-forehead"
      :class="{ done: foreheadDone }"
      :data-stage-tier="Math.ceil(machProg)"
      aria-hidden="true"
    >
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
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(247, 240, 224, 0.94);
  border: 1px solid rgba(164, 120, 44, 0.55);
  color: #5c3a14;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}
.toicot-tier-pill.tier-4 {
  border-color: rgba(140, 86, 12, 0.92);
  background: rgba(255, 246, 218, 0.96);
  color: #3d1f04;
}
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

.body-silhouette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  z-index: 1;
}
.body-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 2;
  transition: clip-path 0.35s ease, opacity 0.35s ease;
}
.body-skin-layer img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: sepia(0.85) saturate(2.1) brightness(1.38) contrast(1.06);
}
.body-muscle-layer img.body-muscle-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  animation: body-pulse-soft 4.6s ease-in-out infinite;
}
.body-blood {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 3;
  opacity: 0.92;
  animation: body-pulse-soft 4.6s ease-in-out infinite;
}
.bv-base { fill: none; stroke: #d69c32; stroke-linecap: round; opacity: 0.64; }
.bv-flow {
  fill: none;
  stroke: #ffebb6;
  stroke-linecap: round;
  stroke-dasharray: 26 124;
  opacity: 0.96;
  animation: blood-flow 1.1s linear infinite;
}
.body-spine {
  position: absolute;
  left: 48.5%;
  top: 31%;
  width: 3%;
  height: 34%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
  z-index: 3;
}
.body-spine img { width: 100%; height: 8%; object-fit: contain; z-index: 1; opacity: 0.25; transition: opacity 0.3s ease; }
.body-spine img.lit { opacity: 1; animation: body-pulse-soft 4.6s ease-in-out infinite; }
.spine-core { position: absolute; top: 3%; bottom: 3%; width: 1.5px; background: #8f9397; }
.spine-core.lit { background: #efca6b; box-shadow: 0 0 3px #eec46c; }
.body-heart {
  position: absolute;
  left: 54%;
  top: 38%;
  width: 8%;
  height: 12%;
  object-fit: contain;
  pointer-events: none;
  z-index: 4;
  transform-origin: center;
  animation: heartbeat 1.1s ease-in-out infinite;
}
.body-forehead {
  position: absolute;
  left: 45.4%;
  top: 12.2%;
  width: 9.2%;
  aspect-ratio: 1;
  pointer-events: none;
  z-index: 4;
}
.forehead-ring { width: 100%; height: 100%; object-fit: contain; animation: body-pulse-soft 4.6s ease-in-out infinite; }
.done .forehead-ring { animation: body-pulse-soft 4.6s ease-in-out infinite, forehead-spin 14s linear infinite; }
.forehead-orbit { position: absolute; inset: 0; animation: forehead-orbit-spin 12s linear infinite; }
.forehead-node {
  position: absolute;
  width: 17%;
  height: 17%;
  object-fit: contain;
  transform: translate(-50%, -50%);
  animation: body-pulse-soft 4.6s ease-in-out infinite;
}

@keyframes body-pulse-soft { 0%, 100% { opacity: 0.8; } 50% { opacity: 1; } }
@keyframes blood-flow { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -150; } }
@keyframes heartbeat { 0%, 100% { scale: 1; } 12% { scale: 1.14; } 22% { scale: 1.02; } 34% { scale: 1.08; } 50% { scale: 1; } }
@keyframes forehead-orbit-spin { to { rotate: 360deg; } }
@keyframes forehead-spin { to { rotate: 360deg; } }

@media (prefers-reduced-motion: reduce) {
  .body-muscle-layer img, .body-blood, .body-spine img.lit, .forehead-ring, .forehead-orbit, .forehead-node, .bv-flow, .body-heart {
    animation: none;
  }
}
</style>
