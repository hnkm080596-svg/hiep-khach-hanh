<script setup lang="ts">
// 3-layer Wuxia ink-gold hexagon radar chart for the 6 Luc Can core stats.
// Layer 3: Realm Cap outer hexagon + 6 radial spokes (0 at center); Layer 2: Current total (gold, behind); Layer 1: Base layer0 (jade).
// Vertices are HTML <button> overlays so useTooltip() receives real HTMLElement anchors.
import { computed, ref } from 'vue'
import type { UnitStatLayerBreakdown } from '@/core/stats/UnitStatAssembler'
import type { WuxiaLucCanStatKey, WuxiaSealVisualState } from '@/ui/wuxiaChrome'
import { formatStatNumber } from './characterProgressionHelpers'

export interface LucCanHexRow {
  readonly key: WuxiaLucCanStatKey
  readonly label: string
  readonly value: number
  readonly baseValue: number
  readonly cap: number
  readonly visualState: WuxiaSealVisualState
  readonly icon: string
  readonly breakdown: UnitStatLayerBreakdown
}

const props = defineProps<{
  rows: readonly LucCanHexRow[]
  realmCap: number
}>()

const emit = defineEmits<{
  (e: 'hoverStat', el: HTMLElement, row: LucCanHexRow): void
  (e: 'leaveStat'): void
}>()

const hoveredKey = ref<WuxiaLucCanStatKey | null>(null)

const STAGE_W = 366
const STAGE_H = 232
const CX = STAGE_W / 2
const CY = STAGE_H / 2
const HEX_RADIUS = 64
const INNER_CORE_FLOOR = 0
const OVERCAP_RING_FACTOR = 1.06

