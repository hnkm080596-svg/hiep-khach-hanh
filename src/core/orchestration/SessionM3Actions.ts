import type { SectQuestDef } from '../sect/SectQuestContracts'
// Authoritative M3 World Travel, NPC Interaction, and Martial Sect action handlers.
// Keeps SessionCoordinator thin (< 400 LOC) with 0 concrete sectId branches (Rule A13).

import {
  DEFAULT_PRODUCTION_ZONE_ENTRIES,
  getWorldZoneOrM3Catalog,
  listAllTravelZones,
} from '../../data/world/giaHungTownCatalog'
import { findZoneRoute, type ZoneRouteGuidance } from '../world/WorldZoneGraph'
import type { SaveV1SlicesBundle, WorldSlice } from '../contracts/saveSlices'
import { getWorldZone, registerProductionZone } from '../world/WorldZoneRegistry'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import type { SectActionOutcome, SectCombatGaugeSnapshot, SectSlice } from '../contracts/sect'
import type { ElementType } from '../foundation/element'
import type { ZoneId } from '../foundation/ids'
import type { GameKernel } from '../kernel/GameKernel'
import { isTravelBlockedByPveConvoy } from '../homestead/HomesteadSystem'
import { interactWithZoneNpc, type NpcInteractionOutcome } from '../npc/NpcInteractionAuthority'
import type {
  SectAlignment,
  SectAvailability,
  SectModuleContentCatalog,
  SectRankDuty,
  SectV3ScrollCodexEntry,
} from '../sect/MartialSectKit'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { claimSectAutoDuty, ensureSectDutyBoardSynced } from '../sect/sectAutoDutyBoard'
import { resolveFinalUnitCost } from '../equipment/MerchantPricing'
import {
  addSectContribution,
  advanceSectEntryTrial,
  betraySect,
  changeSectKillingIntent,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  evaluateEquippedPassiveWeights,
  isSectRelayExemptFromRedName,
  leaveSectLawfully,
  performActiveSectDuty,
  promoteSectRank,
} from '../sect/MartialSectSystem'
import type { WorldZoneDef } from '../world/WorldMapContract'
import {
  fastTravelToRelay,
  teleportToZone,
  teleportViaBoat,
  traversePortal,
  unlockNearbyRelayStations,
  validateFastTravelToRelay,
  validateTeleportToZone,
  validateTeleportViaBoat,
  validateTraversePortal,
  type PortalTravelOutcome,
  type TravelAuthorityContext,
} from '../world/WorldTravelSystem'
import { purgeActiveSectQuestsOnExit } from '../quest/WuxiaQuestSystem'
import { ensureM2SlicesPresent } from './SessionM2Actions'

export type { PortalTravelOutcome }

export type SectActionCommand =
  | { readonly kind: 'add_contribution'; readonly delta: number }
  | { readonly kind: 'promote_rank' }
  | { readonly kind: 'leave_lawfully' }
  | { readonly kind: 'betray_sect'; readonly reason?: 'voluntary' | 'expelled' }
  | { readonly kind: 'adjust_sat_khi'; readonly delta: number }
  | { readonly kind: 'claim_auto_duty'; readonly dutyKey: string }
  | { readonly kind: 'duty'; readonly dutyId: string; readonly params?: Record<string, unknown> }

interface SectSummaryMeta {
  readonly sectId: string
  readonly sectElement: ElementType
  readonly alignment: SectAlignment
  readonly availability: SectAvailability
  readonly hubZoneId: ZoneId
  readonly trialQuestIds: readonly string[]
  readonly ranksAndDuties: readonly SectRankDuty[]
  readonly v3CodexScrolls: readonly SectV3ScrollCodexEntry[]
  readonly sectQuests?: readonly SectQuestDef[]
  readonly entryQuestRequired?: boolean
  readonly content?: SectModuleContentCatalog
}

export interface SectUiSnapshot {
  readonly sect: SectSlice
  readonly gauge: SectCombatGaugeSnapshot
  readonly equippedPassiveWeight: number
  readonly redNameRelayExempt: boolean
  readonly availableSects: readonly SectSummaryMeta[]
}

