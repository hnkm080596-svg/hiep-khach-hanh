<script setup lang="ts">
// Chapter 4 Ngu Khi Quy Tang figure (45 steps = 9 rounds x 5 organs: Tam -> Can -> Ty -> Phe -> Than):
// Seated silhouette with 5 anatomical calligraphy nodes (zero organ PNGs, zero Dantian orb),
// beating "Tam" calligraphy replacing the Ch.1 golden heart, center-to-center arterial blood vessels
// multiplying by rank and radiating across all 5 organs on completed cycles, and 4 distinct light-flow tiers.

import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_ORGAN_RANK, ORGAN_IDS, type OrganId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import {
  BODY_STAGE_VIEW_H,
  BODY_STAGE_VIEW_W,
  buildOrganVesselPath,
  NGU_KHI_CHORD_EDGES,
  NGU_KHI_ORGAN_META,
  NGU_KHI_PRIMARY_EDGES,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = defineProps<{
  organRanks: Readonly<Record<OrganId, number>>
  selectedOrganId: OrganId
  nextOrganId?: OrganId | null
}>()

const emit = defineEmits<{
  (e: 'selectOrgan', organId: OrganId): void
}>()

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')
const hoveredOrganId = ref<OrganId | null>(null)

const organNodes = computed(() =>
  NGU_KHI_ORGAN_META.map((meta) => {
    const rank = Math.max(0, Math.min(MAX_ORGAN_RANK, Math.trunc(props.organRanks[meta.id] ?? 0)))
    const litTier = rank >= 9 ? 4 : rank >= 6 ? 3 : rank >= 3 ? 2 : rank >= 1 ? 1 : 0
    return {
      ...meta,
      rank,
      litTier,
      isHeart: meta.id === 'tam',
      isNext: props.nextOrganId === meta.id,
      done: rank >= MAX_ORGAN_RANK,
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

const completedCycles = computed(() =>
  Math.min(...ORGAN_IDS.map((id) => Math.max(0, Math.min(MAX_ORGAN_RANK, props.organRanks[id] ?? 0)))),
)

// 4 light-flow tiers:
// Tier 1 (rounds 1..2: steps 1..10): 1 sparse small light mote;
// Tier 2 (rounds 3..5: steps 11..25): denser and faster motes;
// Tier 3 (rounds 6..8: steps 26..40): very many tiny high-frequency sparks;
// Tier 4 (round 9: steps 41..45): merged single continuous gently vibrating luminous stream.
const flowTier = computed<0 | 1 | 2 | 3 | 4>(() => {
  const steps = totalOrganSteps.value
  if (steps <= 0) return 0
  const activeRound = Math.ceil(steps / ORGAN_IDS.length)
  if (activeRound >= 9) return 4
  if (activeRound >= 6) return 3
  if (activeRound >= 3) return 2
  return 1
})

interface RenderedVessel {
  readonly key: string
  readonly d: string
  readonly active: boolean
  readonly isChord: boolean
  readonly strandIndex: number
  readonly delaySec: number
}

function resolveStrandOffsets(pairRank: number): readonly number[] {
  if (pairRank >= 6) return [-13, 0, 13]
  if (pairRank >= 3) return [-9, 9]
  return [0]
}

const vesselStrands = computed<readonly RenderedVessel[]>(() => {
  const out: RenderedVessel[] = []
  const steps = totalOrganSteps.value
  const cycles = completedCycles.value

  NGU_KHI_PRIMARY_EDGES.forEach((edge, idx) => {
    const pairRank = Math.min(props.organRanks[edge.from] ?? 0, props.organRanks[edge.to] ?? 0)
    const active = pairRank >= 1 && steps >= edge.unlockStep
    const offsets = active ? resolveStrandOffsets(pairRank) : [0]
    offsets.forEach((off, si) => {
      out.push({
        key: `pri-${edge.id}-${si}`,
        d: buildOrganVesselPath(edge.from, edge.to, edge.bend, off),
        active,
        isChord: false,
        strandIndex: si,
        delaySec: Number((-(idx * 0.55 + si * 0.28)).toFixed(2)),
      })
    })
  })

  if (cycles >= 1) {
    NGU_KHI_CHORD_EDGES.forEach((edge, idx) => {
      const unlocked = cycles >= edge.requiredCycle
      if (!unlocked) return
      const offsets = cycles >= 6 ? [-10, 10] : [0]
      offsets.forEach((off, si) => {
        out.push({
          key: `chd-${edge.id}-${si}`,
          d: buildOrganVesselPath(edge.from, edge.to, edge.bend, off),
          active: true,
          isChord: true,
          strandIndex: si,
          delaySec: Number((-(idx * 0.62 + si * 0.31)).toFixed(2)),
        })
      })
    })
  }
  return out
})

const hoveredOrgan = computed(() =>
  hoveredOrganId.value ? organNodes.value.find((n) => n.id === hoveredOrganId.value) ?? null : null,
)
</script>

<template>
  <div
    class="chapter-layer ngu-khi-stage"
    :class="`flow-tier-${flowTier}`"
    :data-flow-tier="flowTier"
    :data-cycles="completedCycles"
    data-testid="body-ngu-khi-figure"
  >
    <img class="body-silhouette" :src="seatedArt" alt="" />

    <svg
      class="organ-vessel-svg"
      :viewBox="`0 0 ${BODY_STAGE_VIEW_W} ${BODY_STAGE_VIEW_H}`"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <g
        v-for="v in vesselStrands"
        :key="v.key"
        class="organ-vessel-group"
        :data-vessel-active="v.active ? 'true' : 'false'"
        :data-vessel-chord="v.isChord ? 'true' : 'false'"
      >
        <path
          v-if="v.active"
          :d="v.d"
          fill="none"
          class="vessel-halo"
          :class="{ chord: v.isChord, unified: flowTier === 4 }"
        />
        <path
          :d="v.d"
          fill="none"
          class="vessel-base"
          :class="{ active: v.active, chord: v.isChord, unified: flowTier === 4 }"
        />
        <path
          v-if="v.active && flowTier > 0"
          :d="v.d"
          fill="none"
          pathLength="100"
          class="vessel-flow"
          :class="`tier-${flowTier}`"
          :style="{ animationDelay: `${v.delaySec}s` }"
        />
        <path
          v-if="v.active && flowTier === 3"
          :d="v.d"
          fill="none"
          pathLength="100"
          class="vessel-flow-fine"
          :style="{ animationDelay: `${Number((v.delaySec - 0.38).toFixed(2))}s` }"
        />
      </g>
    </svg>

    <button
      v-for="node in organNodes"
      :key="node.id"
      type="button"
      class="organ-calligraphy-btn"
      :class="[
        `lit-${node.litTier}`,
        {
          'is-heart': node.isHeart,
          'is-next': node.isNext,
          selected: selectedOrganId === node.id,
          done: node.done,
        },
      ]"
      :style="{ left: `${node.x}%`, top: `${node.y}%` }"
      :data-organ="node.id"
      :data-organ-rank="node.rank"
      :data-testid="`body-organ-${node.id}`"
      :aria-pressed="selectedOrganId === node.id"
      :aria-label="`${t(`body.organs.${node.id}`)} (${node.rank}/${MAX_ORGAN_RANK})`"
      @click="emit('selectOrgan', node.id)"
      @mouseenter="hoveredOrganId = node.id"
      @mouseleave="hoveredOrganId = null"
      @focus="hoveredOrganId = node.id"
      @blur="hoveredOrganId = null"
    >
      <span class="organ-glyph" :class="{ beating: node.isHeart }">
        {{ t(`body.organs.${node.id}`) }}
      </span>
      <span class="organ-rank-tag">{{ node.rank }}/{{ MAX_ORGAN_RANK }}</span>
    </button>

    <div v-if="hoveredOrgan" class="organ-hover-tip" data-testid="organ-hover-tip" role="status">
      <strong>{{ t(`body.organs.${hoveredOrgan.id}`) }}</strong>
      <span>{{ t('v3.char.meridianRankLabel', { rank: hoveredOrgan.rank }) }} ({{ hoveredOrgan.rank }}/{{ MAX_ORGAN_RANK }})</span>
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
.organ-vessel-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  z-index: 2;
  pointer-events: none;
  overflow: visible;
}
.vessel-halo {
  stroke: rgba(188, 56, 38, 0.34);
  stroke-width: 7.5;
  stroke-linecap: round;
}
.vessel-halo.chord { stroke: rgba(212, 134, 46, 0.28); stroke-width: 6; }
.vessel-halo.unified {
  stroke: rgba(255, 206, 108, 0.54);
  stroke-width: 9.8;
  animation: vesselHaloVibrate 1.5s ease-in-out infinite;
}
.vessel-base {
  stroke: rgba(132, 82, 64, 0.34);
  stroke-width: 2.2;
  stroke-dasharray: 6 7;
  stroke-linecap: round;
}
.vessel-base.active {
  stroke: #b93a2b;
  stroke-width: 3.1;
  stroke-dasharray: none;
  opacity: 0.92;
}
.vessel-base.active.chord {
  stroke: #c95a32;
  stroke-width: 2.5;
  opacity: 0.86;
}
.vessel-base.active.unified {
  stroke: #e88e3c;
  stroke-width: 3.8;
}

/* Tier 1 (rounds 1-2): 1 sparse small light mote with calm dark pause between pulses. */
.vessel-flow.tier-1 {
  stroke: #ffe5a4;
  stroke-width: 3.2;
  stroke-linecap: round;
  stroke-dasharray: 5 175;
  stroke-dashoffset: 190;
  animation: organVesselTravelSparse 4.6s linear infinite;
}
/* Tier 2 (rounds 3-5): denser and brisker motes (period 25 = 4 exact segments per 100). */
.vessel-flow.tier-2 {
  stroke: #ffebad;
  stroke-width: 3.6;
  stroke-linecap: round;
  stroke-dasharray: 6 19;
  stroke-dashoffset: 100;
  animation: organVesselTravel 2.2s linear infinite;
}
/* Tier 3 (rounds 6-8): very many tiny high-frequency sparks (exact divisors 6.25 and 5). */
.vessel-flow.tier-3 {
  stroke: #fff3c6;
  stroke-width: 3.5;
  stroke-linecap: round;
  stroke-dasharray: 2 4.25;
  stroke-dashoffset: 100;
  animation: organVesselTravel 0.95s linear infinite;
}
.vessel-flow-fine {
  stroke: #ffffff;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-dasharray: 1.2 3.8;
  stroke-dashoffset: 100;
  opacity: 0.92;
  animation: organVesselTravel 0.68s linear infinite;
}
/* Tier 4 (round 9): merged single continuous luminous stream gently vibrating. */
.vessel-flow.tier-4 {
  stroke: #fff6d2;
  stroke-width: 4.2;
  stroke-linecap: round;
  stroke-dasharray: none;
  opacity: 0.96;
  animation: vesselStreamVibrate 1.25s ease-in-out infinite;
}

.organ-calligraphy-btn {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  min-height: 30px;
  padding: 2px 6px;
  border-radius: 999px;
  border: 1.5px solid transparent;
  background: radial-gradient(circle, rgba(24, 16, 12, 0.78) 0%, rgba(24, 16, 12, 0.34) 66%, transparent 100%);
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.organ-calligraphy-btn:hover,
.organ-calligraphy-btn:focus-visible {
  transform: translate(-50%, -50%) scale(1.1);
  border-color: rgba(245, 198, 86, 0.72);
}
.organ-calligraphy-btn.selected {
  border-color: #ffd76a;
  box-shadow: 0 0 0 2px rgba(255, 215, 106, 0.42);
}
.organ-calligraphy-btn.is-next {
  box-shadow: 0 0 0 2px rgba(232, 118, 66, 0.72);
}
.organ-glyph {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 24px;
  font-weight: 500;
  line-height: 1.05;
  color: #bda889;
  text-shadow: 0 1px 4px #000, 0 0 2px #000;
  transition: color 0.2s ease, text-shadow 0.2s ease;
}
.organ-calligraphy-btn.is-heart .organ-glyph {
  font-size: 27px;
  color: #f6b868;
  text-shadow: 0 0 8px rgba(226, 98, 48, 0.7), 0 1px 4px #000;
}
.organ-glyph.beating {
  display: inline-block;
  transform-origin: center center;
  animation: organHeartbeat 1.05s ease-in-out infinite;
}
.organ-calligraphy-btn.lit-1 .organ-glyph {
  color: #f3c868;
  text-shadow: 0 0 6px rgba(212, 128, 42, 0.55), 0 1px 4px #000;
}
.organ-calligraphy-btn.lit-2 .organ-glyph {
  color: #ffde82;
  text-shadow: 0 0 10px rgba(236, 152, 52, 0.75), 0 1px 4px #000;
}
.organ-calligraphy-btn.lit-3 .organ-glyph {
  color: #ffecaa;
  text-shadow: 0 0 12px rgba(246, 184, 72, 0.9), 0 1px 4px #000;
}
.organ-calligraphy-btn.lit-4 .organ-glyph {
  color: #fffbe0;
  text-shadow: 0 0 14px rgba(255, 224, 122, 1), 0 0 4px rgba(236, 114, 52, 0.85), 0 1px 3px #000;
}
.organ-rank-tag {
  position: absolute;
  top: calc(100% - 2px);
  left: 50%;
  transform: translateX(-50%);
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(24, 16, 10, 0.86);
  border: 1px solid rgba(196, 152, 74, 0.48);
  color: #e6cfa2;
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  pointer-events: none;
}
.organ-calligraphy-btn.done .organ-rank-tag {
  border-color: #f5cd68;
  color: #fff2be;
}

.organ-hover-tip {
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
.organ-hover-tip strong { color: #ffd97a; font-size: 12.5px; }

@keyframes organHeartbeat {
  0%, 100% { transform: scale(1); }
  14% { transform: scale(1.22); }
  26% { transform: scale(1.03); }
  38% { transform: scale(1.13); }
  54% { transform: scale(1); }
}
@keyframes organVesselTravelSparse {
  from { stroke-dashoffset: 190; }
  to { stroke-dashoffset: 10; }
}
@keyframes organVesselTravel {
  from { stroke-dashoffset: 100; }
  to { stroke-dashoffset: 0; }
}
@keyframes vesselHaloVibrate {
  0%, 100% { opacity: 0.44; stroke-width: 8.6; }
  35% { opacity: 0.7; stroke-width: 11.4; }
  65% { opacity: 0.54; stroke-width: 9.6; }
}
@keyframes vesselStreamVibrate {
  0%, 100% { opacity: 0.8; stroke-width: 3.6; }
  35% { opacity: 1; stroke-width: 4.8; }
  65% { opacity: 0.9; stroke-width: 4.1; }
}

@media (prefers-reduced-motion: reduce) {
  .organ-glyph.beating, .vessel-flow, .vessel-flow-fine, .vessel-halo.unified { animation: none; }
}
</style>