const VERTEX_ANCHORS = [0, 1, 2, 3, 4, 5].map((idx) => {
  const rad = ((-90 + idx * 60) * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const isVertical = idx === 0 || idx === 3
  const btnX = CX + cos * (isVertical ? 0 : 100)
  const btnY = CY + sin * (isVertical ? 92 : 94)
  return {
    cos,
    sin,
    outerX: CX + cos * HEX_RADIUS,
    outerY: CY + sin * HEX_RADIUS,
    leftPct: Number(((btnX / STAGE_W) * 100).toFixed(2)),
    topPct: Number(((btnY / STAGE_H) * 100).toFixed(2)),
  }
})

function clampRadiusFactor(val: number, cap: number): number {
  const safeCap = Math.max(1, cap)
  const ratio = Number.isFinite(val) ? Math.max(0, Math.min(1, val / safeCap)) : 0
  return INNER_CORE_FLOOR + (1 - INNER_CORE_FLOOR) * ratio
}

function buildPolygonPoints(factors: readonly number[]): string {
  return VERTEX_ANCHORS.map((anchor, idx) => {
    const f = factors[idx] ?? INNER_CORE_FLOOR
    return `${(CX + anchor.cos * HEX_RADIUS * f).toFixed(1)},${(CY + anchor.sin * HEX_RADIUS * f).toFixed(1)}`
  }).join(' ')
}

function computeFactors(selector: (row: LucCanHexRow) => number): number[] {
  return props.rows.slice(0, 6).map((row) => clampRadiusFactor(selector(row), row.cap || props.realmCap))
}

const outerPolygonPoints = buildPolygonPoints(VERTEX_ANCHORS.map(() => 1))
const overcapRingPoints = buildPolygonPoints(VERTEX_ANCHORS.map(() => OVERCAP_RING_FACTOR))
const hasOvercap = computed(() =>
  props.rows.slice(0, 6).some((row) => row.value > Math.max(1, row.cap || props.realmCap)),
)
const currentPolygonPoints = computed(() => buildPolygonPoints(computeFactors((row) => row.value)))
const basePolygonPoints = computed(() => buildPolygonPoints(computeFactors((row) => row.baseValue)))
const vertexOverlays = computed(() => props.rows.slice(0, 6).map((row, idx) => ({ row, anchor: VERTEX_ANCHORS[idx]! })))

function onVertexEnter(event: MouseEvent | FocusEvent, row: LucCanHexRow): void {
  hoveredKey.value = row.key
  const el = event.currentTarget as HTMLElement | null
  if (el) emit('hoverStat', el, row)
}

function onVertexLeave(): void {
  hoveredKey.value = null
  emit('leaveStat')
}
</script>

<template>
  <div class="luc-can-radar" data-testid="luccan-hexagon-chart">
    <div class="luc-can-radar__stage">
      <svg class="luc-can-radar__svg" :viewBox="`0 0 ${STAGE_W} ${STAGE_H}`" aria-hidden="true">
        <defs>
          <radialGradient id="luc-can-hex-backdrop" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stop-color="rgba(34, 44, 36, 0.56)" />
            <stop offset="100%" stop-color="rgba(12, 16, 14, 0.44)" />
          </radialGradient>
        </defs>

        <polygon
          :points="outerPolygonPoints"
          class="hex-web-outer"
          :class="{ 'is-overcap': hasOvercap }"
          data-testid="luccan-hex-max-poly"
        />

        <polygon
          v-if="hasOvercap"
          :points="overcapRingPoints"
          class="hex-overcap-ring"
          data-testid="luccan-hex-overcap-ring"
        />

        <line
          v-for="(item, idx) in vertexOverlays"
          :key="`spoke-${item.row.key}`"
          :x1="CX"
          :y1="CY"
          :x2="VERTEX_ANCHORS[idx]!.outerX.toFixed(1)"
          :y2="VERTEX_ANCHORS[idx]!.outerY.toFixed(1)"
          class="hex-spoke"
          :class="{ 'is-hovered': hoveredKey === item.row.key }"
        />

        <polygon class="hex-poly-current" :points="currentPolygonPoints" data-testid="luccan-hex-current-poly" />
        <polygon class="hex-poly-base" :points="basePolygonPoints" data-testid="luccan-hex-base-poly" />
      </svg>

      <button
        v-for="item in vertexOverlays"
        :key="item.row.key"
        type="button"
        class="luc-can-vertex"
        :class="{ 'is-hovered': hoveredKey === item.row.key }"
        :style="{ left: `${item.anchor.leftPct}%`, top: `${item.anchor.topPct}%` }"
        :data-stat="item.row.key"
        :data-testid="`stat-${item.row.key}`"
        :aria-label="`${item.row.label}: ${formatStatNumber(item.row.value)} / ${formatStatNumber(item.row.cap)}`"
        @mouseenter="onVertexEnter($event, item.row)"
        @mouseleave="onVertexLeave"
        @focus="onVertexEnter($event, item.row)"
        @blur="onVertexLeave"
      >
        <img
          class="luc-can-vertex__seal"
          :src="item.row.icon"
          :alt="item.row.label"
          :data-seal-state="item.row.visualState"
          :data-testid="`luccan-seal-${item.row.key}`"
        />
        <strong class="luc-can-vertex__val" :data-testid="`stat-val-${item.row.key}`">
          {{ formatStatNumber(item.row.value) }}
        </strong>
      </button>
    </div>
  </div>
</template>

<style scoped>
.luc-can-radar {
  flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; padding-top: 2px;
}
.luc-can-radar__stage {
  position: relative; width: 100%; max-width: 366px; aspect-ratio: 366 / 232; max-height: 232px;
}
.luc-can-radar__svg { display: block; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
.hex-web-outer { fill: url(#luc-can-hex-backdrop); stroke: rgba(215, 180, 106, 0.58); stroke-width: 1.4; }
.hex-web-outer.is-overcap { stroke: rgba(246, 223, 158, 0.88); }
.hex-overcap-ring {
  fill: none; stroke: rgba(246, 223, 158, 0.68); stroke-width: 1.4; stroke-linejoin: round;
  filter: drop-shadow(0 0 6px rgba(242, 202, 107, 0.65));
}
.hex-spoke { stroke: rgba(215, 180, 106, 0.22); stroke-width: 1; transition: stroke 140ms ease, stroke-width 140ms ease; }
.hex-spoke.is-hovered { stroke: rgba(242, 206, 122, 0.72); stroke-width: 1.4; }
.hex-poly-current {
  fill: rgba(215, 180, 106, 0.28); stroke: #e8c678; stroke-width: 2.6; stroke-linejoin: round;
  filter: drop-shadow(0 0 4px rgba(232, 198, 120, 0.42));
}
.hex-poly-base { fill: rgba(116, 186, 154, 0.34); stroke: #7bc8a4; stroke-width: 1.3; stroke-linejoin: round; }

.luc-can-vertex {
  position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column;
  align-items: center; padding: 0; border: 0; background: transparent; cursor: pointer; z-index: 2;
  transition: transform 140ms ease, filter 150ms ease;
}
.luc-can-vertex:hover,
.luc-can-vertex:focus-visible {
  outline: none; transform: translate(-50%, -50%) scale(1.08);
  filter: brightness(1.12) drop-shadow(0 0 6px rgba(238, 198, 108, 0.52)); z-index: 3;
}
.luc-can-vertex__seal {
  display: block; width: 40px; height: 40px; aspect-ratio: 1 / 1; object-fit: contain;
  pointer-events: none; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
}
.luc-can-vertex__val {
  position: relative; margin-top: -9px; min-width: 24px; padding: 0 5px; border-radius: 999px;
  border: 1px solid rgba(215, 180, 106, 0.72); background: rgba(15, 12, 9, 0.94); color: #f6df9e;
  font-size: 10.5px; font-weight: 800; line-height: 14px; text-align: center;
  font-variant-numeric: tabular-nums; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); pointer-events: none;
}
</style>
