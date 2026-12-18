// Comprehensive tests for per-slot Bag (40..160) and Storage (70..280) expansion:
// - Independent exponential pricing min(1,000,000, 500 * 2^n) per bag
// - Save v3 clean-break validation in equipmentSliceValidator (invalid legacy saves reset cleanly)
// - Capacity scaling in EquipmentSystem, RealForgingSystem, InventoryBagCatalog (incl. canAddStorageStack)
// - CombatActionGuard + SessionGearForgeActions + dispatchM2Action / dispatchM2Toast wiring

import { describe, expect, it } from 'vitest'
import { executeM2PanelActionDetailed } from '@/components/world/dispatchM2Action'
import { resolveM2ActionToast } from '@/components/world/dispatchM2Toast'
import { isKernelCommandBlockedInCombat } from '@/core/combat/CombatActionGuard'
import {
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_SLOTS_PER_PAGE,
  MAX_BAG_PAGES,
  MAX_EQUIPMENT_BAG_SLOTS,
  MAX_STORAGE_BAG_SLOTS,
  STORAGE_SLOTS_PER_PAGE,
} from '@/core/contracts/equipment'
import { SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  execUnlockBagPage,
  execUnlockBagSlot,
  execUnlockStoragePage,
  execUnlockStorageSlot,
} from '@/core/orchestration/SessionGearForgeActions'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { MOUNT_TIER_CATALOG } from '@/data/equipment/mountCatalog'
import { STARTER_MERCHANT_BY_ID } from '@/data/shops/starterMerchantCatalog'
import { equipmentSliceValidator } from '@/services/save/slices/equipmentSlice'
import {
  BASE_BAG_SLOT_PRICE,
  EQUIPMENT_SLOTS_PER_PAGE as SYS_EQ_PER_PAGE,
  MAX_BAG_PAGES as SYS_MAX_PAGES,
  MAX_BAG_SLOT_PRICE,
  MAX_EQUIPMENT_BAG_SLOTS as SYS_MAX_EQ_SLOTS,
  MAX_STORAGE_BAG_SLOTS as SYS_MAX_ST_SLOTS,
  STORAGE_SLOTS_PER_PAGE as SYS_ST_PER_PAGE,
  computeNextBagSlotSilverCost,
  getEquipmentBagCapacity,
  getNextBagSlotUnlockInfo,
  getNextStorageSlotUnlockInfo,
  getStorageBagCapacity,
  unlockBagSlot,
  unlockStorageSlot,
} from './EquipmentBagPageSystem'
import {
  addEquipmentToBag,
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
} from './EquipmentSystem'
import { buildStorageStacksForTab, canAddStorageStack } from './InventoryBagCatalog'
import { executeRealEquipmentForge } from './RealForgingSystem'

function makeDummyGear(idx: number) {
  return createEquipmentItemInstance({
    instanceId: `gear_${idx}`,
    templateId: 'iron_dao_t0',
    nameKey: 'equipment.templates.iron_dao_t0.name',
    slotId: 'weapon',
    weaponType: 'saber',
    tierIndex: 0,
    rarity: 'common',
    origin: 'merchant',
  })
}

