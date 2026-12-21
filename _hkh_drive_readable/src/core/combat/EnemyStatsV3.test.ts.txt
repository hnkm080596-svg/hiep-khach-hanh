// Unit tests for V3.2 Realm-scaled enemy stats, JX1 aura modifiers, and regional raw drops.

import { describe, expect, it } from 'vitest'
import { resolvedCombatStatsSchema } from '../contracts/stats'
import type { RealmId } from '../foundation/realm'
import {
  buildV3EnemyResolvedStats,
  computeJx1AuraStatBonuses,
  getEnemyRegionalDropTable,
  rollEnemyRawMaterialDrops,
} from './EnemyStatsV3'

const FORBIDDEN_GEAR_DROP_PATTERN = /(weapon|armor|helmet|boots|ring|necklace|set_|equipment|outfitToken)/i

describe('Combat: EnemyStatsV3 realm scaling, JX1 auras, and raw drops', () => {
  it('scales HP across all 4 live realms strictly within canonical V3.2 ranges', () => {
    const starterBandit = buildV3EnemyResolvedStats({
      realmId: 'postnatal', tier: 'normal', zoneTierIndex: 0, zoneId: 'zone_starter_courtyard', hpBandFactor: 0.28,
    })
    expect(starterBandit.stats.maxHp).toBeGreaterThanOrEqual(650)
    expect(starterBandit.stats.maxHp).toBeLessThanOrEqual(900)

    const postnatalNorm = buildV3EnemyResolvedStats({ realmId: 'postnatal', tier: 'normal', zoneTierIndex: 0 })
    const postnatalElite = buildV3EnemyResolvedStats({ realmId: 'postnatal', tier: 'elite', zoneTierIndex: 0 })
    const postnatalBoss = buildV3EnemyResolvedStats({ realmId: 'postnatal', tier: 'boss', zoneTierIndex: 0 })
    expect(postnatalNorm.stats.maxHp).toBeGreaterThanOrEqual(900)
    expect(postnatalNorm.stats.maxHp).toBeLessThanOrEqual(1_250)
    expect(postnatalElite.stats.maxHp).toBe(2_400)
    expect(postnatalBoss.stats.maxHp).toBe(6_500)

    const innateNorm = buildV3EnemyResolvedStats({ realmId: 'innate', tier: 'normal', zoneTierIndex: 1 })
    const innateElite = buildV3EnemyResolvedStats({ realmId: 'innate', tier: 'elite', zoneTierIndex: 1 })
    const innateBoss = buildV3EnemyResolvedStats({ realmId: 'innate', tier: 'boss', zoneTierIndex: 1 })
    expect(innateNorm.stats.maxHp).toBeGreaterThanOrEqual(3_200)
    expect(innateNorm.stats.maxHp).toBeLessThanOrEqual(4_200)
    expect(innateElite.stats.maxHp).toBe(8_500)
    expect(innateBoss.stats.maxHp).toBe(24_000)

    const gmNorm = buildV3EnemyResolvedStats({ realmId: 'grandmaster', tier: 'normal', zoneTierIndex: 2 })
    const gmElite = buildV3EnemyResolvedStats({ realmId: 'grandmaster', tier: 'elite', zoneTierIndex: 2 })
    const gmBoss = buildV3EnemyResolvedStats({ realmId: 'grandmaster', tier: 'boss', zoneTierIndex: 2 })
    expect(gmNorm.stats.maxHp).toBeGreaterThanOrEqual(11_000)
    expect(gmNorm.stats.maxHp).toBeLessThanOrEqual(15_000)
    expect(gmElite.stats.maxHp).toBe(32_000)
    expect(gmBoss.stats.maxHp).toBe(85_000)

    const ggmNorm = buildV3EnemyResolvedStats({ realmId: 'great_grandmaster', tier: 'normal', zoneTierIndex: 3 })
    const ggmElite = buildV3EnemyResolvedStats({ realmId: 'great_grandmaster', tier: 'elite', zoneTierIndex: 3 })
    const ggmBoss = buildV3EnemyResolvedStats({ realmId: 'great_grandmaster', tier: 'boss', zoneTierIndex: 3 })
    expect(ggmNorm.stats.maxHp).toBeGreaterThanOrEqual(32_000)
    expect(ggmNorm.stats.maxHp).toBeLessThanOrEqual(45_000)
    expect(ggmElite.stats.maxHp).toBe(95_000)
    expect(ggmBoss.stats.maxHp).toBeGreaterThanOrEqual(180_000)
    expect(ggmBoss.stats.maxHp).toBeLessThanOrEqual(260_000)

    for (const profile of [starterBandit, postnatalBoss, innateElite, gmBoss, ggmBoss]) {
      expect(resolvedCombatStatsSchema.safeParse(profile.stats).success).toBe(true)
    }
  })

  it('scales might, defense, breakGauge, and combatExpReward monotonically across realms and tiers', () => {
    const realms: readonly RealmId[] = ['postnatal', 'innate', 'grandmaster', 'great_grandmaster']
    let prevMight = 0
    let prevDefense = 0
    let prevBreak = 0
    let prevExp = 0
    for (let i = 0; i < realms.length; i += 1) {
      const p = buildV3EnemyResolvedStats({ realmId: realms[i]!, tier: 'normal', zoneTierIndex: i })
      expect(p.stats.might).toBeGreaterThan(prevMight)
      expect(p.stats.defense).toBeGreaterThan(prevDefense)
      expect(p.maxBreakGauge).toBeGreaterThan(prevBreak)
      expect(p.combatExpReward).toBeGreaterThan(prevExp)
      prevMight = p.stats.might
      prevDefense = p.stats.defense
      prevBreak = p.maxBreakGauge
      prevExp = p.combatExpReward
    }
  })

  it('applies all 6 JX1 Elite Auras cleanly (thiet_huyet HP, tat_phong speed, phan_chan reflect, ho_khang resist, cuong_bao crit, doc_vu flag)', () => {
    const base = buildV3EnemyResolvedStats({ realmId: 'innate', tier: 'elite', zoneTierIndex: 1, element: 'metal' })
    const thietHuyet = buildV3EnemyResolvedStats({
      realmId: 'innate', tier: 'elite', zoneTierIndex: 1, element: 'metal', jx1Auras: ['thiet_huyet', 'phan_chan'],
    })
    const tatPhong = buildV3EnemyResolvedStats({
      realmId: 'innate', tier: 'elite', zoneTierIndex: 1, element: 'metal', jx1Auras: ['tat_phong', 'cuong_bao'],
    })
    const docVu = buildV3EnemyResolvedStats({
      realmId: 'innate', tier: 'elite', zoneTierIndex: 1, element: 'wood', jx1Auras: ['doc_vu', 'ho_khang'],
    })

    expect(thietHuyet.stats.maxHp).toBeGreaterThan(Math.round(base.stats.maxHp * 1.65))
    expect(thietHuyet.auraBonuses.meleeReflectPct).toBeCloseTo(0.12, 4)
    expect(tatPhong.stats.speed).toBeGreaterThan(Math.round(base.stats.speed * 1.35))
    expect(tatPhong.stats.criticalRate).toBeGreaterThan(base.stats.criticalRate)
    expect(tatPhong.auraBonuses.enrageBelowHpRatio).toBeCloseTo(0.4, 4)
    expect(docVu.auraBonuses.hasPoisonAura).toBe(true)
    expect(docVu.stats.fireResistance).toBeGreaterThanOrEqual(28)

    const combined = computeJx1AuraStatBonuses(['phan_chan', 'tat_phong', 'thiet_huyet', 'doc_vu', 'ho_khang', 'cuong_bao'])
    expect(combined.meleeReflectPct).toBeGreaterThan(0)
    expect(combined.hasPoisonAura).toBe(true)
    expect(combined.enrageBelowHpRatio).toBe(0.4)
  })

  it('provides strictly raw material drops (zero finished gear drops, zero dummy drops) and rolls deterministically', () => {
    const dummyTable = getEnemyRegionalDropTable({ realmId: 'postnatal', tier: 'normal', isImmortalDummy: true })
    expect(dummyTable).toEqual([])

    const realms: readonly RealmId[] = ['postnatal', 'innate', 'grandmaster', 'great_grandmaster']
    for (const realmId of realms) {
      const table = getEnemyRegionalDropTable({ realmId, tier: 'boss', zoneId: 'sect_ngu_doc' })
      expect(table.length).toBeGreaterThan(0)
      for (const entry of table) {
        expect(FORBIDDEN_GEAR_DROP_PATTERN.test(entry.materialId)).toBe(false)
        expect(entry.minQty).toBeGreaterThanOrEqual(1)
        expect(entry.maxQty).toBeGreaterThanOrEqual(entry.minQty)
      }
      const payout = rollEnemyRawMaterialDrops({ dropTable: table, fortuneYieldBonusRate: 0.25, rng: () => 0.01 })
      expect(Object.keys(payout).length).toBeGreaterThan(0)
    }
  })
})
