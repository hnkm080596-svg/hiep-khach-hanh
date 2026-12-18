// 20 Mono Internal Nature Thresholds (30/70/130/150) & 3 Harmony Thresholds (Can Khon, Phich Lich, Hon Nguyen).
// Exact v3.1.1 specification from Ch. #09 Sec 2.1.

import {
  getMainPianxiang,
  PIANXIANG_IDS,
  type PianxiangId,
  type ReadonlyPianxiangRecord,
} from './pianxiang'

export const MONO_THRESHOLD_TIERS = [30, 70, 130, 150] as const
export type MonoThresholdTier = 0 | (typeof MONO_THRESHOLD_TIERS)[number]
type ActiveMonoTier = (typeof MONO_THRESHOLD_TIERS)[number]

export type HarmonyThresholdId = 'can_khon' | 'phich_lich' | 'hon_nguyen'

export interface MonoThresholdEffect {
  readonly nature: PianxiangId
  readonly value: number
  readonly activeTier: MonoThresholdTier
  readonly buffId: string | null
  readonly isTeamAura: boolean
  readonly nextTier: MonoThresholdTier | null
  readonly pointsToNextTier: number
  readonly damageBonusPct: number
  readonly damageTakenReductionPct: number
  readonly regenHpPerTurn: number
  readonly regenMpPerTurn: number
  readonly critRateBonus: number
  readonly grantsExtraCritSource: boolean
  readonly poisonBonusDamage: number
  readonly poisonImmune: boolean
  readonly poisonAuraDamagePerTurn: number
}

export interface HarmonyThresholdEffect {
  readonly id: HarmonyThresholdId
  readonly active: boolean
  readonly internalDamageReductionPct: number
  readonly externalDamageBonusPct: number
  readonly allDamageBonusPct: number
  readonly allDamageReductionPct: number
  readonly leechBonusPct: number
}

export interface PianxiangResonanceSummary {
  readonly totals: ReadonlyPianxiangRecord
  readonly mainPianxiang: PianxiangId | null
  readonly monoByNature: Readonly<Record<PianxiangId, MonoThresholdEffect>>
  readonly activeMonoBuffIds: readonly string[]
  readonly activeTeamAuraIds: readonly string[]
  readonly harmonies: readonly HarmonyThresholdEffect[]
  readonly activeHarmonyIds: readonly HarmonyThresholdId[]
  readonly totalDamageBonusPct: number
  readonly totalDamageTakenReductionPct: number
  readonly internalDamageReductionPct: number
  readonly externalDamageBonusPct: number
  readonly critRateBonus: number
  readonly leechBonusPct: number
  readonly regenHpPerTurn: number
  readonly regenMpPerTurn: number
  readonly poisonBonusDamage: number
  readonly poisonImmune: boolean
  readonly poisonAuraDamagePerTurn: number
}

const HARMONY_TOLERANCE = 0.1
const HARMONY_MIN_VALUE = 30
const HARMONY_OFF_NATURE_MAX = 15

const MONO_BUFF_ID_BY_TIER: Readonly<Record<PianxiangId, Readonly<Record<ActiveMonoTier, string>>>> = {
  yin: { 30: 'yin_thuc_cot', 70: 'yin_am_thuc', 130: 'yin_chi_am', 150: 'yin_am_vuc' },
  rou: { 30: 'rou_di_nhu', 70: 'rou_khac_cuong', 130: 'rou_chi_nhu', 150: 'rou_nhu_vuc' },
  yang: { 30: 'yang_dieu_tiet', 70: 'yang_hoi_sinh', 130: 'yang_chi_duong', 150: 'yang_duong_vuc' },
  gang: { 30: 'gang_toi_luc', 70: 'gang_cu_luc', 130: 'gang_chi_cuong', 150: 'gang_cuong_vuc' },
  du: { 30: 'du_phu_doc', 70: 'du_doc_tang', 130: 'du_doc_vuong', 150: 'du_doc_vuc' },
}

