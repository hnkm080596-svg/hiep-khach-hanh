// Unit tests for Huong 2B EquipmentV3Policy, 7 Precious Minerals, 12 Masterwork Blueprints,
// WeaponWeiLi 3-tier multipliers, bare-hand fallback, and WorldUniqueContract.

import { describe, expect, it } from 'vitest'
import {
  BASIC_BLUEPRINT_CATALOG,
  BLUEPRINT_PASSIVE_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_BASELINE_MULT,
  MERCHANT_TIER1_BASELINE_MULT,
  PRECIOUS_MINERAL_CATALOG,
  getMineralForgeCostByTier,
  resolvePreciousMineralBonuses,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { aggregateEquipmentStatModifiers, createDefaultEquipmentSlice } from './EquipmentSystem'
import {
  buildBlueprintAndMineralLayer2Contributions,
  computeWeaponWeiLi,
  resolveBareHandWeaponFallback,
} from './EquipmentV3Policy'
import {
  WORLD_UNIQUE_DESTINY_MAX_DAYS,
  WORLD_UNIQUE_DESTINY_MIN_DAYS,
  WORLD_UNIQUE_LIVE_CATALOG,
  createWorldUniqueDestinyWindow,
  isWorldUniqueActiveAt,
  worldUniqueRecordSchema,
} from './WorldUniqueContract'

describe('EquipmentV3Policy (Huong 2B: Blueprints, 7 Minerals, WeaponWeiLi & WorldUnique)', () => {
  it('computes WeaponWeiLi across merchant (0.85x), basic (1.0x), and masterwork (1.12x) baselines + enhance', () => {
    expect(computeWeaponWeiLi({ realmId: 'postnatal', rarity: 'common', slotEnhanceLevel: 0 })).toBe(80)
    expect(
      computeWeaponWeiLi({
        realmId: 'postnatal',
        rarity: 'common',
        slotEnhanceLevel: 0,
        tierOrigin: 'merchant',
        baseRollFactor: 0.9,
      }),
    ).toBe(Math.round(80 * MERCHANT_TIER1_BASELINE_MULT * 0.9))
    expect(
      computeWeaponWeiLi({
        realmId: 'postnatal',
        rarity: 'common',
        slotEnhanceLevel: 0,
        tierOrigin: 'masterwork_blueprint',
      }),
    ).toBe(Math.round(80 * MASTERWORK_BLUEPRINT_BASELINE_MULT))
    expect(computeWeaponWeiLi({ realmId: 'postnatal', rarity: 'legendary', slotEnhanceLevel: 20 })).toBe(270)
    expect(computeWeaponWeiLi({ realmId: 'great_grandmaster', rarity: 'legendary', slotEnhanceLevel: 20 })).toBe(2_160)

    const bare0 = resolveBareHandWeaponFallback()
    expect(bare0.weaponType).toBe('quyen')
    expect(bare0.weaponWeiLi).toBe(52)

    const bare = resolveBareHandWeaponFallback({
      quyenMastery: 60,
      selfTiLi: 40,
      selfNeiLi: 40,
    })
    expect(bare.weaponType).toBe('quyen')
    expect(bare.weaponWeiLi).toBe(171)
  })

  it('defines 12 Basic Blueprints, 12 Masterwork Blueprints, and 7 Precious Minerals scaled by realm tier (1/2/3/5)', () => {
    expect(BASIC_BLUEPRINT_CATALOG).toHaveLength(12)
    expect(MASTERWORK_BLUEPRINT_CATALOG).toHaveLength(12)
    expect(BLUEPRINT_PASSIVE_CATALOG).toHaveLength(12)
    expect(PRECIOUS_MINERAL_CATALOG).toHaveLength(7)

    expect(getMineralForgeCostByTier(0)).toBe(1)
    expect(getMineralForgeCostByTier(1)).toBe(2)
    expect(getMineralForgeCostByTier(2)).toBe(3)
    expect(getMineralForgeCostByTier(3)).toBe(5)

    // huyen_thiet_khoang grants breakBlockRating on weapon/ring/necklace and blockRating on helmet/armor/boots.
    const wpnMineral = resolvePreciousMineralBonuses('huyen_thiet_khoang', 3, 'weapon')
    expect(wpnMineral.pianXiang.gang).toBe(12)
    expect(wpnMineral.flatStats.breakBlockRating).toBe(25)
    expect(wpnMineral.flatStats.blockRating).toBeUndefined()

    const armMineral = resolvePreciousMineralBonuses('huyen_thiet_khoang', 3, 'armor')
    expect(armMineral.pianXiang.gang).toBe(12)
    expect(armMineral.flatStats.blockRating).toBe(25)
    expect(armMineral.flatStats.breakBlockRating).toBeUndefined()

    // van_thiet_sa enables heavy crit (x1.8) + critRate [2%, 4%, 6%, 8%].
    const meteor = resolvePreciousMineralBonuses('van_thiet_sa', 2, 'ring')
    expect(meteor.pctStats.critRate).toBeCloseTo(0.06, 5)
    expect(meteor.tags).toContain('CRIT_SOURCE_HEAVY_1_8X')

    // thanh_ngoc_tuy grants attackSpeedPct + mpCostReductionRate cleanly across tiers.
    const jade = resolvePreciousMineralBonuses('thanh_ngoc_tuy', 3, 'necklace')
    expect(jade.pctStats.attackSpeedPct).toBeCloseTo(0.08, 5)
    expect(jade.pctStats.mpCostReductionRate).toBeCloseTo(0.1, 5)
  })

  it('builds Layer-2 mineral & passive contributions cleanly and aggregates legacy combat modifiers', () => {
    const contribs = buildBlueprintAndMineralLayer2Contributions([
      {
        slotId: 'weapon',
        effectiveTierIndex: 1,
        infusedMineralId: 'van_thiet_sa',
        blueprintPassiveId: 'khinh_kiem_xuyen_hu',
      },
      {
        slotId: 'armor',
        effectiveTierIndex: 2,
        infusedMineralId: 'xich_viem_dong',
        blueprintPassiveId: 'ho_tam_nhuyen_giap',
        baseSlotMaxHp: 400,
      },
    ])
    const mineralContrib = contribs.find((c) => c.sourceId === 'precious_minerals_v3')
    const passiveContrib = contribs.find((c) => c.sourceId === 'blueprint_passives_v3')

    expect(mineralContrib?.tags).toContain('CRIT_SOURCE_HEAVY_1_8X')
    expect(mineralContrib?.pianXiang?.yang).toBe(9)
    expect(mineralContrib?.pctStats?.critRate).toBeCloseTo(0.04, 5)
    expect(mineralContrib?.pctStats?.allDamageBonusPct).toBeCloseTo(0.06, 5)

    expect(passiveContrib?.pctStats?.armorPenRate).toBeCloseTo(0.08, 5)
    expect(passiveContrib?.pctStats?.neiDefenceAddRate).toBeCloseTo(0.08, 5)
    expect(passiveContrib?.flatStats?.maxHp).toBe(Math.round(400 * 0.12))

    const eqSlice = createDefaultEquipmentSlice(0)
    eqSlice.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'mw_sword',
      templateId: 'mw_thanh_suong_kiem_t1',
      nameKey: 'equipment.items.mw_thanh_suong_kiem_t1.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
      blueprintId: 'bp_mw_thanh_suong_kiem',
      blueprintPassiveId: 'khinh_kiem_xuyen_hu',
      infusedMineralId: 'han_thiet',
    })
    const aggMods = aggregateEquipmentStatModifiers(eqSlice)
    expect(aggMods.some((m) => m.sourceId === 'han_thiet')).toBe(true)
    expect(aggMods.some((m) => m.sourceId === 'khinh_kiem_xuyen_hu')).toBe(true)
  })

  it('defines dormant WorldUniqueContract (0 live drops, 7..14 day destiny window)', () => {
    expect(WORLD_UNIQUE_DESTINY_MIN_DAYS).toBe(7)
    expect(WORLD_UNIQUE_DESTINY_MAX_DAYS).toBe(14)
    expect(WORLD_UNIQUE_LIVE_CATALOG).toEqual([])

    const win = createWorldUniqueDestinyWindow(1_000_000, 10)
    const rec = worldUniqueRecordSchema.parse({
      uniqueId: 'wu_y_thien_kiem',
      ownerUid: 'uid_hero_1',
      ownerName: 'Truong Tam Phong',
      claimedAtMs: win.claimedAtMs,
      expiresAtMs: win.expiresAtMs,
      passiveId: 'khinh_kiem_xuyen_hu',
      item: createEquipmentItemInstance({
        instanceId: 'wu_item_y_thien',
        templateId: 'mw_thanh_suong_kiem_t1',
        nameKey: 'equipment.uniques.wu_y_thien_kiem.name',
        slotId: 'weapon',
        weaponType: 'sword',
        tierIndex: 3,
        rarity: 'legendary',
        origin: 'crafted',
        tierOrigin: 'world_unique',
        blueprintPassiveId: 'khinh_kiem_xuyen_hu',
      }),
    })
    expect(isWorldUniqueActiveAt(rec, 1_000_500)).toBe(true)
    expect(isWorldUniqueActiveAt(rec, rec.expiresAtMs)).toBe(false)
  })
})
