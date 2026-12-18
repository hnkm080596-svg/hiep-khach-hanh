// Pure layout geometry, visibility, and mutually exclusive Sea/Land route resolution for Son Ha Do map.

import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import {
  BOAT_HARBOR_ZONE_IDS,
  hasBoatHarbor,
  isIslandBoatOnlyZone,
  isZoneUnlockedByStoryFlags,
} from '@/core/world/WorldTravelSystem'

export const SON_HA_DO_VIEWBOX_W = 1200
export const SON_HA_DO_VIEWBOX_H = 675

export type SonHaDoLabelPlacement = 'above' | 'below' | 'left' | 'right'
export type SonHaDoRouteKind = 'current' | 'sea' | 'land' | 'blocked'
export type SonHaDoRouteSubkind =
  | 'current'
  | 'direct_boat'
  | 'direct_relay'
  | 'foot_relay'
  | 'cross_sea_blocked'
  | 'no_harbor'
  | 'relay_locked'
  | 'convoy_locked'
  | 'red_name_locked'
  | 'in_combat'
  | 'in_dungeon'

interface SonHaDoAnchor {
  readonly xPct: number
  readonly yPct: number
  readonly labelPlacement: SonHaDoLabelPlacement
}

const SON_HA_DO_ANCHORS: Readonly<Record<string, SonHaDoAnchor>> = {
  tieu_vien_gia_vien: { xPct: 0.875, yPct: 0.39, labelPlacement: 'above' },
  dao_hiep_khach: { xPct: 0.915, yPct: 0.455, labelPlacement: 'below' },
  sect_dao_hoa_dao: { xPct: 0.805, yPct: 0.355, labelPlacement: 'above' },
  town_gia_hung: { xPct: 0.655, yPct: 0.745, labelPlacement: 'below' },
  zone_starter_courtyard: { xPct: 0.76, yPct: 0.655, labelPlacement: 'below' },
  road_so_cap_giang_nam: { xPct: 0.605, yPct: 0.625, labelPlacement: 'below' },
  town_lac_duong: { xPct: 0.515, yPct: 0.485, labelPlacement: 'below' },
  sect_cai_bang: { xPct: 0.655, yPct: 0.46, labelPlacement: 'right' },
  foot_thieu_lam: { xPct: 0.405, yPct: 0.315, labelPlacement: 'left' },
  sect_tung_son_thieu_lam: { xPct: 0.55, yPct: 0.25, labelPlacement: 'right' },
  sect_thieu_lam: { xPct: 0.55, yPct: 0.25, labelPlacement: 'right' },
  foot_vo_dang: { xPct: 0.56, yPct: 0.355, labelPlacement: 'right' },
  sect_vo_dang: { xPct: 0.505, yPct: 0.185, labelPlacement: 'above' },
  road_hiem_dia_tay_nam: { xPct: 0.33, yPct: 0.56, labelPlacement: 'below' },
  town_hac_thuy: { xPct: 0.22, yPct: 0.64, labelPlacement: 'below' },
  sect_ngu_doc: { xPct: 0.26, yPct: 0.42, labelPlacement: 'left' },
  vo_luong_son: { xPct: 0.155, yPct: 0.745, labelPlacement: 'below' },
  dong_phu_vo_luong_son: { xPct: 0.11, yPct: 0.83, labelPlacement: 'below' },
}

export interface SonHaDoRelayStationEntry {
  readonly relayId: string
  readonly label: string
  readonly tollSilver: number
  readonly unlocked: boolean
  readonly canTravel: boolean
  readonly crossSeaBlocked: boolean
}

export interface SonHaDoMapNode {
  readonly zone: WorldZoneDef
  readonly zoneId: string
  readonly x: number
  readonly y: number
  readonly xPct: number
  readonly yPct: number
  readonly labelPlacement: SonHaDoLabelPlacement
  readonly isCurrent: boolean
  readonly isHarbor: boolean
  readonly routeKind: SonHaDoRouteKind
  readonly routeSubkind: SonHaDoRouteSubkind
  readonly actionType: 'none' | 'boat' | 'relay'
  readonly targetRelayId: string | null
  readonly targetRelayLabel: string | null
  readonly tollSilver: number | null
  readonly canTravel: boolean
  readonly isDisabled: boolean
  readonly disabledReasonKey: string | null
  readonly routeTypeKey: string
  readonly popoverLeftPct: number
  readonly popoverTopPct: number
  readonly popoverSide: 'left' | 'right'
  readonly relayStations: readonly SonHaDoRelayStationEntry[]
}

