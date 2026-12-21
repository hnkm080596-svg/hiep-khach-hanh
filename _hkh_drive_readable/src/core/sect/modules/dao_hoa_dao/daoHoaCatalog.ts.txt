// Pure data catalog for Sect #4: Dao Hoa Dao (Hanh Thuy, Neutral, 17e-sect-04-dao-hoa-dao.md).
// Defines 2 Slot-1 Cultivation methods, 3 Slot-2 Combat Boxes, 6 Passives, 4 Ranks, and 3 Trial steps.

import type { CombatSkillDef } from '../../../contracts/combat'
import { dualSealAffixDefSchema, type DualSealAffixDef } from '../../../contracts/dualSealAffix'
import {
  combatHeartMethodDefSchema,
  cultivationHeartMethodDefSchema,
  sharedPassiveDefSchema,
  type CombatBoxArchetype,
  type CombatHeartMethodDef,
  type CultivationHeartMethodDef,
  type HeartMethodNodeDef,
  type SharedPassiveDef,
} from '../../../contracts/progression'
import type { WeaponQualificationKey } from '../../../contracts/qualifications'
import type { StatKey } from '../../../contracts/stats'
import type { ElementType } from '../../../foundation/element'
import type { SectRankDuty } from '../../MartialSectKit'

export const DAO_HOA_SECT_ID = 'dao_hoa_dao'

export const DAO_HOA_BOUND_PILL_RECIPE_ID = 'bound_cuu_hoa_ngoc_lo_hoan'

export const DAO_HOA_RANKS: readonly SectRankDuty[] = [
  { rankId: 'dh_khach_thanh_dao', requiredContribution: 0 },
  { rankId: 'dh_ngoai_mon_quy_van', requiredContribution: 300 },
  { rankId: 'dh_de_tu_dong_ta', requiredContribution: 900 },
  { rankId: 'dh_chan_truyen_bat_quai', requiredContribution: 2_000 },
]

export const DAO_HOA_TRIAL_QUEST_IDS: readonly string[] = [
  'dh_trial_maze',
  'dh_trial_flute_30s',
  'dh_trial_hundred_arts',
]

export const DAO_HOA_CULTIVATION_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'daohoa_dong_hai_bich_ba',
    nameKey: 'heartMethods.daohoa_dong_hai_bich_ba.name',
    descriptionKey: 'heartMethods.daohoa_dong_hai_bich_ba.desc',
    rarity: 'common',
    sectExclusive: true,
    requiredSectId: DAO_HOA_SECT_ID,
    insightPerSecond: 1.15,
    nguCanBonusPerMajorChuThien: {
      strength: 0.08,
      dexterity: 0.14,
      intelligence: 0.16,
      attunement: 0.12,
      vitality: 0.08,
    },
  },
  {
    id: 'daohoa_cuu_cung_ky_mon',
    nameKey: 'heartMethods.daohoa_cuu_cung_ky_mon.name',
    descriptionKey: 'heartMethods.daohoa_cuu_cung_ky_mon.desc',
    rarity: 'legendary',
    sectExclusive: true,
    requiredSectId: DAO_HOA_SECT_ID,
    insightPerSecond: 1.48,
    nguCanBonusPerMajorChuThien: {
      strength: 0.09,
      dexterity: 0.18,
      intelligence: 0.24,
      attunement: 0.16,
      vitality: 0.1,
    },
  },
].map((m) => cultivationHeartMethodDefSchema.parse(m))

