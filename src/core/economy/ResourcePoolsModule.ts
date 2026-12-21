// Pluggable GameFeatureModule owning 3 Independent 24h Resource Pools + Tra Dao Chuyen Khi (4A).

import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  KernelOfflineSettleInput,
} from '../kernel/GameModule'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import {
  convertResourcePoolPct,
  createInitialResourcePoolsState,
  getResourcePoolMax,
  refillResourcePools,
  RESOURCE_POOL_KEYS,
  resourcePoolsV3StateSchema,
  spendResourcePool,
  TRA_DAO_CONVERSION_FEE_RATE,
  TRA_DAO_DAILY_CAP_PCT,
  type ResourcePoolKey,
  type ResourcePoolsV3State,
} from './ResourcePoolsV3'

export const RESOURCE_POOLS_MODULE_ID = 'resource_pools_v3'

function readSelfGenGu(ctx: KernelModuleContext): number {
  const stats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const body = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  const xinfa = ctx.getReadonlyState<XinfaPersistedState>('xinfa_v3')
  return computeSelfCultivatedBaseStats(stats, body, xinfa).genGu
}

function isPoolKey(val: unknown): val is ResourcePoolKey {
  return typeof val === 'string' && (RESOURCE_POOL_KEYS as readonly string[]).includes(val)
}

function refillPoolsToNow(
  state: ResourcePoolsV3State,
  selfGenGu: number,
  nowMs: number,
): void {
  const elapsedSec = state.lastRefillAtMs > 0 ? Math.max(0, (nowMs - state.lastRefillAtMs) / 1000) : 0
  refillResourcePools(state, elapsedSec, selfGenGu, nowMs)
}

function handleSpendPool(
  state: ResourcePoolsV3State,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
  selfGenGu: number,
): KernelCommandResult {
  if (!isPoolKey(payload?.poolKey)) return { ok: false, reason: 'invalid_pool_key' }
  const nowMs = ctx.nowMs()
  refillPoolsToNow(state, selfGenGu, nowMs)
  const res = spendResourcePool(state, payload.poolKey, Number(payload?.amount ?? 0))
  if (res.ok && nowMs > state.lastRefillAtMs) state.lastRefillAtMs = Math.trunc(nowMs)
  return res.ok ? { ok: true, data: { remaining: res.remaining } } : { ok: false, reason: res.reason }
}

function handleConvertPoolPct(
  state: ResourcePoolsV3State,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
  selfGenGu: number,
): KernelCommandResult {
  if (!isPoolKey(payload?.fromPool) || !isPoolKey(payload?.toPool)) {
    return { ok: false, reason: 'invalid_pool_key' }
  }
  const nowMs = ctx.nowMs()
  refillPoolsToNow(state, selfGenGu, nowMs)
  const res = convertResourcePoolPct({
    state,
    fromPool: payload.fromPool,
    toPool: payload.toPool,
    requestedOutPct: Number(payload?.requestedOutPct ?? 0),
    selfGenGu,
    nowMs,
  })
  if (res.ok) {
    if (nowMs > state.lastRefillAtMs) state.lastRefillAtMs = Math.trunc(nowMs)
    ctx.emit('pools:converted', { fromPool: payload.fromPool, toPool: payload.toPool, credited: res.creditedAmount })
  }
  return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
}

function handleSyncClaimRefill(
  state: ResourcePoolsV3State,
  ctx: KernelModuleContext,
  selfGenGu: number,
): KernelCommandResult {
  refillPoolsToNow(state, selfGenGu, ctx.nowMs())
  return { ok: true, data: { combatStamina: state.combatStamina } }
}

function handlePoolsCommand(
  state: ResourcePoolsV3State,
  action: string,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const selfGenGu = readSelfGenGu(ctx)
  if (action === 'spend_pool') return handleSpendPool(state, payload, ctx, selfGenGu)
  if (action === 'convert_pool_pct') return handleConvertPoolPct(state, payload, ctx, selfGenGu)
  if (action === 'sync_claim_refill') return handleSyncClaimRefill(state, ctx, selfGenGu)
  return { ok: false, reason: 'unknown_action' }
}

export function createResourcePoolsFeatureModule(): GameFeatureModule<ResourcePoolsV3State> {
  return {
    id: RESOURCE_POOLS_MODULE_ID,
    saveSliceKey: 'resourcePools',
    priority: 15,
    createInitialState: (nowMs) => createInitialResourcePoolsState(nowMs, 0),
    validateState: (raw, nowMs) => {
      const parsed = resourcePoolsV3StateSchema.safeParse(raw)
      return parsed.success ? structuredClone(parsed.data) : createInitialResourcePoolsState(nowMs, 0)
    },
    settleOffline(state: ResourcePoolsV3State, input: KernelOfflineSettleInput, ctx: KernelModuleContext) {
      const selfGenGu = readSelfGenGu(ctx)
      const before = {
        activityEnergy: state.activityEnergy,
        cultivationSpirit: state.cultivationSpirit,
        combatStamina: state.combatStamina,
      }
      // Strictly uses 24h pool elapsed from lastRefillAtMs when available (NOT 8h/10h Chu Thien cap!).
      const elapsedFromRefill =
        state.lastRefillAtMs > 0
          ? Math.max(0, (input.nowMs - state.lastRefillAtMs) / 1000)
          : input.poolElapsedSeconds
      refillResourcePools(state, elapsedFromRefill, selfGenGu, input.nowMs)
      return {
        poolElapsedSeconds: Math.min(86_400, elapsedFromRefill),
        gainedActivityEnergy: Number((state.activityEnergy - before.activityEnergy).toFixed(2)),
        gainedCultivationSpirit: Number((state.cultivationSpirit - before.cultivationSpirit).toFixed(2)),
        gainedCombatStamina: Number((state.combatStamina - before.combatStamina).toFixed(2)),
      }
    },
    onTick1Hz(state: ResourcePoolsV3State, _dtSeconds: number, ctx: KernelModuleContext): boolean {
      const nowMs = ctx.nowMs()
      if (state.lastRefillAtMs > 0 && nowMs <= state.lastRefillAtMs) return false
      const selfGenGu = readSelfGenGu(ctx)
      if (state.lastRefillAtMs <= 0) {
        return refillResourcePools(state, 0, selfGenGu, nowMs)
      }
      const elapsedSec = (nowMs - state.lastRefillAtMs) / 1000
      return refillResourcePools(state, elapsedSec, selfGenGu, nowMs)
    },
    handleCommand: handlePoolsCommand,
    exportUiContract(state: ResourcePoolsV3State, ctx: KernelModuleContext): Readonly<Record<string, unknown>> {
      const selfGenGu = readSelfGenGu(ctx)
      return {
        activityEnergy: state.activityEnergy,
        activityEnergyMax: getResourcePoolMax('activityEnergy', selfGenGu),
        cultivationSpirit: state.cultivationSpirit,
        cultivationSpiritMax: getResourcePoolMax('cultivationSpirit', selfGenGu),
        combatStamina: state.combatStamina,
        combatStaminaMax: getResourcePoolMax('combatStamina', selfGenGu),
        dailyConvertedOutByPool: { ...state.dailyConvertedOutByPool },
        dailyConvertedInByPool: { ...state.dailyConvertedInByPool },
        dailyConversionCapPct: TRA_DAO_DAILY_CAP_PCT,
        conversionFeeRate: TRA_DAO_CONVERSION_FEE_RATE,
      }
    },
  }
}
