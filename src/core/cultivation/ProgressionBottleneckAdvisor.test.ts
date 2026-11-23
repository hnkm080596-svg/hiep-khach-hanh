// Headless tests for QI-D6 ProgressionBottleneckAdvisor (zero Combat Power score, <= 2 recommendations).

import { describe, expect, it } from 'vitest'
import { EQUIPMENT_SLOT_IDS } from '../contracts/equipment'
import {
  evaluateProgressionBottlenecks,
  MAX_BOTTLENECK_RECOMMENDATIONS,
  type ProgressionBottleneckInput,
} from './ProgressionBottleneckAdvisor'

function makeBaseInput(
  overrides: Partial<ProgressionBottleneckInput> = {},
): ProgressionBottleneckInput {
  return {
    realmId: 'postnatal',
    sectId: 'thieu_lam',
    insightCurrent: 0,
    totalInsightGained: 100,
    combatExp: 0,
    professionExp: 0,
    staminaCurrent: 120,
    staminaMax: 480,
    breakthroughEligible: false,
    pendingBreakthroughTalentCount: 0,
    emptyEquipmentSlotIds: [],
    cheapestAffordableNodeCost: null,
    canUpgradeCombatBox: false,
    canAdvanceBodyRefinement: false,
    ...overrides,
  }
}

describe('ProgressionBottleneckAdvisor (QI-D6 compliant)', () => {
  it('enforces MAX_BOTTLENECK_RECOMMENDATIONS = 2 and avoids Combat Power scores or legacy equipment_hall', () => {
    const out = evaluateProgressionBottlenecks(
      makeBaseInput({
        sectId: null,
        insightCurrent: 500,
        staminaCurrent: 450,
        staminaMax: 480,
        breakthroughEligible: true,
        pendingBreakthroughTalentCount: 1,
        emptyEquipmentSlotIds: ['weapon', 'mount'],
        cheapestAffordableNodeCost: 40,
        canUpgradeCombatBox: true,
      }),
    )

    expect(out).toHaveLength(MAX_BOTTLENECK_RECOMMENDATIONS)
    expect(out[0]!.targetDrawer).toBe('progression')
    expect(out[1]!.targetDrawer).toBe('progression')
    for (const item of out) {
      expect(JSON.stringify(item)).not.toContain('equipment_hall')
      expect(Object.prototype.hasOwnProperty.call(item, 'combatPower')).toBe(false)
    }
  })

  it('recommends dungeon_bestiary when ClaimResourcePool >= 85% and equipment when mount slot is empty', () => {
    const atThreshold = evaluateProgressionBottlenecks(
      makeBaseInput({
        staminaCurrent: 408, // exactly 85% of 480
        staminaMax: 480,
        emptyEquipmentSlotIds: ['mount'],
      }),
    )
    expect(atThreshold).toHaveLength(2)
    expect(atThreshold[0]).toMatchObject({
      reason: 'claim_pool_near_cap',
      targetDrawer: 'dungeon_bestiary',
    })
    expect(atThreshold[1]).toMatchObject({
      reason: 'empty_equipment_slots',
      targetDrawer: 'equipment',
      missingSlotIds: ['mount'],
    })

    const belowThreshold = evaluateProgressionBottlenecks(
      makeBaseInput({
        staminaCurrent: 400, // 83.3% < 85%
        staminaMax: 480,
        emptyEquipmentSlotIds: [],
        insightCurrent: 60,
        cheapestAffordableNodeCost: 50,
        sectId: null,
      }),
    )
    expect(belowThreshold.map((r) => r.targetDrawer)).toEqual(['heart_methods', 'sect'])
  })

  it('returns empty recommendations when all 7 slots incl. mount are equipped and no bottlenecks exist', () => {
    expect(EQUIPMENT_SLOT_IDS).toContain('mount')
    const out = evaluateProgressionBottlenecks(makeBaseInput())
    expect(out).toEqual([])
  })
})
