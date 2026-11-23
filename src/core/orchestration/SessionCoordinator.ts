// Headless session lifecycle orchestrator enforcing restore_slices -> reset_runtime -> settle_offline,
// 60Hz world combat / breakthrough arena simulation, 1Hz idle/autosave cadence, and Save v1 M1/M2 parity.

import type { BreakthroughArenaRuntime } from '../breakthrough/BreakthroughArenaRuntime'
import {
  beginBreakthroughAttempt,
  evaluatePlayerBreakthroughGate,
  updateBreakthroughCheckpointProgress,
  type BeginBreakthroughParams,
  type BeginBreakthroughResult,
} from '../breakthrough/BreakthroughGate'
import type { BreakthroughArenaCommand, BreakthroughArenaSnapshot, BreakthroughGateEligibility, BreakthroughOutcome } from '../contracts/breakthrough'
import type { CombatCommand, CombatTelemetryEvent } from '../contracts/combat'
import type { NguCanTrainingGameId } from '../contracts/progression'
import type { RealmId } from '../foundation/realm'
import type { ClockSlice, CombatSlice, OfflineSettlementReport, PlayerSlice, SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import { MAX_BACKGROUND_TAB_STEP_SECONDS } from '../foundation/clock'
import { SAVE_RESTORE_PHASES, SAVE_SCHEMA_VERSION, type SaveEnvelopeV1, type SaveRestorePhase } from '../foundation/saveContracts'
import { OfflineProgressSystem } from '../idle/OfflineProgressSystem'
import { SimulationTicker } from '../idle/SimulationTicker'
import { TimeAuthority } from '../idle/TimeAuthority'
import type { ZoneId } from '../foundation/ids'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import {
  buildAndSyncM2Context,
  buildSessionProgressionBottlenecks,
  createBreakthroughArenaRuntime,
  createDefaultMartialSectRegistry,
  createSessionCombatRuntime,
  exportDetachedBaseSlices,
  settleOrRetreatBreakthrough,
  settleSessionOfflineDomains,
  stepSessionSimulationFrame,
} from './SessionCoordinatorHelpers'
import { LocalAuthoritativeShardHub } from '../multiplayer/LocalAuthoritativeShardHub'
import * as M2 from './SessionM2Actions'
import * as M3 from './SessionM3Actions'
import * as M4 from './SessionM4Actions'
import * as M5 from './SessionM5Actions'
import * as M6 from './SessionM6Actions'
import * as M7 from './SessionM7Actions'
import { createInitialSessionSlices, parseAndValidateRestoreBundle } from './SessionRestoreHelper'

const DEFAULT_AUTOSAVE_INTERVAL_SECONDS = 30

export interface SessionSaveStoragePort {
  loadRaw(): unknown | null
  saveRaw(envelope: SaveEnvelopeV1): void
}

export interface SessionCoordinatorDeps {
  readonly timeAuthority?: TimeAuthority
  readonly storage?: SessionSaveStoragePort
  readonly walkabilityPort?: ZoneWalkabilityPort
  readonly sectRegistry?: MartialSectRegistry
  readonly random?: () => number
  readonly autosaveIntervalSeconds?: number
  readonly defaultZone?: WorldZoneDef
}

export interface RestoreSessionResult {
  readonly restored: boolean
  readonly offlineReport: OfflineSettlementReport | null
  readonly errors: readonly string[]
  readonly executedPhases: readonly SaveRestorePhase[]
}

export class SessionCoordinator {
  readonly timeAuthority: TimeAuthority
  readonly ticker: SimulationTicker
  readonly offlineSystem = new OfflineProgressSystem()
  readonly combatRuntime: WorldCombatRuntime
  readonly sectRegistry: MartialSectRegistry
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
  private activeBreakthroughArena: BreakthroughArenaRuntime | null = null
  private lastBreakthroughOutcome: BreakthroughOutcome | null = null

  constructor(deps: SessionCoordinatorDeps = {}) {
    M3.ensureDefaultWorldZonesRegistered()
    this.timeAuthority = deps.timeAuthority ?? new TimeAuthority()
    this.ticker = new SimulationTicker(this.timeAuthority, MAX_BACKGROUND_TAB_STEP_SECONDS)
    this.storage = deps.storage
    this.sectRegistry = deps.sectRegistry ?? createDefaultMartialSectRegistry()
    this.random = deps.random ?? Math.random
    this.autosaveIntervalSec = deps.autosaveIntervalSeconds ?? DEFAULT_AUTOSAVE_INTERVAL_SECONDS
    this.defaultZone = deps.defaultZone ?? STARTER_ZONE_DEF

    const nowMs = this.timeAuthority.now()
    this.slices = createInitialSessionSlices(nowMs, this.defaultZone)
    this.combatRuntime = createSessionCombatRuntime({
      walkabilityPort: deps.walkabilityPort,
      random: deps.random,
      clockSeconds: () => this.timeAuthority.nowSeconds(),
    })
    this.resetRuntimeOnly(nowMs)
  }

  bootOrRestore(nowMsOverride?: number): RestoreSessionResult {
    const raw = this.storage?.loadRaw() ?? null
    if (raw !== null) {
      const res = this.restoreAndSettle(raw, nowMsOverride)
      if (res.restored) return res
    }
    const nowMs = nowMsOverride ?? this.timeAuthority.now()
    this.slices = createInitialSessionSlices(nowMs, this.defaultZone)
    // Deterministic M1/M2 boot: starter talent rolls strictly via explicit rollStarterTalentDraft().
    this.lastOfflineReport = null
    this.resetRuntimeOnly(nowMs)
    return {
      restored: false,
      offlineReport: null,
      errors: raw === null ? [] : ['fallback_to_fresh_session'],
      executedPhases: [...this.executedRestorePhases],
    }
  }

  restoreAndSettle(rawEnvelope: unknown, nowMsOverride?: number): RestoreSessionResult {
    const parsed = parseAndValidateRestoreBundle(rawEnvelope, this.sectRegistry)
    if (!parsed.ok || !parsed.slices) {
      return { restored: false, offlineReport: null, errors: parsed.errors, executedPhases: [] }
    }

    const phases: SaveRestorePhase[] = []
    this.slices = parsed.slices
    phases.push(SAVE_RESTORE_PHASES[0])

    const nowMs = nowMsOverride ?? this.timeAuthority.now()
    this.resetRuntimeOnly(nowMs)
    phases.push(SAVE_RESTORE_PHASES[1])

    const report = settleSessionOfflineDomains({
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      offlineSystem: this.offlineSystem,
      nowMs,
    })
    this.lastOfflineReport = structuredClone(report)
    phases.push(SAVE_RESTORE_PHASES[2])

    this.executedRestorePhases = phases
    return { restored: true, offlineReport: structuredClone(report), errors: [], executedPhases: [...phases] }
  }

  dispatchCommand(cmd: CombatCommand): void {
    if (this.activeBreakthroughArena) return
    this.combatRuntime.dispatchCommand(cmd, this.slices.player, this.slices.world, this.slices.combat, this.timeAuthority.now())
  }

  stepFrame(rawDeltaMs?: number): WorldCombatStateSnapshot {
    const tickSnap = this.ticker.step(rawDeltaMs)
    const nowMs = tickSnap.lastWallMs
    stepSessionSimulationFrame({
      slices: this.slices,
      defaultZone: this.defaultZone,
      combatRuntime: this.combatRuntime,
      activeBreakthroughArena: this.activeBreakthroughArena,
      sectRegistry: this.sectRegistry,
      shardHub: this.shardHub,
      dtSeconds: tickSnap.lastStepSeconds,
      nowMs,
      onFinalizeBreakthrough: (status) => this.finalizeBreakthroughOutcome(status),
    })

    const wholeSimSeconds = Math.floor(tickSnap.elapsedSimSeconds + 1e-9)
    const elapsedWholeDelta = Math.max(0, wholeSimSeconds - this.lastWholeSimSeconds)
    this.lastWholeSimSeconds = wholeSimSeconds
    for (let sec = 0; sec < elapsedWholeDelta; sec += 1) {
      this.slices.clock.totalPlaySeconds += 1
      this.autosaveAccumSec += 1
      if (this.autosaveAccumSec >= this.autosaveIntervalSec) {
        this.autosaveAccumSec = 0
        if (this.storage) this.saveNow()
      }
    }

    return this.combatRuntime.buildDetachedSnapshot(this.slices.player, this.slices.world, this.slices.combat, tickSnap, nowMs, true)
  }

  getBreakthroughEligibility(): BreakthroughGateEligibility {
    return evaluatePlayerBreakthroughGate(this.slices.player)
  }

  enterBreakthroughArena(params: BeginBreakthroughParams): BeginBreakthroughResult {
    const { progression } = M2.ensureM2SlicesPresent(this.slices)
    const res = beginBreakthroughAttempt(this.slices.player, progression, this.slices.world, params)
    if (!res.accepted || !res.targetRealmId) return res
    this.instantiateArenaRuntime(res.targetRealmId, res.equipmentSuppressed ?? false, res.waveIndex ?? 1)
    return res
  }

  dispatchBreakthroughCommand(cmd: BreakthroughArenaCommand, dtSeconds = 0.016): BreakthroughArenaSnapshot | null {
    if (!this.activeBreakthroughArena) return null
    this.activeBreakthroughArena.dispatchCommand(cmd, dtSeconds)
    const snap = this.activeBreakthroughArena.getSnapshot()
    const { progression } = M2.ensureM2SlicesPresent(this.slices)
    updateBreakthroughCheckpointProgress(progression, snap.phase, snap.waveIndex)
    if (snap.outcome.status !== 'ongoing') {
      this.finalizeBreakthroughOutcome(snap.outcome.status)
    }
    return snap
  }

  getBreakthroughArenaSnapshot(): BreakthroughArenaSnapshot | null {
    return this.activeBreakthroughArena?.getSnapshot() ?? null
  }

  getLastBreakthroughOutcome(): BreakthroughOutcome | null {
    return this.lastBreakthroughOutcome ? structuredClone(this.lastBreakthroughOutcome) : null
  }

  getSnapshot(): WorldCombatStateSnapshot {
    return this.combatRuntime.buildDetachedSnapshot(this.slices.player, this.slices.world, this.slices.combat, this.ticker.getSnapshot(), this.timeAuthority.now(), false)
  }

  saveNow(): SaveEnvelopeV1 {
    const nowMs = this.timeAuthority.now()
    this.slices.clock.lastSavedWallMs = nowMs
    const envelope: SaveEnvelopeV1 = structuredClone({ version: SAVE_SCHEMA_VERSION, savedAtMs: nowMs, slices: this.slices })
    this.storage?.saveRaw(envelope)
    return structuredClone(envelope)
  }

  getLastOfflineReport(): OfflineSettlementReport | null { return this.lastOfflineReport ? structuredClone(this.lastOfflineReport) : null }
  getExecutedRestorePhases(): readonly SaveRestorePhase[] { return [...this.executedRestorePhases] }
  consumeTelemetryEvents(): CombatTelemetryEvent[] { return this.combatRuntime.consumeTelemetryEvents() }
  getDetachedSlices(): SaveV1SlicesBundle { return structuredClone(this.slices) }
  exportClockAndPlayerSlices(): { readonly clock: ClockSlice; readonly player: PlayerSlice; readonly combat: CombatSlice } {
    return exportDetachedBaseSlices(this.slices)
  }

  equipCultivationMethod(id: string) { const r = M2.execEquipCultivationMethod(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  equipCombatBox(id: string) { const r = M2.execEquipCombatBox(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  upgradeCombatBoxLevel(id: string) { const r = M2.execUpgradeCombatBoxLevel(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  switchProfessionMethod(id: string) { const r = M2.execSwitchProfessionMethod(this.slices, id, this.timeAuthority.now()); this.syncM2Context(); return r }
  upgradeHeartMethodNode(scope: 'combat' | 'profession', techId: string, nodeId: string) { const r = M2.execUpgradeHeartMethodNode(this.slices, scope, techId, nodeId, this.random, this.sectRegistry); this.syncM2Context(); return r }
  respecHeartMethodNodes(scope: 'combat' | 'profession', techId: string) { const r = M2.execRespecHeartMethodNodes(this.slices, scope, techId, this.sectRegistry); this.syncM2Context(); return r }
  equipPassive(id: string) { const r = M2.execEquipSharedPassive(this.slices, id, this.sectRegistry); this.syncM2Context(); return r }
  unequipPassive(id: string) { const r = M2.execUnequipSharedPassive(this.slices, id); this.syncM2Context(); return r }
  advanceBodyRefinement() { const r = M2.execAdvanceBodyRefinement(this.slices); this.syncM2Context(); return r }
  unlockBodyMeridian(id: string) { const r = M2.execUnlockBodyMeridian(this.slices, id); this.syncM2Context(); return r }
  advanceNineTurns() { const r = M2.execAdvanceNineTurns(this.slices); this.syncM2Context(); return r }
  upgradeFiveOrgan(id: string) { const r = M2.execUpgradeFiveOrgan(this.slices, id); this.syncM2Context(); return r }
  advanceHiddenBodyTrial(realmId: RealmId) { const r = M2.execAdvanceHiddenBodyTrial(this.slices, realmId); this.syncM2Context(); return r }
  toggleQuanThe(enabled: boolean) { return M2.execToggleQuanThe(this.slices, enabled) }
  runNguCanTraining(gameId: NguCanTrainingGameId, awarded: boolean) { const r = M2.execNguCanTraining(this.slices, gameId, awarded, this.timeAuthority.now()); this.syncM2Context(); return r }
  rollStarterTalentDraft() { const r = M2.rollStarterTalentIfNeeded(this.slices, this.random); this.syncM2Context(); return r }
  chooseStarterTalent(id: string, replaceIdx?: number) { const r = M2.execPickBreakthroughTalent(this.slices, id, replaceIdx); this.syncM2Context(); return r }
  pickBreakthroughTalent(id: string, replaceIdx?: number) { const r = M2.execPickBreakthroughTalent(this.slices, id, replaceIdx); this.syncM2Context(); return r }
  equipBagItem(instanceId: string) { const r = M2.equipItemFromBag(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId); this.syncM2Context(); return r }
  unequipEquipmentSlot(slotId: M2.EquipmentSlotId) { const r = M2.unequipSlotToBag(M2.ensureM2SlicesPresent(this.slices).equipment, slotId); this.syncM2Context(); return r }
  enhanceEquipmentSlot(slotId: M2.EquipmentSlotId) { const r = M2.enhanceEquipmentSlot(M2.ensureM2SlicesPresent(this.slices).equipment, slotId); this.syncM2Context(); return r }
  washEquipment(instanceId: string) { const r = M2.washEquipmentSubAffixes(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId, this.random); this.syncM2Context(); return r }
  refineEquipment(instanceId: string) { const r = M2.refineEquipmentItem(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId); this.syncM2Context(); return r }
  dissolveEquipment(instanceId: string) { return M2.dissolveBagEquipment(M2.ensureM2SlicesPresent(this.slices).equipment, instanceId) }
  socketGem(slotId: M2.EquipmentSlotId, gemId: string) { const r = M2.socketGemOnEquippedSlot(M2.ensureM2SlicesPresent(this.slices).equipment, slotId, gemId); this.syncM2Context(); return r }
  unsocketGem(slotId: M2.EquipmentSlotId) { const r = M2.unsocketGemFromEquippedSlot(M2.ensureM2SlicesPresent(this.slices).equipment, slotId); this.syncM2Context(); return r }
  buyFromMerchant(entryId: string, instanceId: string) {
    const zoneTaxExempt = M3.getResolvedZoneDef(this.slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
    return M2.execBuyMerchantItem(this.slices, entryId, instanceId, this.sectRegistry, zoneTaxExempt)
  }
  getSectStateSnapshot() { return M3.execGetSectStateSnapshot(this.slices, this.sectRegistry) }
  advanceSectTrial(sectId: string, steps = 1, branch?: string) { return M3.execAdvanceSectTrial(this.slices, this.sectRegistry, sectId, steps, branch) }
  enrollSect(sectId: string, branch?: string, starterCombatKitId?: string) { const r = M3.execEnrollSect(this.slices, this.sectRegistry, sectId, this.timeAuthority.now(), branch, starterCombatKitId); if (r.ok) this.syncM2Context(); return r }
  performSectAction(cmd: M3.SectActionCommand) { const r = M3.execPerformSectAction(this.slices, this.sectRegistry, cmd, this.timeAuthority.now()); if (r.ok && cmd.kind === 'duty') M4.execRecordSectDutyTelemetry(this.slices); if (r.ok) this.syncM2Context(); return r }
  evaluateSectMerchantPrice(itemId: string, baseSilver: number) { return M3.execEvaluateSectMerchantPrice(this.slices, this.sectRegistry, itemId, baseSilver) }
  traverseWorldPortal(portalId: string) { const r = M3.execTraverseWorldPortal(this.slices, portalId, Boolean(this.activeBreakthroughArena), this.sectRegistry); if (r.ok) this.syncZoneRuntimeAfterTravel(); return r }
  fastTravelRelay(targetRelayId: string) { const r = M3.execFastTravelRelay(this.slices, targetRelayId, Boolean(this.activeBreakthroughArena), this.sectRegistry); if (r.ok) this.syncZoneRuntimeAfterTravel(); return r }
  interactWorldNpc(npcId: string) { return M3.execInteractWorldNpc(this.slices, npcId, Boolean(this.activeBreakthroughArena), this.sectRegistry) }
  getResolvedWorldZone(zoneId: ZoneId) { return M3.getResolvedZoneDef(zoneId) }
  listResolvedTravelZones() { return M3.listResolvedTravelZones() }
  getZoneGuidanceRoute(targetZoneId: ZoneId) { return M3.execGetZoneGuidanceRoute(this.slices, targetZoneId) }
  getProgressionBottlenecks() { return buildSessionProgressionBottlenecks(this.slices, this.sectRegistry) }
  getLastDefeatTelemetryReport() { return this.combatRuntime.getLastDefeatTelemetryReport() }
  dismissDefeatTelemetryReport() { this.combatRuntime.dismissDefeatTelemetryReport() }
  getM4Snapshot() { return M4.execGetM4Snapshot(this.slices, this.sectRegistry, this.timeAuthority.now()) }
  performM4Action(cmd: M4.M4ActionCommand) { const r = M4.execPerformM4Action({ slices: this.slices, cmd, sectRegistry: this.sectRegistry, nowMs: this.timeAuthority.now() }); if (r.ok) this.syncM2Context(); return r }
  getM5Snapshot() { return M5.execGetM5Snapshot(this.slices, this.timeAuthority.now()) }
  performM5Action(cmd: M5.M5ActionCommand) { const r = M5.execPerformM5Action({ slices: this.slices, cmd, nowMs: this.timeAuthority.now(), roll01: this.random }); if (r.ok) this.syncM2Context(); return r }
  getM6Snapshot() { return M6.execGetM6Snapshot(this.slices, this.sectRegistry, this.timeAuthority.now()) }
  performM6Action(cmd: M6.M6ActionCommand) { const r = M6.execPerformM6Action({ slices: this.slices, cmd, sectRegistry: this.sectRegistry, nowMs: this.timeAuthority.now() }); if (r.ok) this.syncM2Context(); return r }
  getM7Snapshot() { return M7.execGetM7Snapshot(this.slices, this.shardHub, this.defaultZone, this.timeAuthority.now()) }
  performM7Action(cmd: M7.M7ActionCommand) { const r = M7.execPerformM7Action({ slices: this.slices, hub: this.shardHub, sectRegistry: this.sectRegistry, defaultZone: this.defaultZone, cmd, nowMs: this.timeAuthority.now() }); if (r.ok) this.syncM2Context(); return r }

  private syncZoneRuntimeAfterTravel(): void {
    const zone = M3.getResolvedZoneDef(this.slices.world.currentZoneId) ?? this.defaultZone
    this.combatRuntime.resetZoneRuntime(zone, this.slices.player, this.slices.world, this.slices.combat, this.timeAuthority.now())
  }

  private syncM2Context(): void {
    buildAndSyncM2Context({
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      combatRuntime: this.combatRuntime,
      nowMs: this.timeAuthority.now(),
    })
  }

  private instantiateArenaRuntime(targetRealmId: PlayerSlice['realmId'], suppressed: boolean, waveIndex: number): void {
    const zone = M3.getResolvedZoneDef(this.slices.world.currentZoneId) ?? this.defaultZone
    this.activeBreakthroughArena = createBreakthroughArenaRuntime({
      slices: this.slices,
      sectRegistry: this.sectRegistry,
      combatRuntime: this.combatRuntime,
      zone,
      targetRealmId,
      suppressed,
      waveIndex,
      nowMs: this.timeAuthority.now(),
    })
  }

  private finalizeBreakthroughOutcome(status: 'victory' | 'retreated'): void {
    this.lastBreakthroughOutcome = settleOrRetreatBreakthrough({ slices: this.slices, status, random: this.random })
    this.activeBreakthroughArena = null
    this.syncM2Context()
  }

  private resetRuntimeOnly(nowMs: number): void {
    this.lastWholeSimSeconds = 0
    this.autosaveAccumSec = 0
    this.ticker.resetRuntime()
    this.activeBreakthroughArena = null
    const { progression } = M2.ensureM2SlicesPresent(this.slices)
    this.syncM2Context()
    const zone = M3.getResolvedZoneDef(this.slices.world.currentZoneId) ?? this.defaultZone
    this.combatRuntime.resetZoneRuntime(zone, this.slices.player, this.slices.world, this.slices.combat, nowMs)
    if (progression.activeBreakthroughCheckpoint) {
      const cp = progression.activeBreakthroughCheckpoint
      this.instantiateArenaRuntime(cp.targetRealmId, cp.equipmentSuppressed, cp.waveIndex)
    }
  }
}
