// Comprehensive Pass 2B-1 unit tests covering:
// 1. Chien Bao Pho multi-page independent 6-slot equipment loadouts + Realm Silver unlock + combat lock + save migration
// 2. Linear Mount Upgrade at Ma Phu (1..10) + UnitStatAssembler speed wiring + dissolve/merchant removal
// 3. Real Forging (100% Blueprint-gated, 7 Minerals 1/2/3/5, 12 Masterwork passives -> Cong Tuong EXP + event hook),
//    0-EXP maintenance ops, and V3 Bag Power Sort
// 4. Merchant Pricing Parity, sect_ngu_doc tax exempt badge, and Thuong Gia (-10% Merchant / 0% deposit)
// 5. Purge of local fake offers & elimination of the 92% self-rebate exploit

import { describe, expect, it, vi } from 'vitest'
import {
  BLUEPRINT_PASSIVE_BY_ID,
  getMineralForgeCostByTier,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { MOUNT_TIER_CATALOG } from '@/data/equipment/mountCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import {
  MAX_EQUIPMENT_PAGES,
  equipmentSliceSchema,
} from '@/core/contracts/equipment'
import { SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { getChienBaoPhoPageStatuses } from '@/core/equipment/ChienBaoPhoSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { computeEquipmentItemV3Power } from '@/core/equipment/EquipmentV3Policy'
import {
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
} from '@/core/equipment/EquipmentSystem'
import { executeRealEquipmentForge } from '@/core/equipment/RealForgingSystem'
import { isZoneTaxPunishExempt } from '@/core/equipment/MerchantPricing'
import {
  computeConsignmentDepositSilver,
  LocalConsignmentMarket,
} from '@/core/market/LocalConsignmentMarket'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { execSwitchEquipmentPage } from '@/core/orchestration/SessionGearForgeActions'
import { ensureM4SlicesPresent } from '@/core/orchestration/SessionM4Actions'
import { equipmentSliceValidator } from '@/services/save/slices/equipmentSlice'

function makeCoordinator(nowMs = 10_000_000): SessionCoordinator {
  return new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    random: () => 0.42,
  })
}

