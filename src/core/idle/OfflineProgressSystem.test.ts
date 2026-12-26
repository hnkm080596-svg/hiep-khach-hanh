// Unit tests for OfflineProgressSystem: 8h cap, Chu Thien remainder, 24h stamina refill,
// decimal Ngu Can progression, and strict idempotency on duplicate settlement.

import { describe, expect, it } from 'vitest'
import type { ClockSlice, PlayerSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { DEFAULT_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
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
  it('accrues at one-third speed up to 24h, settles Chu Thien + decimal Ngu Can + 24h stamina, and is idempotent', () => {
    const sys = new OfflineProgressSystem()
    const savedAt = 1_000_000
    const clock = makeClock(savedAt)
    const player = makePlayer(savedAt)

    // Simulate 12 hours offline (4 equivalent cultivation hours, 50% stamina).
    const nowMs = savedAt + 12 * 3600 * 1000
    const report = sys.settle(clock, player, nowMs)

    expect(report.wasCapped).toBe(false)
    expect(report.idempotentDuplicate).toBe(false)
    expect(report.clampedElapsedSeconds).toBe(43_200)
    expect(report.insightGained).toBe(14_400 * 2)
    expect(player.insightCurrent).toBe(28_800)
    expect(player.totalInsightGained).toBe(28_800)
    expect(report.chuThienPerfectGained).toBe(0)
    expect(report.chuThienRemainderSeconds).toBe(0)
    expect(report.staminaRecovered).toBeCloseTo(240, 3)
    expect(player.staminaCurrent).toBeCloseTo(240, 3)
    expect(player.baseStats.strength).toBe(10)

    // Calling settle again at same or earlier wall timestamp must be an exact no-op.
    const dup = sys.settle(clock, player, nowMs)
    expect(dup.idempotentDuplicate).toBe(true)
    expect(dup.insightGained).toBe(0)
    expect(player.insightCurrent).toBe(28_800)
  })

  it('carries chuThienRemainderSeconds across short offline gaps without truncation loss', () => {
    const sys = new OfflineProgressSystem()
    const clock = makeClock(1000)
    const player = makePlayer(1000)

    const r1 = sys.settle(clock, player, 46_000) // +45s
    expect(r1.chuThienMinorGained).toBe(0)
    expect(r1.chuThienRemainderSeconds).toBe(15)

    clock.lastSavedWallMs = 46_000
    const r2 = sys.settle(clock, player, 76_000) // +30s => 75s = 1 minor + 15s remainder
    expect(r2.chuThienMinorGained).toBe(0)
    expect(r2.chuThienRemainderSeconds).toBe(25)
  })

  it('applies CultivationHeartMethod rates, 100% direct Insight, and strict 24h cap regardless of purged legacy breakthrough talents', () => {
    const sys = new OfflineProgressSystem()
    const savedAt = 1_000_000
    const clock = makeClock(savedAt)
    const player = makePlayer(savedAt)
    player.baseStats = { strength: 19.6, dexterity: 19.6, intelligence: 19.6, attunement: 19.6, vitality: 19.6 }

    const progression = createDefaultProgressionSlice()
    progression.equippedHeartMethods.cultivationId = 'cultivation_thai_cuc_noi_tuc'
    progression.ownedCultivationHeartMethodIds.push('cultivation_thai_cuc_noi_tuc')
    progression.selectedTalentIds = ['dai_tri_nhuoc_ngu']

    // 8h capped @ 1.25/s (purged dai_tri_nhuoc_ngu adds 0%) => 36,000 raw insight -> 100% direct to insightCurrent & totalInsightGained.
    const report = sys.settle(clock, player, savedAt + DEFAULT_MAX_OFFLINE_SECONDS * 1000, progression)
    expect(report.insightGained).toBe(36_000)
    expect(player.insightCurrent).toBe(36_000)
    expect(player.totalInsightGained).toBe(36_000)
    // Offline Chu Thien no longer auto-increments base Ngu Can stats (Duong Thanh Layer-0 owns training).
    expect(player.baseStats.intelligence).toBe(19.6)

    // Without hidden body, ordinary postnatal base stat does not exceed cap on offline settle.
    const capClock = makeClock(savedAt)
    const capPlayer = makePlayer(savedAt)
    capPlayer.baseStats.strength = 19.9
    const plainProg = createDefaultProgressionSlice()
    sys.settle(capClock, capPlayer, savedAt + 8 * 3600 * 1000, plainProg)
    expect(capPlayer.baseStats.strength).toBe(19.9)

    // Purged hai_nap_bach_xuyen no longer extends offline cap beyond clean 8h (28,800s).
    const extClock = makeClock(savedAt)
    const extPlayer = makePlayer(savedAt)
    const extProg = createDefaultProgressionSlice()
    extProg.selectedTalentIds = ['hai_nap_bach_xuyen']
    const extReport = sys.settle(extClock, extPlayer, savedAt + 36 * 3600 * 1000, extProg)
    expect(extReport.clampedElapsedSeconds).toBe(DEFAULT_MAX_OFFLINE_SECONDS)
    expect(extReport.wasCapped).toBe(true)
    expect(extReport.insightGained).toBe(DEFAULT_MAX_OFFLINE_SECONDS / 3)
  })

  it('skips insight and preserves chuThienRemainderSeconds when cultivationActive=false while still refilling stamina, and wraps remainderModSeconds=1440 when active', () => {
    const sys = new OfflineProgressSystem()
    const savedAt = 2_000_000
    const clockOff = makeClock(savedAt)
    const playerOff = makePlayer(savedAt)
    playerOff.chuThienRemainderSeconds = 500
    const offRes = sys.settle(clockOff, playerOff, savedAt + 4 * 3600 * 1000, undefined, {
      cultivationActive: false,
      remainderModSeconds: 1440,
    })
    expect(offRes.insightGained).toBe(0)
    expect(offRes.chuThienRemainderSeconds).toBe(500)
    expect(playerOff.chuThienRemainderSeconds).toBe(500)
    expect(playerOff.staminaCurrent).toBeGreaterThan(0)
    expect(clockOff.lastSettledAtMs).toBe(savedAt + 4 * 3600 * 1000)

    const clockOn = makeClock(savedAt)
    const playerOn = makePlayer(savedAt)
    playerOn.chuThienRemainderSeconds = 1000
    const onRes = sys.settle(clockOn, playerOn, savedAt + 500 * 1000, undefined, {
      cultivationActive: true,
      remainderModSeconds: 1440,
    })
    expect(onRes.insightGained).toBeCloseTo(500 * 2 / 3, 3)
    expect(onRes.chuThienRemainderSeconds).toBeCloseTo(1166.667, 3)
    expect(playerOn.chuThienRemainderSeconds).toBeCloseTo(1166.667, 3)
  })
})
