// Player domain Save v1 slice validator and default factory (decimal FiveBaseStats + insight/stamina).

import { DEFAULT_HERO_SPRITE_PACK_ID } from '@/core/character/CharacterCreationSystem'
import { createDefaultJianghuProfile } from '@/core/contracts/jianghu'
import { playerSliceSchema, type PlayerSlice } from '@/core/contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { createDefaultMartialSectId } from '@/core/sect/MartialSectRegistry'
import { DEFAULT_ORIGIN_ID } from '@/data/character/originsCatalog'
import { VO_MON_BASE_INSIGHT_PER_SECOND } from '@/data/martial-arts/voMonBasicKit'

const DEFAULT_STARTER_SPRITE_PACK_ID = DEFAULT_HERO_SPRITE_PACK_ID
const BASE_POSTNATAL_STAMINA_MAX = 480

export function createDefaultPlayerSlice(nowMs = 0): PlayerSlice {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  return {
    realmId: 'postnatal',
    sectId: createDefaultMartialSectId(),
    baseStats: { ...DEFAULT_FIVE_BASE_STATS },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    onlineChuThienUtcDay: 0,
    onlineChuThienSecToday: 0,
    insightPerSecondBase: VO_MON_BASE_INSIGHT_PER_SECOND,
    staminaCurrent: BASE_POSTNATAL_STAMINA_MAX,
    staminaMax: BASE_POSTNATAL_STAMINA_MAX,
    staminaLastRefillMs: safeNow,
    spritePackId: DEFAULT_STARTER_SPRITE_PACK_ID,
    originId: DEFAULT_ORIGIN_ID,
    realmRecalibratedV35: true,
    jianghu: createDefaultJianghuProfile(),
  }
}

export const playerSliceValidator: SaveSliceValidator<PlayerSlice> = {
  sliceKey: 'player',
  validate(raw: unknown): SaveSliceValidationResult<PlayerSlice> {
    const parsed = playerSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `player.${i.path.join('.')}: ${i.message}` : `player: ${i.message}`,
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
