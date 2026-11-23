// Complete 12 Decoupled Cross-Tier Wuxia Equipment Sets with 36 activeBonuses (Ch. #12).
// Every bonus runs in real-time seconds via EquipmentSetCombatRunner and works across all gear tiers.

import {
  equipmentSetDefSchema,
  type EquipmentSetDef,
  type SetActiveBonusDescriptor,
} from '../../core/contracts/equipment'
import type { StatKey } from '../../core/contracts/stats'

function makeBonus(
  threshold: 2 | 4 | 6,
  effectId: string,
  triggerEvent: SetActiveBonusDescriptor['triggerEvent'],
  cooldownSec: number,
  durationSec: number,
  damageScaleCoeff: number,
  scaleSource: SetActiveBonusDescriptor['scaleSource'],
  mods: readonly { readonly stat: StatKey; readonly percent?: number; readonly flat?: number }[] = [],
): SetActiveBonusDescriptor {
  return {
    threshold,
    effectId,
    descriptionKey: `equipment.sets.bonuses.${effectId}.desc`,
    triggerEvent,
    cooldownSec,
    durationSec,
    damageScaleCoeff,
    scaleSource,
    passiveModifiers: mods.map((m, idx) => ({
      id: `set_mod_${effectId}_${idx}`,
      sourceId: effectId,
      sourceType: 'equipment' as const,
      stat: m.stat,
      ...(m.percent !== undefined ? { percent: m.percent } : {}),
      ...(m.flat !== undefined ? { flat: m.flat } : {}),
    })),
  }
}

