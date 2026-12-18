<script setup lang="ts">
// Unified Song-Ming ornate frame minimap with edge-to-edge terrain cutout (no vertical side pillars,
// no [M] hotkey badge, and a bottom utility footer slot), keeping player-centered clamped 16:8 viewBox.
import { computed, getCurrentInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import { isZoneUnlockedByStoryFlags } from '@/core/world/WorldTravelSystem'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { wuxiaControlUrl, wuxiaZoneMinimapUrl } from '@/ui/wuxiaChrome'
import { resolveZoneTitleKey } from './worldZoneTitles'

const MINIMAP_BOX_ASPECT = 494 / 247
const MINIMAP_LOCAL_VIEW_WIDTH_PX = 1480
const MINIMAP_MIN_VIEW_WIDTH_PX = 960

const props = withDefaults(
  defineProps<{
    readonly zone: WorldZoneDef
    readonly groundManifest?: WorldZoneGroundManifestDef | null
    readonly playerPos: WorldPoint
    readonly playerFacing?: string
    readonly aimAngleRad?: number
    readonly enemies?: readonly WorldActorVisualState[]
    readonly boats?: readonly { readonly id: string; readonly x: number; readonly y: number }[]
    readonly resourceNodes?: readonly SharedResourceNodeDef[]
    readonly guidingWaypoints?: readonly WorldPoint[]
    readonly guidingTarget?: WorldPoint | null
  }>(),
  {
    groundManifest: null,
    playerFacing: 'south',
    aimAngleRad: undefined,
    enemies: () => [],
    boats: () => [],
    resourceNodes: () => [],
    guidingWaypoints: () => [],
    guidingTarget: null,
  },
)

const emit = defineEmits<{ (e: 'openMap'): void }>()
const { t, te } = useI18n()
const hasPinia = Boolean(getCurrentInstance()?.appContext.config.globalProperties.$pinia)
const hudStore = hasPinia ? useWorldHudStore() : null

const visiblePortals = computed(() => {
  const flags = hudStore?.storyFlags
  return props.zone.portals.filter((portal) => {
    if (portal.requiredStoryFlag && !flags?.[portal.requiredStoryFlag]) return false
    const targetZone = getWorldZone(portal.targetZoneId)
    return !targetZone || isZoneUnlockedByStoryFlags(targetZone, flags)
  })
})

const unifiedFrameUrl = wuxiaControlUrl('minimap-unified-frame')
const minimapArtUrl = computed(() => wuxiaZoneMinimapUrl(props.zone.id))

const FACING_DEGREES: Readonly<Record<string, number>> = {
  north: 0,
  'north-east': 45,
  east: 90,
  'south-east': 135,
  south: 180,
  'south-west': 225,
  west: 270,
  'north-west': 315,
}

const zoneLabel = computed(() => {
  const key = resolveZoneTitleKey(props.zone.id)
  return key && te(key) ? t(key) : props.zone.name
})

const openMapHint = computed(() =>
  te('hud.minimap.openMapHint') ? t('hud.minimap.openMapHint') : t('hud.m2.relays'),
)

const resolvedManifest = computed(() => props.groundManifest ?? getZoneGroundManifest(props.zone.id) ?? null)

const scaleX = computed(() => {
  const m = resolvedManifest.value
  return m && m.sourceWidth > 0 ? props.zone.width / m.sourceWidth : 1
})

const scaleY = computed(() => {
  const m = resolvedManifest.value
  return m && m.sourceHeight > 0 ? props.zone.height / m.sourceHeight : 1
})

function toPolygonPoints(pts: readonly (readonly [number, number])[], sx: number, sy: number): string {
  return pts.map(([x, y]) => `${Math.round(x * sx)},${Math.round(y * sy)}`).join(' ')
}

const walkablePolygons = computed(() => {
  const m = resolvedManifest.value
  if (!m) return []
  const sx = scaleX.value
  const sy = scaleY.value
  return m.walkableSurfaces.map((poly) => ({
    id: poly.id,
    points: toPolygonPoints(poly.points, sx, sy),
  }))
})

const obstaclePolygons = computed(() => {
  const m = resolvedManifest.value
  if (!m) return []
  const sx = scaleX.value
  const sy = scaleY.value
  return m.walkableObstacles.map((poly) => ({
    id: poly.id,
    points: toPolygonPoints(poly.points, sx, sy),
  }))
})

const dynamicViewBox = computed(() => {
  const zw = Math.max(1, props.zone.width)
  const zh = Math.max(1, props.zone.height)
  const maxFitW = Math.min(zw, zh * MINIMAP_BOX_ASPECT)
  const targetW = Math.min(maxFitW, Math.max(MINIMAP_MIN_VIEW_WIDTH_PX, Math.min(MINIMAP_LOCAL_VIEW_WIDTH_PX, Math.round(maxFitW * 0.56))))
  const w = Math.max(1, Math.round(targetW))
  const h = Math.max(1, Math.min(zh, Math.round(w / MINIMAP_BOX_ASPECT)))
  const px = Number.isFinite(props.playerPos.x) ? props.playerPos.x : zw * 0.5
  const py = Number.isFinite(props.playerPos.y) ? props.playerPos.y : zh * 0.5
  const x = Math.max(0, Math.min(zw - w, Math.round(px - w * 0.5)))
  const y = Math.max(0, Math.min(zh - h, Math.round(py - h * 0.5)))
  return { x, y, w, h }
})

const viewBoxAttr = computed(() => {
  const vb = dynamicViewBox.value
  return `${vb.x} ${vb.y} ${vb.w} ${vb.h}`
})

const aliveEnemies = computed(() => props.enemies.filter((e) => e.alive))

const markerScale = computed(() =>
  Math.max(12, Math.min(30, Math.round(dynamicViewBox.value.w / 66))),
)

const playerAngleDeg = computed(() => {
  if (typeof props.aimAngleRad === 'number' && Number.isFinite(props.aimAngleRad)) {
    return Math.round((props.aimAngleRad * 180) / Math.PI + 90)
  }
  return FACING_DEGREES[props.playerFacing ?? 'south'] ?? 180
})

const guidingPolyline = computed(() => {
  const pts: WorldPoint[] = []
  if (props.guidingWaypoints.length >= 2) {
    pts.push(props.playerPos, ...props.guidingWaypoints.slice(1))
  } else if (props.guidingTarget) {
    pts.push(props.playerPos, props.guidingTarget)
  }
  if (pts.length < 2) return ''
  return pts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ')
})

const resolvedRouteGoal = computed(() => {
  if (props.guidingTarget) return props.guidingTarget
  return props.guidingWaypoints.length > 0 ? props.guidingWaypoints[props.guidingWaypoints.length - 1]! : null
})
</script>

<template>
  <div class="world-zone-minimap-wrap" data-testid="world-zone-minimap">
    <div class="mm-unified-shell">
      <div class="mm-map-viewport">
        <svg
          class="mm-svg"
          :viewBox="viewBoxAttr"
          preserveAspectRatio="xMidYMid slice"
          data-testid="minimap-svg"
          aria-hidden="true"
        >
          <rect x="0" y="0" :width="zone.width" :height="zone.height" class="mm-bg" />

          <polygon
            v-for="surf in walkablePolygons"
            :key="`surf-${surf.id}`"
            :points="surf.points"
            class="mm-walkable"
          />

          <polygon
            v-for="obs in obstaclePolygons"
            :key="`obs-${obs.id}`"
            :points="obs.points"
            class="mm-obstacle"
          />

          <rect
            v-for="col in zone.colliders"
            :key="`col-${col.id}`"
            :x="col.x"
            :y="col.y"
            :width="col.width"
            :height="col.height"
            class="mm-obstacle"
          />

          <image
            v-if="minimapArtUrl"
            :href="minimapArtUrl"
            x="0"
            y="0"
            :width="zone.width"
            :height="zone.height"
            preserveAspectRatio="none"
            class="mm-terrain-art"
          />

          <polyline
            v-if="guidingPolyline"
            :points="guidingPolyline"
            class="mm-guide-route"
            :stroke-width="markerScale * 0.78"
            :stroke-dasharray="`${markerScale * 1.4} ${markerScale * 0.9}`"
            data-testid="minimap-guide-route"
          />

          <circle
            v-if="resolvedRouteGoal"
            :cx="resolvedRouteGoal.x"
            :cy="resolvedRouteGoal.y"
            :r="markerScale * 1.4"
            class="mm-guide-goal"
          />

          <circle
            v-for="node in resourceNodes"
            :key="`node-${node.nodeId}`"
            :cx="node.position.x"
            :cy="node.position.y"
            :r="markerScale * 0.65"
            class="mm-dot mm-dot--node"
          />

          <rect
            v-for="portal in visiblePortals"
            :key="`portal-${portal.id}`"
            :x="portal.x - markerScale * 0.85"
            :y="portal.y - markerScale * 0.85"
            :width="markerScale * 1.7"
            :height="markerScale * 1.7"
            :transform="`rotate(45 ${portal.x} ${portal.y})`"
            class="mm-dot mm-dot--portal"
          />

          <circle
            v-for="relay in zone.relayStations"
            :key="`relay-${relay.id}`"
            :cx="relay.position.x"
            :cy="relay.position.y"
            :r="markerScale * 0.95"
            class="mm-dot mm-dot--relay"
          />

          <circle
            v-for="boat in boats"
            :key="`boat-${boat.id}`"
            :cx="boat.x"
            :cy="boat.y"
            :r="markerScale * 1.0"
            class="mm-dot mm-dot--boat"
            data-testid="minimap-boat-dot"
          />

          <circle
            v-for="npc in zone.npcPlacements ?? []"
            :key="`npc-${npc.npcId}`"
            :cx="npc.position.x"
            :cy="npc.position.y"
            :r="markerScale * 0.85"
            class="mm-dot mm-dot--npc"
          />

          <circle
            v-for="enemy in aliveEnemies"
            :key="`enemy-${enemy.id}`"
            :cx="enemy.x"
            :cy="enemy.y"
            :r="enemy.tier === 'boss' || enemy.tier === 'leader' ? markerScale * 1.2 : markerScale * 0.84"
            class="mm-dot mm-dot--enemy"
            data-testid="minimap-enemy-dot"
          />

          <g
            :transform="`translate(${Math.round(playerPos.x)}, ${Math.round(playerPos.y)}) rotate(${playerAngleDeg})`"
            data-testid="minimap-player-arrow"
          >
            <polygon
              :points="`0,${-markerScale * 1.7} ${markerScale * 1.2},${markerScale * 1.25} 0,${markerScale * 0.58} ${-markerScale * 1.2},${markerScale * 1.25}`"
              class="mm-player-arrow"
            />
          </g>
        </svg>
      </div>

      <img class="mm-frame-overlay" :src="unifiedFrameUrl" alt="" aria-hidden="true" />

      <button
        type="button"
        class="mm-map-hit"
        data-testid="btn-open-relays"
        :title="openMapHint"
        @click="emit('openMap')"
      >
        <div class="mm-head" data-testid="minimap-header-bar">
          <span class="mm-title" data-testid="minimap-zone-title">
            <span data-testid="hud-zone">{{ zoneLabel }}</span>
          </span>
        </div>
      </button>

      <div class="mm-footer-slot" data-testid="world-mini-control-bar">
        <slot name="footer" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.world-zone-minimap-wrap {
  width: 100%;
  pointer-events: auto;
}

.mm-unified-shell {
  position: relative;
  width: 100%;
  aspect-ratio: 512 / 401;
  border-radius: 8px;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.56);
}

