// Pure data catalog for Sect #1: Thieu Lam Tu (Hanh Kim, Orthodox, 17b-sect-01-thieu-lam.md).
// Defines 3 Slot-1 Cultivation methods, 3 Slot-2 Combat Boxes, 8 72-Tuyet-Ky Passives, and dual rank ladders.

import type { CombatSkillDef } from '../../../contracts/combat'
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
import type { StatKey } from '../../../contracts/stats'
import type { ElementType } from '../../../foundation/element'
import type { SectRankDuty } from '../../MartialSectKit'

export const THIEU_LAM_SECT_ID = 'thieu_lam'

const THIEU_LAM_XUAT_GIA_RANKS: readonly SectRankDuty[] = [
  { rankId: 'tl_sa_di', requiredContribution: 0, branch: 'xuat_gia' },
  { rankId: 'tl_tang_nhan_la_han', requiredContribution: 300, branch: 'xuat_gia' },
  { rankId: 'tl_tang_luc_dat_ma', requiredContribution: 900, branch: 'xuat_gia' },
  { rankId: 'tl_thu_toa_duong', requiredContribution: 2_000, branch: 'xuat_gia' },
]

const THIEU_LAM_TUC_GIA_RANKS: readonly SectRankDuty[] = [
  { rankId: 'tl_ky_danh_de_tu', requiredContribution: 0, branch: 'tuc_gia' },
  { rankId: 'tl_ngoai_vien_vo_si', requiredContribution: 300, branch: 'tuc_gia' },
  { rankId: 'tl_ngoai_vien_ho_phap', requiredContribution: 900, branch: 'tuc_gia' },
  { rankId: 'tl_dai_ho_phap', requiredContribution: 2_000, branch: 'tuc_gia' },
]

export const THIEU_LAM_ALL_RANKS: readonly SectRankDuty[] = [
  ...THIEU_LAM_XUAT_GIA_RANKS,
  ...THIEU_LAM_TUC_GIA_RANKS,
]

export const THIEU_LAM_UPPER_TIER_PASSIVES: readonly string[] = [
  'tl_kim_chung_trao',
  'tl_niem_hoa_chi',
  'tl_nhat_chi_thien',
]

export const THIEU_LAM_CULTIVATION_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'shaolin_la_han_tam_phap',
    nameKey: 'heartMethods.shaolin_la_han_tam_phap.name',
    descriptionKey: 'heartMethods.shaolin_la_han_tam_phap.desc',
    rarity: 'common',
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    insightPerSecond: 1.15,
    nguCanBonusPerMajorChuThien: { strength: 0.14, dexterity: 0.1, intelligence: 0.08, attunement: 0.08, vitality: 0.15 },
  },
  {
    id: 'shaolin_dich_can_kinh',
    nameKey: 'heartMethods.shaolin_dich_can_kinh.name',
    descriptionKey: 'heartMethods.shaolin_dich_can_kinh.desc',
    rarity: 'legendary',
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    insightPerSecond: 1.45,
    nguCanBonusPerMajorChuThien: { strength: 0.14, dexterity: 0.12, intelligence: 0.12, attunement: 0.14, vitality: 0.24 },
  },
  {
    id: 'shaolin_kim_cang_pha_tran',
    nameKey: 'heartMethods.shaolin_kim_cang_pha_tran.name',
    descriptionKey: 'heartMethods.shaolin_kim_cang_pha_tran.desc',
    rarity: 'epic',
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    insightPerSecond: 1.28,
    nguCanBonusPerMajorChuThien: { strength: 0.22, dexterity: 0.18, intelligence: 0.08, attunement: 0.08, vitality: 0.14 },
  },
].map((m) => cultivationHeartMethodDefSchema.parse(m))

