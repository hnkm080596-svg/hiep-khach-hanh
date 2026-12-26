// Extracted 1Hz cadence, zero-clone encounter projection, and queued UI feedback tracking for SessionCoordinator.

import type { OfflineSettlementReport, SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import type { RandomEncounterPersistedState } from '../contracts/wuxiaContent'
import type { SaveEnvelopeV1, SaveRestorePhase } from '../foundation/saveContracts'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import type { TimeAuthority } from '../idle/TimeAuthority'
import type { GameKernel } from '../kernel/GameKernel'
import { evaluateServerWideEncounterSchedule } from '../quest/ServerWideEncounterScheduler'
import type { ServerWideEncounterSnapshot } from '../contracts/wuxiaContent'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { resolveSkillLevelFromCasts, type XinfaPersistedState } from '../xinfa/XinfaContracts'
import { isWithinInitialKyNgoGrace, resolveSessionWorldMode } from './SessionCoordinatorKyNgoHelper'
import { stepChuThienMeditation1Hz } from './SessionHomesteadActions'
import { stepSafeRestCycle } from './SessionRestHelper'

export interface SessionSaveStoragePort {
  loadRaw(): unknown | null
  saveRaw(envelope: SaveEnvelopeV1): void
  loadEnvelope?(): { readonly ok: boolean; readonly raw: unknown | null; readonly error?: string }
  isQuarantineLocked?(): boolean
  quarantineRawSave?(rawTextOverride?: string | null): boolean
  clearQuarantineLock?(): void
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

export type SessionUiFeedbackEvent =
  | { readonly kind: 'chu_thien_daily_cap_reached' }
  | {
      readonly kind: 'basic_skill_leveled'
      readonly skillId: string
      readonly newLevel: number
    }
  | {
      readonly kind: 'xinfa_node_unlocked'
      readonly scrollId: string
      readonly nodeId: string
      readonly newLevel: number
      readonly timedCompletion: boolean
    }
  | {
      readonly kind: 'realm_milestone_advanced'
      readonly prevRealmId: RealmId
      readonly newRealmId: RealmId
    }

export interface ActiveEncounterRenderInput {
  readonly commonClaimedToday: number
  readonly activeRandom: RandomEncounterPersistedState['activeEncounter']
  readonly serverWide: ServerWideEncounterSnapshot
  readonly storyFlags: Readonly<Record<string, boolean>>
}

export function buildActiveEncounterRenderInput(
  slices: SaveV1SlicesBundle,
  nowMs: number,
): ActiveEncounterRenderInput {
  const wuxia = slices.wuxiaContent
  const rawRandom = wuxia?.randomEncounters?.activeEncounter
  const activeRandom = rawRandom && nowMs < rawRandom.expiresAtMs ? rawRandom : null
  const kySpawn = wuxia?.kyNgoV1?.activeSpawn
  const hasPersonalActive = Boolean((kySpawn && nowMs < kySpawn.expiresAtMs) || activeRandom)
  const rawSw = evaluateServerWideEncounterSchedule(
    nowMs,
    wuxia?.randomEncounters?.claimedServerWindowIds ?? [],
    wuxia?.questReceipts ?? {},
  )
  const isSolo = resolveSessionWorldMode(slices) === 'solo'
  const targetLockedInSolo = isSolo && !slices.world.unlockedZoneIds.includes(rawSw.targetZoneId)
  const serverWide =
    (rawSw.phase === 'rumor' || rawSw.phase === 'active') &&
    (hasPersonalActive || targetLockedInSolo || isWithinInitialKyNgoGrace(slices, nowMs))
      ? { ...rawSw, phase: 'idle' as const }
      : rawSw
  return {
    commonClaimedToday: wuxia?.randomEncounters?.commonClaimedToday ?? 0,
    activeRandom,
    serverWide,
    storyFlags: slices.world.storyFlags,
  }
}

export class SessionUiFeedbackTracker {
  private readonly basicSkillLevels = new Map<string, number>()
  private readonly pendingJobs = new Map<string, number>()
  private readonly queue: SessionUiFeedbackEvent[] = []
  private lastKnownLearningCount = 0
  private lastSyncedEpoch = -1
  private lastKnownRealmId: RealmId = 'postnatal'

  push(event: SessionUiFeedbackEvent): void {
    this.queue.push(event)
    if (this.queue.length > 64) this.queue.shift()
  }

  drain(): readonly SessionUiFeedbackEvent[] {
    if (this.queue.length === 0) return []
    const out = [...this.queue]
    this.queue.length = 0
    return out
  }

  hasPendingLearningJobs(): boolean {
    return this.lastKnownLearningCount > 0 || this.pendingJobs.size > 0
  }

  resetBaseline(kernel: GameKernel, currentRealmId: RealmId = 'postnatal'): void {
    this.basicSkillLevels.clear()
    this.pendingJobs.clear()
    this.queue.length = 0
    this.lastSyncedEpoch = -1
    this.lastKnownRealmId = currentRealmId
    this.syncXinfaState(kernel, false)
  }

  syncRealmMilestone(currentRealmId: RealmId, emitEvents = true): void {
    if (getRealmTierIndex(currentRealmId) > getRealmTierIndex(this.lastKnownRealmId)) {
      if (emitEvents) {
        this.push({
          kind: 'realm_milestone_advanced',
          prevRealmId: this.lastKnownRealmId,
          newRealmId: currentRealmId,
        })
      }
      this.lastKnownRealmId = currentRealmId
    } else if (getRealmTierIndex(currentRealmId) > getRealmTierIndex(this.lastKnownRealmId) === false && !emitEvents) {
      this.lastKnownRealmId = currentRealmId
    }
  }

  syncXinfaState(kernel: GameKernel, emitEvents = true): void {
    if (!kernel.hasModule(XINFA_MODULE_ID)) return
    const epoch = kernel.getStateEpoch()
    if (emitEvents && epoch === this.lastSyncedEpoch) return
    this.lastSyncedEpoch = epoch
    kernel.selectModuleMetric<XinfaPersistedState>(XINFA_MODULE_ID, (state) => {
      this.scanBasicSkillLevels(state, emitEvents)
      this.scanLearningJobs(state, emitEvents)
      return state.activeLearningJobs.length
    })
  }

  private scanBasicSkillLevels(state: Readonly<XinfaPersistedState>, emitEvents: boolean): void {
    const levels = state.basicSkillLevelsById
    const castCounts = state.basicSkillCastCountsById
    if (!levels && !castCounts) return
    const seen = new Set<string>([
      ...Object.keys(levels ?? {}),
      ...Object.keys(castCounts ?? {}),
    ])
    for (const skillId of seen) {
      const explicitRaw = levels?.[skillId]
      const explicit = typeof explicitRaw === 'number' && Number.isFinite(explicitRaw) ? Math.floor(explicitRaw) : 1
      const castCount = castCounts?.[skillId]
      const byCasts =
        typeof castCount === 'number' && Number.isFinite(castCount)
          ? resolveSkillLevelFromCasts(skillId, castCount, 'basic')
          : 1
      const level = Math.max(explicit, byCasts)
      const prev = this.basicSkillLevels.get(skillId) ?? 1
      if (emitEvents && level > prev) {
        this.push({ kind: 'basic_skill_leveled', skillId, newLevel: level })
      }
      this.basicSkillLevels.set(skillId, level)
    }
  }

  private scanLearningJobs(state: Readonly<XinfaPersistedState>, emitEvents: boolean): void {
    const activeKeys = new Set<string>()
    for (const job of state.activeLearningJobs) {
      const key = `${job.scrollId}\0${job.nodeId}`
      activeKeys.add(key)
      if (!this.pendingJobs.has(key)) {
        const curLvl = state.scrollGraphsById[job.scrollId]?.nodeLevels[job.nodeId] ?? 0
        this.pendingJobs.set(key, curLvl)
      }
    }
    for (const [key, prevLvl] of this.pendingJobs.entries()) {
      if (activeKeys.has(key)) continue
      const sepIdx = key.indexOf('\0')
      const scrollId = sepIdx >= 0 ? key.slice(0, sepIdx) : ''
      const nodeId = sepIdx >= 0 ? key.slice(sepIdx + 1) : ''
      const newLvl = state.scrollGraphsById[scrollId]?.nodeLevels[nodeId] ?? 0
      if (emitEvents && scrollId && nodeId && newLvl > prevLvl) {
        this.push({ kind: 'xinfa_node_unlocked', scrollId, nodeId, newLevel: newLvl, timedCompletion: true })
      }
      this.pendingJobs.delete(key)
    }
    this.lastKnownLearningCount = state.activeLearningJobs.length
  }
}

export function stepSessionCoordinator1Hz(input: {
  readonly elapsedWholeDelta: number
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly stepKernel1Hz: () => void
  readonly sectRegistry: MartialSectRegistry
  readonly uiFeedback: SessionUiFeedbackTracker
  readonly getSnapshot: () => WorldCombatStateSnapshot
  readonly nowMs: number
  readonly rng: () => number
  readonly autosaveAccumSec: number
  readonly autosaveIntervalSec: number
  readonly canAutosave: boolean
  readonly onAutosave: () => void
}): {
  readonly autosaveAccumSec: number
  readonly kernel1HzMutated: boolean
  readonly xinfaJobsChanged: boolean
  readonly chuThienChanged: boolean
  readonly hasConsumableBuffs: boolean
} {
  let kernel1HzMutated = false
  let xinfaJobsChanged = false
  let chuThienChanged = false
  let autosaveAccumSec = input.autosaveAccumSec
  const hasConsumableBuffs = (input.slices.professionEconomy?.activeConsumableBuffs?.length ?? 0) > 0
  for (let sec = 0; sec < input.elapsedWholeDelta; sec += 1) {
    const epochBefore1Hz = input.kernel.getStateEpoch()
    const jobsBefore = input.kernel.selectModuleMetric<XinfaPersistedState>(XINFA_MODULE_ID, (s) => s.activeLearningJobs.length) ?? 0
    input.stepKernel1Hz()
    if (input.kernel.getStateEpoch() !== epochBefore1Hz) kernel1HzMutated = true
    const jobsAfter = input.kernel.selectModuleMetric<XinfaPersistedState>(XINFA_MODULE_ID, (s) => s.activeLearningJobs.length) ?? 0
    if (jobsBefore !== jobsAfter) xinfaJobsChanged = true
    const snapshot = input.getSnapshot()
    if (stepSafeRestCycle({ kernel: input.kernel, slices: input.slices, snapshot, nowMs: input.nowMs, rng: input.rng })) kernel1HzMutated = true
    if (input.slices.player.isCultivatingChuThien === true) {
      const chuRes = stepChuThienMeditation1Hz({
        slices: input.slices,
        kernel: input.kernel,
        sectRegistry: input.sectRegistry,
        combatSnapshot: snapshot,
      })
      if (chuRes.insightCredited || chuRes.cleared) chuThienChanged = true
      if (chuRes.dailyCapReached) input.uiFeedback.push({ kind: 'chu_thien_daily_cap_reached' })
    }
    input.slices.clock.totalPlaySeconds += 1
    autosaveAccumSec += 1
    if (autosaveAccumSec >= input.autosaveIntervalSec) {
      autosaveAccumSec = 0
      if (input.canAutosave) input.onAutosave()
    }
  }
  return { autosaveAccumSec, kernel1HzMutated, xinfaJobsChanged, chuThienChanged, hasConsumableBuffs }
}
