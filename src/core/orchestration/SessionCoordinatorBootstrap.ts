import { execUnifiedRestCommand } from './SessionRestHelper'
import { DU_TIEN_DAO_PAVILION_MEDITATION_POS } from '../../data/maps/duTienDaoZoneManifest'
// Pure bootstrap, runtime wiring, save, merchant, sect, and respawn orchestration helpers
// extracted from SessionCoordinator and SessionCoordinatorHelpers to keep both < 650 LOC cleanly.

import { getWorldSpawnsForZone, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { resolveMerchantScrollId } from '../../data/shops/starterMerchantCatalog'
import { resolveStaticV3MartialSkill } from '../../data/xinfa/v3MartialSkillsCatalog'
import { NEUTRAL_EMPTY_SLOTS_DEFAULT } from '../world-combat/WorldCombatM2Bridge'
import { applyCharacterCreationToSlices, type CharacterCreationDraft } from '../character/CharacterCreationSystem'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import type { CombatTelemetryEvent } from '../contracts/combat'
import type { OfflineSettlementReport, SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { V3OwnerUiContractsBundle } from '../contracts/v3UiContracts'
import { DEFAULT_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { SAVE_SCHEMA_VERSION, type SaveEnvelopeV1 } from '../foundation/saveContracts'
import type { ZoneId } from '../foundation/ids'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { OfflineProgressSystem } from '../idle/OfflineProgressSystem'
import type { TimeAuthority } from '../idle/TimeAuthority'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommandResult } from '../kernel/GameModule'
import type { KyNgoCombatTrialSettlement } from '../ky-ngo'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { isZonePointBlocked, WorldMovementSystem } from '../world/WorldMovementSystem'
import { getResolvedWorldZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { buyStarterMerchantScrollManual } from './SessionActivityBridgeHelpers'
import {
  forwardCombatTelemetryToKernel,
  readActiveXinfaPassiveIds,
  settleSessionOfflineDomains,
  syncEquipmentSilverToKernel,
  syncKernelToSlices,
  syncPassivePoolsAcrossSlicesAndKernel,
  syncSessionMetaToKernel,
} from './SessionCoordinatorHelpers'
import { handleSessionSkillCastTelemetry } from './SessionHomesteadActions'
import * as M2 from './SessionM2Actions'
import * as M3 from './SessionM3Actions'
import { getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import * as M4 from './SessionM4Actions'
import type * as M6 from './SessionM6Actions'
import * as MarketMount from './SessionMarketMountActions'
import { createInitialSessionSlices, parseAndValidateRestoreBundle } from './SessionRestoreHelper'
import { recordRealGameplayAction } from './SessionSectQuestActions'
import { SessionWorldActivityManager } from './SessionWorldActivityActions'

function createSessionCombatRuntime(input: {
  readonly walkabilityPort?: ZoneWalkabilityPort
  readonly random?: () => number
  readonly clockSeconds: () => number
  readonly onTelemetryEvent?: (ev: CombatTelemetryEvent) => void
}): WorldCombatRuntime {
  return new WorldCombatRuntime({
    walkabilityPort: input.walkabilityPort ?? new WorldMovementSystem(M3.getResolvedZoneDef),
    random: input.random,
    clockSeconds: input.clockSeconds,
    onTelemetryEvent: input.onTelemetryEvent,
    catalog: {
      skillsBySlot: NEUTRAL_EMPTY_SLOTS_DEFAULT,
      getSpawnsForZone: (zoneId) => getWorldSpawnsForZone(zoneId),
      getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
    },
  })
}

export function syncCharacterCreationToKernel(
  kernel: GameKernel,
  slices: SaveV1SlicesBundle,
): void {
  syncSessionMetaToKernel(kernel, slices)
}

export function prepareNewCharacterSlices(input: {
  readonly defaultZone: WorldZoneDef
  readonly draft: CharacterCreationDraft
  readonly kernel: GameKernel
  readonly nowMs: number
  readonly rng?: () => number
}): SaveV1SlicesBundle {
  const starterZone = M3.getResolvedZoneDef(DU_TIEN_DAO_ZONE_ID) ?? input.defaultZone
  const freshSlices = createInitialSessionSlices(input.nowMs, starterZone)
  freshSlices.player.isCultivatingChuThien = false
  // Enforce initial >= 2h encounter grace so brand-new characters never roll RQ-* on first zone hop.
  if (freshSlices.wuxiaContent?.randomEncounters && input.nowMs > 0) {
    freshSlices.wuxiaContent.randomEncounters.lastZoneRollCheckAtMs = Math.trunc(input.nowMs)
  }
  if (!freshSlices.world.unlockedRelayStationIds.includes('relay_tieu_vien_gia_vien')) {
    freshSlices.world.unlockedRelayStationIds.push('relay_tieu_vien_gia_vien')
  }
  applyCharacterCreationToSlices(freshSlices, input.draft, input.rng)
  input.kernel.restoreSlices(freshSlices as unknown as Record<string, unknown>, input.nowMs)
  syncCharacterCreationToKernel(input.kernel, freshSlices)
  syncKernelToSlices(input.kernel, freshSlices)
  return freshSlices
}

export function createSessionCombatAndActivityRuntimes(input: {
  readonly walkabilityPort?: ZoneWalkabilityPort
  readonly combatRandom?: () => number
  readonly random: () => number
  readonly timeAuthority: TimeAuthority
  readonly getSlices: () => SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly exportV3UiContracts: () => V3OwnerUiContractsBundle
  readonly impartHeartMethodScroll: (scrollId: string) => KernelCommandResult
  readonly performSectClearLawfulExit: () => void
  readonly performM6Action: (cmd: M6.M6ActionCommand) => ReturnType<typeof M6.execPerformM6Action>
  readonly onKyNgoCombatTrialSettled?: (settlement: KyNgoCombatTrialSettlement) => void
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}): {
  readonly combatRuntime: WorldCombatRuntime
  readonly worldActivities: SessionWorldActivityManager
} {
  const combatRuntime = createSessionCombatRuntime({
    walkabilityPort: input.walkabilityPort,
    random: input.combatRandom,
    clockSeconds: () => input.timeAuthority.nowSeconds(),
    onTelemetryEvent: (ev) => {
      const slices = input.getSlices()
      if (ev.type === 'skill_cast') {
        handleSessionSkillCastTelemetry({
          kernel: input.kernel,
          slices,
          skillId: ev.skillId,
          inCombat: ev.inCombat,
          onBasicLeveledUp: input.syncM2Context,
        })
        return
      }
      const tel = forwardCombatTelemetryToKernel(input.kernel, ev)
      if (tel.slicesDirty) input.syncKernelToSlices()
      if (tel.leveledUp) input.syncM2Context()
      if (ev.type === 'actor_defeated' && ev.killerId === 'player') {
        recordRealGameplayAction({
          slices,
          kernel: input.kernel,
          event: 'enemy_killed',
          nowMs: input.timeAuthority.now(),
          rng: input.random,
        })
      }
    },
  })
  const worldActivities = new SessionWorldActivityManager({
    getSlices: input.getSlices,
    kernel: input.kernel,
    vitals: combatRuntime.hitPipeline.vitals,
    combatRuntime,
    getPlayerCombatEntity: () => combatRuntime.getPlayerCombatEntity(),
    nowMs: () => input.timeAuthority.now(),
    random: input.random,
    exportV3UiContracts: input.exportV3UiContracts,
    impartHeartMethodScroll: input.impartHeartMethodScroll,
    performSectClearLawfulExit: input.performSectClearLawfulExit,
    performM6Action: input.performM6Action,
    recordDungeonCleared: () =>
      recordRealGameplayAction({
        slices: input.getSlices(),
        kernel: input.kernel,
        event: 'dungeon_cleared',
        nowMs: input.timeAuthority.now(),
        rng: input.random,
      }),
    onKyNgoCombatTrialSettled: input.onKyNgoCombatTrialSettled,
    syncAll: input.syncM2Context,
  })
  return { combatRuntime, worldActivities }
}

export function execSessionSaveNow(input: {
  readonly isSaveQuarantined: boolean
  readonly saveQuarantineReason?: 'corrupt_local_save' | 'cloud_cas_conflict' | null
  readonly nowMs: number
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly syncKernelToSlices: () => void
  readonly saveRaw?: (envelope: SaveEnvelopeV1) => void
  readonly skipStrictValidation?: boolean
}): SaveEnvelopeV1 {
  if (input.isSaveQuarantined) {
    const detail =
      input.saveQuarantineReason === 'cloud_cas_conflict'
        ? 'cloud CAS conflict is active'
        : 'corrupt local save is quarantined'
    throw new Error(`SessionCoordinator.saveNow refused: ${detail}`)
  }
  input.slices.clock.lastSavedWallMs = input.nowMs
  input.syncKernelToSlices()
  const envelope: SaveEnvelopeV1 = structuredClone({
    version: SAVE_SCHEMA_VERSION,
    savedAtMs: input.nowMs,
    slices: input.slices,
  })
  const verified = parseAndValidateRestoreBundle(envelope, input.sectRegistry)
  if (!verified.ok) {
    if (input.skipStrictValidation) {
      // Autosave safety gate (C0-B5): refuse to overwrite valid storage with an unverified payload.
      return envelope
    }
    throw new Error(`SessionCoordinator.saveNow invariant violation: ${verified.errors.join('; ')}`)
  }
  input.saveRaw?.(envelope)
  return envelope
}

export const DEFAULT_BACKGROUND_RESUME_SETTLE_MIN_SEC = 60

export function execResumeSessionFromBackground(input: {
  readonly timeAuthority: TimeAuthority
  readonly ticker: { syncWallClock(): void }
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly offlineSystem: OfflineProgressSystem
  readonly kernel: GameKernel
  readonly isSaveQuarantined: boolean
  readonly minElapsedSeconds?: number
  readonly syncSessionMetaToKernel: () => void
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
  readonly saveNowIfWritable: () => SaveEnvelopeV1 | null
}): OfflineSettlementReport | null {
  const nowMs = input.timeAuthority.syncWallClockOnResume()
  const baselineMs = Math.max(input.slices.clock.lastSavedWallMs, input.slices.clock.lastSettledAtMs)
  const minSec = input.minElapsedSeconds ?? DEFAULT_BACKGROUND_RESUME_SETTLE_MIN_SEC
  if (nowMs <= baselineMs || (nowMs - baselineMs) / 1000 < Math.max(1, minSec)) {
    return null
  }
  input.ticker.syncWallClock()
  const report = settleSessionOfflineDomains({
    slices: input.slices,
    sectRegistry: input.sectRegistry,
    offlineSystem: input.offlineSystem,
    kernel: input.kernel,
    nowMs,
  })
  input.syncSessionMetaToKernel()
  input.kernel.settleAllOffline(baselineMs, nowMs, DEFAULT_MAX_OFFLINE_SECONDS)
  syncPassivePoolsAcrossSlicesAndKernel(input.kernel, input.slices, 'union_restore')
  input.syncKernelToSlices()
  input.syncM2Context()
  if (!input.isSaveQuarantined) {
    input.saveNowIfWritable()
  }
  return structuredClone(report)
}

export function execSessionBuyFromMerchant(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly sectRegistry: MartialSectRegistry
  readonly entryId: string
  readonly instanceId: string
  readonly nowMs: number
  readonly rng?: () => number
  readonly impartScroll: (scrollId: string) => KernelCommandResult
  readonly syncM2Context: () => void
}) {
  const scrollId = resolveMerchantScrollId(input.entryId)
  if (scrollId) {
    const r = buyStarterMerchantScrollManual({
      slices: input.slices,
      kernel: input.kernel,
      sectRegistry: input.sectRegistry,
      entryId: input.entryId,
      scrollId,
      nowMs: input.nowMs,
      impartScroll: input.impartScroll,
    })
    if (r.ok) {
      syncEquipmentSilverToKernel(input.kernel, input.slices)
      input.syncM2Context()
    }
    return r
  }
  const zoneTaxExempt = M3.getResolvedZoneDef(input.slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
  const r = M2.execBuyMerchantItem(input.slices, input.entryId, input.instanceId, input.sectRegistry, zoneTaxExempt, input.rng)
  if (r.ok) {
    MarketMount.execRecordMerchantTradeSpend(input.slices, r.finalPrice, input.nowMs)
    syncEquipmentSilverToKernel(input.kernel, input.slices)
    input.syncM2Context()
  }
  return r
}

export function execSessionEnrollSect(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly sectRegistry: MartialSectRegistry
  readonly inCombat: boolean
  readonly sectId: string
  readonly nowMs: number
  readonly branch?: string
  readonly starterCombatKitId?: string
  readonly syncSessionMetaToKernel: () => void
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}) {
  if (input.inCombat) return { ok: false, reason: 'locked_in_combat' }
  const r = M3.execEnrollSect(
    input.slices,
    input.sectRegistry,
    input.sectId,
    input.nowMs,
    input.branch,
    input.starterCombatKitId,
  )
  if (r.ok) {
    const sectMod = input.sectRegistry.get(input.sectId)
    const activeBranchRaw = input.slices.sect?.sectStateById[input.sectId]?.branch
    const activeBranch = typeof activeBranchRaw === 'string' ? activeBranchRaw : undefined
    if (sectMod && input.kernel.hasModule(XINFA_MODULE_ID)) {
      const rank0FreeScrolls = (sectMod.heartMethods.v3CodexScrolls ?? []).filter(
        (entry) =>
          entry.requiredRankIndex === 0 &&
          entry.contributionCost === 0 &&
          (!entry.requiredBranch || entry.requiredBranch === activeBranch),
      )
      for (const entry of rank0FreeScrolls) {
        input.kernel.dispatchCommand({
          moduleId: XINFA_MODULE_ID,
          action: 'acquire_scroll',
          payload: { scrollId: entry.scrollId, enforceWuXingGate: false },
        })
      }
    }
    input.syncSessionMetaToKernel()
    syncPassivePoolsAcrossSlicesAndKernel(input.kernel, input.slices, 'slices_to_kernel')
    input.syncKernelToSlices()
    input.syncM2Context()
  }
  return r
}

export function execSessionPerformSectAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly sectRegistry: MartialSectRegistry
  readonly inCombat: boolean
  readonly cmd: M3.SectActionCommand
  readonly nowMs: number
  readonly random: () => number
  readonly impartHeartMethodScroll: (scrollId: string) => KernelCommandResult
  readonly syncSessionMetaToKernel: () => void
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}) {
  if (input.inCombat) return { ok: false, reason: 'locked_in_combat' }
  const ownedV3ScrollIds = input.kernel.hasModule(XINFA_MODULE_ID)
    ? (input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? [])
    : (input.slices.xinfaV3?.ownedScrollIds ?? [])
  const pools = input.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  const availableActivityEnergy = pools?.activityEnergy ?? input.slices.resourcePools?.activityEnergy ?? 240
  const sectBefore = input.slices.sect ? structuredClone(input.slices.sect) : undefined
  const r = M3.execPerformSectAction(
    input.slices,
    input.sectRegistry,
    input.cmd,
    input.nowMs,
    ownedV3ScrollIds,
    readActiveXinfaPassiveIds(input.kernel),
    availableActivityEnergy,
  )
  let energySpentOk = true
  if (r.ok && typeof r.activityEnergyCost === 'number' && r.activityEnergyCost > 0 && input.kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    const spendRes = input.kernel.dispatchCommand({
      moduleId: RESOURCE_POOLS_MODULE_ID,
      action: 'spend_pool',
      payload: { poolKey: 'activityEnergy', amount: r.activityEnergyCost },
    })
    energySpentOk = spendRes.ok
  }
  if (!energySpentOk) {
    if (sectBefore) input.slices.sect = sectBefore
    return { ok: false, reason: 'insufficient_activity_energy' }
  }
  if (r.ok && r.unlockedV3ScrollId && input.kernel.hasModule(XINFA_MODULE_ID)) {
    input.impartHeartMethodScroll(r.unlockedV3ScrollId)
  }
  if (r.ok && typeof r.moodRecoveryDelta === 'number' && r.moodRecoveryDelta > 0 && input.kernel.hasModule(DUONG_THANH_MODULE_ID)) {
    input.kernel.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'recover_mood',
      payload: { delta: r.moodRecoveryDelta },
    })
  }
  if (r.ok && (input.cmd.kind === 'duty' || input.cmd.kind === 'claim_auto_duty')) {
    M4.execRecordSectDutyTelemetry(input.slices)
    input.kernel.emitEvent('combat:telemetry', { kind: 'sect_duty', delta: 6 })
    recordRealGameplayAction({
      slices: input.slices,
      kernel: input.kernel,
      event: 'sect_duty_completed',
      nowMs: input.nowMs,
      rng: input.random,
    })
  }
  if (r.ok && input.cmd.kind === 'betray_sect') {
    const betrayedSet = new Set((input.slices.sect?.betrayalRecords ?? []).map((b) => b.sectId))
    if (betrayedSet.size > 0) {
      const xinfaSnap = input.kernel.hasModule(XINFA_MODULE_ID)
        ? input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
        : input.slices.xinfaV3
      for (const slotKey of ['slot1', 'slot3'] as const) {
        const equippedId = xinfaSnap?.equippedSkillLoadout?.[slotKey]
        const aff = equippedId ? resolveStaticV3MartialSkill(equippedId)?.sectExclusiveAffiliation : null
        if (aff && betrayedSet.has(aff)) {
          if (input.kernel.hasModule(XINFA_MODULE_ID)) {
            input.kernel.dispatchCommand({
              moduleId: XINFA_MODULE_ID,
              action: 'equip_skill',
              payload: { slotKey, skillId: null },
            })
          }
          if (input.slices.xinfaV3?.equippedSkillLoadout) {
            input.slices.xinfaV3.equippedSkillLoadout[slotKey] = null
          }
        }
      }
    }
  }
  if (r.ok) {
    input.syncSessionMetaToKernel()
    syncPassivePoolsAcrossSlicesAndKernel(input.kernel, input.slices, 'slices_to_kernel')
    input.syncKernelToSlices()
    input.syncM2Context()
  }
  return r
}

