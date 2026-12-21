// Unit tests for CompactRealmCaps (Phuong An 2 Global Ceilings), 7-Layer UnitStatAssembler, and UnitStatsFeatureModule.

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import type { StatContribution } from '../kernel/GameModule'
import {
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
  FLAT_WUXING_CAP,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
} from './CompactRealmCaps'
import {
  computeSmoothBaseHpFromSelfGenGu,
  computeSmoothBaseMpFromSelfNeiLi,
} from './SelfCultivatedStats'
import {
  assembleUnitStats,
  combineIndependentProbabilities,
  computeAwarenessBonusRate,
  computeNeiDefenceMultiplier,
} from './UnitStatAssembler'
import { createUnitStatsFeatureModule, UNIT_STATS_MODULE_ID } from './UnitStatsModule'
import { buildUncappedEnemyResolvedStats } from '../combat/assembledCombatAdapter'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'

describe('7-Layer UnitStatAssembler & Global Ceilings (Phuong An 2)', () => {
  it('aggregates L0/L1/L2/L5/L6 without intermediate 60/120/200 realm walls up to global 300/200 ceilings', () => {
    const layer0 = createInitialLayer0BaseStats()
    layer0.tiLi = 120 // Not capped at 16 or 60!
    const masteries = createInitialWeaponMasteries()
    masteries.kiem = 80 // Not capped at 50!

    const contributions: StatContribution[] = [
      { sourceId: 'body', layer: 1, flatStats: { tiLi: 50 } },
      { sourceId: 'gear', layer: 2, flatStats: { tiLi: 50, weaponWeiLi: 45 } },
      { sourceId: 'xinfa', layer: 5, flatStats: { tiLi: 50 }, pianXiang: { yang: 40 } },
      { sourceId: 'mingji', layer: 6, flatStats: { tiLi: 50 } }, // Totals 320 -> clamps at global 300!
      { sourceId: 'combat_buff', layer: 3, flatStats: { tiLi: 15 } }, // In-combat Layer 3 buff exceeds 300 cleanly!
    ]

    const stats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: layer0,
      layer0WeaponMasteries: masteries,
      contributions,
      mainScrollPrimaryPianxiang: 'yang',
    })

    expect(stats.breakdowns.tiLi.layer0).toBe(120)
    expect(stats.breakdowns.tiLi.layer1).toBe(50)
    expect(stats.breakdowns.tiLi.layer2).toBe(50)
    expect(stats.breakdowns.tiLi.layer5).toBe(50)
    expect(stats.breakdowns.tiLi.layer6).toBe(50)
    expect(stats.breakdowns.tiLi.outOfCombatTotal).toBe(GLOBAL_LUC_CAN_TOTAL_CAP)
    expect(stats.tiLi).toBe(315)
    expect(stats.weaponMasteries.kiem).toBe(80)
    expect(stats.weaponMasteryExtBonus.kiem).toBeCloseTo(0.08, 5)
    expect(stats.pianxiangResists.yang).toBe(40)
    expect(stats.mainPianxiang).toBe('yang')
    expect(stats.weaponWeiLi).toBe(45)
  })

  it('computes smooth base HP/MP curves from self-cultivated GenGu/NeiLi, NeiDefence floor 0.25, and -MP <= 50%', () => {
    expect(computeAwarenessBonusRate(10)).toBeCloseTo(0, 5)
    expect(computeAwarenessBonusRate(60)).toBeCloseTo(0.035, 5)
    expect(computeAwarenessBonusRate(200)).toBeCloseTo(0.133, 5)
    expect(computeAwarenessBonusRate(300)).toBeCloseTo(0.203, 5)
    expect(computeAwarenessBonusRate(400)).toBeCloseTo(0.25, 5)

    expect(combineIndependentProbabilities([0.05, 0.2])).toBeCloseTo(0.24, 5)
    expect(computeNeiDefenceMultiplier(300, 0.8)).toBe(0.25)

    const layer0 = createInitialLayer0BaseStats()
    layer0.genGu = 80
    layer0.neiLi = 80
    layer0.wuXing = 200
    layer0.fuYuan = 100

    const stats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: layer0,
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [
        {
          sourceId: 'test_caps',
          layer: 1,
          pctStats: { mpCostReductionRate: 0.9, leechRate: 0.8, healingEffectiveness: -0.95 },
          tags: ['EXCHANGE_PIANXIANG'],
        },
      ],
    })

    const expectedSmoothHp = computeSmoothBaseHpFromSelfGenGu(80)
    const expectedSmoothMp = computeSmoothBaseMpFromSelfNeiLi(80)
    const expectedHpCurve = Math.floor(1.0463 * Math.pow(80, 2.1747) * 0.1)
    const expectedMpCurve = Math.floor(7.3109 * Math.pow(80, 1.2712) * 0.1)
    expect(stats.maxHp).toBe(expectedSmoothHp + expectedHpCurve)
    expect(stats.maxMp).toBe(expectedSmoothMp + expectedMpCurve)
    expect(stats.mpCostReductionRate).toBe(0.5)
    expect(stats.leechRate).toBe(0.25)
    expect(stats.healingEffectiveness).toBe(0.1)
    expect(stats.accuracy).toBe(1.0)
    expect(stats.insightGainMultiplier).toBeCloseTo(2.0, 5)
    expect(stats.nodeInsightDiscountRate).toBeCloseTo(0.2, 5)
    expect(stats.fortuneYieldBonusRate).toBeCloseTo(0.5, 5)
    expect(stats.exchangePianxiangEnabled).toBe(true)
  })

  it('plugs into GameKernel with global safety caps (300/200) and hot-unplugs cleanly', () => {
    const kernel = new GameKernel({ nowMs: () => 1_000 })
    kernel.registerModule(createUnitStatsFeatureModule())

    const res = kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'tiLi', delta: 500 },
    })
    expect(res.ok).toBe(true)
    expect(res.data?.after).toBe(GLOBAL_LUC_CAN_TOTAL_CAP)

    const mastRes = kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_weapon_mastery',
      payload: { weaponKey: 'kiem', delta: 500 },
    })
    expect(mastRes.ok).toBe(true)
    expect(mastRes.data?.after).toBe(GLOBAL_WEAPON_MASTERY_CAP)

    const wxRes = kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'wuXing', delta: 500 },
    })
    expect(wxRes.ok).toBe(true)
    expect(wxRes.data?.after).toBe(FLAT_WUXING_CAP)
    expect(wxRes.data?.cap).toBe(200)

    expect(kernel.unregisterModule(UNIT_STATS_MODULE_ID)).toBe(true)
    expect(kernel.hasModule(UNIT_STATS_MODULE_ID)).toBe(false)
  })

  it('builds uncapped enemy resolved stats cleanly beyond player 300/400 compact limits', () => {
    const midBoss = buildUncappedEnemyResolvedStats({
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 300, dexterity: 300, intelligence: 300, attunement: 300, vitality: 300 },
      zoneTierIndex: 3,
      isBoss: true,
    })
    const raidBoss = buildUncappedEnemyResolvedStats({
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 950, dexterity: 700, intelligence: 800, attunement: 650, vitality: 900 },
      zoneTierIndex: 5,
      isBoss: true,
    })
    expect(Number.isFinite(raidBoss.maxHp)).toBe(true)
    expect(Number.isFinite(raidBoss.might)).toBe(true)
    expect(raidBoss.strength).toBe(950)
    expect(raidBoss.vitality).toBe(900)
    expect(raidBoss.might).toBeGreaterThan(midBoss.might * 2)
    expect(raidBoss.maxHp).toBeGreaterThan(midBoss.maxHp * 2)
    expect(raidBoss.defense).toBeGreaterThan(midBoss.defense * 2)
    expect(raidBoss.armorRating).toBeGreaterThan(midBoss.armorRating * 2)
  })
})