describe('Pass 2B-1: Chien Bao Pho Multi-Page 6-Slot Equipment Loadouts', () => {
  it('swaps independent 6-slot pages without returning items to bag, enforces Realm caps & combat lock', () => {
    const nowMs = 10_000_000
    const coord = makeCoordinator(nowMs)

    // Page 1 unlocked free; switching to locked Page 2 fails.
    expect(coord.switchEquipmentPage(1).ok).toBe(false)
    expect(coord.switchEquipmentPage(1).reason).toBe('page_locked')

    // Starter player (genGu = 10, tiLi = 10) cannot unlock Page 2 (needs genGu/tiLi >= 35).
    const starterSlices = coord.getDetachedSlices()
    starterSlices.equipment!.silver = 50_000
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: starterSlices }, nowMs)
    expect(coord.unlockEquipmentPage().reason).toBe('stat_requirement_unmet')

    // Raise self genGu >= 35 with 9,999 Silver -> rejects Page 2 unlock for insufficient_silver (10,000 cost) without deducting.
    const lowSilverCoord = makeCoordinator(nowMs)
    const lowSlices = lowSilverCoord.getDetachedSlices()
    lowSlices.unitStatsV3!.layer0BaseStats.genGu = 35
    lowSlices.equipment!.silver = 9_999
    lowSilverCoord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: lowSlices }, nowMs)
    expect(lowSilverCoord.unlockEquipmentPage()).toEqual({
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 10_000,
    })
    expect(lowSilverCoord.getDetachedSlices().equipment!.silver).toBe(9_999)

    // With self tiLi >= 35 & genGu >= 35, Page 2 unlocks for 10,000 Silver; Page 3 needs self genGu >= 85!
    const page2Slices = coord.getDetachedSlices()
    page2Slices.unitStatsV3!.layer0BaseStats.genGu = 35
    page2Slices.unitStatsV3!.layer0BaseStats.tiLi = 35
    page2Slices.equipment!.silver = 45_000
    const swordA = createEquipmentItemInstance({
      instanceId: 'sword_page1',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
      rng: () => 0.3,
    })
    const saberB = createEquipmentItemInstance({
      instanceId: 'saber_page2',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 1,
      rarity: 'epic',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_innate',
      rng: () => 0.5,
    })
    page2Slices.equipment!.bag.push(swordA, saberB)
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: page2Slices }, nowMs)

    const silverBeforeUnlock = coord.getDetachedSlices().equipment!.silver
    const unlockRes = coord.unlockEquipmentPage()
    expect(unlockRes.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(2)
    expect(silverBeforeUnlock - coord.getDetachedSlices().equipment!.silver).toBe(10_000)
    expect(coord.unlockEquipmentPage().reason).toBe('stat_requirement_unmet')

    // Raising self genGu >= 85 unlocks Page 3 for 30,000 Silver; Page 4 is locked forever (MAX_EQUIPMENT_PAGES = 3).
    const page3Slices = coord.getDetachedSlices()
    page3Slices.unitStatsV3!.layer0BaseStats.genGu = 85
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: page3Slices }, nowMs)
    const silverBeforeP3 = coord.getDetachedSlices().equipment!.silver
    expect(coord.unlockEquipmentPage().ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(MAX_EQUIPMENT_PAGES)
    expect(silverBeforeP3 - coord.getDetachedSlices().equipment!.silver).toBe(30_000)
    expect(coord.unlockEquipmentPage().reason).toBe('max_pages_unlocked')

    const maxPageSlices = coord.getDetachedSlices()
    maxPageSlices.unitStatsV3!.layer0BaseStats.genGu = 160
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: maxPageSlices }, nowMs)
    expect(coord.unlockEquipmentPage().reason).toBe('max_pages_unlocked')
    expect(coord.switchEquipmentPage(3).reason).toBe('invalid_page_index')

    // Equip swordA on Page 1.
    expect(coord.equipBagItem('sword_page1').ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.equipped.weapon?.instanceId).toBe('sword_page1')
    expect(coord.getDetachedSlices().equipment!.bag.some((b) => b.instanceId === 'sword_page1')).toBe(false)

    // Switch to Page 2: swordA stays on Page 1 and does NOT return to bag!
    expect(coord.switchEquipmentPage(1).ok).toBe(true)
    const afterSwitchTo2 = coord.getDetachedSlices().equipment!
    expect(afterSwitchTo2.activeEquipmentPageIndex).toBe(1)
    expect(afterSwitchTo2.equipped.weapon).toBeUndefined()
    expect(afterSwitchTo2.bag.some((b) => b.instanceId === 'sword_page1')).toBe(false)
    expect(afterSwitchTo2.equipmentPages['0']?.weapon?.instanceId).toBe('sword_page1')

    // Equip saberB on Page 2, then switch back to Page 1.
    expect(coord.equipBagItem('saber_page2').ok).toBe(true)
    expect(coord.switchEquipmentPage(0).ok).toBe(true)
    const afterReturnTo1 = coord.getDetachedSlices().equipment!
    expect(afterReturnTo1.equipped.weapon?.instanceId).toBe('sword_page1')
    expect(afterReturnTo1.equipmentPages['1']?.weapon?.instanceId).toBe('saber_page2')
    expect(afterReturnTo1.bag.some((b) => b.instanceId === 'saber_page2')).toBe(false)

    // Inactive Page 2 item cannot be dissolved from bag or listed.
    expect(coord.dissolveEquipment('saber_page2').ok).toBe(false)

    // Combat lock blocks page switching.
    const combatLockRes = execSwitchEquipmentPage({
      slices: coord.getDetachedSlices(),
      kernel: coord.kernel,
      pageIndex: 1,
      inCombat: true,
    })
    expect(combatLockRes.ok).toBe(false)
    expect(combatLockRes.reason).toBe('blocked_in_combat')
    expect(afterReturnTo1.activeEquipmentPageIndex).toBe(0)
  })

  it('keeps SAVE_SCHEMA_VERSION=3 and clean-breaks incompatible legacy gem/set saves on restore', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(3)
    const legacyMount = createEquipmentItemInstance({
      instanceId: 'legacy_steed_1',
      templateId: 'courier_steed_t0',
      nameKey: 'equipment.templates.courier_steed_t0.name',
      slotId: 'mount',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    const rawLegacy = {
      equipped: { mount: legacyMount },
      slotEnhanceLevels: { weapon: 2, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 1 },
      bag: [],
      overflowQueue: [],
      ownedGems: { pha_quan: 2 },
      materials: {},
      silver: 400,
    }
    expect(equipmentSliceValidator.validate(rawLegacy).ok).toBe(false)

    // Descriptor helper exposes active/unlockable/locked_ineligible sequentially without skipping Page 2.
    const gmUnopened = createDefaultEquipmentSlice(50_000)
    expect(getChienBaoPhoPageStatuses(gmUnopened, { genGu: 85, tiLi: 85 }).map((d) => d.status)).toEqual([
      'active',
      'unlockable',
      'locked_ineligible',
    ])
    expect(equipmentSliceSchema.safeParse(gmUnopened).success).toBe(true)
  })
})

