// Tier 3 Random Jianghu Encounter Director (RQ-COM-01..05 & RQ-LEG-01..05).

import type { ShichenId } from '../world/WorldClock'
import {
  isScheduledEncounterSpotMatch,
  resolveEffectiveScheduleState,
  SCHEDULED_ENCOUNTER_BY_ID,
} from '../world/WorldScheduleSystem'
// Enforces daily common cap (2/UTC day), hidden legendary pity, 20m session expiry
// returning dismissed/expired encounters to pool, and zone-hop anti-exploit cooldown.

import { WUXIA_QUEST_CATALOG, WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import {
  RANDOM_COMMON_DAILY_CAP,
  RANDOM_ENCOUNTER_DEFAULT_TTL_MS,
  ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS,
  type RandomEncounterPersistedState,
  type WuxiaContentSlice,
} from '../contracts/wuxiaContent'
import { hasQuestReceipt, recordQuestReceipt } from './ProgressReceiptLedger'
import { getSafeUtcDayBucket } from './RecurringSchedule'
import { applyWuxiaRewards, type RewardApplicationContext } from './WuxiaRewardApplier'
import { computeFortunePveProfessionBonuses } from '../stats/JianghuProfile'

export function createDefaultRandomEncounterState(nowMs = 0): RandomEncounterPersistedState {
  return {
    commonDayBucket: getSafeUtcDayBucket(nowMs),
    commonClaimedToday: 0,
    lastZoneRollCheckAtMs: 0,
    legendaryPityScore: 0,
    lastLegendaryTriggerAtMs: 0,
    activeEncounter: null,
    claimedServerWindowIds: [],
  }
}

const LEGENDARY_TRIGGER_COOLDOWN_MS = 2 * 60 * 60_000
const ONLINE_RANDOM_ENCOUNTER_TRIGGER_CHANCE = 0.25

export function syncRandomEncounterWindow(slice: WuxiaContentSlice, nowMs: number): void {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const enc = slice.randomEncounters
  const day = getSafeUtcDayBucket(safeNow)
  // Monotonic forward-only rollover prevents local clock rollback reset exploits.
  if (day > enc.commonDayBucket) {
    enc.commonDayBucket = day
    enc.commonClaimedToday = 0
  }
  if (enc.activeEncounter && safeNow >= enc.activeEncounter.expiresAtMs) {
    enc.activeEncounter = null
  }
}

export type OnlineEncounterFailReason =
  | 'encounter_already_active'
  | 'encounter_zone_cooldown'
  | 'no_eligible_encounter'
  | 'encounter_roll_missed'

export interface EncounterTriggerOutcome {
  readonly ok: boolean
  readonly reason?: OnlineEncounterFailReason
  readonly encounterId?: string
  readonly tier?: 'random_common' | 'random_legendary'
  readonly expiresAtMs?: number
}

function checkOnlineRollCooldownAndAccumulatePity(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly safeNow: number
  readonly activitySource: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival'
  readonly fortune: number
  readonly mingJiLegendaryPityBonus: number
}): { readonly blockedReason?: OnlineEncounterFailReason; readonly eligibleLegendary: typeof WUXIA_QUEST_CATALOG } {
  const enc = input.wuxiaSlice.randomEncounters
  if (enc.activeEncounter) {
    return { blockedReason: 'encounter_already_active', eligibleLegendary: [] }
  }
  const requiresRollCooldown =
    input.activitySource === 'zone_transition' || input.activitySource === 'combat_or_profession'
  if (
    requiresRollCooldown &&
    enc.lastZoneRollCheckAtMs > 0 &&
    input.safeNow - enc.lastZoneRollCheckAtMs < ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS
  ) {
    return { blockedReason: 'encounter_zone_cooldown', eligibleLegendary: [] }
  }
  const prevRollCheckAtMs = enc.lastZoneRollCheckAtMs
  // Monotonic watermark prevents local clock rollback from bypassing cooldown checks.
  enc.lastZoneRollCheckAtMs = Math.max(enc.lastZoneRollCheckAtMs, input.safeNow)

  const eligibleLegendary = WUXIA_QUEST_CATALOG.filter(
    (q) => q.tier === 'random_legendary' && !hasQuestReceipt(input.wuxiaSlice.questReceipts, q.questId),
  )
  const pityEligible =
    eligibleLegendary.length > 0 &&
    (prevRollCheckAtMs === 0 || input.safeNow - prevRollCheckAtMs >= ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS)
  if (pityEligible) {
    const fortuneMult = computeFortunePveProfessionBonuses(input.fortune).encounterPityMultiplier
    const mingJiBonus = Math.max(0, Math.min(0.1, Number.isFinite(input.mingJiLegendaryPityBonus) ? input.mingJiLegendaryPityBonus : 0))
    const pityMult = fortuneMult * (1 + mingJiBonus)
    enc.legendaryPityScore = Math.min(200, Number((enc.legendaryPityScore + 15 * pityMult).toFixed(4)))
  }
  return { eligibleLegendary }
}

