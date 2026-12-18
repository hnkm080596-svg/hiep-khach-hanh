// Backend 1A Consignment Market factory routing runtime market contracts to LocalConsignmentMarket
// while keeping online P2P market RPC adapters locked until Firebase Cloud Functions launch.

import type { EquipmentItemInstance } from '@/core/contracts/equipment'
import {
  CONSIGNMENT_DEPOSIT_RATE,
  CONSIGNMENT_TAX_RATE,
  type ConsignmentListing,
  type MarketMailItem,
} from '@/core/contracts/professionEconomy'
import type { ConsignmentMarketPort } from '@/core/market/ConsignmentMarketPort'
import { LocalConsignmentMarket } from '@/core/market/LocalConsignmentMarket'
import { getOriginPassiveModifiers } from '@/data/character/originsCatalog'

const ONLINE_CONSIGNMENT_MIN_SLOTS = 3
const ONLINE_CONSIGNMENT_MAX_SLOTS = 8

export function resolveOnlineConsignmentMaxSlots(bonusConsignmentSlots?: number): number {
  const bonus =
    typeof bonusConsignmentSlots === 'number' && Number.isFinite(bonusConsignmentSlots)
      ? Math.max(0, Math.min(5, Math.trunc(bonusConsignmentSlots)))
      : 0
  return Math.max(
    ONLINE_CONSIGNMENT_MIN_SLOTS,
    Math.min(ONLINE_CONSIGNMENT_MAX_SLOTS, ONLINE_CONSIGNMENT_MIN_SLOTS + bonus),
  )
}

export function computeOnlineConsignmentDeposit(
  totalPriceSilver: number,
  originId?: string | null,
): { readonly depositSilver: number; readonly depositRateBps: number; readonly taxRate: number } {
  const safeTotal = Math.max(0, Math.trunc(Number.isFinite(totalPriceSilver) ? totalPriceSilver : 0))
  const mult = Math.max(0, getOriginPassiveModifiers(originId).consignmentDepositRateMultiplier)
  if (safeTotal <= 0 || mult <= 0) {
    return { depositSilver: 0, depositRateBps: 0, taxRate: CONSIGNMENT_TAX_RATE }
  }
  const depositSilver = Math.max(1, Math.ceil(safeTotal * CONSIGNMENT_DEPOSIT_RATE * mult))
  return {
    depositSilver,
    depositRateBps: Math.round(CONSIGNMENT_DEPOSIT_RATE * mult * 10_000),
    taxRate: CONSIGNMENT_TAX_RATE,
  }
}

export function hasActiveOnlineSession(): boolean {
  return false
}

export interface OnlinePlayerWalletSnapshot {
  readonly userId: string
  readonly marketSilver: number
  readonly pendingEscrowSilver: number
  readonly escrowExpiresAt: string | null
}

export interface CreateOnlineListingInput {
  readonly itemKind: 'material' | 'equipment'
  readonly materialId?: string
  readonly quantity: number
  readonly equipmentItem?: EquipmentItemInstance
  readonly unitPriceSilver: number
  readonly durationHours?: number
  readonly idempotencyKey: string
  readonly originId?: string | null
  readonly currentActiveOwnedCount?: number
  readonly maxSlots?: number
}

export interface OnlineSyncWalletResult {
  readonly ok: boolean
  readonly reason?: string
  readonly walletSilver?: number
  readonly dailyPveSyncedSilver?: number
  readonly pveSyncDayBucket?: number
}

export interface OnlineCreateListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly depositSilver?: number
  readonly expectedDepositSilver?: number
  readonly walletSilver?: number
}

export interface OnlinePurchaseListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly totalPriceSilver?: number
  readonly itemKind?: 'material' | 'equipment'
  readonly quantity?: number
  readonly itemPayload?: Readonly<Record<string, unknown>>
  readonly walletSilver?: number
}

export interface OnlineClaimMailResult {
  readonly ok: boolean
  readonly reason?: string
  readonly mailId?: string
  readonly kind?: 'sale_proceeds' | 'expired_return' | 'purchased_item'
  readonly creditedSilver?: number
  readonly itemPayload?: Readonly<Record<string, unknown>> | null
  readonly walletSilver?: number
}

export interface OnlineCancelListingResult {
  readonly ok: boolean
  readonly reason?: string
  readonly listingId?: string
  readonly forfeitedDepositSilver?: number
  readonly walletSilver?: number
}

export interface OnlineConsignmentServicePort {
  syncUnifiedWallet?(input: {
    readonly localSilver: number
    readonly idempotencyKey: string
    readonly allowDownwardSync?: boolean
  }): Promise<OnlineSyncWalletResult>
  listActiveListings(): Promise<{ readonly ok: boolean; readonly listings: readonly ConsignmentListing[]; readonly reason?: string }>
  listUnclaimedMail(): Promise<{ readonly ok: boolean; readonly mail: readonly MarketMailItem[]; readonly reason?: string }>
  fetchPlayerWallet(): Promise<{ readonly ok: boolean; readonly wallet: OnlinePlayerWalletSnapshot | null; readonly reason?: string }>
  createListing(input: CreateOnlineListingInput): Promise<OnlineCreateListingResult>
  purchaseListing(input: { readonly listingId: string; readonly idempotencyKey: string }): Promise<OnlinePurchaseListingResult>
  claimMarketMail(input: { readonly mailId: string; readonly idempotencyKey: string }): Promise<OnlineClaimMailResult>
  cancelListing(input: { readonly listingId: string; readonly idempotencyKey: string }): Promise<OnlineCancelListingResult>
}

class LocalDisabledOnlineConsignmentService implements OnlineConsignmentServicePort {
  async syncUnifiedWallet(): Promise<OnlineSyncWalletResult> {
    return { ok: false, reason: 'online_market_coming_soon' }
  }
  async listActiveListings(): Promise<{ readonly ok: boolean; readonly listings: readonly ConsignmentListing[]; readonly reason?: string }> {
    return { ok: true, listings: [] }
  }
  async listUnclaimedMail(): Promise<{ readonly ok: boolean; readonly mail: readonly MarketMailItem[]; readonly reason?: string }> {
    return { ok: true, mail: [] }
  }
  async fetchPlayerWallet(): Promise<{ readonly ok: boolean; readonly wallet: OnlinePlayerWalletSnapshot | null; readonly reason?: string }> {
    return { ok: true, wallet: null }
  }
  async createListing(_input: CreateOnlineListingInput): Promise<OnlineCreateListingResult> {
    return { ok: false, reason: 'online_market_coming_soon' }
  }
  async purchaseListing(_input: { readonly listingId: string; readonly idempotencyKey: string }): Promise<OnlinePurchaseListingResult> {
    return { ok: false, reason: 'online_market_coming_soon' }
  }
  async claimMarketMail(_input: { readonly mailId: string; readonly idempotencyKey: string }): Promise<OnlineClaimMailResult> {
    return { ok: false, reason: 'online_market_coming_soon' }
  }
  async cancelListing(_input: { readonly listingId: string; readonly idempotencyKey: string }): Promise<OnlineCancelListingResult> {
    return { ok: false, reason: 'online_market_coming_soon' }
  }
}

export function createLocalConsignmentMarketPort(): ConsignmentMarketPort {
  return new LocalConsignmentMarket()
}

export function createOnlineConsignmentService(): OnlineConsignmentServicePort {
  return new LocalDisabledOnlineConsignmentService()
}