describe('EquipmentBagPageSystem: Per-slot 250 x 1.18^n expansion (Bag 40..160 / Storage 70..280)', () => {
  it('computes exponential prices capped at 35,000 and expands Bag & Storage independently without realm locks', () => {
    expect(SYS_MAX_PAGES).toBe(MAX_BAG_PAGES)
    expect(SYS_EQ_PER_PAGE).toBe(EQUIPMENT_SLOTS_PER_PAGE)
    expect(SYS_ST_PER_PAGE).toBe(STORAGE_SLOTS_PER_PAGE)
    expect(SYS_MAX_EQ_SLOTS).toBe(MAX_EQUIPMENT_BAG_SLOTS)
    expect(SYS_MAX_ST_SLOTS).toBe(MAX_STORAGE_BAG_SLOTS)

    expect(computeNextBagSlotSilverCost(0)).toBe(BASE_BAG_SLOT_PRICE)
    expect(computeNextBagSlotSilverCost(1)).toBe(295)
    expect(computeNextBagSlotSilverCost(2)).toBe(348)
    expect(computeNextBagSlotSilverCost(10)).toBe(1_308)
    expect(computeNextBagSlotSilverCost(50)).toBe(MAX_BAG_SLOT_PRICE)

    const eq = createDefaultEquipmentSlice(249)
    expect(getEquipmentBagCapacity(eq)).toBe(40)
    expect(getStorageBagCapacity(eq)).toBe(70)
    expect(getEquipmentBagCapacity(undefined)).toBe(40)
    expect(getStorageBagCapacity(undefined)).toBe(70)

    // Insufficient Silver check before deduction.
    expect(unlockBagSlot(eq)).toEqual({
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 250,
    })
    expect(unlockStorageSlot(eq)).toEqual({
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 250,
    })
    expect(eq.silver).toBe(249)

    // Unlock 3 Bag slots: 250 + 295 + 348 = 893 Silver (40 -> 43).
    eq.silver = 1_143
    expect(unlockBagSlot(eq)).toEqual({
      ok: true,
      unlockedBagSlots: 41,
      unlockedBagPages: 1,
      silverSpent: 250,
    })
    expect(unlockBagSlot(eq)).toEqual({
      ok: true,
      unlockedBagSlots: 42,
      unlockedBagPages: 1,
      silverSpent: 295,
    })
    expect(unlockBagSlot(eq)).toEqual({
      ok: true,
      unlockedBagSlots: 43,
      unlockedBagPages: 1,
      silverSpent: 348,
    })
    expect(getEquipmentBagCapacity(eq)).toBe(43)
    expect(getStorageBagCapacity(eq)).toBe(70)
    expect(eq.silver).toBe(250)

    // Storage still has an independent purchase counter starting at 250 Silver!
    expect(getNextStorageSlotUnlockInfo(eq)).toEqual({
      canExpand: true,
      currentSlots: 70,
      maxSlots: 280,
      nextSlotNumber: 71,
      purchasedCount: 0,
      silverCost: 250,
    })
    expect(unlockStorageSlot(eq)).toEqual({
      ok: true,
      unlockedStorageSlots: 71,
      unlockedStoragePages: 1,
      silverSpent: 250,
    })
    expect(getStorageBagCapacity(eq)).toBe(71)
    expect(eq.silver).toBe(0)

    // Hard caps stop at 160 Bag / 280 Storage with max_slots_unlocked.
    eq.silver = 10_000_000
    eq.unlockedBagSlots = MAX_EQUIPMENT_BAG_SLOTS
    expect(getNextBagSlotUnlockInfo(eq).canExpand).toBe(false)
    expect(unlockBagSlot(eq)).toEqual({ ok: false, reason: 'max_slots_unlocked' })

    eq.unlockedStorageSlots = MAX_STORAGE_BAG_SLOTS
    expect(getNextStorageSlotUnlockInfo(eq).canExpand).toBe(false)
    expect(unlockStorageSlot(eq)).toEqual({ ok: false, reason: 'max_slots_unlocked' })
  })

  it('scales EquipmentSystem bag/overflow, drains 1 item per +1 slot, and enforces Storage 70+1 capacity', () => {
    const eq = createDefaultEquipmentSlice(10_000)
    eq.materials.quang_sat = 20
    eq.materials.than_cui = 20
    eq.materials.bp_basic_weapon_postnatal = 2

    for (let i = 0; i < 40 + EQUIPMENT_OVERFLOW_CAP; i += 1) {
      const res = addEquipmentToBag(eq, makeDummyGear(i))
      expect(res.ok).toBe(true)
      expect(res.destination).toBe(i < 40 ? 'bag' : 'overflow')
    }
    expect(eq.bag).toHaveLength(40)
    expect(eq.overflowQueue).toHaveLength(20)
    expect(addEquipmentToBag(eq, makeDummyGear(999))).toEqual({ ok: false, destination: 'full' })

    expect(
      executeRealEquipmentForge({
        slice: eq,
        blueprintId: 'bp_basic_weapon_postnatal',
        slotId: 'weapon',
        congTuongScore: 0,
        availableActivityEnergy: 240,
        instanceId: 'forge_blocked',
        rng: () => 0.5,
      }).reason,
    ).toBe('bag_full')

    // Buying +1 slot (40 -> 41) drains 1 waiting overflow item -> frees overflow slot for forging!
    expect(unlockBagSlot(eq).ok).toBe(true)
    expect(getEquipmentBagCapacity(eq)).toBe(41)
    expect(eq.bag).toHaveLength(41)
    expect(eq.overflowQueue).toHaveLength(19)

    // Dissolve refills from overflow up to current unlocked capacity (41).
    expect(dissolveBagEquipment(eq, 'gear_0').ok).toBe(true)
    expect(eq.bag).toHaveLength(41)
    expect(eq.overflowQueue).toHaveLength(18)

    // Storage Bag defaults to 70, blocks 71st stack, and unblocks after buying +1 slot (500 Silver).
    const st = createDefaultEquipmentSlice(5_000)
    for (let i = 0; i < 69; i += 1) {
      st.materials[`custom_mat_${i}`] = 1
    }
    st.materials.cam_thao = 500
    expect(buildStorageStacksForTab({ equipment: st, tab: 'materials' }).capacity).toBe(70)
    expect(canAddStorageStack({ equipment: st, itemId: 'quang_sat', amount: 1 })).toBe(false)
    expect(canAddStorageStack({ equipment: st, itemId: 'cam_thao', amount: 499 })).toBe(true)
    expect(canAddStorageStack({ equipment: st, itemId: 'cam_thao', amount: 501 })).toBe(false)
    expect(canAddStorageStack({ equipment: st, itemId: 'kim_sang_duoc', amount: 1 })).toBe(true)

    expect(
      buyFromStarterMerchant({
        slice: st,
        entryId: 'shop_duong_quy',
        playerRealmId: 'postnatal',
        instanceId: 'm_blocked',
      }),
    ).toEqual({ ok: false, reason: 'bag_full' })

    expect(unlockStorageSlot(st).ok).toBe(true)
    expect(buildStorageStacksForTab({ equipment: st, tab: 'materials' }).capacity).toBe(71)
    expect(canAddStorageStack({ equipment: st, itemId: 'quang_sat', amount: 1 })).toBe(true)
    expect(canAddStorageStack({ equipment: st, itemId: 'cam_thao', amount: 501 })).toBe(true)
  })

  it('validates clean Huong 2B equipment slice strictly and rejects legacy ownedGems/setId payloads (clean-break @ v3)', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(3)
    const valid = createDefaultEquipmentSlice(500)
    valid.unlockedBagSlots = 41
    valid.unlockedStorageSlots = 73
    const validRes = equipmentSliceValidator.validate(valid)
    expect(validRes.ok).toBe(true)
    expect(getEquipmentBagCapacity(validRes.value)).toBe(41)
    expect(getStorageBagCapacity(validRes.value)).toBe(73)

    // Clean-break: legacy save carrying removed ownedGems field is rejected by strict equipmentSliceValidator so restore resets cleanly.
    const legacyInvalid = equipmentSliceValidator.validate({
      ...valid,
      ownedGems: { pha_quan: 2 },
    })
    expect(legacyInvalid.ok).toBe(false)
  })

  it('wires CombatActionGuard, SessionGearForgeActions, dispatchM2Action & dispatchM2Toast cleanly', () => {
    expect(isKernelCommandBlockedInCombat({ moduleId: 'equipment_v3', action: 'unlock_bag_slot' })).toBe(true)
    expect(isKernelCommandBlockedInCombat({ moduleId: 'equipment_v3', action: 'unlock_storage_slot' })).toBe(true)
    expect(isKernelCommandBlockedInCombat({ moduleId: 'equipment_v3', action: 'unlock_bag_page' })).toBe(true)
    expect(isKernelCommandBlockedInCombat({ moduleId: 'equipment_v3', action: 'unlock_storage_page' })).toBe(true)

    const nowMs = 15_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const slices = coord.getDetachedSlices()
    slices.player.realmId = 'innate'
    if (slices.unitStatsV3) {
      slices.unitStatsV3.layer0BaseStats.genGu = 35
    }
    slices.world.currentZoneId = 'town_gia_hung'
    slices.equipment!.silver = 15_000
    for (const [matId, qty] of Object.entries(MOUNT_TIER_CATALOG[0]!.materialCosts)) {
      slices.equipment!.materials[matId] = (slices.equipment!.materials[matId] ?? 0) + qty
    }
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    // Chien Bao Pho Page 2 unlock (10,000 Silver) emits { count: 2 }.
    const eqPageOutcome = executeM2PanelActionDetailed(coord, { kind: 'unlock_equipment_page' }, 1)
    expect(eqPageOutcome).toEqual({ ok: true, reason: undefined, params: { count: 2 } })
    expect(resolveM2ActionToast({ kind: 'unlock_equipment_page' }, eqPageOutcome)).toEqual({
      key: 'equipment.chienBaoPho.toasts.unlocked',
      tone: 'success',
      params: { count: 2 },
    })

    // Bag +1 slot and Storage +1 slot enforce combat lock and return per-slot toast counts.
    const liveSlices = coord.getDetachedSlices()
    expect(execUnlockBagSlot({ slices: liveSlices, kernel: coord.kernel, inCombat: true })).toEqual({
      ok: false,
      reason: 'blocked_in_combat',
    })
    expect(execUnlockStorageSlot({ slices: liveSlices, kernel: coord.kernel, inCombat: true })).toEqual({
      ok: false,
      reason: 'blocked_in_combat',
    })
    expect(execUnlockBagPage({ slices: liveSlices, kernel: coord.kernel, inCombat: true }).reason).toBe('blocked_in_combat')
    expect(execUnlockStoragePage({ slices: liveSlices, kernel: coord.kernel, inCombat: true }).reason).toBe('blocked_in_combat')

    const bagOutcome = executeM2PanelActionDetailed(coord, { kind: 'unlock_bag_slot' }, 2)
    expect(bagOutcome).toEqual({ ok: true, reason: undefined, params: { slots: 41, count: 41 } })
    expect(resolveM2ActionToast({ kind: 'unlock_bag_slot' }, bagOutcome)).toEqual({
      key: 'equipment.bagUi.toasts.unlocked',
      tone: 'success',
      params: { slots: 41, count: 41 },
    })

    const storageOutcome = executeM2PanelActionDetailed(coord, { kind: 'unlock_storage_slot' }, 3)
    expect(storageOutcome).toEqual({ ok: true, reason: undefined, params: { slots: 71, count: 71 } })
    expect(resolveM2ActionToast({ kind: 'unlock_storage_slot' }, storageOutcome)).toEqual({
      key: 'equipment.storage.toasts.unlocked',
      tone: 'success',
      params: { slots: 71, count: 71 },
    })

    expect(
      executeM2PanelActionDetailed({ getDetachedSlices: () => coord.getDetachedSlices() } as never, { kind: 'unlock_bag_slot' }, 4),
    ).toEqual({ ok: false, reason: 'bag_unlock_unwired' })

    const toTam = STARTER_MERCHANT_BY_ID.get('shop_to_tam')
    expect(toTam?.iconPath).toBe('/assets/ui/wuxia-ui/controls/icon-to-tam-v1.png')
  })

  it('rejects NaN silver without mutating unlocked slots and tracks Precious Mineral stacks at storage cap', () => {
    const nanBagSlice = createDefaultEquipmentSlice(Number.NaN)
    delete (nanBagSlice as Partial<typeof nanBagSlice>).unlockedBagPages
    delete (nanBagSlice as Partial<typeof nanBagSlice>).unlockedStoragePages
    delete (nanBagSlice as Partial<typeof nanBagSlice>).unlockedBagSlots
    delete (nanBagSlice as Partial<typeof nanBagSlice>).unlockedStorageSlots

    expect(unlockBagSlot(nanBagSlice)).toEqual({
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 250,
    })
    expect(nanBagSlice.unlockedBagSlots).toBeUndefined()
    expect(Number.isNaN(nanBagSlice.silver)).toBe(true)

    expect(unlockStorageSlot(nanBagSlice)).toEqual({
      ok: false,
      reason: 'insufficient_silver',
      silverSpent: 250,
    })
    expect(nanBagSlice.unlockedStorageSlots).toBeUndefined()
    expect(Number.isNaN(nanBagSlice.silver)).toBe(true)

    const capSlice = createDefaultEquipmentSlice(5_000)
    for (let i = 0; i < 69; i += 1) {
      capSlice.materials[`cap_mat_${i}`] = 1
    }
    capSlice.materials.han_thiet = 500
    expect(
      buildStorageStacksForTab({
        equipment: capSlice,
        tab: 'materials',
      }).totalSlotsUsed,
    ).toBe(70)
    expect(canAddStorageStack({ equipment: capSlice, itemId: 'han_thiet', amount: 500 })).toBe(true)
    expect(canAddStorageStack({ equipment: capSlice, itemId: 'han_thiet', amount: 501 })).toBe(false)
  })
})
