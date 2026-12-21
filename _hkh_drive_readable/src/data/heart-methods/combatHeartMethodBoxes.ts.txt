// Data-driven M2 Combat Heart Method Boxes (4 Wuxia archetypes: unarmed, sword, body, palm)
// reusing Vo Mon starter skills and defining clean direct_enhancement + passive_unlock node trees.

import {
  combatHeartMethodDefSchema,
  type CombatHeartMethodDef,
  type HeartMethodNodeDef,
} from '../../core/contracts/progression'
import type { CombatSkillDef } from '../../core/contracts/combat'
import {
  VO_MON_BASIC_KIT_ID,
  VO_MON_BASIC_SKILLS,
  VO_MON_TAN_TU_KIT_ID,
} from '../martial-arts/voMonBasicKit'

function makeSkill(
  skillId: string,
  slotId: CombatSkillDef['slotId'],
  element: CombatSkillDef['element'],
  powerMultiplier: number,
  mpCost: number,
  cooldownSec: number,
  engageRangePx: number,
  targetingMode: CombatSkillDef['stages'][number]['targetingMode'],
  vfxPackId: string,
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
        forwardGroundOffsetPx: 32,
        defaultAoeRadiusPx: aoeRadiusPx,
        ...(targetingMode === 'melee_arc' ? { arcAngleDeg: 130 } : {}),
        ...(targetingMode === 'line_pierce' ? { lineWidthPx: 48 } : {}),
        ...(targetingMode === 'dash_strike' ? { dashDistancePx: Math.min(180, engageRangePx) } : {}),
        vfx: {
          burstKind: `${skillId}_fx`,
          vfxPackId,
          vfxFps: 28,
          vfxStartFrame: 0,
          vfxEndFrame: 12,
          vfxPeakFrame: 5,
          anchorPlane: targetingMode === 'self_aoe' || targetingMode === 'ground_target' ? 'ground_25d' : 'body_25d',
          verticalOffsetPx: -16,
          worldScale: 1.2,
          audioId: 'q_punch',
        },
      },
    ],
  }
}

function makeDirectNode(
  nodeId: string,
  stat: CombatHeartMethodDef['nodes'][number]['statModifiers'][number]['stat'],
  flat: number,
  prereqs: string[] = [],
  skillSlotTarget?: CombatSkillDef['slotId'],
  skillDamageBonusPercent?: number,
): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'direct_enhancement',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 3,
    insightCostByLevel: [30, 60, 120],
    prerequisiteNodeIds: prereqs,
    statModifiers: [
      {
        id: `node_mod_${nodeId}`,
        sourceId: nodeId,
        sourceType: 'heart_method',
        stat,
        flat,
      },
    ],
    ...(skillSlotTarget ? { skillSlotTarget } : {}),
    ...(skillDamageBonusPercent !== undefined ? { skillDamageBonusPercent } : {}),
  }
}

function makePassiveNode(
  nodeId: string,
  unlocksPassiveId: string,
  prereqs: string[],
): HeartMethodNodeDef {
  return {
    nodeId,
    kind: 'passive_unlock',
    nameKey: `nodes.${nodeId}.name`,
    descriptionKey: `nodes.${nodeId}.desc`,
    maxLevel: 1,
    insightCostByLevel: [150],
    prerequisiteNodeIds: prereqs,
    statModifiers: [],
    unlocksPassiveId,
  }
}