export interface SonHaDoLandEdge {
  readonly key: string
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

export interface SonHaDoSeaArc {
  readonly key: string
  readonly d: string
  readonly active: boolean
}

export interface SonHaDoLayoutResult {
  readonly nodes: readonly SonHaDoMapNode[]
  readonly landEdges: readonly SonHaDoLandEdge[]
  readonly seaArcs: readonly SonHaDoSeaArc[]
  readonly sourceHasHarbor: boolean
}

export interface BuildSonHaDoLayoutInput {
  readonly travelZones: readonly WorldZoneDef[]
  readonly unlockedRelayIds: ReadonlySet<string>
  readonly currentZoneId: string
  readonly satKhi: number
  readonly redNameRelayExempt: boolean
  readonly convoyLocked: boolean
  readonly inCombat: boolean
  readonly storyFlags?: Readonly<Record<string, boolean>>
}

interface CoordBounds {
  readonly minX: number
  readonly spanX: number
  readonly minY: number
  readonly spanY: number
}

function computeFallbackBounds(zones: readonly WorldZoneDef[]): CoordBounds {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const z of zones) {
    minX = Math.min(minX, z.mapCoordinates.x)
    maxX = Math.max(maxX, z.mapCoordinates.x)
    minY = Math.min(minY, z.mapCoordinates.y)
    maxY = Math.max(maxY, z.mapCoordinates.y)
  }
  return {
    minX: Number.isFinite(minX) ? minX : 0,
    spanX: Math.max(1, maxX - minX),
    minY: Number.isFinite(minY) ? minY : 0,
    spanY: Math.max(1, maxY - minY),
  }
}

function resolveAnchor(zone: WorldZoneDef, bounds: CoordBounds): SonHaDoAnchor {
  const fixed = SON_HA_DO_ANCHORS[zone.id]
  if (fixed) return fixed
  const xPct = 0.14 + ((zone.mapCoordinates.x - bounds.minX) / bounds.spanX) * 0.72
  const yPct = 0.18 + ((zone.mapCoordinates.y - bounds.minY) / bounds.spanY) * 0.64
  return {
    xPct: Math.max(0.08, Math.min(0.92, xPct)),
    yPct: Math.max(0.14, Math.min(0.86, yPct)),
    labelPlacement: 'below',
  }
}

interface ResolvedRouteState {
  readonly routeKind: SonHaDoRouteKind
  readonly routeSubkind: SonHaDoRouteSubkind
  readonly actionType: 'none' | 'boat' | 'relay'
  readonly targetRelayId: string | null
  readonly targetRelayLabel: string | null
  readonly tollSilver: number | null
  readonly canTravel: boolean
  readonly isDisabled: boolean
  readonly disabledReasonKey: string | null
  readonly routeTypeKey: string
}

function resolveSeaRouteState(
  sourceZoneId: string,
  targetZone: WorldZoneDef,
  ctx: BuildSonHaDoLayoutInput,
): ResolvedRouteState {
  if (!hasBoatHarbor(sourceZoneId)) {
    return {
      routeKind: 'blocked',
      routeSubkind: 'no_harbor',
      actionType: 'none',
      targetRelayId: null,
      targetRelayLabel: null,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.no_boat_harbor_at_source',
      routeTypeKey: 'relay.map.routeSea',
    }
  }
  if (!hasBoatHarbor(targetZone.id)) {
    return {
      routeKind: 'blocked',
      routeSubkind: 'cross_sea_blocked',
      actionType: 'none',
      targetRelayId: null,
      targetRelayLabel: null,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.island_requires_boat_travel',
      routeTypeKey: 'relay.map.routeLand',
    }
  }
  const blocker = resolveSharedTravelBlocker(ctx)
  return {
    routeKind: 'sea',
    routeSubkind: blocker?.subkind ?? 'direct_boat',
    actionType: 'boat',
    targetRelayId: null,
    targetRelayLabel: null,
    tollSilver: null,
    canTravel: blocker === null,
    isDisabled: blocker !== null,
    disabledReasonKey: blocker?.reasonKey ?? null,
    routeTypeKey: 'relay.map.routeSea',
  }
}

