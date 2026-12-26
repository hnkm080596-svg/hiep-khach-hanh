// Three Independent 24h Resource Pools & Tra Dao Chuyen Khi (Decision 4A, Ch. #01 Sec 2).
// Pool 1: activityEnergy (360 max, 24h) - Homestead 3D + 6 Six Arts + PvE Escort.
// Pool 2: cultivationSpirit (240 max, 24h) - Duong Thanh + Nhan Du 59 NPCs.
// Pool 3: combatStamina (480..840 max, 24h) - Map/Boss/Dungeon chests (1x..3x).
// Tra Dao Chuyen Khi: -20% fee, <= 30%/day cap on BOTH outflow & inflow, zero >100% overflow.

import { z } from 'zod'
import { CLAIM_POOL_FULL_REFILL_SECONDS } from '../foundation/clock'
import { utcDayBucket } from '../idle/GameClock'

export const BASE_COMBAT_STAMINA_MAX = 480
const MAX_BONUS_COMBAT_STAMINA = 360

export function computeCombatStaminaMaxFromSelfGenGu(selfGenGu: number): number {
  const safeGenGu = Number.isFinite(selfGenGu) ? selfGenGu : 0
  return BASE_COMBAT_STAMINA_MAX + Math.floor(Math.min(MAX_BONUS_COMBAT_STAMINA, Math.max(0, safeGenGu - 10) * 1.5))
}

export const RESOURCE_POOL_KEYS = ['activityEnergy', 'cultivationSpirit', 'combatStamina'] as const
export type ResourcePoolKey = (typeof RESOURCE_POOL_KEYS)[number]

const FIXED_ACTIVITY_ENERGY_MAX = 360
const FIXED_CULTIVATION_SPIRIT_MAX = 240
const MAX_POSSIBLE_COMBAT_STAMINA = 1_080
export const TRA_DAO_CONVERSION_FEE_RATE = 0.2
export const TRA_DAO_DAILY_CAP_PCT = 0.3

const dailyPoolPctMapSchema = z
  .object({
    activityEnergy: z.number().finite().min(0).max(TRA_DAO_DAILY_CAP_PCT),
    cultivationSpirit: z.number().finite().min(0).max(TRA_DAO_DAILY_CAP_PCT),
    combatStamina: z.number().finite().min(0).max(TRA_DAO_DAILY_CAP_PCT),
  })
  .strict()

export const resourcePoolsV3StateSchema = z
  .object({
    activityEnergy: z.number().finite().min(0).max(FIXED_ACTIVITY_ENERGY_MAX),
    cultivationSpirit: z.number().finite().min(0).max(FIXED_CULTIVATION_SPIRIT_MAX),
    combatStamina: z.number().finite().min(0).max(MAX_POSSIBLE_COMBAT_STAMINA),
    lastRefillAtMs: z.number().finite().min(0),
    exchangeDayBucket: z.number().int().min(0),
    dailyConvertedOutByPool: dailyPoolPctMapSchema,
    dailyConvertedInByPool: dailyPoolPctMapSchema,
  })
  .strict()

export type ResourcePoolsV3State = z.infer<typeof resourcePoolsV3StateSchema>

export function getResourcePoolMax(poolKey: ResourcePoolKey, selfGenGu = 0): number {
  if (poolKey === 'activityEnergy') return FIXED_ACTIVITY_ENERGY_MAX
  if (poolKey === 'cultivationSpirit') return FIXED_CULTIVATION_SPIRIT_MAX
  return computeCombatStaminaMaxFromSelfGenGu(selfGenGu)
}

export function createInitialResourcePoolsState(nowMs = 0, selfGenGu = 0): ResourcePoolsV3State {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  return {
    activityEnergy: FIXED_ACTIVITY_ENERGY_MAX,
    cultivationSpirit: FIXED_CULTIVATION_SPIRIT_MAX,
    combatStamina: computeCombatStaminaMaxFromSelfGenGu(selfGenGu),
    lastRefillAtMs: safeNow,
    exchangeDayBucket: utcDayBucket(safeNow),
    dailyConvertedOutByPool: { activityEnergy: 0, cultivationSpirit: 0, combatStamina: 0 },
    dailyConvertedInByPool: { activityEnergy: 0, cultivationSpirit: 0, combatStamina: 0 },
  }
}

function syncExchangeDayBucket(state: ResourcePoolsV3State, nowMs: number): void {
  const day = utcDayBucket(nowMs)
  // Monotonic forward-only rollover prevents local clock rollback reset exploits.
  if (day > state.exchangeDayBucket) {
    state.exchangeDayBucket = day
    state.dailyConvertedOutByPool = { activityEnergy: 0, cultivationSpirit: 0, combatStamina: 0 }
    state.dailyConvertedInByPool = { activityEnergy: 0, cultivationSpirit: 0, combatStamina: 0 }
  }
}

// Independent linear 24h refill for all 3 pools (strictly separate from Chu Thien accrual rules!).
// Returns true when any pool value or daily bucket changed (used by GameKernel 1Hz epoch guard).
export function refillResourcePools(
  state: ResourcePoolsV3State,
  elapsedSeconds: number,
  selfGenGu: number,
  nowMs: number,
): boolean {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : state.lastRefillAtMs
  const prevBucket = state.exchangeDayBucket
  syncExchangeDayBucket(state, safeNow)
  let changed = state.exchangeDayBucket !== prevBucket
  const clampedSec = Math.max(0, Math.min(CLAIM_POOL_FULL_REFILL_SECONDS, Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0))
  if (clampedSec > 0) {
    const ratio = clampedSec / CLAIM_POOL_FULL_REFILL_SECONDS
    for (const key of RESOURCE_POOL_KEYS) {
      const cap = getResourcePoolMax(key, selfGenGu)
      const gained = cap * ratio
      const current = Number.isFinite(state[key]) ? Math.max(0, state[key]) : 0
      const next = Math.min(cap, Number((current + gained).toFixed(6)))
      if (next !== current) changed = true
      state[key] = next
    }
  }
  const anyPoolBelowCap = RESOURCE_POOL_KEYS.some((key) => {
    const cap = getResourcePoolMax(key, selfGenGu)
    return (Number.isFinite(state[key]) ? state[key] : 0) < cap - 1e-6
  })
  if (safeNow > state.lastRefillAtMs && (changed || anyPoolBelowCap || state.lastRefillAtMs <= 0)) {
    if (state.lastRefillAtMs <= 0) changed = true
    state.lastRefillAtMs = safeNow
  }
  return changed
}

