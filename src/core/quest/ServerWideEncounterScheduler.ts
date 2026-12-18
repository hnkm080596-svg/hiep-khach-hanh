// Deterministic server-wide UTC encounter scheduler (120-180m intervals, 2m rumor + 12m active window).
// Guarantees fair per-player claims in targetZoneId without kill-steal races in online_hub or solo.

import { WUXIA_QUEST_CATALOG, WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import type {
  QuestReceiptEntry,
  ServerWideEncounterPhase,
  ServerWideEncounterSnapshot,
} from '../contracts/wuxiaContent'
import type { WorldPoint } from '../foundation/spatial25d'
import { resolveScheduledEncounterWorldPoint } from '../world/WorldScheduleSystem'
import { hasQuestReceipt, recordQuestReceipt } from './ProgressReceiptLedger'
import { applyWuxiaRewards, type RewardApplicationContext } from './WuxiaRewardApplier'

export const SERVER_ENCOUNTER_MIN_GAP_MS = 120 * 60_000
export const SERVER_ENCOUNTER_MAX_GAP_MS = 180 * 60_000
export const SERVER_ENCOUNTER_RUMOR_MS = 2 * 60_000
export const SERVER_ENCOUNTER_ACTIVE_MS = 12 * 60_000
export const SERVER_ENCOUNTER_BASE_SLOT_MS = 150 * 60_000
const SERVER_JITTER_SPAN_MS = 30 * 60_000
const MAX_STORED_SERVER_WINDOWS = 64

const SERVER_WIDE_ENCOUNTER_ZONE_IDS: readonly string[] = [
  'zone_starter_courtyard',
  'town_gia_hung',
  'road_so_cap_giang_nam',
  'sect_tung_son_thieu_lam',
  'sect_vo_dang',
  'town_lac_duong',
  'road_hiem_dia_tay_nam',
  'town_hac_thuy',
]

function hashSlotUnit01(slotIndex: number, salt: number): number {
  let x = (slotIndex * 374_761_393 + salt * 668_265_263) >>> 0
  x = ((x ^ (x >>> 13)) * 1_274_126_177) >>> 0
  x = (x ^ (x >>> 16)) >>> 0
  return (x % 100_000) / 100_000
}

function buildSlotBounds(slotIndex: number): {
  readonly rumorStartsAtMs: number
  readonly activeStartsAtMs: number
  readonly expiresAtMs: number
} {
  // Deterministic 0..30m jitter per 150m slot keeps consecutive starts cleanly spaced in [120m..180m].
  const jitterMs = Math.floor(hashSlotUnit01(slotIndex, 11) * SERVER_JITTER_SPAN_MS)
  const rumorStartsAtMs = slotIndex * SERVER_ENCOUNTER_BASE_SLOT_MS + jitterMs
  const activeStartsAtMs = rumorStartsAtMs + SERVER_ENCOUNTER_RUMOR_MS
  const expiresAtMs = activeStartsAtMs + SERVER_ENCOUNTER_ACTIVE_MS
  return { rumorStartsAtMs, activeStartsAtMs, expiresAtMs }
}

function resolveSlotPayload(
  slotIndex: number,
  claimedWindowIds: readonly string[],
  questReceipts: Readonly<Record<string, QuestReceiptEntry>>,
): Omit<ServerWideEncounterSnapshot, 'phase' | 'rumorStartsAtMs' | 'activeStartsAtMs' | 'expiresAtMs'> {
  const zoneIdx = Math.floor(hashSlotUnit01(slotIndex, 23) * SERVER_WIDE_ENCOUNTER_ZONE_IDS.length)
  const targetZoneId = SERVER_WIDE_ENCOUNTER_ZONE_IDS[zoneIdx] ?? 'town_gia_hung'

  const slotPrefix = `sw_${slotIndex}_`
  const claimedForSlot = claimedWindowIds.find((id) => id.startsWith(slotPrefix))
  if (claimedForSlot) {
    const claimedEncounterId = claimedForSlot.slice(slotPrefix.length)
    const claimedDef = WUXIA_QUESTS_BY_ID.get(claimedEncounterId)
    const claimedTier: 'random_common' | 'random_legendary' =
      claimedDef?.tier === 'random_legendary' ? 'random_legendary' : 'random_common'
    return {
      windowId: claimedForSlot,
      encounterId: claimedEncounterId,
      tier: claimedTier,
      targetZoneId,
      claimedByPlayer: true,
    }
  }

  const eligibleLegendary = WUXIA_QUEST_CATALOG.filter(
    (q) => q.tier === 'random_legendary' && !hasQuestReceipt(questReceipts, q.questId),
  )
  const commonPool = WUXIA_QUEST_CATALOG.filter((q) => q.tier === 'random_common')

  const isLegendaryRoll = eligibleLegendary.length > 0 && hashSlotUnit01(slotIndex, 37) < 0.18
  const pool = isLegendaryRoll ? eligibleLegendary : commonPool
  const pickIdx = pool.length > 0 ? Math.floor(hashSlotUnit01(slotIndex, 53) * pool.length) % pool.length : 0
  const chosen = pool[pickIdx] ?? WUXIA_QUEST_CATALOG[0]
  const tier: 'random_common' | 'random_legendary' =
    chosen?.tier === 'random_legendary' ? 'random_legendary' : 'random_common'
  const encounterId = chosen?.questId ?? 'RQ-COM-01'
  const windowId = `sw_${slotIndex}_${encounterId}`

  return {
    windowId,
    encounterId,
    tier,
    targetZoneId,
    claimedByPlayer: false,
  }
}

/**
 * Evaluate the UTC server-wide random encounter state at `nowMs`.
 * Returns `phase: 'active'` during the 12m anomaly window, `'rumor'` during the 2m warning, or `'idle'` for the next scheduled slot.
 */
export function evaluateServerWideEncounterSchedule(
  nowMs: number,
  claimedServerWindowIds: readonly string[],
  questReceipts: Readonly<Record<string, QuestReceiptEntry>>,
): ServerWideEncounterSnapshot {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const baseSlot = Math.floor(safeNow / SERVER_ENCOUNTER_BASE_SLOT_MS)
  const curBounds = buildSlotBounds(baseSlot)

  const targetSlot = safeNow >= curBounds.expiresAtMs ? baseSlot + 1 : baseSlot
  const bounds = targetSlot === baseSlot ? curBounds : buildSlotBounds(targetSlot)

  let phase: ServerWideEncounterPhase = 'idle'
  if (safeNow >= bounds.activeStartsAtMs && safeNow < bounds.expiresAtMs) {
    phase = 'active'
  } else if (safeNow >= bounds.rumorStartsAtMs && safeNow < bounds.activeStartsAtMs) {
    phase = 'rumor'
  }

  const payload = resolveSlotPayload(targetSlot, claimedServerWindowIds, questReceipts)
  return {
    ...payload,
    phase,
    rumorStartsAtMs: bounds.rumorStartsAtMs,
    activeStartsAtMs: bounds.activeStartsAtMs,
    expiresAtMs: bounds.expiresAtMs,
  }
}

/**
 * Claim the current server-wide encounter for an individual player inside `targetZoneId` during the active window.
 */
export function claimServerWideEncounter(input: {
  readonly currentZoneId: string
  readonly rewardCtx: RewardApplicationContext
}): { readonly ok: boolean; readonly reason?: string; readonly encounterId?: string; readonly windowId?: string } {
  const { currentZoneId, rewardCtx } = input
  const { wuxiaSlice, nowMs } = rewardCtx
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const encState = wuxiaSlice.randomEncounters

  const snap = evaluateServerWideEncounterSchedule(
    safeNow,
    encState.claimedServerWindowIds,
    wuxiaSlice.questReceipts,
  )
  if (snap.phase !== 'active') return { ok: false, reason: 'server_encounter_not_active' }
  if (snap.claimedByPlayer) return { ok: false, reason: 'server_encounter_already_claimed' }
  if (currentZoneId !== snap.targetZoneId) return { ok: false, reason: 'server_encounter_wrong_zone' }

  const def = WUXIA_QUESTS_BY_ID.get(snap.encounterId)
  if (!def) return { ok: false, reason: 'unknown_encounter' }

  if (snap.tier === 'random_legendary' && !recordQuestReceipt(wuxiaSlice.questReceipts, def.questId, safeNow)) {
    return { ok: false, reason: 'encounter_already_claimed' }
  }
  if (snap.tier === 'random_common') {
    encState.lifetimeCommonClaimedCount =
      Math.max(encState.lifetimeCommonClaimedCount ?? 0, encState.commonClaimedToday) + 1
  }

  applyWuxiaRewards(def.rewards, rewardCtx)
  encState.claimedServerWindowIds.push(snap.windowId)
  if (encState.claimedServerWindowIds.length > MAX_STORED_SERVER_WINDOWS) {
    encState.claimedServerWindowIds.splice(0, encState.claimedServerWindowIds.length - MAX_STORED_SERVER_WINDOWS)
  }
  return { ok: true, encounterId: def.questId, windowId: snap.windowId }
}

export function resolveServerWideEncounterWorldPoint(
  encounterId: string,
  targetZoneId: string,
  zoneSafeSpawn?: WorldPoint,
): { readonly zoneId: string; readonly position: WorldPoint } | null {
  return resolveScheduledEncounterWorldPoint(encounterId, targetZoneId, zoneSafeSpawn)
}
