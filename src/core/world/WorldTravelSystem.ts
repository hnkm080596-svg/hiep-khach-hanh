// Authoritative multi-zone portal traversal and WWM relay station unlock / fast travel.
// Enforces red-name (satKhi > 0) lock via pkComplianceHook and active PvE convoy restrictions.

import type { WorldSlice } from '../contracts/saveSlices'
import type { PortalId, ZoneId } from '../foundation/ids'
import type { SectPkComplianceHook } from '../sect/MartialSectKit'
import type { WorldActionOutcome, WorldZoneDef, ZonePortalDef } from './WorldMapContract'
import { isZonePointBlocked } from './WorldMovementSystem'

const DEFAULT_RELAY_UNLOCK_RADIUS_PX = 110
const DU_TIEN_DAO_DOCK_CANDIDATE = { x: 757, y: 1787 } as const

export const BOAT_HARBOR_ZONE_IDS: readonly ZoneId[] = [
  'tieu_vien_gia_vien',
  'town_gia_hung',
  'sect_dao_hoa_dao',
  'dao_hiep_khach',
]

export const ISLAND_BOAT_ONLY_ZONE_IDS: readonly ZoneId[] = [
  'tieu_vien_gia_vien',
  'sect_dao_hoa_dao',
  'dao_hiep_khach',
]

const BOAT_HARBOR_ZONE_SET: ReadonlySet<ZoneId> = new Set(BOAT_HARBOR_ZONE_IDS)
const ISLAND_BOAT_ONLY_ZONE_SET: ReadonlySet<ZoneId> = new Set(ISLAND_BOAT_ONLY_ZONE_IDS)

export function hasBoatHarbor(zoneId: ZoneId): boolean {
  return BOAT_HARBOR_ZONE_SET.has(zoneId)
}

export function isIslandBoatOnlyZone(zoneId: ZoneId): boolean {
  return ISLAND_BOAT_ONLY_ZONE_SET.has(zoneId)
}

export function resolveSyntheticBoatDockMeta(
  fromZoneId: ZoneId,
  toZoneId: ZoneId,
): { readonly portalId: PortalId; readonly label: string } {
  if (fromZoneId === 'tieu_vien_gia_vien') {
    return { portalId: 'du_tien_dao_boat_dock', label: 'relay.stations.tieu_vien_gia_vien' }
  }
  if (fromZoneId === 'sect_dao_hoa_dao') {
    return { portalId: 'dao_hoa_dao_boat_dock', label: 'relay.stations.dao_hoa_bich_hai' }
  }
  if (fromZoneId === 'dao_hiep_khach') {
    return { portalId: 'dao_hiep_khach_boat_dock', label: 'relay.stations.dao_hiep_khach' }
  }
  return { portalId: `boat_harbor_${fromZoneId}_to_${toZoneId}`, label: 'relay.boatTitle' }
}

const BOAT_TRAVEL_FEE_SILVER = 0

export function resolveBoatTravelFeeSilver(_targetZoneId?: ZoneId): number {
  return BOAT_TRAVEL_FEE_SILVER
}

export function resolveRelayTravelFeeSilver(
  _fromZoneId?: ZoneId,
  _destinationZone?: Pick<WorldZoneDef, 'id' | 'zoneTierIndex'>,
): number {
  return 0
}

export interface TravelAuthorityContext {
  readonly activePveConvoy?: boolean
  readonly satKhi: number
  readonly availableSilver?: number
  readonly pkComplianceHook?: SectPkComplianceHook
  readonly sectState?: Record<string, unknown>
}

export interface PortalTravelOutcome extends WorldActionOutcome {
  readonly destinationZoneId?: ZoneId
}

export function isZoneUnlockedByStoryFlags(
  zone: Pick<WorldZoneDef, 'unlockStoryFlag'>,
  storyFlags?: Readonly<Record<string, boolean>>,
): boolean {
  if (!zone.unlockStoryFlag) return true
  return storyFlags?.[zone.unlockStoryFlag] === true
}