export function ensureDefaultWorldZonesRegistered(): void {
  for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
    if (!getWorldZone(entry.id)) {
      registerProductionZone(entry.zoneDef, entry.groundManifest)
    }
  }
}

export function execGetZoneGuidanceRoute(
  slices: SaveV1SlicesBundle,
  targetZoneId: ZoneId,
  sectRegistry?: MartialSectRegistry,
): ZoneRouteGuidance {
  const activeConvoy = Boolean(
    slices.multiplayer?.activeConvoy ||
      (slices.sixArtsHomestead && isTravelBlockedByPveConvoy(slices.sixArtsHomestead)),
  )
  const satKhi = slices.sect?.satKhi ?? 0
  const redNameBlocked =
    satKhi > 0 &&
    !(slices.sect && sectRegistry && isSectRelayExemptFromRedName(slices.sect, sectRegistry))
  return findZoneRoute({
    fromZoneId: slices.world.currentZoneId,
    targetZoneId,
    zones: listAllTravelZones(),
    unlockedRelayStationIds: slices.world.unlockedRelayStationIds,
    storyFlags: slices.world.storyFlags,
    relayBlocked: activeConvoy || redNameBlocked,
  })
}

export function ensureSectSlicePresent(slices: SaveV1SlicesBundle): SectSlice {
  if (!slices.sect) slices.sect = createDefaultSectSlice()
  return slices.sect
}

export function getResolvedZoneDef(zoneId: ZoneId): WorldZoneDef | undefined {
  return getWorldZoneOrM3Catalog(zoneId)
}

export function listResolvedTravelZones(): readonly WorldZoneDef[] {
  return listAllTravelZones()
}

export function execStepWorldRelayUnlocks(world: WorldSlice, zone: WorldZoneDef): readonly string[] {
  const newlyUnlocked = [...unlockNearbyRelayStations(world, zone)]
  if (
    world.currentZoneId === 'town_gia_hung' &&
    zone.id === 'town_gia_hung' &&
    !world.unlockedRelayStationIds.includes('relay_town_gia_hung')
  ) {
    world.unlockedRelayStationIds.push('relay_town_gia_hung')
    newlyUnlocked.push('relay_town_gia_hung')
  }
  return newlyUnlocked
}

function buildReadonlyTravelContext(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
): TravelAuthorityContext {
  const sect = slices.sect
  const activeSectId = sect?.activeSectId ?? null
  const mod = sectRegistry.get(activeSectId)
  const activePveConvoy = Boolean(
    slices.sixArtsHomestead && isTravelBlockedByPveConvoy(slices.sixArtsHomestead),
  )
  return {
    activePveConvoy,
    satKhi: sect?.satKhi ?? 0,
    pkComplianceHook: mod?.ports.pkComplianceHook,
    sectState: activeSectId ? (sect?.sectStateById[activeSectId] ?? {}) : {},
  }
}

function buildTravelContext(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
): TravelAuthorityContext {
  ensureSectSlicePresent(slices)
  return buildReadonlyTravelContext(slices, sectRegistry)
}

function resolveRelayIdForTravel(
  targetRelayOrZoneId: string,
  unlockedRelayIds: readonly string[],
  zones: readonly WorldZoneDef[],
): string {
  for (const z of zones) {
    if (z.relayStations.some((r) => r.id === targetRelayOrZoneId)) return targetRelayOrZoneId
  }
  const byZone = zones.find((z) => z.id === targetRelayOrZoneId)
  if (!byZone) return targetRelayOrZoneId
  const unlocked = byZone.relayStations.find((r) => unlockedRelayIds.includes(r.id))
  return unlocked?.id ?? byZone.relayStations[0]?.id ?? targetRelayOrZoneId
}

