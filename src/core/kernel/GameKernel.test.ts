// Unit and architecture tests proving GameKernel hot-plug/unplug modularity,
// strict restore_slices -> reset_runtime -> settle_offline order, and detached state isolation.

import { describe, expect, it } from 'vitest'
import { SAVE_RESTORE_PHASES } from '../foundation/saveContracts'
import { GameKernel } from './GameKernel'
import type { GameFeatureModule } from './GameModule'

interface CounterState {
  count: number
  runtimeClean: boolean
  offlineSecondsSeen: number
  poolSecondsSeen: number
  receivedEvents: string[]
}

function makeCounterModule(
  id: string,
  priority: number,
  layer: 0 | 6,
  trace: string[],
): GameFeatureModule<CounterState> {
  return {
    id,
    priority,
    createInitialState: () => ({
      count: 1,
      runtimeClean: false,
      offlineSecondsSeen: 0,
      poolSecondsSeen: 0,
      receivedEvents: [],
    }),
    validateState: (raw) => {
      trace.push(`restore:${id}`)
      const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<CounterState>
      return {
        count: typeof obj.count === 'number' && Number.isFinite(obj.count) ? obj.count : 1,
        runtimeClean: false,
        offlineSecondsSeen: 0,
        poolSecondsSeen: 0,
        receivedEvents: [],
      }
    },
    resetRuntime: (state) => {
      trace.push(`reset:${id}`)
      state.runtimeClean = true
    },
    settleOffline: (state, input) => {
      trace.push(`settle:${id}`)
      state.offlineSecondsSeen = input.chuThienClampedSeconds
      state.poolSecondsSeen = input.poolElapsedSeconds
      return { settledCount: state.count, poolSeconds: input.poolElapsedSeconds }
    },
    onTick1Hz: (state, dtSeconds) => {
      state.count += dtSeconds
    },
    contributeStats: (state) => [
      {
        sourceId: id,
        layer,
        flatStats: { tiLi: state.count },
        pianXiang: layer === 6 ? { yang: 5 } : undefined,
      },
    ],
    handleCommand: (state, action, payload, ctx) => {
      if (action === 'increment') {
        const delta = typeof payload?.delta === 'number' ? payload.delta : 1
        state.count += delta
        ctx.emit('counter_changed', { delta })
        return { ok: true, data: { count: state.count } }
      }
      return { ok: false, reason: 'unknown_action' }
    },
    onEvent: (state, event) => {
      if (event.sourceModuleId !== id) {
        state.receivedEvents.push(`${event.sourceModuleId}:${event.type}`)
      }
    },
    exportUiContract: (state) => ({
      count: state.count,
      runtimeClean: state.runtimeClean,
    }),
  }
}

