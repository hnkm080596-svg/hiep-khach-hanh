// Unit tests for OfflineProgressSystem: 8h cap, Chu Thien remainder, 24h stamina refill,
// decimal Ngu Can progression, and strict idempotency on duplicate settlement.

import { describe, expect, it } from 'vitest'
import type { ClockSlice, PlayerSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { DEFAULT_MAX_OFFLINE_SECONDS, EXTENDED_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { QUAN_THE_REQUIRED_INSIGHT, setQuanTheEnabled } from '../body/QuanTheDiversion'
import { OfflineProgressSystem } from './OfflineProgressSystem'

function makeClock(savedMs: number): ClockSlice {
  return { lastSavedWallMs: savedMs, lastSettledAtMs: savedMs, totalPlaySeconds: 0 }
}

function makePlayer(savedMs: number): PlayerSlice {
  return {
    realmId: 'postnatal',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    insightPerSecondBase: 2.0,
    staminaCurrent: 0,
    staminaMax: 480,
    staminaLastRefillMs: savedMs,
    spritePackId: 'vo_mon_nam_ba026',
  }
}

describe('OfflineProgressSystem', () => {
  it('caps cultivation at 8h (28,800s), settles Chu Thien + decimal Ngu Can + 24h stamina, and is idempotent', () => {
    const sys = new OfflineProgressSystem()
    const savedAt = 1_000_000
    const clock = makeClock(savedAt)
    const player = makePlayer(savedAt)

    // Simulate 12 hours offline (exceeds 8h cap for cultivation, recovers 50% of 24h stamina).
    const nowMs = savedAt + 12 * 3600 * 1000
    const report = sys.settle(clock, player, nowMs)

    expect(report.wasCapped).toBe(true)
    expect(report.idempotentDuplicate).toBe(false)
    expect(report.clampedElapsedSeconds).toBe(DEFAULT_MAX_OFFLINE_SECONDS)
    expect(report.insightGained).toBe(28_800 * 2)
    expect(player.insightCurrent).toBe(57_600)
    expect(player.totalInsightGained).toBe(57_600)
    expect(report.chuThienPerfectGained).toBe(1)
    expect(report.chuThienRemainderSeconds).toBe(0)
    expect(report.staminaRecovered).toBeCloseTo(240, 3)
    expect(player.staminaCurrent).toBeCloseTo(240, 3)
    expect(player.baseStats.strength).toBeCloseTo(10.8, 4)

    // Calling settle again at same or earlier wall timestamp must be an exact no-op.
    const dup = sys.settle(clock, player, nowMs)
    expect(dup.idempotentDuplicate).toBe(true)
    expect(dup.insightGained).toBe(0)
    expect(player.insightCurrent).toBe(57_600)
  })

  it('carries chuThienRemainderSeconds across short offline gaps without truncation loss', () => {
    const sys = new OfflineProgressSystem()
    const clock = makeClock(1000)
    const player = makePlayer(1000)

    const r1 = sys.settle(clock, player, 46_000) // +45s
    expect(r1.chuThienMinorGained).toBe(0)
    expect(r1.chuThienRemainderSeconds).toBe(45)

    clock.lastSavedWallMs = 46_000
    const r2 = sys.settle(clock, player, 76_000) // +30s => 75s = 1 minor + 15s remainder
    expect(r2.chuThienMinorGained).toBe(1)
    expect(r2.chuThienRemainderSeconds).toBe(15)
  })

  it('applies CultivationHeartMethod rates, StatCap, QuanThe 40% diversion, and offline Talents', () => {
    const sys = new OfflineProgressSystem()
    const savedAt = 1_000_000
    const clock = makeClock(savedAt)
    const player = makePlayer(savedAt)
    player.baseStats = { strength: 19.6, dexterity: 19.6, intelligence: 19.6, attunement: 19.6, vitality: 19.6 }

    const progression = createDefaultProgressionSlice()
    progression.equippedHeartMethods.cultivationId = 'cultivation_thai_cuc_noi_tuc'
    progression.ownedCultivationHeartMethodIds.push('cultivation_thai_cuc_noi_tuc')
    progression.selectedTalentIds = ['dai_tri_nhuoc_ngu']
    progression.bodyChapters.quanTheProgress = QUAN_THE_REQUIRED_INSIGHT - 1_000
    setQuanTheEnabled(progression, true)

    // 8h capped @ 1.25 * 1.25 = 1.5625/s => 45,000 raw insight -> diverts 1,000 to finish Quan The!
    const report = sys.settle(clock, player, savedAt + DEFAULT_MAX_OFFLINE_SECONDS * 1000, progression)
    expect(report.insightGained).toBe(44_000)
    expect(progression.completedHiddenBodyRealms).toContain('innate')
    expect(progression.bodyChapters.quanTheEnabled).toBe(false)
    // Postnatal cap is 20 base * (1 + 0.1 * 1 hidden body) = 22 -> stops cleanly at 20.88!
    expect(player.baseStats.intelligence).toBeCloseTo(20.88, 2)

    // Without hidden body, ordinary postnatal base stat caps strictly at 20.
    const capClock = makeClock(savedAt)
    const capPlayer = makePlayer(savedAt)
    capPlayer.baseStats.strength = 19.9
    const plainProg = createDefaultProgressionSlice()
    sys.settle(capClock, capPlayer, savedAt + 8 * 3600 * 1000, plainProg)
    expect(capPlayer.baseStats.strength).toBe(20)

    // Hai Nap Bach Xuyen extends offline cap cleanly from 8h (28,800s) to 10h (36,000s).
    const extClock = makeClock(savedAt)
    const extPlayer = makePlayer(savedAt)
    const extProg = createDefaultProgressionSlice()
    extProg.selectedTalentIds = ['hai_nap_bach_xuyen']
    const extReport = sys.settle(extClock, extPlayer, savedAt + 12 * 3600 * 1000, extProg)
    expect(extReport.clampedElapsedSeconds).toBe(EXTENDED_MAX_OFFLINE_SECONDS)
    expect(extReport.wasCapped).toBe(true)
    expect(extReport.insightGained).toBe(EXTENDED_MAX_OFFLINE_SECONDS)
  })
})
