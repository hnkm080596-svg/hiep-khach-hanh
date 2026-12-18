// UTC+0 daily and Monday-anchored weekly quest reset schedule via GameClock/TimeAuthority.

import type { RecurringScheduleState, WuxiaQuestTier } from '../contracts/wuxiaContent'
import { utcDayBucket, utcWeekBucket } from '../idle/GameClock'

export function getSafeUtcDayBucket(nowMs: number): number {
  const safeMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return Math.max(0, utcDayBucket(safeMs))
}

function getSafeUtcWeekBucket(nowMs: number): number {
  const safeMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return Math.max(0, utcWeekBucket(safeMs))
}

export function createDefaultRecurringSchedule(nowMs = 0): RecurringScheduleState {
  return {
    dailyBucket: getSafeUtcDayBucket(nowMs),
    claimedDailyIds: [],
    dailyActivityPoints: 0,
    claimedDailyChestThresholds: [],
    weeklyBucket: getSafeUtcWeekBucket(nowMs),
    claimedWeeklyIds: [],
  }
}

export function syncRecurringSchedule(schedule: RecurringScheduleState, nowMs: number): void {
  const day = getSafeUtcDayBucket(nowMs)
  if (day > schedule.dailyBucket) {
    schedule.dailyBucket = day
    schedule.claimedDailyIds = []
    schedule.dailyActivityPoints = 0
    schedule.claimedDailyChestThresholds = []
  }
  const week = getSafeUtcWeekBucket(nowMs)
  if (week > schedule.weeklyBucket) {
    schedule.weeklyBucket = week
    schedule.claimedWeeklyIds = []
  }
}

export function isRecurringQuestClaimed(
  schedule: RecurringScheduleState,
  questId: string,
  tier: Extract<WuxiaQuestTier, 'recurring_daily' | 'recurring_weekly'>,
  nowMs: number,
): boolean {
  syncRecurringSchedule(schedule, nowMs)
  return tier === 'recurring_daily'
    ? schedule.claimedDailyIds.includes(questId)
    : schedule.claimedWeeklyIds.includes(questId)
}

export function markRecurringQuestClaimed(
  schedule: RecurringScheduleState,
  questId: string,
  tier: Extract<WuxiaQuestTier, 'recurring_daily' | 'recurring_weekly'>,
  nowMs: number,
): void {
  syncRecurringSchedule(schedule, nowMs)
  if (tier === 'recurring_daily') {
    if (!schedule.claimedDailyIds.includes(questId)) {
      schedule.claimedDailyIds.push(questId)
      schedule.lifetimeDailyClaimedCount = Math.max(
        schedule.lifetimeDailyClaimedCount ?? 0,
        schedule.claimedDailyIds.length - 1,
      ) + 1
    }
  } else if (!schedule.claimedWeeklyIds.includes(questId)) {
    schedule.claimedWeeklyIds.push(questId)
    schedule.lifetimeWeeklyClaimedCount = Math.max(
      schedule.lifetimeWeeklyClaimedCount ?? 0,
      schedule.claimedWeeklyIds.length - 1,
    ) + 1
  }
}