export function execCanTraverseWorldPortal(
  slices: SaveV1SlicesBundle,
  portalId: string,
  sectRegistry: MartialSectRegistry,
  inCombat: boolean,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (inCombat) return { ok: false, reason: 'locked_in_combat' }
  const zone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  const portal = zone?.portals.find((p) => p.id === portalId)
  if (!portal) return { ok: false, reason: 'portal_not_found' }
  const targetZone = getWorldZoneOrM3Catalog(portal.targetZoneId)
  return validateTraversePortal(slices.world, portal, buildReadonlyTravelContext(slices, sectRegistry), targetZone)
}

export function execCanFastTravelRelay(
  slices: SaveV1SlicesBundle,
  targetRelayOrZoneId: string,
  sectRegistry: MartialSectRegistry,
  inCombat: boolean,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (inCombat) return { ok: false, reason: 'locked_in_combat' }
  if (slices.multiplayer?.activeConvoy) return { ok: false, reason: 'convoy_blocks_fast_travel' }
  const zones = listAllTravelZones()
  const resolvedRelayId = resolveRelayIdForTravel(targetRelayOrZoneId, slices.world.unlockedRelayStationIds, zones)
  return validateFastTravelToRelay(slices.world, resolvedRelayId, zones, buildReadonlyTravelContext(slices, sectRegistry))
}

export function execCanTeleportViaBoat(
  slices: SaveV1SlicesBundle,
  targetZoneId: ZoneId,
  sectRegistry: MartialSectRegistry,
  inCombat: boolean,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (inCombat) return { ok: false, reason: 'locked_in_combat' }
  if (slices.multiplayer?.activeConvoy) return { ok: false, reason: 'convoy_blocks_fast_travel' }
  return validateTeleportViaBoat(slices.world, targetZoneId, listAllTravelZones(), buildReadonlyTravelContext(slices, sectRegistry))
}

export function execCanTeleportToZone(
  slices: Readonly<SaveV1SlicesBundle>,
  targetZoneId: ZoneId,
  sectRegistry: MartialSectRegistry,
  inCombat: boolean,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (inCombat) return { ok: false, reason: 'locked_in_combat' }
  if (slices.multiplayer?.activeConvoy) return { ok: false, reason: 'convoy_blocks_fast_travel' }
  return validateTeleportToZone(slices.world, targetZoneId, listAllTravelZones(), buildReadonlyTravelContext(slices, sectRegistry))
}

export function execPrepareCrossZoneRespawn(
  slices: SaveV1SlicesBundle,
  targetZoneId: ZoneId,
): PortalTravelOutcome {
  const targetZone = getWorldZoneOrM3Catalog(targetZoneId)
  if (!targetZone) return { ok: false, reason: 'unknown_destination' }
  slices.world.currentZoneId = targetZone.id
  slices.world.position = { x: targetZone.safeSpawn.x, y: targetZone.safeSpawn.y }
  if (!slices.world.unlockedZoneIds.includes(targetZone.id)) {
    slices.world.unlockedZoneIds.push(targetZone.id)
  }
  slices.combat.lastHpRatio = 0.3
  slices.combat.lastMpRatio = 0.3
  slices.player.isCultivatingChuThien = false
  return { ok: true, destinationZoneId: targetZone.id }
}

export function execTraverseWorldPortal(
  slices: SaveV1SlicesBundle,
  portalId: string,
  sectRegistry: MartialSectRegistry,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  const zone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  const portal = zone?.portals.find((p) => p.id === portalId)
  if (!portal) return { ok: false, reason: 'portal_not_found' }
  const targetZone = getWorldZoneOrM3Catalog(portal.targetZoneId)
  return traversePortal(slices.world, portal, buildTravelContext(slices, sectRegistry), targetZone)
}