function commitOnlineSpawn(
  enc: WuxiaContentSlice['randomEncounters'],
  questId: string,
  tier: 'random_common' | 'random_legendary',
  currentZoneId: string | undefined,
  safeNow: number,
  ttl: number,
): EncounterTriggerOutcome {
  const spotZoneId = SCHEDULED_ENCOUNTER_BY_ID.get(questId)?.zoneId ?? currentZoneId
  enc.activeEncounter = {
    encounterId: questId,
    tier,
    ...(spotZoneId ? { zoneId: spotZoneId } : {}),
    spawnedAtMs: safeNow,
    expiresAtMs: safeNow + ttl,
  }
  return { ok: true, encounterId: questId, tier, expiresAtMs: safeNow + ttl }
}

export function triggerOnlineRandomEncounter(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly nowMs: number
  readonly activitySource: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival'
  readonly currentZoneId?: string
  readonly roll01: () => number
  readonly ttlMs?: number
  readonly fortune?: number
  readonly mingJiLegendaryPityBonus?: number
}): EncounterTriggerOutcome {
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  syncRandomEncounterWindow(input.wuxiaSlice, safeNow)
  const enc = input.wuxiaSlice.randomEncounters

  const pre = checkOnlineRollCooldownAndAccumulatePity({
    wuxiaSlice: input.wuxiaSlice,
    safeNow,
    activitySource: input.activitySource,
    fortune: input.fortune ?? 0,
    mingJiLegendaryPityBonus: input.mingJiLegendaryPityBonus ?? 0,
  })
  if (pre.blockedReason) return { ok: false, reason: pre.blockedReason }

  const rawRoll = input.roll01()
  const roll = Number.isFinite(rawRoll) ? Math.min(0.9999, Math.max(0, rawRoll)) : 0.5
  const ttl = Math.max(15 * 60_000, Math.min(30 * 60_000, input.ttlMs ?? RANDOM_ENCOUNTER_DEFAULT_TTL_MS))
  const legendaryOffCooldown =
    enc.lastLegendaryTriggerAtMs === 0 || safeNow - enc.lastLegendaryTriggerAtMs >= LEGENDARY_TRIGGER_COOLDOWN_MS
  const pickLegendary =
    pre.eligibleLegendary.length > 0 && legendaryOffCooldown && (enc.legendaryPityScore >= 100 || roll < 0.08)

  if (pickLegendary) {
    const selection01 = (roll * 997.13) % 1
    const picked = pre.eligibleLegendary[Math.floor(selection01 * pre.eligibleLegendary.length) % pre.eligibleLegendary.length]!
    // Consume pity immediately on spawn to prevent dismiss-and-reroll cherry-picking of RQ-LEG-*.
    enc.legendaryPityScore = 0
    enc.lastLegendaryTriggerAtMs = safeNow
    return commitOnlineSpawn(enc, picked.questId, 'random_legendary', input.currentZoneId, safeNow, ttl)
  }

  // Genuine random trigger chance prevents 100% common encounter popups on boot travel or first action.
  if (roll >= ONLINE_RANDOM_ENCOUNTER_TRIGGER_CHANCE) {
    return { ok: false, reason: 'encounter_roll_missed' }
  }
  const commonPool = WUXIA_QUEST_CATALOG.filter((q) => q.tier === 'random_common')
  if (enc.commonClaimedToday >= RANDOM_COMMON_DAILY_CAP || commonPool.length === 0) {
    return { ok: false, reason: 'no_eligible_encounter' }
  }
  const selection01 = (roll * 997.13) % 1
  const picked = commonPool[Math.floor(selection01 * commonPool.length) % commonPool.length]!
  return commitOnlineSpawn(enc, picked.questId, 'random_common', input.currentZoneId, safeNow, ttl)
}

