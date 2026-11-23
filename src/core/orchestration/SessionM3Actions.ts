// Authoritative M3 World Travel, NPC Interaction, and Martial Sect action handlers.
// Keeps SessionCoordinator thin (< 400 LOC) with 0 concrete sectId branches (Rule A13).

import { PROFESSION_HEART_METHODS } from '../../data/heart-methods/heartMethodsCatalog'
import {
  DEFAULT_PRODUCTION_ZONE_ENTRIES,
  getWorldZoneOrM3Catalog,
  listAllTravelZones,
} from '../../data/world/giaHungTownCatalog'
import { findZoneRoute, type ZoneRouteGuidance } from '../world/WorldZoneGraph'
import type { SaveV1SlicesBundle, WorldSlice } from '../contracts/saveSlices'
import { getWorldZone, registerProductionZone } from '../world/WorldZoneRegistry'
import type { SectActionOutcome, SectCombatGaugeSnapshot, SectSlice } from '../contracts/sect'
import type { ElementType } from '../foundation/element'
import type { ZoneId } from '../foundation/ids'
import { unlockProfessionHeartMethod } from '../heart-method/HeartMethodSystem'
import { interactWithZoneNpc, type NpcInteractionOutcome } from '../npc/NpcInteractionAuthority'
import type { SectAlignment, SectModuleContentCatalog, SectRankDuty } from '../sect/MartialSectKit'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import {
  addSectContribution,
  adjustSectMerchantPrice,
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
  traversePortal,
  unlockNearbyRelayStations,
  type PortalTravelOutcome,
  type TravelAuthorityContext,
} from '../world/WorldTravelSystem'
import { ensureM2SlicesPresent } from './SessionM2Actions'

export type SectActionCommand =
  | { readonly kind: 'add_contribution'; readonly delta: number }
  | { readonly kind: 'promote_rank' }
  | { readonly kind: 'leave_lawfully' }
  | { readonly kind: 'betray_sect'; readonly reason?: 'voluntary' | 'expelled' }
  | { readonly kind: 'adjust_sat_khi'; readonly delta: number }
  | { readonly kind: 'duty'; readonly dutyId: string; readonly params?: Record<string, unknown> }

