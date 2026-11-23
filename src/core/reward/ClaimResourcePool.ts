// Authoritative ClaimResourcePool (24h linear stamina refill, realm-scaled caps, 72h pending
// reward queue, 1x/2x/3x tiered claims on success only, zero completed gear drops).

import type {
  DungeonRewardSlice,
  OfferSourceKind,
  PendingBattleRewardOffer,
  PendingOfferRewards,
  RewardClaimTier,
} from '../contracts/dungeonReward'
import {
  CLAIM_OFFER_TTL_MS,
  MAX_PENDING_REWARD_OFFERS,
  pendingBattleRewardOfferSchema,
} from '../contracts/dungeonReward'
import type { EquipmentSlice } from '../contracts/equipment'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { WuxiaContentSlice } from '../contracts/wuxiaContent'
import { creditSilver } from '../economy/SilverLedger'
import { CLAIM_POOL_FULL_REFILL_SECONDS } from '../foundation/clock'
import type { RealmId } from '../foundation/realm'

export const FULL_REFILL_SECONDS = CLAIM_POOL_FULL_REFILL_SECONDS

const STAMINA_CAP_BY_REALM: Readonly<Record<RealmId, number>> = {
  postnatal: 480,
  innate: 600,
  grandmaster: 720,
  great_grandmaster: 840,
  martial_sovereign: 960,
  martial_monarch: 1_080,
}

export function getStaminaMaxForRealm(realmId: RealmId): number {
  return STAMINA_CAP_BY_REALM[realmId] ?? 480
}

export function refillClaimPool(
  playerSlice: PlayerSlice,
  nowMs: number,
  staminaMultiplier = 1,
): { readonly recovered: number; readonly staminaCurrent: number; readonly staminaMax: number } {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const cap = getStaminaMaxForRealm(playerSlice.realmId)
  playerSlice.staminaMax = cap

  const elapsedSec = Math.max(0, (safeNow - playerSlice.staminaLastRefillMs) / 1_000)
  const mult = Number.isFinite(staminaMultiplier) && staminaMultiplier > 0 ? staminaMultiplier : 1
  const rawGain = (cap * mult * Math.min(FULL_REFILL_SECONDS, elapsedSec)) / FULL_REFILL_SECONDS
  const space = Math.max(0, cap - playerSlice.staminaCurrent)
  const recovered = Number(Math.min(space, rawGain).toFixed(4))

  playerSlice.staminaCurrent = Number(Math.min(cap, playerSlice.staminaCurrent + recovered).toFixed(4))
  playerSlice.staminaLastRefillMs = safeNow
  return { recovered, staminaCurrent: playerSlice.staminaCurrent, staminaMax: cap }
}

export function pruneExpiredOffers(slice: DungeonRewardSlice, nowMs: number): number {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const before = slice.pendingOffers.length
  slice.pendingOffers = slice.pendingOffers.filter((offer) => safeNow < offer.expiresAtMs)
  return before - slice.pendingOffers.length
}

export function createPendingRewardOffer(input: {
  readonly slice: DungeonRewardSlice
  readonly sourceKind: OfferSourceKind
  readonly sourceId: string
  readonly titleKey: string
  readonly baseStaminaCost: number
  readonly zoneTierIndex: number
  readonly rewards: PendingOfferRewards
  readonly nowMs: number
}): PendingBattleRewardOffer {
  const { slice } = input
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  pruneExpiredOffers(slice, safeNow)
  slice.offerSeqCounter += 1

  const offer = pendingBattleRewardOfferSchema.parse({
    offerId: `offer_${safeNow}_${slice.offerSeqCounter}`,
    sourceKind: input.sourceKind,
    sourceId: input.sourceId,
    titleKey: input.titleKey,
    createdAtMs: safeNow,
    expiresAtMs: safeNow + CLAIM_OFFER_TTL_MS,
    baseStaminaCost: input.baseStaminaCost,
    zoneTierIndex: input.zoneTierIndex,
    rewards: structuredClone(input.rewards),
  })

  while (slice.pendingOffers.length >= MAX_PENDING_REWARD_OFFERS) {
    slice.pendingOffers.shift()
  }
  slice.pendingOffers.push(offer)
  return offer
}

export interface ClaimOfferResult {
  readonly ok: boolean
  readonly reason?:
    | 'offer_not_found'
    | 'offer_expired'
    | 'invalid_claim_tier'
    | 'insufficient_stamina'
  readonly staminaSpent?: number
  readonly silverCredited?: number
}

export function claimPendingRewardOffer(input: {
  readonly offerId: string
  readonly tier: RewardClaimTier
  readonly nowMs: number
  readonly playerSlice: PlayerSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly dungeonSlice: DungeonRewardSlice
  readonly wuxiaSlice?: WuxiaContentSlice
}): ClaimOfferResult {
  if (input.tier !== 1 && input.tier !== 2 && input.tier !== 3) {
    return { ok: false, reason: 'invalid_claim_tier' }
  }
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  refillClaimPool(input.playerSlice, safeNow)

  const idx = input.dungeonSlice.pendingOffers.findIndex((o) => o.offerId === input.offerId)
  if (idx < 0) return { ok: false, reason: 'offer_not_found' }
  const offer = input.dungeonSlice.pendingOffers[idx]!
  if (safeNow >= offer.expiresAtMs) {
    input.dungeonSlice.pendingOffers.splice(idx, 1)
    return { ok: false, reason: 'offer_expired' }
  }

  const staminaCost = offer.baseStaminaCost * input.tier
  if (input.playerSlice.staminaCurrent < staminaCost) {
    return { ok: false, reason: 'insufficient_stamina' }
  }

  input.playerSlice.staminaCurrent = Number((input.playerSlice.staminaCurrent - staminaCost).toFixed(4))
  input.dungeonSlice.pendingOffers.splice(idx, 1)

  let silverCredited = 0
  if (offer.rewards.silver > 0) {
    silverCredited = creditSilver(
      input.equipmentSlice,
      input.economySlice.silverLedger,
      offer.rewards.silver * input.tier,
      'combat',
      input.playerSlice.realmId,
      safeNow,
    ).credited
  }
  if (offer.rewards.combatExp > 0) {
    input.playerSlice.combatExp += offer.rewards.combatExp * input.tier
  }
  for (const [matId, qty] of Object.entries(offer.rewards.materials)) {
    input.equipmentSlice.materials[matId] =
      (input.equipmentSlice.materials[matId] ?? 0) + qty * input.tier
  }
  for (const gemId of offer.rewards.gemIds) {
    input.equipmentSlice.ownedGems[gemId] =
      (input.equipmentSlice.ownedGems[gemId] ?? 0) + input.tier
  }
  if (input.wuxiaSlice && offer.rewards.outfitTokens > 0) {
    input.wuxiaSlice.cosmeticGacha.outfitTokens += offer.rewards.outfitTokens * input.tier
  }

  return { ok: true, staminaSpent: staminaCost, silverCredited }
}

export function dismissPendingRewardOffer(
  dungeonSlice: DungeonRewardSlice,
  offerId: string,
): { readonly ok: boolean; readonly reason?: 'offer_not_found' } {
  const idx = dungeonSlice.pendingOffers.findIndex((o) => o.offerId === offerId)
  if (idx < 0) return { ok: false, reason: 'offer_not_found' }
  dungeonSlice.pendingOffers.splice(idx, 1)
  return { ok: true }
}
