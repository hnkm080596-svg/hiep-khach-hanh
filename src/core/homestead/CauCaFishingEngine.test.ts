// Deterministic unit tests for CauCaFishingEngine and minigame-grade fish catch rewards.
import { describe, expect, it } from 'vitest'
import {
  CAU_CA_BITE_WINDOW_MS,
  CAU_CA_CAST_SETTLE_MS,
  CAU_CA_MAX_DURATION_MS,
  CAU_CA_START_PROGRESS,
  CAU_CA_WAIT_MAX_MS,
  CAU_CA_WAIT_MIN_MS,
  computeCauCaGrade,
  createCauCaFishingSession,
} from './CauCaFishingEngine'
import {
  ISLAND_FISH_CATALOG,
  ISLAND_FISHING_HOAT_LUC_COST,
  rollIslandFishCatch,
} from '@/data/professions/wineFishSilkCatalog'
import { createDefaultSilverLedger, creditSilver } from '../economy/SilverLedger'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'

describe('CauCaFishingEngine', () => {
  it('enforces 10 Hoat Luc cost, v3.7 2x fish Silver/Mood/HP values, and 25% daily fishing Silver sub-cap', () => {
    expect(ISLAND_FISHING_HOAT_LUC_COST).toBe(10)
    expect(ISLAND_FISH_CATALOG.map((f) => f.sellSilver)).toEqual([10, 14, 24, 44, 72])
    expect(ISLAND_FISH_CATALOG.map((f) => f.moodRecovery)).toEqual([16, 20, 28, 40, 56])
    expect(ISLAND_FISH_CATALOG.map((f) => f.hpRecovery)).toEqual([360, 440, 640, 1000, 1600])

    const eq = createDefaultEquipmentSlice(0)
    const ledger = createDefaultSilverLedger(0)
    const r1 = creditSilver(eq, ledger, 120, 'general', 15, 1_000, { fishingSale: true })
    expect(r1.credited).toBe(120)
    expect(r1.escrowedAmount).toBe(0)
    const r2 = creditSilver(eq, ledger, 50, 'general', 15, 2_000, { fishingSale: true })
    expect(r2.credited).toBe(17)
    expect(r2.cappedRemainder).toBe(33)
    expect(r2.escrowedAmount).toBe(0)
    expect(eq.silver).toBe(137)
  })
  it('transitions casting -> waiting -> bite -> playing on strike and ignores early pulls before bite', () => {
    const timedSession = createCauCaFishingSession({ random: () => 0.25 })
    expect(timedSession.getSnapshot().status).toBe('casting')

    // Early pull/strike during casting must not skip ahead to playing.
    timedSession.input({ type: 'strike' })
    timedSession.input({ type: 'reel', held: true, direction: 1 })
    expect(timedSession.getSnapshot().status).toBe('casting')

    for (let i = 0; i < 4; i += 1) timedSession.step(100)
    const midCast = timedSession.getSnapshot()
    expect(midCast.status).toBe('casting')
    expect(midCast.castProgress01).toBeGreaterThan(0.3)

    for (let i = 0; i < Math.ceil(CAU_CA_CAST_SETTLE_MS / 100); i += 1) timedSession.step(100)
    const waiting = timedSession.getSnapshot()
    expect(waiting.status).toBe('waiting')
    expect(waiting.castProgress01).toBe(1)

    // Early pull during waiting must not skip waiting.
    timedSession.input({ type: 'strike' })
    expect(timedSession.getSnapshot().status).toBe('waiting')

    // Sample=0.25 -> waitDurationMs = MIN + 0.25*(MAX-MIN) = 2250ms. Step past waiting into bite.
    const expectedWait = Math.round(CAU_CA_WAIT_MIN_MS + 0.25 * (CAU_CA_WAIT_MAX_MS - CAU_CA_WAIT_MIN_MS))
    for (let ms = 0; ms < expectedWait + 100; ms += 100) timedSession.step(100)
    const biting = timedSession.getSnapshot()
    expect(biting.status).toBe('bite')
    expect(biting.biteRemainingMs).toBeGreaterThan(0)
    expect(biting.biteProgress01).toBeGreaterThanOrEqual(0)

    // Strike hooks the fish into playing with full 24s minigame clock intact.
    timedSession.input({ type: 'strike' })
    const hooked = timedSession.getSnapshot()
    expect(hooked.status).toBe('playing')
    expect(hooked.remainingMs).toBe(CAU_CA_MAX_DURATION_MS)
  })

  it('tracks the fish deterministically through waiting + bite strike to win with perfect grade', () => {
    const session = createCauCaFishingSession({ difficultyTier: 0, random: () => 0.42 })
    expect(session.getSnapshot().progress).toBeCloseTo(CAU_CA_START_PROGRESS, 3)

    // Advance until bite, strike once, then track fish to victory.
    let struck = false
    for (let i = 0; i < 1200; i += 1) {
      const snap = session.getSnapshot()
      if (snap.status === 'won' || snap.status === 'lost' || snap.status === 'cancelled') break
      if (snap.status === 'bite' && !struck) {
        session.input({ type: 'strike' })
        struck = true
      } else if (snap.status === 'playing') {
        if (snap.fishPosition > snap.zoneCenter + 0.015) {
          session.input({ type: 'reel', held: true, direction: 1 })
        } else if (snap.fishPosition < snap.zoneCenter - 0.015) {
          session.input({ type: 'reel', held: true, direction: -1 })
        } else {
          session.input({ type: 'reel', held: false, direction: 0 })
        }
      }
      session.step(16)
    }

    const end = session.getSnapshot()
    expect(struck).toBe(true)
    expect(end.status).toBe('won')
    expect(end.progress).toBe(1)
    expect(end.inZoneRatio).toBeGreaterThanOrEqual(0.82)
    const outcome = session.toOutcome()
    expect(outcome).not.toBeNull()
    expect(outcome?.status).toBe('won')
    expect(outcome?.grade).toBe('perfect')
  })

  it('loses on missed bite or playing timeout and cancels cleanly with null grade', () => {
    const missedSession = createCauCaFishingSession({ difficultyTier: 0, random: () => 0.0 })
    for (let ms = 0; ms < CAU_CA_CAST_SETTLE_MS + CAU_CA_WAIT_MIN_MS + CAU_CA_BITE_WINDOW_MS + 200; ms += 50) {
      missedSession.step(50)
    }
    expect(missedSession.getSnapshot().status).toBe('lost')
    expect(missedSession.getSnapshot().escapeReason).toBe('missed_bite')
    expect(missedSession.toOutcome()?.grade).toBeNull()

    const idleSession = createCauCaFishingSession({ difficultyTier: 1, random: () => 0.8 })
    for (let ms = 0; ms < CAU_CA_CAST_SETTLE_MS + CAU_CA_WAIT_MAX_MS + 200; ms += 50) {
      if (idleSession.getSnapshot().status === 'bite') {
        idleSession.input({ type: 'strike' })
        break
      }
      idleSession.step(50)
    }
    expect(idleSession.getSnapshot().status).toBe('playing')
    for (let ms = 0; ms < CAU_CA_MAX_DURATION_MS + 200; ms += 50) {
      idleSession.step(50)
    }
    expect(idleSession.getSnapshot().status).toBe('lost')
    expect(idleSession.getSnapshot().escapeReason).toBe('timeout')
    expect(idleSession.toOutcome()?.grade).toBeNull()

    const cancelledSession = createCauCaFishingSession({ random: () => 0.1 })
    cancelledSession.step(1200)
    const cancelOutcome = cancelledSession.cancel()
    expect(cancelOutcome.status).toBe('cancelled')
    expect(cancelOutcome.grade).toBeNull()
    expect(cancelledSession.getSnapshot().status).toBe('cancelled')
  })

  it('maps inZoneRatio thresholds via computeCauCaGrade accurately', () => {
    expect(computeCauCaGrade(0.2)).toBe('pass')
    expect(computeCauCaGrade(0.649)).toBe('pass')
    expect(computeCauCaGrade(0.65)).toBe('good')
    expect(computeCauCaGrade(0.819)).toBe('good')
    expect(computeCauCaGrade(0.82)).toBe('perfect')
  })

  it('scales fish quantity and rarity weights by minigameGrade without errors', () => {
    const passLow = rollIslandFishCatch({ fuYuan: 10, minigameGrade: 'pass', rng: () => 0.6 })
    expect(passLow.qty).toBe(1)

    const seq = (vals: readonly number[]) => {
      let i = 0
      return () => vals[Math.min(i++, vals.length - 1)]!
    }
    const goodBonus = rollIslandFishCatch({ fuYuan: 10, minigameGrade: 'good', rng: seq([0.1, 0.9, 0.2]) })
    expect(goodBonus.qty).toBe(2)
    const goodDoubleAndBonus = rollIslandFishCatch({ fuYuan: 10, minigameGrade: 'good', rng: () => 0.1 })
    expect(goodDoubleAndBonus.qty).toBe(2)

    const perfectDouble = rollIslandFishCatch({ fuYuan: 10, minigameGrade: 'perfect', rng: () => 0.05 })
    const perfectBase = rollIslandFishCatch({ fuYuan: 10, minigameGrade: 'perfect', rng: () => 0.95 })
    expect(perfectDouble.qty).toBe(2)
    expect(perfectBase.qty).toBe(2)
    expect(ISLAND_FISH_CATALOG.some((f) => f.id === perfectBase.fish.id)).toBe(true)
  })

  it('releases 14-day FIFO escrow batches on a new UTC day before crediting fishingSale Silver', () => {
    const eq = createDefaultEquipmentSlice(0)
    const ledger = createDefaultSilverLedger(0)
    const day0Ms = 86_400_000 * 10
    const day1Ms = 86_400_000 * 11

    // Day 0: fill daily cap (550 at Lv 15) and overflow 200 Silver into FIFO escrow.
    const day0 = creditSilver(eq, ledger, 750, 'general', 15, day0Ms)
    expect(day0.credited).toBe(550)
    expect(day0.escrowedAmount).toBe(200)
    expect(ledger.pendingEscrowSilver).toBe(200)

    // Day 1: selling fish first triggers FIFO release of the 200 escrowed Silver before fishing sale credit.
    const day1Fish = creditSilver(eq, ledger, 50, 'general', 15, day1Ms, { fishingSale: true })
    expect(day1Fish.escrowReleased).toBe(200)
    expect(day1Fish.credited).toBe(250)
    expect(ledger.pendingEscrowSilver).toBe(0)
    expect(eq.silver).toBe(800)
  })
})
