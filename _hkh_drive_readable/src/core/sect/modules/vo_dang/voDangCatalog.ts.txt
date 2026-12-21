// Pure data catalog for Sect #2: Vo Dang Phai (Hanh Tho, Orthodox, 17c-sect-02-vo-dang.md).
// Defines 2 Slot-1 Cultivation methods, 3 Slot-2 Combat Boxes, 6 Passives, 4 Ranks, and 3 Trial steps.

import type { CombatSkillDef, HeroStanceVisualMode } from '../../../contracts/combat'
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
import type { RealmId } from '../../../foundation/realm'
import type { SectRankDuty } from '../../MartialSectKit'
import { CHAN_VO_THAT_TIET_SKILLS } from './chanVoThatTietSkills'
import { LUONG_NGHI_HOA_KINH_SKILLS, THAI_CUC_HOA_KINH_PARRY_SKILL } from './luongNghiHoaKinhSkills'
import { THAI_CUC_VO_CHIEU_SKILLS } from './thaiCucVoChieuSkills'

export const VO_DANG_SECT_ID = 'vo_dang'

export const VO_DANG_RANKS: readonly SectRankDuty[] = [
  { rankId: 'wd_ngoai_son_de_tu', requiredContribution: 0 },
  { rankId: 'wd_tu_tieu_dao_si', requiredContribution: 300 },
  { rankId: 'wd_chan_vo_ho_phap', requiredContribution: 900 },
  { rankId: 'wd_chan_truyen_chap_su', requiredContribution: 2_000 },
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
  stanceVisualMode?: HeroStanceVisualMode,
  parryCounterSkills?: readonly CombatSkillDef[],
): CombatHeartMethodDef {
  return combatHeartMethodDefSchema.parse({
    id,
    nameKey: `heartMethods.${id}.name`,
    descriptionKey: `heartMethods.${id}.desc`,
    rarity: 'epic',
    archetype,
    weaponQualification,
    ...(stanceVisualMode ? { stanceVisualMode } : {}),
    sectExclusive: true,
    requiredSectId: VO_DANG_SECT_ID,
    maxLevel: 20,
    skills: [...skills],
    ...(parryCounterSkills && parryCounterSkills.length > 0 ? { parryCounterSkills: [...parryCounterSkills] } : {}),
    nodes: [...nodes],
  })
}

export const VO_DANG_COMBAT_BOXES: readonly CombatHeartMethodDef[] = [
  makeWudangBox(
    'wudang_thai_cuc_vo_chieu',
    'sword',
    'sword',
    THAI_CUC_VO_CHIEU_SKILLS,
    [
      makeWudangNode('wd_tc_equilibrium', 'wardMax', 110, [], 'auto'),
      makeWudangNode('wd_tc_earth_pierce', 'neiResistanceIgnorePct', 0.06, ['wd_tc_equilibrium'], 'agile'),
      makeWudangPassiveNode('wd_tc_unlock_the_van', 'wd_the_van_nhe_than', ['wd_tc_equilibrium']),
    ],
  ),
  makeWudangBox(
    'wudang_luong_nghi_hoa_kinh',
    'body',
    'fist',
    LUONG_NGHI_HOA_KINH_SKILLS,
    [
      {
        ...makeWudangNode('wd_ln_mien_kinh', 'defense', 26, [], 'special'),
        statModifiers: [
          { id: 'mod_wd_ln_mien_kinh', sourceId: 'wd_ln_mien_kinh', sourceType: 'sect', stat: 'defense', flat: 26 },
          { id: 'mod_wd_ln_mien_guard', sourceId: 'wd_ln_mien_kinh', sourceType: 'sect', stat: 'guardRating', flat: 40 },
        ],
      },
      makeWudangNode('wd_ln_earth_armor', 'armorRating', 75, ['wd_ln_mien_kinh'], 'special'),
      makeWudangPassiveNode('wd_ln_unlock_mien_ly', 'wd_mien_ly_tang_cham', ['wd_ln_mien_kinh']),
    ],
    undefined,
    [THAI_CUC_HOA_KINH_PARRY_SKILL],
  ),
  makeWudangBox(
    'wudang_chan_vo_that_tiet',
    'sword',
    'sword',
    CHAN_VO_THAT_TIET_SKILLS,
    [
      makeWudangNode('wd_cv_reaction', 'reactionEffectPercent', 0.08, [], 'auto'),
      makeWudangNode('wd_cv_mp_regen', 'mpRegenPerSecond', 2.5, ['wd_cv_reaction'], 'special'),
      makeWudangPassiveNode('wd_cv_unlock_bat_quai', 'wd_bat_quai_ho_the', ['wd_cv_reaction']),
    ],
    'floating_back_swords',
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
      cooldownReduceSlot: 'agile',
      cooldownReduceSec: 1.5,
      buffDurationSec: 4,
      buffModifiers: [
        { id: 'ds_wd_neipen', sourceId: 'affix_sect_vo_dang_luong_nghi_kiem', sourceType: 'sect', stat: 'neiResistanceIgnorePct', flat: 0.14 },
        { id: 'ds_wd_cdmg', sourceId: 'affix_sect_vo_dang_luong_nghi_kiem', sourceType: 'sect', stat: 'critDamageRating', flat: 90 },
      ],
    },
  }),
]

export const VO_DANG_PASSIVES: readonly SharedPassiveDef[] = [
  makeWudangPassive('wd_the_van_nhe_than', 1, 'moveSpeedMultiplier', 0.08, ['agility']),
  makeWudangPassive('wd_mien_ly_tang_cham', 1, 'neiResistanceIgnorePct', 0.07, ['offense']),
  makeWudangPassive('wd_than_mon_thap_tam', 3, 'critRating', 85, ['offense'], ['affix_sect_vo_dang_luong_nghi_kiem']),
  makeWudangPassive('wd_bat_quai_ho_the', 2, 'wardMax', 220, ['defense']),
  makeWudangPassive('wd_thuan_duong_hoi_khi', 2, 'mpRegenPerSecond', 4.5, ['cultivation']),
  makeWudangPassive('wd_that_tiet_dong_tam', 3, 'reactionEffectPercent', 0.14, ['reaction']),
]