describe('Pass 2B-1: Linear Mount Upgrade at Ma Phu', () => {
  it('removes mounts from merchant & dissolve, and linearly upgrades Tier 0 -> 10 with live speed stats', () => {
    // 0 mount entries in regular NPC Merchant catalog
    expect(STARTER_MERCHANT_CATALOG.some((e) => e.slotId === 'mount')).toBe(false)

    // dissolveBagEquipment strictly forbids dissolving a mount
    const eq = createDefaultEquipmentSlice()
    const mountObj = createEquipmentItemInstance({
      instanceId: 'illegal_bag_mount',
      templateId: 'courier_steed_t0',
      nameKey: 'equipment.templates.courier_steed_t0.name',
      slotId: 'mount',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    eq.bag.push(mountObj)
    const dissolveMountRes = dissolveBagEquipment(eq, 'illegal_bag_mount')
    expect(dissolveMountRes.ok).toBe(false)
    expect(dissolveMountRes.reason).toBe('mount_cannot_dissolve')

    const nowMs = 11_000_000
    const coord = makeCoordinator(nowMs)
    const slices = coord.getDetachedSlices()
    slices.world.currentZoneId = 'wild_nam_lam' // not a safe town
    slices.equipment!.silver = 500_000
    for (const tierDef of MOUNT_TIER_CATALOG) {
      for (const [matId, qty] of Object.entries(tierDef.materialCosts)) {
        slices.equipment!.materials[matId] = (slices.equipment!.materials[matId] ?? 0) + qty * 2
      }
    }
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    // Blocked outside safe town
    expect(coord.upgradeMount().reason).toBe('requires_mount_merchant_town')

    // Move into town_gia_hung and upgrade all 10 tiers linearly
    const townSlices = coord.getDetachedSlices()
    townSlices.world.currentZoneId = 'town_gia_hung'
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: townSlices }, nowMs)

    const baseMoveMult = coord.exportV3UiContracts('solo').unitStats.assembled.moveSpeedMultiplier
    const baseOocMove = coord.exportV3UiContracts('solo').unitStats.assembled.outOfCombatMoveSpeed

    for (let targetTier = 1; targetTier <= 10; targetTier += 1) {
      const res = coord.upgradeMount()
      expect(res.ok).toBe(true)
      const expectedDef = MOUNT_TIER_CATALOG[targetTier - 1]!
      const after = coord.getDetachedSlices().equipment!
      expect(after.mountState.tier).toBe(targetTier)
      expect(after.mountState.mountId).toBe(expectedDef.mountId)
      expect(coord.exportV3UiContracts('solo').unitStats.assembled.moveSpeedMultiplier).toBeCloseTo(baseMoveMult, 4)
      expect(
        coord.exportV3UiContracts('solo').unitStats.assembled.outOfCombatMoveSpeed - baseOocMove,
      ).toBeCloseTo(expectedDef.moveSpeedBonus, 4)
    }
    expect(coord.upgradeMount().reason).toBe('max_mount_tier')
  })
})

