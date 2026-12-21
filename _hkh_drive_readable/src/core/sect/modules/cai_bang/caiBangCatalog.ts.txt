// Pure data catalog for Sect #5: Cai Bang (Hanh Hoa, Orthodox, 17f-sect-05-cai-bang.md).
// Defines 2 branches (o_y | tinh_y), 2 Slot-1 Cultivation methods, 3 Slot-2 Combat Boxes,
// 6 Passives, 8 Branch Ranks, and 3 Trial steps.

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

export const CAI_BANG_SECT_ID = 'cai_bang'

export const CAI_BANG_ALL_RANKS: readonly SectRankDuty[] = [
  { rankId: 'cb_oy_1_tui', requiredContribution: 0, branch: 'o_y' },
  { rankId: 'cb_oy_4_tui', requiredContribution: 300, branch: 'o_y' },
  { rankId: 'cb_oy_7_tui', requiredContribution: 900, branch: 'o_y' },
  { rankId: 'cb_oy_9_tui', requiredContribution: 2_000, branch: 'o_y' },
  { rankId: 'cb_ty_1_tui', requiredContribution: 0, branch: 'tinh_y' },
  { rankId: 'cb_ty_4_tui', requiredContribution: 375, branch: 'tinh_y' },
  { rankId: 'cb_ty_7_tui', requiredContribution: 1_125, branch: 'tinh_y' },
  { rankId: 'cb_ty_9_tui', requiredContribution: 2_500, branch: 'tinh_y' },
]

export const CAI_BANG_TRIAL_QUEST_IDS: readonly string[] = [
  'cb_trial_bowl_wine',
  'cb_trial_plum_grove',
  'cb_trial_branch_pouch',
]

export const CAI_BANG_CULTIVATION_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'caibang_hon_thien_cong',
    nameKey: 'heartMethods.caibang_hon_thien_cong.name',
    descriptionKey: 'heartMethods.caibang_hon_thien_cong.desc',
    rarity: 'common',
    sectExclusive: true,
    requiredSectId: CAI_BANG_SECT_ID,
    insightPerSecond: 1.15,
    nguCanBonusPerMajorChuThien: {
      strength: 0.16,
      dexterity: 0.11,
      intelligence: 0.08,
      attunement: 0.1,
      vitality: 0.13,
    },
  },
  {
    id: 'caibang_thien_long_than_cong',
    nameKey: 'heartMethods.caibang_thien_long_than_cong.name',
    descriptionKey: 'heartMethods.caibang_thien_long_than_cong.desc',
    rarity: 'legendary',
    sectExclusive: true,
    requiredSectId: CAI_BANG_SECT_ID,
    insightPerSecond: 1.48,
    nguCanBonusPerMajorChuThien: {
      strength: 0.23,
      dexterity: 0.14,
      intelligence: 0.1,
      attunement: 0.14,
      vitality: 0.18,
    },
  },
].map((m) => cultivationHeartMethodDefSchema.parse(m))

