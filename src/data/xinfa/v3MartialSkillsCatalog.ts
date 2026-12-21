// Unified V3.4 Martial Arts Skill Catalog hydrated strictly from:
// 1. The 6 Origin-exclusive non-Xinfa basic skills (cast-count leveled 100/300/900/2700 -> Cao Cap)
// 2. Martial Skill DAG tree skills from portedXinfaDataset.json (27 Bi Kip Vo Hoc + 6 Basic = 33 active skills).
// Zero loose NPC teaching skills, zero Vo Mon kit skills, zero legacy combatBoxes.

import type { CombatSkillDef, ElementOrPhysical, SkillSlotId } from '../../core/contracts/combat'
import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { PianxiangId } from '../../core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../../core/stats/CompactRealmCaps'
import type { BasicCastSkillId, MartialSkillTier, SkillSlotKey, SkillSlotRole } from '../../core/xinfa/XinfaContracts'
import rawDataset from './portedXinfaDataset.json'
import { V34_MARTIAL_SKILL_SPECS_BY_ID, type V34MartialSkillSpec } from './v34MartialSkillSpecs'

export type V3MartialSkillSourceKind = 'basic_origin' | 'xinfa_v3' | 'combat_box' | 'sect' | 'npc_teaching'

export interface V3MartialSkillEntry {
  readonly skillId: string
  readonly slotRole: SkillSlotRole
  readonly slotId: SkillSlotId | null
  readonly nameKey: string
  readonly descKey: string
  readonly sourceKind: V3MartialSkillSourceKind
  readonly requiredWeaponTypes: readonly (WeaponMasteryKey | 'any')[]
  readonly weaponQualification: WeaponQualificationKey
  readonly pianxiangType: PianxiangId
  readonly damageType: 'internal' | 'external'
  readonly skillTier?: MartialSkillTier
  readonly mpCost: number
  readonly cooldownSec: number
  readonly powerMultiplier: number
  readonly weiLi?: number
  readonly armorPierceFraction?: number
  readonly tags?: readonly string[]
  readonly spellGroupId?: string
  readonly spellGroupIds?: readonly string[]
  readonly sectExclusiveAffiliation?: string | null
  readonly combatSkillDef: CombatSkillDef | null
}

interface RawPortedSkill {
  readonly id: string
  readonly slotType: 'basic' | 'special' | 'agile' | 'ultimate' | 'parry'
  readonly skillTier?: MartialSkillTier
  readonly weaponType: WeaponMasteryKey | 'any'
  readonly requiredWeaponTypes?: readonly (WeaponMasteryKey | 'any')[]
  readonly pianxiang: PianxiangId
  readonly weiLi: number
  readonly mpCost: number
  readonly cooldownSec: number
  readonly damageMultiplier: number
  readonly armorPierceFraction: number
  readonly tags: readonly string[]
}

interface RawPortedHeartMethod {
  readonly id: string
  readonly sectId: string | null
  readonly skills: readonly RawPortedSkill[]
}

const SECT_ID_MAP: Readonly<Record<string, string>> = {
  sect_thieu_lam: 'thieu_lam',
  sect_vo_dang: 'vo_dang',
}

const MASTERY_TO_QUAL_MAP: Readonly<Record<WeaponMasteryKey | 'any', WeaponQualificationKey>> = {
  quyen: 'fist',
  kiem: 'sword',
  dao: 'saber',
  con: 'spear_staff',
  amkhi: 'dual_dagger',
  amluat: 'hidden_flute',
  any: 'fist',
}

const PIANXIANG_TO_ELEMENT_MAP: Readonly<Record<PianxiangId, 'metal' | 'wood' | 'water' | 'fire' | 'earth'>> = {
  gang: 'metal',
  du: 'wood',
  yin: 'water',
  yang: 'fire',
  rou: 'earth',
}

const SLOT_ID_TO_ROLE_MAP: Readonly<Record<SkillSlotId, SkillSlotKey>> = {
  auto: 'slot1',
  special: 'slot2',
  agile: 'slot3',
  ultimate: 'slot4',
}

