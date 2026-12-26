// Pure QCBH world hotkey and nearest interactable resolution helpers for WorldViewport (Owner 19).
import type { WorldPoint } from '@/core/foundation/spatial25d'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import { decodeKyNgoEncounterTargetId } from '@/core/ky-ngo/KyNgoContracts'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { hasBoatHarbor, isZoneUnlockedByStoryFlags, resolveZoneBoatDockPoint } from '@/core/world/WorldTravelSystem'
import { getWorldZone } from '@/core/world/WorldZoneRegistry'
import type { ActiveWorldEncounterSpot } from '@/core/world/WorldScheduleSystem'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION } from '@/data/maps/duTienDaoZoneManifest'
import { getFishingDockById, getFishingDocksForZone } from '@/data/world/fishingDockCatalog'
import { getIncenseShrineById, getIncenseShrinesForZone } from '@/data/world/incenseShrineCatalog'
import type { M2DrawerId } from '@/stores/worldHudStore'

export type QcbhHotkeyTarget = M2DrawerId | 'map'

const QCBH_HOTKEY_MAP: Readonly<Record<string, QcbhHotkeyTarget>> = {
  KeyC: 'progression',
  KeyN: 'body',
  KeyK: 'heart_methods',
  KeyB: 'equipment',
  KeyJ: 'jianghu_chronicle',
  KeyM: 'map',
}

export function resolveQcbhDrawerHotkey(code: string): QcbhHotkeyTarget | null {
  return QCBH_HOTKEY_MAP[code] ?? null
}

export interface GlobalHotkeyBlockState {
  readonly repeat: boolean
  readonly offlineReportOpen: boolean
  readonly confirmReturnTitleOpen: boolean
  readonly activeNpcDialogOpen: boolean
  readonly relayModalOpen: boolean
  readonly settingsDrawerOpen: boolean
  readonly poolPopoverOpen: boolean
  readonly activeIslandStationOpen: boolean
  readonly escortModalOpen: boolean
  readonly mountModalOpen: boolean
  readonly overworldFishingOpen?: boolean
  readonly kyNgoModalOpen?: boolean
}

export function isWorldGlobalHotkeyBlocked(state: GlobalHotkeyBlockState): boolean {
  return Boolean(
    state.repeat ||
      state.offlineReportOpen ||
      state.confirmReturnTitleOpen ||
      state.activeNpcDialogOpen ||
      state.relayModalOpen ||
      state.settingsDrawerOpen ||
      state.poolPopoverOpen ||
      state.activeIslandStationOpen ||
      state.escortModalOpen ||
      state.mountModalOpen ||
      state.overworldFishingOpen ||
      state.kyNgoModalOpen,
  )
}

export type NearestInteractableKind = 'npc' | 'relay' | 'portal' | 'boat' | 'islandSpot' | 'resourceNode' | 'encounterSpot' | 'incenseShrine' | 'fishingDock'

export interface ResolvedWorldInteractable {
  readonly kind: NearestInteractableKind
  readonly id: string
  readonly dist: number
}

export interface WorldResourceNodeCandidate {
  readonly nodeId: string
  readonly position: WorldPoint
  readonly interactRadiusPx: number
}

function considerCandidate(
  best: ResolvedWorldInteractable | null,
  playerPos: WorldPoint,
  pos: WorldPoint,
  maxRadiusPx: number,
  kind: NearestInteractableKind,
  id: string,
): ResolvedWorldInteractable | null {
  const dist = Math.hypot(pos.x - playerPos.x, pos.y - playerPos.y)
  if (dist > maxRadiusPx) return best
  if (!best || dist < best.dist) return { kind, id, dist }
  return best
}

