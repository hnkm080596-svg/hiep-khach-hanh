// Non-Wu-Xing Fu Yuan progression domain helpers for Wave 6A Ky Ngo.
// Enables players preserving wuXing < 10 to reliably reach fuYuan >= 40 for #9 Thai Huyen Kinh
// via daily Dang Huong / Phong Sinh (+2 fuYuan/day, 0 wuXing) and altruistic encounter choices.

import type { KyNgoPlayerSlice } from './KyNgoContracts'

const DAILY_KARMA_FU_YUAN_CAP = 2
const DAILY_KARMA_FU_YUAN_STEP = 2
const MAX_FU_YUAN_CAP = 100
const MS_PER_UTC_DAY = 86_400_000

export interface DailyKarmaPracticeResult {
  readonly ok: boolean
  readonly fuYuanDelta: number
  readonly wuXingDelta: 0
  readonly remainingToday: number
  readonly dayBucket: number
  readonly reason?: 'daily_cap_reached' | 'fu_yuan_already_maxed'
}

function computeUtcDayBucket(nowMs: number): number {
  const safe = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : 0
  return Math.floor(safe / MS_PER_UTC_DAY)
}

export function getRemainingDailyKarmaFuYuan(slice: Readonly<KyNgoPlayerSlice>, nowMs: number): number {
  const bucket = computeUtcDayBucket(nowMs)
  if (slice.dailyFuYuanGained.dayBucket !== bucket) {
    return DAILY_KARMA_FU_YUAN_CAP
  }
  return Math.max(0, DAILY_KARMA_FU_YUAN_CAP - slice.dailyFuYuanGained.amount)
}

// Performs daily Dang Huong (incense offering) / Phong Sinh (life release) karma practice.
// Strictly grants +2 Fu Yuan per UTC day with 0 Wu Xing gain so low-Wu-Xing builds stay pure.
export function performDailyKarmaPractice(
  slice: KyNgoPlayerSlice,
  currentFuYuan: number,
  nowMs: number,
): DailyKarmaPracticeResult {
  const dayBucket = computeUtcDayBucket(nowMs)
  if (slice.dailyFuYuanGained.dayBucket !== dayBucket) {
    slice.dailyFuYuanGained = { dayBucket, amount: 0 }
  }
  const remaining = Math.max(0, DAILY_KARMA_FU_YUAN_CAP - slice.dailyFuYuanGained.amount)
  if (remaining <= 0) {
    return {
      ok: false,
      fuYuanDelta: 0,
      wuXingDelta: 0,
      remainingToday: 0,
      dayBucket,
      reason: 'daily_cap_reached',
    }
  }
  const safeFuYuan = Number.isFinite(currentFuYuan) ? Math.max(0, currentFuYuan) : 0
  const headroom = Math.max(0, MAX_FU_YUAN_CAP - safeFuYuan)
  if (headroom <= 0) {
    return {
      ok: false,
      fuYuanDelta: 0,
      wuXingDelta: 0,
      remainingToday: remaining,
      dayBucket,
      reason: 'fu_yuan_already_maxed',
    }
  }
  const granted = Math.min(DAILY_KARMA_FU_YUAN_STEP, remaining, headroom)
  slice.dailyFuYuanGained = {
    dayBucket,
    amount: slice.dailyFuYuanGained.amount + granted,
  }
  return {
    ok: true,
    fuYuanDelta: granted,
    wuXingDelta: 0,
    remainingToday: Math.max(0, DAILY_KARMA_FU_YUAN_CAP - slice.dailyFuYuanGained.amount),
    dayBucket,
  }
}

export function computeAltruisticEncounterFuYuanAward(
  baseDelta: number,
  currentFuYuan: number,
): { readonly fuYuanDelta: number; readonly wuXingDelta: 0 } {
  const safeBase = Number.isFinite(baseDelta) ? Math.max(0, Math.floor(baseDelta)) : 0
  const safeCurrent = Number.isFinite(currentFuYuan) ? Math.max(0, currentFuYuan) : 0
  const headroom = Math.max(0, MAX_FU_YUAN_CAP - safeCurrent)
  return {
    fuYuanDelta: Math.min(safeBase, headroom),
    wuXingDelta: 0,
  }
}
