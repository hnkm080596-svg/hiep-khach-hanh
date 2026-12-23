// Authoritative UTC+0 Silver Ledger (Ch. #14, v3.1.1).
// General PvE/convoy/dissolve earnings obey organic Luc Can daily cap with 14-day expiring FIFO escrow batches;
// 'market_sale' & 'market_refund' bypass daily PvE cap cleanly.

import type { EquipmentSlice } from '../contracts/equipment'
import {
  computeDailySilverCapFromLucCanSum,
  ISLAND_FISHING_DAILY_SILVER_SUBCAP_RATIO,
  type SilverCreditSource,
  type SilverLedgerState,
} from '../contracts/professionEconomy'
import { utcDayBucket } from '../idle/GameClock'

const MS_PER_UTC_DAY = 86_400_000
const MAX_ESCROW_DAYS_MULTIPLIER = 5
export const SILVER_ESCROW_TTL_MS = 14 * MS_PER_UTC_DAY

export function getUtcDayBucket(nowMs: number): number {
  const safeMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return Math.max(0, utcDayBucket(safeMs))
}

export function createDefaultSilverLedger(nowMs = 0): SilverLedgerState {
  return {
    utcDayBucket: getUtcDayBucket(nowMs),
    dailyGeneralEarned: 0,
    dailyFishingEarned: 0,
    lifetimeMarketEarned: 0,
    lifetimeGeneralEarned: 0,
    pendingEscrowSilver: 0,
    escrowBatches: [],
  }
}

export function syncLedgerDayBucket(ledger: SilverLedgerState, nowMs: number): number {
  const bucket = getUtcDayBucket(nowMs)
  // Monotonic forward-only rollover prevents local clock rollback reset exploits.
  if (bucket > ledger.utcDayBucket) {
    ledger.utcDayBucket = bucket
    ledger.dailyGeneralEarned = 0
    ledger.dailyFishingEarned = 0
  }
  return ledger.utcDayBucket
}

export interface CreditSilverOptions {
  readonly bypassDailyCap?: boolean
  readonly fishingSale?: boolean
}

export interface SilverCreditOutcome {
  readonly credited: number
  readonly cappedRemainder: number
  readonly escrowedAmount: number
  readonly escrowReleased: number
  readonly escrowExpired: number
  readonly dailyUsed: number
  readonly dailyCap: number
  readonly utcDayBucket: number
  readonly bypassedDailyCap: boolean
}

function hydrateAndPruneEscrowBatches(
  ledger: SilverLedgerState,
  safeNow: number,
): { readonly batches: { amount: number; createdAtMs: number }[]; readonly expiredAmount: number } {
  const rawBatches = ledger.escrowBatches
    ? ledger.escrowBatches.map((b) => ({ amount: b.amount, createdAtMs: b.createdAtMs }))
    : (ledger.pendingEscrowSilver ?? 0) > 0
      ? [{ amount: Math.round(ledger.pendingEscrowSilver ?? 0), createdAtMs: safeNow }]
      : []

  const live: { amount: number; createdAtMs: number }[] = []
  let expiredAmount = 0
  for (const batch of rawBatches) {
    if (batch.amount <= 0) continue
    if (safeNow - batch.createdAtMs >= SILVER_ESCROW_TTL_MS) {
      expiredAmount += batch.amount
    } else {
      live.push(batch)
    }
  }
  return { batches: live, expiredAmount }
}

function releaseEscrowFifo(
  batches: { amount: number; createdAtMs: number }[],
  maxRelease: number,
): number {
  let remaining = Math.max(0, Math.floor(maxRelease))
  let released = 0
  while (batches.length > 0 && remaining > 0) {
    const head = batches[0]!
    const take = Math.min(head.amount, remaining)
    head.amount -= take
    remaining -= take
    released += take
    if (head.amount <= 0) batches.shift()
  }
  return released
}

export interface SilverEscrowReleaseOutcome {
  readonly escrowReleased: number
  readonly escrowExpired: number
  readonly dailyUsed: number
  readonly dailyCap: number
  readonly utcDayBucket: number
  readonly batches: { amount: number; createdAtMs: number }[]
}