const YIN_DMG_PCT: Readonly<Record<ActiveMonoTier, number>> = { 30: 0.03, 70: 0.06, 130: 0.1, 150: 0.15 }
const ROU_MIT_PCT: Readonly<Record<ActiveMonoTier, number>> = { 30: 0.05, 70: 0.08, 130: 0.12, 150: 0.2 }
const YANG_REGEN_SCALE: Readonly<Record<ActiveMonoTier, number>> = { 30: 0.15, 70: 0.3, 130: 0.5, 150: 0.65 }
const GANG_CRIT_PCT: Readonly<Record<ActiveMonoTier, number>> = { 30: 0.1, 70: 0.15, 130: 0.21, 150: 0.21 }
const DU_BONUS_DMG: Readonly<Record<ActiveMonoTier, number>> = { 30: 18, 70: 45, 130: 95, 150: 130 }

function resolveTier(value: number): { readonly active: MonoThresholdTier; readonly next: MonoThresholdTier | null } {
  let active: MonoThresholdTier = 0
  for (const tier of MONO_THRESHOLD_TIERS) {
    if (value >= tier) active = tier
    else return { active, next: tier }
  }
  return { active, next: null }
}

function applyMonoNatureStats(
  base: MonoThresholdEffect,
  tier: ActiveMonoTier,
  neiLi: number,
  specialistScale: number,
): MonoThresholdEffect {
  if (base.nature === 'yin') {
    return { ...base, damageBonusPct: YIN_DMG_PCT[tier] * specialistScale }
  }
  if (base.nature === 'rou') {
    return { ...base, damageTakenReductionPct: ROU_MIT_PCT[tier] * specialistScale }
  }
  if (base.nature === 'yang') {
    const safeNei = Number.isFinite(neiLi) && neiLi > 0 ? neiLi : 0
    const power = safeNei + base.value
    const scale = YANG_REGEN_SCALE[tier]
    return {
      ...base,
      regenHpPerTurn: Math.round(power * scale * specialistScale),
      regenMpPerTurn: Math.round(power * scale * 0.25 * specialistScale),
    }
  }
  if (base.nature === 'gang') {
    return {
      ...base,
      critRateBonus: GANG_CRIT_PCT[tier] * specialistScale,
      grantsExtraCritSource: tier === 150,
    }
  }
  return {
    ...base,
    poisonBonusDamage: Math.round(DU_BONUS_DMG[tier] * specialistScale),
    poisonImmune: tier === 150,
    poisonAuraDamagePerTurn: tier === 150 ? Math.round((base.value * 0.65 + 40) * specialistScale) : 0,
  }
}

function buildMonoEffect(
  nature: PianxiangId,
  value: number,
  neiLi: number,
  specialistScale: number,
): MonoThresholdEffect {
  const safeVal = Number.isFinite(value) && value > 0 ? value : 0
  const { active, next } = resolveTier(safeVal)
  const base: MonoThresholdEffect = {
    nature,
    value: safeVal,
    activeTier: active,
    buffId: active === 0 ? null : MONO_BUFF_ID_BY_TIER[nature][active],
    isTeamAura: active === 150,
    nextTier: next,
    pointsToNextTier: next === null ? 0 : Math.max(0, Number((next - safeVal).toFixed(2))),
    damageBonusPct: 0,
    damageTakenReductionPct: 0,
    regenHpPerTurn: 0,
    regenMpPerTurn: 0,
    critRateBonus: 0,
    grantsExtraCritSource: false,
    poisonBonusDamage: 0,
    poisonImmune: false,
    poisonAuraDamagePerTurn: 0,
  }
  if (active === 0) return base
  return applyMonoNatureStats(base, active, neiLi, specialistScale)
}

function isPairBalanced(a: number, b: number, others: readonly number[]): boolean {
  const minVal = Math.min(a, b)
  const maxVal = Math.max(a, b)
  if (minVal < HARMONY_MIN_VALUE) return false
  if (Math.abs(a - b) > HARMONY_TOLERANCE * maxVal + 1e-6) return false
  return others.every((v) => v < HARMONY_OFF_NATURE_MAX)
}

