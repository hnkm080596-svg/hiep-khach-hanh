// Pure data catalog for Sect #3: Ngu Doc Giao (Hanh Moc, Unorthodox, 17d-sect-03-ngu-doc.md).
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

export const NGU_DOC_SECT_ID = 'ngu_doc'

export const NGU_DOC_BUG_TYPES = ['kim_xa', 'xich_yet', 'ngo_cong', 'bang_tam', 'thiem_thu'] as const
export type NguDocBugType = (typeof NGU_DOC_BUG_TYPES)[number]

export const NGU_DOC_RANKS: readonly SectRankDuty[] = [
  { rankId: 'nd_thu_doc_giao_do', requiredContribution: 0 },
  { rankId: 'nd_co_su_mieu_cuong', requiredContribution: 300 },
  { rankId: 'nd_ngu_tien_duong_chu', requiredContribution: 900 },
  { rankId: 'nd_ho_phap_thanh_dan', requiredContribution: 2_000 },
]

export const NGU_DOC_TRIAL_QUEST_IDS: readonly string[] = [
  'nd_trial_herbs',
  'nd_trial_golden_serpent',
  'nd_trial_honey_wine',
]

export const NGU_DOC_CULTIVATION_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'ngudoc_mieu_cuong_dan_co',
    nameKey: 'heartMethods.ngudoc_mieu_cuong_dan_co.name',
    descriptionKey: 'heartMethods.ngudoc_mieu_cuong_dan_co.desc',
    rarity: 'common',
    sectExclusive: true,
    requiredSectId: NGU_DOC_SECT_ID,
    insightPerSecond: 1.15,
    nguCanBonusPerMajorChuThien: {
      strength: 0.08,
      dexterity: 0.14,
      intelligence: 0.11,
      attunement: 0.15,
      vitality: 0.09,
    },
  },
  {
    id: 'ngudoc_ngu_tien_doc_kinh',
    nameKey: 'heartMethods.ngudoc_ngu_tien_doc_kinh.name',
    descriptionKey: 'heartMethods.ngudoc_ngu_tien_doc_kinh.desc',
    rarity: 'legendary',
    sectExclusive: true,
    requiredSectId: NGU_DOC_SECT_ID,
    insightPerSecond: 1.48,
    nguCanBonusPerMajorChuThien: {
      strength: 0.09,
      dexterity: 0.18,
      intelligence: 0.16,
      attunement: 0.22,
      vitality: 0.11,
    },
  },
].map((m) => cultivationHeartMethodDefSchema.parse(m))