interface SectSummaryMeta {
  readonly sectId: string
  readonly sectElement: ElementType
  readonly alignment: SectAlignment
  readonly trialQuestIds: readonly string[]
  readonly ranksAndDuties: readonly SectRankDuty[]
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
): ZoneRouteGuidance {
  return findZoneRoute({
    fromZoneId: slices.world.currentZoneId,
    targetZoneId,
    zones: listAllTravelZones(),
    unlockedRelayStationIds: slices.world.unlockedRelayStationIds,
    storyFlags: slices.world.storyFlags,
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
  return unlockNearbyRelayStations(world, zone)
}

function buildTravelContext(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  inBreakthroughArena: boolean,
): TravelAuthorityContext {
  const sect = ensureSectSlicePresent(slices)
  const mod = sectRegistry.get(sect.activeSectId)
  return {
    inBreakthroughArena,
    satKhi: sect.satKhi,
    pkComplianceHook: mod?.ports.pkComplianceHook,
    sectState: sect.activeSectId ? (sect.sectStateById[sect.activeSectId] ?? {}) : {},
  }
}

export function execTraverseWorldPortal(
  slices: SaveV1SlicesBundle,
  portalId: string,
  inBreakthroughArena: boolean,
  sectRegistry: MartialSectRegistry,
): PortalTravelOutcome {
  const zone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  const portal = zone?.portals.find((p) => p.id === portalId)
  if (!portal) return { ok: false, reason: 'portal_not_found' }
  return traversePortal(slices.world, portal, buildTravelContext(slices, sectRegistry, inBreakthroughArena))
}

export function execFastTravelRelay(
  slices: SaveV1SlicesBundle,
  targetRelayId: string,
  inBreakthroughArena: boolean,
  sectRegistry: MartialSectRegistry,
): PortalTravelOutcome {
  if (slices.multiplayer?.activeConvoy) {
    return { ok: false, reason: 'convoy_blocks_fast_travel' }
  }
  return fastTravelToRelay(
    slices.world,
    targetRelayId,
    listAllTravelZones(),
    buildTravelContext(slices, sectRegistry, inBreakthroughArena),
  )
}

export function execInteractWorldNpc(
  slices: SaveV1SlicesBundle,
  npcId: string,
  inBreakthroughArena: boolean,
  sectRegistry: MartialSectRegistry,
): NpcInteractionOutcome {
  const zone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  if (!zone) return { ok: false, reason: 'npc_not_found' }
  const sect = ensureSectSlicePresent(slices)
  const mod = sectRegistry.get(sect.activeSectId)
  const outcome = interactWithZoneNpc(slices.world, zone, npcId, {
    satKhi: sect.satKhi,
    activeSectId: sect.activeSectId,
    inBreakthroughArena,
    merchantPriceHook: mod?.ports.merchantPriceHook,
    sectState: sect.activeSectId ? (sect.sectStateById[sect.activeSectId] ?? {}) : {},
  })
  if (outcome.ok && outcome.kind === 'open_profession_master') {
    const apprentice = PROFESSION_HEART_METHODS.find(
      (m) => m.element === outcome.professionElement && m.rarity === 'common',
    )
    if (apprentice) {
      unlockProfessionHeartMethod({
        progressionSlice: ensureM2SlicesPresent(slices).progression,
        professionMethod: apprentice,
      })
    }
  }
  return outcome
}

export function execGetSectStateSnapshot(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
): SectUiSnapshot {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const availableSects: SectSummaryMeta[] = sectRegistry
    .listRegisteredIds()
    .map((id) => sectRegistry.get(id))
    .filter((mod): mod is NonNullable<typeof mod> => mod !== undefined)
    .map((mod) => ({
      sectId: mod.identity.sectId,
      sectElement: mod.identity.sectElement,
      alignment: mod.identity.alignment,
      trialQuestIds: [...mod.entryTrial.trialQuestIds],
      ranksAndDuties: [...mod.ranksAndDuties],
      ...(mod.content ? { content: mod.content } : {}),
    }))

  return {
    sect: structuredClone(sect),
    gauge: evaluateActiveSectCombatGauge(sect, progression, sectRegistry),
    equippedPassiveWeight: evaluateEquippedPassiveWeights(sect, progression, sectRegistry),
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
  return enrollIntoSect({
    playerSlice: slices.player,
    progressionSlice: progression,
    combatSlice: slices.combat,
    sectSlice: sect,
    registry: sectRegistry,
    sectId,
    nowMs,
    branch,
    starterCombatKitId,
  })
}

export function execPerformSectAction(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  cmd: SectActionCommand,
  nowMs: number,
): SectActionOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  const sect = ensureSectSlicePresent(slices)
  if (cmd.kind === 'add_contribution') return addSectContribution(sect, cmd.delta)
  if (cmd.kind === 'promote_rank') return promoteSectRank(sect, sectRegistry)
  if (cmd.kind === 'leave_lawfully') {
    return leaveSectLawfully({
      playerSlice: slices.player,
      progressionSlice: progression,
      combatSlice: slices.combat,
      sectSlice: sect,
      registry: sectRegistry,
    })
  }
  if (cmd.kind === 'betray_sect') {
    return betraySect({
      playerSlice: slices.player,
      progressionSlice: progression,
      combatSlice: slices.combat,
      sectSlice: sect,
      registry: sectRegistry,
      nowMs,
      reason: cmd.reason ?? 'voluntary',
    })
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
  })
}

export function execEvaluateSectMerchantPrice(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  itemId: string,
  baseSilver: number,
): number {
  const zoneTaxExempt =
    getResolvedZoneDef(slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
  return adjustSectMerchantPrice(
    ensureSectSlicePresent(slices),
    sectRegistry,
    itemId,
    baseSilver,
    zoneTaxExempt,
  )
}
