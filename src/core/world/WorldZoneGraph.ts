// Read-only BFS inter-zone portal router for Guiding Wind navigation and relay guidance.
// Pure domain query: zero player movement mutation and zero Vue/Phaser imports.

import type { PortalId, ZoneId } from '../foundation/ids'
import type { WorldDirection, WorldPoint } from '../foundation/spatial25d'
import type { WorldZoneDef, ZonePortalDef } from './WorldMapContract'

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
}

interface BfsBacktrackEdge {
  readonly prevZoneId: ZoneId
  readonly portal: ZonePortalDef
}

function resolveDirectRelayId(
  targetZone: WorldZoneDef | undefined,
  unlockedRelayIds: ReadonlySet<string>,
): string | null {
  if (!targetZone) return null
  for (const relay of targetZone.relayStations) {
    if (unlockedRelayIds.has(relay.id)) return relay.id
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

function bfsZoneParents(input: {
  readonly fromZoneId: ZoneId
  readonly targetZoneId: ZoneId
  readonly zoneById: ReadonlyMap<ZoneId, WorldZoneDef>
  readonly storyFlags: Readonly<Record<string, boolean>>
}): { readonly reached: boolean; readonly parentByZone: ReadonlyMap<ZoneId, BfsBacktrackEdge> } {
  const visited = new Set<ZoneId>([input.fromZoneId])
  const parentByZone = new Map<ZoneId, BfsBacktrackEdge>()
  const queue: ZoneId[] = [input.fromZoneId]

  for (let head = 0; head < queue.length; head += 1) {
    const currentZone = input.zoneById.get(queue[head]!)
    if (!currentZone) continue
    for (const portal of currentZone.portals) {
      if (portal.requiredStoryFlag && !input.storyFlags[portal.requiredStoryFlag]) continue
      const nextId = portal.targetZoneId
      if (visited.has(nextId) || !input.zoneById.has(nextId)) continue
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
  if (!zoneById.has(fromZoneId) || !targetZone) {
    return emptyRouteGuidance(fromZoneId, targetZoneId, false, null)
  }

  const directRelayId = resolveDirectRelayId(
    targetZone,
    new Set(input.unlockedRelayStationIds ?? []),
  )
  if (fromZoneId === targetZoneId) {
    return emptyRouteGuidance(fromZoneId, targetZoneId, true, directRelayId)
  }

  const { reached, parentByZone } = bfsZoneParents({
    fromZoneId,
    targetZoneId,
    zoneById,
    storyFlags: input.storyFlags ?? {},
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