function resolveBoatDockCandidate(
  zone: WorldZoneDef,
): { readonly id: string; readonly position: WorldPoint; readonly radiusPx: number } | null {
  if (zone.id === 'tieu_vien_gia_vien') {
    return { id: 'du_tien_dao_boat_dock', position: DU_TIEN_DAO_BOAT_DOCK_POSITION, radiusPx: 140 }
  }
  if (zone.id === 'town_gia_hung') {
    const boatPortal = zone.portals.find((p) => p.portalVisualStyle === 'boat' && !p.requiredStoryFlag)
    const pos = boatPortal ? { x: boatPortal.x, y: boatPortal.y } : { x: 2208, y: 1460 }
    return { id: 'gia_hung_boat_dock', position: pos, radiusPx: 130 }
  }
  if (zone.id === 'sect_dao_hoa_dao') {
    const boatPortal = zone.portals.find((p) => p.portalVisualStyle === 'boat' && !p.requiredStoryFlag)
    const pos = boatPortal ? { x: boatPortal.x, y: boatPortal.y } : { x: 955, y: 1728 }
    return { id: 'dao_hoa_dao_boat_dock', position: pos, radiusPx: 130 }
  }
  if (zone.id === 'dao_hiep_khach') {
    const boatPortal = zone.portals.find((p) => p.portalVisualStyle === 'boat' && !p.requiredStoryFlag)
    const pos = boatPortal ? { x: boatPortal.x, y: boatPortal.y } : { x: 2898, y: 2430 }
    return { id: 'dao_hiep_khach_boat_dock', position: pos, radiusPx: 130 }
  }
  return null
}

export function resolveNearestWorldInteractable(input: {
  readonly playerPos: WorldPoint
  readonly zone: WorldZoneDef | null
  readonly resourceNodes?: readonly WorldResourceNodeCandidate[]
  readonly encounterSpots?: readonly ActiveWorldEncounterSpot[]
  readonly storyFlags?: Readonly<Record<string, boolean>>
}): ResolvedWorldInteractable | null {
  const { playerPos, zone, resourceNodes, encounterSpots, storyFlags } = input
  if (!zone) return null
  let best: ResolvedWorldInteractable | null = null
  for (const npc of zone.npcPlacements ?? []) {
    best = considerCandidate(best, playerPos, npc.position, Math.min(180, Math.max(120, npc.interactRadiusPx)), 'npc', npc.npcId)
  }
  for (const relay of zone.relayStations) {
    best = considerCandidate(best, playerPos, relay.position, 180, 'relay', relay.id)
  }
  const boatDockCandidate = resolveBoatDockCandidate(zone)
  for (const portal of zone.portals) {
    if (boatDockCandidate && portal.portalVisualStyle === 'boat' && !portal.requiredStoryFlag) continue
    if (portal.requiredStoryFlag && !storyFlags?.[portal.requiredStoryFlag]) continue
    const targetZone = getWorldZone(portal.targetZoneId)
    if (targetZone && !isZoneUnlockedByStoryFlags(targetZone, storyFlags)) continue
    best = considerCandidate(best, playerPos, { x: portal.x, y: portal.y }, Math.min(180, Math.max(96, portal.radius)), 'portal', portal.id)
  }
  for (const spot of zone.islandSpots ?? []) {
    best = considerCandidate(best, playerPos, spot.position, Math.min(180, Math.max(100, spot.interactRadiusPx)), 'islandSpot', spot.spotId)
  }
  for (const node of resourceNodes ?? []) {
    best = considerCandidate(best, playerPos, node.position, Math.min(180, Math.max(100, node.interactRadiusPx)), 'resourceNode', node.nodeId)
  }
  for (const spot of encounterSpots ?? []) {
    best = considerCandidate(best, playerPos, spot.position, Math.min(180, Math.max(110, spot.interactRadiusPx)), 'encounterSpot', spot.encounterId)
  }
  for (const shrine of getIncenseShrinesForZone(zone.id)) {
    best = considerCandidate(best, playerPos, shrine.position, Math.min(180, Math.max(120, shrine.interactRadiusPx)), 'incenseShrine', shrine.shrineId)
  }
  for (const dock of getFishingDocksForZone(zone.id)) {
    best = considerCandidate(best, playerPos, dock.position, Math.min(180, Math.max(120, dock.interactRadiusPx)), 'fishingDock', dock.dockId)
  }
  if (boatDockCandidate) {
    best = considerCandidate(best, playerPos, boatDockCandidate.position, boatDockCandidate.radiusPx, 'boat', boatDockCandidate.id)
  }
  return best
}

