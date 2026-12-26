import { describe, expect, it } from 'vitest'
import { DEFAULT_MAX_OFFLINE_SECONDS, OFFLINE_CHU_THIEN_RATE } from '../foundation/clock'
import {
  evaluateCultivationProgress,
  REALM_INSIGHT_SPAN,
} from './CultivationSystem'

describe('CultivationSystem: insight progress spans without manual breakthrough gate', () => {
  it('enforces exact 3d/7d/30d/365d offline spans and sub-tier progression 1..18 without zeroing currency', () => {
    expect(REALM_INSIGHT_SPAN.postnatal).toBe(3 * DEFAULT_MAX_OFFLINE_SECONDS * OFFLINE_CHU_THIEN_RATE)
    expect(REALM_INSIGHT_SPAN.innate).toBe(7 * DEFAULT_MAX_OFFLINE_SECONDS * OFFLINE_CHU_THIEN_RATE)
    expect(REALM_INSIGHT_SPAN.grandmaster).toBe(30 * DEFAULT_MAX_OFFLINE_SECONDS * OFFLINE_CHU_THIEN_RATE)
    expect(REALM_INSIGHT_SPAN.great_grandmaster).toBe(365 * DEFAULT_MAX_OFFLINE_SECONDS * OFFLINE_CHU_THIEN_RATE)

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
})
