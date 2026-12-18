<script setup lang="ts">
// Chapter 2 Ky Kinh Bat Mach figure (32 steps = 4 rounds x 8 meridians):
// Standing stance silhouette + original 8 acupoint anchors, proportional 1000x914 smooth Bezier channels,
// fixed stroke/beam lighting, continuous light travel along active meridians, and per-meridian rank (0..4)
// styling on each meridian line, acupoint node, and label. Zero Dieu Khi / Ngu Tinh UI.

import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_MERIDIAN_RANK, type MeridianId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import {
  BODY_STAGE_VIEW_H,
  BODY_STAGE_VIEW_W,
  buildMeridianChannelDots,
  buildSmoothMeridianPath,
  MERIDIAN_LOOP_ORDER,
  MERIDIAN_POINTS,
  ORDERED_MERIDIAN_LINKS,
  toStageSvgPoint,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = withDefaults(
  defineProps<{
    meridianRanks: Readonly<Partial<Record<MeridianId, number>>>
    nextMeridianId?: MeridianId | null
    selectedId?: MeridianId
  }>(),
  {
    nextMeridianId: null,
    selectedId: undefined,
  },
)

const emit = defineEmits<{
  selectMeridian: [id: MeridianId]
}>()

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const stanceArt = wuxiaBodyArtUrl('silhouette-stance-v1')
const hoveredId = ref<MeridianId | null>(null)

function resolveMeridianShortLabel(id: MeridianId): string {
  const full = t(`v3.meridians.${id}`)
  return full.replace(/\s+Mạch$/i, '').replace(/\s+Vessel$/i, '').replace(/\s+Channel$/i, '') || id
}

const selectedMeridianId = computed<MeridianId | null>(() => props.selectedId ?? props.nextMeridianId ?? null)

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
    const ownerNode = allNodes.value.find((n) => n.id === link.ownerId) ?? allNodes.value[link.from]!
    const dotsPct = buildMeridianChannelDots(link)
    const dotsSvg = dotsPct.map(toStageSvgPoint)
    const pathD = buildSmoothMeridianPath(dotsPct)
    const rank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.floor(ownerNode.effRank + 1e-6)))
    const active = rank >= 1
    return {
      key: `${link.from}-${link.to}`,
      ownerId: link.ownerId,
      orderIndex,
      pathD,
      midDots: dotsSvg.slice(1, -1),
      rank,
      active,
      beamDurationSec: rank >= 4 ? 1.8 : rank === 3 ? 2.4 : rank === 2 ? 3.1 : 4.0,
      beamDelaySec: Number((-orderIndex * 0.42).toFixed(2)),
    }
  }),
)

const minCircuitTier = computed(() =>
  allNodes.value.reduce((min, n) => Math.min(min, n.rank), MAX_MERIDIAN_RANK),
)

const hoveredNode = computed(() =>
  hoveredId.value ? allNodes.value.find((n) => n.id === hoveredId.value) ?? null : null,
)

function resolveHaloColor(rank: number): string {
  if (rank >= 4) return 'rgba(255, 240, 168, 0.56)'
  if (rank === 3) return 'rgba(130, 212, 166, 0.48)'
  if (rank === 2) return 'rgba(246, 200, 88, 0.42)'
  return 'rgba(218, 164, 62, 0.34)'
}

function resolveCoreColor(rank: number): string {
  if (rank >= 4) return '#fff5c2'
  if (rank === 3) return '#9de6be'
  if (rank === 2) return '#ffd96e'
  if (rank === 1) return '#e0a942'
  return '#8a7758'
}

function resolveBeamColor(rank: number): string {
  if (rank >= 4) return '#ffffff'
  if (rank === 3) return '#e8fff2'
  return '#fff4cc'
}