function resolveSharedTravelBlocker(
  ctx: BuildSonHaDoLayoutInput,
): { readonly subkind: SonHaDoRouteSubkind; readonly reasonKey: string } | null {
  if (isDungeonInstanceZoneId(ctx.currentZoneId)) {
    return { subkind: 'in_dungeon', reasonKey: 'relay.errors.in_dungeon_instance' }
  }
  if (ctx.convoyLocked) {
    return { subkind: 'convoy_locked', reasonKey: 'relay.errors.convoy_blocks_fast_travel' }
  }
  if (ctx.inCombat) {
    return { subkind: 'in_combat', reasonKey: 'relay.errors.locked_in_combat' }
  }
  if (ctx.satKhi > 0 && !ctx.redNameRelayExempt) {
    return { subkind: 'red_name_locked', reasonKey: 'relay.errors.red_name_relay_locked' }
  }
  return null
}

function findLandRelayTarget(
  sourceZoneId: string,
  zone: WorldZoneDef,
  zoneById: ReadonlyMap<string, WorldZoneDef>,
  unlockedRelayIds: ReadonlySet<string>,
): {
  readonly relay: WorldZoneDef['relayStations'][number]
  readonly isFootRelay: boolean
  readonly isUnlocked: boolean
  readonly blockedBySourceFootRelay?: boolean
} | null {
  if (zone.relayStations.length > 0) {
    const unlocked = zone.relayStations.find((r) => unlockedRelayIds.has(r.id))
    const relay = unlocked ?? zone.relayStations[0]!
    return { relay, isFootRelay: false, isUnlocked: Boolean(unlocked) }
  }
  let lockedFallback: {
    readonly relay: WorldZoneDef['relayStations'][number]
  } | null = null
  let sourceNeighborFallback: {
    readonly relay: WorldZoneDef['relayStations'][number]
  } | null = null
  for (const portal of zone.portals) {
    const neighbor = zoneById.get(portal.targetZoneId)
    if (!neighbor || isIslandBoatOnlyZone(neighbor.id)) continue
    if (neighbor.id === sourceZoneId) {
      if (!sourceNeighborFallback && neighbor.relayStations[0]) {
        sourceNeighborFallback = { relay: neighbor.relayStations[0] }
      }
      continue
    }
    for (const relay of neighbor.relayStations) {
      if (unlockedRelayIds.has(relay.id)) {
        return { relay, isFootRelay: true, isUnlocked: true }
      }
      if (!lockedFallback) lockedFallback = { relay }
    }
  }
  if (lockedFallback) {
    return {
      relay: lockedFallback.relay,
      isFootRelay: true,
      isUnlocked: false,
    }
  }
  if (!sourceNeighborFallback) return null
  return {
    relay: sourceNeighborFallback.relay,
    isFootRelay: true,
    isUnlocked: false,
    blockedBySourceFootRelay: true,
  }
}