function resolveMartialSkillAudioId(input: {
  readonly skillId: string
  readonly slotId: SkillSlotId | null
  readonly weaponQualification: WeaponQualificationKey
  readonly damageType: 'physical' | 'elemental' | 'primordial' | 'internal' | 'external'
}): string {
  if (input.slotId === 'agile') return 'sfx_qinggong_dash'
  if (input.skillId === 'vd_chan_vo_that_tiet_kiem') return 'sfx_sword_qi_fly'
  switch (input.weaponQualification) {
    case 'hidden_flute':
      return 'sfx_guqin_wave'
    case 'sword':
      return 'sfx_sword_slash'
    case 'saber':
      return 'sfx_saber_cleave'
    case 'spear_staff':
      return 'sfx_staff_sweep'
    case 'dual_dagger':
      return 'sfx_dart_throw'
    case 'fist':
    default:
      return input.skillId.includes('chuong') ||
        input.skillId.includes('thai_cuc_quyen') ||
        input.damageType === 'elemental' ||
        input.damageType === 'internal'
        ? 'sfx_palm_qi'
        : 'sfx_fist_strike'
  }
}

function makeCombatSkill(input: {
  readonly skillId: string
  readonly slotId: SkillSlotId
  readonly nameKey: string
  readonly descKey: string
  readonly element: ElementOrPhysical
  readonly damageType: 'physical' | 'elemental' | 'primordial'
  readonly powerMultiplier: number
  readonly mpCost: number
  readonly cooldownSec: number
  readonly engageRangePx: number
  readonly targetingMode: CombatSkillDef['stages'][number]['targetingMode']
  readonly weaponQualification: WeaponQualificationKey
  readonly vfxPackId: string
  readonly aoeRadiusPx: number
  readonly armorPierceFraction?: number
  readonly stageCadenceSec?: number
  readonly v34Spec?: V34MartialSkillSpec
}): CombatSkillDef {
  const spec = input.v34Spec
  const element = spec?.elementOverride ?? input.element
  const damageType = spec?.combatDamageType ?? input.damageType
  const damageComponents = spec?.damageComponents
    ? [...spec.damageComponents]
    : damageType === 'physical' || element === 'physical'
      ? [{ kind: 'physical' as const, ratio: 1 }]
      : [
          { kind: 'physical' as const, ratio: 0.35 },
          { kind: 'element' as const, element, ratio: 0.65 },
        ]
  return {
    skillId: input.skillId,
    slotId: input.slotId,
    nameKey: input.nameKey,
    descriptionKey: input.descKey,
    element,
    damageType,
    damageComponents,
    powerMultiplier: input.powerMultiplier,
    mpCost: input.mpCost,
    cooldownSec: spec?.cooldownSecOverride ?? input.cooldownSec,
    ...(spec?.maxCharges !== undefined ? { maxCharges: spec.maxCharges } : {}),
    ...(spec?.chargeRechargeSec !== undefined ? { chargeRechargeSec: spec.chargeRechargeSec } : {}),
    ...(spec?.toggleStanceSpec ? { toggleStanceSpec: spec.toggleStanceSpec } : {}),
    ...(spec?.aerialStepSpec ? { aerialStepSpec: spec.aerialStepSpec } : {}),
    engageRangePx: spec?.engageRangePx ?? input.engageRangePx,
    ...(spec?.meleeContactStandoffM !== undefined ? { meleeContactStandoffM: spec.meleeContactStandoffM } : {}),
    canTriggerReactions: false,
    weaponQualification: input.weaponQualification,
    comboExecutionMode: 'per_cast_cycle',
    audioId:
      spec?.audioId ??
      resolveMartialSkillAudioId({
        skillId: input.skillId,
        slotId: input.slotId,
        weaponQualification: input.weaponQualification,
        damageType,
      }),
    stages: spec?.stages
      ? [...spec.stages]
      : [
          {
            stageId: `${input.skillId}_stage_1`,
            animKey: input.targetingMode === 'dash_strike' ? 'run' : 'attack',
            animFrames: 10,
            animFps: 20,
            contactFrame: 4,
            stagePowerRatio: 1,
            ...(input.stageCadenceSec !== undefined ? { stageCadenceSec: input.stageCadenceSec } : {}),
            targetingMode: input.targetingMode,
            forwardGroundOffsetPx: input.targetingMode === 'self_aoe' ? 0 : 30,
            defaultAoeRadiusPx: input.aoeRadiusPx,
            ...(input.armorPierceFraction && input.armorPierceFraction > 0
              ? { armorPierceFraction: input.armorPierceFraction }
              : {}),
            ...(input.targetingMode === 'melee_arc' ? { arcAngleDeg: 135 } : {}),
            ...(input.targetingMode === 'line_pierce' ? { lineWidthPx: 48 } : {}),
            ...(input.targetingMode === 'dash_strike'
              ? { dashDistancePx: Math.min(180, input.engageRangePx), iFrameDurationSec: 0.25 }
              : {}),
            vfx: {
              burstKind: `${input.skillId}_fx`,
              vfxPackId: input.vfxPackId,
              vfxFps: 24,
              vfxStartFrame: 0,
              vfxEndFrame: 14,
              vfxPeakFrame: 5,
              anchorPlane: input.targetingMode === 'self_aoe' ? 'ground_25d' : 'body_25d',
              verticalOffsetPx: -14,
              worldScale: input.slotId === 'ultimate' ? 1.35 : 1.0,
            },
          },
        ],
  }
}

