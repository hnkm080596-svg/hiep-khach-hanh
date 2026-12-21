<script setup lang="ts">
// Authentic Qi Sea Galaxy compositor ported from Tutienidle (gold-violet SVG Galactic Core,
// 24 deterministic golden-angle inward-streaming particles, 5 tilted counter-rotating orbit rings,
// and star field), using GPU-only transform/opacity animations and idPrefix gradient scoping.

import { computed } from 'vue'
import { MAX_CUU_CHUYEN_STEPS } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    step: number
    compact?: boolean
    idPrefix?: string
  }>(),
  {
    compact: false,
    idPrefix: 'cc',
  },
)

const GALAXY_RING_SPECS = [
  { key: 'ring-1', art: 'galaxy-orbit-circle-lit-v1', unlockStep: 6, x: 50, y: 49, w: 18, angle: 0, duration: 19, reverse: false },
  { key: 'ring-2', art: 'galaxy-orbit-ellipse-lit-v1', unlockStep: 12, x: 50, y: 49, w: 21, angle: -24, duration: 27, reverse: true },
  { key: 'ring-3', art: 'galaxy-orbit-ellipse-lit-v1', unlockStep: 18, x: 50, y: 49, w: 30, angle: 38, duration: 33, reverse: false },
  { key: 'ring-4', art: 'galaxy-orbit-circle-lit-v1', unlockStep: 24, x: 50, y: 49, w: 39, angle: 65, duration: 43, reverse: true },
  { key: 'ring-5', art: 'galaxy-orbit-ellipse-lit-v1', unlockStep: 30, x: 50, y: 49, w: 48, angle: -52, duration: 51, reverse: false },
] as const

const CORE_SPIRAL_ANGLES = [0, 90, 180, 270] as const
const CORE_INNER_ARMS = [0, 120, 240] as const

const CORE_INWARD_PARTICLES = Array.from({ length: 24 }, (_, i) => {
  const angle = Number(((i * 137.508) % 360).toFixed(1))
  const band = i % 3
  const r0 = 44 + (i % 5) * 6.5
  const swirl = (i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 2.2)
  const size = Number((1.35 + (i % 4) * 0.35).toFixed(2))
  const streak = Number((4.2 + (i % 4) * 1.4).toFixed(2))
  const duration = Number((1.3 + (i % 6) * 0.18).toFixed(2))
  const delay = Number((-(i * 0.19) % duration).toFixed(2))
  const color =
    band === 0
      ? 'rgba(255, 220, 125, 0.85)'
      : band === 1
        ? 'rgba(195, 155, 255, 0.82)'
        : 'rgba(255, 245, 200, 0.9)'
  const headColor = band === 1 ? '#f3e8ff' : '#fffdf2'
  return { id: i, angle, r0, swirl, size, streak, duration, delay, color, headColor }
})

const safePrefix = computed(() => props.idPrefix.replace(/[^a-zA-Z0-9_-]/g, '') || 'cc')
const safeStep = computed(() => Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, props.step)))
const coreLit = computed(() => props.compact || safeStep.value >= 1)
const orbitRings = computed(() =>
  GALAXY_RING_SPECS.map((ring, idx) => ({
    ...ring,
    lit: props.compact || safeStep.value >= ring.unlockStep,
    delaySec: -(idx * 7),
    src: wuxiaBodyArtUrl(ring.art),
  })),
)
const starsLit = computed(() => props.compact || safeStep.value >= 23)
const starsUrl = wuxiaBodyArtUrl('galaxy-stars-lit-v1')
</script>