function makeCaiBangSkill(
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
            { kind: 'physical', ratio: 0.35 },
            { kind: 'element', element, ratio: 0.65 },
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

function makeCaiBangNode(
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

function makeCaiBangPassiveNode(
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

function makeCaiBangBox(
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
    requiredSectId: CAI_BANG_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    nodes: [...nodes],
  })
}

export const CAI_BANG_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeCaiBangBox(
    'caibang_hang_long_thap_bat',
    'palm',
    'fist',
    [
      makeCaiBangSkill('kien_long_tai_dien', 'auto', 'fire', 1.08, 0, 0, 86, 'melee_arc', 72),
      makeCaiBangSkill('phi_long_tai_thien', 'special', 'fire', 1.66, 20, 4.6, 130, 'ground_target', 112),
      makeCaiBangSkill('tiem_long_vat_dung', 'agile', 'physical', 1.24, 12, 5.0, 175, 'dash_strike', 60),
      makeCaiBangSkill('khang_long_huu_hoi', 'ultimate', 'fire', 2.65, 36, 10.2, 135, 'melee_arc', 140),
    ],
    [
      makeCaiBangNode('cb_hl_fire_pen', 'firePenetration', 8, [], 'special'),
      makeCaiBangNode('cb_hl_might', 'might', 28, ['cb_hl_fire_pen'], 'ultimate'),
      makeCaiBangPassiveNode('cb_hl_unlock_liet_diem', 'cb_hang_long_liet_diem', ['cb_hl_fire_pen']),
    ],
  ),
  makeCaiBangBox(
    'caibang_da_cau_bong_phap',
    'spear_staff',
    'spear_staff',
    [
      makeCaiBangSkill('trien_tu_bong_quyet', 'auto', 'physical', 1.05, 0, 0, 102, 'melee_arc', 68),
      makeCaiBangSkill('ban_tu_quet_nga', 'special', 'physical', 1.54, 14, 4.8, 115, 'melee_arc', 95),
      makeCaiBangSkill('thieu_dan_xuyen_tran', 'agile', 'fire', 1.22, 10, 5.2, 185, 'dash_strike', 58),
      makeCaiBangSkill('thien_ha_vo_cau', 'ultimate', 'fire', 2.44, 28, 10.6, 135, 'self_aoe', 152),
    ],
    [
      makeCaiBangNode('cb_dc_accuracy', 'accuracyRating', 85, [], 'special'),
      makeCaiBangNode('cb_dc_cdr', 'cooldownReductionPercent', 0.06, ['cb_dc_accuracy'], 'ultimate'),
      makeCaiBangPassiveNode('cb_dc_unlock_da_cau', 'cb_da_cau_bat_quyet', ['cb_dc_accuracy']),
    ],
  ),
  makeCaiBangBox(
    'caibang_tuy_hoa_lien_hoa',
    'body',
    'fist',
    [
      makeCaiBangSkill('lien_hoa_hoa_chuong', 'auto', 'fire', 1.04, 0, 0, 130, 'single_target', 58),
      makeCaiBangSkill('phun_tuu_thanh_hoa', 'special', 'fire', 1.58, 16, 4.8, 155, 'ground_target', 130),
      makeCaiBangSkill('tuy_bo_dao_dien', 'agile', 'physical', 1.2, 10, 5.0, 180, 'dash_strike', 60),
      makeCaiBangSkill('bat_tien_phan_thien', 'ultimate', 'fire', 2.48, 30, 11.0, 145, 'self_aoe', 160),
    ],
    [
      makeCaiBangNode('cb_th_fire_power', 'firePower', 36, [], 'auto'),
      makeCaiBangNode('cb_th_reaction', 'reactionEffectPercent', 0.09, ['cb_th_fire_power'], 'ultimate'),
      makeCaiBangPassiveNode('cb_th_unlock_tuy_y', 'cb_tuy_y_hao_khi', ['cb_th_fire_power']),
    ],
  ),
]

function makeCaiBangPassive(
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
    tags: ['sect', CAI_BANG_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: CAI_BANG_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

export const CAI_BANG_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  dualSealAffixDefSchema.parse({
    affixId: 'affix_sect_cai_bang_khang_long_pha',
    nameKey: 'dualSealAffixes.affix_sect_cai_bang_khang_long_pha.name',
    descriptionKey: 'dualSealAffixes.affix_sect_cai_bang_khang_long_pha.desc',
    tags: ['sect', 'fire', 'crit', 'burst'],
    buildStackOnEvent: 'on_hit',
    triggerEvent: 'on_crit',
    requiredTargetSeal: 'fire',
    requiredTargetSealStacks: 2,
    selfStackId: 'long_khi_cuong',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 9,
    icdSeconds: 5,
    qualificationRequirement: { element: 'fire', minElement: 80 },
    payoff: {
      bonusDamageMightRatio: 0.65,
      bonusDamageElement: 'fire',
      cooldownReduceSlot: 'special',
      cooldownReduceSec: 1.2,
      buffDurationSec: 4,
      buffModifiers: [
        { id: 'ds_cb_fpen', sourceId: 'affix_sect_cai_bang_khang_long_pha', sourceType: 'sect', stat: 'firePenetration', flat: 14 },
        { id: 'ds_cb_might', sourceId: 'affix_sect_cai_bang_khang_long_pha', sourceType: 'sect', stat: 'might', percent: 0.12 },
      ],
    },
  }),
]

export const CAI_BANG_PASSIVES: readonly SharedPassiveDef[] = [
  makeCaiBangPassive('cb_hang_long_liet_diem', 3, 'firePenetration', 8, ['offense', 'fire'], ['affix_sect_cai_bang_khang_long_pha']),
  makeCaiBangPassive('cb_da_cau_bat_quyet', 1, 'accuracyRating', 90, ['control']),
  makeCaiBangPassive('cb_tuy_y_hao_khi', 2, 'firePower', 44, ['offense', 'fire']),
  makeCaiBangPassive('cb_khieu_hoa_ke_khi', 2, 'healingEffectivenessPercent', 0.1, ['food', 'fire']),
  makeCaiBangPassive('cb_nguoi_an_may_tinh_bao', 2, 'moveSpeedMultiplier', 0.07, ['intel']),
  makeCaiBangPassive('cb_hon_thien_bat_khuat', 3, 'wardMax', 240, ['defense', 'fire']),
]
