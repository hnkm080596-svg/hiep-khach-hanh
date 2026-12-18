// Unit tests for 5 Internal Natures (Pianxiang), GetMainPianxiang() (2A),
// one-way counters, 20 mono thresholds, and 3 harmony thresholds.

import { describe, expect, it } from 'vitest'
import {
  computeOneWayCounterMultiplier,
  createPianxiangRecord,
  createZeroPianxiang,
  getMainPianxiang,
  PIANXIANG_CROSS_MATRIX,
} from './pianxiang'
import { evaluatePianxiangResonance } from './PianxiangThresholds'

describe('Pianxiang 5 Internal Natures & 20+3 Thresholds (v3.1.1)', () => {
  it('enforces GetMainPianxiang (Decision 2A) tie-break and all-zero exemption', () => {
    expect(getMainPianxiang(createZeroPianxiang(), 'yang')).toBeNull()
    expect(getMainPianxiang(createPianxiangRecord({ rou: 80, gang: 60 }), 'gang')).toBe('rou')
    // Tie prefers mainScrollPrimaryPianxiang.
    expect(getMainPianxiang(createPianxiangRecord({ rou: 80, yang: 80 }), 'yang')).toBe('yang')
    expect(getMainPianxiang(createPianxiangRecord({ rou: 80, yang: 80 }), 'rou')).toBe('rou')
  })

  it('matches exact 5x5 cross-matrix and stretched one-way counters (Rou > Gang, Yang > Yin)', () => {
    expect(PIANXIANG_CROSS_MATRIX.yin.yang).toBe(-0.38)
    expect(PIANXIANG_CROSS_MATRIX.rou.gang).toBe(-0.41)
    expect(PIANXIANG_CROSS_MATRIX.yang.yin).toBe(-0.39)
    expect(PIANXIANG_CROSS_MATRIX.gang.rou).toBe(-0.4)
    expect(PIANXIANG_CROSS_MATRIX.du.yin).toBe(0.42)
    expect(PIANXIANG_CROSS_MATRIX.du.gang).toBe(0.42)

    expect(computeOneWayCounterMultiplier('rou', 'gang', 60)).toBeCloseTo(1.135, 2)
    expect(computeOneWayCounterMultiplier('rou', 'gang', 120)).toBeCloseTo(1.226, 2)
    expect(computeOneWayCounterMultiplier('yang', 'yin', 200)).toBeCloseTo(1.332, 2)
    expect(computeOneWayCounterMultiplier('yang', 'yin', 300)).toBeCloseTo(1.45, 3)
    // Reverse direction does not trigger counter.
    expect(computeOneWayCounterMultiplier('gang', 'rou', 300)).toBe(1.0)
    expect(computeOneWayCounterMultiplier('yin', 'yang', 300)).toBe(1.0)
  })

  it('activates 20 mono thresholds (30/70/130/150) including team auras and Talent #4 specialist boost', () => {
    const res = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ yin: 150, rou: 70, yang: 30, gang: 130, du: 150 }),
      neiLi: 120,
    })
    expect(res.monoByNature.yin.activeTier).toBe(150)
    expect(res.monoByNature.yin.isTeamAura).toBe(true)
    expect(res.monoByNature.yin.damageBonusPct).toBeCloseTo(0.15, 5)
    expect(res.monoByNature.rou.activeTier).toBe(70)
    expect(res.monoByNature.rou.damageTakenReductionPct).toBeCloseTo(0.08, 5)
    expect(res.monoByNature.gang.critRateBonus).toBeCloseTo(0.21, 5)
    expect(res.monoByNature.du.poisonImmune).toBe(true)
    expect(res.monoByNature.du.poisonAuraDamagePerTurn).toBeGreaterThan(0)
    expect(res.activeTeamAuraIds).toEqual(['yin_am_vuc', 'du_doc_vuc'])

    const boosted = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ yin: 150 }),
      hasSpecialistTalent: true,
    })
    expect(boosted.monoByNature.yin.damageBonusPct).toBeCloseTo(0.1725, 5)
  })

  it('evaluates Can Khon, Phich Lich, and Hon Nguyen harmony thresholds with exact +-10% & <15 guards', () => {
    const canKhon = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ yin: 80, yang: 88, rou: 10, gang: 10, du: 0 }),
    })
    expect(canKhon.activeHarmonyIds).toEqual(['can_khon'])
    expect(canKhon.internalDamageReductionPct).toBeCloseTo(80 / 400, 5)

    // Violating < 15 off-nature guard disables Can Khon.
    const polluted = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ yin: 80, yang: 80, rou: 15 }),
    })
    expect(polluted.activeHarmonyIds).toEqual([])

    const phichLich = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ gang: 100, rou: 95, yin: 0, yang: 14, du: 0 }),
    })
    expect(phichLich.activeHarmonyIds).toEqual(['phich_lich'])
    expect(phichLich.externalDamageBonusPct).toBeCloseTo(95 / 400, 5)

    // Hon Nguyen at 50 each (250 total) reaches 25% cap across damage, mitigation, and leech.
    const honNguyen = evaluatePianxiangResonance({
      totals: createPianxiangRecord({ yin: 50, rou: 50, yang: 50, gang: 50, du: 50 }),
    })
    expect(honNguyen.activeHarmonyIds).toEqual(['hon_nguyen'])
    expect(honNguyen.totalDamageBonusPct).toBeCloseTo(0.03 + 0.25, 5) // yin 30 (+3%) + hon nguyen (+25%)
    expect(honNguyen.leechBonusPct).toBeCloseTo(0.25, 5)
  })
})
