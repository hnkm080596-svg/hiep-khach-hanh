<script setup lang="ts">
// Chapter 2 Ky Kinh Bat Mach figure:
// All 8 acupoint nodes remain visible and clickable; direct rank 0..4 state with free unlock order,
// Doc->Nham closing link & Rank 1..4 circuit glow, readable Vietnamese labels, and zero CSS drop-shadow.
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { MAX_MERIDIAN_RANK, type MeridianId } from '@/core/body/BodyMeridiansV3'
import { wuxiaBodyArtUrl } from '@/ui/wuxiaChrome'
import {
  buildMeridianChannelDots,
  MERIDIAN_LOOP_ORDER,
  MERIDIAN_POINTS,
  ORDERED_MERIDIAN_LINKS,
} from './bodyPaperFigureGeometry'
import { BODY_POUR_VISUAL } from './bodyPourChannel'

const props = withDefaults(
  defineProps<{
    meridianRanks: Readonly<Partial<Record<MeridianId, number>>>
    meridianSubNodes?: Readonly<Partial<Record<MeridianId, number>>>
    meridianPianxiangAlloc?: Readonly<Partial<Record<MeridianId, string>>>
    requiredRank: number
    activeId?: MeridianId | null
    selectedId?: MeridianId
  }>(),
  {
    meridianSubNodes: () => ({}),
    meridianPianxiangAlloc: () => ({}),
    activeId: null,
    selectedId: undefined,
  },
)

const emit = defineEmits<{
  selectMeridian: [id: MeridianId]
}>()

const { t } = useI18n()
const pourVisual = inject(BODY_POUR_VISUAL, null)
const stanceArt = wuxiaBodyArtUrl('silhouette-stance-v1')
const stageRoot = ref<HTMLElement | null>(null)
const hoveredId = ref<MeridianId | null>(null)
let anims: Animation[] = []
let epoch: number | null = null

const MERIDIAN_SHORT_LABELS: Readonly<Record<MeridianId, string>> = {
  nham: 'nham',
  doi: 'doi',
  am_kieu: 'am_kieu',
  am_duy: 'am_duy',
  duong_duy: 'duong_duy',
  duong_kieu: 'duong_kieu',
  xung: 'xung',
  doc: 'doc',
}

function resolveMeridianShortLabel(id: MeridianId): string {
  const full = t(`v3.meridians.${id}`)
  const stripped = full.replace(/\s+Mạch$/i, '').replace(/\s+Vessel$/i, '').replace(/\s+Channel$/i, '')
  return stripped || MERIDIAN_SHORT_LABELS[id]
}

function measureLinkArcLength(dots: readonly (readonly number[])[]): number {
  let len = 0
  for (let i = 1; i < dots.length; i += 1) {
    const a = dots[i - 1]!
    const b = dots[i]!
    len += Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)
  }
  return len
}

const FULL_CIRCUIT_TOTAL =
  ORDERED_MERIDIAN_LINKS.reduce((sum, link) => sum + measureLinkArcLength(buildMeridianChannelDots(link)), 0) || 1

const selectedMeridianId = computed<MeridianId | null>(() => props.selectedId ?? props.activeId ?? null)

const allNodes = computed(() => {
  const spec = pourVisual?.spec
  const pouringId = spec && spec.chapter === 'meridian' ? (spec.targetId as MeridianId) : null

  return MERIDIAN_LOOP_ORDER.map((id, index) => {
    const rawRank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.floor(props.meridianRanks[id] ?? 0)))
    const isPouring = pouringId === id && pourVisual !== null
    const effRank = isPouring ? Math.max(rawRank, Math.min(MAX_MERIDIAN_RANK, pourVisual.progressAbs)) : rawRank
    const pt = MERIDIAN_POINTS[index] ?? [50, 50]
    const unlocked = rawRank >= 1 || effRank > 0
    const done = rawRank >= MAX_MERIDIAN_RANK
    const state = done ? 'done' : unlocked ? 'lit' : 'dormant'
    const natureKey = props.meridianPianxiangAlloc?.[id] ?? 'yang'
    return {
      id,
      index,
      x: pt[0],
      y: pt[1],
      rank: rawRank,
      effRank,
      unlocked,
      done,
      state,
      natureLabel: t(`v3.pianxiang.${natureKey}`),
      shortLabel: resolveMeridianShortLabel(id),
    }
  })
})