export function settlePendingSilverEscrow(
  equipmentSlice: EquipmentSlice,
  ledger: SilverLedgerState,
  selfLucCanSum: number,
  nowMs: number,
): SilverEscrowReleaseOutcome {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const utcDayBucket = syncLedgerDayBucket(ledger, safeNow)
  const dailyCap = computeDailySilverCapFromLucCanSum(selfLucCanSum)
  const { batches, expiredAmount } = hydrateAndPruneEscrowBatches(ledger, safeNow)
  const initialHeadroom = Math.max(0, dailyCap - ledger.dailyGeneralEarned)
  const escrowReleased = releaseEscrowFifo(batches, initialHeadroom)
  if (escrowReleased > 0) {
    equipmentSlice.silver += escrowReleased
    ledger.dailyGeneralEarned += escrowReleased
    ledger.lifetimeGeneralEarned += escrowReleased
  }
  ledger.escrowBatches = batches
  ledger.pendingEscrowSilver = batches.reduce((sum, b) => sum + b.amount, 0)
  return {
    escrowReleased,
    escrowExpired: expiredAmount,
    dailyUsed: ledger.dailyGeneralEarned,
    dailyCap,
    utcDayBucket,
    batches,
  }
}

export function creditSilver(
  equipmentSlice: EquipmentSlice,
  ledger: SilverLedgerState,
  rawAmount: number,
  source: SilverCreditSource,
  selfLucCanSum: number,
  nowMs: number,
  options?: CreditSilverOptions,
): SilverCreditOutcome {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const utcDayBucket = syncLedgerDayBucket(ledger, safeNow)
  const safeAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0
  const dailyCap = computeDailySilverCapFromLucCanSum(selfLucCanSum)

  if (source === 'market_sale' || source === 'market_refund' || options?.bypassDailyCap) {
    equipmentSlice.silver += safeAmount
    if (source === 'market_sale') {
      ledger.lifetimeMarketEarned += safeAmount
    } else if (options?.bypassDailyCap) {
      ledger.lifetimeGeneralEarned += safeAmount
    }
    return {
      credited: safeAmount,
      cappedRemainder: 0,
      escrowedAmount: 0,
      escrowReleased: 0,
      escrowExpired: 0,
      dailyUsed: ledger.dailyGeneralEarned,
      dailyCap,
      utcDayBucket,
      bypassedDailyCap: true,
    }
  }

  // Prune expired (> 14 days) FIFO batches, then release oldest valid batches up to daily headroom first.
  const { batches, escrowReleased, escrowExpired: expiredAmount } = settlePendingSilverEscrow(
    equipmentSlice,
    ledger,
    selfLucCanSum,
    safeNow,
  )

  if (options?.fishingSale) {
    const fishingDailyCap = Math.floor(dailyCap * ISLAND_FISHING_DAILY_SILVER_SUBCAP_RATIO)
    const currentFishing = Math.max(0, ledger.dailyFishingEarned ?? 0)
    const fishingRemaining = Math.max(0, fishingDailyCap - currentFishing)
    const generalRemaining = Math.max(0, dailyCap - ledger.dailyGeneralEarned)
    const allowed = Math.min(safeAmount, fishingRemaining, generalRemaining)
    const cappedRemainder = Math.max(0, safeAmount - allowed)
    equipmentSlice.silver += allowed
    ledger.dailyFishingEarned = currentFishing + allowed
    ledger.dailyGeneralEarned += allowed
    ledger.lifetimeGeneralEarned += allowed
    return {
      credited: allowed + escrowReleased,
      cappedRemainder,
      escrowedAmount: 0,
      escrowReleased,
      escrowExpired: expiredAmount,
      dailyUsed: ledger.dailyGeneralEarned,
      dailyCap,
      utcDayBucket,
      bypassedDailyCap: false,
    }
  }

  const remainingHeadroom = Math.max(0, dailyCap - ledger.dailyGeneralEarned)
  const credited = Math.min(safeAmount, remainingHeadroom)
  const overflow = Math.max(0, safeAmount - credited)
  const currentEscrowTotal = batches.reduce((sum, b) => sum + b.amount, 0)
  const maxEscrow = dailyCap * MAX_ESCROW_DAYS_MULTIPLIER
  const escrowSpace = Math.max(0, maxEscrow - currentEscrowTotal)
  const escrowedAmount = Math.min(overflow, escrowSpace)
  const cappedRemainder = Math.max(0, overflow - escrowedAmount)

  if (escrowedAmount > 0) {
    batches.push({ amount: escrowedAmount, createdAtMs: safeNow })
  }
  ledger.escrowBatches = batches
  ledger.pendingEscrowSilver = currentEscrowTotal + escrowedAmount
  equipmentSlice.silver += credited
  ledger.dailyGeneralEarned += credited
  ledger.lifetimeGeneralEarned += credited

  return {
    credited: credited + escrowReleased,
    cappedRemainder,
    escrowedAmount,
    escrowReleased,
    escrowExpired: expiredAmount,
    dailyUsed: ledger.dailyGeneralEarned,
    dailyCap,
    utcDayBucket,
    bypassedDailyCap: false,
  }
}