function inferTargetingForPortedSkill(raw: RawPortedSkill): {
  readonly targetingMode: CombatSkillDef['stages'][number]['targetingMode']
  readonly engageRangePx: number
  readonly aoeRadiusPx: number
} {
  const tags = raw.tags ?? []
  if (raw.slotType === 'agile' || tags.includes('dash') || tags.includes('gap_close')) {
    return { targetingMode: 'dash_strike', engageRangePx: 165, aoeRadiusPx: 82 }
  }
  if (tags.includes('projectile') || tags.includes('ranged') || tags.includes('ranged_sword_qi')) {
    return { targetingMode: 'projectile', engageRangePx: 220, aoeRadiusPx: 78 }
  }
  if (tags.includes('line_pierce')) {
    return { targetingMode: 'line_pierce', engageRangePx: 150, aoeRadiusPx: 88 }
  }
  if (raw.slotType === 'ultimate' || tags.includes('self_aoe') || tags.includes('sword_array') || tags.includes('spin_aoe')) {
    return { targetingMode: 'self_aoe', engageRangePx: 145, aoeRadiusPx: 132 }
  }
  return { targetingMode: 'melee_arc', engageRangePx: 112, aoeRadiusPx: 86 }
}

function resolveSpellGroupsForPortedSkill(raw: RawPortedSkill, affiliation: string | null): readonly string[] {
  const groups: string[] = []
  if (affiliation) groups.push(affiliation)
  if (raw.tags.includes('giang_ho') && !groups.includes('giang_ho')) groups.push('giang_ho')
  if (raw.weaponType !== 'any' && !groups.includes(raw.weaponType)) groups.push(raw.weaponType)
  return groups
}

function resolveSpellGroupForPortedSkill(raw: RawPortedSkill, affiliation: string | null): string | undefined {
  return resolveSpellGroupsForPortedSkill(raw, affiliation)[0]
}

function resolvePortedRequiredWeaponTypes(raw: RawPortedSkill): readonly (WeaponMasteryKey | 'any')[] {
  if (Array.isArray(raw.requiredWeaponTypes) && raw.requiredWeaponTypes.length > 0) {
    return [...raw.requiredWeaponTypes]
  }
  return [raw.weaponType]
}

