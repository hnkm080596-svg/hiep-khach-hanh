// Unit tests for 3 Independent 24h Resource Pools & Tra Dao Chuyen Khi (Decision 4A).

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { createUnitStatsFeatureModule } from '../stats/UnitStatsModule'
import {
  convertResourcePoolPct,
  createInitialResourcePoolsState,
  refillResourcePools,
  spendResourcePool,
  TRA_DAO_CONVERSION_FEE_RATE,
} from './ResourcePoolsV3'
import { createResourcePoolsFeatureModule, RESOURCE_POOLS_MODULE_ID } from './ResourcePoolsModule'

describe('3 Independent 24h Resource Pools & Tra Dao Chuyen Khi (Decision 4A)', () => {
  it('enforces -20% fee, <=30% BOTH outflow & inflow caps, no >100% overflow, and monotonic day bucket', () => {
    const day10Ms = 10 * 86_400_000 + 3_600_000
    const state = createInitialResourcePoolsState(day10Ms, 0)

    // Target pool full -> rejected cleanly without wasting quota.
    expect(
      convertResourcePoolPct({
        state,
        fromPool: 'cultivationSpirit',
        toPool: 'activityEnergy',
        requestedOutPct: 0.1,
        selfGenGu: 0,
        nowMs: day10Ms,
      }).reason,
    ).toBe('target_pool_full')

    // Drain activityEnergy to 0 so we can test 2 sources trying to pump +48% into activityEnergy (blocked at 30% inflow!).
    expect(spendResourcePool(state, 'activityEnergy', 240).ok).toBe(true)

    // Source 1 (cultivationSpirit): withdraw 30% (72) -> +24% (57.6) into activityEnergy.
    const c1 = convertResourcePoolPct({
      state,
      fromPool: 'cultivationSpirit',
      toPool: 'activityEnergy',
      requestedOutPct: 0.3,
      selfGenGu: 0,
      nowMs: day10Ms,
    })
    expect(c1.ok).toBe(true)
    expect(c1.withdrawnAmount).toBeCloseTo(240 * 0.3, 3)
    expect(c1.creditedAmount).toBeCloseTo(240 * 0.3 * (1 - TRA_DAO_CONVERSION_FEE_RATE), 3)
    expect(state.dailyConvertedInByPool.activityEnergy).toBeCloseTo(0.24, 5)

    // Source 1 further outflow blocked at 30% outflow cap.
    expect(
      convertResourcePoolPct({
        state,
        fromPool: 'cultivationSpirit',
        toPool: 'activityEnergy',
        requestedOutPct: 0.1,
        selfGenGu: 0,
        nowMs: day10Ms,
      }).reason,
    ).toBe('source_daily_outflow_cap')

    // Source 2 (combatStamina) tries to pump another 30% -> clamped cleanly to remaining 6% inflow headroom!
    const c2 = convertResourcePoolPct({
      state,
      fromPool: 'combatStamina',
      toPool: 'activityEnergy',
      requestedOutPct: 0.3,
      selfGenGu: 0,
      nowMs: day10Ms,
    })
    expect(c2.ok).toBe(true)
    expect(c2.effectiveInPct).toBeCloseTo(0.06, 5)
    expect(state.dailyConvertedInByPool.activityEnergy).toBeCloseTo(0.3, 5)

    // Any further inflow into activityEnergy blocked cleanly (Decision 4A!).
    expect(
      convertResourcePoolPct({
        state,
        fromPool: 'combatStamina',
        toPool: 'activityEnergy',
        requestedOutPct: 0.1,
        selfGenGu: 0,
        nowMs: day10Ms,
      }).reason,
    ).toBe('target_daily_inflow_cap')

    // Clock rollback must NOT reset daily conversion caps.
    expect(
      convertResourcePoolPct({
        state,
        fromPool: 'combatStamina',
        toPool: 'activityEnergy',
        requestedOutPct: 0.1,
        selfGenGu: 0,
        nowMs: day10Ms - 86_400_000,
      }).reason,
    ).toBe('target_daily_inflow_cap')

    // Independent 24h refill fills drained pools over 12h (50%).
    refillResourcePools(state, 43_200, 0, day10Ms + 43_200_000)
    expect(state.activityEnergy).toBeGreaterThan(190)
  })

  it('settles full 24h pool recovery via GameKernel.restoreAndSettle even when Chu Thien caps at 8h', () => {
    const startMs = 1_700_000_000_000
    const kernel = new GameKernel({ nowMs: () => startMs + 24 * 3_600_000 })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createResourcePoolsFeatureModule())

    const emptyPools = createInitialResourcePoolsState(startMs, 0)
    emptyPools.activityEnergy = 0
    emptyPools.cultivationSpirit = 0
    emptyPools.combatStamina = 0

    const res = kernel.restoreAndSettle({ resourcePools: emptyPools }, startMs, startMs + 24 * 3_600_000)
    const report = res.offlineReportsByModule[RESOURCE_POOLS_MODULE_ID]
    expect(report?.gainedActivityEnergy).toBe(240)
    expect(report?.gainedCultivationSpirit).toBe(240)
    expect(report?.gainedCombatStamina).toBe(480)
  })

  it('computes onTick1Hz refill from wall clock lastRefillAtMs without double-counting across immediate ticks', () => {
    let wallMs = 1_700_000_000_000
    const kernel = new GameKernel({ nowMs: () => wallMs })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createResourcePoolsFeatureModule())

    expect(
      kernel.dispatchCommand({
        moduleId: RESOURCE_POOLS_MODULE_ID,
        action: 'spend_pool',
        payload: { poolKey: 'combatStamina', amount: 240 },
      }).ok,
    ).toBe(true)

    // Calling step1Hz without advancing wall clock recovers 0 stamina (no free dt=1 overcount) and keeps stateEpoch steady.
    const epochBeforeIdle = kernel.getStateEpoch()
    kernel.step1Hz(1)
    expect(kernel.getStateEpoch()).toBe(epochBeforeIdle)
    expect(kernel.getDetachedSlice<{ combatStamina: number }>(RESOURCE_POOLS_MODULE_ID)?.combatStamina).toBe(240)

    // Advancing wall clock by 4 hours recovers 1/6 of 480 = 80 stamina regardless of dt step argument.
    wallMs += 4 * 3_600_000
    kernel.step1Hz(1)
    expect(kernel.getStateEpoch()).toBeGreaterThan(epochBeforeIdle)
    expect(kernel.getDetachedSlice<{ combatStamina: number }>(RESOURCE_POOLS_MODULE_ID)?.combatStamina).toBeCloseTo(320, 4)

    // Once pools are full and UTC day bucket is unchanged, idle step1Hz skips bumping stateEpoch.
    wallMs += 20 * 3_600_000
    kernel.step1Hz(1)
    const epochAtFull = kernel.getStateEpoch()
    wallMs += 5_000
    kernel.step1Hz(1)
    expect(kernel.getStateEpoch()).toBe(epochAtFull)
  })
})
