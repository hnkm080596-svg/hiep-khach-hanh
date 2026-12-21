<script setup lang="ts">
// Chapter 2 Ky Kinh Bat Mach figure (32 steps = 4 rounds x 8 meridians):
// Authentic irregular zigzag polylines, 4 twinkling Tieu Mach interior dots per channel,
// WAAPI shared-clock single traveling spark + sonar ring ping + glyph flash on arrival,
// crisp Vietnamese labels + glowing dots scaled cleanly by Rank 0..4, zero Dieu Khi / Ngu Tinh UI.

import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_MERIDIAN_RANK, type MeridianId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import {
  BODY_STAGE_VIEW_H,
  BODY_STAGE_VIEW_W,
  buildMeridianChannelDots,
  MERIDIAN_LOOP_ORDER,
  MERIDIAN_POINTS,
  ORDERED_MERIDIAN_LINKS,
  toStageSvgPoint,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = withDefaults(
  defineProps<{
    meridianRanks: Readonly<Partial<Record<MeridianId, number>>>
    nextMeridianId?: string | null
  }>(),
  {
    nextMeridianId: null,
  },
)

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const stanceArt = wuxiaBodyArtUrl('silhouette-stance-v1')
const stageRoot = ref<HTMLElement | null>(null)
let meridianAnims: Animation[] = []
let meridianEpoch: number | null = null

function resolveMeridianShortLabel(id: MeridianId): string {
  const full = t(`v3.meridians.${id}`)
  return full.replace(/\s+Mạch$/i, '').replace(/\s+Vessel$/i, '').replace(/\s+Channel$/i, '') || id
}

const allNodes = computed(() => {
  const spec = pourVisual?.spec
  const pouringId = spec && spec.chapter === 'meridian' ? (spec.targetId as MeridianId) : null

  return MERIDIAN_LOOP_ORDER.map((id, index) => {
    const rawRank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.floor(props.meridianRanks[id] ?? 0)))
    const isPouring =
      pouringId === id &&
      pourVisual !== null &&
      spec != null &&
      rawRank >= spec.visualFromAbs &&
      rawRank <= spec.visualToAbs
    const effRank = isPouring ? Math.max(0, Math.min(MAX_MERIDIAN_RANK, pourVisual.progressAbs)) : rawRank
    const pt = MERIDIAN_POINTS[index] ?? [50, 50]
    const unlocked = rawRank >= 1 || effRank > 0
    const done = rawRank >= MAX_MERIDIAN_RANK
    return {
      id,
      index,
      x: pt[0],
      y: pt[1],
      rank: rawRank,
      effRank,
      unlocked,
      done,
      isNext: props.nextMeridianId === id,
      state: done ? 'done' : unlocked ? 'lit' : 'dormant',
      shortLabel: resolveMeridianShortLabel(id),
    }
  })
})

const links = computed(() =>
  ORDERED_MERIDIAN_LINKS.map((link, orderIndex) => {
    const ownerNode = allNodes.value[orderIndex] ?? allNodes.value[0]!
    const dotsPct = buildMeridianChannelDots(link)
    const dotsSvg = dotsPct.map(toStageSvgPoint)
    const rank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.floor(ownerNode.effRank + 1e-6)))
    const active = rank >= 1
    return {
      key: `${link.from}-${link.to}`,
      ownerId: link.ownerId,
      orderIndex,
      dotsSvg,
      pointsAttr: dotsSvg.map((p) => `${p[0]},${p[1]}`).join(' '),
      midDots: dotsSvg.slice(1, -1),
      rank,
      active,
      link,
    }
  }),
)

