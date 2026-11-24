// Tier 3 Random Jianghu Encounter Director (RQ-COM-01..05 & RQ-LEG-01..05).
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
  }
}

export function syncRandomEncounterWindow(slice: WuxiaContentSlice, nowMs: number): void {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const enc = slice.randomEncounters
  const day = getSafeUtcDayBucket(safeNow)
  if (enc.commonDayBucket !== day) {
    enc.commonDayBucket = day
    enc.commonClaimedToday = 0
  }
  if (enc.activeEncounter && safeNow >= enc.activeEncounter.expiresAtMs) {
    enc.activeEncounter = null
  }
}

export interface EncounterTriggerOutcome {
  readonly ok: boolean
  readonly reason?:
    | 'encounter_already_active'
    | 'encounter_zone_cooldown'
    | 'no_eligible_encounter'
  readonly encounterId?: string
  readonly tier?: 'random_common' | 'random_legendary'
  readonly expiresAtMs?: number
}

export function triggerOnlineRandomEncounter(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly nowMs: number
  readonly activitySource: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival'
  readonly roll01: () => number
  readonly ttlMs?: number
  readonly fortune?: number
}): EncounterTriggerOutcome {
  const { wuxiaSlice, nowMs, activitySource, roll01 } = input
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  syncRandomEncounterWindow(wuxiaSlice, safeNow)
  const enc = wuxiaSlice.randomEncounters

  if (enc.activeEncounter) return { ok: false, reason: 'encounter_already_active' }
  if (
    activitySource === 'zone_transition' &&
    enc.lastZoneRollCheckAtMs > 0 &&
    safeNow - enc.lastZoneRollCheckAtMs < ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS
  ) {
    return { ok: false, reason: 'encounter_zone_cooldown' }
  }
  enc.lastZoneRollCheckAtMs = safeNow
  const pityMult = computeFortunePveProfessionBonuses(input.fortune ?? 0).encounterPityMultiplier
  enc.legendaryPityScore = Math.min(200, Number((enc.legendaryPityScore + 15 * pityMult).toFixed(4)))

  const eligibleLegendary = WUXIA_QUEST_CATALOG.filter(
    (q) => q.tier === 'random_legendary' && !hasQuestReceipt(wuxiaSlice.questReceipts, q.questId),
  )
  const commonPool = WUXIA_QUEST_CATALOG.filter((q) => q.tier === 'random_common')
  const roll = Math.min(0.9999, Math.max(0, roll01()))

  const pickLegendary = eligibleLegendary.length > 0 && (enc.legendaryPityScore >= 100 || roll < 0.08)
  const ttl = Math.max(15 * 60_000, Math.min(30 * 60_000, input.ttlMs ?? RANDOM_ENCOUNTER_DEFAULT_TTL_MS))

  if (pickLegendary) {
    const picked = eligibleLegendary[Math.floor(roll * eligibleLegendary.length) % eligibleLegendary.length]!
    enc.lastLegendaryTriggerAtMs = safeNow
    enc.activeEncounter = {
      encounterId: picked.questId,
      tier: 'random_legendary',
      spawnedAtMs: safeNow,
      expiresAtMs: safeNow + ttl,
    }
    return { ok: true, encounterId: picked.questId, tier: 'random_legendary', expiresAtMs: safeNow + ttl }
  }

  if (enc.commonClaimedToday >= RANDOM_COMMON_DAILY_CAP || commonPool.length === 0) {
    return { ok: false, reason: 'no_eligible_encounter' }
  }
  const picked = commonPool[Math.floor(roll * commonPool.length) % commonPool.length]!
  enc.activeEncounter = {
    encounterId: picked.questId,
    tier: 'random_common',
    spawnedAtMs: safeNow,
    expiresAtMs: safeNow + ttl,
  }
  return { ok: true, encounterId: picked.questId, tier: 'random_common', expiresAtMs: safeNow + ttl }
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
