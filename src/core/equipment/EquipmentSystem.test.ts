import { describe, expect, it } from 'vitest'
import { EQUIPMENT_SET_CATALOG } from '../../data/equipment/equipmentSetsCatalog'
import { createEquipmentItemInstance, WU_XING_GEM_CATALOG } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import { EQUIPMENT_BAG_SOFT_CAP, EQUIPMENT_OVERFLOW_CAP, EQUIPMENT_SLOT_IDS } from '../contracts/equipment'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { resolveCombatStats } from '../stats/StatCalculator'
import { EquipmentSetCombatRunner } from './EquipmentSetCombatRunner'
import {
  addEquipmentToBag,
  aggregateEquipmentStatModifiers,
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
  enhanceEquipmentSlot,
  equipItemFromBag,
  refineEquipmentItem,
  resolveEffectiveSocketedGems,
  resolveEquippedSets,
  socketGemOnEquippedSlot,
  washEquipmentSubAffixes,
} from './EquipmentSystem'

describe('EquipmentSystem, 12 Cross-Tier Sets (36 bonuses), 10 Gems & Starter Merchant', () => {
  it('verifies all 12 sets (36 seconds-based bonuses), 10 2-purpose gems (hpRegenPerSecond), and 7 slots w/ mount', () => {
    expect(EQUIPMENT_SET_CATALOG).toHaveLength(12)
    const totalBonuses = EQUIPMENT_SET_CATALOG.reduce((sum, s) => sum + s.bonuses.length, 0)
    expect(totalBonuses).toBe(36)
    expect(WU_XING_GEM_CATALOG).toHaveLength(10)
    const sinhMach = WU_XING_GEM_CATALOG.find((g) => g.gemId === 'sinh_mach')
    expect(sinhMach?.socketModifiers[0]?.stat).toBe('hpRegenPerSecond')
    expect(EQUIPMENT_SLOT_IDS).toContain('mount')
    expect(STARTER_MERCHANT_CATALOG.some((e) => e.slotId === 'mount')).toBe(true)
  })

  it('supports cross-tier set counting, bag soft/overflow caps, set dissolve protection, duplicate gem deduplication, and silver merchant', () => {
    const slice = createDefaultEquipmentSlice(2_000)

    // Buy mount from starter merchant with 10% discount.
    const buyMount = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_mount_courier_steed',
      playerRealmId: 'postnatal',
      discountRatio: 0.1,
      instanceId: 'inst_mount_1',
    })
    expect(buyMount.ok).toBe(true)
    expect(buyMount.finalPrice).toBe(315)
    expect(equipItemFromBag(slice, 'inst_mount_1').ok).toBe(true)

    // Cross-Tier Set Counting: mix tier 0 and tier 2 pieces of 'kinh_phong'.
    const setPieces = [
      createEquipmentItemInstance({ instanceId: 'kp_w', templateId: 't_w', nameKey: 'n', slotId: 'weapon', tierIndex: 0, rarity: 'rare', origin: 'crafted', setId: 'kinh_phong' }),
      createEquipmentItemInstance({ instanceId: 'kp_h', templateId: 't_h', nameKey: 'n', slotId: 'helmet', tierIndex: 1, rarity: 'rare', origin: 'crafted', setId: 'kinh_phong' }),
      createEquipmentItemInstance({ instanceId: 'kp_a', templateId: 't_a', nameKey: 'n', slotId: 'armor', tierIndex: 2, rarity: 'epic', origin: 'crafted', setId: 'kinh_phong' }),
      createEquipmentItemInstance({ instanceId: 'kp_b', templateId: 't_b', nameKey: 'n', slotId: 'boots', tierIndex: 0, rarity: 'rare', origin: 'crafted', setId: 'kinh_phong' }),
    ]
    for (const p of setPieces) {
      addEquipmentToBag(slice, p)
      expect(equipItemFromBag(slice, p.instanceId).ok).toBe(true)
    }
    const sets = resolveEquippedSets(slice)
    expect(sets.countsBySetId.kinh_phong).toBe(4)
    expect(sets.activeSets[0]?.unlockedBonuses.map((b) => b.threshold)).toEqual([2, 4])

    // Mount cannot accept gem sockets; duplicate gem across weapon & ring counts once.
    slice.ownedGems.pha_quan = 3
    expect(socketGemOnEquippedSlot(slice, 'mount', 'pha_quan')).toEqual({ ok: false, reason: 'mount_not_socketable' })
    expect(socketGemOnEquippedSlot(slice, 'weapon', 'pha_quan').ok).toBe(true)
    const ring = createEquipmentItemInstance({ instanceId: 'ring_1', templateId: 'r_t', nameKey: 'n', slotId: 'ring', tierIndex: 0, rarity: 'common', origin: 'merchant' })
    addEquipmentToBag(slice, ring)
    equipItemFromBag(slice, 'ring_1')
    expect(socketGemOnEquippedSlot(slice, 'ring', 'pha_quan').ok).toBe(true)
    expect(resolveEffectiveSocketedGems(slice)).toHaveLength(1)

    // Set dissolve protection, wash, refine, slot enhance.
    const protectedSetPiece = createEquipmentItemInstance({ instanceId: 'kp_bag', templateId: 't_r', nameKey: 'n', slotId: 'ring', tierIndex: 0, rarity: 'common', origin: 'crafted', setId: 'kinh_phong' })
    addEquipmentToBag(slice, protectedSetPiece)
    expect(dissolveBagEquipment(slice, 'kp_bag')).toEqual({ ok: false, reason: 'protected_set_piece' })
    expect(enhanceEquipmentSlot(slice, 'weapon').newLevel).toBe(1)
    expect(washEquipmentSubAffixes(slice, 'kp_w', () => 0.25).ok).toBe(true)
    expect(refineEquipmentItem(slice, 'kp_w').rarity).toBe('epic')
    expect(aggregateEquipmentStatModifiers(slice).length).toBeGreaterThan(2)

    // Bag 100 soft cap + 20 overflow queue.
    for (let i = 0; i < EQUIPMENT_BAG_SOFT_CAP + EQUIPMENT_OVERFLOW_CAP; i += 1) {
      addEquipmentToBag(
        slice,
        createEquipmentItemInstance({ instanceId: `fill_${i}`, templateId: 'fill', nameKey: 'n', slotId: 'helmet', tierIndex: 0, rarity: 'common', origin: 'merchant' }),
      )
    }
    expect(slice.bag.length).toBe(EQUIPMENT_BAG_SOFT_CAP)
    expect(slice.overflowQueue.length).toBe(EQUIPMENT_OVERFLOW_CAP)
    expect(dissolveBagEquipment(slice, 'fill_0').ok).toBe(true)
    expect(slice.bag.length).toBe(EQUIPMENT_BAG_SOFT_CAP)
    expect(slice.overflowQueue.length).toBe(EQUIPMENT_OVERFLOW_CAP - 1)

    // Dissolving a gemmed bag piece returns its socketed gem cleanly to ownedGems.
    const gemmed = createEquipmentItemInstance({
      instanceId: 'gemmed_armor',
      templateId: 't_gem_a',
      nameKey: 'n',
      slotId: 'armor',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    gemmed.socketedGemId = 'tran_son'
    slice.bag[0] = gemmed
    const beforeGemCount = slice.ownedGems.tran_son ?? 0
    expect(dissolveBagEquipment(slice, 'gemmed_armor').ok).toBe(true)
    expect(slice.ownedGems.tran_son).toBe(beforeGemCount + 1)
  })

  it('executes set activeBonuses in real-time seconds with cooldowns and buff durations', () => {
    const slice = createDefaultEquipmentSlice(0)
    const slots = ['weapon', 'helmet', 'armor', 'boots', 'ring', 'necklace'] as const
    for (const s of slots) {
      const piece = createEquipmentItemInstance({ instanceId: `kp_${s}`, templateId: `t_${s}`, nameKey: 'n', slotId: s, tierIndex: 0, rarity: 'epic', origin: 'crafted', setId: 'kinh_phong' })
      addEquipmentToBag(slice, piece)
      equipItemFromBag(slice, piece.instanceId)
    }

    const runner = new EquipmentSetCombatRunner()
    runner.syncFromEquipment(slice)
    expect(runner.getUnlockedEffectIds()).toEqual(['kinh_phong_2', 'kinh_phong_4', 'kinh_phong_6'])

    const stats = resolveCombatStats(DEFAULT_FIVE_BASE_STATS)
    const hit1 = runner.onHit({ isCrit: true, targetHasSeal: false, targetTelegraphing: false, playerHasWard: false, stats })
    expect(hit1.triggeredEffectIds).toContain('kinh_phong_2')
    expect(hit1.triggeredEffectIds).toContain('kinh_phong_4')
    expect(hit1.bonusDamage).toBeGreaterThan(0)
    expect(runner.getActiveBuffModifiers().some((m) => m.stat === 'moveSpeedMultiplier')).toBe(true)

    // Advance 4.1s -> 4s buff expires; step 2 more crits to trigger 6-piece whirlwind.
    runner.step(4.1, stats)
    expect(runner.getActiveBuffModifiers()).toHaveLength(0)
    runner.onHit({ isCrit: true, targetHasSeal: false, targetTelegraphing: false, playerHasWard: false, stats })
    const hit3 = runner.onHit({ isCrit: true, targetHasSeal: false, targetTelegraphing: false, playerHasWard: false, stats })
    expect(hit3.triggeredEffectIds).toContain('kinh_phong_6')
  })

  it('applies optional orthodox merchant surchargeRatio vs tax-exempt baseline in buyFromStarterMerchant', () => {
    const slice = createDefaultEquipmentSlice(2_000)
    const taxed = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_mount_courier_steed',
      playerRealmId: 'postnatal',
      surchargeRatio: 0.2,
      instanceId: 'inst_taxed_mount',
    })
    expect(taxed.ok).toBe(true)
    expect(taxed.finalPrice).toBe(420)
    expect(slice.silver).toBe(1_580)

    const exempt = buyFromStarterMerchant({
      slice,
      entryId: 'shop_postnatal_mount_courier_steed',
      playerRealmId: 'postnatal',
      surchargeRatio: 0,
      instanceId: 'inst_exempt_mount',
    })
    expect(exempt.ok).toBe(true)
    expect(exempt.finalPrice).toBe(350)
    expect(slice.silver).toBe(1_230)
  })
})
