// Duong Thanh System (Tale of Wuxia) on Pool 2 Cultivation Spirit (240 max, v3.1.3).
// Two crisp branches:
// 1. Training Drills (6 drills -> direct Layer-0 base stats & 6 Weapon Masteries, -8 Mood/drill under 0.85x..1.20x + island efficiency).
// 2. Nhan Du & NPC Gifting (affinity 0..100 -> quest chains >=30, direct skill teaching >=60, master legacy >=90; zero NPC follow).

import { z } from 'zod'
import type { RealmId } from '../foundation/realm'
import { utcDayBucket } from '../idle/GameClock'
import {
  FLAT_WUXING_CAP,
  getRealmDuongThanhCaps,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  type Layer0BaseStatKey,
  type WeaponMasteryKey,
} from '../stats/CompactRealmCaps'

function applyLucCanDiminishingReturns(rawGain: number, currentStat: number): number {
  const safeRaw = Number.isFinite(rawGain) && rawGain > 0 ? rawGain : 0
  const safeCur = Number.isFinite(currentStat) && currentStat > 0 ? currentStat : 0
  return Number((safeRaw / (1 + Math.pow(safeCur / 12, 2.6))).toFixed(4))
}

export function applyWuXingDiminishingReturns(rawGain: number, currentWuXing: number): number {
  const safeRaw = Number.isFinite(rawGain) && rawGain > 0 ? rawGain : 0
  const safeCur = Number.isFinite(currentWuXing) && currentWuXing > 0 ? currentWuXing : 0
  return Number((safeRaw / (1 + Math.pow(safeCur / 36, 2.2))).toFixed(4))
}

export function applyWeaponMasteryDiminishingReturns(rawGain: number, currentMastery: number): number {
  const safeRaw = Number.isFinite(rawGain) && rawGain > 0 ? rawGain : 0
  const safeCur = Number.isFinite(currentMastery) && currentMastery > 0 ? currentMastery : 0
  return Number((safeRaw / (1 + Math.pow(safeCur / 45, 2.2))).toFixed(4))
}

export const TRAINING_DRILL_IDS = [
  'nganh_cong',
  'khinh_cong',
  'noi_cong',
  'nhan_nhi_cong',
  'dien_vo_binh_khi',
  'doc_sach_ngo_dao',
] as const
export type TrainingDrillId = (typeof TRAINING_DRILL_IDS)[number]

const TRAINING_DRILL_SPIRIT_COST = 20
const TRAINING_DRILL_MOOD_COST = 8
const DAILY_MOOD_RECOVERY_FLOOR = 70

export const duongThanhStateSchema = z
  .object({
    moodScore: z.number().finite().min(0).max(100),
    moodDayBucket: z.number().int().min(0),
    dailyTrainingCount: z.number().int().min(0),
    npcAffinityById: z.record(z.string().min(1), z.number().finite().min(0).max(100)),
    claimedAffinityReceiptIds: z.array(z.string().min(1)),
    taughtSkillIds: z.array(z.string().min(1)).default([]),
    unlockedNpcQuestIds: z.array(z.string().min(1)).default([]),
    completedNpcQuestIds: z.array(z.string().min(1)).default([]),
  })
  .strict()

export type DuongThanhState = z.infer<typeof duongThanhStateSchema>

export function createInitialDuongThanhState(nowMs = 0): DuongThanhState {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  return {
    moodScore: 85,
    moodDayBucket: utcDayBucket(safeNow),
    dailyTrainingCount: 0,
    npcAffinityById: {},
    claimedAffinityReceiptIds: [],
    taughtSkillIds: [],
    unlockedNpcQuestIds: [],
    completedNpcQuestIds: [],
  }
}

export function syncDuongThanhDayBucket(state: DuongThanhState, nowMs: number): void {
  const day = utcDayBucket(nowMs)
  if (day > state.moodDayBucket) {
    state.moodDayBucket = day
    state.dailyTrainingCount = 0
    // Daily morning recovery restores tired mood up to 70 (player still needs Homestead/SixArts to reach 85..100 for 1.20x!).
    if (state.moodScore < DAILY_MOOD_RECOVERY_FLOOR) {
      state.moodScore = DAILY_MOOD_RECOVERY_FLOOR
    }
  }
}

export function getMoodEfficiencyMultiplier(moodScore: number): 0.85 | 1.0 | 1.2 {
  if (moodScore >= 85) return 1.2
  if (moodScore >= 40) return 1.0
  return 0.85
}

export function recoverMoodScore(state: DuongThanhState, delta: number): number {
  const safeDelta = Number.isFinite(delta) && delta > 0 ? delta : 0
  state.moodScore = Math.min(100, Number((state.moodScore + safeDelta).toFixed(2)))
  return state.moodScore
}

const STAT_CAP_EPSILON = 1e-4