function evaluateHarmonyThresholds(totals: ReadonlyPianxiangRecord): readonly HarmonyThresholdEffect[] {
  const { yin, rou, yang, gang, du } = totals

  const canKhonActive = isPairBalanced(yin, yang, [rou, gang, du])
  const canKhonPct = canKhonActive ? Math.min(0.25, Math.min(yin, yang) / 400) : 0

  const phichLichActive = isPairBalanced(gang, rou, [yin, yang, du])
  const phichLichPct = phichLichActive ? Math.min(0.25, Math.min(gang, rou) / 400) : 0

  const vals = [yin, rou, yang, gang, du]
  const allMin = Math.min(...vals)
  const allMax = Math.max(...vals)
  const honNguyenActive =
    allMin >= HARMONY_MIN_VALUE && allMax - allMin <= HARMONY_TOLERANCE * allMax + 1e-6
  const honNguyenPct = honNguyenActive ? Math.min(0.25, (yin + rou + yang + gang + du) / 1_000) : 0

  return [
    {
      id: 'can_khon',
      active: canKhonActive,
      internalDamageReductionPct: canKhonPct,
      externalDamageBonusPct: 0,
      allDamageBonusPct: 0,
      allDamageReductionPct: 0,
      leechBonusPct: 0,
    },
    {
      id: 'phich_lich',
      active: phichLichActive,
      internalDamageReductionPct: 0,
      externalDamageBonusPct: phichLichPct,
      allDamageBonusPct: 0,
      allDamageReductionPct: 0,
      leechBonusPct: 0,
    },
    {
      id: 'hon_nguyen',
      active: honNguyenActive,
      internalDamageReductionPct: 0,
      externalDamageBonusPct: 0,
      allDamageBonusPct: honNguyenPct,
      allDamageReductionPct: honNguyenPct,
      leechBonusPct: honNguyenPct,
    },
  ]
}

export function evaluatePianxiangResonance(input: {
  readonly totals: ReadonlyPianxiangRecord
  readonly neiLi?: number
  readonly mainScrollPrimaryPianxiang?: PianxiangId | null
  readonly hasSpecialistTalent?: boolean
}): PianxiangResonanceSummary {
  // Talent #4 Chuyen Tinh Thien Huong boosts 20 mono thresholds by +15%.
  const specialistScale = input.hasSpecialistTalent ? 1.15 : 1.0
  const neiLi = input.neiLi ?? 0
  const monoByNature = {
    yin: buildMonoEffect('yin', input.totals.yin, neiLi, specialistScale),
    rou: buildMonoEffect('rou', input.totals.rou, neiLi, specialistScale),
    yang: buildMonoEffect('yang', input.totals.yang, neiLi, specialistScale),
    gang: buildMonoEffect('gang', input.totals.gang, neiLi, specialistScale),
    du: buildMonoEffect('du', input.totals.du, neiLi, specialistScale),
  } as const

  const harmonies = evaluateHarmonyThresholds(input.totals)
  const activeMonoBuffIds: string[] = []
  const activeTeamAuraIds: string[] = []
  for (const id of PIANXIANG_IDS) {
    const eff = monoByNature[id]
    if (eff.buffId) activeMonoBuffIds.push(eff.buffId)
    if (eff.isTeamAura && eff.buffId) activeTeamAuraIds.push(eff.buffId)
  }

  const activeHarmonyIds = harmonies.filter((h) => h.active).map((h) => h.id)
  const canKhon = harmonies[0]!
  const phichLich = harmonies[1]!
  const honNguyen = harmonies[2]!

  return {
    totals: { ...input.totals },
    mainPianxiang: getMainPianxiang(input.totals, input.mainScrollPrimaryPianxiang ?? null),
    monoByNature,
    activeMonoBuffIds,
    activeTeamAuraIds,
    harmonies,
    activeHarmonyIds,
    totalDamageBonusPct: monoByNature.yin.damageBonusPct + honNguyen.allDamageBonusPct,
    totalDamageTakenReductionPct: monoByNature.rou.damageTakenReductionPct + honNguyen.allDamageReductionPct,
    internalDamageReductionPct: canKhon.internalDamageReductionPct,
    externalDamageBonusPct: phichLich.externalDamageBonusPct,
    critRateBonus: monoByNature.gang.critRateBonus,
    leechBonusPct: honNguyen.leechBonusPct,
    regenHpPerTurn: monoByNature.yang.regenHpPerTurn,
    regenMpPerTurn: monoByNature.yang.regenMpPerTurn,
    poisonBonusDamage: monoByNature.du.poisonBonusDamage,
    poisonImmune: monoByNature.du.poisonImmune,
    poisonAuraDamagePerTurn: monoByNature.du.poisonAuraDamagePerTurn,
  }
}
