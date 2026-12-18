<script setup lang="ts">
// Chapters 3, 4 & 5 Luyen The figures:
// Ch.3 Cuu Chuyen Golden-Jade 9-Ring Dantian & 4 nine-step milestones (9/18/27/36);
// Ch.4 Ngu Khi Quy Tang 5 organs + 4 resonance tiers;
// Ch.5 Bat Hoai Kim Cang 9-Tier Golden Vajra Aura.
import { computed, inject, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_CUU_CHUYEN_STEPS, MAX_KIM_CANG_LEVEL, type OrganId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import {
  CUU_CHUYEN_MILESTONES,
  CUU_CHUYEN_RINGS,
  DANTIAN_CENTER,
  KIM_CANG_CENTER,
  KIM_CANG_OCTAGON_POINTS,
  KIM_CANG_SEAL_NODES,
  TRIEU_DAN_CORE_CENTER,
  TRIEU_DAN_ORGAN_META,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = defineProps<{
  mode: 'cycle' | 'core' | 'kim_cang'
  cuuChuyenStep: number
  organRanks: Readonly<Record<OrganId, number>>
  maxOrganRank: number
  selectedOrganId: OrganId
  kimCangLevel: number
}>()

const emit = defineEmits<{
  (e: 'selectOrgan', organId: OrganId): void
}>()

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const seatedArt = wuxiaBodyArtUrl('silhouette-seated-v1')
const hoveredOrganId = ref<OrganId | null>(null)

const ORGAN_ART_URLS: Readonly<Record<OrganId, string>> = {
  can: '/assets/ui/wuxia-ui/body/organs/organ-can-v1.png',
  tam: '/assets/ui/wuxia-ui/body/organs/organ-tam-v1.png',
  ty: '/assets/ui/wuxia-ui/body/organs/organ-ty-v1.png',
  phe: '/assets/ui/wuxia-ui/body/organs/organ-phe-v1.png',
  than: '/assets/ui/wuxia-ui/body/organs/organ-than-v1.png',
}

const isPouringCycle = computed(() => props.mode === 'cycle' && pourVisual?.spec?.chapter === 'cycle')
const isPouringCore = computed(() => props.mode === 'core' && pourVisual?.spec?.chapter === 'core')
const isPouringKimCang = computed(() => props.mode === 'kim_cang' && pourVisual?.spec?.chapter === 'kim_cang')

// Ch.3 Cuu Chuyen Golden-Jade 9-ring computations
const effectiveCycleStep = computed(() => {
  const spec = pourVisual?.spec
  if (spec && spec.chapter === 'cycle' && pourVisual) return Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, pourVisual.progressAbs))
  return Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, props.cuuChuyenStep))
})
const cycleStepInt = computed(() => Math.floor(effectiveCycleStep.value + 1e-6))
const cycleTier = computed(() =>
  cycleStepInt.value <= 0 ? 1 : Math.min(4, Math.floor((cycleStepInt.value - 1) / 9) + 1),
)
const activeCycleRings = computed(() => {
  const step = cycleStepInt.value
  if (step <= 0) return 0
  return ((step - 1) % 9) + 1
})
const dantianCoreRadius = computed(() => 2.2 + (effectiveCycleStep.value / MAX_CUU_CHUYEN_STEPS) * 2.4)

// Ch.4 Ngu Khi Quy Tang computations
const corePourFrac = computed(() => {
  const spec = pourVisual?.spec
  if (!spec || spec.chapter !== 'core' || !pourVisual) return 0
  const span = spec.visualToAbs - spec.visualFromAbs
  if (span <= 0) return 0
  return Math.max(0, Math.min(1, (pourVisual.progressAbs - spec.visualFromAbs) / span))
})

const organNodes = computed(() => {
  const spec = pourVisual?.spec
  const pouringId = spec && spec.chapter === 'core' ? spec.targetId : null

  return TRIEU_DAN_ORGAN_META.map((meta, index) => {
    const id = meta.id as OrganId
    const rank = Math.max(0, Math.min(4, props.organRanks[id] ?? 0))
    const isPouring = pouringId === id && Boolean(isPouringCore.value)
    const animatedRank =
      isPouring && spec
        ? Math.max(0, Math.min(4, spec.fillFrom + (spec.fillTo - spec.fillFrom) * corePourFrac.value))
        : rank
    const glowRank = Math.min(4, Math.max(0, Math.ceil(animatedRank - 1e-6)))
    const state = rank >= props.maxOrganRank && rank > 0 ? 'done' : rank > 0 ? 'current' : 'locked'
    return {
      ...meta,
      id,
      index,
      rank,
      animatedRank,
      glowRank,
      isPouring,
      state,
      art: ORGAN_ART_URLS[id],
    }
  })
})

