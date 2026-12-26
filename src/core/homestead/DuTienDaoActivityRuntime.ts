// Ephemeral 60Hz runtime tracker for Du Tien Dao 2.0-3.0s Tale of Wuxia relaxed activities (Decision 2.B).
// Pure TypeScript runtime (0 Vue, 0 Three.js, zero persistence of mid-flight timers) enforcing debit-on-complete.

import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { isTrainingDrillAtCap, type DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import type { KernelCommandResult, KernelModuleContext } from '../kernel/GameModule'
import { computeSixArtEfficiencyMultiplier } from '../six-arts/SixArtsSystem'
import type { Layer0BaseStatKey, SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  computeDuTienDaoEfficiencyMultiplier,
  DU_TIEN_DAO_ACTIVITY_SPOTS,
  isDuTienDaoSpotUnlocked,
  type DuTienDaoActivitySpotSpec,
} from './DuTienDaoIslandCatalog'
import type { SixArtsHomesteadState } from './HomesteadSystem'

export const DEFAULT_ISLAND_ACTIVITY_ENERGY_COST = 15
export const DEFAULT_ISLAND_DRILL_SPIRIT_COST = 20
export const DEFAULT_ISLAND_SIX_ART_EXP_GAIN = 100

const WEAPON_DRILL_ANIM_CLIP_BY_KEY: Readonly<Record<WeaponMasteryKey, string>> = {
  quyen: 'drill_weapon_quyen',
  kiem: 'drill_weapon_kiem',
  dao: 'drill_weapon_dao',
  con: 'drill_weapon_con',
  amkhi: 'drill_weapon_amkhi',
  amluat: 'drill_weapon_amluat',
}

function resolveIslandActivityAnimActionKey(
  spot: Pick<DuTienDaoActivitySpotSpec, 'spotId' | 'animActionKey'>,
  targetWeaponKey?: WeaponMasteryKey,
): string {
  if (spot.spotId === 'drill_dien_vo' && targetWeaponKey) {
    return WEAPON_DRILL_ANIM_CLIP_BY_KEY[targetWeaponKey] ?? spot.animActionKey
  }
  return spot.animActionKey
}

export interface ActiveDuTienDaoActivity {
  readonly spotId: string
  readonly kind: 'duong_thanh' | 'luc_nghe'
  readonly poolType: 'activity' | 'spirit'
  readonly animActionKey: string
  readonly durationSec: number
  readonly elapsedSec: number
  readonly remainingSec: number
  readonly progress01: number
  readonly startedAtMs: number
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly activityEnergyCost: number
  readonly baseSixArtExpGain: number
}

export type DuTienDaoActivityStatus = 'completed' | 'failed' | 'cancelled'

export interface DuTienDaoActivityOutcome {
  readonly ok: boolean
  readonly status: DuTienDaoActivityStatus
  readonly seq: number
  readonly spotId: string
  readonly kind: 'duong_thanh' | 'luc_nghe'
  readonly animActionKey: string
  readonly completedAtMs: number
  readonly reason?: string
  readonly debitedPoolKey?: 'activityEnergy' | 'cultivationSpirit'
  readonly debitedAmount?: number
  readonly sixArtKey?: string
  readonly newSixArtScore?: number
  readonly trainingDrillId?: string
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly appliedStatGains?: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly appliedWeaponMasteryGains?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly realEfficiencyMultiplier?: number
  readonly moodCost?: number
  readonly moodAfter?: number
  readonly efficiencyMultiplier?: number
}

interface InternalActiveActivity {
  readonly spot: DuTienDaoActivitySpotSpec
  readonly kind: 'duong_thanh' | 'luc_nghe'
  readonly poolType: 'activity' | 'spirit'
  elapsedSec: number
  readonly startedAtMs: number
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly activityEnergyCost: number
  readonly baseSixArtExpGain: number
}

export interface StartDuTienDaoActivityInput {
  readonly spotId: string
  readonly homesteadLevel: number
  readonly nowMs: number
  readonly availableActivityEnergy: number
  readonly availableCultivationSpirit: number
  readonly checkPools: boolean
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly activityEnergyCost?: number
  readonly baseSixArtExpGain?: number
}

export interface ReadyDuTienDaoActivity {
  readonly spot: DuTienDaoActivitySpotSpec
  readonly kind: 'duong_thanh' | 'luc_nghe'
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly activityEnergyCost: number
  readonly baseSixArtExpGain: number
}

/** Tracks transient 2-3s Du Tien Dao activities cleanly between start and debit-on-complete settlement. */
export class DuTienDaoActivityTracker {
  private active: InternalActiveActivity | null = null
  private lastOutcome: DuTienDaoActivityOutcome | null = null
  private outcomeSeq = 0

  reset(): void {
    this.active = null
    this.lastOutcome = null
    this.outcomeSeq = 0
  }

  getActiveAnimActionKey(): string | null {
    if (!this.active) return null
    return resolveIslandActivityAnimActionKey(this.active.spot, this.active.targetWeaponKey)
  }

  getSnapshot(): ActiveDuTienDaoActivity | null {
    if (!this.active) return null
    const durationSec = Math.max(0.01, this.active.spot.durationSec)
    const elapsedSec = Math.max(0, Math.min(durationSec, Number(this.active.elapsedSec.toFixed(4))))
    const remainingSec = Math.max(0, Number((durationSec - elapsedSec).toFixed(3)))
    const progress01 = Math.min(1, Math.max(0, Number((elapsedSec / durationSec).toFixed(4))))
    const animActionKey = resolveIslandActivityAnimActionKey(this.active.spot, this.active.targetWeaponKey)
    return structuredClone({
      spotId: this.active.spot.spotId,
      kind: this.active.kind,
      poolType: this.active.poolType,
      animActionKey,
      durationSec,
      elapsedSec,
      remainingSec,
      progress01,
      startedAtMs: this.active.startedAtMs,
      ...(this.active.targetWeaponKey ? { targetWeaponKey: this.active.targetWeaponKey } : {}),
      activityEnergyCost: this.active.activityEnergyCost,
      baseSixArtExpGain: this.active.baseSixArtExpGain,
    })
  }

  getLastOutcome(): DuTienDaoActivityOutcome | null {
    return this.lastOutcome ? structuredClone(this.lastOutcome) : null
  }

  start(
    input: StartDuTienDaoActivityInput,
  ): { readonly ok: true; readonly active: ActiveDuTienDaoActivity } | { readonly ok: false; readonly reason: string } {
    const spot = DU_TIEN_DAO_ACTIVITY_SPOTS.find((item) => item.spotId === input.spotId)
    if (!spot) return { ok: false, reason: 'unknown_island_spot' }
    if (spot.kind === 'core' || spot.poolType === 'none' || spot.durationSec <= 0) {
      return { ok: false, reason: 'spot_not_executable_activity' }
    }
    if (!isDuTienDaoSpotUnlocked(spot.spotId, input.homesteadLevel)) {
      return { ok: false, reason: 'island_spot_locked' }
    }
    if (this.active !== null) {
      return { ok: false, reason: 'island_activity_already_running' }
    }

    const activityEnergyCost = Math.max(0, Number(input.activityEnergyCost ?? DEFAULT_ISLAND_ACTIVITY_ENERGY_COST))
    const baseSixArtExpGain = Math.max(1, Number(input.baseSixArtExpGain ?? DEFAULT_ISLAND_SIX_ART_EXP_GAIN))
    if (input.checkPools && spot.poolType === 'activity' && input.availableActivityEnergy + 1e-6 < activityEnergyCost) {
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
    if (input.checkPools && spot.poolType === 'spirit' && input.availableCultivationSpirit + 1e-6 < DEFAULT_ISLAND_DRILL_SPIRIT_COST) {
      return { ok: false, reason: 'insufficient_cultivation_spirit' }
    }

    this.active = {
      spot,
      kind: spot.kind,
      poolType: spot.poolType,
      elapsedSec: 0,
      startedAtMs: Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0,
      targetWeaponKey: input.targetWeaponKey,
      activityEnergyCost,
      baseSixArtExpGain,
    }
    return { ok: true, active: this.getSnapshot()! }
  }

  cancel(nowMs = 0): { readonly ok: true; readonly spotId: string } | { readonly ok: false; readonly reason: string } {
    if (!this.active) return { ok: false, reason: 'no_active_island_activity' }
    const prev = this.active
    const spotId = prev.spot.spotId
    const animActionKey = resolveIslandActivityAnimActionKey(prev.spot, prev.targetWeaponKey)
    this.active = null
    this.outcomeSeq += 1
    this.lastOutcome = {
      ok: false,
      status: 'cancelled',
      seq: this.outcomeSeq,
      spotId,
      kind: prev.kind,
      animActionKey,
      completedAtMs: Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : 0,
      reason: 'cancelled',
      debitedPoolKey: prev.poolType === 'spirit' ? 'cultivationSpirit' : 'activityEnergy',
      debitedAmount: 0,
      ...(prev.targetWeaponKey ? { targetWeaponKey: prev.targetWeaponKey } : {}),
      ...(prev.spot.linkedTrainingDrillId ? { trainingDrillId: prev.spot.linkedTrainingDrillId } : {}),
      ...(prev.spot.linkedSixArtKey ? { sixArtKey: prev.spot.linkedSixArtKey } : {}),
    }
    return { ok: true, spotId }
  }

  stepAndTakeReady(dtSeconds: number): ReadyDuTienDaoActivity | null {
    if (!this.active || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return null
    this.active.elapsedSec += dtSeconds
    if (this.active.elapsedSec + 1e-9 < this.active.spot.durationSec) return null
    const ready: ReadyDuTienDaoActivity = {
      spot: this.active.spot,
      kind: this.active.kind,
      targetWeaponKey: this.active.targetWeaponKey,
      activityEnergyCost: this.active.activityEnergyCost,
      baseSixArtExpGain: this.active.baseSixArtExpGain,
    }
    this.active = null
    return ready
  }

  recordOutcome(
    outcome: Omit<DuTienDaoActivityOutcome, 'status' | 'seq'> & {
      readonly status?: DuTienDaoActivityStatus
      readonly seq?: number
    },
  ): void {
    this.outcomeSeq += 1
    const normalized: DuTienDaoActivityOutcome = {
      ...outcome,
      status: outcome.status ?? (outcome.ok ? 'completed' : 'failed'),
      seq: typeof outcome.seq === 'number' ? outcome.seq : this.outcomeSeq,
    }
    this.lastOutcome = structuredClone(normalized)
  }
}

const CRAFT_ONLY_PROFESSION_SPOT_IDS: ReadonlySet<string> = new Set([
  'art_cong_tuong',
  'art_y_thuat',
  'art_doc_thuat',
  'art_tuu_nghe',
])

const DEDICATED_ACTION_ONLY_SPOT_IDS: Readonly<Record<string, string>> = {
  art_trong_duoc: 'use_herb_garden_minigame',
  art_cam_nghe: 'use_cam_dai_cooldown_action',
  art_ky_nghe: 'use_ky_ban_cooldown_action',
  art_cau_ca: 'use_island_fishing_action',
  art_khai_khoang: 'use_island_mining_action',
  art_canh_nong: 'use_island_farm_action',
}

export function executeStartIslandActivity(
  tracker: DuTienDaoActivityTracker,
  state: SixArtsHomesteadState,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const spotId = String(payload?.spotId ?? '')
  if (CRAFT_ONLY_PROFESSION_SPOT_IDS.has(spotId)) {
    return { ok: false, reason: 'craft_only_profession' }
  }
  const dedicatedReason = DEDICATED_ACTION_ONLY_SPOT_IDS[spotId]
  if (dedicatedReason) {
    return { ok: false, reason: dedicatedReason }
  }
  const spot = DU_TIEN_DAO_ACTIVITY_SPOTS.find((item) => item.spotId === spotId)
  const targetWeaponKey = payload?.targetWeaponKey as WeaponMasteryKey | undefined
  if (spot?.kind === 'duong_thanh' && spot.linkedTrainingDrillId && ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const stats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    if (
      stats &&
      isTrainingDrillAtCap({
        drillId: spot.linkedTrainingDrillId,
        targetWeaponKey,
        realmId: stats.realmId,
        baseStats: stats.layer0BaseStats,
        weaponMasteries: stats.layer0WeaponMasteries,
      })
    ) {
      return { ok: false, reason: 'stat_at_cap' }
    }
  }
  const hasPools = ctx.hasModule(RESOURCE_POOLS_MODULE_ID)
  const pools = hasPools ? ctx.getReadonlyState<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID) : undefined
  const hasExplicitPool = typeof payload?.availableActivityEnergy === 'number' || typeof payload?.availableCultivationSpirit === 'number'
  const availableActivityEnergy = typeof payload?.availableActivityEnergy === 'number' ? payload.availableActivityEnergy : (pools?.activityEnergy ?? 0)
  const availableCultivationSpirit = typeof payload?.availableCultivationSpirit === 'number' ? payload.availableCultivationSpirit : (pools?.cultivationSpirit ?? 0)
  const started = tracker.start({
    spotId,
    homesteadLevel: state.homesteadLevel,
    nowMs: ctx.nowMs(),
    availableActivityEnergy,
    availableCultivationSpirit,
    checkPools: hasPools || hasExplicitPool,
    targetWeaponKey,
    activityEnergyCost: typeof payload?.activityEnergyCost === 'number' ? payload.activityEnergyCost : DEFAULT_ISLAND_ACTIVITY_ENERGY_COST,
    baseSixArtExpGain: typeof payload?.baseExpGain === 'number' ? payload.baseExpGain : DEFAULT_ISLAND_SIX_ART_EXP_GAIN,
  })
  if (!started.ok) return { ok: false, reason: started.reason }
  ctx.emit('homestead:island_activity_started', {
    spotId: started.active.spotId,
    kind: started.active.kind,
    animActionKey: started.active.animActionKey,
    durationSec: started.active.durationSec,
  })
  return { ok: true, data: { activeIslandActivity: started.active } }
}

function settleDuongThanhIslandActivity(
  tracker: DuTienDaoActivityTracker,
  state: SixArtsHomesteadState,
  ready: ReadyDuTienDaoActivity,
  ctx: KernelModuleContext,
): void {
  const drillId = ready.spot.linkedTrainingDrillId
  if (!drillId) return
  const animActionKey = resolveIslandActivityAnimActionKey(ready.spot, ready.targetWeaponKey)
  const islandEff = computeDuTienDaoEfficiencyMultiplier(state.homesteadLevel)
  if (!ctx.hasModule(DUONG_THANH_MODULE_ID)) {
    tracker.recordOutcome({ ok: false, status: 'failed', spotId: ready.spot.spotId, kind: 'duong_thanh', animActionKey, completedAtMs: ctx.nowMs(), reason: 'duong_thanh_module_unavailable', debitedPoolKey: 'cultivationSpirit', debitedAmount: 0, trainingDrillId: drillId, ...(ready.targetWeaponKey ? { targetWeaponKey: ready.targetWeaponKey } : {}), efficiencyMultiplier: islandEff })
    ctx.emit('homestead:island_activity_failed', { spotId: ready.spot.spotId, reason: 'duong_thanh_module_unavailable' })
    return
  }
  const res = ctx.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'run_drill', payload: { drillId, targetWeaponKey: ready.targetWeaponKey, facilityEfficiencyMultiplier: islandEff, status: 'awarded', source: 'homestead' } })
  const moodAfter = ctx.getReadonlyState<DuongThanhState>(DUONG_THANH_MODULE_ID)?.moodScore
  const debitedAmount = res.ok ? DEFAULT_ISLAND_DRILL_SPIRIT_COST : 0
  const eventName = res.ok ? 'homestead:island_activity_completed' : 'homestead:island_activity_failed'
  const appliedStatGains = res.data?.appliedStatGains as Readonly<Partial<Record<Layer0BaseStatKey, number>>> | undefined
  const appliedWeaponMasteryGains = res.data?.appliedWeaponMasteryGains as Readonly<Partial<Record<WeaponMasteryKey, number>>> | undefined
  const realEfficiencyMultiplier = typeof res.data?.realEfficiencyMultiplier === 'number'
    ? res.data.realEfficiencyMultiplier
    : (typeof res.data?.efficiencyMultiplier === 'number' ? res.data.efficiencyMultiplier : islandEff)
  const moodCost = typeof res.data?.moodCost === 'number' ? res.data.moodCost : undefined
  const targetWeaponKey = (res.data?.targetWeaponKey as WeaponMasteryKey | undefined) ?? ready.targetWeaponKey
  tracker.recordOutcome({
    ok: res.ok,
    status: res.ok ? 'completed' : 'failed',
    spotId: ready.spot.spotId,
    kind: 'duong_thanh',
    animActionKey,
    completedAtMs: ctx.nowMs(),
    reason: res.ok ? undefined : res.reason,
    debitedPoolKey: 'cultivationSpirit',
    debitedAmount,
    trainingDrillId: drillId,
    ...(targetWeaponKey ? { targetWeaponKey } : {}),
    ...(appliedStatGains ? { appliedStatGains } : {}),
    ...(appliedWeaponMasteryGains ? { appliedWeaponMasteryGains } : {}),
    realEfficiencyMultiplier,
    ...(moodCost !== undefined ? { moodCost } : {}),
    moodAfter,
    efficiencyMultiplier: islandEff,
  })
  ctx.emit(eventName, { spotId: ready.spot.spotId, kind: 'duong_thanh', reason: res.ok ? undefined : res.reason })
}