export interface ResetRestoredSessionRuntimeContext {
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly nowMs: number
  readonly rng: () => number
  readonly syncZoneRuntime: () => void
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}

export function execEnsureValidRestoredSessionSpawn(
  slices: SaveV1SlicesBundle,
  defaultZone: WorldZoneDef,
  runtimeCtx?: ResetRestoredSessionRuntimeContext,
): void {
  const homeZone = getWorldZoneOrM3Catalog(DU_TIEN_DAO_ZONE_ID) ?? defaultZone
  if (slices.player.characterCreated === true) {
    if (!slices.world.unlockedZoneIds.includes(homeZone.id)) {
      slices.world.unlockedZoneIds.push(homeZone.id)
    }
    for (const relay of homeZone.relayStations) {
      if (!slices.world.unlockedRelayStationIds.includes(relay.id)) {
        slices.world.unlockedRelayStationIds.push(relay.id)
      }
    }
  }
  const currentZone = getWorldZoneOrM3Catalog(slices.world.currentZoneId)
  if (!currentZone || isDungeonInstanceZoneId(slices.world.currentZoneId)) {
    execResetRestoredSessionToHomeIsland(slices, defaultZone, runtimeCtx)
    return
  }
  if (isZonePointBlocked(currentZone, slices.world.position.x, slices.world.position.y, 14)) {
    slices.world.position = { ...currentZone.safeSpawn }
    slices.player.isCultivatingChuThien = false
    if (runtimeCtx) {
      runtimeCtx.combatRuntime.resetZoneRuntime(
        currentZone,
        slices.player,
        slices.world,
        slices.combat,
        runtimeCtx.nowMs,
      )
      runtimeCtx.syncKernelToSlices()
      runtimeCtx.syncM2Context()
    }
  }
}