<template>
  <div
    class="galaxy-core-wrap"
    :class="{ compact, lit: coreLit }"
    :data-compact="compact ? 'true' : 'false'"
    aria-hidden="true"
  >
    <svg
      class="body-galaxy-piece galaxy-core"
      :class="{ lit: coreLit }"
      viewBox="-80 -80 160 160"
      aria-hidden="true"
    >
      <defs>
        <radialGradient :id="`${safePrefix}-coreHalo`" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(255, 242, 190, 0.94)" />
          <stop offset="28%" stop-color="rgba(255, 198, 95, 0.64)" />
          <stop offset="58%" stop-color="rgba(178, 120, 255, 0.36)" />
          <stop offset="82%" stop-color="rgba(115, 72, 220, 0.14)" />
          <stop offset="100%" stop-color="rgba(90, 50, 190, 0)" />
        </radialGradient>
        <radialGradient :id="`${safePrefix}-coreBall`" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#ffffff" />
          <stop offset="28%" stop-color="#fff6cf" />
          <stop offset="58%" stop-color="#ffbe55" />
          <stop offset="84%" stop-color="#c96b1e" />
          <stop offset="100%" stop-color="rgba(135, 55, 190, 0)" />
        </radialGradient>
        <linearGradient :id="`${safePrefix}-spiralGold`" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="rgba(255, 250, 220, 0.95)" />
          <stop offset="48%" stop-color="rgba(255, 198, 92, 0.62)" />
          <stop offset="100%" stop-color="rgba(175, 120, 255, 0)" />
        </linearGradient>
        <linearGradient :id="`${safePrefix}-spiralViolet`" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="rgba(240, 225, 255, 0.88)" />
          <stop offset="52%" stop-color="rgba(170, 125, 255, 0.48)" />
          <stop offset="100%" stop-color="rgba(115, 70, 215, 0)" />
        </linearGradient>
      </defs>

      <circle class="core-halo-disc" cx="0" cy="0" r="68" :fill="`url(#${safePrefix}-coreHalo)`" />

      <g class="galaxy-spiral-outer">
        <g v-for="(deg, si) in CORE_SPIRAL_ANGLES" :key="`arm-${deg}`" :transform="`rotate(${deg})`">
          <path
            d="M 0,0 C 10,-3 22,-13 28,-28 C 33,-40 26,-52 12,-58"
            fill="none"
            :stroke="si % 2 === 0 ? `url(#${safePrefix}-spiralGold)` : `url(#${safePrefix}-spiralViolet)`"
            :stroke-width="si % 2 === 0 ? 3.2 : 2.4"
            stroke-linecap="round"
          />
        </g>
      </g>

      <g class="galaxy-spiral-inner">
        <circle
          cx="0"
          cy="0"
          r="22"
          fill="none"
          stroke="rgba(255, 228, 158, 0.45)"
          stroke-width="1.3"
          stroke-dasharray="7 9"
          stroke-linecap="round"
        />
        <g v-for="deg in CORE_INNER_ARMS" :key="`in-${deg}`" :transform="`rotate(${deg})`">
          <path
            d="M 0,0 C 7,2 14,10 16,21"
            fill="none"
            :stroke="`url(#${safePrefix}-spiralGold)`"
            stroke-width="2.1"
            stroke-linecap="round"
          />
        </g>
      </g>

      <g class="zt-inward-particles">
        <g v-for="p in CORE_INWARD_PARTICLES" :key="p.id" :transform="`rotate(${p.angle})`">
          <g
            class="zt-inward-mote"
            :style="{
              '--r0': `${p.r0}px`,
              '--swirl': `${p.swirl}px`,
              '--dur': `${p.duration}s`,
              '--delay': `${p.delay}s`,
            }"
          >
            <ellipse class="mote-tail" :cx="p.streak * 0.45" cy="0" :rx="p.streak" :ry="p.size * 0.46" :fill="p.color" />
            <circle class="mote-head" cx="0" cy="0" :r="p.size" :fill="p.headColor" />
          </g>
        </g>
      </g>

      <circle class="core-shock-ring" cx="0" cy="0" r="15" />
      <circle cx="0" cy="0" r="19" :fill="`url(#${safePrefix}-coreBall)`" />
      <path
        class="core-starflare"
        d="M -24,0 Q -3.5,0 0,-24 Q 3.5,0 24,0 Q 3.5,0 0,24 Q -3.5,0 -24,0 Z"
        fill="rgba(255, 252, 235, 0.88)"
      />
      <path
        class="core-starflare-diag"
        d="M -12,-12 Q -1.5,0 12,-12 Q 0,1.5 12,12 Q 1.5,0 -12,12 Q 0,-1.5 -12,-12 Z"
        fill="rgba(255, 238, 185, 0.65)"
      />
      <circle cx="0" cy="0" r="5.2" fill="#ffffff" />
    </svg>

    <template v-for="piece in orbitRings" :key="piece.key">
      <img
        v-if="piece.lit"
        class="body-galaxy-piece orbiting"
        :style="{
          left: `${piece.x}%`,
          top: `${piece.y}%`,
          width: `${piece.w}%`,
          '--orbit-angle': `${piece.angle}deg`,
          animationDuration: `${piece.duration}s`,
          animationDirection: piece.reverse ? 'reverse' : 'normal',
          animationDelay: `${piece.delaySec}s`,
        }"
        :src="piece.src"
        alt=""
      />
    </template>

    <img v-if="starsLit" class="body-galaxy-stars" :src="starsUrl" alt="" />
  </div>
</template>