describe('GameKernel pluggable module architecture', () => {
  it('enforces restore_slices -> reset_runtime -> settle_offline and separates 8h Chu Thien from 24h pools', () => {
    let wallMs = 1_000_000
    const trace: string[] = []
    const kernel = new GameKernel({ nowMs: () => wallMs })
    kernel.registerModule(makeCounterModule('mod_b', 20, 6, trace))
    kernel.registerModule(makeCounterModule('mod_a', 10, 0, trace))

    expect(kernel.listModuleIds()).toEqual(['mod_a', 'mod_b'])

    // 16 hours elapsed: Chu Thien clamps to 8h (28,800s), 24h resource pools receive full 16h (57,600s).
    const prevMs = wallMs
    wallMs += 16 * 3600 * 1000
    const res = kernel.restoreAndSettle({ mod_a: { count: 7 }, mod_b: { count: 3 } }, prevMs, wallMs)

    expect(res.executedPhases).toEqual(SAVE_RESTORE_PHASES)
    expect(trace).toEqual([
      'restore:mod_a',
      'restore:mod_b',
      'reset:mod_a',
      'reset:mod_b',
      'settle:mod_a',
      'settle:mod_b',
    ])

    const aState = kernel.getDetachedSlice<CounterState>('mod_a')
    expect(aState?.count).toBe(7)
    expect(aState?.runtimeClean).toBe(true)
    expect(aState?.offlineSecondsSeen).toBe(57_600)
    expect(aState?.poolSecondsSeen).toBe(57_600)
  })

  it('supports clean hot-unplugging without crashing ticks, stats, commands, or events', () => {
    const trace: string[] = []
    const kernel = new GameKernel({ nowMs: () => 5_000 })
    kernel.registerModule(makeCounterModule('base_stats', 10, 0, trace))
    kernel.registerModule(makeCounterModule('ming_ji', 20, 6, trace))

    expect(kernel.collectStatContributions()[6]).toHaveLength(1)
    const cmdOk = kernel.dispatchCommand({
      moduleId: 'base_stats',
      action: 'increment',
      payload: { delta: 4 },
    })
    expect(cmdOk.ok).toBe(true)
    expect(kernel.getDetachedSlice<CounterState>('ming_ji')?.receivedEvents).toEqual([
      'base_stats:counter_changed',
    ])

    // Unplug ming_ji at runtime: stats, slices, UI contracts, and event routing remain 100% clean.
    expect(kernel.unregisterModule('ming_ji')).toBe(true)
    expect(kernel.hasModule('ming_ji')).toBe(false)
    expect(kernel.collectStatContributions()[6]).toHaveLength(0)
    expect(kernel.dispatchCommand({ moduleId: 'ming_ji', action: 'increment' })).toEqual({
      ok: false,
      reason: 'module_not_registered',
    })

    kernel.step1Hz(2)
    expect(kernel.getDetachedSlice<CounterState>('base_stats')?.count).toBe(7)
    expect(kernel.saveAllSlices()).toHaveProperty('base_stats')
    expect(kernel.saveAllSlices()).not.toHaveProperty('ming_ji')
    expect(kernel.exportAllUiContracts()).toEqual({
      base_stats: { count: 7, runtimeClean: false },
    })
  })

  it('returns strictly detached snapshots so external mutations cannot corrupt kernel state', () => {
    const kernel = new GameKernel({ nowMs: () => 100 })
    kernel.registerModule(makeCounterModule('mod_x', 10, 0, []))

    const slice = kernel.getDetachedSlice<CounterState>('mod_x')!
    slice.count = 999
    expect(kernel.getDetachedSlice<CounterState>('mod_x')?.count).toBe(1)

    const saved = kernel.saveAllSlices()
    ;(saved.mod_x as CounterState).count = 777
    expect(kernel.getDetachedSlice<CounterState>('mod_x')?.count).toBe(1)
  })

  it('exports single-module UI contracts cleanly, avoids idle 1Hz epoch churn, and honors epochNeutral', () => {
    const kernel = new GameKernel({ nowMs: () => 2_000 })
    kernel.registerModule(makeCounterModule('alpha', 10, 0, []))
    kernel.registerModule({
      id: 'idle_only',
      priority: 20,
      createInitialState: () => ({ ticks: 0, changes: 0 }),
      validateState: () => ({ ticks: 0, changes: 0 }),
      onTick1Hz: (state) => {
        state.ticks += 1
        return false
      },
      handleCommand: (state, action, _payload, ctx) => {
        if (action === 'bump_quiet') {
          state.ticks += 1
          ctx.emit('idle:quiet_tick', { ticks: state.ticks }, { epochNeutral: true })
          return { ok: true, epochNeutral: true, data: { ticks: state.ticks } }
        }
        return { ok: false, reason: 'unknown_action' }
      },
      exportUiContract: (state) => ({ ticks: state.ticks, changes: state.changes }),
    })

    const contract = kernel.exportModuleUiContract('alpha')
    expect(contract).toEqual({ count: 1, runtimeClean: false })
    expect(kernel.exportModuleUiContract('missing_mod')).toBeUndefined()

    // Mutating returned contract object must never corrupt kernel state.
    ;(contract as { count: number }).count = 999
    expect(kernel.exportModuleUiContract('alpha')).toEqual({ count: 1, runtimeClean: false })

    // Modules returning void/true still bump stateEpoch; epochNeutral commands & false 1Hz ticks preserve epoch.
    const e0 = kernel.getStateEpoch()
    kernel.step1Hz(1)
    expect(kernel.getStateEpoch()).toBe(e0 + 1)

    kernel.unregisterModule('alpha')
    const eIdleStart = kernel.getStateEpoch()
    kernel.step1Hz(1)
    expect(kernel.getStateEpoch()).toBe(eIdleStart)
    const quietRes = kernel.dispatchCommand({ moduleId: 'idle_only', action: 'bump_quiet' })
    expect(quietRes.ok).toBe(true)
    expect(kernel.getStateEpoch()).toBe(eIdleStart)
    expect(kernel.exportModuleUiContract('idle_only')).toEqual({ ticks: 3, changes: 0 })
  })
})