const hoveredOrgan = computed(() =>
  hoveredOrganId.value ? organNodes.value.find((n) => n.id === hoveredOrganId.value) ?? null : null,
)
const totalOrganRanks = computed(() => {
  if (isPouringCore.value && pourVisual) return Math.max(0, Math.min(20, pourVisual.progressAbs))
  return organNodes.value.reduce((s, n) => s + n.rank, 0)
})
const minOrganRank = computed(() =>
  Math.min(...organNodes.value.map((n) => Math.floor(n.animatedRank + 1e-6))),
)
const resonanceTier = computed(() => Math.min(4, minOrganRank.value))
const allRank4 = computed(() => resonanceTier.value >= 4)

const cycleArcs = computed(() =>
  organNodes.value.map((from, idx, list) => {
    const to = list[(idx + 1) % list.length]!
    const mx = (from.x + to.x) / 2
    const my = (from.y + to.y) / 2
    const cx = Number((mx + (mx - TRIEU_DAN_CORE_CENTER.x) * 0.22).toFixed(2))
    const cy = Number((my + (my - TRIEU_DAN_CORE_CENTER.y) * 0.22).toFixed(2))
    const pairMin = Math.min(from.animatedRank, to.animatedRank)
    const rankLevel = Math.min(4, Math.max(0, Math.ceil(pairMin - 1e-6)))
    return {
      key: `${from.id}-${to.id}`,
      d: `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`,
      lit: from.animatedRank > 0 || to.animatedRank > 0,
      rank: rankLevel,
      full: from.animatedRank >= 4 && to.animatedRank >= 4,
      pouring: from.isPouring || to.isPouring,
    }
  }),
)

const tributeArcs = computed(() =>
  organNodes.value.map((node) => {
    const dx = TRIEU_DAN_CORE_CENTER.x - node.x
    const dy = TRIEU_DAN_CORE_CENTER.y - node.y
    const len = Math.hypot(dx, dy) || 1
    const cx = Number(((node.x + TRIEU_DAN_CORE_CENTER.x) / 2 + (-dy / len) * 2.8).toFixed(2))
    const cy = Number(((node.y + TRIEU_DAN_CORE_CENTER.y) / 2 + (dx / len) * 2.8).toFixed(2))
    return {
      key: `trib-${node.id}`,
      d: `M ${node.x} ${node.y} Q ${cx} ${cy} ${TRIEU_DAN_CORE_CENTER.x} ${TRIEU_DAN_CORE_CENTER.y}`,
      rank: node.glowRank,
      lit: node.animatedRank > 0,
      pouring: node.isPouring,
    }
  }),
)

// Ch.5 Bat Hoai Kim Cang 9-Tier Vajra Aura computations
const effectiveKimCang = computed(() => {
  const spec = pourVisual?.spec
  if (spec && spec.chapter === 'kim_cang' && pourVisual) {
    return Math.max(0, Math.min(MAX_KIM_CANG_LEVEL, pourVisual.progressAbs))
  }
  return Math.max(0, Math.min(MAX_KIM_CANG_LEVEL, props.kimCangLevel))
})
const kimCangStepInt = computed(() => Math.floor(effectiveKimCang.value + 1e-6))
const kimCangAuraOpacity = computed(() =>
  effectiveKimCang.value <= 0 ? 0.14 : Math.min(0.96, 0.25 + (effectiveKimCang.value / MAX_KIM_CANG_LEVEL) * 0.7),
)
</script>

