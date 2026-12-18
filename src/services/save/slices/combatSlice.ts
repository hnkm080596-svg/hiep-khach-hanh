// Combat domain Save v1 slice validator and default factory (sole authority for equippedCombatKitId).

import { combatSliceSchema, type CombatSlice } from '@/core/contracts/saveSlices'
import type { SaveSliceValidationResult, SaveSliceValidator } from '@/core/foundation/saveContracts'
import { DEFAULT_STARTER_BASIC_SKILL_ID } from '@/core/xinfa/XinfaContracts'
import { VO_MON_BASIC_KIT_ID, VO_MON_BASIC_SKILLS } from '@/data/martial-arts/voMonBasicKit'

const LEGACY_COMBAT_SKILL_REMAP: Readonly<Record<string, string>> = {
  skill_starter_thai_to_truong_quyen: 'skill_basic_quyen_phap',
  skill_starter_khai_son_dao: 'skill_basic_dao_phap',
  skill_starter_luu_tinh_phi_trich: 'skill_basic_am_khi',
  skill_starter_ban_long_con: 'skill_basic_con_phap',
  skill_starter_nguong_nguyet_khuc: 'skill_basic_tieu_phap',
  skill_starter_tam_y_luc_hop_kiem: 'skill_basic_kiem_phap',
}

function normalizeLegacyCombatSkillLevels(levels: Readonly<Record<string, number>>): Record<string, number> {
  const next: Record<string, number> = {}
  for (const [skillId, lv] of Object.entries(levels)) {
    const remapped = LEGACY_COMBAT_SKILL_REMAP[skillId]
    if (remapped) {
      next[remapped] = Math.max(next[remapped] ?? 0, lv)
      continue
    }
    if (skillId.startsWith('skill_starter_') || skillId.startsWith('skill_npc_')) continue
    next[skillId] = lv
  }
  if (Object.keys(next).length === 0) {
    next[DEFAULT_STARTER_BASIC_SKILL_ID] = 1
  }
  return next
}

export function createDefaultCombatSlice(): CombatSlice {
  const skillLevels: Record<string, number> = {}
  for (const skill of VO_MON_BASIC_SKILLS) {
    skillLevels[skill.skillId] = 1
  }
  return {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels,
    autoCombatEnabled: false,
    autoCombatModeV2: true,
    autoCastBySlot: {
      auto: true,
      special: true,
      agile: false,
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
    const normalized = structuredClone(parsed.data)
    normalized.skillLevels = normalizeLegacyCombatSkillLevels(normalized.skillLevels)
    if (normalized.autoCombatModeV2 !== true) {
      normalized.autoCombatEnabled = false
      normalized.autoCombatModeV2 = true
    }
    return {
      ok: true,
      value: normalized,
      errors: [],
    }
  },
}