function mapRawPortedSkill(raw: RawPortedSkill, affiliation: string | null): V3MartialSkillEntry {
  const nameKey = `skills.${raw.id}.name`
  const descKey = `skills.${raw.id}.desc`
  const weaponQualification = MASTERY_TO_QUAL_MAP[raw.weaponType] ?? 'fist'
  const damageType: 'internal' | 'external' = raw.tags.includes('internal') ? 'internal' : 'external'
  const spellGroupIds = resolveSpellGroupsForPortedSkill(raw, affiliation)
  const spellGroupId = resolveSpellGroupForPortedSkill(raw, affiliation)
  const slotId: SkillSlotId = raw.slotType === 'agile' ? 'agile' : 'auto'
  const geom = inferTargetingForPortedSkill(raw)
  const element = PIANXIANG_TO_ELEMENT_MAP[raw.pianxiang]
  const skillTier: MartialSkillTier =
    raw.skillTier ?? (slotId === 'agile' ? 'than' : raw.tags.includes('tier_tran') ? 'tran' : raw.tags.includes('tier_tuyet') ? 'tuyet' : 'vo')
  const autoBaseCadence = slotId === 'auto' ? (skillTier === 'tran' ? 0.96 : skillTier === 'tuyet' ? 0.90 : 0.84) : undefined
  return {
    skillId: raw.id,
    slotRole: SLOT_ID_TO_ROLE_MAP[slotId],
    slotId,
    skillTier,
    nameKey,
    descKey,
    sourceKind: 'xinfa_v3',
    requiredWeaponTypes: resolvePortedRequiredWeaponTypes(raw),
    weaponQualification,
    pianxiangType: raw.pianxiang,
    damageType,
    mpCost: raw.mpCost,
    cooldownSec: slotId === 'auto' ? 0 : raw.cooldownSec,
    powerMultiplier: raw.damageMultiplier,
    weiLi: raw.weiLi,
    armorPierceFraction: raw.armorPierceFraction,
    tags: [...raw.tags],
    ...(spellGroupId ? { spellGroupId } : {}),
    ...(spellGroupIds.length > 0 ? { spellGroupIds } : {}),
    ...(affiliation ? { sectExclusiveAffiliation: affiliation } : {}),
    combatSkillDef: makeCombatSkill({
      skillId: raw.id,
      slotId,
      nameKey,
      descKey,
      element,
      damageType: damageType === 'external' ? 'physical' : 'elemental',
      powerMultiplier: raw.damageMultiplier,
      mpCost: raw.mpCost,
      cooldownSec: slotId === 'auto' ? 0 : raw.cooldownSec,
      engageRangePx: geom.engageRangePx,
      targetingMode: geom.targetingMode,
      weaponQualification,
      vfxPackId: damageType === 'external' ? 'vfx_slash_basic' : 'vfx_wuxing_burst',
      aoeRadiusPx: geom.aoeRadiusPx,
      armorPierceFraction: raw.armorPierceFraction,
      stageCadenceSec: autoBaseCadence,
      v34Spec: V34_MARTIAL_SKILL_SPECS_BY_ID.get(raw.id),
    }),
  }
}

function buildPortedXinfaSkillEntries(): readonly V3MartialSkillEntry[] {
  const out: V3MartialSkillEntry[] = []
  for (const hm of rawDataset.heartMethods as readonly RawPortedHeartMethod[]) {
    const affiliation = hm.sectId ? (SECT_ID_MAP[hm.sectId] ?? hm.sectId) : null
    for (const raw of hm.skills ?? []) {
      out.push(mapRawPortedSkill(raw, affiliation))
    }
  }
  return out
}

interface BasicOriginSkillSpec {
  readonly skillId: BasicCastSkillId
  readonly weaponType: WeaponMasteryKey
  readonly pianxiang: PianxiangId
  readonly damageType: 'external' | 'internal'
  readonly weiLi: number
  readonly cooldownSec: number
  readonly powerMultiplier: number
  readonly armorPierceFraction: number
  readonly targetingMode: CombatSkillDef['stages'][number]['targetingMode']
  readonly engageRangePx: number
  readonly aoeRadiusPx: number
}

const BASIC_ORIGIN_SKILL_SPECS: readonly BasicOriginSkillSpec[] = [
  {
    skillId: 'skill_basic_quyen_phap',
    weaponType: 'quyen',
    pianxiang: 'yang',
    damageType: 'external',
    weiLi: 62,
    cooldownSec: 0.78,
    powerMultiplier: 1.28,
    armorPierceFraction: 0.05,
    targetingMode: 'melee_arc',
    engageRangePx: 92,
    aoeRadiusPx: 74,
  },
  {
    skillId: 'skill_basic_dao_phap',
    weaponType: 'dao',
    pianxiang: 'yang',
    damageType: 'external',
    weiLi: 64,
    cooldownSec: 0.88,
    powerMultiplier: 1.32,
    armorPierceFraction: 0.06,
    targetingMode: 'melee_arc',
    engageRangePx: 98,
    aoeRadiusPx: 78,
  },
  {
    skillId: 'skill_basic_am_khi',
    weaponType: 'amkhi',
    pianxiang: 'yang',
    damageType: 'external',
    weiLi: 60,
    cooldownSec: 0.8,
    powerMultiplier: 1.26,
    armorPierceFraction: 0.05,
    targetingMode: 'projectile',
    engageRangePx: 210,
    aoeRadiusPx: 20,
  },
  {
    skillId: 'skill_basic_con_phap',
    weaponType: 'con',
    pianxiang: 'yang',
    damageType: 'external',
    weiLi: 64,
    cooldownSec: 0.92,
    powerMultiplier: 1.34,
    armorPierceFraction: 0.08,
    targetingMode: 'melee_arc',
    engageRangePx: 104,
    aoeRadiusPx: 82,
  },
  {
    skillId: 'skill_basic_tieu_phap',
    weaponType: 'amluat',
    pianxiang: 'yin',
    damageType: 'internal',
    weiLi: 60,
    cooldownSec: 0.86,
    powerMultiplier: 1.28,
    armorPierceFraction: 0.05,
    targetingMode: 'projectile',
    engageRangePx: 205,
    aoeRadiusPx: 24,
  },
  {
    skillId: 'skill_basic_kiem_phap',
    weaponType: 'kiem',
    pianxiang: 'yang',
    damageType: 'external',
    weiLi: 62,
    cooldownSec: 0.82,
    powerMultiplier: 1.3,
    armorPierceFraction: 0.06,
    targetingMode: 'melee_arc',
    engageRangePx: 98,
    aoeRadiusPx: 78,
  },
]

