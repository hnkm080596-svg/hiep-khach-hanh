// Data-driven M2 Heart Methods catalog: Cultivation (immutable), Combat Boxes, Profession (5 Wu Xing),
// and shared Passive Pool bound by Passive ID and semantic Tags (never slot index).

import {
  cultivationHeartMethodDefSchema,
  professionHeartMethodDefSchema,
  sharedPassiveDefSchema,
  type CultivationHeartMethodDef,
  type HeartMethodNodeDef,
  type ProfessionHeartMethodDef,
  type SharedPassiveDef,
} from '../../core/contracts/progression'
import { COMBAT_HEART_METHODS } from './combatHeartMethodBoxes'

export { COMBAT_HEART_METHODS }

export const CULTIVATION_HEART_METHODS: readonly CultivationHeartMethodDef[] = [
  {
    id: 'cultivation_vo_mon_basic',
    nameKey: 'heartMethods.cultivation_vo_mon_basic.name',
    descriptionKey: 'heartMethods.cultivation_vo_mon_basic.desc',
    rarity: 'common',
    sectExclusive: false,
    requiredSectId: null,
    insightPerSecond: 1.0,
    nguCanBonusPerMajorChuThien: {
      strength: 0.1,
      dexterity: 0.1,
      intelligence: 0.1,
      attunement: 0.1,
      vitality: 0.1,
    },
  },
  {
    id: 'cultivation_thanh_phong_tho_nap',
    nameKey: 'heartMethods.cultivation_thanh_phong_tho_nap.name',
    descriptionKey: 'heartMethods.cultivation_thanh_phong_tho_nap.desc',
    rarity: 'uncommon',
    sectExclusive: false,
    requiredSectId: null,
    insightPerSecond: 1.12,
    nguCanBonusPerMajorChuThien: {
      strength: 0.14,
      dexterity: 0.14,
      intelligence: 0.08,
      attunement: 0.08,
      vitality: 0.16,
    },
  },
  {
    id: 'cultivation_thai_cuc_noi_tuc',
    nameKey: 'heartMethods.cultivation_thai_cuc_noi_tuc.name',
    descriptionKey: 'heartMethods.cultivation_thai_cuc_noi_tuc.desc',
    rarity: 'rare',
    sectExclusive: false,
    requiredSectId: null,
    insightPerSecond: 1.25,
    nguCanBonusPerMajorChuThien: {
      strength: 0.08,
      dexterity: 0.1,
      intelligence: 0.16,
      attunement: 0.16,
      vitality: 0.14,
    },
  },
].map((entry) => cultivationHeartMethodDefSchema.parse(entry))

function makeProfNodes(prefix: string, passiveId: string): readonly HeartMethodNodeDef[] {
  return [
    {
      nodeId: `${prefix}_node_focus`,
      kind: 'direct_enhancement',
      nameKey: `nodes.${prefix}_focus.name`,
      descriptionKey: `nodes.${prefix}_focus.desc`,
      maxLevel: 3,
      insightCostByLevel: [35, 70, 140],
      prerequisiteNodeIds: [],
      statModifiers: [
        {
          id: `prof_mod_${prefix}_focus`,
          sourceId: prefix,
          sourceType: 'profession',
          stat: 'maxMp',
          flat: 12,
        },
      ],
    },
    {
      nodeId: `${prefix}_node_passive`,
      kind: 'passive_unlock',
      nameKey: `nodes.${prefix}_passive.name`,
      descriptionKey: `nodes.${prefix}_passive.desc`,
      maxLevel: 1,
      insightCostByLevel: [140],
      prerequisiteNodeIds: [`${prefix}_node_focus`],
      statModifiers: [],
      unlocksPassiveId: passiveId,
    },
  ]
}

export const PROFESSION_HEART_METHODS: readonly ProfessionHeartMethodDef[] = [
  {
    id: 'profession_kim_thiet_tuong',
    nameKey: 'heartMethods.profession_kim_thiet_tuong.name',
    descriptionKey: 'heartMethods.profession_kim_thiet_tuong.desc',
    rarity: 'common',
    element: 'metal',
    maxLevel: 15,
    nodes: makeProfNodes('kim', 'passive_smith_temper'),
  },
  {
    id: 'profession_moc_lam_nong',
    nameKey: 'heartMethods.profession_moc_lam_nong.name',
    descriptionKey: 'heartMethods.profession_moc_lam_nong.desc',
    rarity: 'common',
    element: 'wood',
    maxLevel: 15,
    nodes: makeProfNodes('moc', 'passive_herb_vitality'),
  },
  {
    id: 'profession_thuy_y_su',
    nameKey: 'heartMethods.profession_thuy_y_su.name',
    descriptionKey: 'heartMethods.profession_thuy_y_su.desc',
    rarity: 'common',
    element: 'water',
    maxLevel: 15,
    nodes: makeProfNodes('thuy', 'passive_healer_meridian'),
  },
  {
    id: 'profession_hoa_tru_su',
    nameKey: 'heartMethods.profession_hoa_tru_su.name',
    descriptionKey: 'heartMethods.profession_hoa_tru_su.desc',
    rarity: 'common',
    element: 'fire',
    maxLevel: 15,
    nodes: makeProfNodes('hoa', 'passive_hearth_vigor'),
  },
  {
    id: 'profession_tho_tieu_su',
    nameKey: 'heartMethods.profession_tho_tieu_su.name',
    descriptionKey: 'heartMethods.profession_tho_tieu_su.desc',
    rarity: 'common',
    element: 'earth',
    maxLevel: 15,
    nodes: makeProfNodes('tho', 'passive_escort_stride'),
  },
].map((entry) => professionHeartMethodDefSchema.parse(entry))