const links = computed(() =>
  ORDERED_MERIDIAN_LINKS.map((link) => {
    const dots = buildMeridianChannelDots(link)
    const fromNode = allNodes.value[link.from]!
    const toNode = allNodes.value[link.to]!
    const linkTier = Math.floor(Math.min(fromNode.effRank, toNode.effRank))
    const active = linkTier >= 1
    const arcLen = measureLinkArcLength(dots)
    return {
      key: `${link.from}-${link.to}`,
      dots,
      active,
      linkTier,
      litDots: active ? Math.min(4, linkTier) : 0,
      arcLen,
      link,
    }
  }),
)

const activeLinks = computed(() => links.value.filter((l) => l.active))
const minCircuitTier = computed(() =>
  allNodes.value.reduce((min, n) => Math.min(min, n.rank), MAX_MERIDIAN_RANK),
)
const isFullCycleComplete = computed(() => minCircuitTier.value >= 1)

const circuit = computed(() => {
  const parts: string[] = []
  let prevTo: number | null = null
  let activeTotal = 0
  for (const seg of activeLinks.value) {
    activeTotal += seg.arcLen
    const pts = seg.dots
    if (pts.length === 0) continue
    if (prevTo === seg.link.from) {
      parts.push(pts.slice(1).map((p) => `L${p[0]},${p[1]}`).join(' '))
    } else {
      parts.push(pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0]},${p[1]}`).join(' '))
    }
    prevTo = seg.link.to
  }
  return {
    d: parts.join(' ').trim(),
    activeTotal,
    litFrac: Math.max(0, Math.min(1, activeTotal / FULL_CIRCUIT_TOTAL)),
  }
})

const hoveredNode = computed(() =>
  hoveredId.value ? allNodes.value.find((n) => n.id === hoveredId.value) ?? null : null,
)

function dotTwinkle(link: { readonly from: number; readonly to: number; readonly seed: number }, di: number) {
  let h = (link.from * 31 + link.to * 17 + di * 13 + link.seed) >>> 0
  h = ((h * 2654435761) >>> 0) ^ (h >>> 13)
  const dur = 3.2 + (h % 260) / 100
  const delay = -((h >>> 8) % 520) / 100
  return { animationDuration: `${dur}s`, animationDelay: `${delay}s` }
}

function resolveLinkStrokeWidth(tier: number): number {
  if (tier >= 4) return 0.72
  if (tier === 3) return 0.58
  if (tier === 2) return 0.45
  return 0.32
}

function syncAnimations(): void {
  const root = stageRoot.value
  if (!root || typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') return
  const spark = root.querySelector<HTMLElement>('.sweep-core')
  const fill = root.querySelector<HTMLElement>('.circuit-fill')
  for (const a of anims) a.cancel()
  anims = []

  if (!circuit.value.d || activeLinks.value.length === 0) {
    epoch = null
    return
  }

  const nowTime = Number(document.timeline?.currentTime ?? 0)
  if (epoch === null) epoch = nowTime

  if (fill) {
    const litLen = Math.max(0.05, circuit.value.litFrac) * 100
    fill.style.strokeDasharray = `${litLen} 100`
    const a1 = fill.animate(
      [
        { strokeDashoffset: `${litLen}`, opacity: 0.9 },
        { strokeDashoffset: '0', opacity: 1, offset: 0.72 },
        { strokeDashoffset: '0', opacity: 0.35, offset: 1 },
      ],
      { duration: 9000, iterations: Infinity },
    )
    a1.startTime = epoch
    anims.push(a1)
  }

  if (spark) {
    const a2 = spark.animate(
      [
        { strokeDashoffset: '0', opacity: 0.95 },
        { strokeDashoffset: '-100', opacity: 0.95, offset: 0.85 },
        { strokeDashoffset: '-100', opacity: 0, offset: 1 },
      ],
      { duration: 9000, iterations: Infinity },
    )
    a2.startTime = epoch
    anims.push(a2)
  }
}

watch(
  () => `${allNodes.value.map((n) => `${n.id}:${n.rank}`).join('|')}#${activeLinks.value.map((l) => l.key).join('|')}`,
  () => void nextTick(syncAnimations),
  { flush: 'post' },
)
onMounted(syncAnimations)
onBeforeUnmount(() => {
  for (const a of anims) a.cancel()
})

const dotsAttr = (dots: readonly (readonly number[])[]) => dots.map((d) => `${d[0]},${d[1]}`).join(' ')
</script>

<template>
  <div ref="stageRoot" class="chapter-layer" :data-circuit-tier="minCircuitTier">
    <div
      v-if="isFullCycleComplete"
      class="full-cycle-halo"
      :class="`tier-${minCircuitTier}`"
      aria-hidden="true"
    />
    <img class="body-silhouette" :src="stanceArt" alt="" />

    <svg
      v-for="seg in links"
      :key="seg.key"
      class="body-meridian-path"
      :data-link-key="seg.key"
      :data-link-active="seg.active ? 'true' : 'false'"
      :data-link-tier="seg.linkTier"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline
        v-if="seg.active"
        :points="dotsAttr(seg.dots)"
        fill="none"
        :stroke="seg.linkTier >= 3 ? 'rgba(130, 198, 152, 0.45)' : 'rgba(242, 194, 86, 0.38)'"
        :stroke-width="resolveLinkStrokeWidth(seg.linkTier) * 2.2"
        vector-effect="non-scaling-stroke"
      />
      <polyline
        :points="dotsAttr(seg.dots)"
        fill="none"
        :stroke="seg.active ? (seg.linkTier >= 4 ? '#fff0a6' : seg.linkTier >= 2 ? '#ffd76a' : '#e8b648') : '#9d8968'"
        :stroke-width="seg.active ? resolveLinkStrokeWidth(seg.linkTier) : 0.22"
        :stroke-dasharray="seg.active ? undefined : '1.4 1.6'"
        vector-effect="non-scaling-stroke"
        :opacity="seg.active ? 0.96 : 0.45"
      />
      <circle
        v-for="(dot, di) in seg.dots.slice(1, -1)"
        :key="di"
        :cx="dot[0]"
        :cy="dot[1]"
        :r="seg.active ? (seg.linkTier >= 3 ? 0.48 : 0.38) : 0.26"
        :class="seg.active && di < seg.litDots ? 'dot-lit' : 'dot-dim'"
        :style="seg.active ? dotTwinkle(seg.link, di) : undefined"
      />
    </svg>

    <svg
      v-if="circuit.d"
      class="body-meridian-flow"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path :d="circuit.d" class="circuit-fill" pathLength="100" fill="none" />
      <path :d="circuit.d" class="sweep-core" pathLength="100" fill="none" />
    </svg>

    <button
      v-for="node in allNodes"
      :key="node.id"
      type="button"
      class="body-meridian-node"
      :class="[node.state, { selected: selectedMeridianId === node.id, active: selectedMeridianId === node.id }]"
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
      <span v-if="node.done" class="comet-orbit" aria-hidden="true"><i /><i /></span>
      <span class="meridian-label" :class="{ selected: selectedMeridianId === node.id, unlocked: node.unlocked }">
        {{ node.shortLabel }}
      </span>
    </button>

    <div v-if="hoveredNode" class="meridian-hover-tip" data-testid="meridian-hover-tip" role="status">
      <strong>{{ t(`v3.meridians.${hoveredNode.id}`) }}</strong>
      <span>{{ t('v3.char.meridianRankLabel', { rank: hoveredNode.rank }) }} ({{ hoveredNode.rank }}/{{ MAX_MERIDIAN_RANK }})</span>
      <span v-if="hoveredNode.unlocked" class="tip-nature">{{ t('v3.char.dieuKhiLabel').replace(/:$/, '') }}: {{ hoveredNode.natureLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.chapter-layer { position: absolute; inset: 0; }
.full-cycle-halo {
  position: absolute; inset: 6%; border-radius: 50%; pointer-events: none; z-index: 0;
  background: radial-gradient(circle, rgba(235, 188, 84, 0.2) 0%, rgba(114, 168, 126, 0.08) 54%, transparent 74%);
}
.full-cycle-halo.tier-2 {
  background: radial-gradient(circle, rgba(242, 198, 88, 0.28) 0%, rgba(104, 174, 134, 0.14) 56%, transparent 76%);
}
.full-cycle-halo.tier-3,
.full-cycle-halo.tier-4 {
  background: radial-gradient(circle, rgba(255, 214, 108, 0.36) 0%, rgba(92, 182, 138, 0.2) 58%, transparent 78%);
}
.body-silhouette { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; z-index: 1; }
.body-meridian-path, .body-meridian-flow { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; }
.circuit-fill { stroke: #ffd76a; stroke-width: 0.32; stroke-linecap: round; stroke-dasharray: 100 100; stroke-dashoffset: 100; }
.sweep-core { stroke: #fff8db; stroke-width: 0.26; stroke-linecap: round; stroke-dasharray: 1.6 98.4; opacity: 0; }
.dot-lit { fill: #ffe184; animation: meridianTwinkle 4.5s ease-in-out infinite; }
.dot-dim { fill: #8c7a58; opacity: 0.48; }

@keyframes meridianTwinkle {
  0%, 100% { opacity: 0.5; }
  50% { opacity: 1; }
}

.body-meridian-node {
  position: absolute;
  transform: translate(-50%, -50%);
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  background: transparent;
  border: none;
  cursor: pointer;
}
.node-core {
  position: relative;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(242, 232, 208, 0.92);
  border: 2px solid #8a7554;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease;
}
.body-meridian-node.lit .node-core,
.body-meridian-node.done .node-core {
  background: #f5cd68;
  border-color: #9e6512;
  box-shadow: 0 0 0 2px rgba(255, 224, 134, 0.55);
}
.node-core.rank-2 { background: #fbd978; border-color: #a6620c; }
.node-core.rank-3 { background: #fde496; border-color: #3f7e58; box-shadow: 0 0 0 3px rgba(102, 178, 128, 0.45); }
.node-core.rank-4 { background: #fff1b8; border-color: #2f6c47; box-shadow: 0 0 0 3px rgba(244, 194, 72, 0.72); }
.body-meridian-node.selected .node-core,
.body-meridian-node:hover .node-core,
.body-meridian-node:focus-visible .node-core {
  transform: scale(1.18);
  border-color: #b86012;
  box-shadow: 0 0 0 3px rgba(212, 148, 36, 0.65);
}
.node-rank-badge {
  font-size: 10px;
  font-weight: 800;
  color: #422404;
  line-height: 1;
}
.meridian-label {
  padding: 1px 5px;
  border-radius: 4px;
  background: rgba(248, 241, 224, 0.94);
  border: 1px solid rgba(138, 110, 68, 0.5);
  color: #4c3920;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  opacity: 1;
}
.meridian-label.unlocked {
  background: rgba(255, 248, 222, 0.96);
  border-color: rgba(176, 120, 28, 0.8);
  color: #4a2a04;
}
.meridian-label.selected {
  background: #6e3d10;
  border-color: #ffd778;
  color: #fff6dc;
}
.comet-orbit {
  position: absolute; left: 50%; top: 11px; width: 0; height: 0; pointer-events: none;
  animation: comet-spin 3.8s linear infinite;
}
.comet-orbit i {
  position: absolute; width: 3px; height: 3px; margin: -1.5px; border-radius: 50%;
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
  padding: 6px 12px;
  border-radius: 8px;
  background: rgba(42, 30, 18, 0.92);
  border: 1px solid rgba(232, 184, 82, 0.7);
  color: #f8edd6;
  font-size: 11.5px;
  white-space: nowrap;
  pointer-events: none;
}
.meridian-hover-tip strong { color: #ffd97a; font-size: 12.5px; }
.tip-nature { color: #b6e0be; }

@keyframes comet-spin { to { rotate: 360deg; } }
@media (prefers-reduced-motion: reduce) { .comet-orbit, .dot-lit { animation: none; } }
</style>
