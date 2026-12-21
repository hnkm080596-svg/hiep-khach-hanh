// Read-only BFS inter-zone portal router for Guiding Wind navigation and relay guidance.
// Pure domain query: zero player movement mutation and zero Vue/Phaser imports.

import type { PortalId, ZoneId } from '../foundation/ids'
import type { WorldDirection, WorldPoint } from '../foundation/spatial25d'
import type { WorldZoneDef, ZonePortalDef } from './WorldMapContract'
import {
  hasBoatHarbor,
  isIslandBoatOnlyZone,
  isZoneUnlockedByStoryFlags,
  resolveSyntheticBoatDockMeta,
} from './WorldTravelSystem'

const DU_TIEN_DAO_ZONE_ID: ZoneId = 'tieu_vien_gia_vien'
const MAINLAND_HARBOR_HUB_ZONE_ID: ZoneId = 'town_gia_hung'
const DU_TIEN_DAO_DOCK_POINT: WorldPoint = { x: 757, y: 1787 }

export interface ZoneRouteStep {
  readonly fromZoneId: ZoneId
  readonly toZoneId: ZoneId
  readonly portalId: PortalId
  readonly portalLabel: string
  readonly portalPoint: WorldPoint
  readonly targetSpawn: WorldPoint
  readonly arrowDirection: WorldDirection
}

export interface ZoneRouteGuidance {
  readonly found: boolean
  readonly alreadyInZone: boolean
  readonly fromZoneId: ZoneId
  readonly targetZoneId: ZoneId
  readonly steps: readonly ZoneRouteStep[]
  readonly nextPortalId: PortalId | null
  readonly nextPortalPoint: WorldPoint | null
  readonly directRelayId: string | null
}

export interface FindZoneRouteInput {
  readonly fromZoneId: ZoneId
  readonly targetZoneId: ZoneId
  readonly zones: readonly WorldZoneDef[]
  readonly unlockedRelayStationIds?: readonly string[]
  readonly storyFlags?: Readonly<Record<string, boolean>>
  readonly relayBlocked?: boolean
}

interface BfsBacktrackEdge {
  readonly prevZoneId: ZoneId
  readonly portal: ZonePortalDef
}

function resolveDirectRelayId(
  fromZoneId: ZoneId,
  targetZone: WorldZoneDef | undefined,
  unlockedRelayIds: ReadonlySet<string>,
  zoneById: ReadonlyMap<ZoneId, WorldZoneDef>,
  storyFlags: Readonly<Record<string, boolean>>,
): string | null {
  if (!targetZone || !isZoneUnlockedByStoryFlags(targetZone, storyFlags)) return null
  for (const relay of targetZone.relayStations) {
    if (unlockedRelayIds.has(relay.id)) return relay.id
  }
  if (isIslandBoatOnlyZone(targetZone.id)) return null
  for (const portal of targetZone.portals) {
    if (portal.requiredStoryFlag && !storyFlags[portal.requiredStoryFlag]) continue
    const neighbor = zoneById.get(portal.targetZoneId)
    if (!neighbor || isIslandBoatOnlyZone(neighbor.id) || !isZoneUnlockedByStoryFlags(neighbor, storyFlags)) continue
    if (fromZoneId !== targetZone.id && neighbor.id === fromZoneId) continue
    const entryPortal = neighbor.portals.find((p) => p.targetZoneId === targetZone.id)
    if (entryPortal?.requiredStoryFlag && !storyFlags[entryPortal.requiredStoryFlag]) continue
    for (const relay of neighbor.relayStations) {
      if (unlockedRelayIds.has(relay.id)) return relay.id
    }
  }
  return null
}