export function execFastTravelRelay(
  slices: SaveV1SlicesBundle,
  targetRelayId: string,
  sectRegistry: MartialSectRegistry,
  _kernel?: GameKernel,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (slices.multiplayer?.activeConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  const zones = listAllTravelZones()
  const resolvedRelayId = resolveRelayIdForTravel(targetRelayId, slices.world.unlockedRelayStationIds, zones)
  return fastTravelToRelay(
    slices.world,
    resolvedRelayId,
    zones,
    buildTravelContext(slices, sectRegistry),
  )
}

export function execTeleportViaBoat(
  slices: SaveV1SlicesBundle,
  targetZoneId: ZoneId,
  sectRegistry: MartialSectRegistry,
  _kernel?: GameKernel,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (slices.multiplayer?.activeConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  return teleportViaBoat(
    slices.world,
    targetZoneId,
    listAllTravelZones(),
    buildTravelContext(slices, sectRegistry),
  )
}

export function execTeleportToZone(
  slices: SaveV1SlicesBundle,
  targetZoneId: ZoneId,
  sectRegistry: MartialSectRegistry,
): PortalTravelOutcome {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return { ok: false, reason: 'in_dungeon_instance' }
  if (slices.multiplayer?.activeConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  return teleportToZone(
    slices.world,
    targetZoneId,
    listAllTravelZones(),
    buildTravelContext(slices, sectRegistry),
  )
}

export function execInteractWorldNpc(
  slices: SaveV1SlicesBundle,
  npcId: string,
  sectRegistry: MartialSectRegistry,
): NpcInteractionOutcome {
  const zone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  if (!zone) return { ok: false, reason: 'npc_not_found' }
  const sect = ensureSectSlicePresent(slices)
  const mod = sectRegistry.get(sect.activeSectId)
  return interactWithZoneNpc(slices.world, zone, npcId, {
    satKhi: sect.satKhi,
    activeSectId: sect.activeSectId,
    merchantPriceHook: mod?.ports.merchantPriceHook,
    sectState: sect.activeSectId ? (sect.sectStateById[sect.activeSectId] ?? {}) : {},
  })
}

export function execGetSectStateSnapshot(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  nowMs = 0,
  activePassiveIds?: readonly string[],
): SectUiSnapshot {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  if (sect.activeSectId) ensureSectDutyBoardSynced(sect, nowMs)
  const availableSects: SectSummaryMeta[] = sectRegistry
    .listRegisteredIds()
    .map((id) => sectRegistry.get(id))
    .filter((mod): mod is NonNullable<typeof mod> => mod !== undefined)
    .map((mod) => ({
      sectId: mod.identity.sectId,
      sectElement: mod.identity.sectElement,
      alignment: mod.identity.alignment,
      availability: mod.identity.availability ?? 'live',
      hubZoneId: mod.identity.hubZoneId,
      trialQuestIds: [...mod.entryTrial.trialQuestIds],
      ranksAndDuties: [...mod.ranksAndDuties],
      v3CodexScrolls: [...(mod.heartMethods.v3CodexScrolls ?? [])],
      ...(mod.sectQuests ? { sectQuests: [...mod.sectQuests] } : {}),
      entryQuestRequired: Boolean(mod.sectQuests?.some((q) => q.pillar === 'entry' && !slices.wuxiaContent?.questReceipts[q.questId]) &&
        !sect.sectStateById[mod.identity.sectId]?.lawfulExitCleared),
      ...(mod.content ? { content: mod.content } : {}),
    }))

  return {
    sect: structuredClone(sect),
    gauge: evaluateActiveSectCombatGauge(sect, progression, sectRegistry, activePassiveIds, nowMs),
    equippedPassiveWeight: evaluateEquippedPassiveWeights(sect, progression, sectRegistry, activePassiveIds),
    redNameRelayExempt: isSectRelayExemptFromRedName(sect, sectRegistry),
    availableSects,
  }
}

export function execAdvanceSectTrial(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  sectId: string,
  steps = 1,
  branch?: string,
): SectActionOutcome {
  const sect = ensureSectSlicePresent(slices)
  return advanceSectEntryTrial(sect, sectRegistry, sectId, steps, branch)
}

export function execEnrollSect(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  sectId: string,
  nowMs: number,
  branch?: string,
  starterCombatKitId?: string,
): SectActionOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const mod = sectRegistry.get(sectId)
  const entryQuests = mod?.sectQuests?.filter((q) => q.pillar === 'entry') ?? []
  // A lawful returning member (including legacy saves) keeps their old right to rejoin.
  // Fresh recruitment must pass the registered entry chain, not the old direct button.
  if (entryQuests.length && mod?.identity.availability !== 'locked_coming_soon' && !sect.activeSectId &&
      slices.world.currentZoneId === mod?.identity.hubZoneId &&
      !new Set(sect.betrayalRecords.map((b) => b.sectId)).has(sectId) &&
      !sect.sectStateById[sectId]?.lawfulExitCleared &&
      !entryQuests.every((q) => slices.wuxiaContent?.questReceipts[q.questId])) {
    return { ok: false, reason: 'entry_quest_required' }
  }
  const outcome = enrollIntoSect({
    playerSlice: slices.player,
    progressionSlice: progression,
    combatSlice: slices.combat,
    sectSlice: sect,
    registry: sectRegistry,
    sectId,
    nowMs,
    currentZoneId: slices.world.currentZoneId,
    branch,
    starterCombatKitId,
  })
  if (outcome.ok) {
    ensureSectDutyBoardSynced(sect, nowMs)
  }
  return outcome
}

export function execPerformSectAction(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  cmd: SectActionCommand,
  nowMs: number,
  ownedV3ScrollIds?: readonly string[],
  activePassiveIds?: readonly string[],
  availableActivityEnergy?: number,
): SectActionOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  if (cmd.kind === 'add_contribution') return addSectContribution(sect, cmd.delta)
  if (cmd.kind === 'promote_rank') return promoteSectRank(sect, sectRegistry, slices.player.realmId)
  if (cmd.kind === 'claim_auto_duty') {
    const claimed = claimSectAutoDuty(sect, cmd.dutyKey, nowMs, sectRegistry)
    if (!claimed.ok) return { ok: false, reason: claimed.reason }
    return {
      ok: true,
      sectId: sect.activeSectId,
      rankId: sect.rankId,
      contribution: sect.contribution,
      gauge: evaluateActiveSectCombatGauge(sect, progression, sectRegistry, activePassiveIds, nowMs),
    }
  }
  if (cmd.kind === 'leave_lawfully') {
    const prevSectId = sect.activeSectId
    const res = leaveSectLawfully({
      playerSlice: slices.player,
      progressionSlice: progression,
      combatSlice: slices.combat,
      sectSlice: sect,
      registry: sectRegistry,
    })
    if (res.ok) purgeActiveSectQuestsOnExit(slices.wuxiaContent, prevSectId, sectRegistry)
    return res
  }
  if (cmd.kind === 'betray_sect') {
    const prevSectId = sect.activeSectId
    const res = betraySect({
      playerSlice: slices.player,
      progressionSlice: progression,
      combatSlice: slices.combat,
      sectSlice: sect,
      registry: sectRegistry,
      nowMs,
      reason: cmd.reason ?? 'voluntary',
    })
    if (res.ok) purgeActiveSectQuestsOnExit(slices.wuxiaContent, prevSectId, sectRegistry)
    return res
  }
  if (cmd.kind === 'adjust_sat_khi') {
    const nextSatKhi = changeSectKillingIntent(sect, sectRegistry, cmd.delta)
    return { ok: true, sectId: sect.activeSectId, contribution: nextSatKhi }
  }
  return performActiveSectDuty({
    dutyId: cmd.dutyId,
    params: cmd.params ?? {},
    playerSlice: slices.player,
    progressionSlice: progression,
    sectSlice: sect,
    registry: sectRegistry,
    wallNowMs: nowMs,
    ...(availableActivityEnergy !== undefined ? { availableActivityEnergy } : {}),
    ownedV3ScrollIds: ownedV3ScrollIds ?? slices.xinfaV3?.ownedScrollIds,
    activePassiveIds,
  })
}

export function execEvaluateSectMerchantPrice(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  itemId: string,
  baseSilver: number,
): number {
  ensureSectSlicePresent(slices)
  const zoneTaxExempt =
    getResolvedZoneDef(slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
  return resolveFinalUnitCost({
    slices,
    entryId: itemId,
    baseSilver,
    sectRegistry,
    zoneTaxExempt,
  }).finalPrice
}