function settleLucNgheIslandActivity(
  tracker: DuTienDaoActivityTracker,
  state: SixArtsHomesteadState,
  ready: ReadyDuTienDaoActivity,
  ctx: KernelModuleContext,
  runSixArtCraft: (artKey: SixArtKey, activityEnergyCost: number, baseExpGain: number) => KernelCommandResult,
): void {
  const artKey = ready.spot.linkedSixArtKey
  if (!artKey) return
  const islandEff = computeDuTienDaoEfficiencyMultiplier(state.homesteadLevel)
  const artEff = computeSixArtEfficiencyMultiplier(state.sixArts[artKey].score)
  const totalEff = Number((islandEff * artEff).toFixed(4))
  const effectiveExpGain = Math.max(1, Math.round(ready.baseSixArtExpGain * totalEff))
  const res = runSixArtCraft(artKey, ready.activityEnergyCost, effectiveExpGain)
  const newSixArtScore = typeof res.data?.newScore === 'number' ? res.data.newScore : state.sixArts[artKey].score
  const debitedAmount = res.ok ? ready.activityEnergyCost : 0
  const eventName = res.ok ? 'homestead:island_activity_completed' : 'homestead:island_activity_failed'
  tracker.recordOutcome({ ok: res.ok, status: res.ok ? 'completed' : 'failed', spotId: ready.spot.spotId, kind: 'luc_nghe', animActionKey: ready.spot.animActionKey, completedAtMs: ctx.nowMs(), reason: res.ok ? undefined : res.reason, debitedPoolKey: 'activityEnergy', debitedAmount, sixArtKey: artKey, newSixArtScore, realEfficiencyMultiplier: totalEff, efficiencyMultiplier: totalEff })
  ctx.emit(eventName, { spotId: ready.spot.spotId, kind: 'luc_nghe', sixArtKey: artKey, newSixArtScore, reason: res.ok ? undefined : res.reason })
}

export function executeSettleIslandActivity(
  tracker: DuTienDaoActivityTracker,
  state: SixArtsHomesteadState,
  ready: ReadyDuTienDaoActivity,
  ctx: KernelModuleContext,
  runSixArtCraft: (artKey: SixArtKey, activityEnergyCost: number, baseExpGain: number) => KernelCommandResult,
): void {
  if (ready.kind === 'duong_thanh') {
    settleDuongThanhIslandActivity(tracker, state, ready, ctx)
    return
  }
  settleLucNgheIslandActivity(tracker, state, ready, ctx, runSixArtCraft)
}