export function resolveDefaultGuidingPoint(
  zone: WorldZoneDef | null,
  playerPos: WorldPoint,
  storyFlags?: Readonly<Record<string, boolean>>,
): { readonly zoneId: string | null; readonly point: WorldPoint | null } {
  if (!zone) return { zoneId: null, point: null }
  let nearestPortalDist = Number.POSITIVE_INFINITY
  let bestPortal: { readonly targetZoneId: string; readonly point: WorldPoint } | null = null
  for (const p of zone.portals) {
    if (p.requiredStoryFlag && !storyFlags?.[p.requiredStoryFlag]) continue
    const targetZone = getWorldZone(p.targetZoneId)
    if (targetZone && !isZoneUnlockedByStoryFlags(targetZone, storyFlags)) continue
    const d = Math.hypot(p.x - playerPos.x, p.y - playerPos.y)
    if (d < nearestPortalDist) {
      nearestPortalDist = d
      bestPortal = { targetZoneId: p.targetZoneId, point: { x: p.x, y: p.y } }
    }
  }
  if (bestPortal) return { zoneId: bestPortal.targetZoneId, point: bestPortal.point }
  const firstRelay = zone.relayStations[0]
  return firstRelay ? { zoneId: null, point: { ...firstRelay.position } } : { zoneId: null, point: null }
}


function resolveSameZoneGuidingPoint(
  coord: SessionCoordinator,
  curZone: WorldZoneDef,
  targetZoneId: string,
  targetNpcId: string | null,
  explicitPoint: WorldPoint | null,
): WorldPoint | null {
  if (explicitPoint) return { x: explicitPoint.x, y: explicitPoint.y }
  if (targetNpcId) {
    const npc = curZone.npcPlacements?.find((n) => n.npcId === targetNpcId)
    return npc ? { x: npc.position.x, y: npc.position.y } : null
  }
  const kySpawn = coord.getKyNgoSnapshot().activeSpawn
  return kySpawn && kySpawn.zoneId === targetZoneId ? { x: kySpawn.position.x, y: kySpawn.position.y } : null
}

function resolveRouteHopPoint(curZone: WorldZoneDef, nextPortalId: string | null, directRelayId: string | null): WorldPoint | null {
  if (nextPortalId) {
    const portal = curZone.portals.find((p) => p.id === nextPortalId)
    if (portal) return { x: portal.x, y: portal.y }
    if (hasBoatHarbor(curZone.id)) return resolveZoneBoatDockPoint(curZone)
  }
  if (directRelayId && curZone.relayStations[0]) {
    return { x: curZone.relayStations[0].position.x, y: curZone.relayStations[0].position.y }
  }
  return null
}

export function resolveCrossZoneGuidingPoint(input: {
  readonly coord: SessionCoordinator
  readonly targetZoneId: string
  readonly targetNpcId?: string | null
  readonly explicitPoint?: WorldPoint | null
}): WorldPoint | null {
  const { coord, targetZoneId, targetNpcId = null, explicitPoint = null } = input
  const snap = coord.getSnapshot()
  const curZone = coord.getResolvedWorldZone(snap.zoneId)
  if (!curZone) return null
  if (snap.zoneId === targetZoneId) {
    return resolveSameZoneGuidingPoint(coord, curZone, targetZoneId, targetNpcId, explicitPoint)
  }
  const route = coord.getZoneGuidanceRoute(targetZoneId)
  if (!route.found) return null
  const hop = resolveRouteHopPoint(curZone, route.nextPortalId, route.directRelayId)
  if (hop) return hop
  return resolveDefaultGuidingPoint(curZone, { x: snap.player.x, y: snap.player.y }, coord.getDetachedSlices().world.storyFlags).point
}

