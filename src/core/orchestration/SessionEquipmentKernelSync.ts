// Equipment slice to V3 kernel sync helpers.
// Split out of SessionCoordinatorHelpers to keep that file under the QA LOC gate.

import type { EquipmentItemInstance } from '../contracts/equipment'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { EQUIPMENT_V3_MODULE_ID, type EquipmentV3State } from '../equipment/EquipmentV3Module'
import { buildCompactSlotV3Stats } from '../equipment/V3SubAffixCatalog'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import type { GameKernel } from '../kernel/GameKernel'
import { qualificationToWeaponMasteryKey } from '../combat/weaponKeyBridge'
import { EQUIPMENT_SLOT_IDS, SOCKETABLE_COMBAT_SLOTS } from '../contracts/equipment'

function resolveItemRealmId(item: EquipmentItemInstance): RealmId {
  const idx = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(item.tierIndex)))
  return REALM_IDS[idx] ?? 'postnatal'
}

function isEquippedSlotV3Dirty(input: {
  readonly item: EquipmentItemInstance
  readonly prevSlot: EquipmentV3State['equipped'][keyof EquipmentV3State['equipped']]
  readonly itemRealmId: RealmId
  readonly weaponType: string | undefined
  readonly forgeTotal: number
  readonly forgeRemaining: number
}): boolean {
  const { item, prevSlot, itemRealmId, weaponType, forgeTotal, forgeRemaining } = input
  if (!prevSlot || item.instanceId !== prevSlot.itemId) return true
  if (prevSlot.realmId !== itemRealmId || prevSlot.rarity !== (item.rarity ?? 'common')) return true
  if (
    prevSlot.weaponType !== weaponType ||
    prevSlot.tierOrigin !== item.tierOrigin ||
    prevSlot.baseRollFactor !== item.baseRollFactor ||
    prevSlot.blueprintId !== item.blueprintId ||
    prevSlot.blueprintPassiveId !== item.blueprintPassiveId ||
    prevSlot.infusedMineralId !== item.infusedMineralId ||
    (prevSlot.forgeUsesTotal ?? forgeTotal) !== forgeTotal ||
    (prevSlot.forgeUsesRemaining ?? forgeRemaining) !== forgeRemaining ||
    prevSlot.isBound !== Boolean(item.isBound)
  ) {
    return true
  }
  return JSON.stringify(prevSlot.v3SubAffixes ?? []) !== JSON.stringify(item.v3SubAffixes ?? [])
}

function syncSingleEquippedSlotToKernel(
  kernel: GameKernel,
  prevKernelState: EquipmentV3State | undefined,
  slotId: (typeof EQUIPMENT_SLOT_IDS)[number],
  item: EquipmentItemInstance | undefined,
): void {
  const prevSlot = prevKernelState?.equipped[slotId]
  if (!item) {
    if (prevSlot) {
      kernel.dispatchCommand({ moduleId: EQUIPMENT_V3_MODULE_ID, action: 'unequip_slot', payload: { slotId } })
    }
    return
  }
  const itemRealmId = resolveItemRealmId(item)
  const compact = buildCompactSlotV3Stats(slotId, itemRealmId, item.rarity, {
    tierOrigin: item.tierOrigin,
    baseRollFactor: item.baseRollFactor,
  })
  const forgeTotal = item.forgeUsesTotal ?? 0
  const forgeRemaining = item.forgeUsesRemaining ?? 0
  const weaponType = slotId === 'weapon' ? (item.weaponType ? qualificationToWeaponMasteryKey(item.weaponType) : 'quyen') : undefined
  if (!isEquippedSlotV3Dirty({ item, prevSlot, itemRealmId, weaponType, forgeTotal, forgeRemaining })) return

  kernel.dispatchCommand({
    moduleId: EQUIPMENT_V3_MODULE_ID,
    action: 'equip_slot_item',
    payload: {
      item: {
        itemId: item.instanceId,
        slotId,
        realmId: itemRealmId,
        rarity: item.rarity ?? 'common',
        ...(weaponType ? { weaponType } : {}),
        ...(item.tierOrigin ? { tierOrigin: item.tierOrigin } : {}),
        ...(typeof item.baseRollFactor === 'number' ? { baseRollFactor: item.baseRollFactor } : {}),
        ...(item.blueprintId ? { blueprintId: item.blueprintId } : {}),
        ...(item.blueprintPassiveId ? { blueprintPassiveId: item.blueprintPassiveId } : {}),
        ...(item.infusedMineralId && slotId !== 'mount' ? { infusedMineralId: item.infusedMineralId } : {}),
        ...(slotId !== 'mount' ? { forgeUsesTotal: forgeTotal, forgeUsesRemaining: forgeRemaining } : {}),
        isBound: Boolean(item.isBound),
        flatStats: compact.flatStats,
        pctStats: compact.pctStats,
        ...(item.v3SubAffixes ? { v3SubAffixes: item.v3SubAffixes } : {}),
        ...(compact.mountMoveSpeedBonus !== undefined ? { mountMoveSpeedBonus: compact.mountMoveSpeedBonus } : {}),
      },
    },
  })
}

export function syncEquipmentToKernelV3(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  if (!kernel.hasModule(EQUIPMENT_V3_MODULE_ID) || !slices.equipment) return
  const equipment = slices.equipment
  const prevKernelState = kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)
  const levelsDirty =
    !prevKernelState ||
    EQUIPMENT_SLOT_IDS.some(
      (slotId) => prevKernelState.slotEnhanceLevels[slotId] !== equipment.slotEnhanceLevels[slotId],
    )
  if (levelsDirty) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'sync_slot_enhance_levels',
      payload: { slotEnhanceLevels: equipment.slotEnhanceLevels },
    })
  }
  const desiredMount = equipment.mountState ?? { tier: 0, mountId: null }
  if (
    !prevKernelState ||
    prevKernelState.mountState.tier !== desiredMount.tier ||
    prevKernelState.mountState.mountId !== desiredMount.mountId
  ) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'set_mount_state',
      payload: { mountState: desiredMount },
    })
  }
  const activePage = equipment.activeEquipmentPageIndex ?? 0
  const unlockedPages = equipment.unlockedEquipmentPages ?? 1
  if (
    !prevKernelState ||
    prevKernelState.activeEquipmentPageIndex !== activePage ||
    prevKernelState.unlockedEquipmentPages !== unlockedPages
  ) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'sync_equipment_pages_meta',
      payload: { activeEquipmentPageIndex: activePage, unlockedEquipmentPages: unlockedPages },
    })
  }
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    syncSingleEquippedSlotToKernel(kernel, prevKernelState, slotId, equipment.equipped[slotId])
  }
  if (prevKernelState?.equipped.mount) {
    kernel.dispatchCommand({ moduleId: EQUIPMENT_V3_MODULE_ID, action: 'unequip_slot', payload: { slotId: 'mount' } })
  }
}
