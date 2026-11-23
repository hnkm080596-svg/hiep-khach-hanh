// Authoritative UTC+0 Silver Ledger (Ch. #14).
// General PvE/convoy earnings obey realm daily cap; 'market_sale' & 'market_refund' bypass cap cleanly.

import type { EquipmentSlice } from '../contracts/equipment'
import {
  GENERAL_SILVER_DAILY_CAP_BY_REALM,
  type SilverCreditSource,
  type SilverLedgerState,
} from '../contracts/professionEconomy'
import type { RealmId } from '../foundation/realm'

const MS_PER_UTC_DAY = 86_400_000

export function getUtcDayBucket(nowMs: number): number {
  const safeMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return Math.floor(safeMs / MS_PER_UTC_DAY)
}

export function createDefaultSilverLedger(nowMs = 0): SilverLedgerState {
  return {
    utcDayBucket: getUtcDayBucket(nowMs),
    dailyGeneralEarned: 0,
    lifetimeMarketEarned: 0,
    lifetimeGeneralEarned: 0,
  }
}

export function syncLedgerDayBucket(ledger: SilverLedgerState, nowMs: number): number {
  const bucket = getUtcDayBucket(nowMs)
  if (ledger.utcDayBucket !== bucket) {
    ledger.utcDayBucket = bucket
    ledger.dailyGeneralEarned = 0
  }
  return bucket
}

export interface SilverCreditOutcome {
  readonly credited: number
  readonly cappedRemainder: number
  readonly dailyUsed: number
  readonly dailyCap: number
  readonly utcDayBucket: number
  readonly bypassedDailyCap: boolean
}

export function creditSilver(
  equipmentSlice: EquipmentSlice,
  ledger: SilverLedgerState,
  rawAmount: number,
  source: SilverCreditSource,
  realmId: RealmId,
  nowMs: number,
): SilverCreditOutcome {
  const utcDayBucket = syncLedgerDayBucket(ledger, nowMs)
  const safeAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount) : 0
  const dailyCap = GENERAL_SILVER_DAILY_CAP_BY_REALM[realmId]

  if (source === 'market_sale' || source === 'market_refund') {
    equipmentSlice.silver += safeAmount
    if (source === 'market_sale') {
      ledger.lifetimeMarketEarned += safeAmount
    }
    return {
      credited: safeAmount,
      cappedRemainder: 0,
      dailyUsed: ledger.dailyGeneralEarned,
      dailyCap,
      utcDayBucket,
      bypassedDailyCap: true,
    }
  }

  const headroom = Math.max(0, dailyCap - ledger.dailyGeneralEarned)
  const credited = Math.min(safeAmount, headroom)
  const cappedRemainder = Math.max(0, safeAmount - credited)
  equipmentSlice.silver += credited
  ledger.dailyGeneralEarned += credited
  ledger.lifetimeGeneralEarned += credited

  return {
    credited,
    cappedRemainder,
    dailyUsed: ledger.dailyGeneralEarned,
    dailyCap,
    utcDayBucket,
    bypassedDailyCap: false,
  }
}