describe('Pass 2B-1: 100% Blueprint-Gated Forging, 7 Minerals (1/2/3/5), 12 Masterwork Passives & V3 Bag Power Sort', () => {
  it('enforces 100% Blueprint-gated forging (0 blind forge), consumes silk/blueprint/silver, and grants 0 maintenance EXP', () => {
    const nowMs = 12_000_000
    const coord = makeCoordinator(nowMs)
    const slices = coord.getDetachedSlices()
    slices.equipment!.silver = 10_000
    slices.equipment!.materials.quang_sat = 20
    slices.equipment!.materials.than_cui = 20
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    // Without owning a Blueprint, forging fails cleanly with insufficient_blueprint.
    const missingBp = coord.forgeEquipment({
      blueprintId: 'bp_basic_armor_postnatal',
      slotId: 'armor',
      instanceId: 'real_forged_missing_bp',
    })
    expect(missingBp.ok).toBe(false)
    expect(missingBp.reason).toBe('insufficient_blueprint')

    const withBpSlices = coord.getDetachedSlices()
    withBpSlices.equipment!.materials.bp_basic_armor_postnatal = 2
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: withBpSlices }, nowMs)

    // Cloth/silk slots (armor/helmet/boots) require to_tam (Tier 1..2) or lua_tuyet (Tier 3..4).
    const missingSilkRes = coord.forgeEquipment({
      blueprintId: 'bp_basic_armor_postnatal',
      slotId: 'armor',
      instanceId: 'real_forged_armor_missing_silk',
    })
    expect(missingSilkRes.ok).toBe(false)
    expect('missingMaterialId' in missingSilkRes ? missingSilkRes.missingMaterialId : undefined).toBe('to_tam')

    const silkSlices = coord.getDetachedSlices()
    silkSlices.equipment!.materials.to_tam = 10
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: silkSlices }, nowMs)

    const emitSpy = vi.spyOn(coord.kernel, 'emitEvent')
    const beforeScore = coord.getDetachedSlices().sixArtsHomestead?.sixArts.cong_tuong.score ?? 0
    const beforeExp = coord.getDetachedSlices().sixArtsHomestead?.sixArts.cong_tuong.exp ?? 0
    const forgeRes = coord.forgeEquipment({
      blueprintId: 'bp_basic_armor_postnatal',
      slotId: 'armor',
      instanceId: 'real_forged_armor_1',
    })
    expect(forgeRes.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.materials.to_tam).toBe(8)
    expect(coord.getDetachedSlices().equipment!.materials.bp_basic_armor_postnatal).toBe(1)
    const craftedItem = 'item' in forgeRes ? forgeRes.item : undefined
    expect(craftedItem?.tierOrigin).toBe('basic_blueprint')
    expect(craftedItem?.blueprintId).toBe('bp_basic_armor_postnatal')
    expect(emitSpy).toHaveBeenCalledWith(
      'forge:equipment_crafted',
      expect.objectContaining({ artKey: 'cong_tuong', slotId: 'armor', realmId: 'postnatal' }),
    )

    const afterForgeArt = coord.getDetachedSlices().sixArtsHomestead!.sixArts.cong_tuong
    expect(afterForgeArt.score > beforeScore || afterForgeArt.exp > beforeExp).toBe(true)

    // Maintenance ops (Enhance, Wash, Refine, Dissolve) award strictly 0 Cong Tuong EXP!
    const scorePreMaint = coord.getDetachedSlices().sixArtsHomestead!.sixArts.cong_tuong.score
    const expPreMaint = coord.getDetachedSlices().sixArtsHomestead!.sixArts.cong_tuong.exp
    expect(coord.enhanceEquipmentSlot('armor').ok).toBe(true)
    expect(coord.dissolveEquipment('real_forged_armor_1').ok).toBe(true)
    const artPostMaint = coord.getDetachedSlices().sixArtsHomestead!.sixArts.cong_tuong
    expect(artPostMaint.score).toBe(scorePreMaint)
    expect(artPostMaint.exp).toBe(expPreMaint)
  })

  it('infuses Precious Minerals (1/2/3/5 by realm tier) and rolls Masterwork Blueprints incl. Thien Cong +1 forge use', () => {
    const eq = createDefaultEquipmentSlice(50_000)
    eq.materials.bp_basic_weapon_postnatal = 2
    eq.materials.bp_basic_weapon_innate = 1
    eq.materials.bp_mw_thien_cong_luyen_khi = 1
    eq.materials.quang_sat = 20
    eq.materials.than_cui = 20
    eq.materials.tinh_luyen_thiet = 20
    eq.materials.go_than = 20
    eq.materials.thien_tinh_thiet = 20
    eq.materials.hoa_vi_phoi = 5
    eq.materials.lua_tuyet = 10

    // Rejects missing mineral without charging silver or blueprint.
    const missingMin = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_basic_weapon_postnatal',
      mineralId: 'van_thiet_sa',
      congTuongScore: 100,
      availableActivityEnergy: 240,
      instanceId: 'min_missing',
      rng: () => 0.2,
    })
    expect(missingMin.ok).toBe(false)
    expect(missingMin.reason).toBe('insufficient_mineral')
    expect(eq.silver).toBe(50_000)
    expect(eq.materials.bp_basic_weapon_postnatal).toBe(2)

    // Unknown mineral rejected cleanly.
    const unknownMin = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_basic_weapon_postnatal',
      mineralId: 'fake_mineral',
      congTuongScore: 100,
      availableActivityEnergy: 240,
      instanceId: 'min_unknown',
      rng: () => 0.2,
    })
    expect(unknownMin.ok).toBe(false)
    expect(unknownMin.reason).toBe('unknown_mineral')

    // Postnatal consumes 1 mineral; Innate consumes 2 minerals.
    eq.materials.van_thiet_sa = 1
    eq.materials.han_thiet = 2
    const postRes = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_basic_weapon_postnatal',
      weaponType: 'sword',
      mineralId: 'van_thiet_sa',
      congTuongScore: 50,
      availableActivityEnergy: 240,
      instanceId: 'min_post_ok',
      rng: () => 0.4,
    })
    expect(postRes.ok).toBe(true)
    expect(postRes.mineralConsumed).toEqual({ mineralId: 'van_thiet_sa', qty: getMineralForgeCostByTier(0) })
    expect(eq.materials.van_thiet_sa).toBe(0)
    expect(postRes.item?.infusedMineralId).toBe('van_thiet_sa')

    const innateRes = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_basic_weapon_innate',
      weaponType: 'saber',
      mineralId: 'han_thiet',
      congTuongScore: 50,
      availableActivityEnergy: 240,
      instanceId: 'min_innate_ok',
      rng: () => 0.4,
    })
    expect(innateRes.ok).toBe(true)
    expect(innateRes.mineralConsumed).toEqual({ mineralId: 'han_thiet', qty: getMineralForgeCostByTier(1) })
    expect(eq.materials.han_thiet).toBe(0)

    // Low Cong Tuong (score 10) on Masterwork Blueprint can still roll 'common' (Pham).
    eq.materials.bp_mw_lan_bi_trien_thu = 1
    const lowMwRes = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_mw_lan_bi_trien_thu',
      slotId: 'weapon',
      weaponType: 'fist',
      congTuongScore: 10,
      availableActivityEnergy: 240,
      instanceId: 'mw_low_common_1',
      rng: () => 0.0,
    })
    expect(lowMwRes.ok).toBe(true)
    expect(lowMwRes.item?.tierOrigin).toBe('masterwork_blueprint')
    expect(lowMwRes.item?.rarity).toBe('common')

    // Great Grandmaster Masterwork bp_mw_thien_cong_luyen_khi consumes 5 minerals, rolls Pham..Tuyet even on master_smith,
    // grants +1 extra forge use (vo_song_tao_nghe), and supports both 'weapon' and 'armor' slots!
    eq.materials.thanh_ngoc_tuy = 10
    eq.materials.bp_mw_thien_cong_luyen_khi = 2
    eq.materials.forge_legendary = 20
    eq.materials.ore_epic = 20
    eq.materials.silk_great_grandmaster = 10
    eq.silver = 10_000
    const mwCommonRes = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_mw_thien_cong_luyen_khi',
      slotId: 'weapon',
      weaponType: 'sword',
      mineralId: 'thanh_ngoc_tuy',
      congTuongScore: 150,
      availableActivityEnergy: 240,
      instanceId: 'mw_thien_cong_common',
      rng: () => 0.0, // 'common' (Pham) remains rollable at master_smith -> base 2 uses + 1 extra = 3!
    })
    expect(mwCommonRes.ok).toBe(true)
    expect(eq.materials.thanh_ngoc_tuy).toBe(5)
    expect(mwCommonRes.item?.tierOrigin).toBe('masterwork_blueprint')
    expect(mwCommonRes.item?.blueprintPassiveId).toBe('vo_song_tao_nghe')
    expect(BLUEPRINT_PASSIVE_BY_ID.vo_song_tao_nghe?.extraForgeUses).toBe(1)
    expect(mwCommonRes.item?.rarity).toBe('common')
    expect(mwCommonRes.item?.forgeUsesTotal).toBe(3)
    expect(mwCommonRes.item?.forgeUsesRemaining).toBe(3)
    expect(mwCommonRes.item?.v3SubAffixes?.length).toBeGreaterThanOrEqual(2)

    const mwRes = executeRealEquipmentForge({
      slice: eq,
      blueprintId: 'bp_mw_thien_cong_luyen_khi',
      slotId: 'armor',
      mineralId: 'thanh_ngoc_tuy',
      congTuongScore: 150,
      availableActivityEnergy: 240,
      instanceId: 'mw_thien_cong_1',
      rng: () => 0.04, // 'uncommon' -> base 3 uses + 1 extra = 4 in armor slot!
    })
    expect(mwRes.ok).toBe(true)
    expect(eq.materials.thanh_ngoc_tuy).toBe(0)
    expect(mwRes.item?.slotId).toBe('armor')
    expect(mwRes.item?.tierOrigin).toBe('masterwork_blueprint')
    expect(mwRes.item?.blueprintPassiveId).toBe('vo_song_tao_nghe')
    expect(mwRes.item?.rarity).toBe('uncommon')
    expect(mwRes.item?.forgeUsesTotal).toBe(4)
    expect(mwRes.item?.forgeUsesRemaining).toBe(4)
    expect(mwRes.item?.v3SubAffixes?.length).toBeGreaterThanOrEqual(2)

    // V3 power sort ranks higher realm/rarity/masterwork/mineral gear above starter common gear.
    const weakArmor = createEquipmentItemInstance({
      instanceId: 'weak_armor',
      templateId: 'leather_vest_t0',
      nameKey: 'equipment.templates.leather_vest_t0.name',
      slotId: 'armor',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
      tierOrigin: 'merchant',
    })
    expect(computeEquipmentItemV3Power(mwRes.item!, 5)).toBeGreaterThan(
      computeEquipmentItemV3Power(weakArmor, 0),
    )
  })
})