const fullCircuit = computed(() => {
  const pts: (readonly [number, number])[] = []
  const dists: number[] = [0]
  const segStart: Record<number, number> = {}
  const segEnd: Record<number, number> = {}
  for (let m = 0; m < links.value.length; m += 1) {
    const segPts = links.value[m]!.dotsSvg
    segStart[m] = dists[dists.length - 1]!
    const slice = pts.length === 0 ? segPts : segPts.slice(1)
    for (const p of slice) {
      const prev = pts[pts.length - 1]
      if (prev) dists.push(dists[dists.length - 1]! + Math.hypot(p[0] - prev[0], p[1] - prev[1]))
      pts.push(p)
    }
    segEnd[m] = dists[dists.length - 1]!
  }
  const total = dists[dists.length - 1] || 1
  const normStart: Record<number, number> = {}
  const normEnd: Record<number, number> = {}
  for (let m = 0; m < links.value.length; m += 1) {
    normStart[m] = ((segStart[m] ?? 0) / total) * 8.5
    normEnd[m] = ((segEnd[m] ?? total) / total) * 8.5
  }
  const d = pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' ')
  return { d, segStart: normStart, segEnd: normEnd }
})

const circuitTravel = computed(() => {
  let reach = true
  let best = 0
  let unlockedCount = 0
  for (let i = 0; i < allNodes.value.length; i += 1) {
    if (!reach) break
    const eff = allNodes.value[i]!.effRank
    if (eff <= 0) {
      reach = false
      break
    }
    const s = fullCircuit.value.segStart[i] ?? 0
    const e = fullCircuit.value.segEnd[i] ?? 8.5
    if (eff < 1) {
      best = Math.max(best, s + eff * (e - s))
      reach = false
    } else {
      best = Math.max(best, e)
      unlockedCount += 1
    }
  }
  const frac = unlockedCount >= allNodes.value.length ? 1 : best / 8.5
  return { best, frac }
})

const minCircuitTier = computed(() =>
  allNodes.value.reduce((min, n) => Math.min(min, n.rank), MAX_MERIDIAN_RANK),
)

function dotTwinkle(link: { readonly from: number; readonly to: number; readonly seed: number }, di: number) {
  let h = (link.from * 31 + link.to * 17 + di * 13 + link.seed) >>> 0
  h = ((h * 2654435761) >>> 0) ^ (h >>> 13)
  const dur = 3.4 + (h % 340) / 100
  const delay = -((h >>> 8) % 680) / 100
  return { animationDuration: `${dur}s`, animationDelay: `${delay}s` }
}

function resolveLineStroke(rank: number): string {
  if (rank >= 4) return '#fff5c2'
  if (rank === 3) return '#8eeec2'
  if (rank === 2) return '#ffd96e'
  if (rank === 1) return '#f2b84a'
  return '#7a684a'
}

function resolveLineWidth(rank: number): number {
  if (rank >= 4) return 3.2
  if (rank === 3) return 2.8
  if (rank === 2) return 2.4
  if (rank === 1) return 2.0
  return 1.5
}

function cancelMeridianAnims(): void {
  for (const a of meridianAnims) a.cancel()
  meridianAnims = []
}

function timedAnimate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions, epoch: number): void {
  const anim = el.animate(frames, options)
  anim.startTime = epoch
  meridianAnims.push(anim)
}

function collectNodePingDelays(nodeIdx: number, unlocked: boolean, litS: number, frac: number): number[] {
  if (!unlocked) return []
  const arrivalS = fullCircuit.value.segEnd[nodeIdx] ?? 8.5
  const delays: number[] = []
  if (arrivalS <= litS) delays.push(arrivalS * 2000)
  if (frac >= 1 && nodeIdx !== 7) delays.push(8.5 * 2000)
  return delays
}