<template>
  <div class="chapter-layer">
    <img class="body-silhouette" :src="seatedArt" alt="" />

    <!-- Ch.3 Cuu Chuyen Chan Khi: Golden-Jade Dantian & 9-Ring Qi Circulation -->
    <div
      v-if="mode === 'cycle'"
      class="cycle-dantian-stage"
      :class="[`tier-${cycleTier}`, { pouring: isPouringCycle }]"
      :data-tier="cycleTier"
      data-testid="body-dantian-9ring"
    >
      <div class="cycle-tier-pill">
        <span>{{ t('v3.char.meridianRankLabel', { rank: cycleTier }) }}</span>
        <span>{{ cycleStepInt }} / {{ MAX_CUU_CHUYEN_STEPS }}</span>
      </div>
      <div class="dantian-aura-glow" :style="{ opacity: 0.2 + (effectiveCycleStep / MAX_CUU_CHUYEN_STEPS) * 0.65 }" aria-hidden="true" />
      <svg class="dantian-9ring-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <radialGradient id="wxGoldJadeHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="rgba(255, 249, 224, 0.96)" />
            <stop offset="32%" stop-color="rgba(244, 198, 86, 0.62)" />
            <stop offset="68%" stop-color="rgba(96, 174, 134, 0.24)" />
            <stop offset="100%" stop-color="rgba(96, 174, 134, 0)" />
          </radialGradient>
          <radialGradient id="wxGoldJadeOrb" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stop-color="#ffffff" />
            <stop offset="30%" stop-color="#fff0b8" />
            <stop offset="68%" stop-color="#eab440" />
            <stop offset="100%" stop-color="#3c7a56" />
          </radialGradient>
        </defs>
        <circle :cx="DANTIAN_CENTER.x" :cy="DANTIAN_CENTER.y" r="28" fill="url(#wxGoldJadeHalo)" />
        <g v-for="ring in CUU_CHUYEN_RINGS" :key="ring.index">
          <circle
            :cx="DANTIAN_CENTER.x"
            :cy="DANTIAN_CENTER.y"
            :r="ring.r"
            class="dantian-ring"
            :class="[
              ring.reverse ? 'rev' : 'fwd',
              { lit: ring.index <= activeCycleRings || cycleStepInt >= ring.index * 4 },
            ]"
            :stroke-dasharray="ring.dash"
            :style="{ animationDuration: `${ring.durationSec}s`, transformOrigin: `${DANTIAN_CENTER.x}px ${DANTIAN_CENTER.y}px` }"
          />
        </g>
        <circle :cx="DANTIAN_CENTER.x" :cy="DANTIAN_CENTER.y" r="27.3" class="dantian-milestone-track" />
        <g v-for="ms in CUU_CHUYEN_MILESTONES" :key="ms.step">
          <circle
            :cx="ms.x"
            :cy="ms.y"
            r="2.9"
            class="dantian-ms-node"
            :class="{ lit: cycleStepInt >= ms.step }"
          />
          <text
            :x="ms.x"
            :y="ms.y + 0.8"
            text-anchor="middle"
            class="dantian-ms-text"
            :class="{ lit: cycleStepInt >= ms.step }"
          >
            {{ ms.step }}
          </text>
        </g>
        <circle
          :cx="DANTIAN_CENTER.x"
          :cy="DANTIAN_CENTER.y"
          :r="dantianCoreRadius"
          fill="url(#wxGoldJadeOrb)"
          class="dantian-core-orb"
        />
      </svg>
    </div>

    <!-- Ch.4 Ngu Khi Quy Tang: 5 Organs + 4 Resonance Tiers -->
    <div
      v-else-if="mode === 'core'"
      class="trieu-dan-diagram"
      :class="[`resonance-${resonanceTier}`, { 'all-rank-4': allRank4, pouring: isPouringCore }]"
      :data-resonance-tier="resonanceTier"
    >
      <div class="trieu-dan-canvas">
        <svg class="trieu-dan-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <defs>
            <radialGradient id="wxTdHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(255,248,214,0.95)" />
              <stop offset="34%" stop-color="rgba(255,204,96,0.68)" />
              <stop offset="68%" stop-color="rgba(220,144,44,0.26)" />
              <stop offset="100%" stop-color="rgba(180,95,20,0)" />
            </radialGradient>
            <radialGradient id="wxTdOrb" cx="38%" cy="35%" r="62%">
              <stop offset="0%" stop-color="#ffffff" />
              <stop offset="26%" stop-color="#fff4c8" />
              <stop offset="62%" stop-color="#f5b947" />
              <stop offset="90%" stop-color="#b86418" />
              <stop offset="100%" stop-color="#6e3208" />
            </radialGradient>
          </defs>
          <circle class="td-formation-halo" :cx="TRIEU_DAN_CORE_CENTER.x" :cy="TRIEU_DAN_CORE_CENTER.y" r="15.4" />
          <circle class="td-formation-outer" :cx="TRIEU_DAN_CORE_CENTER.x" :cy="TRIEU_DAN_CORE_CENTER.y" r="13.2" />
          <circle class="td-formation-inner" :cx="TRIEU_DAN_CORE_CENTER.x" :cy="TRIEU_DAN_CORE_CENTER.y" r="6.2" />
          <g class="td-cycle-arcs">
            <path
              v-for="arc in cycleArcs"
              :key="`base-${arc.key}`"
              :d="arc.d"
              class="td-cycle-arc-base"
              :class="[`rank-${arc.rank}`, { lit: arc.lit, full: arc.full, pouring: arc.pouring }]"
            />
            <path
              v-for="arc in cycleArcs"
              v-show="arc.lit"
              :key="`flow-${arc.key}`"
              :d="arc.d"
              class="td-cycle-arc-flow"
              :class="[`rank-${arc.rank}`, { pouring: arc.pouring }]"
            />
          </g>
          <g class="td-tribute-arcs">
            <path
              v-for="arc in tributeArcs"
              :key="`trib-base-${arc.key}`"
              :d="arc.d"
              class="td-tribute-base"
              :class="[`rank-${arc.rank}`, { lit: arc.lit, pouring: arc.pouring }]"
            />
            <path
              v-for="arc in tributeArcs"
              v-show="arc.lit"
              :key="`trib-flow-${arc.key}`"
              :d="arc.d"
              class="td-tribute-flow"
              :class="[`rank-${arc.rank}`, { pouring: arc.pouring }]"
            />
          </g>
          <g class="trieu-dan-core" :transform="`translate(${TRIEU_DAN_CORE_CENTER.x} ${TRIEU_DAN_CORE_CENTER.y})`">
            <circle cx="0" cy="0" :r="4.2 + (totalOrganRanks / 20) * 3.2" fill="url(#wxTdHalo)" />
            <circle v-if="resonanceTier >= 1" class="td-resonance-ring tier-1" cx="0" cy="0" r="4.5" />
            <circle v-if="resonanceTier >= 2" class="td-resonance-ring tier-2" cx="0" cy="0" r="5.7" />
            <circle v-if="resonanceTier >= 3" class="td-resonance-ring tier-3" cx="0" cy="0" r="6.9" />
            <circle v-if="allRank4" class="td-resonance-ring tier-4" cx="0" cy="0" r="8.1" />
            <circle class="td-core-orb" cx="0" cy="0" :r="2.0 + (totalOrganRanks / 20) * 1.4" fill="url(#wxTdOrb)" />
          </g>
        </svg>

        <button
          v-for="node in organNodes"
          :key="node.id"
          type="button"
          class="trieu-dan-organ"
          :class="[
            node.state,
            `rank-${node.glowRank}`,
            { selected: selectedOrganId === node.id, hovered: hoveredOrganId === node.id, pouring: node.isPouring },
          ]"
          :data-organ="node.id"
          :data-organ-rank="node.rank"
          :data-testid="`body-organ-${node.id}`"
          :style="{ left: `${node.x}%`, top: `${node.y}%` }"
          :aria-pressed="selectedOrganId === node.id"
          :aria-label="`${t(`body.organs.${node.id}`)} (${node.rank}/${props.maxOrganRank})`"
          @click="emit('selectOrgan', node.id)"
          @mouseenter="hoveredOrganId = node.id"
          @mouseleave="hoveredOrganId = null"
          @focus="hoveredOrganId = node.id"
          @blur="hoveredOrganId = null"
        >
          <span class="organ-art-wrap" aria-hidden="true">
            <img class="organ-art" :src="node.art" alt="" />
          </span>
          <span class="organ-caption">{{ t(`body.organs.${node.id}`) }}</span>
          <span class="organ-pips" aria-hidden="true">
            <i v-for="pip in 4" :key="pip" class="organ-pip" :class="{ lit: pip <= node.rank }" />
          </span>
        </button>
      </div>
      <div v-if="hoveredOrgan" class="organ-hover-tip" data-testid="organ-hover-tip" role="status">
        <strong>{{ t(`body.organs.${hoveredOrgan.id}`) }}</strong>
        <span>{{ t('v3.char.meridianRankLabel', { rank: hoveredOrgan.rank }) }} ({{ hoveredOrgan.rank }}/{{ props.maxOrganRank }})</span>
      </div>
    </div>

    <!-- Ch.5 Bat Hoai Kim Cang: 9-Tier Golden Vajra Aura -->
    <div
      v-else
      class="kim-cang-stage"
      :class="{ elevated: kimCangStepInt >= 5, maxed: kimCangStepInt >= 9, pouring: isPouringKimCang }"
      :data-level="kimCangStepInt"
      data-testid="body-kim-cang-figure"
    >
      <div class="cycle-tier-pill">
        <span>{{ t('body.kimCangTitle') }}</span>
        <span>{{ kimCangStepInt }} / {{ MAX_KIM_CANG_LEVEL }}</span>
      </div>
      <div class="kim-cang-aura" :style="{ opacity: kimCangAuraOpacity }" aria-hidden="true" />
      <svg class="kim-cang-svg" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs>
          <radialGradient id="wxVajraGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="rgba(255, 245, 200, 0.72)" />
            <stop offset="52%" stop-color="rgba(232, 172, 46, 0.28)" />
            <stop offset="100%" stop-color="rgba(232, 172, 46, 0)" />
          </radialGradient>
        </defs>
        <circle :cx="KIM_CANG_CENTER.x" :cy="KIM_CANG_CENTER.y" r="37" fill="url(#wxVajraGlow)" />
        <polygon
          :points="KIM_CANG_OCTAGON_POINTS"
          class="vajra-octagon"
          :class="{ lit: kimCangStepInt >= 1, intense: kimCangStepInt >= 5 }"
        />
        <circle
          :cx="KIM_CANG_CENTER.x"
          :cy="KIM_CANG_CENTER.y"
          r="24.5"
          class="vajra-inner-ring"
          :class="{ lit: kimCangStepInt >= 5 }"
        />
        <circle
          :cx="KIM_CANG_CENTER.x"
          :cy="KIM_CANG_CENTER.y"
          r="35.5"
          class="vajra-seal-ring"
        />
        <g v-for="seal in KIM_CANG_SEAL_NODES" :key="seal.step">
          <circle
            :cx="seal.x"
            :cy="seal.y"
            :r="seal.step <= kimCangStepInt ? 2.8 : 2.1"
            class="vajra-seal-node"
            :class="{ lit: seal.step <= kimCangStepInt, major: seal.step >= 5 }"
          />
          <text
            :x="seal.x"
            :y="seal.y + 0.75"
            text-anchor="middle"
            class="vajra-seal-num"
            :class="{ lit: seal.step <= kimCangStepInt }"
          >
            {{ seal.step }}
          </text>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; }