export function execResetRestoredSessionToHomeIsland(
  slices: SaveV1SlicesBundle,
  defaultZone: WorldZoneDef,
  runtimeCtx?: ResetRestoredSessionRuntimeContext,
): void {
  const homeZone = getWorldZoneOrM3Catalog(DU_TIEN_DAO_ZONE_ID) ?? defaultZone
  slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
  slices.world.position = { ...DU_TIEN_DAO_PAVILION_MEDITATION_POS }
  if (!slices.world.unlockedZoneIds.includes(homeZone.id)) {
    slices.world.unlockedZoneIds.push(homeZone.id)
  }
  for (const relay of homeZone.relayStations) {
    if (!slices.world.unlockedRelayStationIds.includes(relay.id)) {
      slices.world.unlockedRelayStationIds.push(relay.id)
    }
  }
  slices.player.isCultivatingChuThien = false
  if (runtimeCtx) {
    runtimeCtx.syncZoneRuntime()
    execUnifiedRestCommand({
      cmd: { kind: 'toggle_rest', active: true },
      slices,
      kernel: runtimeCtx.kernel,
      combatRuntime: runtimeCtx.combatRuntime,
      inCombat: false,
      nowMs: runtimeCtx.nowMs,
      rng: runtimeCtx.rng,
      syncKernelToSlices: runtimeCtx.syncKernelToSlices,
      syncM2Context: runtimeCtx.syncM2Context,
    })
  }
}

