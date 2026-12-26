// Unit tests for Cong Tuong (0..200) Forge Policy, Zero Realm Gate, Wash Preview/Lock,
// strictly monotonic-upward Tinh Luyen, anti-arbitrage dissolve, and 7-slot kernel sync.

import { describe, expect, it } from 'vitest'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createInitialSixArtsProgress, evaluateSixArtCraftCompletion } from '../six-arts/SixArtsSystem'
import {
  addEquipmentToBag,
  buyFromStarterMerchant,
  commitForgePreview,
  createDefaultEquipmentSlice,
  discardForgePreview,
  dissolveBagEquipment,
  enhanceEquipmentSlot,
  equipItemFromBag,
  refineEquipmentItem,
  washEquipmentSubAffixes,
} from './EquipmentSystem'
import {
  isSilkTailoredCombatSlot,
  resolveCongTuongBracket,
  resolveCongTuongForgePerks,
  resolveSilkTailoringMaterial,
} from './CongTuongForgePolicy'
import { EQUIPMENT_V3_MODULE_ID, type EquipmentV3State } from './EquipmentV3Module'

describe('CongTuongForgePolicy (0..200) & Unified 7-Slot Equipment Sync', () => {
  it('removes Six Arts realm gate so Cong Tuong levels freely 0..200 across all realms', () => {
    const sixArts = createInitialSixArtsProgress()
    for (let i = 0; i < 200; i += 1) {
      const res = evaluateSixArtCraftCompletion({
        sixArts,
        artKey: 'cong_tuong',
        targetRealmId: 'martial_monarch',
        activityEnergyCost: 10,
        status: 'awarded',
        baseExpGain: 500,
      })
      expect(res.ok).toBe(true)
      if (i === 39) expect(sixArts.cong_tuong.score).toBeLessThan(100)
    }
    expect(sixArts.cong_tuong.score).toBe(200)
    expect(resolveCongTuongBracket(0).id).toBe('apprentice')
    expect(resolveCongTuongBracket(40).id).toBe('journeyman')
    expect(resolveCongTuongBracket(90).id).toBe('artisan')
    expect(resolveCongTuongBracket(150).id).toBe('master_smith')

    expect(resolveCongTuongForgePerks(0)).toMatchObject({
      maxSlotEnhanceLevel: 5,
      maxLockedAffixes: 0,
      silverFeeDiscountRate: 0,
      refineMinGainFloorRate: 0,
      dissolveYieldMultiplier: 1,
    })
    expect(resolveCongTuongForgePerks(40)).toMatchObject({
      maxSlotEnhanceLevel: 10,
      maxLockedAffixes: 1,
      silverFeeDiscountRate: 0.05,
      refineMinGainFloorRate: 0.1,
    })
    expect(resolveCongTuongForgePerks(90)).toMatchObject({
      maxSlotEnhanceLevel: 15,
      maxLockedAffixes: 2,
      silverFeeDiscountRate: 0.12,
      refineMinGainFloorRate: 0.2,
    })
    expect(resolveCongTuongForgePerks(200)).toMatchObject({
      maxSlotEnhanceLevel: 20,
      maxLockedAffixes: 3,
      silverFeeDiscountRate: 0.2,
      refineMinGainFloorRate: 0.3,
      dissolveYieldMultiplier: 1.6,
    })
  })

  it('caps slot enhancement (+5/+10/+15/+20), preserves wash line count N + lock limits, and never bumps rarity on Refine', () => {
    const slice = createDefaultEquipmentSlice(200_000)
    // Score 0 -> max slot enhance level 5.
    for (let i = 0; i < 5; i += 1) {
      expect(enhanceEquipmentSlot(slice, 'weapon', { congTuongScore: 0 }).ok).toBe(true)
    }
    expect(enhanceEquipmentSlot(slice, 'weapon', { congTuongScore: 0 })).toEqual({
      ok: false,
      reason: 'cong_tuong_cap_reached',
    })
    // Score 50 unlocks +6..+10 cleanly.
    expect(enhanceEquipmentSlot(slice, 'weapon', { congTuongScore: 50 }).newLevel).toBe(6)

    // Zero-affix items reject Wash and Refine without spending forge uses.
    const zeroLineSword = createEquipmentItemInstance({
      instanceId: 'forge_zero',
      templateId: 'iron_dao_t0',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'common',
      origin: 'crafted',
      v3SubAffixes: [],
    })
    addEquipmentToBag(slice, zeroLineSword)
    expect(washEquipmentSubAffixes(slice, 'forge_zero', () => 0.4, { congTuongScore: 95 }).reason).toBe('no_sub_affixes')

    // Epic item rolls 2..4 sub-affixes on creation and initializes 5 Forge Uses.
    const sword = createEquipmentItemInstance({
      instanceId: 'forge_sw',
      templateId: 'iron_dao_t0',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'epic',
      origin: 'crafted',
      v3SubAffixes: [
        { id: 'forge_sw_s0', statKey: 'tiLi', kind: 'flat', value: 2, rollTier: 1 },
        { id: 'forge_sw_s1', statKey: 'genGu', kind: 'flat', value: 2, rollTier: 1 },
      ],
    })
    addEquipmentToBag(slice, sword)
    expect(sword.forgeUsesTotal).toBe(5)
    expect(sword.forgeUsesRemaining).toBe(5)

    // Subsequent washes strictly preserve line count N and decrement Forge Uses (-1).
    expect(washEquipmentSubAffixes(slice, 'forge_sw', () => 0.4, { congTuongScore: 95 }).ok).toBe(true)
    const initialCount = sword.v3SubAffixes!.length
    expect(initialCount).toBe(2)
    expect(sword.forgeUsesRemaining).toBe(4)

    // Lock limits: score 0 -> 0 locks allowed; score 160 -> up to min(3, N - 1).
    expect(
      washEquipmentSubAffixes(slice, 'forge_sw', () => 0.85, {
        congTuongScore: 0,
        lockedIndices: [0],
        commitImmediately: false,
      }).ok,
    ).toBe(true)
    expect(slice.pendingForgePreview?.lockedIndices).toEqual([])
    expect(discardForgePreview(slice)).toBe(true)

    const lockedFirst = { ...sword.v3SubAffixes![0]! }

    // Preview wash with locked index 0 creates pendingForgePreview without mutating item yet.
    const previewRes = washEquipmentSubAffixes(slice, 'forge_sw', () => 0.85, {
      congTuongScore: 160,
      lockedIndices: [0],
      commitImmediately: false,
      nowMs: 5_000,
    })
    expect(previewRes.ok).toBe(true)
    expect(previewRes.previewPending).toBe(true)
    expect(slice.pendingForgePreview?.candidateV3SubAffixes).toHaveLength(initialCount)
    expect(slice.pendingForgePreview?.candidateV3SubAffixes[0]).toEqual(lockedFirst)
    expect(discardForgePreview(slice)).toBe(true)
    expect(slice.pendingForgePreview).toBeUndefined()

    // Preview then commit persists candidateV3SubAffixes cleanly while keeping N unchanged.
    expect(
      washEquipmentSubAffixes(slice, 'forge_sw', () => 0.75, {
        congTuongScore: 160,
        lockedIndices: [0],
        commitImmediately: false,
      }).ok,
    ).toBe(true)
    expect(commitForgePreview(slice, 'forge_sw').ok).toBe(true)
    expect(sword.v3SubAffixes).toHaveLength(initialCount)
    expect(sword.v3SubAffixes![0]).toEqual(lockedFirst)
    expect(sword.forgeUsesRemaining).toBe(1)

    // Strictly monotonic-upward Refine: NEVER changes rarity or affix line count; consumes last Forge Use then locks at 0.
    const prevValues = sword.v3SubAffixes!.map((e) => e.value)
    const refineRes = refineEquipmentItem(slice, 'forge_sw', { congTuongScore: 160, rng: () => 0.5 })
    expect(refineRes.ok).toBe(true)
    expect(sword.rarity).toBe('epic')
    expect(sword.v3SubAffixes).toHaveLength(initialCount)
    expect(sword.forgeUsesRemaining).toBe(0)
    const nextValues = sword.v3SubAffixes!.map((e) => e.value)
    for (let i = 0; i < prevValues.length; i += 1) {
      expect(nextValues[i]!).toBeGreaterThanOrEqual(prevValues[i]!)
    }
    expect(nextValues.some((v, idx) => v > (prevValues[idx] ?? 0))).toBe(true)
    expect(washEquipmentSubAffixes(slice, 'forge_sw', () => 0.5, { congTuongScore: 160 }).reason).toBe('no_forge_uses')
    expect(refineEquipmentItem(slice, 'forge_sw', { congTuongScore: 160, rng: () => 0.5 }).reason).toBe('no_forge_uses')
  })

  it('prevents buy-dissolve arbitrage (< 1.0x price across ALL merchant gear @ 40% off & Cong Tuong 200) while scaling crafted dissolve', () => {
    const slice = createDefaultEquipmentSlice(100_000)
    for (const entry of STARTER_MERCHANT_CATALOG.filter((e) => e.entryKind !== 'material')) {
      const instId = `arb_${entry.entryId}`
      const bought = buyFromStarterMerchant({
        slice,
        entryId: entry.entryId,
        playerRealmId: 'martial_monarch',
        discountRatio: 0.4,
        instanceId: instId,
      })
      expect(bought.ok).toBe(true)
      const dissolved = dissolveBagEquipment(slice, instId, undefined, 200)
      expect(dissolved.ok).toBe(true)
      expect(dissolved.silverGained!).toBeLessThan(bought.finalPrice!)
    }

    // Crafted non-merchant item scales cleanly from 1.00x (score 0) to 1.60x (score 200).
    const crafted0 = createEquipmentItemInstance({
      instanceId: 'crafted_d0',
      templateId: 'custom_crafted_blade',
      nameKey: 'n',
      slotId: 'weapon',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
    })
    const crafted200 = { ...crafted0, instanceId: 'crafted_d200' }
    addEquipmentToBag(slice, crafted0)
    addEquipmentToBag(slice, crafted200)
    const g0 = dissolveBagEquipment(slice, 'crafted_d0', undefined, 0).silverGained!
    const g200 = dissolveBagEquipment(slice, 'crafted_d200', undefined, 200).silverGained!
    expect(g0).toBe(150)
    expect(g200).toBe(240)
  })

  it('syncs all 7 slots + REALM_IDS[tierIndex] + enhance + blueprint roundtrip into EquipmentV3Module', () => {
    const wallMs = 1_760_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    const slices = session.getDetachedSlices()
    slices.equipment!.silver = 5_000
    slices.equipment!.mountState = { tier: 3, mountId: 'bach_ngoc_cau' }
    const helm = createEquipmentItemInstance({
      instanceId: 'helm_t1',
      templateId: 'helm_t1',
      nameKey: 'n',
      slotId: 'helmet',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
    })
    addEquipmentToBag(slices.equipment!, helm)
    equipItemFromBag(slices.equipment!, 'helm_t1')
    slices.equipment!.slotEnhanceLevels.helmet = 5

    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    const v3 = session.kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)!
    expect(v3.equipped.mount).toBeUndefined()
    expect(v3.mountState.tier).toBe(3)
    expect(v3.mountState.mountId).toBe('bach_ngoc_cau')
    expect(v3.equipped.helmet?.realmId).toBe('innate')
    expect(v3.slotEnhanceLevels.helmet).toBe(5)
    expect(v3.equipped.helmet?.forgeUsesTotal).toBe(4)
    expect(v3.equipped.helmet?.forgeUsesRemaining).toBe(4)

    // Silk tailoring policy: armor/helmet/boots require to_tam (Tier 1..2) and lua_tuyet (Tier 3..4).
    expect(isSilkTailoredCombatSlot('armor')).toBe(true)
    expect(isSilkTailoredCombatSlot('helmet')).toBe(true)
    expect(isSilkTailoredCombatSlot('boots')).toBe(true)
    expect(isSilkTailoredCombatSlot('weapon')).toBe(false)
    expect(resolveSilkTailoringMaterial(0, 'armor')).toEqual({ materialId: 'to_tam', qty: 2 })
    expect(resolveSilkTailoringMaterial(1, 'helmet')).toEqual({ materialId: 'to_tam', qty: 4 })
    expect(resolveSilkTailoringMaterial(2, 'boots')).toEqual({ materialId: 'lua_tuyet', qty: 2 })
    expect(resolveSilkTailoringMaterial(3, 'armor')).toEqual({ materialId: 'lua_tuyet', qty: 4 })
    expect(resolveSilkTailoringMaterial(0, 'weapon')).toBeNull()
  })
})
