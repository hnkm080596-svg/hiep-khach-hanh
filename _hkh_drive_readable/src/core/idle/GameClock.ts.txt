// Canonical UTC time bucket helpers, offline elapsed computation, and integer Chu Thien decomposition.

import {
  CHU_THIEN_MAJOR_SECONDS,
  CHU_THIEN_MINOR_SECONDS,
  CHU_THIEN_PERFECT_SECONDS,
  DEFAULT_MAX_OFFLINE_SECONDS,
} from '../foundation/clock'

const UTC_DAY_MS = 24 * 60 * 60 * 1000

export interface ChuThienBreakdown {
  readonly perfectCount: number
  readonly majorCount: number
  readonly minorCount: number
  readonly remainderSeconds: number
}

// Canonical UTC+0 day bucket used across daily resets, quests, and economic ledgers.
export function utcDayBucket(ms: number): number {
  if (!Number.isFinite(ms)) return 0
  return Math.floor(Math.max(0, ms) / UTC_DAY_MS)
}

// Monday 00:00 UTC+0 week bucket (week zero starts on 1970-01-05).
export function utcWeekBucket(ms: number): number {
  return Math.floor((utcDayBucket(ms) - 4) / 7)
}

// Computes offline seconds clamped to [0, maxOfflineSeconds] using explicit authorized timestamps.
export function calculateOfflineSeconds(
  lastSavedMs: number,
  nowMs: number,
  maxOfflineSeconds = DEFAULT_MAX_OFFLINE_SECONDS,
): number {
  if (!Number.isFinite(lastSavedMs) || !Number.isFinite(nowMs) || !Number.isFinite(maxOfflineSeconds)) {
    return 0
  }
  const safeNow = Math.max(lastSavedMs, nowMs)
  const elapsedSeconds = (safeNow - lastSavedMs) / 1000
  return Math.min(Math.max(0, elapsedSeconds), Math.max(0, maxOfflineSeconds))
}

// Decomposes integer seconds into Perfect (8h), Major (1h), Minor (60s), and remainder seconds.
export function decomposeChuThien(totalSeconds: number): ChuThienBreakdown {
  const whole = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0
  const perfectCount = Math.floor(whole / CHU_THIEN_PERFECT_SECONDS)
  const afterPerfect = whole % CHU_THIEN_PERFECT_SECONDS
  const majorCount = Math.floor(afterPerfect / CHU_THIEN_MAJOR_SECONDS)
  const afterMajor = afterPerfect % CHU_THIEN_MAJOR_SECONDS
  const minorCount = Math.floor(afterMajor / CHU_THIEN_MINOR_SECONDS)
  const remainderSeconds = afterMajor % CHU_THIEN_MINOR_SECONDS
  return {
    perfectCount,
    majorCount,
    minorCount,
    remainderSeconds,
  }
}
