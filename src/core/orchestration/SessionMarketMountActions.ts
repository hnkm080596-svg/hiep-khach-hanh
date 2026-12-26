// Dedicated Ma Phu (Mount Merchant), NPC Merchant Pricing Parity, and Online Consignment
// bag reconciliation orchestration helpers keeping SessionCoordinator < 700 LOC.

import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import { equipmentItemInstanceSchema, type EquipmentItemInstance } from '../contracts/equipment'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { addEquipmentToBag } from '../equipment/EquipmentSystem'
import { resolveFinalUnitCost, type ResolvedMerchantUnitCost } from '../equipment/MerchantPricing'
import { isMountMerchantTown, selectMountCompanion, upgradeMountLinear } from '../equipment/MountUpgradeSystem'
import type { GameKernel } from '../kernel/GameKernel'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { syncEquipmentSilverToKernel, syncEquipmentToKernelV3 } from './SessionCoordinatorHelpers'
import { isItemEquippedOnAnyPage } from '../equipment/ChienBaoPhoSystem'
import { creditMaterialWithStorageGuard, decrementMaterialClean } from '../equipment/InventoryBagCatalog'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export function execUpgradeMountAtMaPhu(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
  readonly bypassTownCheck?: boolean
}) {
  if (input.inCombat) {
    return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  }
  if (!input.bypassTownCheck && !isMountMerchantTown(input.slices.world.currentZoneId)) {
    return { ok: false as const, reason: 'requires_mount_merchant_town' as const }
  }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const res = upgradeMountLinear(equipment)
  if (res.ok) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
    syncEquipmentToKernelV3(input.kernel, input.slices)
  }
  return res
}

export function execSelectMountCompanion(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly inCombat: boolean
  readonly mountId: string
}) {
  if (input.inCombat) {
    return { ok: false as const, reason: IN_COMBAT_LOCK_REASON }
  }
  const { equipment } = ensureM2SlicesPresent(input.slices)
  const res = selectMountCompanion(equipment, input.mountId)
  if (res.ok) {
    syncEquipmentToKernelV3(input.kernel, input.slices)
  }
  return res
}

export function execResolveMerchantUnitCost(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry?: MartialSectRegistry
  readonly entryId: string
  readonly baseSilver: number
}): ResolvedMerchantUnitCost {
  const zoneTaxExempt =
    getResolvedZoneDef(input.slices.world.currentZoneId)?.taxPunishExemptForEvilSect === true
  return resolveFinalUnitCost({
    slices: input.slices,
    entryId: input.entryId,
    baseSilver: input.baseSilver,
    sectRegistry: input.sectRegistry,
    zoneTaxExempt,
  })
}

export interface ReconcileOnlineMarketDeliveryPayload {
  readonly kind: 'remove_listed' | 'deliver_purchased' | 'credit_mail_silver' | 'sync_wallet'
  readonly mailKind?: 'sale_proceeds' | 'expired_return' | 'purchased_item'
  readonly itemKind?: 'material' | 'equipment'
  readonly materialId?: string
  readonly quantity?: number
  readonly equipmentInstanceId?: string
  readonly equipmentItem?: EquipmentItemInstance
  readonly itemPayload?: Readonly<Record<string, unknown>> | null
  readonly silverDelta?: number
  readonly authoritativeWalletSilver?: number
}

interface ReconcileOnlineMarketInput extends ReconcileOnlineMarketDeliveryPayload {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly nowMs?: number
}

// Unified 1-wallet reconciliation: when authoritativeWalletSilver is returned by Supabase,
// set slices.equipment.silver directly (never double-crediting silverDelta on top).
function applyOnlineSilverReconciliation(
  equipment: { silver: number },
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  authoritativeWalletSilver: number | undefined,
  silverDelta: number | undefined,
): void {
  if (typeof authoritativeWalletSilver === 'number' && Number.isFinite(authoritativeWalletSilver)) {
    equipment.silver = Math.max(0, Math.round(authoritativeWalletSilver))
    syncEquipmentSilverToKernel(kernel, slices)
    return
  }
  if (typeof silverDelta !== 'number' || !Number.isFinite(silverDelta) || silverDelta === 0) return
  equipment.silver = Math.max(0, Math.round(equipment.silver + silverDelta))
  syncEquipmentSilverToKernel(kernel, slices)
}

export function execRecordMerchantTradeSpend(
  slices: SaveV1SlicesBundle,
  spentSilver: number | undefined,
  nowMs: number,
): void {
  if (typeof spentSilver !== 'number' || !Number.isFinite(spentSilver) || spentSilver <= 0) return
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  professionEconomy.silverLedger.lifetimeMerchantSpent =
    (professionEconomy.silverLedger.lifetimeMerchantSpent ?? 0) + Math.round(spentSilver)
}

function resolveReturnedEquipment(
  input: ReconcileOnlineMarketInput,
): EquipmentItemInstance | undefined {
  if (input.equipmentItem) return input.equipmentItem
  if (!input.itemPayload || typeof input.itemPayload !== 'object') return undefined
  const parsed = equipmentItemInstanceSchema.safeParse(
    input.itemPayload.equipmentItem ?? input.itemPayload,
  )
  return parsed.success ? (parsed.data as EquipmentItemInstance) : undefined
}

