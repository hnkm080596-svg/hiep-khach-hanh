// Typed Core Port for Supabase-backed / Local Consignment Market Only (10% tax, 2% deposit, 48h TTL).

import type { EquipmentSlice } from '../contracts/equipment'
import type {
  ConsignmentListing,
  MarketMailItem,
  ProfessionEconomySlice,
} from '../contracts/professionEconomy'
import type { SectSlice } from '../contracts/sect'
import type { RealmId } from '../foundation/realm'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'

export interface ConsignmentMarketActionResult {
  readonly ok: boolean
  readonly reason?:
    | 'listing_slots_full'
    | 'invalid_price_or_quantity'
    | 'insufficient_silver'
    | 'insufficient_materials'
    | 'item_bound_untradable'
    | 'item_not_in_bag'
    | 'listing_not_active'
    | 'cannot_buy_own_listing'
    | 'buyer_bag_full'
    | 'not_listing_owner'
    | 'mail_not_found_or_expired'
  readonly listing?: ConsignmentListing
  readonly mail?: MarketMailItem
  readonly creditedSilver?: number
}

export interface ConsignmentMarketPort {
  getMaxSlots(
    economySlice: ProfessionEconomySlice,
    sectSlice?: SectSlice,
    sectRegistry?: MartialSectRegistry,
    reputation?: number,
  ): number
  listActiveListings(economySlice: ProfessionEconomySlice, nowMs: number): readonly ConsignmentListing[]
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
  }): ConsignmentMarketActionResult
  buyListing(input: {
    readonly listingId: string
    readonly buyerId: string
    readonly nowMs: number
    readonly buyerEquipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
    readonly sellerEconomySlice?: ProfessionEconomySlice
  }): ConsignmentMarketActionResult
  cancelListing(input: {
    readonly listingId: string
    readonly sellerId: string
    readonly nowMs: number
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): ConsignmentMarketActionResult
  expireListings(economySlice: ProfessionEconomySlice, nowMs: number): number
  claimMail(input: {
    readonly mailId: string
    readonly nowMs: number
    readonly realmId: RealmId
    readonly equipmentSlice: EquipmentSlice
    readonly economySlice: ProfessionEconomySlice
  }): ConsignmentMarketActionResult
}
