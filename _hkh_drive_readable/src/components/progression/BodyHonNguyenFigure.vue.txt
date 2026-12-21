<script setup lang="ts">
// Chapter 5 Hon Nguyen Cuu Trung figure (54 steps across 9 progressive pillars + 10th zenith "Hon Nguyen"):
// Foreground ink-black seated silhouette framed by radiant golden qi aura (no Chu Thien),
// surrounded by 4-layer 60 FPS cascading Vietnamese calligraphy columns (UTM OngDoGia) on back & front canvases.

import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  countCompletedHonNguyenRings,
  HON_NGUYEN_RING_SPECS,
  MAX_HON_NGUYEN_STEPS,
} from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import { BODY_POUR_VISUAL } from './bodyPourChannel'
import {
  createHonNguyenRainState,
  renderHonNguyenBackLayer,
  renderHonNguyenFrontLayer,
  stepHonNguyenRainState,
  type HonNguyenColumnGroup,
  type HonNguyenRainState,
} from './honNguyenRainRenderer'

const props = defineProps<{
  honNguyenStep: number
}>()

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')

const stageRef = ref<HTMLElement | null>(null)
const backCanvasRef = ref<HTMLCanvasElement | null>(null)
const frontCanvasRef = ref<HTMLCanvasElement | null>(null)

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

const columnGroups = computed<readonly HonNguyenColumnGroup[]>(() => {
  const tierGroups: HonNguyenColumnGroup[] = HON_NGUYEN_RING_SPECS.map((ring) => {
    const active = stepInt.value >= ring.startStep
    const unlockedCount = active ? Math.max(1, Math.min(ring.count, stepInt.value - ring.startStep + 1)) : 0
    const words = active
      ? ring.wordIds.slice(0, unlockedCount).map((wId) => t(`body.honNguyenWords.${wId}`))
      : []
    return {
      tier: ring.tier,
      id: ring.id,
      active,
      words,
      isZenithPillar: false,
    }
  })

  tierGroups.push({
    tier: 10,
    id: 'hon_nguyen',
    active: true,
    words: ['Hỗn', 'Nguyên'],
    isZenithPillar: true,
  })
  return tierGroups
})

let rainState: HonNguyenRainState | null = null
let rafId = 0
let resizeObserver: ResizeObserver | null = null
let lastFrameMs = 0
let startMs = 0

function syncCanvasesAndDraw(timeSec = 0): void {
  const backCanvas = backCanvasRef.value
  const frontCanvas = frontCanvasRef.value
  if (!backCanvas || !frontCanvas) return
  const backCtx = typeof backCanvas.getContext === 'function' ? backCanvas.getContext('2d') : null
  const frontCtx = typeof frontCanvas.getContext === 'function' ? frontCanvas.getContext('2d') : null
  if (!backCtx || !frontCtx) return

  const rect = backCanvas.getBoundingClientRect()
  const cssW = Math.max(240, Math.round(rect.width || stageRef.value?.clientWidth || 500))
  const cssH = Math.max(220, Math.round(rect.height || stageRef.value?.clientHeight || 457))
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2)

  for (const canvas of [backCanvas, frontCanvas]) {
    const targetW = Math.round(cssW * dpr)
    const targetH = Math.round(cssH * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
  }

  if (!rainState || rainState.width !== cssW || rainState.height !== cssH || rainState.stepInt !== stepInt.value) {
    rainState = createHonNguyenRainState(cssW, cssH, columnGroups.value, stepInt.value, MAX_HON_NGUYEN_STEPS)
  }

  backCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  frontCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
  renderHonNguyenBackLayer(backCtx, rainState, timeSec)
  renderHonNguyenFrontLayer(frontCtx, rainState, timeSec)
}

function tickFrame(nowMs: number): void {
  if (!startMs) startMs = nowMs
  const dtSec = lastFrameMs ? (nowMs - lastFrameMs) / 1000 : 0
  lastFrameMs = nowMs
  if (rainState && dtSec > 0) stepHonNguyenRainState(rainState, dtSec)
  syncCanvasesAndDraw((nowMs - startMs) / 1000)
  rafId = window.requestAnimationFrame(tickFrame)
}

function startRainLoop(): void {
  syncCanvasesAndDraw(0)
  const reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!reduced && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    rafId = window.requestAnimationFrame(tickFrame)
  }
}

watch([stepInt, columnGroups], () => {
  rainState = null
  syncCanvasesAndDraw(0)
})

onMounted(() => {
  startRainLoop()
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    void document.fonts.ready.then(() => syncCanvasesAndDraw(0))
  }
  if (typeof ResizeObserver !== 'undefined' && stageRef.value) {
    resizeObserver = new ResizeObserver(() => {
      rainState = null
      syncCanvasesAndDraw(0)
    })
    resizeObserver.observe(stageRef.value)
  }
})

onBeforeUnmount(() => {
  if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(rafId)
  }
  rafId = 0
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div
    ref="stageRef"
    class="chapter-layer hon-nguyen-stage"
    :data-step="stepInt"
    :data-completed-rings="completedRings"
    data-testid="body-kim-cang-figure"
  >
    <canvas
      ref="backCanvasRef"
      class="hn-rain-canvas hn-rain-back"
      data-testid="hon-nguyen-rain-back"
      aria-hidden="true"
    />

    <img class="body-silhouette" :src="seatedArt" alt="" />

    <canvas
      ref="frontCanvasRef"
      class="hn-rain-canvas hn-rain-front"
      data-testid="hon-nguyen-rain-front"
      aria-hidden="true"
    />

    <div class="hn-column-registry" aria-hidden="true">
      <span
        v-for="col in columnGroups"
        :key="col.id"
        :data-column-tier="col.tier"
        :data-column-active="col.active ? 'true' : 'false'"
        :data-column-zenith="col.isZenithPillar ? 'true' : 'false'"
        :data-column-words="col.words.join(' ')"
      />
    </div>
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; overflow: visible; }

.hn-rain-canvas {
  position: absolute;
  inset: -42px -180px;
  width: calc(100% + 360px);
  height: calc(100% + 84px);
  pointer-events: none;
  mask-image: radial-gradient(
    ellipse 50% 49% at 50% 50%,
    #000 0%,
    #000 58%,
    rgba(0, 0, 0, 0.8) 74%,
    rgba(0, 0, 0, 0.3) 89%,
    transparent 100%
  );
  -webkit-mask-image: radial-gradient(
    ellipse 50% 49% at 50% 50%,
    #000 0%,
    #000 58%,
    rgba(0, 0, 0, 0.8) 74%,
    rgba(0, 0, 0, 0.3) 89%,
    transparent 100%
  );
}
.hn-rain-back { z-index: 1; }
.hn-rain-front { z-index: 5; }

.body-silhouette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  opacity: 1;
  transform-origin: 50% 88%;
  transform: scale(0.84);
  filter: drop-shadow(0 0 14px rgba(255, 224, 130, 0.56)) drop-shadow(0 0 32px rgba(244, 186, 68, 0.36));
  pointer-events: none;
  z-index: 3;
}

.hn-column-registry {
  display: none;
}
</style>
