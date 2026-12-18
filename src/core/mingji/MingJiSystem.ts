// Standalone 13 Ming Ji Silent Telemetry System ("Nhat Sinh Nhat Tu", v3.2 Law 5).
// Handles automatic telemetry crystallization (100 pts), self-NeiLi slot unlocks (1+0 -> 1+1 -> 1+2),
// and weekly swap cooldown with strictly ZERO combat/craft/offline/pity bonuses.

import { z } from 'zod'
import { utcWeekBucket } from '../idle/GameClock'
import type { StatContribution } from '../kernel/GameModule'
import { createZeroPianxiang } from '../pianxiang/pianxiang'
import {
  MING_JI_BY_ID,
  MING_JI_UNLOCK_THRESHOLD,
  MING_JI_WORD_IDS,
  type MingJiWordId,
} from './MingJiCatalog'

export const MING_JI_SWAP_INCENSE_FEE_SILVER = 200

const ZERO_MING_JI_UTILITY_BONUSES: Readonly<Record<string, number>> = Object.freeze({
  offlineInsightRate: 0,
  craftQualityBonus: 0,
  weaponWeiLiPct: 0,
  wineDurationBonus: 0,
  foodMoodBonus: 0,
  songBuffBonus: 0,
  homesteadGrowTimeReduction: 0,
  npcAffinityBonus: 0,
  reputationBonus: 0,
  pveEscortSilverBonus: 0,
  outOfCombatMoveSpeed: 0,
  legendaryPityRateBonus: 0,
})

const mingJiWordIdSchema = z.enum(MING_JI_WORD_IDS)

export const mingJiPersistedStateSchema = z
  .object({
    telemetryCountersByWord: z.record(mingJiWordIdSchema, z.number().finite().min(0)),
    unlockedWordIds: z.array(mingJiWordIdSchema),
    mainMingJiId: mingJiWordIdSchema.nullable(),
    subMingJiIds: z.array(mingJiWordIdSchema).max(2),
    lastSwapWeekBucket: z.number().int().min(-1),
  })
  .strict()

export type MingJiPersistedState = z.infer<typeof mingJiPersistedStateSchema>

export function createInitialMingJiState(): MingJiPersistedState {
  const counters = {} as Record<MingJiWordId, number>
  for (const id of MING_JI_WORD_IDS) counters[id] = 0
  return {
    telemetryCountersByWord: counters,
    unlockedWordIds: [],
    mainMingJiId: null,
    subMingJiIds: [],
    lastSwapWeekBucket: -1,
  }
}

const MING_JI_SUB0_NEI_LI = 80
const MING_JI_SUB1_NEI_LI = 150

export function getMaxSubMingJiSlots(selfCultivatedNeiLi: number): number {
  const safeNeiLi = Number.isFinite(selfCultivatedNeiLi) ? selfCultivatedNeiLi : 0
  if (safeNeiLi >= MING_JI_SUB1_NEI_LI) return 2
  if (safeNeiLi >= MING_JI_SUB0_NEI_LI) return 1
  return 0
}

export function recordMingJiTelemetry(
  state: MingJiPersistedState,
  wordId: MingJiWordId,
  delta: number,
): { readonly newlyUnlocked: boolean; readonly autoInscribedMain: boolean; readonly total: number } {
  const safeDelta = Number.isFinite(delta) && delta > 0 ? delta : 0
  const next = Number(((state.telemetryCountersByWord[wordId] ?? 0) + safeDelta).toFixed(4))
  state.telemetryCountersByWord[wordId] = next

  let newlyUnlocked = false
  let autoInscribedMain = false
  if (next >= MING_JI_UNLOCK_THRESHOLD && !state.unlockedWordIds.includes(wordId)) {
    state.unlockedWordIds.push(wordId)
    newlyUnlocked = true
    if (state.mainMingJiId === null) {
      state.mainMingJiId = wordId
      autoInscribedMain = true
    }
  }
  return { newlyUnlocked, autoInscribedMain, total: next }
}

interface MingJiInscribeInput {
  readonly state: MingJiPersistedState
  readonly targetSlot: 'main' | 'sub0' | 'sub1'
  readonly wordId: MingJiWordId
  readonly selfCultivatedNeiLi: number
  readonly nowMs: number
  readonly availableSilver?: number
  readonly inCombat?: boolean
}

interface MingJiInscribeResult {
  readonly ok: boolean
  readonly reason?: string
  readonly silverFeePaid: number
}

