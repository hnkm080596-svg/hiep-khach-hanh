// Pure helper types and item collectors for Lo Ren Cong Tuong (Equipped & Bag forge workspace).

import {
  SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance,
  type EquipmentSlice,
  type EquipmentSlotId,
} from '@/core/contracts/equipment'
import {
  computeRefineSilverCost,
  computeWashSilverCost,
  resolveCongTuongForgePerks,
} from '@/core/equipment/CongTuongForgePolicy'

export type ForgeSourceTab = 'equipped' | 'bag'

export interface ForgeListEntry {
  readonly item: EquipmentItemInstance
  readonly source: ForgeSourceTab
  readonly equippedSlotId: EquipmentSlotId | null
}

export function collectForgeItemsBySource(
  equipment: EquipmentSlice,
  source: ForgeSourceTab,
): readonly ForgeListEntry[] {
  if (source === 'equipped') {
    const out: ForgeListEntry[] = []
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      const item = equipment.equipped[slotId]
      if (item) out.push({ item, source: 'equipped', equippedSlotId: slotId })
    }
    return out
  }
  return equipment.bag
    .filter((item) => item.slotId !== 'mount')
    .map((item) => ({ item, source: 'bag', equippedSlotId: null }))
}

export function resolveForgePreviewData(
  equipment: EquipmentSlice,
  item: EquipmentItemInstance | null,
  lockedCount: number,
  congTuongScore: number,
) {
  const perks = resolveCongTuongForgePerks(congTuongScore)
  if (!item) {
    return {
      perks,
      slotEnhanceLevel: 0,
      enhanceCost: 0,
      canEnhanceSlot: false,
      washCost: 0,
      refineCost: 0,
      hasActiveWashPreview: false,
    }
  }
  const slotLv = equipment.slotEnhanceLevels[item.slotId] ?? 0
  const rawEnhanceCost = Math.round(50 * Math.pow(1.25, Math.max(0, slotLv)))
  const enhanceCost = Math.max(1, Math.round(rawEnhanceCost * (1 - perks.silverFeeDiscountRate)))
  const canEnhanceSlot = slotLv < perks.maxSlotEnhanceLevel && slotLv < 20
  const washCost = computeWashSilverCost({
    tierIndex: item.tierIndex,
    lockedCount,
    congTuongScore,
  })
  const refineCost = computeRefineSilverCost({
    tierIndex: item.tierIndex,
    rarity: item.rarity,
    congTuongScore,
  })
  const hasActiveWashPreview = equipment.pendingForgePreview?.instanceId === item.instanceId

  return {
    perks,
    slotEnhanceLevel: slotLv,
    enhanceCost,
    canEnhanceSlot,
    washCost,
    refineCost,
    hasActiveWashPreview,
  }
}
