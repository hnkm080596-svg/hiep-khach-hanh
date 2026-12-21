<script setup lang="ts">
// Chapter 4 Ngu Khi Quy Tang figure (45 steps = 9 rounds x 5 organs):
// Behind silhouette: continuously rotating Song-Ming Five-Fold Golden Lotus Mandala with 5 stylized emblems (zero text).
// Inside torso: 5 isolated Canvas 2D golden spiral particle vortexes at anatomical positions (zero connecting wires).

import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { MAX_ORGAN_RANK, ORGAN_IDS, type OrganId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import { NGU_KHI_ORGAN_META } from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'
import {
  createNguKhiSpiralState,
  renderNguKhiSpiralCanvas,
  type NguKhiSpiralPulse,
  type NguKhiSpiralState,
} from './nguKhiSpiralRenderer'

const props = defineProps<{
  organRanks: Readonly<Record<OrganId, number>>
}>()

const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')
const lotusArt = wuxiaBodyArtUrl('ngu-khi-lotus-mandala-v1')
const stageRef = ref<HTMLElement | null>(null)
const spiralCanvasRef = ref<HTMLCanvasElement | null>(null)

const PULSE_DURATION_SEC = 0.75
const flashingOrganId = ref<OrganId | null>(null)
let flashTimerId: ReturnType<typeof setTimeout> | null = null
let activePulseStartMs = 0
let activePulseOrganId: OrganId | null = null

function sectorMaskCss(centerDeg: number): string {
  const fromDeg = (centerDeg + 324) % 360
  return `conic-gradient(from ${fromDeg}deg at 50% 50%, transparent 0deg, #000 6deg, #000 66deg, transparent 72deg, transparent 360deg)`
}

function petalAuraCoords(centerDeg: number): { readonly auraX: number; readonly auraY: number } {
  const rad = (centerDeg * Math.PI) / 180
  return {
    auraX: Number((50 + 31 * Math.sin(rad)).toFixed(2)),
    auraY: Number((50 - 31 * Math.cos(rad)).toFixed(2)),
  }
}

const organNodes = computed(() =>
  NGU_KHI_ORGAN_META.map((meta) => {
    const rank = Math.max(0, Math.min(MAX_ORGAN_RANK, Math.trunc(props.organRanks[meta.id] ?? 0)))
    const litTier = rank >= 9 ? 4 : rank >= 6 ? 3 : rank >= 3 ? 2 : rank >= 1 ? 1 : 0
    const mask = sectorMaskCss(meta.petalAngleDeg)
    const { auraX, auraY } = petalAuraCoords(meta.petalAngleDeg)
    return {
      ...meta,
      rank,
      litTier,
      mask,
      auraX,
      auraY,
    }
  }),
)

const totalOrganSteps = computed(() => {
  const realTotal = ORGAN_IDS.reduce(
    (sum, id) => sum + Math.max(0, Math.min(MAX_ORGAN_RANK, props.organRanks[id] ?? 0)),
    0,
  )
  const spec = pourVisual?.spec
  if (
    spec &&
    spec.chapter === 'core' &&
    pourVisual &&
    realTotal >= spec.visualFromAbs &&
    realTotal <= spec.visualToAbs
  ) {
    return Math.max(0, Math.min(45, Math.floor(pourVisual.progressAbs + 1e-6)))
  }
  return realTotal
})

const flowTier = computed<0 | 1 | 2 | 3 | 4>(() => {
  const steps = totalOrganSteps.value
  if (steps <= 0) return 0
  const activeRound = Math.ceil(steps / ORGAN_IDS.length)
  if (activeRound >= 9) return 4
  if (activeRound >= 6) return 3
  if (activeRound >= 3) return 2
  return 1
})

const SPIN_DURATION_BY_TIER: Readonly<Record<0 | 1 | 2 | 3 | 4, string>> = {
  0: '72s',
  1: '58s',
  2: '48s',
  3: '39s',
  4: '32s',
}

const wheelBaseOpacity = computed(() => {
  const frac = totalOrganSteps.value / 45
  return Number((0.2 + frac * 0.1).toFixed(2))
})

const wheelStyle = computed(() => ({
  '--lotus-spin-dur': SPIN_DURATION_BY_TIER[flowTier.value],
}))

let spiralState: NguKhiSpiralState | null = null
let rafId = 0
let resizeObserver: ResizeObserver | null = null
let startMs = 0
let lastElapsedSec = 0

function resolveActivePulse(nowMs: number): NguKhiSpiralPulse | null {
  if (!activePulseOrganId || activePulseStartMs <= 0) return null
  const progress = (nowMs - activePulseStartMs) / (PULSE_DURATION_SEC * 1000)
  if (progress > 1) {
    activePulseOrganId = null
    activePulseStartMs = 0
    return null
  }
  return { organId: activePulseOrganId, progress: Math.max(0, progress) }
}

function triggerOrganFlash(organId: OrganId): void {
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  activePulseOrganId = organId
  activePulseStartMs = nowMs
  flashingOrganId.value = organId
  if (flashTimerId !== null) clearTimeout(flashTimerId)
  flashTimerId = setTimeout(() => {
    flashingOrganId.value = null
    flashTimerId = null
  }, PULSE_DURATION_SEC * 1000)
}

function syncSpiralCanvasAndDraw(timeSec = lastElapsedSec, nowMs = 0): void {
  const canvas = spiralCanvasRef.value
  if (!canvas) return
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null
  if (!ctx) return

  const rect = canvas.getBoundingClientRect()
  const cssW = Math.max(220, Math.round(rect.width || stageRef.value?.clientWidth || 440))
  const cssH = Math.max(200, Math.round(rect.height || stageRef.value?.clientHeight || 402))
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2)
  const targetW = Math.round(cssW * dpr)
  const targetH = Math.round(cssH * dpr)
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }

  if (!spiralState || spiralState.width !== cssW || spiralState.height !== cssH) {
    spiralState = createNguKhiSpiralState(
      cssW,
      cssH,
      organNodes.value.map((node) => ({
        id: node.id,
        xPct: node.x,
        yPct: node.y,
        rank: node.rank,
      })),
    )
  }

  lastElapsedSec = timeSec
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  renderNguKhiSpiralCanvas(ctx, spiralState, timeSec, nowMs > 0 ? resolveActivePulse(nowMs) : null)
}