function resolveDungeonRespawnContext(
  worldActivities: SessionWorldActivityManager,
  slices: SaveV1SlicesBundle,
): {
  readonly wasInDungeon: boolean
  readonly returnZoneId: ZoneId
  readonly returnPos: { readonly x: number; readonly y: number } | null
} {
  const arena = worldActivities.getActiveDungeonArena()
  const isArenaActiveOrDefeat =
    arena !== null &&
    (arena.stage === 'defeat' ||
      arena.stage === 'wave_1_elites' ||
      arena.stage === 'wave_2_elites' ||
      arena.stage === 'wave_3_boss')
  const wasInDungeon = isDungeonInstanceZoneId(slices.world.currentZoneId) || isArenaActiveOrDefeat
  const prevZone = arena?.previousZoneId
  const returnZoneId: ZoneId = prevZone && !isDungeonInstanceZoneId(prevZone) ? prevZone : DU_TIEN_DAO_ZONE_ID
  return { wasInDungeon, returnZoneId, returnPos: arena?.previousPosition ?? null }
}

function clearRespawnActivities(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  worldActivities: SessionWorldActivityManager,
): void {
  if (worldActivities.getActiveDungeonArena()) worldActivities.retreatDungeonArena()
  if (worldActivities.getActiveSectExitTrial()) worldActivities.retreatSectExitTrial()
  if (worldActivities.getActiveEscortConvoy()) worldActivities.abandonEscortConvoy()
  if (slices.multiplayer) slices.multiplayer.activeConvoy = null
  if (slices.sixArtsHomestead) slices.sixArtsHomestead.activePveConvoyState = null
  if (kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
    kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'abandon_pve_convoy' })
  }
}

