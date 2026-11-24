// Pure deterministic Tier 3 Jianghu Social & Progression helpers.
// Strictly decoupled from PvP combat and Outfit Gacha RPC (fortune is 100% PvE/Profession only;
// consignment tax stays strictly invariant at 10%).

import type { JianghuAlignmentBand, JianghuReputationTier } from '../contracts/jianghu'
import {
  CONSIGNMENT_DEPOSIT_RATE,
  CONSIGNMENT_TAX_RATE,
  MAX_CONSIGNMENT_SLOTS,
  BASE_CONSIGNMENT_SLOTS,
} from '../contracts/professionEconomy'
import { FIVE_BASE_STAT_MIN } from '../contracts/stats'
import { computeHyperbolicRate } from './HyperbolicRating'

export const MAX_NODE_INSIGHT_DISCOUNT = 0.2
export const MIN_CONSIGNMENT_DEPOSIT_RATE = 0.01
export const MAX_CONSIGNMENT_DEPOSIT_RATE = CONSIGNMENT_DEPOSIT_RATE
const MAX_REPUTATION_BONUS_SLOTS = MAX_CONSIGNMENT_SLOTS - BASE_CONSIGNMENT_SLOTS
export const INVARIANT_CONSIGNMENT_TAX_RATE = CONSIGNMENT_TAX_RATE
export const MAX_FORTUNE_ENCOUNTER_PITY_BONUS = 0.3
export const MAX_FORTUNE_PROFESSION_YIELD_BONUS = 0.2

const INSIGHT_PER_INTELLIGENCE_ABOVE_BASE = 0.05
const INSIGHT_DISCOUNT_HALF_K = 100
const REPUTATION_PER_BONUS_SLOT = 200
const REPUTATION_FOR_MIN_DEPOSIT = 1_000
const FORTUNE_HALF_K = 100
const MAX_CHIVALROUS_MERCHANT_DISCOUNT = 0.05

function clampNonNeg(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return 0
  }
  return value
}

export function computeEffectiveInsight(intelligence: number, bonusInsight = 0): number {
  const safeIntel = Number.isFinite(intelligence) ? Math.max(FIVE_BASE_STAT_MIN, intelligence) : FIVE_BASE_STAT_MIN
  const intelDerived = (safeIntel - FIVE_BASE_STAT_MIN) * INSIGHT_PER_INTELLIGENCE_ABOVE_BASE
  return Number((clampNonNeg(bonusInsight) + intelDerived).toFixed(4))
}

// Hyperbolic insightCurrent node upgrade discount strictly bounded in [0, 0.20].
export function computeNodeInsightDiscount(effectiveInsight: number): number {
  const safe = clampNonNeg(effectiveInsight)
  if (safe <= 0) return 0
  const rate = computeHyperbolicRate(safe, MAX_NODE_INSIGHT_DISCOUNT, INSIGHT_DISCOUNT_HALF_K)
  return Math.min(MAX_NODE_INSIGHT_DISCOUNT, Math.max(0, rate))
}

export function computeDiscountedNodeInsightCost(
  baseCost: number,
  discountFraction = 0,
): number {
  const safeBase = Number.isFinite(baseCost) && baseCost > 0 ? baseCost : 0
  if (safeBase <= 0) return 0
  const safeDiscount = Number.isFinite(discountFraction)
    ? Math.min(MAX_NODE_INSIGHT_DISCOUNT, Math.max(0, discountFraction))
    : 0
  if (safeDiscount <= 0) return safeBase
  return Math.max(0, Math.round(safeBase * (1 - safeDiscount)))
}

export interface KarmaAlignmentStatus {
  readonly band: JianghuAlignmentBand
  readonly effectiveKarma: number
  readonly satKhi: number
  readonly isRedName: boolean
  readonly merchantDiscountFraction: number
}

