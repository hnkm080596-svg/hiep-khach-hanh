// Local authoritative implementation of ConsignmentMarketPort (10% tax, 2% upfront deposit,
// 48h listing TTL, 7d mail expiry, 10-15 slot cap via marketIntelHook, uncapped market_sale Silver).

import { SEEDED_LOCAL_MARKET_OFFERS } from '../../data/professions/wuXingWorldNodes'
import type { EquipmentItemInstance, EquipmentSlice } from '../contracts/equipment'
import {
  BASE_CONSIGNMENT_SLOTS,
  CONSIGNMENT_LISTING_TTL_MS,
  CONSIGNMENT_TAX_RATE,
  MARKET_MAIL_TTL_MS,
  MAX_CONSIGNMENT_SLOTS,
  type ConsignmentListing,
  type MarketMailItem,
  type ProfessionEconomySlice,
} from '../contracts/professionEconomy'
import type { SectSlice } from '../contracts/sect'
import type { RealmId } from '../foundation/realm'
import { creditSilver } from '../economy/SilverLedger'
import { addEquipmentToBag } from '../equipment/EquipmentSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { computeReputationMarketBenefits } from '../stats/JianghuProfile'
import type { ConsignmentMarketActionResult, ConsignmentMarketPort } from './ConsignmentMarketPort'

export class LocalConsignmentMarket implements ConsignmentMarketPort {
  seedDefaultListingsIfEmpty(economySlice: ProfessionEconomySlice, nowMs: number): void {
    if (economySlice.consignmentListings.length > 0) return
    const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
    for (const offer of SEEDED_LOCAL_MARKET_OFFERS) {
      economySlice.consignmentListings.push({
        ...structuredClone(offer),
        createdAtMs: safeNow,
        expiresAtMs: safeNow + CONSIGNMENT_LISTING_TTL_MS,
      })
    }
  }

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
    return Math.max(
      1,
      Math.min(
        MAX_CONSIGNMENT_SLOTS,
        BASE_CONSIGNMENT_SLOTS + economySlice.bonusConsignmentSlots + sectDelta + repBonusSlots,
      ),
    )
  }

  listActiveListings(economySlice: ProfessionEconomySlice, nowMs: number): readonly ConsignmentListing[] {
    this.expireListings(economySlice, nowMs)
    return economySlice.consignmentListings.filter((l) => l.status === 'active')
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
  }): ConsignmentMarketActionResult {
    this.expireListings(input.economySlice, input.nowMs)
    const rep = input.reputation ?? 0
    const maxSlots = this.getMaxSlots(input.economySlice, input.sectSlice, input.sectRegistry, rep)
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
    const depositRate = computeReputationMarketBenefits(rep).depositRate
    const depositSilver = Math.max(1, Math.round(totalPriceSilver * depositRate))
    if (input.equipmentSlice.silver < depositSilver) {
      return { ok: false, reason: 'insufficient_silver' }
    }

    let listedEquipment: EquipmentItemInstance | undefined
    if (input.itemKind === 'material') {
      if (input.materialId?.startsWith('bound_')) {
        return { ok: false, reason: 'item_bound_untradable' }
      }
      if (!input.materialId || (input.equipmentSlice.materials[input.materialId] ?? 0) < qty) {
        return { ok: false, reason: 'insufficient_materials' }
      }
      input.equipmentSlice.materials[input.materialId]! -= qty
    } else {
      const idx = input.equipmentSlice.bag.findIndex((i) => i.instanceId === input.equipmentInstanceId)
      if (idx < 0) return { ok: false, reason: 'item_not_in_bag' }
      listedEquipment = input.equipmentSlice.bag.splice(idx, 1)[0]
    }

    input.equipmentSlice.silver -= depositSilver
    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const listing: ConsignmentListing = {
      listingId: input.listingId,
      sellerId: input.sellerId,
      itemKind: input.itemKind,
      ...(input.materialId ? { materialId: input.materialId } : {}),
      quantity: qty,
      ...(listedEquipment ? { equipmentItem: listedEquipment } : {}),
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
      const delivered: EquipmentItemInstance = { ...structuredClone(listing.equipmentItem), origin: 'consignment' }
      const added = addEquipmentToBag(input.buyerEquipmentSlice, delivered)
      if (!added.ok) return { ok: false, reason: 'buyer_bag_full' }
    } else if (listing.materialId) {
      input.buyerEquipmentSlice.materials[listing.materialId] =
        (input.buyerEquipmentSlice.materials[listing.materialId] ?? 0) + listing.quantity
    }

    input.buyerEquipmentSlice.silver -= listing.totalPriceSilver
    listing.status = 'sold'

    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const taxSilver = Math.round(listing.totalPriceSilver * CONSIGNMENT_TAX_RATE)
    const saleNetSilver = Math.max(0, listing.totalPriceSilver - taxSilver)
    const sellerBox = input.sellerEconomySlice ?? input.economySlice
    const mail: MarketMailItem = {
      mailId: `mail_sold_${listing.listingId}_${safeNow}`,
      kind: 'sale_proceeds',
      silverAmount: saleNetSilver,
      refundDepositSilver: listing.depositSilver,
      quantity: 0,
      createdAtMs: safeNow,
      expiresAtMs: safeNow + MARKET_MAIL_TTL_MS,
      claimed: false,
    }
    sellerBox.marketMail.push(mail)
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

    listing.status = 'cancelled'
    if (listing.itemKind === 'equipment' && listing.equipmentItem) {
      addEquipmentToBag(input.equipmentSlice, structuredClone(listing.equipmentItem))
    } else if (listing.materialId) {
      input.equipmentSlice.materials[listing.materialId] =
        (input.equipmentSlice.materials[listing.materialId] ?? 0) + listing.quantity
    }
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
    readonly nowMs: number
    readonly realmId: RealmId
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): ConsignmentMarketActionResult {
    const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
    const mail = input.economySlice.marketMail.find((m) => m.mailId === input.mailId && !m.claimed)
    if (!mail || safeNow > mail.expiresAtMs) return { ok: false, reason: 'mail_not_found_or_expired' }

    mail.claimed = true
    let creditedSilver = 0
    if (mail.silverAmount > 0) {
      creditedSilver += creditSilver(
        input.equipmentSlice,
        input.economySlice.silverLedger,
        mail.silverAmount,
        'market_sale',
        input.realmId,
        safeNow,
      ).credited
    }
    if (mail.refundDepositSilver > 0) {
      creditedSilver += creditSilver(
        input.equipmentSlice,
        input.economySlice.silverLedger,
        mail.refundDepositSilver,
        'market_refund',
        input.realmId,
        safeNow,
      ).credited
    }
    if (mail.equipmentItem) {
      addEquipmentToBag(input.equipmentSlice, structuredClone(mail.equipmentItem))
    } else if (mail.materialId && mail.quantity > 0) {
      input.equipmentSlice.materials[mail.materialId] =
        (input.equipmentSlice.materials[mail.materialId] ?? 0) + mail.quantity
    }
    return { ok: true, mail, creditedSilver }
  }
}