export function execSessionRespawnPlayer(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly worldActivities: SessionWorldActivityManager
  readonly targetZoneId?: ZoneId
  readonly nowMs: number
  readonly isSaveQuarantined: boolean
  readonly syncSessionMetaToKernel: () => void
  readonly syncM2Context: () => void
  readonly commitTravelOutcome: (r: M3.PortalTravelOutcome, fromZoneId?: ZoneId) => M3.PortalTravelOutcome
  readonly saveNow: () => SaveEnvelopeV1
}): M3.PortalTravelOutcome {
  const originZoneId = input.slices.world.currentZoneId
  const dungeonCtx = resolveDungeonRespawnContext(input.worldActivities, input.slices)
  clearRespawnActivities(input.slices, input.kernel, input.worldActivities)

  if (!dungeonCtx.wasInDungeon && input.slices.equipment) {
    const carried = Math.max(0, Math.floor(input.slices.equipment.silver))
    const penalty = carried > 15 ? Math.min(carried - 15, Math.floor(carried * 0.1)) : 0
    input.slices.equipment.silver = Math.max(0, carried - penalty)
    syncEquipmentSilverToKernel(input.kernel, input.slices)
  }
  input.slices.combat.lastHpRatio = 0.3
  input.slices.combat.lastMpRatio = 0.3
  input.slices.player.isCultivatingChuThien = false

  if (dungeonCtx.wasInDungeon) {
    const targetZoneDef = getResolvedWorldZone(dungeonCtx.returnZoneId) ?? getResolvedWorldZone(DU_TIEN_DAO_ZONE_ID)
    const r = M3.execPrepareCrossZoneRespawn(input.slices, targetZoneDef?.id ?? DU_TIEN_DAO_ZONE_ID)
    if (!r.ok) return r
    if (
      targetZoneDef &&
      dungeonCtx.returnPos &&
      !isZonePointBlocked(targetZoneDef, dungeonCtx.returnPos.x, dungeonCtx.returnPos.y, 14)
    ) {
      input.slices.world.position = { x: dungeonCtx.returnPos.x, y: dungeonCtx.returnPos.y }
    }
    input.syncSessionMetaToKernel()
    input.syncM2Context()
    input.commitTravelOutcome(r, originZoneId)
    if (!input.isSaveQuarantined) input.saveNow()
    return r
  }

  if (input.slices.world.currentZoneId === DU_TIEN_DAO_ZONE_ID) {
    input.combatRuntime.respawnPlayer(input.slices.world, input.slices.combat, input.nowMs)
    input.syncSessionMetaToKernel()
    input.syncM2Context()
    if (!input.isSaveQuarantined) input.saveNow()
    return { ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID }
  }

  const r = M3.execPrepareCrossZoneRespawn(input.slices, DU_TIEN_DAO_ZONE_ID)
  if (!r.ok) return r
  input.syncSessionMetaToKernel()
  input.syncM2Context()
  input.commitTravelOutcome(r)
  if (!input.isSaveQuarantined) input.saveNow()
  return r
}
