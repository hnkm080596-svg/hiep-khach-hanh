import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { DEFAULT_MAX_OFFLINE_SECONDS } from '@/core/foundation/clock'
import { calculateOfflineSeconds, decomposeChuThien } from '@/core/idle/GameClock'
import { TimeAuthority } from '@/core/idle/TimeAuthority'

describe('property: TimeAuthority and Chu Thien invariants', () => {
  it('TimeAuthority.now() is monotonically non-decreasing across arbitrary rebases and clock edits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1_000_000, max: 2_000_000_000 }),
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant('monoStep' as const), deltaMs: fc.integer({ min: -5000, max: 50_000 }) }),
            fc.record({ kind: fc.constant('rebase' as const), wallMs: fc.integer({ min: 0, max: 3_000_000_000 }) }),
          ),
          { minLength: 1, maxLength: 50 },
        ),
        (initialWall, events) => {
          let mono = 1000
          const clock = new TimeAuthority({
            wallNow: () => initialWall,
            monotonicNow: () => mono,
          })

          let prev = clock.now()
          for (const ev of events) {
            if (ev.kind === 'monoStep') {
              mono += ev.deltaMs
            } else {
              clock.rebase(ev.wallMs)
            }
            const next = clock.now()
            expect(next).toBeGreaterThanOrEqual(prev)
            prev = next
          }
        },
      ),
    )
  })

  it('calculateOfflineSeconds always clamps into [0, 24h] regardless of negative or huge deltas', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.integer({ min: -100_000_000, max: 200_000_000 }),
        (lastSavedMs, deltaMs) => {
          const seconds = calculateOfflineSeconds(lastSavedMs, lastSavedMs + deltaMs)
          expect(seconds).toBeGreaterThanOrEqual(0)
          expect(seconds).toBeLessThanOrEqual(DEFAULT_MAX_OFFLINE_SECONDS)
        },
      ),
    )
  })

  it('decomposeChuThien conserves exact integer seconds without loss or drift', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 500_000 }), (totalSeconds) => {
        const res = decomposeChuThien(totalSeconds)
        const reconstructed =
          res.perfectCount * 28_800 +
          res.majorCount * 3_600 +
          res.minorCount * 60 +
          res.remainderSeconds
        expect(reconstructed).toBe(totalSeconds)
        expect(res.majorCount).toBeLessThan(8)
        expect(res.minorCount).toBeLessThan(60)
        expect(res.remainderSeconds).toBeLessThan(60)
      }),
    )
  })
})
