// Local pure P2P rule engine implementing ConsignmentMarketPort (10% tax, 2% deposit or 0% for Thuong Gia,
// 48h listing TTL, 7d mail expiry, 10-17 slot cap via marketIntelHook, uncapped market_sale Silver).
// Zero NPC-seeded fake offers and zero local self-rebate mail bug (v3.2 #2 + A6).

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import type { EquipmentItemInstance, EquipmentSlice } from '../contracts/equipment'
import {
  BASE_CONSIGNMENT_SLOTS,
  CONSIGNMENT_DEPOSIT_RATE,
  CONSIGNMENT_LISTING_TTL_MS,
  CONSIGNMENT_TAX_RATE,
  MARKET_MAIL_TTL_MS,
  MAX_CONSIGNMENT_SLOTS,
  type ConsignmentListing,
  type MarketMailItem,
  type ProfessionEconomySlice,
} from '../contracts/professionEconomy'
import type { SectSlice } from '../contracts/sect'
import { creditSilver } from '../economy/SilverLedger'
import { isItemEquippedOnAnyPage } from '../equipment/ChienBaoPhoSystem'
import { addEquipmentToBag } from '../equipment/EquipmentSystem'
import { canAddStorageStack } from '../equipment/InventoryBagCatalog'
import { consumeHomesteadExportQuota, type SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { computeReputationMarketBenefits } from '../stats/JianghuProfile'
import type { ConsignmentMarketActionResult, ConsignmentMarketPort } from './ConsignmentMarketPort'

export function computeConsignmentDepositSilver(
  totalPriceSilver: number,
  originId?: string | null,
): number {
  const safeTotal = Math.max(0, Math.trunc(Number.isFinite(totalPriceSilver) ? totalPriceSilver : 0))
  if (safeTotal <= 0) return 0
  const depositMult = Math.max(0, getOriginPassiveModifiers(originId).consignmentDepositRateMultiplier)
  if (depositMult <= 0) return 0
  return Math.max(1, Math.ceil(safeTotal * CONSIGNMENT_DEPOSIT_RATE * depositMult))
}

export class LocalConsignmentMarket implements ConsignmentMarketPort {
  getMaxSlots(
    economySlice: ProfessionEconomySlice,
    sectSlice?: SectSlice,
    sectRegistry?: MartialSectRegistry,
    reputation = 0,
  ): number {
    let sectDelta = 0
    if (sectSlice?.activeSectId && sectRegistry) {
      const mod = sectRegistry.get(sectSlice.activeSectId)
      const state = sectSlice.sectStateById[sectSlice.activeSectId] ?? {}
      sectDelta = Math.trunc(mod?.ports.marketIntelHook?.getConsignmentSlotDelta?.(state) ?? 0)
    }
    const repBonusSlots = computeReputationMarketBenefits(reputation).bonusSlots
    const baseCap = Math.min(
      MAX_CONSIGNMENT_SLOTS,
      BASE_CONSIGNMENT_SLOTS + economySlice.bonusConsignmentSlots + repBonusSlots,
    )
    return Math.max(BASE_CONSIGNMENT_SLOTS, Math.min(MAX_CONSIGNMENT_SLOTS, baseCap + sectDelta))
  }

  listActiveListings(economySlice: ProfessionEconomySlice, nowMs: number): readonly ConsignmentListing[] {
    this.expireListings(economySlice, nowMs)
    return economySlice.consignmentListings.filter((l) => l.status === 'active')
  }

  private reserveListingAsset(input: {
    readonly itemKind: 'material' | 'equipment'
    readonly materialId?: string
    readonly quantity: number
    readonly equipmentInstanceId?: string
    readonly equipmentSlice: EquipmentSlice
    readonly totalPriceSilver: number
    readonly safeNow: number
    readonly homesteadState?: SixArtsHomesteadState
    readonly isHomesteadProduct?: boolean
  }):
    | { readonly ok: false; readonly reason: ConsignmentMarketActionResult['reason'] }
    | { readonly ok: true; readonly listedEquipment?: EquipmentItemInstance } {
    if (input.itemKind === 'material') {
      if (input.materialId?.startsWith('bound_')) return { ok: false, reason: 'item_bound_untradable' }
      if (!input.materialId || (input.equipmentSlice.materials[input.materialId] ?? 0) < input.quantity) {
        return { ok: false, reason: 'insufficient_materials' }
      }
      if (input.isHomesteadProduct && input.homesteadState) {
        if (!consumeHomesteadExportQuota(input.homesteadState, input.totalPriceSilver, input.safeNow).ok) {
          return { ok: false, reason: 'homestead_export_quota_exceeded' }
        }
      }
      input.equipmentSlice.materials[input.materialId]! -= input.quantity
      return { ok: true }
    }

    if (
      input.equipmentInstanceId &&
      isItemEquippedOnAnyPage(input.equipmentSlice, input.equipmentInstanceId)
    ) {
      return { ok: false, reason: 'item_not_in_bag' }
    }
    const idx = input.equipmentSlice.bag.findIndex((i) => i.instanceId === input.equipmentInstanceId)
    if (idx < 0) return { ok: false, reason: 'item_not_in_bag' }
    const target = input.equipmentSlice.bag[idx]!
    if (target.slotId === 'mount') return { ok: false, reason: 'mount_cannot_be_listed' }
    if (target.isBound || target.locked) return { ok: false, reason: 'item_bound_untradable' }
    if (input.equipmentSlice.pendingForgePreview?.instanceId === target.instanceId) {
      return { ok: false, reason: 'item_not_in_bag' }
    }
    if (input.isHomesteadProduct && input.homesteadState) {
      if (!consumeHomesteadExportQuota(input.homesteadState, input.totalPriceSilver, input.safeNow).ok) {
        return { ok: false, reason: 'homestead_export_quota_exceeded' }
      }
    }
    return { ok: true, listedEquipment: input.equipmentSlice.bag.splice(idx, 1)[0] }
  }

  createListing(input: {
    readonly listingId: string
    readonly sellerId: string
    readonly itemKind: 'material' | 'equipment'
    readonly materialId?: string
    readonly quantity?: number
    readonly equipmentInstanceId?: string
    readonly unitPriceSilver: number
    readonly nowMs: number
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
    readonly sectSlice?: SectSlice
    readonly sectRegistry?: MartialSectRegistry
    readonly reputation?: number
    readonly originId?: string | null
    readonly homesteadState?: SixArtsHomesteadState
    readonly isHomesteadProduct?: boolean
  }): ConsignmentMarketActionResult {
    this.expireListings(input.economySlice, input.nowMs)
    const maxSlots = this.getMaxSlots(input.economySlice, input.sectSlice, input.sectRegistry, input.reputation ?? 0)
    const activeOwned = input.economySlice.consignmentListings.filter(
      (l) => l.status === 'active' && l.sellerId === input.sellerId,
    ).length
    if (activeOwned >= maxSlots) return { ok: false, reason: 'listing_slots_full' }

    const qty = input.itemKind === 'equipment' ? 1 : Math.max(1, Math.trunc(input.quantity ?? 1))
    const unitPrice = Math.trunc(input.unitPriceSilver)
    if (!Number.isFinite(unitPrice) || unitPrice <= 0 || !Number.isFinite(qty) || qty <= 0) {
      return { ok: false, reason: 'invalid_price_or_quantity' }
    }
    const totalPriceSilver = unitPrice * qty
    const depositSilver = computeConsignmentDepositSilver(totalPriceSilver, input.originId)
    if (input.equipmentSlice.silver < depositSilver) return { ok: false, reason: 'insufficient_silver' }

    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const reserved = this.reserveListingAsset({
      itemKind: input.itemKind,
      materialId: input.materialId,
      quantity: qty,
      equipmentInstanceId: input.equipmentInstanceId,
      equipmentSlice: input.equipmentSlice,
      totalPriceSilver,
      safeNow,
      homesteadState: input.homesteadState,
      isHomesteadProduct: input.isHomesteadProduct,
    })
    if (!reserved.ok) return { ok: false, reason: reserved.reason }

    input.equipmentSlice.silver -= depositSilver
    const listing: ConsignmentListing = {
      listingId: input.listingId,
      sellerId: input.sellerId,
      itemKind: input.itemKind,
      ...(input.materialId ? { materialId: input.materialId } : {}),
      quantity: qty,
      ...(reserved.listedEquipment ? { equipmentItem: reserved.listedEquipment } : {}),
      unitPriceSilver: unitPrice,
      totalPriceSilver,
      depositSilver,
      createdAtMs: safeNow,
      expiresAtMs: safeNow + CONSIGNMENT_LISTING_TTL_MS,
      status: 'active',
    }
    input.economySlice.consignmentListings.push(listing)
    return { ok: true, listing }
  }

  buyListing(input: {
    readonly listingId: string
    readonly buyerId: string
    readonly nowMs: number
    readonly buyerEquipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
    readonly sellerEconomySlice?: ProfessionEconomySlice
  }): ConsignmentMarketActionResult {
    this.expireListings(input.economySlice, input.nowMs)
    const listing = input.economySlice.consignmentListings.find((l) => l.listingId === input.listingId)
    if (!listing || listing.status !== 'active') return { ok: false, reason: 'listing_not_active' }
    if (listing.sellerId === input.buyerId) return { ok: false, reason: 'cannot_buy_own_listing' }
    if (input.buyerEquipmentSlice.silver < listing.totalPriceSilver) {
      return { ok: false, reason: 'insufficient_silver' }
    }

    if (listing.itemKind === 'equipment' && listing.equipmentItem) {
      const delivered: EquipmentItemInstance = {
        ...structuredClone(listing.equipmentItem),
        origin: 'consignment',
        locked: false,
      }
      const added = addEquipmentToBag(input.buyerEquipmentSlice, delivered)
      if (!added.ok) return { ok: false, reason: 'buyer_bag_full' }
    } else if (listing.materialId) {
      if (
        !canAddStorageStack({
          equipment: input.buyerEquipmentSlice,
          itemId: listing.materialId,
          amount: listing.quantity,
        })
      ) {
        return { ok: false, reason: 'buyer_bag_full' }
      }
      input.buyerEquipmentSlice.materials[listing.materialId] =
        (input.buyerEquipmentSlice.materials[listing.materialId] ?? 0) + listing.quantity
    }

    input.buyerEquipmentSlice.silver -= listing.totalPriceSilver
    listing.status = 'sold'

    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const taxSilver = Math.round(listing.totalPriceSilver * CONSIGNMENT_TAX_RATE)
    const saleNetSilver = Math.max(0, listing.totalPriceSilver - taxSilver)
    const mail: MarketMailItem = {
      mailId: `mail_sold_${listing.listingId}_${safeNow}`,
      recipientId: listing.sellerId,
      kind: 'sale_proceeds',
      silverAmount: saleNetSilver,
      refundDepositSilver: listing.depositSilver,
      quantity: 0,
      createdAtMs: safeNow,
      expiresAtMs: safeNow + MARKET_MAIL_TTL_MS,
      claimed: false,
    }
    // Never credit a foreign seller's proceeds into the local solo buyer's mailbox (prevents 92% self-rebate).
    if (input.sellerEconomySlice) {
      input.sellerEconomySlice.marketMail.push(mail)
    } else if (input.buyerId !== 'local_player') {
      input.economySlice.marketMail.push(mail)
    }
    return { ok: true, listing, mail }
  }

  cancelListing(input: {
    readonly listingId: string
    readonly sellerId: string
    readonly nowMs: number
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): ConsignmentMarketActionResult {
    const listing = input.economySlice.consignmentListings.find((l) => l.listingId === input.listingId)
    if (!listing || listing.status !== 'active') return { ok: false, reason: 'listing_not_active' }
    if (listing.sellerId !== input.sellerId) return { ok: false, reason: 'not_listing_owner' }

    if (listing.itemKind === 'equipment' && listing.equipmentItem) {
      const added = addEquipmentToBag(input.equipmentSlice, structuredClone(listing.equipmentItem))
      if (!added.ok) return { ok: false, reason: 'bag_full' }
    } else if (listing.materialId) {
      if (
        !canAddStorageStack({
          equipment: input.equipmentSlice,
          itemId: listing.materialId,
          amount: listing.quantity,
        })
      ) {
        return { ok: false, reason: 'bag_full' }
      }
      input.equipmentSlice.materials[listing.materialId] =
        (input.equipmentSlice.materials[listing.materialId] ?? 0) + listing.quantity
    }
    listing.status = 'cancelled'
    return { ok: true, listing }
  }

  expireListings(economySlice: ProfessionEconomySlice, nowMs: number): number {
    const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
    let expiredCount = 0
    for (const listing of economySlice.consignmentListings) {
      if (listing.status === 'active' && safeNow >= listing.expiresAtMs) {
        listing.status = 'expired'
        expiredCount += 1
        economySlice.marketMail.push({
          mailId: `mail_exp_${listing.listingId}_${safeNow}`,
          recipientId: listing.sellerId,
          kind: 'expired_return',
          silverAmount: 0,
          refundDepositSilver: 0,
          ...(listing.materialId ? { materialId: listing.materialId } : {}),
          quantity: listing.quantity,
          ...(listing.equipmentItem ? { equipmentItem: structuredClone(listing.equipmentItem) } : {}),
          createdAtMs: safeNow,
          expiresAtMs: safeNow + MARKET_MAIL_TTL_MS,
          claimed: false,
        })
      }
    }
    return expiredCount
  }

  claimMail(input: {
    readonly mailId: string
    readonly claimerId?: string
    readonly nowMs: number
    readonly selfLucCanSum?: number
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): ConsignmentMarketActionResult {
    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const mail = input.economySlice.marketMail.find((m) => m.mailId === input.mailId && !m.claimed)
    if (!mail || safeNow > mail.expiresAtMs) return { ok: false, reason: 'mail_not_found_or_expired' }
    if (mail.recipientId && input.claimerId && mail.recipientId !== input.claimerId) {
      return { ok: false, reason: 'not_mail_recipient' }
    }

    if (mail.equipmentItem) {
      const added = addEquipmentToBag(input.equipmentSlice, structuredClone(mail.equipmentItem))
      if (!added.ok) return { ok: false, reason: 'bag_full' }
    } else if (mail.materialId && mail.quantity > 0) {
      if (
        !canAddStorageStack({
          equipment: input.equipmentSlice,
          itemId: mail.materialId,
          amount: mail.quantity,
        })
      ) {
        return { ok: false, reason: 'bag_full' }
      }
      input.equipmentSlice.materials[mail.materialId] =
        (input.equipmentSlice.materials[mail.materialId] ?? 0) + mail.quantity
    }

    mail.claimed = true
    let creditedSilver = 0
    if (mail.silverAmount > 0) {
      creditedSilver += creditSilver(
        input.equipmentSlice,
        input.economySlice.silverLedger,
        mail.silverAmount,
        'market_sale',
        input.selfLucCanSum ?? 0,
        safeNow,
      ).credited
    }
    if (mail.refundDepositSilver > 0) {
      creditedSilver += creditSilver(
        input.equipmentSlice,
        input.economySlice.silverLedger,
        mail.refundDepositSilver,
        'market_refund',
        input.selfLucCanSum ?? 0,
        safeNow,
      ).credited
    }
    return { ok: true, mail, creditedSilver }
  }
}
