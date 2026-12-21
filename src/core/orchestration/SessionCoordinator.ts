// Headless session lifecycle orchestrator enforcing restore_slices -> reset_runtime -> settle_offline,
// 60Hz world combat simulation, 1Hz idle/autosave cadence, and Save v3 M1/M2 parity.

import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import { IN_COMBAT_LOCK_REASON, isKernelCommandBlockedInCombat } from '../combat/CombatActionGuard'
import type { CombatCommand, CombatTelemetryEvent } from '../contracts/combat'
import type { V3KernelAction } from '../contracts/v3Actions'
import { toKernelCommand } from '../contracts/v3Actions'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { NguCanTrainingGameId } from '../contracts/progression'
import type { RealmId } from '../foundation/realm'
import type { ClockSlice, CombatSlice, OfflineSettlementReport, PlayerSlice, SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import { DEFAULT_MAX_OFFLINE_SECONDS, MAX_BACKGROUND_TAB_STEP_SECONDS } from '../foundation/clock'
import { SAVE_RESTORE_PHASES, type SaveEnvelopeV1, type SaveRestorePhase } from '../foundation/saveContracts'
import { GameKernel } from '../kernel/GameKernel'
import type { KernelCommand, KernelCommandResult } from '../kernel/GameModule'
import { assembleKernelUnitStats, registerV3CoreModules, V3_DOMAIN_POLICIES } from '../kernel/registerV3CoreModules'
import { type V3OwnerUiContractsBundle } from '../contracts/v3UiContracts'
import { evaluateAutomaticRealmProgress, type AutomaticRealmProgressInfo } from '../stats/SelfCultivatedStats'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { OfflineProgressSystem } from '../idle/OfflineProgressSystem'
import { SimulationTicker } from '../idle/SimulationTicker'
import { TimeAuthority } from '../idle/TimeAuthority'
import type { ZoneId } from '../foundation/ids'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import {
  buildAndSyncM2Context, buildSessionCombatSnapshot, buildSessionProgressionBottlenecks,
  buildSessionV3UiContracts, createDefaultMartialSectRegistry, exportDetachedBaseSlices,
  readActiveXinfaPassiveIds, settleSessionOfflineDomains, stepSessionSimulationFrame,
  syncCombatKitSkillsToXinfaKernel, syncEquipmentToKernelV3, syncKernelToSlices,
  syncPassivePoolsAcrossSlicesAndKernel, syncSessionMetaToKernel,
} from './SessionCoordinatorHelpers'
import {
  createSessionCombatAndActivityRuntimes, execEnsureValidRestoredSessionSpawn, execResetRestoredSessionToHomeIsland, execResumeSessionFromBackground,
  execSessionBuyFromMerchant, execSessionEnrollSect, execSessionPerformSectAction, execSessionRespawnPlayer,
  execSessionSaveNow, prepareNewCharacterSlices, syncCharacterCreationToKernel,
} from './SessionCoordinatorBootstrap'
import { LocalAuthoritativeShardHub } from '../multiplayer/LocalAuthoritativeShardHub'
import type { CombatEquipmentSlotId } from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import * as M2 from './SessionM2Actions'
import * as M3 from './SessionM3Actions'
import * as M4 from './SessionM4Actions'
import * as M5 from './SessionM5Actions'
import * as M6 from './SessionM6Actions'
import type { KyNgoCombatTrialSettlement } from '../ky-ngo/KyNgoCombatTrialHelper'
import type { KyNgoActiveSpawn, KyNgoResolutionOutcome, KyNgoStepId } from '../ky-ngo/KyNgoContracts'
import * as KyNgoHelper from './SessionCoordinatorKyNgoHelper'
import * as M7 from './SessionM7Actions'
import * as GearForge from './SessionGearForgeActions'
import * as MarketMount from './SessionMarketMountActions'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { execUnifiedChuThienToggle, execUnifiedRestCommand, type UnifiedRestCommandResult } from './SessionRestHelper'
import { execSessionKernelCommand, execUpgradeDuTienDaoHomestead, isPositionAllowedForSafeRest } from './SessionHomesteadActions'
import { assignEquipmentQuickbarSlot } from './SessionM2EquipmentActions'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import { processDuongThanhDrillCompletedEvents, recordRealGameplayAction } from './SessionSectQuestActions'
import {
  buildActiveEncounterRenderInput,
  SessionUiFeedbackTracker,
  stepSessionCoordinator1Hz,
  type ActiveEncounterRenderInput,
  type RestoreSessionResult,
  type SessionCoordinatorDeps,
  type SessionSaveStoragePort,
  type SessionUiFeedbackEvent,
} from './SessionCoordinatorFeedbackHelper'
import {
  SessionWorldActivityManager, type ConvoyEscortState, type DungeonArenaState,
  type NpcDialogueAffinityOnceResult, type NpcPortRequest, type NpcPortResult, type SectExitTrialState,
} from './SessionWorldActivityActions'
import { applyCharacterCreationToSlices, type CharacterCreationDraft } from '../character/CharacterCreationSystem'
import {
  createInitialSessionSlices, parseAndValidateRestoreBundle, quarantineInvalidEnvelope, readAndQuarantineBootStorage,
} from './SessionRestoreHelper'
const DEFAULT_AUTOSAVE_INTERVAL_SECONDS = 30

export type SaveQuarantineReason = 'corrupt_local_save' | 'cloud_cas_conflict'

export type { ConvoyEscortState, DungeonArenaState, NpcDialogueAffinityOnceResult, NpcPortRequest, NpcPortResult, SectExitTrialState, ActiveEncounterRenderInput, RestoreSessionResult, SessionCoordinatorDeps, SessionSaveStoragePort, SessionUiFeedbackEvent }

export class SessionCoordinator {
  readonly timeAuthority: TimeAuthority
  readonly kernel: GameKernel
  readonly ticker: SimulationTicker
  readonly offlineSystem = new OfflineProgressSystem()
  readonly combatRuntime: WorldCombatRuntime
  readonly sectRegistry: MartialSectRegistry
  readonly worldActivities: SessionWorldActivityManager
  private readonly shardHub = new LocalAuthoritativeShardHub()

  private readonly storage?: SessionSaveStoragePort
  private readonly autosaveIntervalSec: number
  private readonly defaultZone: WorldZoneDef
  private readonly random: () => number

  private slices: SaveV1SlicesBundle
  private executedRestorePhases: SaveRestorePhase[] = []
  private lastOfflineReport: OfflineSettlementReport | null = null
  private lastWholeSimSeconds = 0
  private autosaveAccumSec = 0
  private saveQuarantined = false
  private saveQuarantineReason: SaveQuarantineReason | null = null
  private previewMainHeartScrollId: string | null = null
  private pendingKyNgoCombatResolution: KyNgoHelper.KyNgoPendingCombatResolution | null = null
  private pendingHomesteadDrillDrain = false
  private readonly uiFeedback = new SessionUiFeedbackTracker()

  constructor(deps: SessionCoordinatorDeps = {}) {
    M3.ensureDefaultWorldZonesRegistered()
    this.timeAuthority = deps.timeAuthority ?? new TimeAuthority()
    this.sectRegistry = deps.sectRegistry ?? createDefaultMartialSectRegistry()
    this.kernel = new GameKernel({ nowMs: () => this.timeAuthority.now() })
    registerV3CoreModules(this.kernel, { sectRegistry: this.sectRegistry })
    this.ticker = new SimulationTicker(this.timeAuthority, MAX_BACKGROUND_TAB_STEP_SECONDS)
    this.storage = deps.storage
    this.random = deps.random ?? Math.random
    this.autosaveIntervalSec = deps.autosaveIntervalSeconds ?? DEFAULT_AUTOSAVE_INTERVAL_SECONDS
    this.defaultZone = deps.defaultZone ?? STARTER_ZONE_DEF

    const nowMs = this.timeAuthority.now()
    this.slices = createInitialSessionSlices(nowMs, this.defaultZone)
    this.kernel.restoreSlices(this.slices as unknown as Record<string, unknown>, nowMs)
    const runtimes = createSessionCombatAndActivityRuntimes({
      walkabilityPort: deps.walkabilityPort, combatRandom: deps.random, random: this.random, timeAuthority: this.timeAuthority,
      getSlices: () => this.slices, kernel: this.kernel, exportV3UiContracts: () => this.exportV3UiContracts('solo'),
      impartHeartMethodScroll: (scrollId) => this.impartHeartMethodScroll(scrollId),
      performSectClearLawfulExit: () => this.applySectExitTrialVictoryClear(), performM6Action: (cmd) => this.performM6Action(cmd),
      onKyNgoCombatTrialSettled: (settlement) => this.handleKyNgoCombatTrialSettled(settlement),
      syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context(),
    })
    this.combatRuntime = runtimes.combatRuntime
    this.worldActivities = runtimes.worldActivities
    this.resetRuntimeOnly(nowMs)
  }

  isSaveQuarantined(): boolean { return this.saveQuarantined || Boolean(this.storage?.isQuarantineLocked?.()) }
  getSaveQuarantineReason(): SaveQuarantineReason | null { return this.isSaveQuarantined() ? (this.saveQuarantineReason ?? 'corrupt_local_save') : null }
  markSaveQuarantined(reason: SaveQuarantineReason = 'corrupt_local_save'): void { this.saveQuarantined = true; this.saveQuarantineReason = reason }
  private clearSaveQuarantineState(): void { this.saveQuarantined = false; this.saveQuarantineReason = null; this.storage?.clearQuarantineLock?.() }

  bootOrRestore(nowMsOverride?: number): RestoreSessionResult {
    const bootOutcome = readAndQuarantineBootStorage(this.storage)
    let hadCorruptSave = bootOutcome.kind === 'corrupt'
    if (bootOutcome.kind === 'valid') {
      const res = this.restoreAndSettle(bootOutcome.rawEnvelope, nowMsOverride)
      if (res.restored) {
        this.saveQuarantined = false; this.saveQuarantineReason = null
        const nowMs = nowMsOverride ?? this.timeAuthority.now()
        const from = this.slices.world.currentZoneId
        execEnsureValidRestoredSessionSpawn(this.slices, this.defaultZone, {
          kernel: this.kernel,
          combatRuntime: this.combatRuntime,
          nowMs,
          rng: this.random,
          syncZoneRuntime: () => this.syncZoneRuntimeAfterTravel(nowMs, from),
          syncKernelToSlices: () => this.syncKernelToSlices(),
          syncM2Context: () => this.syncM2Context(),
        })
        return res
      }
      hadCorruptSave = true
      quarantineInvalidEnvelope(this.storage, bootOutcome.rawEnvelope)
    }
    this.saveQuarantined = hadCorruptSave || Boolean(this.storage?.isQuarantineLocked?.())
    this.saveQuarantineReason = this.saveQuarantined ? 'corrupt_local_save' : null
    const nowMs = nowMsOverride ?? this.timeAuthority.now()
    this.slices = createInitialSessionSlices(nowMs, this.defaultZone)
    this.kernel.restoreSlices(this.slices as unknown as Record<string, unknown>, nowMs)
    this.syncSessionMetaToKernel()
    // Deterministic M1/M2 boot: starter talent rolls strictly via explicit rollStarterTalentDraft().
    this.lastOfflineReport = null
    this.resetRuntimeOnly(nowMs)
    return {
      restored: false,
      offlineReport: null,
      errors: hadCorruptSave ? ['fallback_to_fresh_session'] : [],
      executedPhases: [...this.executedRestorePhases],
    }
  }

  restoreAndSettle(rawEnvelope: unknown, nowMsOverride?: number): RestoreSessionResult {
    const parsed = parseAndValidateRestoreBundle(rawEnvelope, this.sectRegistry)
    if (!parsed.ok || !parsed.slices) {
      return { restored: false, offlineReport: null, errors: parsed.errors, executedPhases: [] }
    }

    const nowMs = nowMsOverride ?? this.timeAuthority.now()
    const previousSavedWallMs = parsed.slices.clock.lastSavedWallMs
    const phases: SaveRestorePhase[] = []
    this.slices = parsed.slices
    this.kernel.restoreSlices(this.slices as unknown as Record<string, unknown>, nowMs)
    this.syncSessionMetaToKernel()
    phases.push(SAVE_RESTORE_PHASES[0])

    this.resetRuntimeOnly(nowMs)
    phases.push(SAVE_RESTORE_PHASES[1])

    const report = settleSessionOfflineDomains({
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      offlineSystem: this.offlineSystem,
      kernel: this.kernel,
      nowMs,
    })
    this.syncSessionMetaToKernel()
    this.kernel.settleAllOffline(previousSavedWallMs, nowMs, DEFAULT_MAX_OFFLINE_SECONDS)
    syncPassivePoolsAcrossSlicesAndKernel(this.kernel, this.slices, 'union_restore')
    this.syncKernelToSlices()
    this.syncM2Context()
    this.lastOfflineReport = structuredClone(report)
    phases.push(SAVE_RESTORE_PHASES[2])

    this.executedRestorePhases = phases
    return { restored: true, offlineReport: structuredClone(report), errors: [], executedPhases: [...phases] }
  }

  resumeFromBackground(minElapsedSeconds?: number): OfflineSettlementReport | null {
    const report = execResumeSessionFromBackground({
      timeAuthority: this.timeAuthority, ticker: this.ticker, slices: this.slices,
      sectRegistry: this.sectRegistry, offlineSystem: this.offlineSystem, kernel: this.kernel,
      isSaveQuarantined: this.isSaveQuarantined(), minElapsedSeconds,
      syncSessionMetaToKernel: () => this.syncSessionMetaToKernel(),
      syncKernelToSlices: () => this.syncKernelToSlices(),
      syncM2Context: () => this.syncM2Context(),
      saveNowIfWritable: () => this.saveNowIfWritable(),
    })
    if (report) this.lastOfflineReport = structuredClone(report)
    return report
  }

  isInCombat(): boolean {
    return this.combatRuntime.isPlayerInCombat()
  }

  dispatchCommand(cmd: CombatCommand): UnifiedRestCommandResult {
    if (cmd.kind === 'respawn_player') {
      const r = this.respawnPlayer(DU_TIEN_DAO_ZONE_ID)
      return r.ok ? { ok: true } : { ok: false, reason: r.reason }
    }
    if (cmd.kind === 'toggle_rest') {
      return execUnifiedRestCommand({
        cmd, slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime,
        inCombat: this.isInCombat(), nowMs: this.timeAuthority.now(), rng: this.random,
        syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context(),
      })
    }
    this.combatRuntime.dispatchCommand(cmd, this.slices.player, this.slices.world, this.slices.combat, this.timeAuthority.now())
    if (
      this.slices.player.isCultivatingChuThien &&
      (cmd.kind === 'cast_skill' || cmd.kind === 'move_to' || (cmd.kind === 'move_direction' && Math.hypot(cmd.dx, cmd.dy) > 0.01))
    ) {
      this.slices.player.isCultivatingChuThien = false
    }
    return { ok: true }
  }

  stepFrame(rawDeltaMs?: number): WorldCombatStateSnapshot {
    const tickSnap = this.ticker.step(rawDeltaMs); const nowMs = tickSnap.lastWallMs
    const epochBeforeKernelTick = this.kernel.getStateEpoch()
    this.kernel.step60Hz(tickSnap.lastStepSeconds)
    const kernelTickMutated = this.kernel.getStateEpoch() !== epochBeforeKernelTick
    const insightBeforeSim = this.slices.player.totalInsightGained
    const combatExpBeforeSim = this.slices.player.combatExp
    stepSessionSimulationFrame({
      slices: this.slices, defaultZone: this.defaultZone, combatRuntime: this.combatRuntime,
      kernel: this.kernel, sectRegistry: this.sectRegistry, shardHub: this.shardHub,
      dtSeconds: tickSnap.lastStepSeconds, nowMs,
    })
    this.worldActivities.stepTick(tickSnap.lastStepSeconds, nowMs)
    let drillsProcessed =
      kernelTickMutated || this.pendingHomesteadDrillDrain
        ? (() => {
            this.pendingHomesteadDrillDrain = false
            return processDuongThanhDrillCompletedEvents({ slices: this.slices, kernel: this.kernel, nowMs, rng: this.random })
          })()
        : 0
    const simProgressChanged =
      this.slices.player.totalInsightGained !== insightBeforeSim ||
      this.slices.player.combatExp !== combatExpBeforeSim

    const wholeSimSeconds = Math.floor(tickSnap.elapsedSimSeconds + 1e-9)
    const elapsedWholeDelta = Math.max(0, wholeSimSeconds - this.lastWholeSimSeconds)
    this.lastWholeSimSeconds = wholeSimSeconds
    const cadence = stepSessionCoordinator1Hz({
      elapsedWholeDelta, slices: this.slices, kernel: this.kernel, stepKernel1Hz: () => this.kernel.step1Hz(1),
      sectRegistry: this.sectRegistry, uiFeedback: this.uiFeedback, getSnapshot: () => this.getSnapshot(),
      autosaveAccumSec: this.autosaveAccumSec, autosaveIntervalSec: this.autosaveIntervalSec,
      canAutosave: Boolean(this.storage && !this.isSaveQuarantined()),
      onAutosave: () => { if (this.storage && !this.isSaveQuarantined()) this.runSaveNow(true) },
    })
    this.autosaveAccumSec = cadence.autosaveAccumSec
    if (cadence.kernel1HzMutated) {
      drillsProcessed += processDuongThanhDrillCompletedEvents({ slices: this.slices, kernel: this.kernel, nowMs, rng: this.random })
    }
    if (
      kernelTickMutated ||
      cadence.kernel1HzMutated ||
      drillsProcessed > 0 ||
      simProgressChanged ||
      cadence.xinfaJobsChanged ||
      cadence.chuThienChanged ||
      (elapsedWholeDelta > 0 && cadence.hasConsumableBuffs)
    ) {
      this.syncKernelToSlices(); this.syncM2Context()
    }
    this.uiFeedback.syncXinfaState(this.kernel)
    this.uiFeedback.syncRealmMilestone(this.slices.player.realmId)

    return buildSessionCombatSnapshot({
      slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, tickerSnap: tickSnap, nowMs, includeFrameEvents: true,
    })
  }

  getAutomaticRealmProgress(): AutomaticRealmProgressInfo {
    const unitStats =
      (this.kernel.hasModule(UNIT_STATS_MODULE_ID)
        ? this.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
        : undefined) ?? this.slices.unitStatsV3
    const bodyState = this.kernel.getDetachedSlice<BodyChaptersV3State>(BODY_MERIDIANS_MODULE_ID) ?? this.slices.bodyChaptersV3
    const xinfaState = this.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID) ?? this.slices.xinfaV3
    return evaluateAutomaticRealmProgress(unitStats, bodyState, xinfaState, this.slices.player.realmId)
  }

  getSnapshot(): WorldCombatStateSnapshot {
    return buildSessionCombatSnapshot({ slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, tickerSnap: this.ticker.getSnapshot(), nowMs: this.timeAuthority.now(), includeFrameEvents: false })
  }

  saveNow(): SaveEnvelopeV1 {
    return this.runSaveNow(false)
  }

  private runSaveNow(skipStrictValidation: boolean): SaveEnvelopeV1 {
    return execSessionSaveNow({
      isSaveQuarantined: this.isSaveQuarantined(),
      saveQuarantineReason: this.getSaveQuarantineReason(),
      nowMs: this.timeAuthority.now(),
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      syncKernelToSlices: () => this.syncKernelToSlices(),
      saveRaw: this.storage ? (env) => this.storage!.saveRaw(env) : undefined,
      skipStrictValidation,
    })
  }

  saveNowIfWritable(): SaveEnvelopeV1 | null {
    return this.isSaveQuarantined() ? null : this.saveNow()
  }

  dispatchKernelCommand(command: KernelCommand): KernelCommandResult {
    if (this.isInCombat() && isKernelCommandBlockedInCombat(command)) {
      return { ok: false, reason: IN_COMBAT_LOCK_REASON }
    }
    this.syncSessionMetaToKernel()
    const outcome = execSessionKernelCommand({
      kernel: this.kernel,
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      combatRuntime: this.combatRuntime,
      command,
      nowMs: this.timeAuthority.now(),
      inCombat: this.isInCombat(),
      rng: this.random,
    })
    if (outcome.syncPassives) {
      syncPassivePoolsAcrossSlicesAndKernel(this.kernel, this.slices, 'kernel_to_slices')
    }
    this.syncKernelToSlices()
    if (outcome.res.ok && outcome.needContextSync) this.syncM2Context()
    if (outcome.res.ok && command.moduleId === 'duong_thanh_v3' && command.action === 'run_drill' && command.payload?.source === 'homestead') {
      this.pendingHomesteadDrillDrain = true
    }
    this.uiFeedback.syncXinfaState(this.kernel)
    this.uiFeedback.syncRealmMilestone(this.slices.player.realmId)
    return outcome.res
  }

  dispatchV3Action(action: V3KernelAction): KernelCommandResult {
    return this.dispatchKernelCommand(toKernelCommand(action))
  }

  getLastOfflineReport(): OfflineSettlementReport | null { return this.lastOfflineReport ? structuredClone(this.lastOfflineReport) : null }
  getAssembledV3Stats(): AssembledUnitStats { return assembleKernelUnitStats(this.kernel) }
  exportV3UiContracts(worldMode: 'solo' | 'online_hub' | 'coop_instance' = 'solo'): V3OwnerUiContractsBundle {
    return buildSessionV3UiContracts({
      slices: this.slices,
      kernel: this.kernel,
      combatRuntime: this.combatRuntime,
      sectRegistry: this.sectRegistry,
      snapshot: this.getSnapshot(),
      nowMs: this.timeAuthority.now(),
      worldMode,
    })
  }
  getV3Policies() { return V3_DOMAIN_POLICIES }
  getExecutedRestorePhases(): readonly SaveRestorePhase[] { return [...this.executedRestorePhases] }
  consumeTelemetryEvents(): CombatTelemetryEvent[] { return this.combatRuntime.consumeTelemetryEvents() }
  getStoryFlagsReadonly(): Readonly<Record<string, boolean>> { return this.slices.world.storyFlags }
  getActiveKyNgoSpawnReadonly() {
    const active = this.slices.wuxiaContent?.kyNgoV1?.activeSpawn
    return active && this.timeAuthority.now() < active.expiresAtMs ? active : null
  }
  getActiveEncounterRenderInput(): ActiveEncounterRenderInput {
    return buildActiveEncounterRenderInput(this.slices, this.timeAuthority.now())
  }
  shouldSkipKyNgoPoll(): boolean { return KyNgoHelper.shouldSkipKyNgoPoll(this.slices, this.timeAuthority.now()) }
  drainUiFeedbackEvents(): readonly SessionUiFeedbackEvent[] { this.uiFeedback.syncXinfaState(this.kernel); return this.uiFeedback.drain() }
  getDetachedSlices(): SaveV1SlicesBundle {
    this.syncKernelToSlices()
    return structuredClone(this.slices)
  }
  getUnlockedRelayCount(): number { return this.slices.world.unlockedRelayStationIds.length }
  exportClockAndPlayerSlices(): { readonly clock: ClockSlice; readonly player: PlayerSlice; readonly combat: CombatSlice } {
    return exportDetachedBaseSlices(this.slices)
  }

  equipCultivationMethod(id: string) { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execEquipCultivationMethod(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  equipCombatBox(id: string) {
    if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }
    const r = M2.execEquipCombatBox(this.slices, id, this.sectRegistry)
    if (r.ok) { syncCombatKitSkillsToXinfaKernel(this.kernel, this.slices, this.sectRegistry, true); this.syncKernelToSlices() }
    this.syncM2Context()
    return r
  }
  upgradeCombatBoxLevel(id: string) { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execUpgradeCombatBoxLevel(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  switchProfessionMethod(id: string) { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execSwitchProfessionMethod(this.slices, id, this.timeAuthority.now()); this.syncM2Context(); return r }
  upgradeHeartMethodNode(scope: 'combat' | 'profession', techId: string, nodeId: string) {
    if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON, newLevel: 0, insightSpent: 0, insightRefundedByTalent: 0 }
    const r = M2.execUpgradeHeartMethodNode(this.slices, scope, techId, nodeId, this.random, this.sectRegistry)
    if (r.ok) { syncPassivePoolsAcrossSlicesAndKernel(this.kernel, this.slices, 'slices_to_kernel'); this.syncKernelToSlices() }
    this.syncM2Context()
    return r
  }
  respecHeartMethodNodes(scope: 'combat' | 'profession', techId: string) { if (this.isInCombat()) return { ok: false, refundedInsight: 0, revokedPassiveIds: [] }; const r = M2.execRespecHeartMethodNodes(this.slices, scope, techId, this.sectRegistry); this.syncM2Context(); return r }
  advanceBodyRefinement() { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execAdvanceBodyRefinement(this.slices); this.syncM2Context(); return r }
  unlockBodyMeridian(id: string) { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execUnlockBodyMeridian(this.slices, id); this.syncM2Context(); return r }
  advanceNineTurns() { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execAdvanceNineTurns(this.slices); this.syncM2Context(); return r }
  upgradeFiveOrgan(id: string) { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execUpgradeFiveOrgan(this.slices, id); this.syncM2Context(); return r }
  advanceHiddenBodyTrial(realmId: RealmId): ReturnType<typeof M2.execAdvanceHiddenBodyTrial> { if (this.isInCombat()) return { ok: false, reason: IN_COMBAT_LOCK_REASON }; const r = M2.execAdvanceHiddenBodyTrial(this.slices, realmId); this.syncM2Context(); return r }
  runNguCanTraining(gameId: NguCanTrainingGameId, awarded: boolean) {
    if (this.isInCombat()) return { status: 'failed' as const, staminaDeducted: 0, statGained: 0, successesToday: 0, dailyRemaining: 0 }
    const r = M2.execNguCanTraining(this.slices, gameId, awarded, this.timeAuthority.now()); this.syncM2Context(); return r
  }
  rollStarterTalentDraft() { const r = M2.rollStarterTalentIfNeeded(this.slices, this.random); this.syncM2Context(); return r }
  chooseStarterTalent(id: string, replaceIdx?: number) { const r = M2.execPickBreakthroughTalent(this.slices, id, replaceIdx); this.syncM2Context(); return r }
  applyCharacterCreation(draft: CharacterCreationDraft): SaveEnvelopeV1 {
    this.clearSaveQuarantineState()
    applyCharacterCreationToSlices(this.slices, draft, this.random)
    this.kernel.restoreSlices(this.slices as unknown as Record<string, unknown>, this.timeAuthority.now())
    syncCharacterCreationToKernel(this.kernel, this.slices); syncKernelToSlices(this.kernel, this.slices)
    this.syncM2Context(); this.syncZoneRuntimeAfterTravel(); this.uiFeedback.resetBaseline(this.kernel, this.slices.player.realmId)
    return this.saveNow()
  }
  startNewCharacter(draft: CharacterCreationDraft, nowMsOverride?: number): SaveEnvelopeV1 {
    const nowMs = nowMsOverride ?? this.timeAuthority.now()
    this.clearSaveQuarantineState()
    this.slices = prepareNewCharacterSlices({ defaultZone: this.defaultZone, draft, kernel: this.kernel, nowMs, rng: this.random })
    this.lastOfflineReport = null
    this.resetRuntimeOnly(nowMs)
    return this.saveNow()
  }
  pickBreakthroughTalent(id: string, replaceIdx?: number) { if (this.isInCombat()) return false; const r = M2.execPickBreakthroughTalent(this.slices, id, replaceIdx); this.syncM2Context(); return r }
  equipBagItem(instanceId: string) { const r = GearForge.execEquipmentSlotMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), kind: 'equip', instanceId }); this.syncM2Context(); return r }
  unequipEquipmentSlot(slotId: M2.EquipmentSlotId) { const r = GearForge.execEquipmentSlotMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), kind: 'unequip', slotId }); this.syncM2Context(); return r }
  enhanceEquipmentSlot(slotId: M2.EquipmentSlotId) { const r = GearForge.execEquipmentSlotMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), kind: 'enhance', slotId }); this.syncM2Context(); return r }
  switchEquipmentPage(pageIndex: number) { const r = GearForge.execSwitchEquipmentPage({ slices: this.slices, kernel: this.kernel, pageIndex, inCombat: this.isInCombat() }); this.syncM2Context(); return r }
  unlockEquipmentPage() { const r = GearForge.execUnlockEquipmentPage({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat() }); this.syncM2Context(); return r }
  unlockBagPage() { const r = GearForge.execUnlockBagPage({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat() }); if (r.ok) this.syncM2Context(); return r }
  unlockStoragePage() { const r = GearForge.execUnlockStoragePage({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat() }); if (r.ok) this.syncM2Context(); return r }
  upgradeBasicSkill(skillId: string): KernelCommandResult {
    const res = this.kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'upgrade_basic_skill', payload: { skillId } })
    if (res.ok) {
      if (this.slices.xinfaV3 && typeof res.data?.newLevel === 'number') {
        ;(this.slices.xinfaV3.basicSkillLevelsById ??= {})[skillId] = res.data.newLevel
      }
      buildAndSyncM2Context({ slices: this.slices, sectRegistry: this.sectRegistry, combatRuntime: this.combatRuntime, kernel: this.kernel, nowMs: this.timeAuthority.now(), getNowMs: () => this.timeAuthority.now(), previewMainHeartScrollId: this.previewMainHeartScrollId })
      this.uiFeedback.syncXinfaState(this.kernel)
    }
    return res
  }
  upgradeMount(options?: { readonly bypassTownCheck?: boolean }) { const r = MarketMount.execUpgradeMountAtMaPhu({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), bypassTownCheck: options?.bypassTownCheck }); this.syncM2Context(); return r }
  forgeEquipment(input: { readonly blueprintId: string; readonly slotId?: CombatEquipmentSlotId; readonly weaponType?: WeaponQualificationKey; readonly mineralId?: string; readonly minigameGrade?: 'pass' | 'good' | 'perfect'; readonly instanceId: string }) {
    const r = GearForge.execForgeEquipmentReal({ ...input, slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), rng: this.random })
    if (r.ok) {
      if (this.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) this.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'mark_homestead_activity_done' })
      recordRealGameplayAction({ slices: this.slices, kernel: this.kernel, event: 'forge_crafted', nowMs: this.timeAuthority.now(), rng: this.random })
      this.syncM2Context()
    }
    return r
  }
  washEquipment(instanceId: string, options?: { readonly lockedIndices?: readonly number[]; readonly commitImmediately?: boolean }) { const r = GearForge.execPostForgeMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), nowMs: this.timeAuthority.now(), rng: this.random, kind: 'wash', instanceId, ...options }); this.syncM2Context(); return r }
  commitForgePreview(instanceId?: string) { if (this.isInCombat()) return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }; const r = M2.commitForgePreview(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId); if (r.ok) syncEquipmentToKernelV3(this.kernel, this.slices); this.syncM2Context(); return r }
  discardForgePreview() { const ok = M2.discardForgePreview(M2.ensureM2SlicesPresent(this.slices).equipment); if (ok) this.syncM2Context(); return ok }
  refineEquipment(instanceId: string) { const r = GearForge.execPostForgeMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), nowMs: this.timeAuthority.now(), rng: this.random, kind: 'refine', instanceId }); this.syncM2Context(); return r }
  dissolveEquipment(instanceId: string) { const r = GearForge.execPostForgeMutation({ slices: this.slices, kernel: this.kernel, inCombat: this.isInCombat(), nowMs: this.timeAuthority.now(), rng: this.random, kind: 'dissolve', instanceId }); if (r.ok) this.syncM2Context(); return r }
  toggleEquipmentItemLock(instanceId: string) { const r = M2.toggleEquipmentItemLock(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId); if (r.ok) this.syncM2Context(); return r }
  assignQuickbarSlot(slotIndex: number, itemId: string | null) { const r = assignEquipmentQuickbarSlot(M2.ensureM2SlicesPresent(this.slices).equipment, slotIndex, itemId); if (r.ok) { this.syncM2Context(); this.saveNowIfWritable() } return r }
  reconcileOnlineMarketDelivery(input: MarketMount.ReconcileOnlineMarketDeliveryPayload) { const r = MarketMount.execReconcileOnlineMarketDelivery({ ...input, slices: this.slices, kernel: this.kernel, nowMs: this.timeAuthority.now() }); if (r.ok) this.syncM2Context(); return r }
  buyFromMerchant(entryId: string, instanceId: string) { return execSessionBuyFromMerchant({ slices: this.slices, kernel: this.kernel, sectRegistry: this.sectRegistry, entryId, instanceId, nowMs: this.timeAuthority.now(), rng: this.random, impartScroll: (id) => this.impartHeartMethodScroll(id), syncM2Context: () => this.syncM2Context() }) }
  resolveMerchantUnitCost(entryId: string, baseSilver: number) { return MarketMount.execResolveMerchantUnitCost({ slices: this.slices, sectRegistry: this.sectRegistry, entryId, baseSilver }) }
  getSectStateSnapshot() { return M3.execGetSectStateSnapshot(this.slices, this.sectRegistry, this.timeAuthority.now(), readActiveXinfaPassiveIds(this.kernel)) }
  advanceSectTrial(sectId: string, steps = 1, branch?: string) { return M3.execAdvanceSectTrial(this.slices, this.sectRegistry, sectId, steps, branch) }
  impartHeartMethodScroll(scrollId: string): KernelCommandResult {
    return KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId) ? { ok: false, reason: 'ky_ngo_exclusive_scroll' } : this.dispatchKernelCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId, enforceWuXingGate: true } })
  }
  enrollSect(sectId: string, branch?: string, starterCombatKitId?: string) {
    return execSessionEnrollSect({ slices: this.slices, kernel: this.kernel, sectRegistry: this.sectRegistry, inCombat: this.isInCombat(), sectId, nowMs: this.timeAuthority.now(), branch, starterCombatKitId, syncSessionMetaToKernel: () => this.syncSessionMetaToKernel(), syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context() })
  }
  performSectAction(cmd: M3.SectActionCommand) {
    return execSessionPerformSectAction({ slices: this.slices, kernel: this.kernel, sectRegistry: this.sectRegistry, inCombat: this.isInCombat(), cmd, nowMs: this.timeAuthority.now(), random: this.random, impartHeartMethodScroll: (id) => this.impartHeartMethodScroll(id), syncSessionMetaToKernel: () => this.syncSessionMetaToKernel(), syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context() })
  }
  evaluateSectMerchantPrice(itemId: string, baseSilver: number) { return M3.execEvaluateSectMerchantPrice(this.slices, this.sectRegistry, itemId, baseSilver) }
  canTraversePortal(portalId: string): M3.PortalTravelOutcome { return M3.execCanTraverseWorldPortal(this.slices, portalId, this.sectRegistry, this.isInCombat()) }
  canFastTravelRelay(destinationZoneId: ZoneId): M3.PortalTravelOutcome { return M3.execCanFastTravelRelay(this.slices, destinationZoneId, this.sectRegistry, this.isInCombat()) }
  canTeleportViaBoat(destinationZoneId: ZoneId): M3.PortalTravelOutcome { return M3.execCanTeleportViaBoat(this.slices, destinationZoneId, this.sectRegistry, this.isInCombat()) }
  canTeleportToZone(targetZoneId: ZoneId): M3.PortalTravelOutcome { return M3.execCanTeleportToZone(this.slices, targetZoneId, this.sectRegistry, this.isInCombat()) }
  resetSpawnToHomeIsland(nowMsOverride?: number): void { const nowMs = nowMsOverride ?? this.timeAuthority.now(); const from = this.slices.world.currentZoneId; execResetRestoredSessionToHomeIsland(this.slices, this.defaultZone, { kernel: this.kernel, combatRuntime: this.combatRuntime, nowMs, rng: this.random, syncZoneRuntime: () => this.syncZoneRuntimeAfterTravel(nowMs, from), syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context() }) }
  private commitTravelOutcome(r: M3.PortalTravelOutcome, fromZoneId?: ZoneId): M3.PortalTravelOutcome {
    if (r.ok) { this.slices.player.isCultivatingChuThien = false; this.syncM2Context(); this.syncZoneRuntimeAfterTravel(this.timeAuthority.now(), fromZoneId); recordRealGameplayAction({ slices: this.slices, kernel: this.kernel, event: 'zone_transition', nowMs: this.timeAuthority.now(), rng: this.random }) }
    return r
  }
  private runZoneTravel(exec: () => M3.PortalTravelOutcome): M3.PortalTravelOutcome {
    if (this.isInCombat()) return { ok: false, reason: 'locked_in_combat' }
    const from = this.slices.world.currentZoneId
    return this.commitTravelOutcome(exec(), from)
  }
  traverseWorldPortal(portalId: string) { return this.runZoneTravel(() => M3.execTraverseWorldPortal(this.slices, portalId, this.sectRegistry)) }
  fastTravelRelay(targetRelayId: string) { return this.runZoneTravel(() => M3.execFastTravelRelay(this.slices, targetRelayId, this.sectRegistry, this.kernel)) }
  teleportViaBoat(targetZoneId: ZoneId) { return this.runZoneTravel(() => M3.execTeleportViaBoat(this.slices, targetZoneId, this.sectRegistry, this.kernel)) }
  teleportToZone(targetZoneId: ZoneId) { return this.runZoneTravel(() => M3.execTeleportToZone(this.slices, targetZoneId, this.sectRegistry)) }
  respawnPlayer(targetZoneId?: ZoneId): M3.PortalTravelOutcome {
    return execSessionRespawnPlayer({
      slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, worldActivities: this.worldActivities, targetZoneId,
      nowMs: this.timeAuthority.now(), isSaveQuarantined: this.isSaveQuarantined(),
      syncSessionMetaToKernel: () => this.syncSessionMetaToKernel(), syncM2Context: () => this.syncM2Context(),
      commitTravelOutcome: (r, fromZoneId) => this.commitTravelOutcome(r, fromZoneId), saveNow: () => this.saveNow(),
    })
  }
  interactWorldNpc(npcId: string) { return M3.execInteractWorldNpc(this.slices, npcId, this.sectRegistry) }
  getResolvedWorldZone(zoneId: ZoneId) { return M3.getResolvedZoneDef(zoneId) }
  listResolvedTravelZones() { return M3.listResolvedTravelZones() }
  getZoneGuidanceRoute(targetZoneId: ZoneId) { return M3.execGetZoneGuidanceRoute(this.slices, targetZoneId) }
  getProgressionBottlenecks() { return buildSessionProgressionBottlenecks(this.slices, this.sectRegistry, this.kernel) }
  getLastDefeatTelemetryReport() { return this.combatRuntime.getLastDefeatTelemetryReport() }
  dismissDefeatTelemetryReport() { this.combatRuntime.dismissDefeatTelemetryReport() }
  getM4Snapshot() { return M4.execGetM4Snapshot(this.slices, this.sectRegistry, this.timeAuthority.now()) }
  performM4Action(cmd: M4.M4ActionCommand) {
    const nowMs = this.timeAuthority.now()
    const r = M4.execPerformM4Action({ slices: this.slices, cmd, sectRegistry: this.sectRegistry, nowMs, kernel: this.kernel, rng: this.random })
    if (r.ok) {
      if (cmd.kind === 'world_harvest_node') {
        recordRealGameplayAction({ slices: this.slices, kernel: this.kernel, event: 'world_node_gathered', nowMs, rng: this.random })
      }
      this.syncM2Context()
    }
    return r
  }
  getM5Snapshot() { return M5.execGetM5Snapshot(this.slices, this.timeAuthority.now(), this.kernel) }
  performM5Action(cmd: M5.M5ActionCommand) {
    this.syncSessionMetaToKernel()
    const r = M5.execPerformM5Action({ slices: this.slices, cmd, nowMs: this.timeAuthority.now(), roll01: this.random, kernel: this.kernel })
    if (r.ok) {
      this.syncSessionMetaToKernel()
      this.syncM2Context()
    }
    return r
  }
  getM6Snapshot() { this.syncKernelToSlices(); return M6.execGetM6Snapshot(this.slices, this.sectRegistry, this.timeAuthority.now(), this.kernel) }
  performM6Action(cmd: M6.M6ActionCommand) {
    if (cmd.kind === 'dungeon_abandon' && (this.getActiveDungeonArena() || isDungeonInstanceZoneId(this.slices.world.currentZoneId))) {
      const d = this.retreatDungeonArena(); if (d.ok) this.syncM2Context()
      return d.ok ? { ok: true, ...(d.previousZoneId ? { details: { previousZoneId: d.previousZoneId } } : {}) } : { ok: false, reason: 'no_active_dungeon' }
    }
    this.syncSessionMetaToKernel()
    const nowMs = this.timeAuthority.now()
    const r = M6.execPerformM6Action({ slices: this.slices, cmd, sectRegistry: this.sectRegistry, nowMs, kernel: this.kernel, rng: this.random })
    if (r.ok) {
      if (cmd.kind === 'dungeon_complete') {
        recordRealGameplayAction({ slices: this.slices, kernel: this.kernel, event: 'dungeon_cleared', nowMs, rng: this.random })
      }
      this.syncM2Context()
    }
    return r
  }
  getM7Snapshot() { return M7.execGetM7Snapshot(this.slices, this.shardHub, this.defaultZone, this.timeAuthority.now()) }
  performM7Action(cmd: M7.M7ActionCommand) { const r = M7.execPerformM7Action({ slices: this.slices, hub: this.shardHub, sectRegistry: this.sectRegistry, defaultZone: this.defaultZone, cmd, nowMs: this.timeAuthority.now(), kernel: this.kernel }); if (r.ok) this.syncM2Context(); return r }
  upgradeDuTienDaoHomestead(): KernelCommandResult {
    const r = execUpgradeDuTienDaoHomestead({ kernel: this.kernel, slices: this.slices })
    if (r.ok) { this.syncKernelToSlices(); this.syncM2Context() }
    return r
  }
  toggleChuThienCultivation(): KernelCommandResult {
    return execUnifiedChuThienToggle({
      slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime,
      stopMove: () => this.dispatchCommand({ kind: 'stop_move' }), inCombat: this.isInCombat(),
      nowMs: this.timeAuthority.now(), rng: this.random,
      syncKernelToSlices: () => this.syncKernelToSlices(), syncM2Context: () => this.syncM2Context(),
    })
  }
  enterDungeonArena(dungeonId: string): { ok: boolean; reason?: string; state?: DungeonArenaState } { return this.worldActivities.enterDungeonArena(dungeonId) }
  getActiveDungeonArena(): DungeonArenaState | null { return this.worldActivities.getActiveDungeonArena() }
  retreatDungeonArena(): { ok: boolean; previousZoneId?: string } { return this.worldActivities.retreatDungeonArena() }
  startSectExitTrial(formationId: string): { ok: boolean; reason?: string; state?: SectExitTrialState } { return this.worldActivities.startSectExitTrial(formationId) }
  getActiveSectExitTrial(): SectExitTrialState | null { return this.worldActivities.getActiveSectExitTrial() }
  retreatSectExitTrial() { return this.worldActivities.retreatSectExitTrial() }
  startEscortConvoy(routeId: string): { ok: boolean; reason?: string; state?: ConvoyEscortState } { return this.worldActivities.startEscortConvoy(routeId) }
  getActiveEscortConvoy(): ConvoyEscortState | null { return this.worldActivities.getActiveEscortConvoy() }
  abandonEscortConvoy(): { ok: boolean; depositLost: number } { return this.worldActivities.abandonEscortConvoy() }
  claimPrologueMilestone(milestoneId: string): { ok: boolean; reason?: string } { return this.worldActivities.claimPrologueMilestone(milestoneId) }
  interactNpcPort(action: NpcPortRequest): NpcPortResult { return this.worldActivities.interactNpcPort(action) }
  getNpcAffinity(npcId: string): number { return this.worldActivities.getNpcAffinity(npcId) }
  recordNpcDialogueAffinityOnce(npcId: string, nodeId: string, delta: number): NpcDialogueAffinityOnceResult { return this.worldActivities.recordNpcDialogueAffinityOnce(npcId, nodeId, delta) }
  getGrantedNpcDialogueNodeIds(npcId: string): readonly string[] { return this.worldActivities.getGrantedNpcDialogueNodeIds(npcId) }
  private applySectExitTrialVictoryClear(): void {
    const owned = this.kernel.hasModule(XINFA_MODULE_ID) ? (this.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? []) : (this.slices.xinfaV3?.ownedScrollIds ?? [])
    M3.execPerformSectAction(this.slices, this.sectRegistry, { kind: 'duty', dutyId: 'clear_lawful_exit' }, this.timeAuthority.now(), owned, readActiveXinfaPassiveIds(this.kernel))
    this.syncSessionMetaToKernel(); this.syncKernelToSlices(); this.syncM2Context()
  }
  private syncZoneRuntimeAfterTravel(nowMs = this.timeAuthority.now(), fromZoneId?: ZoneId): void {
    const zone = M3.getResolvedZoneDef(this.slices.world.currentZoneId) ?? this.defaultZone
    this.slices.combat.autoCombatEnabled = false
    this.combatRuntime.resetZoneRuntime(zone, this.slices.player, this.slices.world, this.slices.combat, nowMs)
    this.worldActivities.syncDynamicActorsAfterZoneReset()
    if (!isDungeonInstanceZoneId(zone.id) && !(fromZoneId && isDungeonInstanceZoneId(fromZoneId)) && KyNgoHelper.resolveSessionWorldMode(this.slices) === 'solo') {
      KyNgoHelper.execRollOrFetchLocalKyNgo({ slices: this.slices, kernel: this.kernel, userId: this.slices.player.characterName || 'guest', nowMs })
    }
  }

  getKyNgoSnapshot() { return KyNgoHelper.execGetKyNgoSnapshot(this.slices, this.kernel, this.timeAuthority.now()) }
  rollOrFetchActiveKyNgoSpawn(userId = this.slices.player.characterName || 'guest', weather?: string | null) {
    return KyNgoHelper.execRollOrFetchLocalKyNgo({ slices: this.slices, kernel: this.kernel, userId, nowMs: this.timeAuthority.now(), weather })
  }
  markKyNgoSpawnEngaged(graceMs?: number): boolean { return KyNgoHelper.execMarkKyNgoEngaged(this.slices, this.timeAuthority.now(), graceMs) }
  resolveKyNgoChoice(choiceId: string, opts?: { readonly minigamePassed?: boolean; readonly combatWon?: boolean }) {
    this.syncSessionMetaToKernel()
    const res = KyNgoHelper.execResolveLocalKyNgoChoice({ slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, choiceId, nowMs: this.timeAuthority.now(), ...opts })
    this.syncKernelToSlices(); this.syncM2Context()
    return res
  }
  applyRemoteKyNgoOutcome(outcome: KyNgoResolutionOutcome, activeSpawn: KyNgoActiveSpawn | null) {
    this.syncSessionMetaToKernel()
    const kyNgo = KyNgoHelper.ensureKyNgoSlicePresent(this.slices, this.timeAuthority.now())
    kyNgo.activeSpawn = activeSpawn ? structuredClone(activeSpawn) : null
    if (typeof outcome.nextRollEligibleAtMs === 'number' && Number.isFinite(outcome.nextRollEligibleAtMs)) kyNgo.nextRollEligibleAtMs = Math.max(0, Math.trunc(outcome.nextRollEligibleAtMs))
    if (outcome.completedStepId && !kyNgo.completedStepIds.includes(outcome.completedStepId)) kyNgo.completedStepIds.push(outcome.completedStepId)
    if (outcome.awardedScrollId && !kyNgo.claimedManualScrollIds.includes(outcome.awardedScrollId)) kyNgo.claimedManualScrollIds.push(outcome.awardedScrollId)
    const res = KyNgoHelper.execApplyKyNgoOutcomeEffects({ slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, outcome, nowMs: this.timeAuthority.now() })
    this.syncKernelToSlices(); this.syncM2Context()
    return res
  }
  syncRemoteKyNgoActiveSpawn(activeSpawn: KyNgoActiveSpawn | null, nextRollEligibleAtMs?: number): void {
    const kyNgo = KyNgoHelper.ensureKyNgoSlicePresent(this.slices, this.timeAuthority.now())
    kyNgo.activeSpawn = activeSpawn ? structuredClone(activeSpawn) : null
    if (typeof nextRollEligibleAtMs === 'number' && Number.isFinite(nextRollEligibleAtMs)) kyNgo.nextRollEligibleAtMs = Math.max(0, Math.trunc(nextRollEligibleAtMs))
  }
  consumeActiveKyNgoSpawn(reason = 'modal_dismissed') {
    return KyNgoHelper.execConsumeKyNgoOnAbort({ slices: this.slices, kernel: this.kernel, nowMs: this.timeAuthority.now(), reason })
  }
  performDailyDangHuongKarma() {
    const res = KyNgoHelper.execPerformDailyDangHuongKarma({ slices: this.slices, kernel: this.kernel, nowMs: this.timeAuthority.now() })
    if (res.ok) { this.syncKernelToSlices(); this.syncM2Context() }
    return res
  }
  triggerScriptedDefeat(sourceId: string, reasonKey: string): boolean {
    const ok = KyNgoHelper.execTriggerScriptedDefeat({ slices: this.slices, kernel: this.kernel, combatRuntime: this.combatRuntime, sourceId, reasonKey, nowMs: this.timeAuthority.now() })
    if (ok) { this.syncKernelToSlices(); this.syncM2Context() }
    return ok
  }
  forceSpawnKyNgoStepForTesting(stepId: KyNgoStepId, opts?: { readonly zoneId?: string; readonly position?: { readonly x: number; readonly y: number } }) {
    return KyNgoHelper.execForceSpawnKyNgoStep({ slices: this.slices, stepId, zoneId: opts?.zoneId, position: opts?.position, nowMs: this.timeAuthority.now() })
  }
  startKyNgoCombatTrial(choiceId: string) { return this.worldActivities.startKyNgoCombatTrial(choiceId) }
  getActiveKyNgoCombatTrial() { return this.worldActivities.getActiveKyNgoCombatTrial() }
  consumePendingKyNgoCombatResolution(): KyNgoHelper.KyNgoPendingCombatResolution | null { const r = this.pendingKyNgoCombatResolution; this.pendingKyNgoCombatResolution = null; return r }
  private handleKyNgoCombatTrialSettled(settlement: KyNgoCombatTrialSettlement): void {
    if (KyNgoHelper.resolveSessionWorldMode(this.slices) === 'solo') {
      const res = this.resolveKyNgoChoice(settlement.choiceId, KyNgoHelper.resolveKyNgoCombatTrialSettlementOpts(settlement))
      this.pendingKyNgoCombatResolution = { kind: 'resolved', settlement, outcome: res.outcome }
    } else this.pendingKyNgoCombatResolution = { kind: 'pending_remote', settlement }
  }
  setPreviewMainHeartScrollId(scrollId: string | null): void {
    const next = scrollId && scrollId !== 'off' ? scrollId : null
    if (this.previewMainHeartScrollId === next) return
    this.previewMainHeartScrollId = next; this.syncM2Context()
  }
  private syncSessionMetaToKernel(): void { syncSessionMetaToKernel(this.kernel, this.slices) }
  private syncKernelToSlices(): void { syncKernelToSlices(this.kernel, this.slices) }
  private syncM2Context(): void {
    this.syncSessionMetaToKernel(); this.syncKernelToSlices()
    this.uiFeedback.syncRealmMilestone(this.slices.player.realmId)
    buildAndSyncM2Context({ slices: this.slices, sectRegistry: this.sectRegistry, combatRuntime: this.combatRuntime, kernel: this.kernel, nowMs: this.timeAuthority.now(), getNowMs: () => this.timeAuthority.now(), previewMainHeartScrollId: this.previewMainHeartScrollId })
  }

  private resetRuntimeOnly(nowMs: number): void {
    this.lastWholeSimSeconds = 0
    this.autosaveAccumSec = 0
    this.ticker.resetRuntime()
    this.pendingKyNgoCombatResolution = null
    this.pendingHomesteadDrillDrain = false
    this.kernel.resetAllRuntime()
    this.worldActivities.resetRuntime()
    M2.ensureM2SlicesPresent(this.slices)
    this.syncM2Context()
    this.uiFeedback.resetBaseline(this.kernel, this.slices.player.realmId)
    const zone = M3.getResolvedZoneDef(this.slices.world.currentZoneId) ?? this.defaultZone
    if (!isPositionAllowedForSafeRest(this.slices.world.currentZoneId, this.slices.world.position)) {
      this.slices.player.isCultivatingChuThien = false
    }
    this.combatRuntime.resetZoneRuntime(zone, this.slices.player, this.slices.world, this.slices.combat, nowMs)
  }
}
