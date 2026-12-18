<script setup lang="ts">
// Chapter 5 Hon Nguyen Cuu Trung figure (54 steps = 9 concentric rings of 2..10 words):
// Softly dimmed seated silhouette behind the shrunk spinning Cuu Chuyen Galaxy at Dantian,
// surrounded by 9 concentric calligraphy word rings (2, 3, 4, 5, 6, 7, 8, 9, 10 = 54 words).
// Each ring begins spinning once all of its words are lit, with adjacent rings counter-rotating.

import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  countCompletedHonNguyenRings,
  MAX_HON_NGUYEN_STEPS,
} from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import BodyGalaxyCore from './BodyGalaxyCore.vue'
import {
  BODY_STAGE_VIEW_H,
  BODY_STAGE_VIEW_W,
  HON_NGUYEN_CENTER,
  HON_NGUYEN_RING_GEOMETRIES,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL, trBodyWithFallback } from './bodyPourChannel'

const props = defineProps<{
  honNguyenStep: number
}>()

const { t, te } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')

const effectiveStep = computed(() => {
  const realStep = Math.max(0, Math.min(MAX_HON_NGUYEN_STEPS, props.honNguyenStep))
  const spec = pourVisual?.spec
  if (
    spec &&
    spec.chapter === 'kim_cang' &&
    pourVisual &&
    realStep >= spec.visualFromAbs &&
    realStep <= spec.visualToAbs
  ) {
    return Math.max(0, Math.min(MAX_HON_NGUYEN_STEPS, pourVisual.progressAbs))
  }
  return realStep
})

const stepInt = computed(() => Math.floor(effectiveStep.value + 1e-6))
const completedRings = computed(() => countCompletedHonNguyenRings(stepInt.value))
const activeTierDisplay = computed(() => Math.min(9, completedRings.value + (stepInt.value < MAX_HON_NGUYEN_STEPS ? 1 : 0)))

const renderedRings = computed(() =>
  HON_NGUYEN_RING_GEOMETRIES.map((ring) => {
    const completed = stepInt.value >= ring.endStep
    const started = stepInt.value >= ring.startStep
    return {
      ...ring,
      completed,
      started,
      words: ring.words.map((w) => ({
        ...w,
        lit: stepInt.value >= w.globalStep,
        isNext: stepInt.value + 1 === w.globalStep,
        label: t(`body.honNguyenWords.${w.wordId}`),
      })),
    }
  }),
)

const bottomBadgeText = computed(() =>
  trBodyWithFallback(t, te, 'body.honNguyenTierBadge', 'Bậc {tier}/9 · {cur}/54', {
    tier: activeTierDisplay.value,
    cur: stepInt.value,
  }),
)
</script>

<template>
  <div
    class="chapter-layer hon-nguyen-stage"
    :data-step="stepInt"
    :data-completed-rings="completedRings"
    data-testid="body-kim-cang-figure"
  >
    <img class="body-silhouette-dim" :src="seatedArt" alt="" />
    <BodyGalaxyCore :step="36" compact />

    <svg
      class="hon-nguyen-svg"
      :viewBox="`0 0 ${BODY_STAGE_VIEW_W} ${BODY_STAGE_VIEW_H}`"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <g :transform="`translate(${HON_NGUYEN_CENTER.x} ${HON_NGUYEN_CENTER.y})`">
        <g
          v-for="ring in renderedRings"
          :key="ring.id"
          class="hn-ring-group"
          :class="{ spinning: ring.completed, reverse: ring.reverse, started: ring.started }"
          :data-ring-tier="ring.tier"
          :data-ring-spinning="ring.completed ? 'true' : 'false'"
          :data-ring-direction="ring.reverse ? 'ccw' : 'cw'"
          :style="ring.completed ? { animationDuration: `${ring.durationSec}s` } : undefined"
        >
          <circle
            cx="0"
            cy="0"
            :r="ring.radius"
            class="hn-ring-guide"
            :class="{ completed: ring.completed, started: ring.started }"
          />
          <text
            v-for="w in ring.words"
            :key="w.globalStep"
            :x="w.x"
            :y="w.y"
            :transform="`rotate(${w.rotateDeg} ${w.x} ${w.y})`"
            text-anchor="middle"
            dominant-baseline="central"
            class="hn-word"
            :class="{ lit: w.lit, next: w.isNext, completed: ring.completed }"
            :data-word-step="w.globalStep"
            :data-word-lit="w.lit ? 'true' : 'false'"
          >
            {{ w.label }}
          </text>
        </g>
      </g>
    </svg>

    <div class="hn-bottom-pill" data-testid="hon-nguyen-tier-pill">
      <span>{{ bottomBadgeText }}</span>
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
  opacity: 0.28;
  transform: translateY(-11.8%) scale(0.89);
  pointer-events: none;
  z-index: 1;
}
.hon-nguyen-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 4;
  overflow: visible;
}
.hn-ring-group {
  transform-box: view-box;
  transform-origin: 0 0;
}
.hn-ring-group.spinning {
  animation: hnRingSpin linear infinite;
}
.hn-ring-group.spinning.reverse {
  animation-direction: reverse;
}
.hn-ring-guide {
  fill: none;
  stroke: rgba(128, 96, 48, 0.26);
  stroke-width: 1.2;
  stroke-dasharray: 4 5;
}
.hn-ring-guide.started {
  stroke: rgba(196, 146, 54, 0.44);
}
.hn-ring-guide.completed {
  stroke: rgba(218, 162, 46, 0.68);
  stroke-dasharray: none;
  stroke-width: 1.7;
}
.hn-word {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 26px;
  font-weight: 600;
  fill: #5a4324;
  opacity: 0.62;
  paint-order: stroke;
  stroke: rgba(248, 240, 222, 0.8);
  stroke-width: 2.8px;
  stroke-linejoin: round;
}
.hn-word.next {
  fill: #9b5a0c;
  opacity: 0.94;
  font-size: 27px;
  stroke: rgba(255, 244, 210, 0.96);
  stroke-width: 3.6px;
}
.hn-word.lit {
  fill: #fff6c8;
  font-size: 28px;
  font-weight: 700;
  opacity: 1;
  stroke: #5c2e04;
  stroke-width: 4.4px;
  filter: drop-shadow(0 0 5px rgba(242, 180, 44, 0.85));
}
.hn-word.lit.completed {
  fill: #fff9dc;
  stroke: #6e3604;
  stroke-width: 4.6px;
  filter: drop-shadow(0 0 6px rgba(255, 198, 62, 0.95));
}

.hn-bottom-pill {
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  display: inline-flex;
  align-items: center;
  padding: 3px 13px;
  border-radius: 999px;
  background: rgba(248, 241, 224, 0.94);
  border: 1px solid rgba(176, 126, 40, 0.68);
  color: #54350f;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}

@keyframes hnRingSpin { to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
  .hn-ring-group.spinning { animation: none; }
}
</style>
