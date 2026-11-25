// Pure data catalog for Sect #2: Vo Dang Phai (Hanh Tho, Orthodox, 17c-sect-02-vo-dang.md).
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
import type { RealmId } from '../../../foundation/realm'
import type { SectRankDuty } from '../../MartialSectKit'

export const VO_DANG_SECT_ID = 'vo_dang'

export const VO_DANG_RANKS: readonly SectRankDuty[] = [
  { rankId: 'wd_ngoai_son_de_tu', requiredContribution: 0 },
  { rankId: 'wd_tu_tieu_dao_si', requiredContribution: 300 },
  { rankId: 'wd_chan_vo_ho_phap', requiredContribution: 900 },
  { rankId: 'wd_chan_truyen_chap_su', requiredContribution: 2_000 },
]

export const VO_DANG_TRIAL_QUEST_IDS: readonly string[] = [
  'wd_trial_rescue_foot',
  'wd_trial_zhenwu_45s',
  'wd_trial_seven_heroes_oath',
]

export const VO_DANG_PURITY_CAP_BY_REALM: Readonly<Record<RealmId, number>> = {
  postnatal: 3,
  innate: 10,
  grandmaster: 30,
  great_grandmaster: 90,
  martial_sovereign: 90,
  martial_monarch: 90,
}

export const VO_DANG_CULTIVATION_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'wudang_cuu_duong',
    nameKey: 'heartMethods.wudang_cuu_duong.name',
    descriptionKey: 'heartMethods.wudang_cuu_duong.desc',
    rarity: 'common',
    sectExclusive: true,
    requiredSectId: VO_DANG_SECT_ID,
    insightPerSecond: 1.15,
    nguCanBonusPerMajorChuThien: {
      strength: 0.09,
      dexterity: 0.11,
      intelligence: 0.14,
      attunement: 0.12,
      vitality: 0.12,
    },
  },
  {
    id: 'wudang_thuan_duong_vo_cuc',
    nameKey: 'heartMethods.wudang_thuan_duong_vo_cuc.name',
    descriptionKey: 'heartMethods.wudang_thuan_duong_vo_cuc.desc',
    rarity: 'legendary',
    sectExclusive: true,
    requiredSectId: VO_DANG_SECT_ID,
    insightPerSecond: 1.48,
    nguCanBonusPerMajorChuThien: {
      strength: 0.1,
      dexterity: 0.14,
      intelligence: 0.22,
      attunement: 0.18,
      vitality: 0.18,
    },
  },
].map((m) => cultivationHeartMethodDefSchema.parse(m))

function makeWudangSkill(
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
            { kind: 'physical', ratio: 0.4 },
            { kind: 'element', element, ratio: 0.6 },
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
        stageId: `${skillId}_stage_1`,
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

function makeWudangNode(
  nodeId: string,
  stat: StatKey,
  flat: number,
  prereqs: readonly string[],
  slotTarget: CombatSkillDef['slotId'],
): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'direct_enhancement',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 3,
    insightCostByLevel: [55, 110, 195],
    prerequisiteNodeIds: [...prereqs],
    skillSlotTarget: slotTarget,
    skillDamageBonusPercent: 0.08,
    statModifiers: [{ id: `mod_${nodeId}`, sourceId: nodeId, sourceType: 'sect', stat, flat }],
  }
}

function makeWudangPassiveNode(nodeId: string, passiveId: string, prereqs: readonly string[]): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'passive_unlock',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 1,
    insightCostByLevel: [160],
    prerequisiteNodeIds: [...prereqs],
    statModifiers: [],
    unlocksPassiveId: passiveId,
  }
}

function makeWudangBox(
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
    requiredSectId: VO_DANG_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    nodes: [...nodes],
  })
}

