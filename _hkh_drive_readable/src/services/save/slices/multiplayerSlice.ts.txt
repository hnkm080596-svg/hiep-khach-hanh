// Optional Save v1 slice validator for M7 Multiplayer (shards, manual convoy, wanted bounty, duel, co-op).

import {
  createDefaultMultiplayerSlice,
  multiplayerSliceSchema,
  type MultiplayerSlice,
} from '@/core/contracts/multiplayer'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'

export { createDefaultMultiplayerSlice }

export const multiplayerSliceValidator: SaveSliceValidator<MultiplayerSlice> = {
  sliceKey: 'multiplayer',
  validate(raw: unknown): SaveSliceValidationResult<MultiplayerSlice> {
    const parsed = multiplayerSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0
            ? `multiplayer.${i.path.join('.')}: ${i.message}`
            : `multiplayer: ${i.message}`,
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