describe('Pass 2B-1: Merchant Pricing Parity, sect_ngu_doc Tax Badge, Thuong Gia Perks & No 92% Rebate', () => {
  it('applies exact -10% Thuong Gia merchant discount & 0% deposit, plus sect_ngu_doc tax exempt', () => {
    expect(isZoneTaxPunishExempt('town_hac_thuy')).toBe(true)
    expect(isZoneTaxPunishExempt('sect_ngu_doc')).toBe(true)
    expect(isZoneTaxPunishExempt('town_gia_hung')).toBe(false)

    // Thuong Gia origin: 0% consignment deposit vs 2% standard
    expect(computeConsignmentDepositSilver(1_000, 'thuong_gia')).toBe(0)
    expect(computeConsignmentDepositSilver(1_000, 'vo_lam_the_gia')).toBe(20)

    // Thuong Gia origin: displayed price === exact checkout price (-10%)
    const nowMs = 13_000_000
    const coord = makeCoordinator(nowMs)
    const slices = coord.getDetachedSlices()
    slices.player.originId = 'thuong_gia'
    slices.world.currentZoneId = 'town_gia_hung'
    slices.equipment!.silver = 1_000
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    const entry = STARTER_MERCHANT_CATALOG[0]!
    const quoted = coord.resolveMerchantUnitCost(entry.entryId, entry.silverPrice)
    expect(quoted.originDiscountRatio).toBe(0.1)
    expect(quoted.finalPrice).toBe(Math.max(1, Math.round(entry.silverPrice * 0.9)))

    const silverBefore = coord.getDetachedSlices().equipment!.silver
    const buyRes = coord.buyFromMerchant(entry.entryId, 'thuong_gia_buy_1')
    expect(buyRes.ok).toBe(true)
    expect(buyRes.finalPrice).toBe(quoted.finalPrice)
    expect(silverBefore - coord.getDetachedSlices().equipment!.silver).toBe(quoted.finalPrice)
  })

  it('has zero fake local seeded offers and blocks 92% self-rebate mail claims', () => {
    const market = new LocalConsignmentMarket()
    const eq = createDefaultEquipmentSlice()
    eq.silver = 2_000
    const nowMs = 14_000_000
    const { professionEconomy: economy } = ensureM4SlicesPresent(makeCoordinator(nowMs).getDetachedSlices(), nowMs)

    expect(market.listActiveListings(economy, nowMs).length).toBe(0)

    // Simulate a foreign seller listing and local_player buying it
    const foreignEq = createDefaultEquipmentSlice()
    foreignEq.silver = 500
    foreignEq.materials.quang_sat = 10
    const created = market.createListing({
      listingId: 'foreign_1',
      sellerId: 'other_player_uuid',
      itemKind: 'material',
      materialId: 'quang_sat',
      quantity: 5,
      unitPriceSilver: 100,
      nowMs,
      equipmentSlice: foreignEq,
      economySlice: economy,
    })
    expect(created.ok).toBe(true)

    const buyRes = market.buyListing({
      listingId: 'foreign_1',
      buyerId: 'local_player',
      nowMs,
      buyerEquipmentSlice: eq,
      economySlice: economy,
    })
    expect(buyRes.ok).toBe(true)
    expect(eq.silver).toBe(1_500) // Paid 500 Silver
    expect(eq.materials.quang_sat).toBe(5)
    // ZERO seller proceeds mail pushed into local_player's mailbox (92% self-rebate bug eliminated!)
    expect(economy.marketMail.length).toBe(0)

    // Even if a foreign recipient mail somehow existed in marketMail, local_player cannot claim it
    economy.marketMail.push({
      mailId: 'foreign_mail_1',
      recipientId: 'other_player_uuid',
      kind: 'sale_proceeds',
      silverAmount: 450,
      refundDepositSilver: 10,
      quantity: 0,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 7 * 86_400_000,
      claimed: false,
    })
    const illegalClaim = market.claimMail({
      mailId: 'foreign_mail_1',
      claimerId: 'local_player',
      nowMs,
      selfLucCanSum: 15,
      equipmentSlice: eq,
      economySlice: economy,
    })
    expect(illegalClaim.ok).toBe(false)
    expect(illegalClaim.reason).toBe('not_mail_recipient')
    expect(eq.silver).toBe(1_500)
  })
})