function resolveCurrentSlotWord(state: MingJiPersistedState, targetSlot: 'main' | 'sub0' | 'sub1'): MingJiWordId | null {
  if (targetSlot === 'main') return state.mainMingJiId
  return state.subMingJiIds[targetSlot === 'sub0' ? 0 : 1] ?? null
}

function writeSlotWord(state: MingJiPersistedState, targetSlot: 'main' | 'sub0' | 'sub1', wordId: MingJiWordId): void {
  if (targetSlot === 'main') {
    state.mainMingJiId = wordId
    return
  }
  const idx = targetSlot === 'sub0' ? 0 : 1
  if (idx === 0) {
    state.subMingJiIds[0] = wordId
    return
  }
  if (state.subMingJiIds.length === 0) {
    state.subMingJiIds[0] = wordId
    return
  }
  state.subMingJiIds[1] = wordId
}

export function inscribeOrSwapMingJi(input: MingJiInscribeInput): MingJiInscribeResult {
  const { state, targetSlot, wordId, selfCultivatedNeiLi, nowMs } = input
  if (input.inCombat) return { ok: false, reason: 'cannot_swap_mingji_in_combat', silverFeePaid: 0 }
  if (!MING_JI_BY_ID.has(wordId) || !state.unlockedWordIds.includes(wordId)) {
    return { ok: false, reason: 'word_not_unlocked', silverFeePaid: 0 }
  }

  const maxSubs = getMaxSubMingJiSlots(selfCultivatedNeiLi)
  if (targetSlot === 'sub0' && maxSubs < 1) return { ok: false, reason: 'sub_slot_locked_for_neili', silverFeePaid: 0 }
  if (targetSlot === 'sub1' && maxSubs < 2) return { ok: false, reason: 'sub_slot_locked_for_neili', silverFeePaid: 0 }
  if (targetSlot === 'sub1' && state.subMingJiIds.length === 0) {
    return { ok: false, reason: 'inscribe_sub0_first', silverFeePaid: 0 }
  }

  const activeWords = [state.mainMingJiId, ...state.subMingJiIds].filter(Boolean)
  const existingInSlot = resolveCurrentSlotWord(state, targetSlot)
  if (existingInSlot === wordId) return { ok: false, reason: 'word_already_in_slot', silverFeePaid: 0 }
  if (activeWords.includes(wordId)) return { ok: false, reason: 'word_already_inscribed_other_slot', silverFeePaid: 0 }

  // Filling an empty slot is free; replacing an already-inscribed word obeys 1-week cooldown + Silver fee.
  const isReplacement = existingInSlot !== null
  let silverFeePaid = 0
  if (isReplacement) {
    const currentWeek = utcWeekBucket(nowMs)
    if (state.lastSwapWeekBucket >= 0 && currentWeek <= state.lastSwapWeekBucket) {
      return { ok: false, reason: 'weekly_swap_cooldown_active', silverFeePaid: 0 }
    }
    // Never default missing Silver to fee: require explicit sufficient Silver balance.
    const availableSilver =
      typeof input.availableSilver === 'number' && Number.isFinite(input.availableSilver)
        ? Math.max(0, input.availableSilver)
        : 0
    if (availableSilver < MING_JI_SWAP_INCENSE_FEE_SILVER) {
      return { ok: false, reason: 'insufficient_silver_for_swap', silverFeePaid: 0 }
    }
    silverFeePaid = MING_JI_SWAP_INCENSE_FEE_SILVER
    state.lastSwapWeekBucket = currentWeek
  }

  writeSlotWord(state, targetSlot, wordId)
  return { ok: true, silverFeePaid }
}

/** v3.2 Law 5: 13 Ming Ji is strictly 100% silent telemetry (zero utility/craft/offline/pity bonuses). */
export function resolveMingJiUtilityBonuses(
  _state: MingJiPersistedState,
  _unused?: unknown,
): Readonly<Record<string, number>> {
  return { ...ZERO_MING_JI_UTILITY_BONUSES }
}

/** v3.2 Law 5: 13 Ming Ji contributes strictly zero Layer-6 combat stats or Pianxiang. */
export function buildMingJiLayer6Contribution(
  _state: MingJiPersistedState,
  _unused?: unknown,
): StatContribution {
  return { sourceId: 'mingji_layer6', layer: 6, flatStats: {}, pctStats: {}, pianXiang: createZeroPianxiang() }
}
