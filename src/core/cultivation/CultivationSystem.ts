// Authoritative Cultivation realm sub-tier progression (1..12 + hidden extreme 13..18)
// based strictly on monotonic totalInsightGained and long-grind offline durations (3d/7d/30d/365d).

import type { BreakthroughGateEligibility } from '../contracts/breakthrough'
import { DEFAULT_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { LIVE_REALM_IDS, type RealmId } from '../foundation/realm'

const STANDARD_MAX_SUB_TIER = 12
const EXTREME_MAX_SUB_TIER = 18

// Intentional long-grind durations per Live Realm at 8h/day (28,800s/day @ 1 insight/sec).
const REALM_OFFLINE_DAYS: Readonly<Record<(typeof LIVE_REALM_IDS)[number], number>> = {
  postnatal: 3,
  innate: 7,
  grandmaster: 30,
  great_grandmaster: 365,
}

export const REALM_INSIGHT_SPAN: Readonly<Record<RealmId, number>> = {
  postnatal: REALM_OFFLINE_DAYS.postnatal * DEFAULT_MAX_OFFLINE_SECONDS,
  innate: REALM_OFFLINE_DAYS.innate * DEFAULT_MAX_OFFLINE_SECONDS,
  grandmaster: REALM_OFFLINE_DAYS.grandmaster * DEFAULT_MAX_OFFLINE_SECONDS,
  great_grandmaster: REALM_OFFLINE_DAYS.great_grandmaster * DEFAULT_MAX_OFFLINE_SECONDS,
  martial_sovereign: 1_000 * DEFAULT_MAX_OFFLINE_SECONDS,
  martial_monarch: 3_000 * DEFAULT_MAX_OFFLINE_SECONDS,
}

const REALM_START_TOTAL_INSIGHT: Readonly<Record<RealmId, number>> = (() => {
  const p0 = 0
  const p1 = p0 + REALM_INSIGHT_SPAN.postnatal
  const p2 = p1 + REALM_INSIGHT_SPAN.innate
  const p3 = p2 + REALM_INSIGHT_SPAN.grandmaster
  const p4 = p3 + REALM_INSIGHT_SPAN.great_grandmaster
  const p5 = p4 + REALM_INSIGHT_SPAN.martial_sovereign
  return {
    postnatal: p0,
    innate: p1,
    grandmaster: p2,
    great_grandmaster: p3,
    martial_sovereign: p4,
    martial_monarch: p5,
  }
})()

export interface CultivationProgressSnapshot {
  readonly realmId: RealmId
  readonly nextRealmId: RealmId | null
  readonly subTier: number
  readonly isInExtremeRange: boolean
  readonly totalInsightGained: number
  readonly realmStartTotalInsight: number
  readonly realmStandardTargetTotalInsight: number
  readonly realmExtremeTargetTotalInsight: number
  readonly progressFractionToStandard: number
  readonly missingInsightForStandard: number
  readonly missingInsightForExtreme: number
}

export function getNextLiveRealmId(realmId: RealmId): RealmId | null {
  const idx = (LIVE_REALM_IDS as readonly string[]).indexOf(realmId)
  if (idx < 0 || idx >= LIVE_REALM_IDS.length - 1) return null
  return LIVE_REALM_IDS[idx + 1] ?? null
}

// Each sub-tier 1..12 divides the realm's standard span evenly; hidden tiers 13..18 each require
// +10% of the standard span so extreme qualification demands +50% additional cumulative grind.
export function getRealmStandardCumulativeInsight(realmId: RealmId): number {
  return REALM_START_TOTAL_INSIGHT[realmId] + REALM_INSIGHT_SPAN[realmId]
}

function getRealmExtremeCumulativeInsight(realmId: RealmId): number {
  return Math.round(
    REALM_START_TOTAL_INSIGHT[realmId] + REALM_INSIGHT_SPAN[realmId] * 1.5,
  )
}

export function evaluateCultivationProgress(
  realmId: RealmId,
  totalInsightGained: number,
): CultivationProgressSnapshot {
  const safeTotal = Number.isFinite(totalInsightGained) ? Math.max(0, totalInsightGained) : 0
  const start = REALM_START_TOTAL_INSIGHT[realmId]
  const span = REALM_INSIGHT_SPAN[realmId]
  const standardTarget = getRealmStandardCumulativeInsight(realmId)
  const extremeTarget = getRealmExtremeCumulativeInsight(realmId)
  const intoRealm = Math.max(0, safeTotal - start)

  let subTier = 1
  if (safeTotal >= extremeTarget) {
    subTier = EXTREME_MAX_SUB_TIER
  } else if (safeTotal >= standardTarget) {
    const extraSpan = extremeTarget - standardTarget
    const ratio = extraSpan > 0 ? (safeTotal - standardTarget) / extraSpan : 1
    subTier = Math.min(EXTREME_MAX_SUB_TIER, STANDARD_MAX_SUB_TIER + Math.floor(ratio * 6))
  } else {
    const ratio = span > 0 ? intoRealm / span : 1
    subTier = Math.min(STANDARD_MAX_SUB_TIER, 1 + Math.floor(ratio * (STANDARD_MAX_SUB_TIER - 1)))
  }

  const nextRealmId = getNextLiveRealmId(realmId)
  return {
    realmId,
    nextRealmId,
    subTier,
    isInExtremeRange: subTier > STANDARD_MAX_SUB_TIER,
    totalInsightGained: safeTotal,
    realmStartTotalInsight: start,
    realmStandardTargetTotalInsight: standardTarget,
    realmExtremeTargetTotalInsight: extremeTarget,
    progressFractionToStandard: span > 0 ? Math.min(1, intoRealm / span) : 1,
    missingInsightForStandard: Math.max(0, standardTarget - safeTotal),
    missingInsightForExtreme: Math.max(0, extremeTarget - safeTotal),
  }
}

export function evaluateBreakthroughGateEligibility(
  realmId: RealmId,
  totalInsightGained: number,
): BreakthroughGateEligibility {
  const snap = evaluateCultivationProgress(realmId, totalInsightGained)
  return {
    currentRealmId: realmId,
    nextRealmId: snap.nextRealmId,
    subTier: snap.subTier,
    eligibleStandard: snap.nextRealmId !== null && snap.subTier >= STANDARD_MAX_SUB_TIER,
    eligibleExtreme: snap.nextRealmId !== null && snap.subTier >= EXTREME_MAX_SUB_TIER,
    staminaCost: 0,
    missingInsight: snap.missingInsightForStandard,
  }
}