function makeNguDocSkill(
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

function makeNguDocNode(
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

function makeNguDocPassiveNode(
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

function makeNguDocBox(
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
    requiredSectId: NGU_DOC_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    nodes: [...nodes],
  })
}

export const NGU_DOC_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeNguDocBox(
    'ngudoc_kim_xa_toa_hon',
    'dual_dagger',
    'dual_dagger',
    [
      makeNguDocSkill('ngo_cong_lien_hoan', 'auto', 'wood', 1.04, 0, 0, 125, 'melee_arc', 68),
      makeNguDocSkill('thiet_cau_cau_hon', 'special', 'wood', 1.54, 15, 4.8, 165, 'single_target', 64),
      makeNguDocSkill('xa_anh_du_than', 'agile', 'physical', 1.2, 10, 5.0, 180, 'dash_strike', 54),
      makeNguDocSkill('van_xa_phuoc_tran', 'ultimate', 'wood', 2.45, 28, 10.8, 170, 'ground_target', 148),
    ],
    [
      makeNguDocNode('nd_kx_potency', 'ailmentPotencyRating', 85, [], 'special'),
      makeNguDocNode('nd_kx_wood_pierce', 'woodPenetration', 7, ['nd_kx_potency'], 'ultimate'),
      makeNguDocPassiveNode('nd_kx_unlock_cong_huong', 'nd_ngu_co_cong_huong', ['nd_kx_potency']),
    ],
  ),
  makeNguDocBox(
    'ngudoc_ham_sa_xa_anh',
    'hidden_flute',
    'hidden_flute',
    [
      makeNguDocSkill('vo_anh_doc_cham', 'auto', 'wood', 1.02, 0, 0, 165, 'single_target', 52),
      makeNguDocSkill('bang_tam_phun_suong', 'special', 'wood', 1.56, 16, 5.0, 165, 'ground_target', 132),
      makeNguDocSkill('thiem_anh_don_bo', 'agile', 'physical', 1.18, 11, 5.4, 175, 'dash_strike', 62),
      makeNguDocSkill('ham_sa_man_thien', 'ultimate', 'wood', 2.42, 30, 11.2, 175, 'melee_arc', 165),
    ],
    [
      makeNguDocNode('nd_hs_wood_power', 'woodPower', 34, [], 'auto'),
      makeNguDocNode('nd_hs_reaction', 'reactionEffectPercent', 0.08, ['nd_hs_wood_power'], 'ultimate'),
      makeNguDocPassiveNode('nd_hs_unlock_thiem_thu', 'nd_thiem_thu_lan_doc', ['nd_hs_wood_power']),
    ],
  ),
  makeNguDocBox(
    'ngudoc_van_co_thuc_tam',
    'dual_dagger',
    'dual_dagger',
    [
      makeNguDocSkill('xich_yet_doc_trao', 'auto', 'wood', 1.07, 0, 0, 82, 'melee_arc', 58),
      makeNguDocSkill('dan_doc_cong_tam', 'special', 'wood', 1.6, 15, 4.6, 115, 'single_target', 72),
      makeNguDocSkill('u_minh_mi_anh', 'agile', 'physical', 1.24, 10, 5.0, 180, 'dash_strike', 56),
      makeNguDocSkill('ngu_doc_quy_nguyen', 'ultimate', 'wood', 2.52, 28, 10.5, 130, 'single_target', 110),
    ],
    [
      makeNguDocNode('nd_vc_crit', 'critRating', 75, [], 'special'),
      makeNguDocNode('nd_vc_skill_dmg', 'skillDamagePercent', 0.07, ['nd_vc_crit'], 'ultimate'),
      makeNguDocPassiveNode('nd_vc_unlock_bang_tam', 'nd_bang_tam_tuyet_mach', ['nd_vc_crit']),
    ],
  ),
]

function makeNguDocPassive(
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
    tags: ['sect', NGU_DOC_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: NGU_DOC_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

export const NGU_DOC_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  dualSealAffixDefSchema.parse({
    affixId: 'affix_sect_ngu_doc_van_co_thuc',
    nameKey: 'dualSealAffixes.affix_sect_ngu_doc_van_co_thuc.name',
    descriptionKey: 'dualSealAffixes.affix_sect_ngu_doc_van_co_thuc.desc',
    tags: ['sect', 'wood', 'poison', 'heal_cut'],
    buildStackOnEvent: 'on_hit',
    triggerEvent: 'on_hit',
    requiredTargetSeal: 'wood',
    requiredTargetSealStacks: 3,
    selfStackId: 'van_co_an',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 10,
    icdSeconds: 5,
    qualificationRequirement: { element: 'wood', minElement: 80 },
    payoff: {
      bonusDamageMightRatio: 0.5,
      bonusDamageElement: 'wood',
      healCutFraction: 0.35,
      slowFraction: 0.2,
      buffDurationSec: 4,
      buffModifiers: [
        { id: 'ds_nd_potency', sourceId: 'affix_sect_ngu_doc_van_co_thuc', sourceType: 'sect', stat: 'ailmentPotencyRating', percent: 0.18 },
      ],
    },
  }),
]

export const NGU_DOC_PASSIVES: readonly SharedPassiveDef[] = [
  makeNguDocPassive('nd_ngu_co_cong_huong', 1, 'woodPower', 42, ['dot', 'wood']),
  makeNguDocPassive('nd_thien_doc_bat_xam', 1, 'dotResistancePercent', 0.14, ['defense']),
  makeNguDocPassive('nd_thiem_thu_lan_doc', 2, 'ailmentPotencyRating', 110, ['dot', 'aoe']),
  makeNguDocPassive('nd_kim_xa_moc_xich', 2, 'woodPenetration', 8, ['offense', 'wood']),
  makeNguDocPassive('nd_bang_tam_tuyet_mach', 2, 'chanceToIgnoreResistance', 0.06, ['offense']),
  makeNguDocPassive('nd_di_doc_cong_doc', 3, 'ailmentPotencyPercent', 0.12, ['dot', 'wood'], ['affix_sect_ngu_doc_van_co_thuc']),
]