function passive(
  passiveId: string,
  tags: string[],
  stat: SharedPassiveDef['modifiers'][number]['stat'],
  flat: number,
  percent?: number,
  conditionalAffixIds?: readonly string[],
  passiveWeight = 1,
  extraModifiers: readonly SharedPassiveDef['modifiers'][number][] = [],
): SharedPassiveDef {
  return sharedPassiveDefSchema.parse({
    passiveId,
    nameKey: `passives.${passiveId}.name`,
    descriptionKey: `passives.${passiveId}.desc`,
    tags,
    passiveWeight,
    modifiers: [
      {
        id: `passive_mod_${passiveId}`,
        sourceId: passiveId,
        sourceType: 'heart_method',
        stat,
        ...(flat !== 0 ? { flat } : {}),
        ...(percent !== undefined ? { percent } : {}),
      },
      ...extraModifiers,
    ],
    ...(conditionalAffixIds ? { conditionalAffixIds: [...conditionalAffixIds] } : {}),
  })
}

const SHARED_PASSIVE_POOL: readonly SharedPassiveDef[] = [
  passive('passive_steady_stance', ['defense', 'unarmed'], 'defense', 12, undefined, undefined, 1),
  passive('passive_swift_qi', ['agility', 'offense'], 'speed', 8, undefined, undefined, 1),
  passive('passive_keen_edge', ['offense', 'sword', 'crit'], 'critRating', 55, undefined, ['affix_taiji_sword_intent'], 2),
  passive('passive_gale_stride', ['agility', 'sword'], 'moveSpeedMultiplier', 0.08, undefined, undefined, 1),
  passive(
    'passive_iron_ribs',
    ['defense', 'body'],
    'armorRating',
    60,
    undefined,
    ['affix_vajra_ward_rebound'],
    2,
    [
      { id: 'passive_mod_iron_ribs_guard', sourceId: 'passive_iron_ribs', sourceType: 'heart_method', stat: 'guardRating', flat: 45 },
      { id: 'passive_mod_iron_ribs_cavoid', sourceId: 'passive_iron_ribs', sourceType: 'heart_method', stat: 'critAvoidanceRating', flat: 40 },
    ],
  ),
  passive('passive_earth_guard', ['defense', 'ward'], 'wardMax', 45, undefined, undefined, 1),
  passive('passive_wuxing_harmony', ['reaction', 'palm'], 'reactionEffectPercent', 0.1, undefined, ['affix_five_gu_poison_chain'], 3),
  passive('passive_elemental_flux', ['reaction', 'offense'], 'ailmentPotencyRating', 55, undefined, ['affix_emerald_sea_qi_drain'], 3),
  passive('passive_smith_temper', ['profession', 'metal'], 'might', 14, undefined, undefined, 1),
  passive('passive_herb_vitality', ['profession', 'wood'], 'hpRegenPerSecond', 2.5, undefined, undefined, 1),
  passive('passive_healer_meridian', ['profession', 'water'], 'healingEffectivenessPercent', 0.1, undefined, undefined, 1),
  passive('passive_hearth_vigor', ['profession', 'fire'], 'mpRegenPerSecond', 1.8, undefined, undefined, 1),
  passive('passive_escort_stride', ['profession', 'earth'], 'moveSpeedMultiplier', 0.06, undefined, undefined, 1),
]

export function getCultivationHeartMethodById(id: string): CultivationHeartMethodDef | undefined {
  return CULTIVATION_HEART_METHODS.find((m) => m.id === id)
}

export function getCombatHeartMethodById(id: string): (typeof COMBAT_HEART_METHODS)[number] | undefined {
  return COMBAT_HEART_METHODS.find((m) => m.id === id)
}

export function getProfessionHeartMethodById(id: string): ProfessionHeartMethodDef | undefined {
  return PROFESSION_HEART_METHODS.find((m) => m.id === id)
}

export function getSharedPassiveById(id: string): SharedPassiveDef | undefined {
  return SHARED_PASSIVE_POOL.find((p) => p.passiveId === id)
}