export function computeKarmaAlignmentStatus(karma: number, satKhi = 0): KarmaAlignmentStatus {
  const safeKarma = Number.isFinite(karma) ? karma : 0
  const safeSatKhi = clampNonNeg(satKhi)
  const isRedName = safeSatKhi > 0
  if (isRedName || safeKarma <= -100) {
    return {
      band: 'notorious',
      effectiveKarma: safeKarma,
      satKhi: safeSatKhi,
      isRedName,
      merchantDiscountFraction: 0,
    }
  }
  if (safeKarma >= 100) {
    const steps = Math.floor(safeKarma / 200)
    const discount = Math.min(MAX_CHIVALROUS_MERCHANT_DISCOUNT, 0.01 + steps * 0.01)
    return {
      band: 'chivalrous',
      effectiveKarma: safeKarma,
      satKhi: 0,
      isRedName: false,
      merchantDiscountFraction: discount,
    }
  }
  return {
    band: 'neutral',
    effectiveKarma: safeKarma,
    satKhi: 0,
    isRedName: false,
    merchantDiscountFraction: 0,
  }
}

export interface ReputationMarketBenefits {
  readonly tier: JianghuReputationTier
  readonly bonusSlots: number
  readonly depositRate: number
  readonly taxRate: typeof CONSIGNMENT_TAX_RATE
}

// Expands market slots 10 -> 15 and lowers listing deposit 2% -> 1% while hard-locking tax at 10%.
export function computeReputationMarketBenefits(reputation: number): ReputationMarketBenefits {
  const safeRep = clampNonNeg(reputation)
  const bonusSlots = Math.min(
    MAX_REPUTATION_BONUS_SLOTS,
    Math.floor(safeRep / REPUTATION_PER_BONUS_SLOT),
  )
  const depositProgress = Math.min(1, safeRep / REPUTATION_FOR_MIN_DEPOSIT)
  const rawDeposit =
    MAX_CONSIGNMENT_DEPOSIT_RATE -
    (MAX_CONSIGNMENT_DEPOSIT_RATE - MIN_CONSIGNMENT_DEPOSIT_RATE) * depositProgress
  const depositRate = Number(
    Math.min(MAX_CONSIGNMENT_DEPOSIT_RATE, Math.max(MIN_CONSIGNMENT_DEPOSIT_RATE, rawDeposit)).toFixed(6),
  )
  let tier: JianghuReputationTier = 'nameless'
  if (safeRep >= 5_000) tier = 'jianghu_supreme'
  else if (safeRep >= 1_500) tier = 'grand_chivalrous'
  else if (safeRep >= 300) tier = 'rising_hero'

  return {
    tier,
    bonusSlots,
    depositRate,
    taxRate: CONSIGNMENT_TAX_RATE,
  }
}

export interface FortunePveProfessionBonuses {
  readonly encounterPityMultiplier: number
  readonly professionYieldBonus: number
  readonly pvpCombatMultiplier: 1
  readonly gachaRateDelta: 0
}

// Strictly PvE random-encounter pity and Profession yield only (0% PvP combat, 0% Outfit Gacha).
export function computeFortunePveProfessionBonuses(fortune: number): FortunePveProfessionBonuses {
  const safeFort = clampNonNeg(fortune)
  const pityBonus =
    safeFort > 0
      ? computeHyperbolicRate(safeFort, MAX_FORTUNE_ENCOUNTER_PITY_BONUS, FORTUNE_HALF_K)
      : 0
  const yieldBonus =
    safeFort > 0
      ? computeHyperbolicRate(safeFort, MAX_FORTUNE_PROFESSION_YIELD_BONUS, FORTUNE_HALF_K)
      : 0
  return {
    encounterPityMultiplier: Math.min(1 + MAX_FORTUNE_ENCOUNTER_PITY_BONUS, 1 + Math.max(0, pityBonus)),
    professionYieldBonus: Math.min(MAX_FORTUNE_PROFESSION_YIELD_BONUS, Math.max(0, yieldBonus)),
    pvpCombatMultiplier: 1,
    gachaRateDelta: 0,
  }
}
