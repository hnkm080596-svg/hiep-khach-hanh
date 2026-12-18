// Unit tests for Standalone 13 Ming Ji (v3.1.1, Ch. #13) and GameKernel hot-unplugging.

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { createUnitStatsFeatureModule, UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { MING_JI_CATALOG_13 } from './MingJiCatalog'
import { createMingJiFeatureModule, MING_JI_MODULE_ID } from './MingJiModule'
import {
  buildMingJiLayer6Contribution,
  createInitialMingJiState,
  inscribeOrSwapMingJi,
  MING_JI_SWAP_INCENSE_FEE_SILVER,
  recordMingJiTelemetry,
  resolveMingJiUtilityBonuses,
} from './MingJiSystem'

describe('Standalone 13 Ming Ji ("Nhat Sinh Nhat Tu", v3.1.1)', () => {
  it('contains exactly 13 pure Wuxia words, crystallizes at 100 telemetry, and unlocks 1+0 -> 1+1 -> 1+2 slots', () => {
    expect(MING_JI_CATALOG_13).toHaveLength(13)
    const state = createInitialMingJiState()

    // Reach 100 telemetry on 'chien' -> unlocks and auto-inscribes into Main slot.
    const r1 = recordMingJiTelemetry(state, 'chien', 100)
    expect(r1.newlyUnlocked).toBe(true)
    expect(r1.autoInscribedMain).toBe(true)
    expect(state.mainMingJiId).toBe('chien')

    recordMingJiTelemetry(state, 'tam', 100)
    recordMingJiTelemetry(state, 'thao', 100)

    // Sub slot 0 unlocks at self-cultivated neiLi >= 80, sub1 at >= 150 (1+0 -> 1+1 -> 1+2).
    expect(
      inscribeOrSwapMingJi({ state, targetSlot: 'sub0', wordId: 'tam', selfCultivatedNeiLi: 79, nowMs: 1_000 }),
    ).toEqual({ ok: false, reason: 'sub_slot_locked_for_neili', silverFeePaid: 0 })

    expect(
      inscribeOrSwapMingJi({ state, targetSlot: 'sub0', wordId: 'tam', selfCultivatedNeiLi: 80, nowMs: 1_000 }),
    ).toEqual({ ok: true, silverFeePaid: 0 })

    expect(
      inscribeOrSwapMingJi({ state, targetSlot: 'sub1', wordId: 'thao', selfCultivatedNeiLi: 149, nowMs: 1_000 }),
    ).toEqual({ ok: false, reason: 'sub_slot_locked_for_neili', silverFeePaid: 0 })

    expect(
      inscribeOrSwapMingJi({ state, targetSlot: 'sub1', wordId: 'thao', selfCultivatedNeiLi: 150, nowMs: 1_000 }),
    ).toEqual({ ok: true, silverFeePaid: 0 })

    // v3.2 Law 5: 13 Ming Ji is 100% silent telemetry (all utility bonuses are strictly zero, zero Layer-6 stats).
    const util = resolveMingJiUtilityBonuses(state, 200)
    expect(Object.values(util).every((v) => v === 0)).toBe(true)
    expect(util.homesteadGrowTimeReduction).toBe(0)
    expect(util.offlineInsightRate).toBe(0)
    expect(util.legendaryPityRateBonus).toBe(0)
    const contrib = buildMingJiLayer6Contribution(state, 200)
    expect(contrib.flatStats).toEqual({})
    expect(contrib.pctStats).toEqual({})
  })

  it('enforces weekly swap cooldown (monotonic utcWeekBucket) and Silver incense fee on replacements', () => {
    const state = createInitialMingJiState()
    recordMingJiTelemetry(state, 'chien', 100)
    recordMingJiTelemetry(state, 'kiem', 100)
    recordMingJiTelemetry(state, 'the', 100)

    const week10Ms = 10 * 7 * 86_400_000 + 3_600_000
    // Insufficient silver blocked.
    expect(
      inscribeOrSwapMingJi({
        state,
        targetSlot: 'main',
        wordId: 'kiem',
        selfCultivatedNeiLi: 10,
        nowMs: week10Ms,
        availableSilver: 50,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_silver_for_swap', silverFeePaid: 0 })

    // Valid replacement pays incense fee and locks swap for rest of UTC week.
    const swap1 = inscribeOrSwapMingJi({
      state,
      targetSlot: 'main',
      wordId: 'kiem',
      selfCultivatedNeiLi: 10,
      nowMs: week10Ms,
      availableSilver: 500,
    })
    expect(swap1).toEqual({ ok: true, silverFeePaid: MING_JI_SWAP_INCENSE_FEE_SILVER })
    expect(state.mainMingJiId).toBe('kiem')

    // Second swap in same week (or backwards clock jump!) blocked.
    expect(
      inscribeOrSwapMingJi({
        state,
        targetSlot: 'main',
        wordId: 'the',
        selfCultivatedNeiLi: 10,
        nowMs: week10Ms + 86_400_000,
        availableSilver: 500,
      }).reason,
    ).toBe('weekly_swap_cooldown_active')
    expect(
      inscribeOrSwapMingJi({
        state,
        targetSlot: 'main',
        wordId: 'the',
        selfCultivatedNeiLi: 10,
        nowMs: week10Ms - 7 * 86_400_000,
        availableSilver: 500,
      }).reason,
    ).toBe('weekly_swap_cooldown_active')

    // Next UTC week succeeds cleanly.
    const swapNextWeek = inscribeOrSwapMingJi({
      state,
      targetSlot: 'main',
      wordId: 'the',
      selfCultivatedNeiLi: 10,
      nowMs: week10Ms + 7 * 86_400_000,
      availableSilver: 500,
    })
    expect(swapNextWeek.ok).toBe(true)
    expect(state.mainMingJiId).toBe('the')
  })

  it('plugs MingJiFeatureModule into GameKernel as silent telemetry (0 Layer-6 combat stats) and unplugs cleanly', () => {
    const kernel = new GameKernel({ nowMs: () => 5_000 })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createMingJiFeatureModule())

    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_realm',
      payload: { realmId: 'great_grandmaster', layer: 12 },
    })
    kernel.dispatchCommand({
      moduleId: MING_JI_MODULE_ID,
      action: 'record_telemetry',
      payload: { wordId: 'chien', delta: 100 },
    })

    const stats = assembleUnitStats({
      realmId: 'great_grandmaster',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    // Wuxia v3.2 Law 5 & A8: 13 Ming Ji runs strictly as silent playstyle telemetry (0 Layer-6 combat stats).
    expect(stats.breakdowns.tiLi.layer6).toBe(0)
    expect(stats.breakBlockRating).toBe(0)
    const layer6 = kernel.collectStatContributions()[6] ?? []
    expect(layer6.filter((c) => c.sourceId.includes('mingji') || c.sourceId.includes('ming_ji'))).toEqual([])

    expect(kernel.unregisterModule(MING_JI_MODULE_ID)).toBe(true)
    expect(kernel.hasModule(MING_JI_MODULE_ID)).toBe(false)
  })
})