function buildBasicOriginSkillEntries(): readonly V3MartialSkillEntry[] {
  return BASIC_ORIGIN_SKILL_SPECS.map((spec) => {
    const nameKey = `skills.${spec.skillId}.name`
    const descKey = `skills.${spec.skillId}.desc`
    const weaponQualification = MASTERY_TO_QUAL_MAP[spec.weaponType]
    const isInternal = spec.damageType === 'internal'
    return {
      skillId: spec.skillId,
      slotRole: 'slot1',
      slotId: 'auto',
      skillTier: 'vo',
      nameKey,
      descKey,
      sourceKind: 'basic_origin',
      requiredWeaponTypes: [spec.weaponType],
      weaponQualification,
      pianxiangType: spec.pianxiang,
      damageType: spec.damageType,
      mpCost: 3,
      cooldownSec: 0,
      powerMultiplier: spec.powerMultiplier,
      weiLi: spec.weiLi,
      armorPierceFraction: spec.armorPierceFraction,
      spellGroupId: spec.weaponType,
      spellGroupIds: [spec.weaponType],
      tags: [spec.damageType, spec.targetingMode === 'projectile' ? 'ranged' : 'melee', 'basic_origin', 'tier_vo'],
      combatSkillDef: makeCombatSkill({
        skillId: spec.skillId,
        slotId: 'auto',
        nameKey,
        descKey,
        element: isInternal ? 'water' : 'physical',
        damageType: isInternal ? 'elemental' : 'physical',
        powerMultiplier: spec.powerMultiplier,
        mpCost: 3,
        cooldownSec: 0,
        engageRangePx: spec.engageRangePx,
        targetingMode: spec.targetingMode,
        weaponQualification,
        vfxPackId: isInternal ? 'vfx_wuxing_burst' : 'vfx_slash_basic',
        aoeRadiusPx: spec.aoeRadiusPx,
        armorPierceFraction: spec.armorPierceFraction,
        stageCadenceSec: spec.cooldownSec,
        v34Spec: V34_MARTIAL_SKILL_SPECS_BY_ID.get(spec.skillId),
      }),
    }
  })
}

const BASIC_ORIGIN_SKILLS = buildBasicOriginSkillEntries()
const PORTED_XINFA_SKILLS = buildPortedXinfaSkillEntries()

const STATIC_ENTRIES: readonly V3MartialSkillEntry[] = (() => {
  const byId = new Map<string, V3MartialSkillEntry>()
  for (const entry of BASIC_ORIGIN_SKILLS) {
    byId.set(entry.skillId, entry)
  }
  for (const entry of PORTED_XINFA_SKILLS) {
    byId.set(entry.skillId, entry)
  }
  return [...byId.values()]
})()

export const STATIC_V3_MARTIAL_SKILLS_BY_ID: ReadonlyMap<string, V3MartialSkillEntry> = new Map(
  STATIC_ENTRIES.map((e) => [e.skillId, e]),
)

export function resolveStaticV3MartialSkill(skillId: string): V3MartialSkillEntry | undefined {
  return STATIC_V3_MARTIAL_SKILLS_BY_ID.get(skillId)
}
