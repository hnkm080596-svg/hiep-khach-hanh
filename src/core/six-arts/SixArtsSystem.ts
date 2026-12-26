// Unified 6 Six Arts System (0..200) on Pool 1 Activity Energy (v3.1.1, Ch. #14 & #20).
// Replaces legacy 5 Wu Xing professions: zero Profession Heart Method slot, zero switch cooldown,
// and strict WWM debit-on-success rule (0 Activity Energy spent on cancel/fail).

import { z } from 'zod'
import { SIX_ARTS_KEYS, type SixArtKey } from '../stats/CompactRealmCaps'

const SIX_ART_MAX_SCORE = 200
const EXP_PER_SIX_ART_POINT = 100
const SIX_ART_MAX_TIER = 10
const SIX_ART_POINTS_PER_TIER = 20

const SIX_ART_TIER_TITLE_IDS = [
  'nhap_mon',
  'so_nhap',
  'thanh_thuc',
  'tinh_thong',
  'tieu_thanh',
  'lanh_nghe',
  'dai_thanh',
  'xao_tuong',
  'dang_duong',
  'tong_su',
] as const

export type SixArtTierTitleId = (typeof SIX_ART_TIER_TITLE_IDS)[number]

export interface SixArtTierProgress {
  readonly score: number
  readonly maxScore: number
  readonly tier: number
  readonly maxTier: number
  readonly tierTitleId: SixArtTierTitleId
  readonly pointsInTier: number
  readonly pointsPerTier: number
  readonly tierProgressPct: number
}

export interface SixArtRequiredTierInfo {
  readonly requiredScore: number
  readonly tier: number
  readonly subPct: number
}

export function resolveSixArtTierProgress(score: number, exp = 0): SixArtTierProgress {
  const safeScore = Math.max(0, Math.min(SIX_ART_MAX_SCORE, Math.floor(Number.isFinite(score) ? score : 0)))
  const safeExp = Math.max(0, Math.floor(Number.isFinite(exp) ? exp : 0))
  const expInPoint = safeScore >= SIX_ART_MAX_SCORE ? 0 : safeExp % EXP_PER_SIX_ART_POINT
  const tier =
    safeScore >= SIX_ART_MAX_SCORE
      ? SIX_ART_MAX_TIER
      : Math.min(SIX_ART_MAX_TIER, Math.floor(safeScore / SIX_ART_POINTS_PER_TIER) + 1)
  const pointsInTier =
    safeScore >= SIX_ART_MAX_SCORE
      ? SIX_ART_POINTS_PER_TIER
      : safeScore - (tier - 1) * SIX_ART_POINTS_PER_TIER
  const tierExpSpan = SIX_ART_POINTS_PER_TIER * EXP_PER_SIX_ART_POINT
  const tierProgressPct =
    safeScore >= SIX_ART_MAX_SCORE
      ? 100
      : Math.min(100, Math.round(((pointsInTier * EXP_PER_SIX_ART_POINT + expInPoint) / tierExpSpan) * 100))
  return {
    score: safeScore,
    maxScore: SIX_ART_MAX_SCORE,
    tier,
    maxTier: SIX_ART_MAX_TIER,
    tierTitleId: SIX_ART_TIER_TITLE_IDS[tier - 1]!,
    pointsInTier,
    pointsPerTier: SIX_ART_POINTS_PER_TIER,
    tierProgressPct,
  }
}

export function resolveSixArtRequiredTier(requiredScore: number): SixArtRequiredTierInfo {
  const safe = Math.max(0, Math.min(SIX_ART_MAX_SCORE, Math.floor(Number.isFinite(requiredScore) ? requiredScore : 0)))
  const tier =
    safe >= SIX_ART_MAX_SCORE
      ? SIX_ART_MAX_TIER
      : Math.min(SIX_ART_MAX_TIER, Math.floor(safe / SIX_ART_POINTS_PER_TIER) + 1)
  const rem = safe >= SIX_ART_MAX_SCORE ? 0 : safe - (tier - 1) * SIX_ART_POINTS_PER_TIER
  return {
    requiredScore: safe,
    tier,
    subPct: Math.round((rem / SIX_ART_POINTS_PER_TIER) * 100),
  }
}

const sixArtProgressEntrySchema = z
  .object({
    score: z.number().int().min(0).max(SIX_ART_MAX_SCORE),
    exp: z.number().finite().min(0),
  })
  .strict()

export const sixArtsRecordSchema = z
  .object({
    cong_tuong: sixArtProgressEntrySchema,
    y_thuat: sixArtProgressEntrySchema,
    doc_thuat: sixArtProgressEntrySchema,
    tuu_nghe: sixArtProgressEntrySchema,
    cam_nghe: sixArtProgressEntrySchema,
    ky_nghe: sixArtProgressEntrySchema,
  })
  .strict()

export type SixArtsProgressMap = z.infer<typeof sixArtsRecordSchema>

export function createInitialSixArtsProgress(): SixArtsProgressMap {
  return {
    cong_tuong: { score: 0, exp: 0 },
    y_thuat: { score: 0, exp: 0 },
    doc_thuat: { score: 0, exp: 0 },
    tuu_nghe: { score: 0, exp: 0 },
    cam_nghe: { score: 0, exp: 0 },
    ky_nghe: { score: 0, exp: 0 },
  }
}

