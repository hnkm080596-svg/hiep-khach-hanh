import { describe, expect, it } from 'vitest'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createInMemorySaveStorage, LocalSaveRepository } from '../../services/save/LocalSaveRepository'
import { createDefaultSaveV1Slices, SaveCoordinator } from '../../services/save/SaveCoordinator'
import {
  advanceWorldClockSeconds,
  DEFAULT_WORLD_DAY_COUNT,
  DEFAULT_WORLD_TIME_OF_DAY_01,
  resolveShichen,
  resolveWorldClockFromElapsed,
  resolveWorldClockState,
  resolveWorldClockSummary,
  SHICHEN_DEFS,
  SHICHEN_DURATION_SEC,
  syncPlayerPlayedDayCount,
  WORLD_DAY_DURATION_SEC,
} from './WorldClock'

describe('WorldClock (12 Canh Gio & monotonic Save v3 progression)', () => {
  it('defaults omitted legacy v3 fields to Day 1 Giờ Ngọ (0.25) and aligns solar hours', () => {
    expect(WORLD_DAY_DURATION_SEC).toBe(1440)
    expect(SHICHEN_DURATION_SEC).toBe(120)

    const fallback = resolveWorldClockState(undefined)
    expect(fallback).toEqual({
      worldTimeOfDay01: DEFAULT_WORLD_TIME_OF_DAY_01,
      worldDayCount: DEFAULT_WORLD_DAY_COUNT,
    })

    const noonSummary = resolveWorldClockSummary(undefined, undefined)
    expect(noonSummary.shichenId).toBe('ngo')
    expect(noonSummary.phase).toBe('noon')
    expect(noonSummary.isDaytime).toBe(true)
    expect(noonSummary.hour24).toBe(12)

    expect(resolveShichen(0.75).id).toBe('ty')
    expect(resolveShichen(0.0).id).toBe('mao')
    expect(resolveShichen(0.25).id).toBe('ngo')
    expect(resolveShichen(0.5).id).toBe('dau')
  })

  it('cycles deterministically through all 12 Shichen at 120s per Canh Gio and increments day count', () => {
    const seenIds: string[] = []
    for (let i = 0; i < 12; i += 1) {
      const summary = resolveWorldClockFromElapsed(i * 120, 0.75, 1)
      seenIds.push(summary.shichenId)
    }
    expect(seenIds).toEqual(SHICHEN_DEFS.map((s) => s.id))

    const rollover = advanceWorldClockSeconds({ worldTimeOfDay01: 0.9, worldDayCount: 2 }, 1440 * 1.5)
    expect(rollover.worldDayCount).toBe(4)
    expect(rollover.worldTimeOfDay01).toBeCloseTo(0.4, 6)

    // Non-positive or invalid delta leaves state unchanged.
    expect(advanceWorldClockSeconds({ worldTimeOfDay01: 0.5, worldDayCount: 3 }, 0)).toEqual({
      worldTimeOfDay01: 0.5,
      worldDayCount: 3,
    })
    expect(advanceWorldClockSeconds({ worldTimeOfDay01: 0.5, worldDayCount: 3 }, -60)).toEqual({
      worldTimeOfDay01: 0.5,
      worldDayCount: 3,
    })
    expect(advanceWorldClockSeconds({ worldTimeOfDay01: 0.5, worldDayCount: 3 }, Number.NaN)).toEqual({
      worldTimeOfDay01: 0.5,
      worldDayCount: 3,
    })
  })

  it('accepts legacy save v3 without clock worldTimeOfDay01 and advances monotonically across SessionCoordinator ticks', () => {
    const storage = createInMemorySaveStorage()
    const repo = new LocalSaveRepository(storage)
    const saveCoord = new SaveCoordinator(repo)
    const legacy = createDefaultSaveV1Slices(1000)
    delete legacy.clock.worldTimeOfDay01
    delete legacy.clock.worldDayCount
    const env = saveCoord.saveSlices(legacy, 2000)

    let nowMs = 2000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const restoreRes = coordinator.restoreAndSettle(env, nowMs)
    expect(restoreRes.restored).toBe(true)

    const initialContractClock = coordinator.exportV3UiContracts().hudHeaderAndPools.worldClock
    expect(initialContractClock.shichenId).toBe('ngo')
    expect(initialContractClock.worldDayCount).toBe(1)

    // Advance 600s in 100ms chunks (10 minutes -> +0.4167 -> dusk transition Tuat).
    for (let i = 0; i < 6000; i += 1) {
      nowMs += 100
      coordinator.stepFrame(100)
    }

    const snap = coordinator.getSnapshot()
    expect(snap.worldTimeOfDay01).toBeGreaterThan(0.65)
    expect(snap.worldTimeOfDay01).toBeLessThan(0.68)
    expect(snap.worldDayCount).toBe(1)

    const updatedClock = coordinator.exportV3UiContracts().hudHeaderAndPools.worldClock
    expect(updatedClock.shichenId).toBe('hoi')
    expect(updatedClock.isDaytime).toBe(false)

    // Persisted slices preserve progressed clock fields through roundtrip.
    const saved = coordinator.getDetachedSlices()
    expect(saved.clock.worldTimeOfDay01).toBeCloseTo(snap.worldTimeOfDay01 ?? 0, 5)
    expect(saved.clock.worldDayCount).toBe(1)
    expect(saved.clock.playedDayCount).toBe(1)
  })

  it('tracks real played calendar days separately from 24-minute worldDayCount rollovers', () => {
    const day1Morning = new Date(2026, 11, 18, 9, 0, 0).getTime()
    const day1Night = new Date(2026, 11, 18, 22, 30, 0).getTime()
    const day2Morning = new Date(2026, 11, 19, 8, 15, 0).getTime()
    const legacy = createDefaultSaveV1Slices(day1Morning)

    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => day1Night, monotonicNow: () => day1Night }),
    })
    const res = coordinator.restoreAndSettle(
      new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage())).saveSlices(legacy, day1Morning),
      day1Night,
    )
    expect(res.restored).toBe(true)

    // 13.5 hours same calendar day advances worldDayCount heavily (+33 in-game days) while playedDayCount remains Day 1!
    const sameDaySnap = coordinator.getSnapshot()
    const sameDayContracts = coordinator.exportV3UiContracts()
    expect(sameDaySnap.worldDayCount).toBeGreaterThan(10)
    expect(sameDayContracts.hudHeaderAndPools.playedDayCount).toBe(1)

    // Backward wall-clock skew must not decrease playedDayCount; next calendar day increments strictly by +1.
    const clockState = coordinator.getDetachedSlices().clock
    expect(syncPlayerPlayedDayCount(clockState, day1Morning - 86_400_000)).toBe(1)
    expect(syncPlayerPlayedDayCount(clockState, day2Morning)).toBe(2)
  })
})