export const VO_DANG_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeWudangBox(
    'wudang_thai_cuc_vo_chieu',
    'sword',
    'sword',
    [
      makeWudangSkill('nhieu_chi_nhu_kiem', 'auto', 'earth', 1.05, 0, 0, 92, 'melee_arc', 64),
      makeWudangSkill('vong_tron_thai_cuc', 'special', 'earth', 1.52, 14, 4.8, 120, 'self_aoe', 92),
      makeWudangSkill('the_van_dap_khong', 'agile', 'physical', 1.22, 10, 5.2, 185, 'dash_strike', 56),
      makeWudangSkill('vo_chieu_kiem_y', 'ultimate', 'earth', 2.42, 28, 10.5, 165, 'ground_target', 140),
    ],
    [
      makeWudangNode('wd_tc_equilibrium', 'maxEarthArmor', 110, [], 'special'),
      makeWudangNode('wd_tc_earth_pierce', 'earthPenetration', 6, ['wd_tc_equilibrium'], 'ultimate'),
      makeWudangPassiveNode('wd_tc_unlock_the_van', 'wd_the_van_nhe_than', ['wd_tc_equilibrium']),
    ],
  ),
  makeWudangBox(
    'wudang_luong_nghi_hoa_kinh',
    'body',
    'fist',
    [
      makeWudangSkill('vo_dang_mien_chuong', 'auto', 'earth', 1.06, 0, 0, 78, 'single_target', 52),
      makeWudangSkill('van_thu_ta_luc', 'special', 'earth', 1.56, 15, 5.0, 110, 'melee_arc', 88),
      makeWudangSkill('lam_tuoc_phan_bo', 'agile', 'physical', 1.2, 10, 5.4, 170, 'dash_strike', 54),
      makeWudangSkill('ho_trao_tuyet_ho', 'ultimate', 'earth', 2.38, 28, 11.0, 145, 'single_target', 110),
    ],
    [
      {
        ...makeWudangNode('wd_ln_mien_kinh', 'defense', 26, [], 'auto'),
        statModifiers: [
          { id: 'mod_wd_ln_mien_kinh', sourceId: 'wd_ln_mien_kinh', sourceType: 'sect', stat: 'defense', flat: 26 },
          { id: 'mod_wd_ln_mien_guard', sourceId: 'wd_ln_mien_kinh', sourceType: 'sect', stat: 'guardRating', flat: 40 },
        ],
      },
      makeWudangNode('wd_ln_earth_armor', 'armorRating', 75, ['wd_ln_mien_kinh'], 'special'),
      makeWudangPassiveNode('wd_ln_unlock_mien_ly', 'wd_mien_ly_tang_cham', ['wd_ln_mien_kinh']),
    ],
  ),
  makeWudangBox(
    'wudang_chan_vo_that_tiet',
    'sword',
    'sword',
    [
      makeWudangSkill('thuan_duong_kiem_khi', 'auto', 'fire', 1.04, 0, 0, 145, 'single_target', 54),
      makeWudangSkill('bat_quai_ngu_khi', 'special', 'earth', 1.54, 16, 4.6, 155, 'ground_target', 115),
      makeWudangSkill('hac_duc_phieu_dieu', 'agile', 'water', 1.22, 11, 5.5, 180, 'dash_strike', 60),
      makeWudangSkill('bac_dau_that_tinh', 'ultimate', 'earth', 2.48, 30, 11.2, 170, 'self_aoe', 148),
    ],
    [
      makeWudangNode('wd_cv_reaction', 'reactionEffectPercent', 0.08, [], 'ultimate'),
      makeWudangNode('wd_cv_mp_regen', 'mpRegenPerSecond', 2.5, ['wd_cv_reaction'], 'special'),
      makeWudangPassiveNode('wd_cv_unlock_bat_quai', 'wd_bat_quai_ho_the', ['wd_cv_reaction']),
    ],
  ),
]

function makeWudangPassive(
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
    tags: ['sect', VO_DANG_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: VO_DANG_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

export const VO_DANG_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  dualSealAffixDefSchema.parse({
    affixId: 'affix_sect_vo_dang_luong_nghi_kiem',
    nameKey: 'dualSealAffixes.affix_sect_vo_dang_luong_nghi_kiem.name',
    descriptionKey: 'dualSealAffixes.affix_sect_vo_dang_luong_nghi_kiem.desc',
    tags: ['sect', 'earth', 'crit', 'agile'],
    buildStackOnEvent: 'on_hit',
    triggerEvent: 'on_agile_cast',
    requiredTargetSeal: 'earth',
    requiredTargetSealStacks: 2,
    selfStackId: 'luong_nghi_y',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 8,
    icdSeconds: 5,
    qualificationRequirement: { element: 'earth', minElement: 80 },
    payoff: {
      cooldownReduceSlot: 'ultimate',
      cooldownReduceSec: 1.5,
      buffDurationSec: 4,
      buffModifiers: [
        { id: 'ds_wd_epen', sourceId: 'affix_sect_vo_dang_luong_nghi_kiem', sourceType: 'sect', stat: 'earthPenetration', flat: 14 },
        { id: 'ds_wd_cdmg', sourceId: 'affix_sect_vo_dang_luong_nghi_kiem', sourceType: 'sect', stat: 'critDamageRating', flat: 90 },
      ],
    },
  }),
]

export const VO_DANG_PASSIVES: readonly SharedPassiveDef[] = [
  makeWudangPassive('wd_the_van_nhe_than', 1, 'moveSpeedMultiplier', 0.08, ['agility']),
  makeWudangPassive('wd_mien_ly_tang_cham', 1, 'earthPenetration', 7, ['offense', 'earth']),
  makeWudangPassive('wd_than_mon_thap_tam', 3, 'critRating', 85, ['offense'], ['affix_sect_vo_dang_luong_nghi_kiem']),
  makeWudangPassive('wd_bat_quai_ho_the', 2, 'maxEarthArmor', 220, ['defense', 'earth']),
  makeWudangPassive('wd_thuan_duong_hoi_khi', 2, 'mpRegenPerSecond', 4.5, ['cultivation']),
  makeWudangPassive('wd_that_tiet_dong_tam', 3, 'reactionEffectPercent', 0.14, ['reaction']),
]
