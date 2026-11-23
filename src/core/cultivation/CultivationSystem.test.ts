import { describe, expect, it } from 'vitest'
import { DEFAULT_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import {
  evaluateBreakthroughGateEligibility,
  evaluateCultivationProgress,
  REALM_INSIGHT_SPAN,
} from './CultivationSystem'

describe('CultivationSystem: long-grind thresholds (3d/7d/30d/365d) and breakthrough gate', () => {
  it('enforces exact 3d/7d/30d/365d offline spans and sub-tier progression 1..18 without zeroing currency', () => {
    expect(REALM_INSIGHT_SPAN.postnatal).toBe(3 * DEFAULT_MAX_OFFLINE_SECONDS)
    expect(REALM_INSIGHT_SPAN.innate).toBe(7 * DEFAULT_MAX_OFFLINE_SECONDS)
    expect(REALM_INSIGHT_SPAN.grandmaster).toBe(30 * DEFAULT_MAX_OFFLINE_SECONDS)
    expect(REALM_INSIGHT_SPAN.great_grandmaster).toBe(365 * DEFAULT_MAX_OFFLINE_SECONDS)

    const early = evaluateCultivationProgress('postnatal', 0)
    expect(early.subTier).toBe(1)
    expect(early.missingInsightForStandard).toBe(86_400)

    const tier12 = evaluateCultivationProgress('postnatal', 86_400)
    expect(tier12.subTier).toBe(12)
    expect(tier12.isInExtremeRange).toBe(false)

    const extreme = evaluateCultivationProgress('postnatal', 86_400 * 1.5)
    expect(extreme.subTier).toBe(18)
    expect(extreme.isInExtremeRange).toBe(true)
  })

  it('unlocks BreakthroughGate solely via monotonic totalInsightGained with 0 stamina cost', () => {
    const blocked = evaluateBreakthroughGateEligibility('postnatal', 86_399)
    expect(blocked.eligibleStandard).toBe(false)
    expect(blocked.staminaCost).toBe(0)

    const ready = evaluateBreakthroughGateEligibility('postnatal', 86_400)
    expect(ready.eligibleStandard).toBe(true)
    expect(ready.eligibleExtreme).toBe(false)
    expect(ready.nextRealmId).toBe('innate')
    expect(ready.staminaCost).toBe(0)

    // Dormant ceiling cannot break through beyond great_grandmaster in M2.
    const capRealm = evaluateBreakthroughGateEligibility('great_grandmaster', 999_999_999)
    expect(capRealm.nextRealmId).toBeNull()
    expect(capRealm.eligibleStandard).toBe(false)
  })
})
