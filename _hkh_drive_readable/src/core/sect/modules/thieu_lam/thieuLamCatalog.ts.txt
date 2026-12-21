// Pure data catalog for Sect #1: Thieu Lam Tu (Hanh Kim, Orthodox, 17b-sect-01-thieu-lam.md).
// Defines 3 Slot-1 Cultivation methods, 3 Slot-2 Combat Boxes, 8 72-Tuyet-Ky Passives, and dual rank ladders.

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
import type { SectRankDuty } from '../../MartialSectKit'
import { LA_HAN_BAN_NHUOC_SKILLS } from './laHanBanNhuocSkills'
import { NHIEN_MOC_EMPOWERED_SKILLS, NHIEN_MOC_TU_BI_SKILLS } from './nhienMocTuBiSkills'
import { VI_DA_PHUC_MA_SKILLS } from './viDaPhucMaSkills'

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
  weaponQualification: WeaponQualificationKey,
  skills: readonly CombatSkillDef[],
  thienNode: HeartMethodNodeDef,
  satNode: HeartMethodNodeDef,
  passiveUnlockNode: HeartMethodNodeDef,
  empoweredSkills?: readonly CombatSkillDef[],
): CombatHeartMethodDef {
  return combatHeartMethodDefSchema.parse({
    id,
    nameKey: `heartMethods.${id}.name`,
    descriptionKey: `heartMethods.${id}.desc`,
    rarity: 'epic',
    archetype,
    weaponQualification,
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    ...(empoweredSkills ? { empoweredSkills: [...empoweredSkills] } : {}),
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
    'fist',
    LA_HAN_BAN_NHUOC_SKILLS,
    makeBranchNode('tl_bn_thien_shield', 'thien_vo', 'wardMax', 120, [], 'ultimate'),
    makeBranchNode('tl_bn_sat_pierce', 'sat_phat', 'metalPenetration', 6, ['tl_bn_thien_shield'], 'special'),
    makePassiveNode('tl_bn_unlock_thiet_bo', 'tl_thiet_bo_sam', ['tl_bn_thien_shield']),
  ),
  makeBox(
    'shaolin_vi_da_phuc_ma',
    'spear_staff',
    'spear_staff',
    VI_DA_PHUC_MA_SKILLS,
    makeBranchNode('tl_vd_thien_ward', 'thien_vo', 'defense', 24, [], 'special'),
    makeBranchNode('tl_vd_sat_crit', 'sat_phat', 'critRating', 55, ['tl_vd_thien_ward'], 'ultimate'),
    makePassiveNode('tl_vd_unlock_lahan', 'tl_la_han_thap_bat_thu', ['tl_vd_thien_ward']),
  ),
  makeBox(
    'shaolin_nhien_moc_tu_bi',
    'saber',
    'saber',
    NHIEN_MOC_TU_BI_SKILLS,
    makeBranchNode('tl_nm_thien_flow', 'thien_vo', 'mpRegenPerSecond', 2.2, [], 'auto'),
    makeBranchNode('tl_nm_sat_burn', 'sat_phat', 'metalPower', 55, ['tl_nm_thien_flow'], 'ultimate'),
    makePassiveNode('tl_nm_unlock_longtrao', 'tl_long_trao_thu', ['tl_nm_thien_flow']),
    NHIEN_MOC_EMPOWERED_SKILLS,
  ),
]

function makeShaolinPassive(
  passiveId: string,
  passiveWeight: 1 | 2 | 3,
  stat: StatKey,
  flat: number,
  extraTags: readonly string[],
  conditionalAffixIds?: readonly string[],
  extraModifiers: readonly SharedPassiveDef['modifiers'][number][] = [],
): SharedPassiveDef {
  return sharedPassiveDefSchema.parse({
    passiveId,
    nameKey: `passives.${passiveId}.name`,
    descriptionKey: `passives.${passiveId}.desc`,
    tags: ['sect', THIEU_LAM_SECT_ID, ...extraTags],
    sectExclusive: true,
    requiredSectId: THIEU_LAM_SECT_ID,
    passiveWeight,
    modifiers: [{ id: `mod_${passiveId}`, sourceId: passiveId, sourceType: 'sect', stat, flat }, ...extraModifiers],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

export const THIEU_LAM_DUAL_SEAL_AFFIXES: readonly DualSealAffixDef[] = [
  dualSealAffixDefSchema.parse({
    affixId: 'affix_sect_thieu_lam_kim_cang_chan',
    nameKey: 'dualSealAffixes.affix_sect_thieu_lam_kim_cang_chan.name',
    descriptionKey: 'dualSealAffixes.affix_sect_thieu_lam_kim_cang_chan.desc',
    tags: ['sect', 'metal', 'ward', 'guard'],
    buildStackOnEvent: 'on_damage_taken',
    triggerEvent: 'on_ward_break',
    requiredTargetSeal: 'metal',
    requiredTargetSealStacks: 1,
    selfStackId: 'kim_cang_chan_y',
    requiredSelfStacks: 3,
    maxSelfStacks: 5,
    consumeSelfStacks: 3,
    selfStackDecaySec: 10,
    icdSeconds: 6,
    qualificationRequirement: { element: 'metal', minElement: 80 },
    payoff: {
      bonusDamageMightRatio: 0.7,
      bonusDamageElement: 'metal',
      shieldWardMaxHpRatio: 0.14,
      buffDurationSec: 4,
      buffModifiers: [
        { id: 'ds_tl_guard', sourceId: 'affix_sect_thieu_lam_kim_cang_chan', sourceType: 'sect', stat: 'guardRating', percent: 0.18 },
        { id: 'ds_tl_cavoid', sourceId: 'affix_sect_thieu_lam_kim_cang_chan', sourceType: 'sect', stat: 'critAvoidanceRating', percent: 0.18 },
      ],
    },
  }),
]

export const THIEU_LAM_PASSIVES: readonly SharedPassiveDef[] = [
  makeShaolinPassive('tl_thiet_bo_sam', 1, 'armorRating', 85, ['lower_tier', 'defense']),
  makeShaolinPassive('tl_la_han_thap_bat_thu', 1, 'speed', 12, ['lower_tier', 'offense']),
  makeShaolinPassive('tl_long_trao_thu', 2, 'might', 48, ['lower_tier', 'offense']),
  makeShaolinPassive('tl_ca_sa_phuc_ma', 2, 'ailmentResistRating', 75, ['lower_tier', 'defense'], undefined, [
    { id: 'mod_tl_ca_sa_guard', sourceId: 'tl_ca_sa_phuc_ma', sourceType: 'sect', stat: 'guardRating', flat: 45 },
    { id: 'mod_tl_ca_sa_cavoid', sourceId: 'tl_ca_sa_phuc_ma', sourceType: 'sect', stat: 'critAvoidanceRating', flat: 40 },
  ]),
  makeShaolinPassive('tl_ma_sat_sinh_hoa', 3, 'metalPenetration', 8, ['lower_tier', 'heavy']),
  makeShaolinPassive('tl_kim_chung_trao', 3, 'wardMax', 240, ['upper_tier', 'xuat_gia'], ['affix_sect_thieu_lam_kim_cang_chan']),
  makeShaolinPassive('tl_niem_hoa_chi', 2, 'accuracyRating', 95, ['upper_tier', 'xuat_gia']),
  makeShaolinPassive('tl_nhat_chi_thien', 3, 'critRating', 110, ['upper_tier', 'xuat_gia']),
]
