// Authoritative ClaimResourcePool (24h linear stamina refill, self-GenGu scaled caps, 72h pending
// reward queue, 1x/2x/3x tiered claims on success only, zero completed gear drops).

import type {
  DungeonDef,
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
import {
  GOLDEN_WORLD_BOSSES_BY_ID,
  WUXIA_DUNGEONS_BY_ID,
} from '../../data/dungeons/wuxiaDungeonsCatalog'
type DungeonRareDropSpec = NonNullable<DungeonDef['rareDrops']>[number]
import { creditSilver, previewSilverCredit } from '../economy/SilverLedger'
import { computeCombatStaminaMaxFromSelfGenGu } from '../economy/ResourcePoolsV3'
import { creditMaterialWithStorageGuard } from '../equipment/InventoryBagCatalog'
import { CLAIM_POOL_FULL_REFILL_SECONDS } from '../foundation/clock'

export const FULL_REFILL_SECONDS = CLAIM_POOL_FULL_REFILL_SECONDS

export function getStaminaMaxFromSelfGenGu(selfGenGu: number): number {
  return computeCombatStaminaMaxFromSelfGenGu(selfGenGu)
}

export function refillClaimPool(
  playerSlice: PlayerSlice,
  nowMs: number,
  staminaMultiplier = 1,
  selfGenGu?: number,
): { readonly recovered: number; readonly staminaCurrent: number; readonly staminaMax: number } {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const cap =
    typeof selfGenGu === 'number' && Number.isFinite(selfGenGu)
      ? computeCombatStaminaMaxFromSelfGenGu(selfGenGu)
      : Math.max(480, Math.min(840, Math.round(playerSlice.staminaMax || 480)))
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

export function isRewardQueueFull(slice: DungeonRewardSlice, nowMs: number): boolean {
  return slice.pendingOffers.filter((offer) => nowMs < offer.expiresAtMs).length >= MAX_PENDING_REWARD_OFFERS
}

export function createPendingRewardOffer(input: {
  readonly slice: DungeonRewardSlice
  readonly sourceKind: OfferSourceKind
  readonly sourceId: string
  readonly titleKey: string
  readonly baseStaminaCost: number
  readonly zoneTierIndex: number
  readonly rewards: PendingOfferRewards
  readonly rareRollPending?: boolean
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
    ...(input.rareRollPending ? { rareRollPending: true } : {}),
  })

  // Preserve earned offers, including a boss cleared while the queue is full.
  slice.pendingOffers.push(offer)
  return offer
}

export interface ClaimOfferResult {
  readonly ok: boolean
  readonly reason?:
    | 'offer_not_found'
    | 'offer_expired'
    | 'silver_escrow_full'
    | 'invalid_claim_tier'
    | 'insufficient_stamina'
  readonly staminaSpent?: number
  readonly silverCredited?: number
  readonly silverEscrowed?: number
  readonly escrowReleased?: number
}

export interface CombatStaminaPoolPort {
  readonly combatStamina: number
  readonly combatStaminaMax: number
  readonly lastRefillAtMs: number
  readonly spend: (amount: number) => boolean
}

function syncAndDebitClaimStamina(
  playerSlice: PlayerSlice,
  staminaCost: number,
  poolPort: CombatStaminaPoolPort | undefined,
): boolean {
  if (poolPort) {
    if (poolPort.combatStamina + 1e-6 < staminaCost || !poolPort.spend(staminaCost)) {
      return false
    }
    playerSlice.staminaCurrent = Number(Math.max(0, poolPort.combatStamina - staminaCost).toFixed(4))
    return true
  }
  if (playerSlice.staminaCurrent < staminaCost) return false
  playerSlice.staminaCurrent = Number((playerSlice.staminaCurrent - staminaCost).toFixed(4))
  return true
}

function resolveFortuneMultiplier(bonusRate: number | undefined): number {
  const safe = typeof bonusRate === 'number' && Number.isFinite(bonusRate) ? bonusRate : 0
  return 1 + Math.max(0, Math.min(1, safe))
}

function resolveOfferRareDrops(offer: PendingBattleRewardOffer): {
  readonly baseMaterials: Readonly<Record<string, number>>
  readonly rareDrops: readonly DungeonRareDropSpec[]
} {
  if (offer.sourceKind === 'dungeon') {
    const d = WUXIA_DUNGEONS_BY_ID.get(offer.sourceId)
    return { baseMaterials: d?.rewards.materials ?? offer.rewards.materials, rareDrops: d?.rareDrops ?? [] }
  }
  if (offer.sourceKind === 'golden_world_boss') {
    const b = GOLDEN_WORLD_BOSSES_BY_ID.get(offer.sourceId)
    return { baseMaterials: b?.rewards.materials ?? offer.rewards.materials, rareDrops: b?.rareDrops ?? [] }
  }
  return { baseMaterials: offer.rewards.materials, rareDrops: [] }
}

function rollIndependentRareDropsForClaim(
  rareDrops: readonly DungeonRareDropSpec[],
  extraRolls: number,
  rng: () => number,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (let t = 0; t < extraRolls; t += 1) {
    for (const drop of rareDrops) {
      const raw = rng()
      const unit = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.5
      if (unit >= drop.chance) continue
      const span = Math.max(1, drop.maxQty - drop.minQty + 1)
      const qRaw = rng()
      const qUnit = Number.isFinite(qRaw) ? Math.max(0, Math.min(0.999999, qRaw)) : 0
      const qty = drop.minQty + Math.floor(qUnit * span)
      out[drop.materialId] = (out[drop.materialId] ?? 0) + qty
    }
  }
  return out
}

interface ClaimInput {
  readonly offerId: string
  readonly tier: RewardClaimTier
  readonly nowMs: number
  readonly playerSlice: PlayerSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly dungeonSlice: DungeonRewardSlice
  readonly wuxiaSlice?: WuxiaContentSlice
  readonly poolPort?: CombatStaminaPoolPort
  readonly fortuneYieldBonusRate?: number
  readonly selfLucCanSum?: number
  readonly rng?: () => number
}

function hasSilverRoom(input: ClaimInput, amount: number, now: number): boolean {
  if (amount <= 0) return true
  return previewSilverCredit(input.equipmentSlice, input.economySlice.silverLedger, amount,
    'combat', input.selfLucCanSum ?? 0, now).cappedRemainder === 0
}

export function claimPendingRewardOffer(input: ClaimInput): ClaimOfferResult {
  if (![1, 2, 3].includes(input.tier)) {
    return { ok: false, reason: 'invalid_claim_tier' }
  }
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  if (input.poolPort) {
    input.playerSlice.staminaMax = input.poolPort.combatStaminaMax
    input.playerSlice.staminaCurrent = Number(Math.max(0, input.poolPort.combatStamina).toFixed(4))
    input.playerSlice.staminaLastRefillMs = input.poolPort.lastRefillAtMs
  } else {
    refillClaimPool(input.playerSlice, safeNow)
  }

  const idx = input.dungeonSlice.pendingOffers.findIndex((o) => o.offerId === input.offerId)
  if (idx < 0) return { ok: false, reason: 'offer_not_found' }
  const offer = input.dungeonSlice.pendingOffers[idx]!
  if (safeNow >= offer.expiresAtMs) {
    input.dungeonSlice.pendingOffers.splice(idx, 1)
    return { ok: false, reason: 'offer_expired' }
  }

  const fortuneMult = resolveFortuneMultiplier(input.fortuneYieldBonusRate)
  const silver = Math.round(offer.rewards.silver * input.tier * fortuneMult)
  const ledger = input.economySlice.silverLedger
  if (!hasSilverRoom(input, silver, safeNow)) {
    return { ok: false, reason: 'silver_escrow_full' }
  }
  const staminaCost = offer.baseStaminaCost * input.tier
  if (!syncAndDebitClaimStamina(input.playerSlice, staminaCost, input.poolPort)) {
    return { ok: false, reason: 'insufficient_stamina' }
  }
  input.dungeonSlice.pendingOffers.splice(idx, 1)

  const receipt = silver > 0
    ? creditSilver(input.equipmentSlice, ledger, silver, 'combat', input.selfLucCanSum ?? 0, safeNow)
    : null
  const escrowReleased = receipt?.escrowReleased ?? 0
  const silverCredited = (receipt?.credited ?? 0) - escrowReleased
  if (offer.rewards.combatExp > 0) {
    input.playerSlice.combatExp += offer.rewards.combatExp * input.tier
  }
  const { baseMaterials, rareDrops } = resolveOfferRareDrops(offer)
  for (const [matId, qty] of Object.entries(offer.rewards.materials)) {
    const baseQty = baseMaterials[matId] ?? 0
    const rarePart = Math.max(0, qty - baseQty)
    const totalCredited = baseQty * input.tier + rarePart
    if (totalCredited <= 0) continue
    creditMaterialWithStorageGuard(
      input.equipmentSlice,
      matId,
      Math.max(1, Math.round(totalCredited * fortuneMult)),
      { economySlice: input.economySlice, nowMs: safeNow },
    )
  }
  const rolledRare = rollIndependentRareDropsForClaim(
    rareDrops,
    Math.max(0, input.tier - (offer.rareRollPending ? 0 : 1)),
    input.rng ?? Math.random,
  )
  for (const [matId, qty] of Object.entries(rolledRare)) {
    creditMaterialWithStorageGuard(
      input.equipmentSlice,
      matId,
      Math.max(1, Math.round(qty * fortuneMult)),
      { economySlice: input.economySlice, nowMs: safeNow },
    )
  }
  if (input.wuxiaSlice && offer.rewards.outfitTokens > 0) {
    input.wuxiaSlice.cosmeticGacha.outfitTokens += offer.rewards.outfitTokens * input.tier
  }

  return { ok: true, staminaSpent: staminaCost, silverCredited, escrowReleased, silverEscrowed: receipt?.escrowedAmount ?? 0 }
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