function reconstructRouteSteps(
  fromZoneId: ZoneId,
  targetZoneId: ZoneId,
  parentByZone: ReadonlyMap<ZoneId, BfsBacktrackEdge>,
): readonly ZoneRouteStep[] {
  const reversed: ZoneRouteStep[] = []
  let cursor = targetZoneId
  while (cursor !== fromZoneId) {
    const edge = parentByZone.get(cursor)
    if (!edge) return []
    const { portal } = edge
    reversed.push({
      fromZoneId: edge.prevZoneId,
      toZoneId: portal.targetZoneId,
      portalId: portal.id,
      portalLabel: portal.label,
      portalPoint: { x: portal.x, y: portal.y },
      targetSpawn: { x: portal.targetSpawn.x, y: portal.targetSpawn.y },
      arrowDirection: portal.arrowDirection,
    })
    cursor = edge.prevZoneId
  }
  reversed.reverse()
  return reversed
}

function resolveHarborDockPoint(zone: WorldZoneDef): WorldPoint {
  if (zone.id === DU_TIEN_DAO_ZONE_ID) {
    return { x: DU_TIEN_DAO_DOCK_POINT.x, y: DU_TIEN_DAO_DOCK_POINT.y }
  }
  const boatPortal = zone.portals.find((p) => p.portalVisualStyle === 'boat')
  if (boatPortal) {
    return { x: boatPortal.x, y: boatPortal.y }
  }
  if (zone.id === MAINLAND_HARBOR_HUB_ZONE_ID) {
    return { x: 2208, y: 1460 }
  }
  const anchor = zone.relayStations[0]?.position ?? zone.safeSpawn
  return { x: anchor.x, y: anchor.y }
}

function buildSyntheticBoatPortal(fromZone: WorldZoneDef, toZone: WorldZoneDef): ZonePortalDef {
  const fromDock = resolveHarborDockPoint(fromZone)
  const toDock = resolveHarborDockPoint(toZone)
  const { portalId, label } = resolveSyntheticBoatDockMeta(fromZone.id, toZone.id)
  return {
    id: portalId,
    zoneId: fromZone.id,
    x: fromDock.x,
    y: fromDock.y,
    radius: 96,
    label,
    targetZoneId: toZone.id,
    targetSpawn: toDock,
    arrowDirection: isIslandBoatOnlyZone(fromZone.id) ? 'west' : 'east',
  }
}

export function listSyntheticBoatPortals(
  currentZone: WorldZoneDef,
  targetZoneId: ZoneId,
  zoneById: ReadonlyMap<ZoneId, WorldZoneDef>,
  enableHarborCrossing: boolean,
  storyFlags?: Readonly<Record<string, boolean>>,
): readonly ZonePortalDef[] {
  if (!enableHarborCrossing || !hasBoatHarbor(currentZone.id)) return []
  const targetIds: ZoneId[] = []
  if (isIslandBoatOnlyZone(currentZone.id)) {
    if (hasBoatHarbor(targetZoneId) && targetZoneId !== currentZone.id) {
      targetIds.push(targetZoneId)
    }
    if (
      MAINLAND_HARBOR_HUB_ZONE_ID !== currentZone.id &&
      !targetIds.includes(MAINLAND_HARBOR_HUB_ZONE_ID)
    ) {
      targetIds.push(MAINLAND_HARBOR_HUB_ZONE_ID)
    }
  } else if (isIslandBoatOnlyZone(targetZoneId) && hasBoatHarbor(targetZoneId)) {
    targetIds.push(targetZoneId)
  }
  const out: ZonePortalDef[] = []
  for (const dstId of targetIds) {
    const dstZone = zoneById.get(dstId)
    if (dstZone && isZoneUnlockedByStoryFlags(dstZone, storyFlags)) {
      out.push(buildSyntheticBoatPortal(currentZone, dstZone))
    }
  }
  return out
}