/** Returns true when all Layer-0 stats/masteries improved by a drill have reached the active realm (or global) ceiling. */
export function isTrainingDrillAtCap(input: {
  readonly drillId: TrainingDrillId
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly realmId?: RealmId
  readonly baseStats: Readonly<Record<Layer0BaseStatKey, number>>
  readonly weaponMasteries: Readonly<Record<WeaponMasteryKey, number>>
}): boolean {
  const realmCaps = input.realmId ? getRealmDuongThanhCaps(input.realmId) : null
  const lucCanCap = realmCaps ? realmCaps.lucCanCap : GLOBAL_LUC_CAN_TOTAL_CAP
  const wuXingCap = realmCaps ? realmCaps.wuXingCap : FLAT_WUXING_CAP
  const masteryCap = realmCaps ? Math.min(GLOBAL_WEAPON_MASTERY_CAP, realmCaps.weaponMasteryCap) : GLOBAL_WEAPON_MASTERY_CAP

  if (input.drillId === 'nganh_cong') {
    return (
      input.baseStats.genGu + STAT_CAP_EPSILON >= lucCanCap &&
      input.baseStats.tiLi + STAT_CAP_EPSILON >= lucCanCap
    )
  }
  if (input.drillId === 'khinh_cong') return input.baseStats.shenFa + STAT_CAP_EPSILON >= lucCanCap
  if (input.drillId === 'noi_cong') return input.baseStats.neiLi + STAT_CAP_EPSILON >= lucCanCap
  if (input.drillId === 'nhan_nhi_cong') {
    return (
      input.baseStats.zhiJue + STAT_CAP_EPSILON >= lucCanCap &&
      input.baseStats.jingJue + STAT_CAP_EPSILON >= lucCanCap
    )
  }
  if (input.drillId === 'doc_sach_ngo_dao') return input.baseStats.wuXing + STAT_CAP_EPSILON >= wuXingCap
  if (input.drillId === 'dien_vo_binh_khi') {
    const weaponKey = input.targetWeaponKey ?? 'quyen'
    return (input.weaponMasteries[weaponKey] ?? 0) + STAT_CAP_EPSILON >= masteryCap
  }
  return false
}

interface TrainingDrillOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly spiritCost: number
  readonly moodCost: number
  readonly efficiencyMultiplier: number
  readonly statGains: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly weaponMasteryGains: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly qualifiesForTinhMingJi: boolean
}

export function computeTrainingDrillOutcome(input: {
  readonly state: DuongThanhState
  readonly drillId: TrainingDrillId
  readonly targetWeaponKey?: WeaponMasteryKey
  readonly status: 'practice' | 'awarded'
  readonly hasCanCoThamHauTalent?: boolean
  readonly facilityEfficiencyMultiplier?: number
  readonly moodDecayMultiplier?: number
  readonly currentBaseStats?: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly currentWeaponMasteries?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly nowMs: number
}): TrainingDrillOutcome {
  syncDuongThanhDayBucket(input.state, input.nowMs)
  const moodMult = getMoodEfficiencyMultiplier(input.state.moodScore)
  const talentMult = input.hasCanCoThamHauTalent ? 1.1 : 1.0
  const rawFacility = input.facilityEfficiencyMultiplier
  const facilityMult =
    typeof rawFacility === 'number' && Number.isFinite(rawFacility)
      ? Math.min(1.55, Math.max(1.0, rawFacility))
      : 1.0
  const efficiencyMultiplier = Number((moodMult * talentMult * facilityMult).toFixed(4))

  if (input.status === 'practice') {
    return {
      ok: true,
      spiritCost: 0,
      moodCost: 0,
      efficiencyMultiplier,
      statGains: {},
      weaponMasteryGains: {},
      qualifiesForTinhMingJi: false,
    }
  }

  const qualifiesForTinhMingJi = input.state.moodScore >= 85
  const statGains: Partial<Record<Layer0BaseStatKey, number>> = {}
  const weaponMasteryGains: Partial<Record<WeaponMasteryKey, number>> = {}
  const curBase = input.currentBaseStats
  const curMasteries = input.currentWeaponMasteries

  if (input.drillId === 'nganh_cong') {
    statGains.genGu = applyLucCanDiminishingReturns(1.2 * efficiencyMultiplier, curBase?.genGu ?? 0)
    statGains.tiLi = applyLucCanDiminishingReturns(1.0 * efficiencyMultiplier, curBase?.tiLi ?? 0)
  } else if (input.drillId === 'khinh_cong') {
    statGains.shenFa = applyLucCanDiminishingReturns(1.8 * efficiencyMultiplier, curBase?.shenFa ?? 0)
  } else if (input.drillId === 'noi_cong') {
    statGains.neiLi = applyLucCanDiminishingReturns(1.8 * efficiencyMultiplier, curBase?.neiLi ?? 0)
  } else if (input.drillId === 'nhan_nhi_cong') {
    statGains.zhiJue = applyLucCanDiminishingReturns(1.0 * efficiencyMultiplier, curBase?.zhiJue ?? 0)
    statGains.jingJue = applyLucCanDiminishingReturns(1.0 * efficiencyMultiplier, curBase?.jingJue ?? 0)
  } else if (input.drillId === 'doc_sach_ngo_dao') {
    statGains.wuXing = applyWuXingDiminishingReturns(2.5 * efficiencyMultiplier, curBase?.wuXing ?? 0)
  } else if (input.drillId === 'dien_vo_binh_khi') {
    const weaponKey = input.targetWeaponKey ?? 'quyen'
    weaponMasteryGains[weaponKey] = applyWeaponMasteryDiminishingReturns(
      4.0 * efficiencyMultiplier,
      curMasteries?.[weaponKey] ?? 0,
    )
  }

  const moodDecayMult =
    typeof input.moodDecayMultiplier === 'number' && Number.isFinite(input.moodDecayMultiplier)
      ? Math.max(0.5, Math.min(1.5, input.moodDecayMultiplier))
      : 1
  const effectiveMoodCost = Number((TRAINING_DRILL_MOOD_COST * moodDecayMult).toFixed(2))
  input.state.moodScore = Math.max(0, Number((input.state.moodScore - effectiveMoodCost).toFixed(2)))
  input.state.dailyTrainingCount += 1

  return {
    ok: true,
    spiritCost: TRAINING_DRILL_SPIRIT_COST,
    moodCost: effectiveMoodCost,
    efficiencyMultiplier,
    statGains,
    weaponMasteryGains,
    qualifiesForTinhMingJi,
  }
}