.body-silhouette { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; z-index: 1; }

.cycle-tier-pill {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 8;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 3px 11px;
  border-radius: 999px;
  background: rgba(248, 241, 224, 0.94);
  border: 1px solid rgba(174, 126, 42, 0.65);
  color: #54350f;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  pointer-events: none;
}

.cycle-dantian-stage,
.kim-cang-stage {
  position: absolute;
  inset: 0;
  z-index: 3;
}
.dantian-aura-glow {
  position: absolute;
  inset: 10%;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(circle, rgba(244, 198, 86, 0.34) 0%, rgba(92, 168, 126, 0.16) 54%, transparent 76%);
}
.dantian-9ring-svg,
.kim-cang-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.dantian-ring {
  fill: none;
  stroke: rgba(164, 134, 78, 0.28);
  stroke-width: 0.42;
  animation: dantianSpin linear infinite;
}
.dantian-ring.rev { animation-direction: reverse; }
.dantian-ring.lit { stroke: #f2be48; stroke-width: 0.62; }
.cycle-dantian-stage.tier-2 .dantian-ring.lit { stroke: #64b886; }
.cycle-dantian-stage.tier-3 .dantian-ring.lit { stroke: #ffd86e; }
.cycle-dantian-stage.tier-4 .dantian-ring.lit { stroke: #fff0a8; stroke-width: 0.72; }
.dantian-milestone-track { fill: none; stroke: rgba(154, 124, 72, 0.34); stroke-width: 0.35; stroke-dasharray: 1.4 1.4; }
.dantian-ms-node { fill: #eee2c8; stroke: #8a6d40; stroke-width: 0.35; }
.dantian-ms-node.lit { fill: #f6c952; stroke: #2c6e49; stroke-width: 0.55; }
.dantian-ms-text { font-size: 2.1px; font-weight: 700; fill: #5e4420; }
.dantian-ms-text.lit { fill: #2f1a04; }
.dantian-core-orb { transition: r 0.25s ease; }

.kim-cang-aura {
  position: absolute;
  inset: 6%;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(circle, rgba(255, 224, 122, 0.44) 0%, rgba(212, 146, 36, 0.18) 54%, transparent 78%);
}
.vajra-octagon { fill: rgba(245, 200, 92, 0.06); stroke: rgba(182, 134, 46, 0.42); stroke-width: 0.55; }
.vajra-octagon.lit { stroke: #eab440; stroke-width: 0.85; }
.vajra-octagon.intense { fill: rgba(255, 220, 114, 0.14); stroke: #ffe17a; stroke-width: 1.1; }
.vajra-inner-ring { fill: none; stroke: rgba(182, 134, 46, 0.32); stroke-width: 0.4; stroke-dasharray: 2 1.6; }
.vajra-inner-ring.lit { stroke: #ffd86e; stroke-width: 0.72; animation: dantianSpin 24s linear infinite; transform-origin: 50px 48px; }
.vajra-seal-ring { fill: none; stroke: rgba(164, 122, 46, 0.38); stroke-width: 0.35; }
.vajra-seal-node { fill: #efe3c8; stroke: #8d6b38; stroke-width: 0.35; }
.vajra-seal-node.lit { fill: #f5c648; stroke: #7c4208; stroke-width: 0.52; }
.vajra-seal-node.lit.major { fill: #ffe688; stroke: #b25c0a; }
.vajra-seal-num { font-size: 2.1px; font-weight: 800; fill: #694c24; }
.vajra-seal-num.lit { fill: #3b1f04; }

.trieu-dan-diagram { position: absolute; inset: 0; z-index: 4; }
.trieu-dan-canvas { position: absolute; left: 0; top: 50%; width: 100%; aspect-ratio: 1 / 1; transform: translateY(-50%); }
.trieu-dan-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.td-formation-halo { fill: none; stroke: rgba(202, 158, 76, 0.22); stroke-width: 0.24; stroke-dasharray: 0.8 1.6; }
.td-formation-outer { fill: none; stroke: rgba(202, 158, 76, 0.42); stroke-width: 0.34; stroke-dasharray: 1.6 1.2; }
.td-formation-inner { fill: none; stroke: rgba(224, 180, 90, 0.36); stroke-width: 0.26; stroke-dasharray: 0.9 1.2; }
.td-cycle-arc-base { fill: none; stroke: rgba(162, 128, 72, 0.32); stroke-width: 0.38; stroke-linecap: round; }
.td-cycle-arc-base.lit { stroke: #e0ad42; opacity: 0.56; }
.td-cycle-arc-base.rank-2 { stroke-width: 0.48; opacity: 0.72; }
.td-cycle-arc-base.rank-3 { stroke-width: 0.58; opacity: 0.84; }
.td-cycle-arc-base.rank-4,
.td-cycle-arc-base.full { stroke: #ffdc7c; stroke-width: 0.68; opacity: 0.95; }
.td-cycle-arc-flow { fill: none; stroke: #fff2be; stroke-width: 0.48; stroke-linecap: round; stroke-dasharray: 2.8 12.5; animation: tdArcFlow 2.6s linear infinite; }
.td-tribute-base { fill: none; stroke: rgba(154, 122, 68, 0.26); stroke-width: 0.3; stroke-linecap: round; }
.td-tribute-base.lit { stroke: #e0ad42; opacity: 0.52; }
.td-tribute-base.rank-4 { stroke: #ffdf82; stroke-width: 0.62; opacity: 0.94; }
.td-tribute-flow { fill: none; stroke: #fff6d4; stroke-width: 0.4; stroke-linecap: round; stroke-dasharray: 2.0 9.6; animation: tdTributeFlow 2.0s linear infinite; }
.td-resonance-ring { fill: none; stroke-linecap: round; transform-origin: 0 0; }
.td-resonance-ring.tier-1 { stroke: rgba(232, 184, 72, 0.74); stroke-width: 0.38; stroke-dasharray: 2.6 1.8; animation: dantianSpin 16s linear infinite; }
.td-resonance-ring.tier-2 { stroke: rgba(245, 206, 108, 0.84); stroke-width: 0.44; stroke-dasharray: 4.0 2.0; animation: dantianSpin 11s linear reverse infinite; }
.td-resonance-ring.tier-3 { stroke: rgba(110, 188, 138, 0.9); stroke-width: 0.5; animation: tdRingPulse 2.6s ease-in-out infinite; }
.td-resonance-ring.tier-4 { stroke: rgba(255, 238, 168, 0.98); stroke-width: 0.6; stroke-dasharray: 1.4 1.2; animation: dantianSpin 9s linear infinite; }

.trieu-dan-organ {
  position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column;
  align-items: center; gap: 1px; padding: 3px 5px; border-radius: 10px; border: 1.5px solid transparent;
  background: transparent; cursor: pointer; z-index: 6; color: #e8d8b8; transition: transform 0.16s ease, border-color 0.16s ease, background 0.16s ease;
}
.trieu-dan-organ:hover,
.trieu-dan-organ.hovered,
.trieu-dan-organ:focus-visible {
  transform: translate(-50%, -50%) scale(1.07);
  border-color: rgba(235, 184, 72, 0.72);
  background: rgba(44, 30, 14, 0.52);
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
  border: 1px solid rgba(232, 184, 82, 0.7);
  color: #f8edd6;
  font-size: 11.5px;
  white-space: nowrap;
  pointer-events: none;
}
.organ-hover-tip strong { color: #ffd97a; font-size: 12.5px; }
.trieu-dan-organ.selected {
  border-color: #ffd76a;
  background: rgba(62, 40, 14, 0.62);
  box-shadow: 0 0 0 2px rgba(255, 215, 106, 0.35);
}
.organ-art-wrap {
  width: clamp(28px, 4.2vmin, 38px); height: clamp(28px, 4.2vmin, 38px);
  display: flex; align-items: center; justify-content: center; border-radius: 50%;
}
.organ-art {
  width: 100%; height: 100%; object-fit: contain; pointer-events: none;
  filter: grayscale(0.7) brightness(0.72); opacity: 0.78;
}
.trieu-dan-organ.rank-1 .organ-art,
.trieu-dan-organ.rank-2 .organ-art,
.trieu-dan-organ.rank-3 .organ-art,
.trieu-dan-organ.rank-4 .organ-art { filter: brightness(1.1); opacity: 1; }
.trieu-dan-organ.pouring .organ-art { transform: scale(1.12); }
.organ-caption {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-size: 13px; font-weight: 500; line-height: 1.25; white-space: nowrap;
  color: #f6ead0; text-shadow: 0 1px 2px #000;
}
.trieu-dan-organ.selected .organ-caption { color: #ffe598; }
.organ-pips { display: flex; gap: 2.5px; }
.organ-pip { width: 5px; height: 5px; border-radius: 50%; background: #261f14; border: 1px solid rgba(196, 162, 92, 0.55); }
.organ-pip.lit { background: #f2cb6c; border-color: #fff3ca; }

@keyframes dantianSpin { to { transform: rotate(360deg); } }
@keyframes tdArcFlow { to { stroke-dashoffset: -15.3; } }
@keyframes tdTributeFlow { to { stroke-dashoffset: -11.6; } }
@keyframes tdRingPulse { 0%, 100% { opacity: 0.74; } 50% { opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .dantian-ring, .vajra-inner-ring.lit, .td-cycle-arc-flow, .td-tribute-flow, .td-resonance-ring { animation: none; }
}
</style>