export function spendResourcePool(
  state: ResourcePoolsV3State,
  poolKey: ResourcePoolKey,
  amount: number,
): { readonly ok: boolean; readonly reason?: string; readonly remaining: number } {
  const safeCost = Number.isFinite(amount) && amount > 0 ? amount : 0
  if (safeCost <= 0) return { ok: true, remaining: state[poolKey] }
  if (state[poolKey] + 1e-6 < safeCost) {
    return { ok: false, reason: 'insufficient_pool_resource', remaining: state[poolKey] }
  }
  state[poolKey] = Math.max(0, Number((state[poolKey] - safeCost).toFixed(4)))
  return { ok: true, remaining: state[poolKey] }
}

interface TraDaoConversionResult {
  readonly ok: boolean
  readonly reason?:
    | 'same_pool'
    | 'invalid_pct'
    | 'target_pool_full'
    | 'source_daily_outflow_cap'
    | 'target_daily_inflow_cap'
    | 'insufficient_source_pool'
  readonly withdrawnAmount: number
  readonly creditedAmount: number
  readonly effectiveOutPct: number
  readonly effectiveInPct: number
}

// Tra Dao Chuyen Khi (Decision 4A):
// Converts pct of source pool max -> (1 - 20%) pct of target pool max.
// Enforces <= 30%/day cap on BOTH outflow (source) AND inflow (target) and zero >100% overflow.
export function convertResourcePoolPct(input: {
  readonly state: ResourcePoolsV3State
  readonly fromPool: ResourcePoolKey
  readonly toPool: ResourcePoolKey
  readonly requestedOutPct: number
  readonly selfGenGu?: number
  readonly nowMs: number
}): TraDaoConversionResult {
  const { state, fromPool, toPool, nowMs } = input
  const selfGenGu = input.selfGenGu ?? 0
  const zero = { withdrawnAmount: 0, creditedAmount: 0, effectiveOutPct: 0, effectiveInPct: 0 }
  if (fromPool === toPool) return { ok: false, reason: 'same_pool', ...zero }
  if (!Number.isFinite(input.requestedOutPct) || input.requestedOutPct <= 0) {
    return { ok: false, reason: 'invalid_pct', ...zero }
  }

  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : state.lastRefillAtMs
  syncExchangeDayBucket(state, safeNow)
  const sourceMax = getResourcePoolMax(fromPool, selfGenGu)
  const targetMax = getResourcePoolMax(toPool, selfGenGu)
  if (state[toPool] >= targetMax - 1e-6) return { ok: false, reason: 'target_pool_full', ...zero }

  const outHeadroomPct = Math.max(0, TRA_DAO_DAILY_CAP_PCT - state.dailyConvertedOutByPool[fromPool])
  if (outHeadroomPct <= 1e-6) return { ok: false, reason: 'source_daily_outflow_cap', ...zero }

  const inHeadroomPct = Math.max(0, TRA_DAO_DAILY_CAP_PCT - state.dailyConvertedInByPool[toPool])
  if (inHeadroomPct <= 1e-6) return { ok: false, reason: 'target_daily_inflow_cap', ...zero }

  const netYieldFactor = 1 - TRA_DAO_CONVERSION_FEE_RATE
  const targetSpacePct = Math.max(0, (targetMax - state[toPool]) / targetMax)
  const maxOutAllowedByInCap = inHeadroomPct / netYieldFactor
  const maxOutAllowedByTargetSpace = targetSpacePct / netYieldFactor
  const effectiveOutPct = Math.min(
    input.requestedOutPct,
    outHeadroomPct,
    maxOutAllowedByInCap,
    maxOutAllowedByTargetSpace,
  )
  const withdrawnAmount = Number((sourceMax * effectiveOutPct).toFixed(4))
  if (withdrawnAmount <= 0 || state[fromPool] + 1e-6 < withdrawnAmount) {
    return { ok: false, reason: 'insufficient_source_pool', ...zero }
  }

  const effectiveInPct = Number((effectiveOutPct * netYieldFactor).toFixed(6))
  const creditedAmount = Math.min(targetMax - state[toPool], Number((targetMax * effectiveInPct).toFixed(4)))

  state[fromPool] = Math.max(0, Number((state[fromPool] - withdrawnAmount).toFixed(4)))
  state[toPool] = Math.min(targetMax, Number((state[toPool] + creditedAmount).toFixed(4)))
  state.dailyConvertedOutByPool[fromPool] = Math.min(
    TRA_DAO_DAILY_CAP_PCT,
    Number((state.dailyConvertedOutByPool[fromPool] + effectiveOutPct).toFixed(6)),
  )
  state.dailyConvertedInByPool[toPool] = Math.min(
    TRA_DAO_DAILY_CAP_PCT,
    Number((state.dailyConvertedInByPool[toPool] + effectiveInPct).toFixed(6)),
  )

  return { ok: true, withdrawnAmount, creditedAmount, effectiveOutPct, effectiveInPct }
}