export interface WorldResourceNodeLabel {
  readonly nodeId: string
  readonly nameKey: string
}

function resolveEncounterSpotLabel(
  id: string,
  translate: (key: string) => string,
  hasKey: (key: string) => boolean,
  encounterEngaged = false,
): string {
  if (!encounterEngaged) {
    if (hasKey('kyNgo.ui.veiledEncounterE')) return translate('kyNgo.ui.veiledEncounterE')
    return hasKey('hud.combatV3.interactKinds.encounterSpot')
      ? translate('hud.combatV3.interactKinds.encounterSpot')
      : 'kyNgo.ui.veiledEncounterE'
  }
  const kyNgoStepId = decodeKyNgoEncounterTargetId(id)
  if (kyNgoStepId) {
    const step = getKyNgoStepDef(kyNgoStepId)
    if (step && hasKey(step.titleKey)) return translate(step.titleKey)
  }
  const key = `quests.${id}.name`
  return hasKey(key) ? translate(key) : id
}

function translateKeyOrFallback(
  key: string | undefined,
  fallback: string,
  translate: (k: string) => string,
  hasKey: (k: string) => boolean,
): string {
  return key && hasKey(key) ? translate(key) : fallback
}

export function resolveWorldInteractLabel(input: {
  readonly kind: string
  readonly id: string
  readonly zone: WorldZoneDef | null
  readonly resourceNodes?: readonly WorldResourceNodeLabel[]
  readonly encounterEngaged?: boolean
  readonly translate: (key: string) => string
  readonly hasKey: (key: string) => boolean
}): string {
  const { kind, id, zone, resourceNodes, encounterEngaged, translate, hasKey } = input
  if (!zone) return id
  if (kind === 'npc') {
    const npc = zone.npcPlacements?.find((n) => n.npcId === id)
    return translateKeyOrFallback(npc?.nameKey, id, translate, hasKey)
  }
  if (kind === 'relay') {
    const relay = zone.relayStations.find((r) => r.id === id)
    return translateKeyOrFallback(relay?.label, relay?.label ?? id, translate, hasKey)
  }
  if (kind === 'portal') {
    const portal = zone.portals.find((p) => p.id === id)
    return translateKeyOrFallback(portal?.label, portal?.label ?? id, translate, hasKey)
  }
  if (kind === 'boat') {
    if (hasKey('relay.boatDockInteractE')) return translate('relay.boatDockInteractE')
    if (hasKey('hud.combatV3.interactKinds.boat')) return translate('hud.combatV3.interactKinds.boat')
    return translateKeyOrFallback('relay.boatTitle', id, translate, hasKey)
  }
  if (kind === 'incenseShrine' || kind === 'fishingDock') {
    const nameKey = kind === 'incenseShrine' ? getIncenseShrineById(id)?.nameKey : getFishingDockById(id)?.nameKey
    return translateKeyOrFallback(nameKey, id, translate, hasKey)
  }
  if (kind === 'islandSpot') {
    return translateKeyOrFallback(`homestead.spots.${id}`, id, translate, hasKey)
  }
  if (kind === 'resourceNode') {
    const node = resourceNodes?.find((n) => n.nodeId === id)
    return translateKeyOrFallback(node?.nameKey, id, translate, hasKey)
  }
  if (kind === 'encounterSpot') {
    return resolveEncounterSpotLabel(id, translate, hasKey, Boolean(encounterEngaged))
  }
  return id
}

export function computeTopBannerOffsetPx(hasServerBanner: boolean, hasWindBanner: boolean): number {
  const count = (hasServerBanner ? 1 : 0) + (hasWindBanner ? 1 : 0)
  if (count >= 2) return 138
  if (count === 1) return 92
  return 52
}