function makeDaoHoaSkill(
  skillId: string,
  slotId: CombatSkillDef['slotId'],
  element: ElementType | 'physical',
  powerMultiplier: number,
  mpCost: number,
  cooldownSec: number,
  engageRangePx: number,
  targetingMode: CombatSkillDef['stages'][number]['targetingMode'],
  aoeRadiusPx: number,
): CombatSkillDef {
  return {
    skillId,
    slotId,
    nameKey: `skills.${skillId}.name`,
    descriptionKey: `skills.${skillId}.desc`,
    element,
    damageType: element === 'physical' ? 'physical' : 'elemental',
    damageComponents:
      element === 'physical'
        ? [{ kind: 'physical', ratio: 1 }]
        : [
            { kind: 'physical', ratio: 0.3 },
            { kind: 'element', element, ratio: 0.7 },
          ],
    powerMultiplier,
    mpCost,
    cooldownSec,
    engageRangePx,
    ...(element === 'physical' ? {} : { sealElement: element, sealStacksToAdd: 1 }),
    canTriggerReactions: element !== 'physical',
    comboExecutionMode: 'per_cast_cycle',
    audioId: 'gl_skill_empty_001',
    stages: [
      {
        stageId: `${skillId}_s1`,
        animKey: 'attack',
        animFrames: 8,
        animFps: 16,
        contactFrame: 4,
        stagePowerRatio: 1,
        targetingMode,
        forwardGroundOffsetPx: 30,
        defaultAoeRadiusPx: aoeRadiusPx,
        ...(targetingMode === 'melee_arc' ? { arcAngleDeg: 145 } : {}),
        ...(targetingMode === 'dash_strike' ? { dashDistancePx: Math.min(185, engageRangePx) } : {}),
        vfx: {
          burstKind: `${skillId}_fx`,
          vfxPackId: slotId === 'ultimate' ? 'vfx_wuxing_burst' : 'vfx_slash_basic',
          vfxFps: 24,
          vfxStartFrame: 0,
          vfxEndFrame: 10,
          vfxPeakFrame: 4,
          anchorPlane: slotId === 'ultimate' ? 'ground_25d' : 'body_25d',
          verticalOffsetPx: 0,
          worldScale: slotId === 'ultimate' ? 1.5 : 1.0,
        },
      },
    ],
  }
}

function makeDaoHoaNode(
  nodeId: string,
  stat: StatKey,
  flat: number,
  prerequisiteNodeIds: readonly string[],
  targetSlotId?: CombatSkillDef['slotId'],
): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'direct_enhancement',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 3,
    insightCostByLevel: [110, 220, 380],
    prerequisiteNodeIds: [...prerequisiteNodeIds],
    ...(targetSlotId ? { skillSlotTarget: targetSlotId, skillDamageBonusPercent: 0.08 } : {}),
    statModifiers: [{ id: `mod_${nodeId}`, sourceId: nodeId, sourceType: 'sect', stat, flat }],
  }
}

function makeDaoHoaPassiveNode(
  nodeId: string,
  passiveId: string,
  prerequisiteNodeIds: readonly string[],
): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'passive_unlock',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 1,
    insightCostByLevel: [240],
    prerequisiteNodeIds: [...prerequisiteNodeIds],
    statModifiers: [],
    unlocksPassiveId: passiveId,
  }
}

function makeDaoHoaBox(
  id: string,
  archetype: CombatBoxArchetype,
  weaponQualification: WeaponQualificationKey,
  skills: readonly CombatSkillDef[],
  nodes: readonly HeartMethodNodeDef[],
): CombatHeartMethodDef {
  return combatHeartMethodDefSchema.parse({
    id,
    nameKey: `heartMethods.${id}.name`,
    descriptionKey: `heartMethods.${id}.desc`,
    rarity: 'epic',
    archetype,
    weaponQualification,
    sectExclusive: true,
    requiredSectId: DAO_HOA_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    nodes: [...nodes],
  })
}

