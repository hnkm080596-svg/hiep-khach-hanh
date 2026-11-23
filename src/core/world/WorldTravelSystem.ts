// Authoritative multi-zone portal traversal and WWM relay station unlock / fast travel.
// Blocks travel during Breakthrough Arena and enforces red-name (satKhi > 0) lock via pkComplianceHook.

import type { WorldSlice } from '../contracts/saveSlices'
import type { ZoneId } from '../foundation/ids'
import type { SectPkComplianceHook } from '../sect/MartialSectKit'
import type { WorldActionOutcome, WorldZoneDef, ZonePortalDef } from './WorldMapContract'

const DEFAULT_RELAY_UNLOCK_RADIUS_PX = 110

export interface TravelAuthorityContext {
  readonly inBreakthroughArena: boolean
  readonly satKhi: number
  readonly pkComplianceHook?: SectPkComplianceHook
  readonly sectState?: Record<string, unknown>
}

export interface PortalTravelOutcome extends WorldActionOutcome {
  readonly destinationZoneId?: ZoneId
}

export function traversePortal(
  world: WorldSlice,
  portal: ZonePortalDef,
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  if (ctx.inBreakthroughArena) {
    return { ok: false, reason: 'in_breakthrough_arena' }
  }
  if (world.currentZoneId !== portal.zoneId) {
    return { ok: false, reason: 'wrong_source_zone' }
  }
  const dist = Math.hypot(world.position.x - portal.x, world.position.y - portal.y)
  if (dist > portal.radius) {
    return { ok: false, reason: 'out_of_portal_range' }
  }
  if (portal.requiredStoryFlag && !world.storyFlags[portal.requiredStoryFlag]) {
    return { ok: false, reason: 'story_flag_locked' }
  }

  world.currentZoneId = portal.targetZoneId
  world.position = { x: portal.targetSpawn.x, y: portal.targetSpawn.y }
  if (!world.unlockedZoneIds.includes(portal.targetZoneId)) {
    world.unlockedZoneIds.push(portal.targetZoneId)
  }
  return { ok: true, destinationZoneId: portal.targetZoneId }
}

export function unlockNearbyRelayStations(
  world: WorldSlice,
  zone: WorldZoneDef,
  triggerRadiusPx = DEFAULT_RELAY_UNLOCK_RADIUS_PX,
): readonly string[] {
  if (world.currentZoneId !== zone.id) return []
  const newlyUnlocked: string[] = []
  for (const relay of zone.relayStations) {
    if (world.unlockedRelayStationIds.includes(relay.id)) continue
    const dist = Math.hypot(
      world.position.x - relay.position.x,
      world.position.y - relay.position.y,
    )
    if (dist <= triggerRadiusPx) {
      world.unlockedRelayStationIds.push(relay.id)
      newlyUnlocked.push(relay.id)
    }
  }
  return newlyUnlocked
}

export function fastTravelToRelay(
  world: WorldSlice,
  targetRelayId: string,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  if (ctx.inBreakthroughArena) {
    return { ok: false, reason: 'in_breakthrough_arena' }
  }
  if (!world.unlockedRelayStationIds.includes(targetRelayId)) {
    return { ok: false, reason: 'relay_not_unlocked' }
  }

  let matchedZone: WorldZoneDef | undefined
  let matchedRelay: WorldZoneDef['relayStations'][number] | undefined
  for (const z of zones) {
    const found = z.relayStations.find((r) => r.id === targetRelayId)
    if (found) {
      matchedZone = z
      matchedRelay = found
      break
    }
  }
  if (!matchedZone || !matchedRelay) {
    return { ok: false, reason: 'unknown_relay' }
  }

  if (ctx.satKhi > 0) {
    const exempt = ctx.pkComplianceHook?.isRelayExemptFromRedName?.(ctx.sectState ?? {}) === true
    if (!exempt) {
      return { ok: false, reason: 'red_name_relay_locked' }
    }
  }

  world.currentZoneId = matchedZone.id
  world.position = { x: matchedRelay.position.x, y: matchedRelay.position.y }
  if (!world.unlockedZoneIds.includes(matchedZone.id)) {
    world.unlockedZoneIds.push(matchedZone.id)
  }
  return { ok: true, destinationZoneId: matchedZone.id }
}