function resolveLandRouteState(
  sourceZoneId: string,
  targetZone: WorldZoneDef,
  zoneById: ReadonlyMap<string, WorldZoneDef>,
  ctx: BuildSonHaDoLayoutInput,
): ResolvedRouteState {
  const relayTarget = findLandRelayTarget(sourceZoneId, targetZone, zoneById, ctx.unlockedRelayIds)
  if (!relayTarget) {
    return {
      routeKind: 'blocked',
      routeSubkind: 'relay_locked',
      actionType: 'none',
      targetRelayId: null,
      targetRelayLabel: null,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.relay_not_unlocked',
      routeTypeKey: 'relay.map.routeLand',
    }
  }
  if (relayTarget.blockedBySourceFootRelay) {
    return {
      routeKind: 'blocked',
      routeSubkind: 'relay_locked',
      actionType: 'none',
      targetRelayId: null,
      targetRelayLabel: null,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.already_in_zone',
      routeTypeKey: 'relay.map.routeFootRelay',
    }
  }
  const routeTypeKey = relayTarget.isFootRelay ? 'relay.map.routeFootRelay' : 'relay.map.routeLand'
  const baseSubkind: SonHaDoRouteSubkind = relayTarget.isFootRelay ? 'foot_relay' : 'direct_relay'
  const sharedBlocker = resolveSharedTravelBlocker(ctx)
  if (sharedBlocker) {
    return {
      routeKind: 'land',
      routeSubkind: sharedBlocker.subkind,
      actionType: 'relay',
      targetRelayId: relayTarget.relay.id,
      targetRelayLabel: relayTarget.relay.label,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: sharedBlocker.reasonKey,
      routeTypeKey,
    }
  }
  if (!relayTarget.isUnlocked) {
    return {
      routeKind: 'land',
      routeSubkind: 'relay_locked',
      actionType: 'relay',
      targetRelayId: relayTarget.relay.id,
      targetRelayLabel: relayTarget.relay.label,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.relay_not_unlocked',
      routeTypeKey,
    }
  }
  return {
    routeKind: 'land',
    routeSubkind: baseSubkind,
    actionType: 'relay',
    targetRelayId: relayTarget.relay.id,
    targetRelayLabel: relayTarget.relay.label,
    tollSilver: null,
    canTravel: true,
    isDisabled: false,
    disabledReasonKey: null,
    routeTypeKey,
  }
}

function resolveZoneRouteState(
  targetZone: WorldZoneDef,
  zoneById: ReadonlyMap<string, WorldZoneDef>,
  ctx: BuildSonHaDoLayoutInput,
): ResolvedRouteState {
  if (targetZone.id === ctx.currentZoneId) {
    return {
      routeKind: 'current',
      routeSubkind: 'current',
      actionType: 'none',
      targetRelayId: null,
      targetRelayLabel: null,
      tollSilver: null,
      canTravel: false,
      isDisabled: true,
      disabledReasonKey: 'relay.errors.already_in_zone',
      routeTypeKey: 'relay.currentZoneBadge',
    }
  }
  if (isIslandBoatOnlyZone(ctx.currentZoneId) || isIslandBoatOnlyZone(targetZone.id)) {
    return resolveSeaRouteState(ctx.currentZoneId, targetZone, ctx)
  }
  return resolveLandRouteState(ctx.currentZoneId, targetZone, zoneById, ctx)
}

function buildRelayEntriesForZone(
  zone: WorldZoneDef,
  ctx: BuildSonHaDoLayoutInput,
): readonly SonHaDoRelayStationEntry[] {
  const crossSeaBlocked =
    zone.id !== ctx.currentZoneId &&
    (isIslandBoatOnlyZone(ctx.currentZoneId) || isIslandBoatOnlyZone(zone.id))
  const sharedBlocker = resolveSharedTravelBlocker(ctx)
  return zone.relayStations.map((relay) => {
    const unlocked = ctx.unlockedRelayIds.has(relay.id)
    const canTravel =
      zone.id !== ctx.currentZoneId && !crossSeaBlocked && unlocked && sharedBlocker === null
    return {
      relayId: relay.id,
      label: relay.label,
      tollSilver: 0,
      unlocked,
      canTravel,
      crossSeaBlocked,
    }
  })
}

function buildLandEdges(
  visibleZones: readonly WorldZoneDef[],
  zoneById: ReadonlyMap<string, WorldZoneDef>,
  posById: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
): readonly SonHaDoLandEdge[] {
  const landEdges: SonHaDoLandEdge[] = []
  const seenEdges = new Set<string>()
  for (const z of visibleZones) {
    const src = posById.get(z.id)
    if (!src || isIslandBoatOnlyZone(z.id)) continue
    for (const portal of z.portals) {
      if (portal.portalVisualStyle === 'boat' || portal.targetZoneId === z.id) continue
      const dstZone = zoneById.get(portal.targetZoneId)
      const dst = posById.get(portal.targetZoneId)
      if (!dstZone || !dst || isIslandBoatOnlyZone(dstZone.id)) continue
      const key = z.id < portal.targetZoneId ? `${z.id}:${portal.targetZoneId}` : `${portal.targetZoneId}:${z.id}`
      if (seenEdges.has(key)) continue
      seenEdges.add(key)
      landEdges.push({ key, x1: src.x, y1: src.y, x2: dst.x, y2: dst.y })
    }
  }
  return landEdges
}