function syncAnimations(): void {
  const root = stageRoot.value
  if (!root || typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') return
  const spark = root.querySelector<HTMLElement>('.sweep-core')
  const fill = root.querySelector<HTMLElement>('.circuit-fill')
  const rings = root.querySelectorAll<HTMLElement>('.body-meridian-ring')
  if (!spark || !fill || !rings.length) return

  cancelMeridianAnims()
  const { frac } = circuitTravel.value
  if (frac <= 0) {
    meridianEpoch = null
    return
  }
  const nowTime = Number(document.timeline?.currentTime ?? 0)
  if (meridianEpoch === null) meridianEpoch = nowTime

  const travelF = Math.max(frac, 0.001)
  const litLen = travelF * 100
  const travelEnd = Math.min(travelF * 0.85, 0.999)
  const holdEnd = Math.min(travelEnd + 0.05, 1)
  const fadeEnd = Math.min(travelEnd + 0.12, 1)
  fill.style.strokeDasharray = `${litLen} 100`

  timedAnimate(
    fill,
    [
      { strokeDashoffset: `${litLen}`, opacity: 1, offset: 0 },
      { strokeDashoffset: '0', opacity: 1, offset: travelEnd },
      { strokeDashoffset: '0', opacity: 1, offset: holdEnd },
      { strokeDashoffset: '0', opacity: 0, offset: fadeEnd },
      { strokeDashoffset: '0', opacity: 0, offset: 1 },
    ],
    { duration: 20000, iterations: Infinity },
    meridianEpoch,
  )
  timedAnimate(
    spark,
    [
      { strokeDashoffset: '0', opacity: 1, offset: 0 },
      { strokeDashoffset: `${-litLen}`, opacity: 1, offset: travelEnd },
      { strokeDashoffset: `${-litLen}`, opacity: 0, offset: Math.min(travelEnd + 0.01, 1) },
      { strokeDashoffset: '0', opacity: 0, offset: 1 },
    ],
    { duration: 20000, iterations: Infinity },
    meridianEpoch,
  )

  const litS = frac * 8.5 + 0.05
  rings.forEach((ring, i) => {
    const node = allNodes.value[i]
    if (!node) return
    for (const delay of collectNodePingDelays(i, node.unlocked, litS, frac)) {
      timedAnimate(
        ring,
        [
          { transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0, offset: 0 },
          { opacity: 0.95, offset: 0.005 },
          { transform: 'translate(-50%,-50%) scale(2.6)', opacity: 0, offset: 0.035 },
          { transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0, offset: 1 },
        ],
        { duration: 20000, iterations: Infinity, delay },
        meridianEpoch!,
      )
    }
  })

  root.querySelectorAll<HTMLElement>('.glyph-lit').forEach((litEl, i) => {
    const node = allNodes.value[i]
    if (!node) return
    for (const delay of collectNodePingDelays(i, node.unlocked, litS, frac)) {
      timedAnimate(
        litEl,
        [
          { clipPath: 'circle(0% at 50% 50%)', opacity: 1, offset: 0 },
          { clipPath: 'circle(140% at 50% 50%)', opacity: 1, offset: 0.033 },
          { clipPath: 'circle(140% at 50% 50%)', opacity: 1, offset: 0.08 },
          { clipPath: 'circle(0% at 50% 50%)', opacity: 0, offset: 0.11 },
          { clipPath: 'circle(0% at 50% 50%)', opacity: 0, offset: 1 },
        ],
        { duration: 20000, iterations: Infinity, delay },
        meridianEpoch!,
      )
    }
  })
}

watch(
  () => allNodes.value.map((n) => `${n.id}:${n.rank}:${n.effRank.toFixed(2)}`).join('|'),
  () => void nextTick(syncAnimations),
  { flush: 'post' },
)
onMounted(syncAnimations)
onBeforeUnmount(cancelMeridianAnims)
</script>

<template>
  <div ref="stageRoot" class="chapter-layer" :data-circuit-tier="minCircuitTier">
    <img class="body-silhouette" :src="stanceArt" alt="" />

    <svg
      class="body-meridian-svg"
      :viewBox="`0 0 ${BODY_STAGE_VIEW_W} ${BODY_STAGE_VIEW_H}`"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <g
        v-for="seg in links"
        :key="seg.key"
        class="meridian-seg"
        :class="`rank-${seg.rank}`"
        :data-link-key="seg.key"
        :data-owner-meridian="seg.ownerId"
        :data-link-active="seg.active ? 'true' : 'false'"
        :data-link-tier="seg.rank"
      >
        <polyline
          :points="seg.pointsAttr"
          fill="none"
          class="meridian-line"
          :class="{ lit: seg.active, [`rank-${seg.rank}`]: true }"
          :stroke="resolveLineStroke(seg.rank)"
          :stroke-width="resolveLineWidth(seg.rank)"
          :stroke-dasharray="seg.active ? undefined : '4 5'"
          stroke-linecap="round"
          stroke-linejoin="round"
          :opacity="seg.active ? 0.96 : 0.45"
        />
        <circle
          v-for="(dot, di) in seg.midDots"
          :key="di"
          :cx="dot[0]"
          :cy="dot[1]"
          :r="seg.active ? 3.0 + seg.rank * 0.35 : 2.3"
          :class="seg.active ? `dot-lit rank-${seg.rank}` : 'dot-dim'"
          :style="seg.active ? dotTwinkle(seg.link, di) : undefined"
        />
      </g>

      <path :d="fullCircuit.d" class="circuit-fill" pathLength="100" fill="none" />
      <path :d="fullCircuit.d" class="sweep-core" pathLength="100" fill="none" />
    </svg>

    <div
      v-for="node in allNodes"
      :key="node.id"
      class="body-meridian-node"
      :class="[
        node.state,
        `rank-${node.rank}`,
        { 'is-next': node.isNext },
      ]"
      :style="{ left: `${node.x}%`, top: `${node.y}%` }"
      :data-node-id="node.id"
      :data-rank="node.rank"
      :data-testid="`body-orb-${node.id}`"
    >
      <span class="node-core" :class="`rank-${node.rank}`" aria-hidden="true" />
      <span v-if="node.isNext" class="next-pulse-ring" aria-hidden="true" />
      <span v-if="node.unlocked" class="comet-orbit" aria-hidden="true"><i /><i /></span>
      <span class="meridian-label-stack">
        <span class="meridian-label" :class="`rank-${node.rank}`">
          {{ node.shortLabel }}
        </span>
        <span class="meridian-label glyph-lit" aria-hidden="true">{{ node.shortLabel }}</span>
      </span>
    </div>

    <span
      v-for="node in allNodes"
      :key="`ring-${node.id}`"
      class="body-meridian-ring"
      :style="{ left: `${node.x}%`, top: `${node.y}%` }"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; }