function makeShaolinSkill(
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
            { kind: 'physical', ratio: 0.5 },
            { kind: 'element', element, ratio: 0.5 },
          ],
    powerMultiplier,
    mpCost,
    cooldownSec,
    engageRangePx,
    ...(element === 'physical' ? {} : { sealElement: element, sealStacksToAdd: 1 }),
    canTriggerReactions: element !== 'physical',
    audioId: 'gl_skill_empty_001',
    stages: [
      {
        stageId: `${skillId}_stage_1`,
        animKey: 'attack',
        animFrames: 8,
        animFps: 16,
        contactFrame: 4,
        targetingMode,
        forwardGroundOffsetPx: 30,
        defaultAoeRadiusPx: aoeRadiusPx,
        ...(targetingMode === 'melee_arc' ? { arcAngleDeg: 140 } : {}),
        ...(targetingMode === 'dash_strike' ? { dashDistancePx: Math.min(180, engageRangePx) } : {}),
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

function makeBranchNode(
  nodeId: string,
  branchTag: 'thien_vo' | 'sat_phat',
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
    ...(branchTag === 'sat_phat' ? { branchOnly: 'tuc_gia' } : {}),
    skillSlotTarget: slotTarget,
    skillDamageBonusPercent: 0.08,
    statModifiers: [{ id: `mod_${nodeId}`, sourceId: nodeId, sourceType: 'sect', stat, flat }],
  }
}

function makeBox(
  id: string,
  archetype: CombatBoxArchetype,
  skills: readonly CombatSkillDef[],
  thienNode: HeartMethodNodeDef,
  satNode: HeartMethodNodeDef,
  passiveUnlockNode: HeartMethodNodeDef,
): CombatHeartMethodDef {
  return combatHeartMethodDefSchema.parse({
    id,
    nameKey: `heartMethods.${id}.name`,
    descriptionKey: `heartMethods.${id}.desc`,
    rarity: 'epic',
    archetype,
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    nodes: [thienNode, satNode, passiveUnlockNode],
  })
}

function makePassiveNode(nodeId: string, passiveId: string, prereqs: readonly string[]): HeartMethodNodeDef {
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

export const THIEU_LAM_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeBox(
    'shaolin_la_han_ban_nhuoc',
    'body',
    [
      makeShaolinSkill('la_han_phuc_ho_quyen', 'auto', 'metal', 1.08, 0, 0, 76, 'single_target', 48),
      makeShaolinSkill('dai_luc_kim_cang_chuong', 'special', 'metal', 1.6, 16, 4.8, 120, 'melee_arc', 86),
      makeShaolinSkill('kim_cang_tram_bo', 'agile', 'physical', 1.25, 12, 6.0, 150, 'dash_strike', 54),
      makeShaolinSkill('su_tu_hong', 'ultimate', 'metal', 2.4, 30, 11.0, 150, 'self_aoe', 140),
    ],
    makeBranchNode('tl_bn_thien_shield', 'thien_vo', 'wardMax', 120, [], 'ultimate'),
    makeBranchNode('tl_bn_sat_pierce', 'sat_phat', 'metalPenetration', 0.06, ['tl_bn_thien_shield'], 'special'),
    makePassiveNode('tl_bn_unlock_thiet_bo', 'tl_thiet_bo_sam', ['tl_bn_thien_shield']),
  ),
  makeBox(
    'shaolin_vi_da_phuc_ma',
    'unarmed',
    [
      makeShaolinSkill('vi_da_tao_duong', 'auto', 'metal', 1.06, 0, 0, 92, 'melee_arc', 64),
      makeShaolinSkill('phong_ma_toan_truong', 'special', 'metal', 1.55, 16, 5.0, 115, 'self_aoe', 98),
      makeShaolinSkill('dat_ma_do_giang', 'agile', 'physical', 1.2, 12, 5.5, 190, 'dash_strike', 56),
      makeShaolinSkill('kim_cang_phuc_ma_khuyen', 'ultimate', 'metal', 2.35, 28, 11.5, 145, 'ground_target', 130),
    ],
    makeBranchNode('tl_vd_thien_ward', 'thien_vo', 'defense', 24, [], 'special'),
    makeBranchNode('tl_vd_sat_crit', 'sat_phat', 'critRating', 55, ['tl_vd_thien_ward'], 'ultimate'),
    makePassiveNode('tl_vd_unlock_lahan', 'tl_la_han_thap_bat_thu', ['tl_vd_thien_ward']),
  ),
  makeBox(
    'shaolin_nhien_moc_tu_bi',
    'sword',
    [
      makeShaolinSkill('tu_bi_dao_phap', 'auto', 'metal', 1.05, 0, 0, 86, 'melee_arc', 58),
      makeShaolinSkill('phuc_ma_lien_hoan_tram', 'special', 'fire', 1.58, 16, 4.6, 155, 'dash_strike', 66),
      makeShaolinSkill('bat_dao_tram_anh', 'agile', 'metal', 1.25, 12, 5.8, 165, 'dash_strike', 54),
      makeShaolinSkill('nhien_moc_phan_thien_dao', 'ultimate', 'fire', 2.45, 30, 11.0, 140, 'melee_arc', 120),
    ],
    makeBranchNode('tl_nm_thien_flow', 'thien_vo', 'mpRegenPerSecond', 2.2, [], 'auto'),
    makeBranchNode('tl_nm_sat_burn', 'sat_phat', 'firePower', 55, ['tl_nm_thien_flow'], 'ultimate'),
    makePassiveNode('tl_nm_unlock_longtrao', 'tl_long_trao_thu', ['tl_nm_thien_flow']),
  ),
]

function makeShaolinPassive(
  passiveId: string,
  passiveWeight: 1 | 2 | 3,
  stat: StatKey,
  flat: number,
  extraTags: readonly string[],
): SharedPassiveDef {
  return sharedPassiveDefSchema.parse({
    passiveId,
    nameKey: `passives.${passiveId}.name`,
    descriptionKey: `passives.${passiveId}.desc`,
    tags: ['sect', THIEU_LAM_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }],
  })
}

export const THIEU_LAM_PASSIVES: readonly SharedPassiveDef[] = [
  makeShaolinPassive('tl_thiet_bo_sam', 1, 'armorRating', 85, ['lower_tier', 'defense']),
  makeShaolinPassive('tl_la_han_thap_bat_thu', 1, 'speed', 12, ['lower_tier', 'offense']),
  makeShaolinPassive('tl_long_trao_thu', 2, 'might', 48, ['lower_tier', 'offense']),
  makeShaolinPassive('tl_ca_sa_phuc_ma', 2, 'ailmentResistRating', 75, ['lower_tier', 'defense']),
  makeShaolinPassive('tl_ma_sat_sinh_hoa', 3, 'metalPenetration', 0.08, ['lower_tier', 'heavy']),
  makeShaolinPassive('tl_kim_chung_trao', 2, 'wardMax', 240, ['upper_tier', 'xuat_gia']),
  makeShaolinPassive('tl_niem_hoa_chi', 2, 'accuracyRating', 95, ['upper_tier', 'xuat_gia']),
  makeShaolinPassive('tl_nhat_chi_thien', 3, 'critRating', 110, ['upper_tier', 'xuat_gia']),
]