function buildSeaArcs(
  currentZoneId: string,
  sourceHasHarbor: boolean,
  posById: ReadonlyMap<string, { readonly x: number; readonly y: number }>,
): readonly SonHaDoSeaArc[] {
  const seaArcs: SonHaDoSeaArc[] = []
  for (let i = 0; i < BOAT_HARBOR_ZONE_IDS.length; i += 1) {
    const aId = BOAT_HARBOR_ZONE_IDS[i]!
    const aPos = posById.get(aId)
    if (!aPos) continue
    for (let j = i + 1; j < BOAT_HARBOR_ZONE_IDS.length; j += 1) {
      const bId = BOAT_HARBOR_ZONE_IDS[j]!
      const bPos = posById.get(bId)
      if (!bPos) continue
      const midX = (aPos.x + bPos.x) * 0.5
      const midY = (aPos.y + bPos.y) * 0.5
      const dx = bPos.x - aPos.x
      const dy = bPos.y - aPos.y
      const len = Math.max(1, Math.hypot(dx, dy))
      const bend = aId === 'town_gia_hung' || bId === 'town_gia_hung' ? 38 : 26
      const ctrlX = Math.round(midX + (-dy / len) * bend)
      const ctrlY = Math.round(midY + (dx / len) * bend)
      const active = sourceHasHarbor && (aId === currentZoneId || bId === currentZoneId)
      seaArcs.push({
        key: `sea:${aId}:${bId}`,
        d: `M ${aPos.x} ${aPos.y} Q ${ctrlX} ${ctrlY} ${bPos.x} ${bPos.y}`,
        active,
      })
    }
  }
  return seaArcs
}

export function buildSonHaDoMapLayout(ctx: BuildSonHaDoLayoutInput): SonHaDoLayoutResult {
  const visibleZones = ctx.travelZones.filter((z) => isZoneUnlockedByStoryFlags(z, ctx.storyFlags))
  const zoneById = new Map(visibleZones.map((z) => [z.id, z]))
  const bounds = computeFallbackBounds(visibleZones)
  const posById = new Map<string, { readonly x: number; readonly y: number }>()

  const nodes: SonHaDoMapNode[] = visibleZones.map((zone) => {
    const anchor = resolveAnchor(zone, bounds)
    const x = Math.round(anchor.xPct * SON_HA_DO_VIEWBOX_W)
    const y = Math.round(anchor.yPct * SON_HA_DO_VIEWBOX_H)
    posById.set(zone.id, { x, y })
    const route = resolveZoneRouteState(zone, zoneById, ctx)
    const popoverSide = anchor.xPct > 0.62 ? 'left' : 'right'
    const popoverLeftPct = Math.round((popoverSide === 'left' ? anchor.xPct - 0.022 : anchor.xPct + 0.022) * 1000) / 10
    const popoverTopPct = Math.round(Math.max(0.18, Math.min(0.82, anchor.yPct)) * 1000) / 10
    return {
      zone,
      zoneId: zone.id,
      x,
      y,
      xPct: Math.round(anchor.xPct * 1000) / 10,
      yPct: Math.round(anchor.yPct * 1000) / 10,
      labelPlacement: anchor.labelPlacement,
      isCurrent: zone.id === ctx.currentZoneId,
      isHarbor: hasBoatHarbor(zone.id),
      ...route,
      popoverLeftPct,
      popoverTopPct,
      popoverSide,
      relayStations: buildRelayEntriesForZone(zone, ctx),
    }
  })

  const sourceHasHarbor = hasBoatHarbor(ctx.currentZoneId)
  return {
    nodes,
    landEdges: buildLandEdges(visibleZones, zoneById, posById),
    seaArcs: buildSeaArcs(ctx.currentZoneId, sourceHasHarbor, posById),
    sourceHasHarbor,
  }
}
