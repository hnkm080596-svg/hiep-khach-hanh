// Combat domain Save v1 slice validator and default factory (sole authority for equippedCombatKitId).

import { combatSliceSchema, type CombatSlice } from '@/core/contracts/saveSlices'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { VO_MON_BASIC_KIT_ID, VO_MON_BASIC_SKILLS } from '@/data/martial-arts/voMonBasicKit'

export function createDefaultCombatSlice(): CombatSlice {
  const skillLevels: Record<string, number> = {}
  for (const skill of VO_MON_BASIC_SKILLS) {
    skillLevels[skill.skillId] = 1
  }
  return {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels,
    autoCombatEnabled: false,
    autoCastBySlot: {
      auto: true,
      special: true,
      agile: true,
      ultimate: true,
    },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
}

export const combatSliceValidator: SaveSliceValidator<CombatSlice> = {
  sliceKey: 'combat',
  validate(raw: unknown): SaveSliceValidationResult<CombatSlice> {
    const parsed = combatSliceSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        ok: false,
        errors: parsed.error.issues.map((i) =>
          i.path.length > 0 ? `combat.${i.path.join('.')}: ${i.message}` : `combat: ${i.message}`,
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
