import { execUnifiedRestCommand } from './SessionRestHelper'
import { DU_TIEN_DAO_PAVILION_MEDITATION_POS } from '../../data/maps/duTienDaoZoneManifest'
// Pure bootstrap, runtime wiring, save, merchant, sect, and respawn orchestration helpers
// extracted from SessionCoordinator and SessionCoordinatorHelpers to keep both < 650 LOC cleanly.

import { getWorldSpawnsForZone, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { resolveMerchantScrollId } from '../../data/shops/starterMerchantCatalog'
import { NEUTRAL_EMPTY_SLOTS_DEFAULT } from '../world-combat/WorldCombatM2Bridge'
import { applyCharacterCreationToSlices, type CharacterCreationDraft } from '../character/CharacterCreationSystem'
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
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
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
import { handleSessionSkillCastTelemetry, isPositionAllowedForSafeRest } from './SessionHomesteadActions'
import * as M2 from './SessionM2Actions'
import * as M3 from './SessionM3Actions'
import { applySectActionSideEffects, resolveSectActivityEnergy } from './SessionSectActionHandlers'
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
  readonly spendWorldKillStamina?: (amount: number) => boolean
}): WorldCombatRuntime {
  return new WorldCombatRuntime({
    walkabilityPort: input.walkabilityPort ?? new WorldMovementSystem(M3.getResolvedZoneDef),
    random: input.random,
    clockSeconds: input.clockSeconds,
    onTelemetryEvent: input.onTelemetryEvent,
    spendWorldKillStamina: input.spendWorldKillStamina,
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
    spendWorldKillStamina: (amount) => input.kernel.dispatchCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'spend_pool', payload: { poolKey: 'combatStamina', amount } }).ok,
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

const DEFAULT_BACKGROUND_RESUME_SETTLE_MIN_SEC = 60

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
  readonly inCombat?: boolean
  readonly rng?: () => number
  readonly impartScroll: (scrollId: string) => KernelCommandResult
  readonly syncM2Context: () => void
}) {
  if (input.inCombat) return { ok: false, reason: 'blocked_in_combat' as const, finalPrice: undefined as number | undefined }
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
  // These module duties are reward/formation settlement ports, not user commands.
  if (input.cmd.kind === 'duty' && ['grant_rank_clearance', 'adjust_signature_gauge', 'complete_wooden_dummy_trial', 'grant_clean_chu_thien', 'clear_lawful_exit', 'clear_that_tiet_lawful_exit', 'convert_to_xuat_gia'].includes(input.cmd.dutyId)) return { ok: false, reason: 'quest_world_action_required' }

  const ownedV3ScrollIds = input.kernel.hasModule(XINFA_MODULE_ID)
    ? (input.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? [])
    : (input.slices.xinfaV3?.ownedScrollIds ?? [])
  const availableActivityEnergy = resolveSectActivityEnergy(input.kernel, input.slices)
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
  if (r.ok) {
    const sideEffects = applySectActionSideEffects({
      slices: input.slices,
      kernel: input.kernel,
      cmdKind: input.cmd.kind,
      result: r,
      availableActivityEnergy,
      impartHeartMethodScroll: input.impartHeartMethodScroll,
      recordDutyTelemetry: () => {
        M4.execRecordSectDutyTelemetry(input.slices)
        input.kernel.emitEvent('combat:telemetry', { kind: 'sect_duty', delta: 6 })
        recordRealGameplayAction({
          slices: input.slices,
          kernel: input.kernel,
          event: 'sect_duty_completed',
          nowMs: input.nowMs,
          rng: input.random,
        })
      },
    })
    if (!sideEffects.energySpentOk) {
      if (sectBefore) input.slices.sect = sectBefore
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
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
  const defeated = input.combatRuntime.isPlayerDefeated()
  const dungeonCtx = resolveDungeonRespawnContext(input.worldActivities, input.slices)
  // A live retreat can still exit an arena or flee a Ky Ngo encounter.
  if (!defeated && !dungeonCtx.wasInDungeon && !input.worldActivities.getActiveKyNgoCombatTrial()) {
    return { ok: true, destinationZoneId: originZoneId }
  }
  clearRespawnActivities(input.slices, input.kernel, input.worldActivities)

  if (defeated && !dungeonCtx.wasInDungeon && input.slices.equipment) {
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

export function resetRestoredWorldCombatRuntime(input: {
  readonly slices: SaveV1SlicesBundle
  readonly defaultZone: WorldZoneDef
  readonly combatRuntime: WorldCombatRuntime
  readonly nowMs: number
}): void {
  const { slices, defaultZone, combatRuntime, nowMs } = input
  const zone = M3.getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
  if (!isPositionAllowedForSafeRest(slices.world.currentZoneId, slices.world.position)) {
    slices.player.isCultivatingChuThien = false
  }
  combatRuntime.resetZoneRuntime(zone, slices.player, slices.world, slices.combat, nowMs)
}
