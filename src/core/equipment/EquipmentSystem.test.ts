import { describe, expect, it } from 'vitest'
import {
  BASIC_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_CATALOG,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_PROTECTION_CAP,
  EQUIPMENT_SLOT_IDS,
  MATERIAL_BAG_SLOT_CAPACITY,
  MAX_STACK_AMOUNT,
} from '../contracts/equipment'
import { WEAPON_QUALIFICATION_KEYS } from '../contracts/qualifications'
import {
  applyCombatModifiersToAssembledStats,
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '../combat/assembledCombatAdapter'
import { ISLAND_FISH_CATALOG, WUXIA_WINE_RECIPES } from '../../data/professions/wineFishSilkCatalog'
import { inferWeaponQualificationFromTemplateId } from '../stats/QualificationSystem'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { switchEquipmentPage } from './ChienBaoPhoSystem'
import { buildStorageStacksForTab, getConsumableMetaById, getQualityRank, splitAmountIntoStacks } from './InventoryBagCatalog'
import {
  addEquipmentToBag,
  aggregateEquipmentStatModifiers,
  buyFromStarterMerchant,
  countLockedEquipmentItems,
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
  enhanceEquipmentSlot,
  equipItemFromBag,
  refineEquipmentItem,
  toggleEquipmentItemLock,
  washEquipmentSubAffixes,
} from './EquipmentSystem'

describe('Huong 2B EquipmentSystem, 3-Tier Blueprints/Minerals & Starter Merchant', () => {
  it('verifies 12+12 Blueprints, 7 Minerals, 7 slots w/ mount, and Merchant Tier-1 ±10% + 1 sub-affix rolls', () => {
    expect(BASIC_BLUEPRINT_CATALOG).toHaveLength(12)
    expect(MASTERWORK_BLUEPRINT_CATALOG).toHaveLength(12)
    expect(PRECIOUS_MINERAL_CATALOG).toHaveLength(7)
    expect(EQUIPMENT_SLOT_IDS).toContain('mount')
    expect(STARTER_MERCHANT_CATALOG.some((e) => e.slotId === 'mount')).toBe(false)

    // Tier 1 Merchant rolls baseRollFactor in [0.90, 1.10], always 'common', 1 minor sub-affix, and 2 forge uses.
    const sLow = createDefaultEquipmentSlice(2_000)
    const lowRoll = buyFromStarterMerchant({
      slice: sLow,
      entryId: 'shop_postnatal_weapon_iron_blade',
      playerRealmId: 'postnatal',
      instanceId: 'm_low',
      rng: () => 0.0,
    })
    expect(lowRoll.ok).toBe(true)
    expect(lowRoll.item?.rarity).toBe('common')
    expect(lowRoll.item?.tierOrigin).toBe('merchant')
    expect(lowRoll.item?.baseRollFactor).toBeCloseTo(0.9, 4)
    expect(lowRoll.item?.forgeUsesTotal).toBe(2)
    expect(lowRoll.item?.forgeUsesRemaining).toBe(2)
    expect(lowRoll.item?.v3SubAffixes).toHaveLength(1)

    const sHigh = createDefaultEquipmentSlice(2_000)
    const highRoll = buyFromStarterMerchant({
      slice: sHigh,
      entryId: 'shop_postnatal_weapon_iron_blade',
      playerRealmId: 'postnatal',
      instanceId: 'm_high',
      rng: () => 0.999999,
    })
    expect(highRoll.ok).toBe(true)
    expect(highRoll.item?.baseRollFactor).toBeCloseTo(1.1, 3)
    expect(highRoll.item?.v3SubAffixes).toHaveLength(1)
    expect(highRoll.item!.baseModifiers[0]!.flat!).toBeGreaterThanOrEqual(lowRoll.item!.baseModifiers[0]!.flat!)
  })

  it('supports mineral/passive modifiers, bag soft/overflow caps, wash, refine, and silver merchant', () => {
    const slice = createDefaultEquipmentSlice(2_000)

    const buyArmor = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_armor_leather_vest',
      playerRealmId: 'postnatal',
      discountRatio: 0.1,
      instanceId: 'inst_armor_1',
    })
    expect(buyArmor.ok).toBe(true)
    expect(buyArmor.finalPrice).toBe(126)
    expect(equipItemFromBag(slice, 'inst_armor_1').ok).toBe(true)

    const mwSword = createEquipmentItemInstance({
      instanceId: 'mw_w',
      templateId: 'mw_thanh_suong_kiem_t1',
      nameKey: 'equipment.items.mw_thanh_suong_kiem_t1.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
      blueprintId: 'bp_mw_thanh_suong_kiem',
      blueprintPassiveId: 'khinh_kiem_xuyen_hu',
      infusedMineralId: 'xich_viem_dong',
    })
    addEquipmentToBag(slice, mwSword)
    expect(equipItemFromBag(slice, 'mw_w').ok).toBe(true)

    expect(enhanceEquipmentSlot(slice, 'weapon').newLevel).toBe(1)
    expect(washEquipmentSubAffixes(slice, 'mw_w', () => 0.25).ok).toBe(true)
    const refineRes = refineEquipmentItem(slice, 'mw_w')
    expect(refineRes.ok).toBe(true)
    expect(refineRes.rarity).toBe('rare')
    const mods = aggregateEquipmentStatModifiers(slice)
    expect(mods.some((m) => m.sourceId === 'xich_viem_dong')).toBe(true)
    expect(mods.some((m) => m.sourceId === 'khinh_kiem_xuyen_hu')).toBe(true)

    // Bag 40 soft cap + 20 overflow queue.
    for (let i = 0; i < EQUIPMENT_BAG_SOFT_CAP + EQUIPMENT_OVERFLOW_CAP; i += 1) {
      addEquipmentToBag(
        slice,
        createEquipmentItemInstance({
          instanceId: `fill_${i}`,
          templateId: 'fill',
          nameKey: 'n',
          slotId: 'helmet',
          tierIndex: 0,
          rarity: 'common',
          origin: 'merchant',
        }),
      )
    }
    expect(slice.bag.length).toBe(EQUIPMENT_BAG_SOFT_CAP)
    expect(slice.overflowQueue.length).toBe(EQUIPMENT_OVERFLOW_CAP)
    expect(dissolveBagEquipment(slice, 'fill_0').ok).toBe(true)
    expect(slice.bag.length).toBe(EQUIPMENT_BAG_SOFT_CAP)
    expect(slice.overflowQueue.length).toBe(EQUIPMENT_OVERFLOW_CAP - 1)
  })

  it('applies optional orthodox merchant surchargeRatio vs tax-exempt baseline in buyFromStarterMerchant', () => {
    const slice = createDefaultEquipmentSlice(2_000)
    const taxed = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_armor_leather_vest',
      playerRealmId: 'postnatal',
      surchargeRatio: 0.2,
      instanceId: 'inst_taxed_armor',
    })
    expect(taxed.ok).toBe(true)
    expect(taxed.finalPrice).toBe(168)
    expect(slice.silver).toBe(1_832)

    const exempt = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_armor_leather_vest',
      playerRealmId: 'postnatal',
      surchargeRatio: 0,
      instanceId: 'inst_exempt_armor',
    })
    expect(exempt.ok).toBe(true)
    expect(exempt.finalPrice).toBe(140)
    expect(slice.silver).toBe(1_692)
  })

  it('covers all 6 canonical weapon types at both Postnatal (T0) and Innate (T1) plus 12 Basic Blueprints in Starter Merchant', () => {
    const postnatalWeapons = STARTER_MERCHANT_CATALOG.filter((entry) => entry.slotId === 'weapon' && entry.tierIndex === 0)
    const innateWeapons = STARTER_MERCHANT_CATALOG.filter((entry) => entry.slotId === 'weapon' && entry.tierIndex === 1)
    const coveredT0 = new Set(postnatalWeapons.map((entry) => entry.weaponType))
    const coveredT1 = new Set(innateWeapons.map((entry) => entry.weaponType))
    for (const weaponKey of WEAPON_QUALIFICATION_KEYS) {
      expect(coveredT0.has(weaponKey), `missing T0 merchant weapon: ${weaponKey}`).toBe(true)
      expect(coveredT1.has(weaponKey), `missing T1 merchant weapon: ${weaponKey}`).toBe(true)
    }
    const merchantBlueprints = STARTER_MERCHANT_CATALOG.filter((entry) => entry.category === 'blueprints')
    expect(merchantBlueprints).toHaveLength(12)

    expect(inferWeaponQualificationFromTemplateId('starter_fist_t0')).toBe('fist')
    expect(inferWeaponQualificationFromTemplateId('starter_dual_dagger_t0')).toBe('dual_dagger')
    expect(inferWeaponQualificationFromTemplateId('starter_hidden_flute_t0')).toBe('hidden_flute')
    expect(inferWeaponQualificationFromTemplateId('fine_dao_t1')).toBe('saber')
    expect(inferWeaponQualificationFromTemplateId('fine_bong_t1')).toBe('spear_staff')
    expect(inferWeaponQualificationFromTemplateId('fine_fist_t1')).toBe('fist')
    expect(inferWeaponQualificationFromTemplateId('fine_dual_dagger_t1')).toBe('dual_dagger')
    expect(inferWeaponQualificationFromTemplateId('fine_hidden_flute_t1')).toBe('hidden_flute')
  })

  it('enforces manual lock cap 10 across equipped/bag/overflow and blocks dissolve on locked items', () => {
    const slice = createDefaultEquipmentSlice(500)
    const equippedWep = createEquipmentItemInstance({
      instanceId: 'eq_w',
      templateId: 't_w',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    addEquipmentToBag(slice, equippedWep)
    expect(equipItemFromBag(slice, 'eq_w').ok).toBe(true)

    expect(toggleEquipmentItemLock(slice, 'eq_w')).toEqual({ ok: true, locked: true })
    expect(toggleEquipmentItemLock(slice, 'eq_w', true)).toEqual({ ok: true, locked: true })

    for (let i = 0; i < EQUIPMENT_BAG_SOFT_CAP; i += 1) {
      addEquipmentToBag(
        slice,
        createEquipmentItemInstance({
          instanceId: `lock_bag_${i}`,
          templateId: 'fill',
          nameKey: 'n',
          slotId: 'boots',
          tierIndex: 0,
          rarity: 'common',
          origin: 'merchant',
        }),
      )
    }
    const overflowItem = createEquipmentItemInstance({
      instanceId: 'lock_overflow_0',
      templateId: 'fill',
      nameKey: 'n',
      slotId: 'ring',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    addEquipmentToBag(slice, overflowItem)
    expect(slice.overflowQueue).toHaveLength(1)

    for (let i = 0; i < EQUIPMENT_PROTECTION_CAP - 2; i += 1) {
      expect(toggleEquipmentItemLock(slice, `lock_bag_${i}`).ok).toBe(true)
    }
    expect(toggleEquipmentItemLock(slice, 'lock_overflow_0')).toEqual({ ok: true, locked: true })
    expect(countLockedEquipmentItems(slice)).toBe(EQUIPMENT_PROTECTION_CAP)

    const lastLockBagId = `lock_bag_${EQUIPMENT_BAG_SOFT_CAP - 1}`
    expect(toggleEquipmentItemLock(slice, lastLockBagId)).toEqual({ ok: false, reason: 'protection_cap' })
    expect(dissolveBagEquipment(slice, 'lock_bag_0')).toEqual({ ok: false, reason: 'locked_item' })

    expect(toggleEquipmentItemLock(slice, 'lock_bag_0', false)).toEqual({ ok: true, locked: false })
    expect(dissolveBagEquipment(slice, 'lock_bag_0').ok).toBe(true)
    expect(toggleEquipmentItemLock(slice, lastLockBagId)).toEqual({ ok: true, locked: true })
    expect(toggleEquipmentItemLock(slice, 'missing_id')).toEqual({ ok: false, reason: 'not_found' })
  })

  it('splits Storage stacks at 1,000 cap (including Minerals & Blueprints) and separates pills/food_wine cleanly', () => {
    expect(MAX_STACK_AMOUNT).toBe(1_000)
    expect(MATERIAL_BAG_SLOT_CAPACITY).toBe(70)
    expect(splitAmountIntoStacks(2_501)).toEqual([1_000, 1_000, 501])
    expect(splitAmountIntoStacks(0)).toEqual([])

    const slice = createDefaultEquipmentSlice(0)
    slice.materials = {
      quang_sat: 2_350,
      iron_scrap: 15,
      han_thiet: 1_050,
      bp_basic_weapon_postnatal: 2,
      thong_mach_dan: 4,
      bound_cuu_hoa_ngoc_lo_hoan: 2,
      thanh_tam_tra: 3,
      my_tuu_ngo_dao: 1_205,
    }

    const materialsTab = buildStorageStacksForTab({
      equipment: slice,
      tab: 'materials',
    })
    expect(materialsTab.capacity).toBe(70)
    expect(materialsTab.uniqueKinds).toBe(4)
    expect(materialsTab.stacks.map((s) => `${s.itemId}:${s.stackAmount}`)).toEqual([
      'quang_sat:1000',
      'quang_sat:1000',
      'quang_sat:350',
      'iron_scrap:15',
      'han_thiet:1000',
      'han_thiet:50',
      'bp_basic_weapon_postnatal:2',
    ])
    const mineralMeta = materialsTab.stacks.find((s) => s.itemId === 'han_thiet')?.meta
    expect(mineralMeta?.category).toBe('mineral')
    expect(mineralMeta?.nameKey).toBe('equipment.minerals.han_thiet.name')
    const bpMeta = materialsTab.stacks.find((s) => s.itemId === 'bp_basic_weapon_postnatal')?.meta
    expect(bpMeta?.category).toBe('blueprint')
    expect(bpMeta?.nameKey).toBe('equipment.blueprints.bp_basic_weapon_postnatal.name')

    const pillsTab = buildStorageStacksForTab({ equipment: slice, tab: 'pills' })
    expect(pillsTab.uniqueKinds).toBe(2)
    expect(pillsTab.stacks.map((s) => `${s.itemId}:${s.stackAmount}`)).toEqual([
      'thong_mach_dan:4',
      'bound_cuu_hoa_ngoc_lo_hoan:2',
    ])
    expect(pillsTab.stacks.every((s) => s.meta.category === 'pill')).toBe(true)

    const foodWineTab = buildStorageStacksForTab({ equipment: slice, tab: 'food_wine' })
    expect(foodWineTab.uniqueKinds).toBe(2)
    expect(foodWineTab.stacks.map((s) => `${s.itemId}:${s.stackAmount}`)).toEqual([
      'thanh_tam_tra:3',
      'my_tuu_ngo_dao:1000',
      'my_tuu_ngo_dao:205',
    ])
    expect(foodWineTab.stacks.every((s) => s.meta.canConsume)).toBe(true)
    expect(getQualityRank('common')).toBe(1)
    expect(getQualityRank('legendary')).toBe(5)

    expect(WUXIA_WINE_RECIPES).toHaveLength(6)
    for (const wine of WUXIA_WINE_RECIPES) {
      const meta = getConsumableMetaById(wine.outputItemId)
      expect(meta?.cooldownSec).toBe(60)
      expect(meta?.isAlcohol).toBe(true)
    }
    expect(ISLAND_FISH_CATALOG).toHaveLength(5)
    for (const fish of ISLAND_FISH_CATALOG) {
      const meta = getConsumableMetaById(fish.id)
      expect(meta?.isMeat).toBe(true)
      expect(meta?.isAlcohol).toBe(false)
    }
  })

  it('enforces gear realm lock on equip & page switch and maps v3 stat modifiers cleanly', () => {
    const slice = createDefaultEquipmentSlice(0)
    const innateHelm = createEquipmentItemInstance({
      instanceId: 'helm_innate',
      templateId: 'helm_t1',
      nameKey: 'n',
      slotId: 'helmet',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
    })
    const grandmasterArmor = createEquipmentItemInstance({
      instanceId: 'armor_gm',
      templateId: 'armor_t2',
      nameKey: 'n',
      slotId: 'armor',
      tierIndex: 2,
      rarity: 'epic',
      origin: 'crafted',
    })
    const legacyResStats = new Set([
      'waterResistance',
      'fireResistance',
      'metalResistance',
      'woodResistance',
      'earthResistance',
    ])
    expect(innateHelm.baseModifiers.some((m) => legacyResStats.has(m.stat))).toBe(false)
    expect(grandmasterArmor.baseModifiers.some((m) => legacyResStats.has(m.stat))).toBe(false)

    const lowSelf = computeSelfCultivatedBaseStats({
      layer0BaseStats: {
        tiLi: 10,
        shenFa: 10,
        genGu: 20,
        neiLi: 10,
        zhiJue: 10,
        jingJue: 10,
        wuXing: 0,
        fuYuan: 10,
      },
    })
    const midSelf = computeSelfCultivatedBaseStats({
      layer0BaseStats: {
        tiLi: 10,
        shenFa: 10,
        genGu: 30,
        neiLi: 10,
        zhiJue: 10,
        jingJue: 10,
        wuXing: 0,
        fuYuan: 10,
      },
    })
    const highSelf = computeSelfCultivatedBaseStats({
      layer0BaseStats: {
        tiLi: 10,
        shenFa: 10,
        genGu: 75,
        neiLi: 10,
        zhiJue: 10,
        jingJue: 10,
        wuXing: 0,
        fuYuan: 10,
      },
    })

    addEquipmentToBag(slice, innateHelm)
    expect(equipItemFromBag(slice, 'helm_innate', lowSelf)).toMatchObject({
      ok: false,
      reason: 'stat_requirement_unmet',
      statRequirement: {
        met: false,
        statKey: 'genGu',
        requiredValue: 30,
        currentValue: 20,
        isMasterwork: false,
      },
    })
    expect(equipItemFromBag(slice, 'helm_innate', midSelf)).toEqual({ ok: true })

    slice.unlockedEquipmentPages = 2
    slice.equipmentPages['1'] = { armor: grandmasterArmor }
    expect(switchEquipmentPage(slice, 1, midSelf)).toMatchObject({
      ok: false,
      reason: 'stat_requirement_unmet',
      statRequirement: {
        met: false,
        statKey: 'genGu',
        requiredValue: 60,
        currentValue: 30,
        isMasterwork: false,
      },
    })
    expect(switchEquipmentPage(slice, 1, highSelf)).toEqual({
      ok: true,
      activePageIndex: 1,
    })

    const baseAssembled = buildFallbackPlayerAssembledStats({
      realmId: 'grandmaster',
      baseStats: { strength: 40, dexterity: 40, intelligence: 40, attunement: 40, vitality: 40 },
    })
    const stats = buildResolvedCombatStatsFromAssembled({ assembled: baseAssembled, zoneTierIndex: 2 })
    expect(stats.externalDamageFlat).toBeGreaterThan(0)
    expect(stats.internalPower).toBeGreaterThan(0)

    const modified = applyCombatModifiersToAssembledStats(baseAssembled, [
      { id: 'm1', sourceId: 'test', sourceType: 'buff', stat: 'critRating', flat: 100 },
      { id: 'm2', sourceId: 'test', sourceType: 'buff', stat: 'speed', flat: 10 },
      { id: 'm3', sourceId: 'test', sourceType: 'equipment', stat: 'multiHitRate', flat: 0.1 },
      { id: 'm4', sourceId: 'test', sourceType: 'equipment', stat: 'neiResistanceIgnorePct', flat: 0.2 },
      { id: 'm5', sourceId: 'test', sourceType: 'equipment', stat: 'blockRating', flat: 15 },
      { id: 'm6', sourceId: 'test', sourceType: 'equipment', stat: 'breakBlockRating', flat: 20 },
    ])
    expect(modified.critRate).toBeCloseTo(baseAssembled.critRate + 0.05, 5)
    expect(modified.attackSpeed).toBeCloseTo(baseAssembled.attackSpeed + 0.1, 4)
    expect(modified.moveSpeedMultiplier).toBeCloseTo(baseAssembled.moveSpeedMultiplier, 4)
    expect(modified.multiHitRate).toBeCloseTo(0.1, 5)
    expect(modified.neiResistanceIgnorePct).toBeCloseTo(0.2, 5)
    expect(modified.blockRating).toBe(baseAssembled.blockRating + 15)
    expect(modified.breakBlockRating).toBe(baseAssembled.breakBlockRating + 20)
  })
})
