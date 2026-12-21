// Optional Save v1 slice validator for M6 ClaimResourcePool, 7 Dungeons, and Bestiary contracts.

import { dungeonRewardSliceSchema, type DungeonRewardSlice } from '@/core/contracts/dungeonReward'
import { createDefaultDungeonRewardSlice } from '@/core/dungeon/DungeonSystem'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'

export { createDefaultDungeonRewardSlice }

export const dungeonRewardSliceValidator: SaveSliceValidator<DungeonRewardSlice> = {
  sliceKey: 'dungeonReward',
  validate(raw: unknown): SaveSliceValidationResult<DungeonRewardSlice> {
    const parsed = dungeonRewardSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0
            ? `dungeonReward.${i.path.join('.')}: ${i.message}`
            : `dungeonReward: ${i.message}`,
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