const RAW_COMBAT_HEART_METHODS: readonly CombatHeartMethodDef[] = [
  {
    id: VO_MON_BASIC_KIT_ID,
    nameKey: 'heartMethods.vo_mon_basic_kit.name',
    descriptionKey: 'heartMethods.vo_mon_basic_kit.desc',
    rarity: 'common',
    archetype: 'unarmed',
    weaponQualification: 'fist',
    sectExclusive: false,
    requiredSectId: null,
    maxLevel: 15,
    lockedSlots: ['special', 'agile', 'ultimate'],
    skills: [...VO_MON_BASIC_SKILLS],
    nodes: [
      makeDirectNode('vo_mon_node_might', 'might', 6, [], 'auto', 0.06),
      makeDirectNode('vo_mon_node_speed', 'speed', 4, ['vo_mon_node_might'], 'agile', 0.05),
      makePassiveNode('vo_mon_node_p_steady', 'passive_steady_stance', ['vo_mon_node_might']),
      makePassiveNode('vo_mon_node_p_flow', 'passive_swift_qi', ['vo_mon_node_speed']),
    ],
  },
  {
    id: 'thanh_phong_kiem_quyet',
    nameKey: 'heartMethods.thanh_phong_kiem_quyet.name',
    descriptionKey: 'heartMethods.thanh_phong_kiem_quyet.desc',
    rarity: 'uncommon',
    archetype: 'sword',
    weaponQualification: 'sword',
    sectExclusive: false,
    requiredSectId: null,
    maxLevel: 18,
    skills: [
      { ...makeSkill('thanh_phong_kiem_thuc', 'auto', 'metal', 1.05, 0, 0, 88, 'melee_arc', 'vfx_slash_basic', 64), battleStanceId: 'sword_classic' },
      makeSkill('kiem_anh_xuyen_van', 'special', 'metal', 1.45, 16, 4.5, 160, 'line_pierce', 'vfx_wind_strike', 56),
      makeSkill('luu_van_bo', 'agile', 'wood', 1.2, 12, 6.0, 145, 'dash_strike', 'vfx_qinggong_dash', 52),
      makeSkill('thanh_phong_van_kiem', 'ultimate', 'metal', 2.25, 28, 10.5, 140, 'self_aoe', 'vfx_wuxing_burst', 120),
    ],
    nodes: [
      makeDirectNode('tpkq_node_pierce', 'metalPenetration', 4, [], 'special', 0.08),
      makeDirectNode('tpkq_node_crit', 'critRating', 35, ['tpkq_node_pierce'], 'ultimate', 0.08),
      makePassiveNode('tpkq_node_p_edge', 'passive_keen_edge', ['tpkq_node_pierce']),
      makePassiveNode('tpkq_node_p_gale', 'passive_gale_stride', ['tpkq_node_crit']),
    ],
  },
  {
    id: 'kim_cang_ban_thach_cong',
    nameKey: 'heartMethods.kim_cang_ban_thach_cong.name',
    descriptionKey: 'heartMethods.kim_cang_ban_thach_cong.desc',
    rarity: 'rare',
    archetype: 'body',
    weaponQualification: 'fist',
    sectExclusive: false,
    requiredSectId: null,
    maxLevel: 20,
    skills: [
      { ...makeSkill('ban_thach_chuy', 'auto', 'earth', 1.1, 0, 0, 74, 'single_target', 'vfx_slash_basic', 50), battleStanceId: 'fist_steady' },
      makeSkill('thiet_son_chan', 'special', 'earth', 1.5, 16, 5.0, 110, 'self_aoe', 'vfx_wuxing_burst', 96),
      makeSkill('kim_cang_xung', 'agile', 'physical', 1.25, 14, 6.5, 150, 'dash_strike', 'vfx_qinggong_dash', 60),
      makeSkill('bo_de_chan_dia', 'ultimate', 'earth', 2.3, 30, 11.5, 130, 'ground_target', 'vfx_wuxing_burst', 128),
    ],
    nodes: [
      makeDirectNode('kcbc_node_armor', 'armorRating', 45, [], 'special', 0.07),
      {
        ...makeDirectNode('kcbc_node_hp', 'maxHp', 60, ['kcbc_node_armor'], 'ultimate', 0.08),
        statModifiers: [
          { id: 'node_mod_kcbc_node_hp', sourceId: 'kcbc_node_hp', sourceType: 'heart_method', stat: 'maxHp', flat: 60 },
          { id: 'node_mod_kcbc_node_guard', sourceId: 'kcbc_node_hp', sourceType: 'heart_method', stat: 'guardRating', flat: 35 },
          { id: 'node_mod_kcbc_node_cavoid', sourceId: 'kcbc_node_hp', sourceType: 'heart_method', stat: 'critAvoidanceRating', flat: 30 },
        ],
      },
      makePassiveNode('kcbc_node_p_iron', 'passive_iron_ribs', ['kcbc_node_armor']),
      makePassiveNode('kcbc_node_p_earth', 'passive_earth_guard', ['kcbc_node_hp']),
    ],
  },
  {
    id: 'ngu_hanh_am_duong_chuong',
    nameKey: 'heartMethods.ngu_hanh_am_duong_chuong.name',
    descriptionKey: 'heartMethods.ngu_hanh_am_duong_chuong.desc',
    rarity: 'rare',
    archetype: 'palm',
    weaponQualification: 'fist',
    sectExclusive: false,
    requiredSectId: null,
    maxLevel: 20,
    skills: [
      { ...makeSkill('am_duong_van_chuong', 'auto', 'wood', 1.0, 0, 0, 110, 'single_target', 'vfx_slash_basic', 48), battleStanceId: 'fist_palm' },
      makeSkill('liet_diem_chuong', 'special', 'fire', 1.55, 16, 4.5, 145, 'ground_target', 'vfx_wind_strike', 84),
      makeSkill('huyen_bang_than_phap', 'agile', 'water', 1.2, 12, 6.0, 155, 'dash_strike', 'vfx_qinggong_dash', 54),
      makeSkill('ngu_hanh_qui_nguyen', 'ultimate', 'earth', 2.35, 30, 11.0, 145, 'self_aoe', 'vfx_wuxing_burst', 125),
    ],
    nodes: [
      makeDirectNode('nhad_node_potency', 'ailmentPotencyRating', 40, [], 'special', 0.08),
      makeDirectNode('nhad_node_reaction', 'reactionEffectPercent', 0.06, ['nhad_node_potency'], 'ultimate', 0.08),
      makePassiveNode('nhad_node_p_harmony', 'passive_wuxing_harmony', ['nhad_node_potency']),
      makePassiveNode('nhad_node_p_rebound', 'passive_elemental_flux', ['nhad_node_reaction']),
    ],
  },
  {
    id: VO_MON_TAN_TU_KIT_ID,
    nameKey: 'heartMethods.vo_mon_tan_tu_quyen.name',
    descriptionKey: 'heartMethods.vo_mon_tan_tu_quyen.desc',
    rarity: 'common',
    archetype: 'unarmed',
    weaponQualification: 'fist',
    sectExclusive: false,
    requiredSectId: null,
    maxLevel: 15,
    lockedSlots: ['special', 'agile', 'ultimate'],
    skills: VO_MON_BASIC_SKILLS.map((s) =>
      s.slotId === 'auto'
        ? {
            ...s,
            stages: [s.stages[0]!],
          }
        : s,
    ),
    nodes: [
      makeDirectNode('vo_mon_node_might', 'might', 6, [], 'auto', 0.06),
      makeDirectNode('vo_mon_node_speed', 'speed', 4, ['vo_mon_node_might'], 'agile', 0.05),
      makePassiveNode('vo_mon_node_p_steady', 'passive_steady_stance', ['vo_mon_node_might']),
      makePassiveNode('vo_mon_node_p_flow', 'passive_swift_qi', ['vo_mon_node_speed']),
    ],
  },
]

export const COMBAT_HEART_METHODS: readonly CombatHeartMethodDef[] = RAW_COMBAT_HEART_METHODS.map((kit) =>
  combatHeartMethodDefSchema.parse(kit),
)