function tickFrame(nowMs: number): void {
  if (!startMs) startMs = nowMs
  syncSpiralCanvasAndDraw((nowMs - startMs) / 1000, nowMs)
  rafId = window.requestAnimationFrame(tickFrame)
}

function startSpiralLoop(): void {
  syncSpiralCanvasAndDraw(0, 0)
  const reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!reduced && typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    rafId = window.requestAnimationFrame(tickFrame)
  }
}

watch(
  () => organNodes.value.map((n) => `${n.id}:${n.rank}`).join('|'),
  (_next, prev) => {
    if (prev) {
      const prevMap = new Map(
        prev.split('|').map((entry) => {
          const [id, r] = entry.split(':')
          return [id as OrganId, Number(r ?? 0)]
        }),
      )
      const upgraded = organNodes.value.find((n) => n.rank > (prevMap.get(n.id) ?? 0))
      if (upgraded) triggerOrganFlash(upgraded.id)
    }
    spiralState = null
    syncSpiralCanvasAndDraw(lastElapsedSec, typeof performance !== 'undefined' ? performance.now() : 0)
  },
)

onMounted(() => {
  startSpiralLoop()
  if (typeof ResizeObserver !== 'undefined' && stageRef.value) {
    resizeObserver = new ResizeObserver(() => {
      spiralState = null
      syncSpiralCanvasAndDraw(lastElapsedSec, 0)
    })
    resizeObserver.observe(stageRef.value)
  }
})