function restoreReturnedMailItem(
  equipment: ReturnType<typeof ensureM2SlicesPresent>['equipment'],
  input: ReconcileOnlineMarketInput,
): { readonly ok: boolean; readonly reason?: string } {
  if (input.mailKind === 'sale_proceeds') return { ok: true }
  const equipItem = resolveReturnedEquipment(input)
  if (equipItem) {
    const added = addEquipmentToBag(equipment, structuredClone(equipItem))
    if (!added.ok) return { ok: false, reason: 'bag_full' }
    return { ok: true }
  }
  const payloadMat =
    input.itemPayload && typeof input.itemPayload.materialId === 'string'
      ? input.itemPayload.materialId
      : undefined
  const materialId = input.materialId ?? payloadMat
  const payloadQty =
    input.itemPayload && typeof input.itemPayload.quantity === 'number'
      ? input.itemPayload.quantity
      : undefined
  const qty = Math.max(0, Math.trunc(input.quantity ?? payloadQty ?? 1))
  if (materialId && qty > 0) {
    const { professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs ?? 0)
    creditMaterialWithStorageGuard(equipment, materialId, qty, {
      economySlice: professionEconomy,
      nowMs: input.nowMs ?? 0,
    })
  }
  return { ok: true }
}

function reconcileRemoveListed(
  equipment: ReturnType<typeof ensureM2SlicesPresent>['equipment'],
  input: ReconcileOnlineMarketInput,
): { readonly ok: boolean; readonly reason?: string } {
  if (input.itemKind === 'equipment' && input.equipmentInstanceId) {
    const idx = equipment.bag.findIndex((item) => item.instanceId === input.equipmentInstanceId)
    if (idx < 0) return { ok: false, reason: 'item_not_in_bag' }
    const target = equipment.bag[idx]!
    if (target.slotId === 'mount') return { ok: false, reason: 'mount_cannot_be_listed' }
    if (target.isBound) return { ok: false, reason: 'item_is_bound' }
    if (target.locked) return { ok: false, reason: 'item_is_locked' }
    if (equipment.pendingForgePreview?.instanceId === target.instanceId) {
      return { ok: false, reason: 'pending_forge_preview_exists' }
    }
    if (isItemEquippedOnAnyPage(equipment, target.instanceId)) {
      return { ok: false, reason: 'item_is_equipped' }
    }
    equipment.bag.splice(idx, 1)
  } else if (input.itemKind === 'material' && input.materialId) {
    if (input.materialId.startsWith('bound_')) return { ok: false, reason: 'item_is_bound' }
    const qty = Math.trunc(input.quantity ?? 0)
    if (qty <= 0) return { ok: false, reason: 'invalid_listing' }
    if ((equipment.materials[input.materialId] ?? 0) < qty) {
      return { ok: false, reason: 'insufficient_materials' }
    }
    decrementMaterialClean(equipment.materials, input.materialId, qty)
  } else {
    return { ok: false, reason: 'invalid_listing' }
  }
  applyOnlineSilverReconciliation(
    equipment,
    input.slices,
    input.kernel,
    input.authoritativeWalletSilver,
    input.silverDelta,
  )
  return { ok: true }
}

function reconcileDeliverPurchased(
  equipment: ReturnType<typeof ensureM2SlicesPresent>['equipment'],
  input: ReconcileOnlineMarketInput,
): { readonly ok: boolean; readonly reason?: string } {
  if (input.itemKind === 'equipment' && input.equipmentItem) {
    const added = addEquipmentToBag(equipment, {
      ...structuredClone(input.equipmentItem),
      locked: false,
      origin: 'consignment',
    })
    if (!added.ok) return { ok: false, reason: 'buyer_bag_full' }
  } else if (input.itemKind === 'material' && input.materialId) {
    const qty = Math.trunc(input.quantity ?? 0)
    if (qty > 0) {
      const { professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs ?? 0)
      creditMaterialWithStorageGuard(equipment, input.materialId, qty, {
        economySlice: professionEconomy,
        nowMs: input.nowMs ?? 0,
      })
    }
  }
  applyOnlineSilverReconciliation(
    equipment,
    input.slices,
    input.kernel,
    input.authoritativeWalletSilver,
    input.silverDelta,
  )
  return { ok: true }
}

// Reconciles online P2P market mutations with zero homesteadExportQuota cap and 1:1 unified silver.
export function execReconcileOnlineMarketDelivery(
  input: ReconcileOnlineMarketInput,
): { readonly ok: boolean; readonly reason?: string } {
  const { equipment } = ensureM2SlicesPresent(input.slices)
  if (input.kind === 'sync_wallet') {
    applyOnlineSilverReconciliation(
      equipment,
      input.slices,
      input.kernel,
      input.authoritativeWalletSilver,
      input.silverDelta,
    )
    return { ok: true }
  }
  if (input.kind === 'remove_listed') return reconcileRemoveListed(equipment, input)
  if (input.kind === 'deliver_purchased') return reconcileDeliverPurchased(equipment, input)
  const restoreRes = restoreReturnedMailItem(equipment, input)
  if (!restoreRes.ok) return restoreRes
  applyOnlineSilverReconciliation(
    equipment,
    input.slices,
    input.kernel,
    input.authoritativeWalletSilver,
    input.silverDelta,
  )
  if (
    typeof input.silverDelta === 'number' &&
    Number.isFinite(input.silverDelta) &&
    input.silverDelta > 0 &&
    input.mailKind !== 'expired_return'
  ) {
    const { professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs ?? 0)
    professionEconomy.silverLedger.lifetimeMarketEarned += Math.round(input.silverDelta)
  }
  return { ok: true }
}
