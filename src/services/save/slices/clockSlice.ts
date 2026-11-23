// Clock domain Save v1 slice validator and default factory.

import { clockSliceSchema, type ClockSlice } from '@/core/contracts/saveSlices'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'

export function createDefaultClockSlice(nowMs = 0): ClockSlice {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return {
    lastSavedWallMs: safeNow,
    lastSettledAtMs: safeNow,
    totalPlaySeconds: 0,
  }
}

export const clockSliceValidator: SaveSliceValidator<ClockSlice> = {
  sliceKey: 'clock',
  validate(raw: unknown): SaveSliceValidationResult<ClockSlice> {
    const parsed = clockSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `clock.${i.path.join('.')}: ${i.message}` : `clock: ${i.message}`,
        ),
      }
    }
    return {
      ok: true,
      value: structuredClone(parsed.data),
      errors: [],
    }
  },
}