const RAW_EQUIPMENT_SETS: readonly EquipmentSetDef[] = [
  // Group I: Shenfa & Crit (Kinh Phong, Lang Ba, Tuyet Anh)
  {
    setId: 'kinh_phong',
    nameKey: 'equipment.sets.kinh_phong.name',
    archetypeLabelKey: 'equipment.sets.archetypes.shenfa_crit',
    bonuses: [
      makeBonus(2, 'kinh_phong_2', 'on_hit', 5, 4, 0, 'physical', [{ stat: 'moveSpeedMultiplier', percent: 0.1 }]),
      makeBonus(4, 'kinh_phong_4', 'on_crit', 4.5, 0, 0.5, 'physical'),
      makeBonus(6, 'kinh_phong_6', 'on_crit', 5, 4, 0.8, 'physical', [{ stat: 'speed', percent: 0.12 }]),
    ],
  },
  {
    setId: 'lang_ba',
    nameKey: 'equipment.sets.lang_ba.name',
    archetypeLabelKey: 'equipment.sets.archetypes.shenfa_crit',
    bonuses: [
      makeBonus(2, 'lang_ba_2', 'on_agile_cast', 6, 4, 0, 'physical', [{ stat: 'evasionRating', percent: 0.15 }]),
      makeBonus(4, 'lang_ba_4', 'on_agile_cast', 4.5, 4, 0.55, 'physical', [{ stat: 'chanceToIgnoreResistance', flat: 0.15 }]),
      makeBonus(6, 'lang_ba_6', 'on_crit', 4.5, 0.5, 0.85, 'physical'),
    ],
  },
  {
    setId: 'tuyet_anh',
    nameKey: 'equipment.sets.tuyet_anh.name',
    archetypeLabelKey: 'equipment.sets.archetypes.shenfa_crit',
    bonuses: [
      makeBonus(2, 'tuyet_anh_2', 'on_crit', 6, 4, 0, 'physical', [{ stat: 'critRating', percent: 0.12 }]),
      makeBonus(4, 'tuyet_anh_4', 'on_crit', 4.5, 3, 0.55, 'physical'),
      makeBonus(6, 'tuyet_anh_6', 'on_crit', 5, 0, 0.85, 'physical', [{ stat: 'cooldownReductionPercent', flat: 0.05 }]),
    ],
  },

  // Group II: Internal & Wu Xing Reactions (Ngu Khi, Han Suong, Am Duong)
  {
    setId: 'ngu_khi',
    nameKey: 'equipment.sets.ngu_khi.name',
    archetypeLabelKey: 'equipment.sets.archetypes.internal_wuxing',
    bonuses: [
      makeBonus(2, 'ngu_khi_2', 'on_skill_cast', 5, 0, 0.06, 'max_mp'),
      makeBonus(4, 'ngu_khi_4', 'on_hit', 4.5, 0, 0.5, 'elemental'),
      makeBonus(6, 'ngu_khi_6', 'on_reaction_triggered', 5, 0, 0.8, 'elemental'),
    ],
  },
  {
    setId: 'han_suong',
    nameKey: 'equipment.sets.han_suong.name',
    archetypeLabelKey: 'equipment.sets.archetypes.internal_wuxing',
    bonuses: [
      makeBonus(2, 'han_suong_2', 'on_skill_cast', 6, 4, 0, 'elemental', [{ stat: 'ailmentPotencyRating', percent: 0.12 }]),
      makeBonus(4, 'han_suong_4', 'on_hit', 5, 2.5, 0.5, 'elemental'),
      makeBonus(6, 'han_suong_6', 'on_reaction_triggered', 6, 3, 0.8, 'elemental'),
    ],
  },
  {
    setId: 'am_duong',
    nameKey: 'equipment.sets.am_duong.name',
    archetypeLabelKey: 'equipment.sets.archetypes.internal_wuxing',
    bonuses: [
      makeBonus(2, 'am_duong_2', 'on_skill_cast', 5, 4, 0.05, 'max_mp', [{ stat: 'primordialPower', percent: 0.1 }]),
      makeBonus(4, 'am_duong_4', 'on_reaction_triggered', 4.5, 5, 0.55, 'elemental', [{ stat: 'chanceToIgnoreResistance', flat: 0.12 }]),
      makeBonus(6, 'am_duong_6', 'on_reaction_triggered', 5.5, 0, 0.85, 'elemental'),
    ],
  },

  // Group III: Body Guard & Reflect (Huyen Thiet, Ban Thach, Kim Cang)
  {
    setId: 'huyen_thiet',
    nameKey: 'equipment.sets.huyen_thiet.name',
    archetypeLabelKey: 'equipment.sets.archetypes.guard_reflect',
    bonuses: [
      makeBonus(2, 'huyen_thiet_2', 'on_damage_taken', 7, 4, 0.09, 'max_hp'),
      makeBonus(4, 'huyen_thiet_4', 'on_damage_taken', 6, 4, 0, 'max_hp', [{ stat: 'armorRating', percent: 0.15 }]),
      makeBonus(6, 'huyen_thiet_6', 'on_damage_taken', 5, 0, 0.75, 'physical'),
    ],
  },
  {
    setId: 'ban_thach',
    nameKey: 'equipment.sets.ban_thach.name',
    archetypeLabelKey: 'equipment.sets.archetypes.guard_reflect',
    bonuses: [
      makeBonus(2, 'ban_thach_2', 'on_damage_taken', 7, 4, 0.09, 'max_hp'),
      makeBonus(4, 'ban_thach_4', 'on_hit', 4.5, 2, 0.5, 'physical'),
      makeBonus(6, 'ban_thach_6', 'on_periodic', 6, 5, 0.8, 'physical'),
    ],
  },
  {
    setId: 'kim_cang',
    nameKey: 'equipment.sets.kim_cang.name',
    archetypeLabelKey: 'equipment.sets.archetypes.guard_reflect',
    bonuses: [
      makeBonus(2, 'kim_cang_2', 'on_damage_taken', 6.5, 4, 0.09, 'max_hp', [{ stat: 'ailmentResistRating', percent: 0.12 }]),
      makeBonus(4, 'kim_cang_4', 'on_hit', 4.5, 0, 0.55, 'physical'),
      makeBonus(6, 'kim_cang_6', 'on_damage_taken', 8, 3, 0.85, 'physical'),
    ],
  },

  // Group IV: Jianghu Versatile (Du Hiep, Pha Tran, Can Khon)
  {
    setId: 'du_hiep',
    nameKey: 'equipment.sets.du_hiep.name',
    archetypeLabelKey: 'equipment.sets.archetypes.jianghu_versatile',
    bonuses: [
      makeBonus(2, 'du_hiep_2', 'on_hit', 5, 4, 0, 'highest', [
        { stat: 'moveSpeedMultiplier', percent: 0.08 },
        { stat: 'accuracyRating', percent: 0.1 },
      ]),
      makeBonus(4, 'du_hiep_4', 'on_hit', 4.5, 0, 0.5, 'highest'),
      makeBonus(6, 'du_hiep_6', 'on_hit', 5, 0, 0.75, 'highest'),
    ],
  },
  {
    setId: 'pha_tran',
    nameKey: 'equipment.sets.pha_tran.name',
    archetypeLabelKey: 'equipment.sets.archetypes.jianghu_versatile',
    bonuses: [
      makeBonus(2, 'pha_tran_2', 'on_hit', 5.5, 4, 0, 'highest', [
        { stat: 'evasionRating', percent: 0.1 },
        { stat: 'moveSpeedMultiplier', percent: 0.08 },
      ]),
      makeBonus(4, 'pha_tran_4', 'on_hit', 4.5, 0, 0.65, 'highest'),
      makeBonus(6, 'pha_tran_6', 'on_hit', 5, 4, 0.8, 'highest', [{ stat: 'might', percent: 0.12 }]),
    ],
  },
  {
    setId: 'can_khon',
    nameKey: 'equipment.sets.can_khon.name',
    archetypeLabelKey: 'equipment.sets.archetypes.jianghu_versatile',
    bonuses: [
      makeBonus(2, 'can_khon_2', 'on_hit', 5, 4, 0, 'highest', [
        { stat: 'speed', percent: 0.1 },
        { stat: 'evasionRating', percent: 0.1 },
      ]),
      makeBonus(4, 'can_khon_4', 'on_combo_3_skills', 4.5, 0, 0.6, 'highest'),
      makeBonus(6, 'can_khon_6', 'on_skill_cast', 5.5, 0, 0.85, 'highest'),
    ],
  },
]

export const EQUIPMENT_SET_CATALOG: readonly EquipmentSetDef[] = RAW_EQUIPMENT_SETS.map((def) =>
  equipmentSetDefSchema.parse(def),
)

export const EQUIPMENT_SET_BY_ID: ReadonlyMap<string, EquipmentSetDef> = new Map(
  EQUIPMENT_SET_CATALOG.map((def) => [def.setId, def]),
)