onBeforeUnmount(() => {
  if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(rafId)
  }
  rafId = 0
  if (flashTimerId !== null) clearTimeout(flashTimerId)
  flashTimerId = null
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div
    ref="stageRef"
    class="chapter-layer ngu-khi-stage"
    :data-flow-tier="flowTier"
    :data-steps="totalOrganSteps"
    data-testid="body-ngu-khi-figure"
  >
    <div
      class="lotus-wheel-rotator"
      :class="`tier-${flowTier}`"
      :style="wheelStyle"
      data-testid="ngu-khi-lotus-wheel"
      aria-hidden="true"
    >
      <img
        class="lotus-wheel-base"
        :src="lotusArt"
        :style="{ opacity: wheelBaseOpacity }"
        alt=""
      />
      <div
        v-for="node in organNodes"
        :key="node.id"
        class="lotus-petal-sector"
        :class="[`lit-${node.litTier}`, { 'is-flashing': flashingOrganId === node.id }]"
        :style="{ maskImage: node.mask, WebkitMaskImage: node.mask }"
        :data-organ="node.id"
        :data-organ-rank="node.rank"
        :data-lit-tier="node.litTier"
        :data-petal-angle="node.petalAngleDeg"
        :data-testid="`body-organ-${node.id}`"
      >
        <span
          v-if="node.litTier > 0"
          class="petal-emblem-aura"
          :style="{ left: `${node.auraX}%`, top: `${node.auraY}%` }"
        />
        <img class="petal-art-lit" :src="lotusArt" alt="" />
      </div>
    </div>

    <img class="body-silhouette" :src="seatedArt" alt="" />

    <canvas
      ref="spiralCanvasRef"
      class="organ-spiral-canvas"
      data-testid="ngu-khi-spiral-canvas"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.chapter-layer {
  position: absolute;
  inset: 0;
}

.lotus-wheel-rotator {
  position: absolute;
  left: 50%;
  top: 45.5%;
  height: 99%;
  width: auto;
  aspect-ratio: 1 / 1;
  z-index: 1;
  pointer-events: none;
  transform: translate(-50%, -50%) rotate(0deg);
  transform-origin: center center;
  animation: nguKhiLotusSpin var(--lotus-spin-dur, 72s) linear infinite;
  will-change: transform;
}

.lotus-wheel-base,
.petal-art-lit {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.lotus-wheel-base {
  filter: sepia(0.32) contrast(0.92);
  transition: opacity 0.3s ease;
}

.lotus-petal-sector {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.28s ease;
}

.lotus-petal-sector.lit-1 {
  opacity: 0.62;
}
.lotus-petal-sector.lit-2 {
  opacity: 0.78;
}
.lotus-petal-sector.lit-3 {
  opacity: 0.9;
  filter: saturate(1.08);
}
.lotus-petal-sector.lit-4 {
  opacity: 1;
  filter: saturate(1.15) brightness(1.06);
}

.lotus-petal-sector.is-flashing {
  animation: petalInvestFlash 0.75s ease-out;
}

.petal-emblem-aura {
  position: absolute;
  width: 32%;
  height: 32%;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(255, 226, 128, 0.32) 0%,
    rgba(238, 182, 68, 0.14) 45%,
    rgba(238, 182, 68, 0) 74%
  );
  pointer-events: none;
}
.lotus-petal-sector.lit-1 .petal-emblem-aura { opacity: 0.38; }
.lotus-petal-sector.lit-2 .petal-emblem-aura { opacity: 0.56; }
.lotus-petal-sector.lit-3 .petal-emblem-aura { opacity: 0.74; }
.lotus-petal-sector.lit-4 .petal-emblem-aura { opacity: 0.92; }

.body-silhouette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  z-index: 2;
  filter: drop-shadow(0 0 14px rgba(245, 190, 85, 0.34));
}

.organ-spiral-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 3;
  pointer-events: none;
}

@keyframes nguKhiLotusSpin {
  from {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

@keyframes petalInvestFlash {
  0% {
    transform: scale(1);
    opacity: 0.72;
  }
  38% {
    transform: scale(1.03);
    opacity: 1;
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .lotus-wheel-rotator,
  .lotus-petal-sector.is-flashing {
    animation: none;
  }
}
</style>