.mm-map-viewport {
  position: absolute;
  top: 18.6%;
  bottom: 18.6%;
  left: 1.4%;
  right: 1.4%;
  z-index: 1;
  background: #141b18;
  overflow: hidden;
}

.mm-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.mm-frame-overlay {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  z-index: 2;
  pointer-events: none;
  user-select: none;
}

.mm-map-hit {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 19.05%;
  z-index: 3;
  padding: 0;
  border: 0;
  background: transparent;
  color: #f4e7ca;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  text-align: center;
  transition: background-color 140ms ease;
}

.mm-map-hit:hover {
  background: radial-gradient(circle at 50% 48%, rgba(244, 217, 139, 0.08), transparent 72%);
}

.mm-map-hit:hover .mm-title {
  color: #fff2c4;
}

.mm-head {
  position: relative;
  height: 23.7%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.mm-title {
  width: 100%;
  min-width: 0;
  font-family: 'UTM OngDoGia', 'PC Paper Serif', serif;
  font-size: var(--mm-title-size, 17px);
  font-weight: 400;
  line-height: 1.28;
  padding: 2px 14px;
  color: #f5dda0;
  text-shadow: 0 1px 3px rgba(8, 10, 8, 0.92);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
  transition: color 140ms ease;
}

.mm-footer-slot {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 2px;
  height: 18.2%;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  pointer-events: auto;
}

.mm-bg { fill: #141b18; }
.mm-walkable { fill: #8c9574; stroke: #4e5b47; stroke-width: 12; }
.mm-obstacle { fill: #37403a; stroke: #232a25; stroke-width: 8; }
.mm-terrain-art { image-rendering: auto; }
.mm-guide-route { fill: none; stroke: #f7e49c; stroke-linecap: round; stroke-linejoin: round; }
.mm-guide-goal { fill: rgba(244, 214, 140, 0.34); stroke: #ffe694; stroke-width: 16; }
.mm-dot--portal { fill: #58d8f5; stroke: #11242c; stroke-width: 10; }
.mm-dot--relay { fill: #efc05b; stroke: #2c1f09; stroke-width: 10; }
.mm-dot--boat { fill: #4cc2f4; stroke: #0d2336; stroke-width: 10; }
.mm-dot--npc { fill: #62ebb6; stroke: #0b2419; stroke-width: 10; }
.mm-dot--node { fill: #a4e89c; stroke: #1b2e19; stroke-width: 6; }
.mm-dot--enemy { fill: #e65445; stroke: #2c0b08; stroke-width: 10; }
.mm-player-arrow { fill: #fff7d4; stroke: #995800; stroke-width: 12; }
</style>