<style scoped>
.galaxy-core-wrap {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 100%;
  height: 100%;
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: 3;
}
.galaxy-core-wrap.compact {
  z-index: 5;
  top: 63.2%;
  transform: translate(-50%, -50%) scale(0.32);
}

.body-galaxy-piece {
  position: absolute;
  left: 50%;
  top: 49%;
  height: auto;
  transform: translate(-50%, -50%) rotate(var(--orbit-angle, 0deg));
  pointer-events: none;
}
.body-galaxy-piece.orbiting {
  animation: orbit-drift 28s linear infinite;
}
.body-galaxy-stars {
  position: absolute;
  left: 34%;
  top: 46%;
  width: 32%;
  height: 20%;
  object-fit: contain;
  pointer-events: none;
  opacity: 0.78;
  animation: gxStarsPulse 4.6s ease-in-out infinite;
}

.galaxy-core {
  width: 14%;
  aspect-ratio: 1;
  overflow: visible;
  z-index: 4;
  opacity: 0.28;
  filter: drop-shadow(0 0 8px rgba(255, 210, 105, 0.52)) drop-shadow(0 0 18px rgba(165, 115, 255, 0.34));
  transition: opacity 0.35s ease;
}
.galaxy-core.lit {
  opacity: 1;
}
.galaxy-core.lit .core-halo-disc {
  transform-origin: 0 0;
  animation: ztHaloBreathe 3.6s ease-in-out infinite;
}
.galaxy-core.lit .galaxy-spiral-outer {
  transform-origin: 0 0;
  animation: ztCoreSpin 9.5s linear infinite;
}
.galaxy-core.lit .galaxy-spiral-inner {
  transform-origin: 0 0;
  animation: ztCoreSpin 4.4s linear infinite;
}
.galaxy-core.lit .zt-inward-particles {
  transform-origin: 0 0;
  animation: ztCoreSpin 18s linear infinite;
}
.galaxy-core.lit .zt-inward-mote {
  animation: ztInwardGather var(--dur, 1.6s) cubic-bezier(0.32, 0, 0.86, 0.72) var(--delay, 0s) infinite;
}
.galaxy-core.lit .core-shock-ring {
  fill: none;
  stroke: rgba(255, 236, 175, 0.65);
  stroke-width: 1.4;
  transform-origin: 0 0;
  animation: ztCoreShock 2.1s ease-in-out infinite;
}
.galaxy-core.lit .core-starflare {
  transform-origin: 0 0;
  animation: ztStarflarePulse 2.8s ease-in-out infinite;
}
.galaxy-core.lit .core-starflare-diag {
  transform-origin: 0 0;
  animation: ztStarflarePulse 2.8s ease-in-out -1.4s infinite;
}

@keyframes ztCoreSpin { to { transform: rotate(360deg); } }
@keyframes ztHaloBreathe {
  0%, 100% { transform: scale(0.95); opacity: 0.84; }
  50% { transform: scale(1.09); opacity: 1; }
}
@keyframes ztInwardGather {
  0% { transform: translate(var(--r0, 52px), var(--swirl, 5px)) scale(0.35); opacity: 0; }
  18% { opacity: 0.95; }
  66% { transform: translate(calc(var(--r0, 52px) * 0.34), calc(var(--swirl, 5px) * 0.18)) scale(1.12); opacity: 1; }
  92% { opacity: 0.9; }
  100% { transform: translate(0px, 0px) scale(0.12); opacity: 0; }
}
@keyframes ztCoreShock {
  0% { transform: scale(0.55); opacity: 0.85; }
  100% { transform: scale(2.45); opacity: 0; }
}
@keyframes ztStarflarePulse {
  0%, 100% { transform: scale(0.88); opacity: 0.72; }
  50% { transform: scale(1.16); opacity: 1; }
}
@keyframes orbit-drift {
  from { transform: translate(-50%, -50%) rotate(var(--orbit-angle, 0deg)) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(var(--orbit-angle, 0deg)) rotate(360deg); }
}
@keyframes gxStarsPulse {
  0%, 100% { opacity: 0.65; }
  50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .body-galaxy-piece.orbiting,
  .body-galaxy-stars,
  .galaxy-core.lit .core-halo-disc,
  .galaxy-core.lit .galaxy-spiral-outer,
  .galaxy-core.lit .galaxy-spiral-inner,
  .galaxy-core.lit .zt-inward-particles,
  .galaxy-core.lit .zt-inward-mote,
  .galaxy-core.lit .core-shock-ring,
  .galaxy-core.lit .core-starflare,
  .galaxy-core.lit .core-starflare-diag {
    animation: none;
  }
}
</style>