.body-silhouette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
  pointer-events: none;
  z-index: 1;
  filter: drop-shadow(0 0 14px rgba(120, 190, 150, 0.35));
}
.body-meridian-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
  overflow: visible;
}
.meridian-line.lit.rank-1 { filter: drop-shadow(0 0 2px rgba(242, 184, 74, 0.85)); }
.meridian-line.lit.rank-2 { filter: drop-shadow(0 0 3px rgba(255, 217, 110, 0.92)); }
.meridian-line.lit.rank-3 { filter: drop-shadow(0 0 3.5px rgba(126, 240, 178, 0.92)); }
.meridian-line.lit.rank-4 { filter: drop-shadow(0 0 4.5px rgba(255, 245, 194, 0.98)); }

.circuit-fill {
  stroke: rgba(255, 244, 200, 0.78);
  stroke-width: 2.0;
  stroke-linecap: round;
  stroke-dasharray: 100 100;
  stroke-dashoffset: 100;
  filter: drop-shadow(0 0 2.5px rgba(255, 205, 95, 0.82));
}
.sweep-core {
  stroke: #fff6d8;
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-dasharray: 1.4 98.6;
  opacity: 0;
  filter: drop-shadow(0 0 2.5px #fff0b0) drop-shadow(0 0 5px rgba(255, 205, 95, 0.95));
}

.dot-dim { fill: #6b5a38; opacity: 0.56; }
.dot-lit { fill: #ffd76a; animation: meridianTwinkle 5s ease-in-out infinite; }
.dot-lit.rank-2 { fill: #ffe690; }
.dot-lit.rank-3 { fill: #9cf2c6; }
.dot-lit.rank-4 { fill: #fff8d4; }

.body-meridian-node {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 5;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  padding: 0;
  background: transparent;
  border: none;
  pointer-events: none;
}
.node-core {
  position: relative;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #6b5a38;
  opacity: 0.78;
  transition: transform 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}
.node-core.rank-1 {
  width: 8px;
  height: 8px;
  opacity: 1;
  background: #f0be52;
  box-shadow: 0 0 5px rgba(240, 190, 82, 0.9);
}
.node-core.rank-2 {
  width: 9px;
  height: 9px;
  opacity: 1;
  background: #ffd96e;
  box-shadow: 0 0 7px rgba(255, 217, 110, 0.95);
}
.node-core.rank-3 {
  width: 10px;
  height: 10px;
  opacity: 1;
  background: #8eeec2;
  box-shadow: 0 0 8px rgba(142, 238, 194, 0.95);
}
.node-core.rank-4 {
  width: 11px;
  height: 11px;
  opacity: 1;
  background: #fff7cf;
  box-shadow: 0 0 10px rgba(255, 238, 150, 1);
}

.next-pulse-ring {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 22px;
  height: 22px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1.5px solid #e6a82e;
  pointer-events: none;
  animation: nextNodePulse 1.8s ease-out infinite;
}

.comet-orbit {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
  pointer-events: none;
  animation: comet-spin 3.8s linear infinite;
}
.comet-orbit i {
  position: absolute;
  width: 2.5px;
  height: 2.5px;
  margin: -1.25px;
  border-radius: 50%;
  background: #fff3c0;
  box-shadow: 0 0 3px rgba(255, 205, 95, 0.95), 0 0 5px rgba(255, 205, 95, 0.55);
}
.comet-orbit i:first-child { transform: translateY(-7.5px); }
.comet-orbit i:last-child { transform: translateY(7.5px); }

.meridian-label-stack {
  position: absolute;
  top: calc(100% - 4px);
  left: 50%;
  transform: translateX(-50%);
  display: inline-grid;
  place-items: center;
  pointer-events: none;
}
.meridian-label {
  grid-area: 1 / 1;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  color: #cdbda0;
  paint-order: stroke fill;
  -webkit-text-stroke: 2.8px rgba(32, 22, 12, 0.78);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.72);
  transition: color 0.16s ease, filter 0.16s ease;
}
.meridian-label.rank-1 {
  color: #f6ce6e;
  -webkit-text-stroke: 2.8px rgba(36, 20, 4, 0.9);
  text-shadow: 0 0 5px rgba(240, 180, 62, 0.65), 0 1px 2px #000;
}
.meridian-label.rank-2 {
  color: #ffe68e;
  font-size: 13.5px;
  -webkit-text-stroke: 3px rgba(38, 20, 2, 0.94);
  text-shadow: 0 0 7px rgba(255, 210, 82, 0.85), 0 1px 2px #000;
}
.meridian-label.rank-3 {
  color: #a6f7cb;
  font-size: 13.5px;
  -webkit-text-stroke: 3px rgba(10, 32, 20, 0.94);
  text-shadow: 0 0 8px rgba(110, 232, 168, 0.88), 0 1px 2px #000;
}
.meridian-label.rank-4 {
  color: #fffbe2;
  font-size: 14px;
  -webkit-text-stroke: 3.2px rgba(56, 30, 2, 0.96);
  text-shadow: 0 0 10px rgba(255, 232, 130, 0.98), 0 1px 2px #000;
}
.glyph-lit {
  color: #fff6cf;
  -webkit-text-stroke: 3px rgba(82, 46, 4, 0.94);
  text-shadow: 0 0 8px rgba(255, 216, 110, 0.96), 0 1px 2px #000;
  clip-path: circle(0% at 50% 50%);
  opacity: 0;
}

.body-meridian-ring {
  position: absolute;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 235, 170, 0.95);
  box-shadow: 0 0 8px rgba(255, 205, 95, 0.8), inset 0 0 6px rgba(255, 205, 95, 0.5);
  transform: translate(-50%, -50%) scale(0.3);
  opacity: 0;
  pointer-events: none;
  z-index: 3;
}

@keyframes meridianTwinkle {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
@keyframes nextNodePulse {
  0% { transform: translate(-50%, -50%) scale(0.85); opacity: 0.85; }
  100% { transform: translate(-50%, -50%) scale(1.45); opacity: 0; }
}
@keyframes comet-spin { to { rotate: 360deg; } }

@media (prefers-reduced-motion: reduce) {
  .dot-lit, .next-pulse-ring, .comet-orbit { animation: none; }
}
</style>