function bfsZoneParents(input: {
  readonly fromZoneId: ZoneId
  readonly targetZoneId: ZoneId
  readonly zoneById: ReadonlyMap<ZoneId, WorldZoneDef>
  readonly storyFlags: Readonly<Record<string, boolean>>
  readonly enableHarborCrossing: boolean
}): { readonly reached: boolean; readonly parentByZone: ReadonlyMap<ZoneId, BfsBacktrackEdge> } {
  const visited = new Set<ZoneId>([input.fromZoneId])
  const parentByZone = new Map<ZoneId, BfsBacktrackEdge>()
  const queue: ZoneId[] = [input.fromZoneId]

  for (let head = 0; head < queue.length; head += 1) {
    const currentZone = input.zoneById.get(queue[head]!)
    if (!currentZone) continue
    const boatPortals = listSyntheticBoatPortals(
      currentZone,
      input.targetZoneId,
      input.zoneById,
      input.enableHarborCrossing,
      input.storyFlags,
    )
    const edges = boatPortals.length > 0 ? [...currentZone.portals, ...boatPortals] : currentZone.portals
    for (const portal of edges) {
      if (portal.requiredStoryFlag && !input.storyFlags[portal.requiredStoryFlag]) continue
      const nextId = portal.targetZoneId
      const nextZone = input.zoneById.get(nextId)
      if (visited.has(nextId) || !nextZone || !isZoneUnlockedByStoryFlags(nextZone, input.storyFlags)) continue
      visited.add(nextId)
      parentByZone.set(nextId, { prevZoneId: currentZone.id, portal })
      if (nextId === input.targetZoneId) {
        return { reached: true, parentByZone }
      }
      queue.push(nextId)
    }
  }
  return { reached: false, parentByZone }
}

function emptyRouteGuidance(
  fromZoneId: ZoneId,
  targetZoneId: ZoneId,
  alreadyInZone: boolean,
  directRelayId: string | null,
): ZoneRouteGuidance {
  return {
    found: alreadyInZone,
    alreadyInZone,
    fromZoneId,
    targetZoneId,
    steps: [],
    nextPortalId: null,
    nextPortalPoint: null,
    directRelayId,
  }
}

export function findZoneRoute(input: FindZoneRouteInput): ZoneRouteGuidance {
  const { fromZoneId, targetZoneId, zones } = input
  const zoneById = new Map<ZoneId, WorldZoneDef>(zones.map((z) => [z.id, z]))
  const targetZone = zoneById.get(targetZoneId)
  if (
    !zoneById.has(fromZoneId) ||
    !targetZone ||
    !isZoneUnlockedByStoryFlags(targetZone, input.storyFlags)
  ) {
    return emptyRouteGuidance(fromZoneId, targetZoneId, false, null)
  }

  const crossesSea =
    fromZoneId !== targetZoneId &&
    (isIslandBoatOnlyZone(fromZoneId) || isIslandBoatOnlyZone(targetZoneId))
  const directRelayId = crossesSea || input.relayBlocked
    ? null
    : resolveDirectRelayId(
        fromZoneId,
        targetZone,
        new Set(input.unlockedRelayStationIds ?? []),
        zoneById,
        input.storyFlags ?? {},
      )
  if (fromZoneId === targetZoneId) {
    return emptyRouteGuidance(fromZoneId, targetZoneId, true, directRelayId)
  }

  const { reached, parentByZone } = bfsZoneParents({
    fromZoneId,
    targetZoneId,
    zoneById,
    storyFlags: input.storyFlags ?? {},
    enableHarborCrossing: crossesSea,
  })
  if (!reached) {
    return emptyRouteGuidance(fromZoneId, targetZoneId, false, directRelayId)
  }

  const steps = reconstructRouteSteps(fromZoneId, targetZoneId, parentByZone)
  const firstStep = steps[0]
  return {
    found: true,
    alreadyInZone: false,
    fromZoneId,
    targetZoneId,
    steps,
    nextPortalId: firstStep ? firstStep.portalId : null,
    nextPortalPoint: firstStep ? { ...firstStep.portalPoint } : null,
    directRelayId,
  }
}
