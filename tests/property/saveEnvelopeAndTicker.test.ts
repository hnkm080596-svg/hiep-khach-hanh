import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { MAX_BACKGROUND_TAB_STEP_SECONDS } from '@/core/foundation/clock'
import { parseSaveEnvelopeV1, SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { calculateOfflineSeconds } from '@/core/idle/GameClock'
import {
  assertOfflineSettlementInvariants,
  assertSimulationTickInvariants,
} from '@/core/idle/invariants'
import { SimulationTicker } from '@/core/idle/SimulationTicker'
import { TimeAuthority } from '@/core/idle/TimeAuthority'

describe('property: SaveEnvelope v1 boundary and SimulationTicker invariants', () => {
  it('parseSaveEnvelopeV1 accepts valid envelopes and returns detached slices', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.string({ minLength: 1, maxLength: 16 }),
        (savedAtMs, level, zoneName) => {
          const rawSlices = { player: { level, zoneName } }
          const res = parseSaveEnvelopeV1({
            version: SAVE_SCHEMA_VERSION,
            savedAtMs,
            slices: rawSlices,
          })
          expect(res.ok).toBe(true)
          expect(res.value?.version).toBe(SAVE_SCHEMA_VERSION)
          expect(res.value?.savedAtMs).toBe(savedAtMs)
          expect(res.value?.slices).toEqual(rawSlices)

          // Mutating original input slice must never leak into parsed envelope.
          rawSlices.player.level = -999
          expect((res.value?.slices.player as { level: number }).level).toBe(level)
        },
      ),
    )
  })

  it('parseSaveEnvelopeV1 rejects invalid version, negative/NaN timestamps, and unknown strict keys', () => {
    expect(parseSaveEnvelopeV1({ version: 2, savedAtMs: 100, slices: {} }).ok).toBe(false)
    expect(parseSaveEnvelopeV1({ version: 3, savedAtMs: -1, slices: {} }).ok).toBe(false)
    expect(parseSaveEnvelopeV1({ version: 3, savedAtMs: Number.NaN, slices: {} }).ok).toBe(false)
    expect(
      parseSaveEnvelopeV1({ version: 3, savedAtMs: 100, slices: {}, extraField: true }).ok,
    ).toBe(false)
    expect(
      parseSaveEnvelopeV1({ version: 3, savedAtMs: 100, slices: { badFn: () => 1 } }).ok,
    ).toBe(false)
  })

  it('SimulationTicker satisfies tick, clamp, and monotonic invariants across arbitrary frame deltas', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.array(fc.double({ min: -5000, max: 120_000, noNaN: false }), {
          minLength: 1,
          maxLength: 60,
        }),
        (startWallMs, deltas) => {
          let mono = 1000
          const clock = new TimeAuthority({
            wallNow: () => startWallMs,
            monotonicNow: () => mono,
          })
          const ticker = new SimulationTicker(clock, MAX_BACKGROUND_TAB_STEP_SECONDS)
          let prev = ticker.getSnapshot()

          for (const dt of deltas) {
            if (Number.isFinite(dt) && dt > 0) {
              mono += dt
            }
            const next = ticker.step(dt)
            assertSimulationTickInvariants(prev, next, MAX_BACKGROUND_TAB_STEP_SECONDS)
            prev = next
          }

          ticker.resetRuntime()
          const resetSnap = ticker.getSnapshot()
          expect(resetSnap.tickCount).toBe(0)
          expect(resetSnap.elapsedSimSeconds).toBe(0)
          expect(resetSnap.lastStepSeconds).toBe(0)
        },
      ),
    )
  })

  it('offline settlement invariants hold across arbitrary saved and current timestamps', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.integer({ min: -50_000_000, max: 200_000_000 }),
        (lastSavedMs, deltaMs) => {
          const nowMs = lastSavedMs + deltaMs
          const settled = calculateOfflineSeconds(lastSavedMs, nowMs)
          assertOfflineSettlementInvariants(lastSavedMs, nowMs, settled)
          // Idempotent check: calling with identical inputs produces identical output.
          expect(calculateOfflineSeconds(lastSavedMs, nowMs)).toBe(settled)
        },
      ),
    )
  })
})
