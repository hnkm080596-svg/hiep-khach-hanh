// Progression domain Save v1 slice validator and canonical default factory re-export.

import { progressionSliceSchema, type ProgressionSlice } from '@/core/contracts/progression'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'

export { createDefaultProgressionSlice }

export const progressionSliceValidator: SaveSliceValidator<ProgressionSlice> = {
  sliceKey: 'progression',
  validate(raw: unknown): SaveSliceValidationResult<ProgressionSlice> {
    const parsed = progressionSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0
            ? `progression.${i.path.join('.')}: ${i.message}`
            : `progression: ${i.message}`,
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