export const DAO_HOA_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeDaoHoaBox(
    'daohoa_bich_hai_trieu_sinh',
    'hidden_flute',
    'hidden_flute',
    [
      makeDaoHoaSkill('ngoc_tieu_diem_khi', 'auto', 'water', 1.03, 0, 0, 155, 'single_target', 56),
      makeDaoHoaSkill('bich_hai_khuc', 'special', 'water', 1.56, 16, 5.0, 175, 'self_aoe', 142),
      makeDaoHoaSkill('lac_hoa_don_anh', 'agile', 'physical', 1.2, 10, 5.2, 185, 'dash_strike', 56),
      makeDaoHoaSkill('cuu_cung_ky_mon', 'ultimate', 'water', 2.46, 30, 11.2, 170, 'ground_target', 165),
    ],
    [
      makeDaoHoaNode('dh_bh_intel', 'intelligence', 12, [], 'special'),
      makeDaoHoaNode('dh_bh_water_pen', 'waterPenetration', 7, ['dh_bh_intel'], 'ultimate'),
      makeDaoHoaPassiveNode('dh_bh_unlock_bat_quai', 'dh_ky_mon_bat_quai', ['dh_bh_intel']),
    ],
  ),
  makeDaoHoaBox(
    'daohoa_dan_chi_lan_hoa',
    'hidden_flute',
    'hidden_flute',
    [
      makeDaoHoaSkill('lan_hoa_phat_huyet', 'auto', 'water', 1.06, 0, 0, 120, 'single_target', 52),
      makeDaoHoaSkill('dan_chi_xuyen_van', 'special', 'water', 1.62, 15, 4.8, 180, 'single_target', 60),
      makeDaoHoaSkill('don_giap_hoan_vi', 'agile', 'physical', 1.22, 10, 5.0, 190, 'dash_strike', 54),
      makeDaoHoaSkill('man_thien_tinh_dau', 'ultimate', 'water', 2.44, 28, 10.6, 175, 'ground_target', 135),
    ],
    [
      makeDaoHoaNode('dh_dc_crit', 'critRating', 80, [], 'special'),
      makeDaoHoaNode('dh_dc_crit_dmg', 'criticalDamage', 0.14, ['dh_dc_crit'], 'ultimate'),
      makeDaoHoaPassiveNode('dh_dc_unlock_lan_hoa', 'dh_lan_hoa_diem_huyet', ['dh_dc_crit']),
    ],
  ),
  makeDaoHoaBox(
    'daohoa_lac_anh_bich_ba',
    'sword',
    'sword',
    [
      makeDaoHoaSkill('lac_anh_phat_lieu', 'auto', 'water', 1.05, 0, 0, 96, 'melee_arc', 72),
      makeDaoHoaSkill('tao_diep_lien_hoan', 'special', 'physical', 1.54, 14, 4.6, 110, 'melee_arc', 86),
      makeDaoHoaSkill('dap_ba_lang_hu', 'agile', 'water', 1.24, 10, 5.0, 185, 'dash_strike', 62),
      { ...makeDaoHoaSkill('ngoc_tieu_lac_anh', 'ultimate', 'water', 2.42, 28, 10.8, 140, 'self_aoe', 148), weaponQualification: 'hidden_flute' },
    ],
    [
      makeDaoHoaNode('dh_la_water_power', 'waterPower', 34, [], 'auto'),
      makeDaoHoaNode('dh_la_reaction', 'reactionEffectPercent', 0.08, ['dh_la_water_power'], 'ultimate'),
      makeDaoHoaPassiveNode('dh_la_unlock_ao_anh', 'dh_ao_anh_dao_hoa', ['dh_la_water_power']),
    ],
  ),
]

function makeDaoHoaPassive(
  passiveId: string,
  passiveWeight: 1 | 2 | 3,
  stat: StatKey,
  flat: number,
  extraTags: readonly string[],
  conditionalAffixIds?: readonly string[],
): SharedPassiveDef {
  return sharedPassiveDefSchema.parse({
    passiveId,
    nameKey: `passives.${passiveId}.name`,
    descriptionKey: `passives.${passiveId}.desc`,
    tags: ['sect', DAO_HOA_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: DAO_HOA_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

export const DAO_HOA_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  dualSealAffixDefSchema.parse({
    affixId: 'affix_sect_dao_hoa_bich_hai_am',
    nameKey: 'dualSealAffixes.affix_sect_dao_hoa_bich_hai_am.name',
    descriptionKey: 'dualSealAffixes.affix_sect_dao_hoa_bich_hai_am.desc',
    tags: ['sect', 'water', 'control', 'mp_burn'],
    buildStackOnEvent: 'on_skill_cast',
    triggerEvent: 'on_hit',
    requiredTargetSeal: 'water',
    requiredTargetSealStacks: 2,
    selfStackId: 'bich_hai_van',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 9,
    icdSeconds: 4.5,
    qualificationRequirement: { element: 'water', minElement: 80 },
    payoff: {
      targetMpDrainMaxRatio: 0.06,
      restoreMpMaxRatio: 0.06,
      slowFraction: 0.28,
      buffDurationSec: 3.5,
      buffModifiers: [
        { id: 'ds_dh_potency', sourceId: 'affix_sect_dao_hoa_bich_hai_am', sourceType: 'sect', stat: 'ailmentPotencyRating', percent: 0.15 },
      ],
    },
  }),
]

export const DAO_HOA_PASSIVES: readonly SharedPassiveDef[] = [
  makeDaoHoaPassive('dh_ky_mon_bat_quai', 1, 'waterPower', 38, ['formation', 'water']),
  makeDaoHoaPassive('dh_bich_hai_am_luat', 3, 'chanceToIgnoreResistance', 0.06, ['channel'], ['affix_sect_dao_hoa_bich_hai_am']),
  makeDaoHoaPassive('dh_lan_hoa_diem_huyet', 2, 'critDamageRating', 95, ['offense']),
  makeDaoHoaPassive('dh_bach_nghe_thong_thien', 2, 'intelligence', 18, ['profession', 'synergy']),
  makeDaoHoaPassive('dh_ao_anh_dao_hoa', 2, 'wardMax', 190, ['defense', 'water']),
  makeDaoHoaPassive('dh_nghich_chuyen_ngu_hanh', 3, 'reactionEffectPercent', 0.15, ['reaction']),
]
