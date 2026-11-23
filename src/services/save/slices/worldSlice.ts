// World domain Save v1 slice validator and default factory.

import { worldSliceSchema, type WorldSlice } from '@/core/contracts/saveSlices'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { STARTER_ZONE_DEF, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'

export function createDefaultWorldSlice(): WorldSlice {
  return {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'south',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
}

export const worldSliceValidator: SaveSliceValidator<WorldSlice> = {
  sliceKey: 'world',
  validate(raw: unknown): SaveSliceValidationResult<WorldSlice> {
    const parsed = worldSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `world.${i.path.join('.')}: ${i.message}` : `world: ${i.message}`,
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