function resolveCoreWidth(rank: number): number {
  if (rank >= 4) return 4.8
  if (rank === 3) return 4.0
  if (rank === 2) return 3.3
  if (rank === 1) return 2.6
  return 1.8
}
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
        :data-link-key="seg.key"
        :data-owner-meridian="seg.ownerId"
        :data-link-active="seg.active ? 'true' : 'false'"
        :data-link-tier="seg.rank"
      >
        <path
          v-if="seg.active"
          :d="seg.pathD"
          fill="none"
          :stroke="resolveHaloColor(seg.rank)"
          :stroke-width="resolveCoreWidth(seg.rank) * 2.5"
          stroke-linecap="round"
        />
        <path
          :d="seg.pathD"
          fill="none"
          :stroke="resolveCoreColor(seg.rank)"
          :stroke-width="resolveCoreWidth(seg.rank)"
          :stroke-dasharray="seg.active ? undefined : '8 10'"
          stroke-linecap="round"
          :opacity="seg.active ? 0.96 : 0.44"
        />
        <path
          v-if="seg.active"
          :d="seg.pathD"
          fill="none"
          class="meridian-light-beam"
          :class="`rank-${seg.rank}`"
          pathLength="100"
          :stroke="resolveBeamColor(seg.rank)"
          :stroke-width="resolveCoreWidth(seg.rank) + 0.9"
          stroke-linecap="round"
          :style="{
            animationDuration: `${seg.beamDurationSec}s`,
            animationDelay: `${seg.beamDelaySec}s`,
          }"
        />
        <circle
          v-for="(dot, di) in seg.midDots"
          :key="di"
          :cx="dot[0]"
          :cy="dot[1]"
          :r="seg.active ? 2.6 + seg.rank * 0.65 : 2.1"
          :class="seg.active ? `dot-lit rank-${seg.rank}` : 'dot-dim'"
        />
      </g>
    </svg>

    <button
      v-for="node in allNodes"
      :key="node.id"
      type="button"
      class="body-meridian-node"
      :class="[
        node.state,
        `rank-${node.rank}`,
        { selected: selectedMeridianId === node.id, 'is-next': node.isNext },
      ]"
      :style="{ left: `${node.x}%`, top: `${node.y}%` }"
      :data-node-id="node.id"
      :data-rank="node.rank"
      :data-testid="`body-orb-${node.id}`"
      :aria-label="`${t(`v3.meridians.${node.id}`)} (${node.rank}/${MAX_MERIDIAN_RANK})`"
      :aria-pressed="selectedMeridianId === node.id"
      @click="emit('selectMeridian', node.id)"
      @mouseenter="hoveredId = node.id"
      @mouseleave="hoveredId = null"
      @focus="hoveredId = node.id"
      @blur="hoveredId = null"
    >
      <span class="node-core" :class="`rank-${node.rank}`" aria-hidden="true">
        <span v-if="node.unlocked" class="node-rank-badge">{{ node.rank }}</span>
      </span>
      <span v-if="node.isNext" class="next-pulse-ring" aria-hidden="true" />
      <span v-if="node.done" class="comet-orbit" aria-hidden="true"><i /><i /></span>
      <span
        class="meridian-label"
        :class="[`rank-${node.rank}`, { selected: selectedMeridianId === node.id }]"
      >
        {{ node.shortLabel }}
      </span>
    </button>

    <div v-if="hoveredNode" class="meridian-hover-tip" data-testid="meridian-hover-tip" role="status">
      <strong>{{ t(`v3.meridians.${hoveredNode.id}`) }}</strong>
      <span>{{ t('v3.char.meridianRankLabel', { rank: hoveredNode.rank }) }} ({{ hoveredNode.rank }}/{{ MAX_MERIDIAN_RANK }})</span>
    </div>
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
.meridian-light-beam {
  stroke-dasharray: 14 126;
  stroke-dashoffset: 168;
  opacity: 0.94;
  animation: meridianBeamTravel 3.4s linear infinite;
}
.meridian-light-beam.rank-2 { stroke-dasharray: 18 122; }
.meridian-light-beam.rank-3 { stroke-dasharray: 22 118; }
.meridian-light-beam.rank-4 { stroke-dasharray: 26 114; opacity: 1; }