// Talent #21 Luc Nghe Da Tai: grants +20% Six Arts exp when >= 2 arts are trained >= 20.
export function gainSixArtExp(input: {
  readonly sixArts: SixArtsProgressMap
  readonly artKey: SixArtKey
  readonly baseExp: number
  readonly hasDaTaiTalent?: boolean
}): { readonly scoreBefore: number; readonly scoreAfter: number; readonly expGained: number } {
  const entry = input.sixArts[input.artKey]
  const scoreBefore = entry.score
  const expBefore = entry.exp
  const trainedCount = SIX_ARTS_KEYS.filter((k) => input.sixArts[k].score >= 20).length
  const synergyScale = input.hasDaTaiTalent && trainedCount >= 2 ? 1.2 : 1.0
  const expGained = Math.max(0, Math.round(Math.max(0, input.baseExp) * synergyScale))

  if (entry.score >= SIX_ART_MAX_SCORE) {
    return { scoreBefore, scoreAfter: entry.score, expGained: 0 }
  }
  // Increasing training cost prevents a single cheap minigame from maxing a profession in days.
  // Keep persisted exp in normalized 0..100-point units, and integrate per point so batching
  // cannot bypass diminishing returns. Existing scores and partial progress remain valid.
  let raw = expGained
  while (raw > 0 && entry.score < SIX_ART_MAX_SCORE) {
    const costScale = 1 + Math.pow(entry.score / 55, 1.8)
    const remaining = Math.max(0, EXP_PER_SIX_ART_POINT - entry.exp)
    const costToNext = remaining * costScale
    if (raw + 1e-9 >= costToNext) {
      raw = Math.max(0, raw - costToNext)
      entry.score += 1
      entry.exp = 0
    } else {
      entry.exp = Number(Math.min(EXP_PER_SIX_ART_POINT - 0.0001, entry.exp + raw / costScale).toFixed(4))
      raw = 0
    }
  }
  if (entry.score >= SIX_ART_MAX_SCORE) entry.exp = 0
  const actualExpGained = Math.max(
    0,
    (entry.score * EXP_PER_SIX_ART_POINT + entry.exp) - (scoreBefore * EXP_PER_SIX_ART_POINT + expBefore),
  )
  return { scoreBefore, scoreAfter: entry.score, expGained: actualExpGained }
}

// Dao Hoa Dao passive synergy (Ch. #17E): each Six Art >= 100 grants +3 WuXing.
export function computeMasteredSixArtsWuXingBonus(sixArts: SixArtsProgressMap): number {
  let mastered = 0
  for (const key of SIX_ARTS_KEYS) {
    if (sixArts[key].score >= 100) mastered += 1
  }
  return mastered * 3
}

// Upgrading Six Arts (0..200) linearly boosts profession output efficiency from 1.00x to 1.60x.
export function computeSixArtEfficiencyMultiplier(score: number): number {
  const clamped = Math.max(0, Math.min(SIX_ART_MAX_SCORE, Math.floor(Number.isFinite(score) ? score : 0)))
  return Number((1 + (clamped / SIX_ART_MAX_SCORE) * 0.6).toFixed(4))
}

export function computeAllSixArtsEfficiencyMultipliers(
  sixArts: SixArtsProgressMap,
): Readonly<Record<SixArtKey, number>> {
  return {
    cong_tuong: computeSixArtEfficiencyMultiplier(sixArts.cong_tuong.score),
    y_thuat: computeSixArtEfficiencyMultiplier(sixArts.y_thuat.score),
    doc_thuat: computeSixArtEfficiencyMultiplier(sixArts.doc_thuat.score),
    tuu_nghe: computeSixArtEfficiencyMultiplier(sixArts.tuu_nghe.score),
    cam_nghe: computeSixArtEfficiencyMultiplier(sixArts.cam_nghe.score),
    ky_nghe: computeSixArtEfficiencyMultiplier(sixArts.ky_nghe.score),
  }
}

export function evaluateSixArtCraftCompletion(input: {
  readonly sixArts: SixArtsProgressMap
  readonly artKey: SixArtKey
  readonly targetRealmId?: unknown
  readonly activityEnergyCost: number
  readonly status: 'cancelled' | 'failed' | 'awarded'
  readonly baseExpGain: number
  readonly hasDaTaiTalent?: boolean
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly debitedActivityEnergy: number
  readonly newScore: number
  readonly gainedExp?: number
} {
  // Zero realm gate: Cong Tuong and all Six Arts level freely regardless of RealmId.
  // WWM rule: 0 Activity Energy debited on cancel or failure!
  if (input.status !== 'awarded') {
    return { ok: true, debitedActivityEnergy: 0, newScore: input.sixArts[input.artKey].score }
  }
  const gained = gainSixArtExp({
    sixArts: input.sixArts,
    artKey: input.artKey,
    baseExp: input.baseExpGain,
    hasDaTaiTalent: input.hasDaTaiTalent,
  })
  return {
    ok: true,
    debitedActivityEnergy: Math.max(0, input.activityEnergyCost),
    newScore: gained.scoreAfter,
    gainedExp: gained.expGained,
  }
}