export function validateTraversePortal(
  world: Readonly<WorldSlice>,
  portal: ZonePortalDef,
  ctx: TravelAuthorityContext,
  targetZone?: WorldZoneDef,
): PortalTravelOutcome {
  if (ctx.activePveConvoy) {
    return { ok: false, reason: 'convoy_blocks_travel' }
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
  if (targetZone && !isZoneUnlockedByStoryFlags(targetZone, world.storyFlags)) {
    return { ok: false, reason: 'zone_story_flag_locked' }
  }
  return { ok: true, destinationZoneId: portal.targetZoneId }
}

export function traversePortal(
  world: WorldSlice,
  portal: ZonePortalDef,
  ctx: TravelAuthorityContext,
  targetZone?: WorldZoneDef,
): PortalTravelOutcome {
  const check = validateTraversePortal(world, portal, ctx, targetZone)
  if (!check.ok) return check

  world.currentZoneId = portal.targetZoneId
  world.position = { x: portal.targetSpawn.x, y: portal.targetSpawn.y }
  if (!world.unlockedZoneIds.includes(portal.targetZoneId)) {
    world.unlockedZoneIds.push(portal.targetZoneId)
  }
  if (portal.targetZoneId === 'town_gia_hung' && !world.unlockedRelayStationIds.includes('relay_town_gia_hung')) {
    world.unlockedRelayStationIds.push('relay_town_gia_hung')
  }
  return check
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

function findRelayInZones(
  targetRelayId: string,
  zones: readonly WorldZoneDef[],
): { readonly zone: WorldZoneDef; readonly relay: WorldZoneDef['relayStations'][number] } | null {
  for (const z of zones) {
    const found = z.relayStations.find((r) => r.id === targetRelayId)
    if (found) return { zone: z, relay: found }
  }
  return null
}

function isRedNameRelayBlocked(ctx: TravelAuthorityContext): boolean {
  if (ctx.satKhi <= 0) return false
  return ctx.pkComplianceHook?.isRelayExemptFromRedName?.(ctx.sectState ?? {}) !== true
}

export function validateFastTravelToRelay(
  world: Readonly<WorldSlice>,
  targetRelayId: string,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  if (ctx.activePveConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  if (!world.unlockedRelayStationIds.includes(targetRelayId)) {
    return { ok: false, reason: 'relay_not_unlocked' }
  }
  const match = findRelayInZones(targetRelayId, zones)
  if (!match) {
    return { ok: false, reason: 'unknown_relay' }
  }
  if (!isZoneUnlockedByStoryFlags(match.zone, world.storyFlags)) {
    return { ok: false, reason: 'zone_story_flag_locked' }
  }
  if (world.currentZoneId === match.zone.id) {
    return { ok: false, reason: 'already_in_zone' }
  }
  // Mainland horse relays cannot cross the sea to or from island boat-only zones.
  if (
    world.currentZoneId !== match.zone.id &&
    (isIslandBoatOnlyZone(world.currentZoneId) || isIslandBoatOnlyZone(match.zone.id))
  ) {
    return { ok: false, reason: 'island_requires_boat_travel' }
  }
  if (isRedNameRelayBlocked(ctx)) {
    return { ok: false, reason: 'red_name_relay_locked' }
  }
  return { ok: true, destinationZoneId: match.zone.id }
}

export function fastTravelToRelay(
  world: WorldSlice,
  targetRelayId: string,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  const check = validateFastTravelToRelay(world, targetRelayId, zones, ctx)
  if (!check.ok) return check
  const match = findRelayInZones(targetRelayId, zones)
  if (!match) return { ok: false, reason: 'unknown_relay' }

  world.currentZoneId = match.zone.id
  world.position = { x: match.relay.position.x, y: match.relay.position.y }
  if (!world.unlockedZoneIds.includes(match.zone.id)) {
    world.unlockedZoneIds.push(match.zone.id)
  }
  return check
}

export function validateTeleportViaBoat(
  world: Readonly<WorldSlice>,
  targetZoneId: ZoneId,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  if (ctx.activePveConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  if (isRedNameRelayBlocked(ctx)) {
    return { ok: false, reason: 'red_name_relay_locked' }
  }
  const matchedZone = zones.find((z) => z.id === targetZoneId)
  if (!matchedZone) {
    return { ok: false, reason: 'unknown_destination' }
  }
  if (!isZoneUnlockedByStoryFlags(matchedZone, world.storyFlags)) {
    return { ok: false, reason: 'zone_story_flag_locked' }
  }
  if (world.currentZoneId === matchedZone.id) {
    return { ok: false, reason: 'already_in_zone' }
  }
  if (!hasBoatHarbor(world.currentZoneId)) {
    return { ok: false, reason: 'no_boat_harbor_at_source' }
  }
  if (!hasBoatHarbor(targetZoneId)) {
    return { ok: false, reason: 'destination_has_no_boat_harbor' }
  }
  return { ok: true, destinationZoneId: matchedZone.id }
}

export function resolveZoneBoatDockPoint(zone: WorldZoneDef): { readonly x: number; readonly y: number } {
  if (zone.id === 'tieu_vien_gia_vien') {
    if (!isZonePointBlocked(zone, DU_TIEN_DAO_DOCK_CANDIDATE.x, DU_TIEN_DAO_DOCK_CANDIDATE.y, 14)) {
      return { x: DU_TIEN_DAO_DOCK_CANDIDATE.x, y: DU_TIEN_DAO_DOCK_CANDIDATE.y }
    }
    const fallback = zone.relayStations[0]?.position ?? zone.safeSpawn
    return { x: fallback.x, y: fallback.y }
  }
  const boatPortal = zone.portals.find((p) => p.portalVisualStyle === 'boat')
  if (boatPortal) {
    return { x: boatPortal.x, y: boatPortal.y }
  }
  if (zone.id === 'town_gia_hung') {
    return { x: 2208, y: 1460 }
  }
  const anchor = zone.relayStations[0]?.position ?? zone.safeSpawn
  return { x: anchor.x, y: anchor.y }
}

export function teleportViaBoat(
  world: WorldSlice,
  targetZoneId: ZoneId,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  const check = validateTeleportViaBoat(world, targetZoneId, zones, ctx)
  if (!check.ok) return check
  const matchedZone = zones.find((z) => z.id === targetZoneId)
  if (!matchedZone) return { ok: false, reason: 'unknown_destination' }

  const anchor = resolveZoneBoatDockPoint(matchedZone)
  world.currentZoneId = matchedZone.id
  world.position = { x: anchor.x, y: anchor.y }
  if (!world.unlockedZoneIds.includes(matchedZone.id)) {
    world.unlockedZoneIds.push(matchedZone.id)
  }
  if (matchedZone.id === 'town_gia_hung' && !world.unlockedRelayStationIds.includes('relay_town_gia_hung')) {
    world.unlockedRelayStationIds.push('relay_town_gia_hung')
  }
  return check
}

export function validateTeleportToZone(
  world: Readonly<WorldSlice>,
  targetZoneId: ZoneId,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  if (ctx.activePveConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  if (isRedNameRelayBlocked(ctx)) {
    return { ok: false, reason: 'red_name_relay_locked' }
  }
  const targetZone = zones.find((z) => z.id === targetZoneId)
  if (!targetZone) {
    return { ok: false, reason: 'unknown_zone' }
  }
  if (world.currentZoneId === targetZone.id) {
    return { ok: false, reason: 'already_in_zone' }
  }
  if (!isZoneUnlockedByStoryFlags(targetZone, world.storyFlags)) {
    return { ok: false, reason: 'zone_story_flag_locked' }
  }
  if (targetZone.id === 'dong_phu_vo_luong_son' && world.storyFlags.ky_ngo_7b_opened_cavern !== true) {
    return { ok: false, reason: 'zone_story_flag_locked' }
  }
  const crossesSea = isIslandBoatOnlyZone(world.currentZoneId) || isIslandBoatOnlyZone(targetZone.id)
  if (crossesSea && (!hasBoatHarbor(world.currentZoneId) || !hasBoatHarbor(targetZone.id))) {
    return { ok: false, reason: 'island_requires_boat_travel' }
  }
  const hasUnlockedRelayInZone = targetZone.relayStations.some((r) =>
    world.unlockedRelayStationIds.includes(r.id),
  )
  const storyOnlyZone = Boolean(targetZone.unlockStoryFlag) && targetZone.relayStations.length === 0
  if (
    !crossesSea &&
    !storyOnlyZone &&
    !targetZone.defaultUnlocked &&
    !world.unlockedZoneIds.includes(targetZone.id) &&
    !hasUnlockedRelayInZone
  ) {
    return { ok: false, reason: 'zone_not_unlocked' }
  }
  return { ok: true, destinationZoneId: targetZone.id }
}

export function teleportToZone(
  world: WorldSlice,
  targetZoneId: ZoneId,
  zones: readonly WorldZoneDef[],
  ctx: TravelAuthorityContext,
): PortalTravelOutcome {
  const check = validateTeleportToZone(world, targetZoneId, zones, ctx)
  if (!check.ok) return check
  const targetZone = zones.find((z) => z.id === targetZoneId)
  if (!targetZone) return { ok: false, reason: 'unknown_zone' }

  world.currentZoneId = targetZone.id
  world.position = { x: targetZone.safeSpawn.x, y: targetZone.safeSpawn.y }
  if (!world.unlockedZoneIds.includes(targetZone.id)) {
    world.unlockedZoneIds.push(targetZone.id)
  }
  return { ok: true, destinationZoneId: targetZone.id }
}