.dot-dim { fill: #7c6b4e; opacity: 0.45; }
.dot-lit { fill: #f5ca64; animation: meridianTwinkle 3.8s ease-in-out infinite; }
.dot-lit.rank-2 { fill: #ffe07c; }
.dot-lit.rank-3 { fill: #b2f0cc; }
.dot-lit.rank-4 { fill: #fff8d4; }

.body-meridian-node {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 5;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  padding: 0;
  background: transparent;
  border: none;
  cursor: pointer;
}
.node-core {
  position: relative;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: rgba(235, 224, 200, 0.88);
  border: 2px solid #8a7554;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}
.node-core.rank-1 {
  background: #ecc058;
  border-color: #9e6512;
  box-shadow: 0 0 0 2px rgba(236, 192, 88, 0.5);
}
.node-core.rank-2 {
  background: #ffd970;
  border-color: #b46d0c;
  box-shadow: 0 0 0 3px rgba(255, 217, 112, 0.62);
}
.node-core.rank-3 {
  background: #c7f0d4;
  border-color: #2f7d52;
  box-shadow: 0 0 0 3px rgba(120, 208, 158, 0.65);
}
.node-core.rank-4 {
  background: #fff6c8;
  border-color: #c68612;
  box-shadow: 0 0 0 4px rgba(255, 232, 140, 0.82);
}
.body-meridian-node.selected .node-core,
.body-meridian-node:hover .node-core,
.body-meridian-node:focus-visible .node-core {
  transform: scale(1.18);
  border-color: #9b3d0c;
  box-shadow: 0 0 0 3px rgba(232, 166, 44, 0.78);
}
.next-pulse-ring {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 1.5px solid #e6a82e;
  pointer-events: none;
  animation: nextNodePulse 1.8s ease-out infinite;
}
.node-rank-badge {
  font-size: 10px;
  font-weight: 800;
  color: #3d2104;
  line-height: 1;
}
.meridian-label {
  position: absolute;
  top: calc(100% + 2px);
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(242, 234, 218, 0.88);
  border: 1px solid rgba(130, 108, 72, 0.45);
  color: #5c4b32;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
}
.meridian-label.rank-1 {
  background: rgba(255, 245, 214, 0.95);
  border-color: rgba(186, 132, 34, 0.78);
  color: #5c3606;
}
.meridian-label.rank-2 {
  background: rgba(255, 240, 188, 0.96);
  border-color: rgba(204, 134, 18, 0.92);
  color: #4a2602;
}
.meridian-label.rank-3 {
  background: rgba(226, 248, 234, 0.96);
  border-color: rgba(56, 138, 92, 0.9);
  color: #184a2c;
}
.meridian-label.rank-4 {
  background: linear-gradient(180deg, #fffbe2, #fae296);
  border-color: #b8760e;
  color: #3a1c02;
}
.meridian-label.selected {
  background: #6a360e;
  border-color: #ffd778;
  color: #fff6dc;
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
  width: 3px;
  height: 3px;
  margin: -1.5px;
  border-radius: 50%;
  background: #ffe89e;
}
.comet-orbit i:first-child { transform: translateY(-13px); }
.comet-orbit i:last-child { transform: translateY(13px); }

.meridian-hover-tip {
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 5px 12px;
  border-radius: 8px;
  background: rgba(42, 30, 18, 0.92);
  border: 1px solid rgba(232, 184, 82, 0.72);
  color: #f8edd6;
  font-size: 11.5px;
  white-space: nowrap;
  pointer-events: none;
}
.meridian-hover-tip strong { color: #ffd97a; font-size: 12.5px; }

@keyframes meridianBeamTravel {
  from { stroke-dashoffset: 168; }
  to { stroke-dashoffset: 40; }
}
@keyframes meridianTwinkle {
  0%, 100% { opacity: 0.52; }
  50% { opacity: 1; }
}
@keyframes nextNodePulse {
  0% { transform: scale(0.92); opacity: 0.85; }
  100% { transform: scale(1.48); opacity: 0; }
}
@keyframes comet-spin { to { rotate: 360deg; } }

@media (prefers-reduced-motion: reduce) {
  .meridian-light-beam, .dot-lit, .next-pulse-ring, .comet-orbit { animation: none; }
}
</style>