export function resolveActiveRandomEncounter(input: {
  readonly action: 'claim' | 'dismiss'
  readonly rewardCtx: RewardApplicationContext
}): { readonly ok: boolean; readonly reason?: string; readonly encounterId?: string } {
  const { action, rewardCtx } = input
  const { wuxiaSlice, nowMs } = rewardCtx
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  syncRandomEncounterWindow(wuxiaSlice, safeNow)
  const active = wuxiaSlice.randomEncounters.activeEncounter
  if (!active) return { ok: false, reason: 'no_active_encounter' }

  if (action === 'dismiss') {
    wuxiaSlice.randomEncounters.activeEncounter = null
    return { ok: true, encounterId: active.encounterId }
  }

  const def = WUXIA_QUESTS_BY_ID.get(active.encounterId)
  if (!def) {
    wuxiaSlice.randomEncounters.activeEncounter = null
    return { ok: false, reason: 'unknown_encounter' }
  }

  if (active.tier === 'random_common') {
    if (wuxiaSlice.randomEncounters.commonClaimedToday >= RANDOM_COMMON_DAILY_CAP) {
      wuxiaSlice.randomEncounters.activeEncounter = null
      return { ok: false, reason: 'common_encounter_daily_cap' }
    }
    wuxiaSlice.randomEncounters.commonClaimedToday += 1
    wuxiaSlice.randomEncounters.lifetimeCommonClaimedCount =
      Math.max(
        wuxiaSlice.randomEncounters.lifetimeCommonClaimedCount ?? 0,
        wuxiaSlice.randomEncounters.commonClaimedToday - 1,
      ) + 1
  } else {
    if (!recordQuestReceipt(wuxiaSlice.questReceipts, def.questId, safeNow)) {
      wuxiaSlice.randomEncounters.activeEncounter = null
      return { ok: false, reason: 'encounter_already_claimed' }
    }
    wuxiaSlice.randomEncounters.legendaryPityScore = 0
  }

  applyWuxiaRewards(def.rewards, rewardCtx)
  wuxiaSlice.randomEncounters.activeEncounter = null
  return { ok: true, encounterId: def.questId }
}

export function triggerScheduledRandomEncounter(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly encounterId: string
  readonly zoneId: string
  readonly worldTimeOfDay01?: number
  readonly shichenId?: ShichenId
  readonly timeOfDayOverride?: 'auto' | 'dawn' | 'noon' | 'dusk' | 'night'
  readonly activeWeather?: string
  readonly nowMs: number
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly encounterId?: string
  readonly tier?: 'random_common' | 'random_legendary'
  readonly expiresAtMs?: number
} {
  const { wuxiaSlice, encounterId, zoneId, nowMs } = input
  const safeNow = Math.max(0, Math.floor(nowMs))
  syncRandomEncounterWindow(wuxiaSlice, safeNow)
  const enc = wuxiaSlice.randomEncounters
  if (enc.activeEncounter) return { ok: false, reason: 'encounter_already_active' }

  const spot = SCHEDULED_ENCOUNTER_BY_ID.get(encounterId)
  const def = WUXIA_QUESTS_BY_ID.get(encounterId)
  if (!spot || !def) return { ok: false, reason: 'encounter_not_found' }

  const scheduleState = resolveEffectiveScheduleState({
    worldTimeOfDay01: input.worldTimeOfDay01,
    timeOfDayOverride: input.timeOfDayOverride,
    activeWeather: input.activeWeather,
  })
  const matchesSpot = input.shichenId
    ? spot.zoneId === zoneId &&
      spot.validShichenIds.includes(input.shichenId) &&
      (!spot.validWeathers?.length || spot.validWeathers.includes(input.activeWeather ?? 'clear'))
    : isScheduledEncounterSpotMatch(spot, zoneId, scheduleState)
  if (!matchesSpot) {
    return { ok: false, reason: 'encounter_schedule_mismatch' }
  }

  if (spot.tier === 'legendary' && hasQuestReceipt(wuxiaSlice.questReceipts, encounterId)) {
    return { ok: false, reason: 'encounter_already_claimed' }
  }
  if (spot.tier === 'common' && enc.commonClaimedToday >= 2) {
    return { ok: false, reason: 'daily_encounter_cap_reached' }
  }

  const tier = spot.tier === 'legendary' ? 'random_legendary' : 'random_common'
  const expiresAtMs = safeNow + 3 * 60_000
  enc.activeEncounter = {
    encounterId,
    tier,
    zoneId: spot.zoneId,
    spawnedAtMs: safeNow,
    expiresAtMs,
  }
  return { ok: true, encounterId, tier, expiresAtMs }
}
