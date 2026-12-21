// Progression domain Save v1 slice validator and canonical default factory re-export.

import { progressionSliceSchema, type ProgressionSlice } from '@/core/contracts/progression'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'

export { createDefaultProgressionSlice }

export const progressionSliceValidator: SaveSliceValidator<ProgressionSlice> = {
  sliceKey: 'progression',
  validate(raw: unknown): SaveSliceValidationResult<ProgressionSlice> {
    const cleaned =
      raw && typeof raw === 'object' && !Array.isArray(raw) && 'daCauQuyen' in raw
        ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter(([k]) => k !== 'daCauQuyen'))
        : raw
    const parsed = progressionSliceSchema.safeParse(cleaned)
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
    const value = structuredClone(parsed.data)
    // Breakthrough talents purged in v3.2: clear legacy talent fields on load/migration.
    value.selectedTalentIds = []
    value.pendingBreakthroughTalentChoices = []
    return {
      ok: true,
      value,
      errors: [],
    }
  },
}
