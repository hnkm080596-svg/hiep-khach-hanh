// Pure TypeScript and Zod contracts for real-time 2.5D combat entities and declarative skill
// stages (zero skillId branching). Re-exports 3D delivery specs and combat command/event unions.

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'
import type { CombatEntityId } from '../foundation/ids'
import {
  SKILL_SLOT_IDS,
  combatCommandSchema,
  damageTypeSchema,
  skillSlotIdSchema,
  worldPointSchema,
  type CombatCommand,
  type CombatHitOutcome,
  type CombatTelemetryEvent,
  type ControlSchemeId,
  type DamageType,
  type SkillSlotId,
} from './combatEvents'
import {
  BODY_AURA_KINDS,
  DEBUFF_VISUAL_KINDS,
  GROUND_AURA_KINDS,
  WEAPON_AURA_KINDS,
  elementOrPhysicalSchema,
  skillChannelSpecSchema,
  skillComboExecutionModeSchema,
  skillDotSpecSchema,
  skillGroundZoneSpecSchema,
  skillProjectileOnHitSkyBeamSpecSchema,
  skillPassiveDirectionalVitalSpecSchema,
  skillPassiveWardAuraSpecSchema,
  skillProjectileSpecSchema,
  skillRepeatHitSpecSchema,
  skillSectGaugeBarrageSpecSchema,
  skillSkyConstellationBarrageSpecSchema,
  skillSecondaryProjectileSpecSchema,
  skillSelfBuffSpecSchema,
  skillToggleStanceSpecSchema,
  skillAerialStepSpecSchema,
  skillVfx3dSpecSchema,
  skillVortexPullSpecSchema,
  type BodyAuraKind,
  type DebuffVisualKind,
  type ElementOrPhysical,
  type GroundAuraKind,
  type SkillChannelSpec,
  type SkillDotSpec,
  type SkillGroundZoneSpec,
  type SkillMaxHpShredSpec,
  type SkillPassiveDirectionalVitalSpec,
  type SkillPassiveWardAuraSpec,
  type SkillSectGaugeBarrageSpec,
  type SkillSkyConstellationBarrageSpec,
  type SkillVortexPullSpec,
  type WeaponAuraKind,
} from './combatVfx3d'
import {
  heroBattleStanceIdSchema,
  heroStanceVisualModeSchema,
  skillCurrentMpDamageReductionSpecSchema,
  skillMpScaledMultiStageSpecSchema,
  skillPassiveBaguaTrigramArraySpecSchema,
  skillPassiveDotAuraSpecSchema,
  skillPassiveYinYangCounterMarkSpecSchema,
  skillPreContactFootVisualSpecSchema,
  skillUncontrollableBaguaBarrageSpecSchema,
  type HeroBattleStanceId,
  type HeroStanceVisualMode,
  type SkillCurrentMpDamageReductionSpec,
  type SkillMpScaledMultiStageSpec,
  type SkillPassiveBaguaTrigramArraySpec,
  type SkillPassiveDotAuraSpec,
  type SkillPassiveYinYangCounterMarkSpec,
  type SkillPreContactFootVisualSpec,
  type SkillUncontrollableBaguaBarrageSpec,
} from './combatVoDangSpecs'
import { weaponQualificationKeySchema } from './qualifications'
import { resolvedCombatStatsSchema, type ResolvedCombatStats } from './stats'

export {
  BODY_AURA_KINDS,
  DEBUFF_VISUAL_KINDS,
  GROUND_AURA_KINDS,
  SKILL_SLOT_IDS,
  WEAPON_AURA_KINDS,
  combatCommandSchema,
  elementOrPhysicalSchema,
  heroBattleStanceIdSchema,
  heroStanceVisualModeSchema,
  skillSlotIdSchema,
  skillVfx3dSpecSchema,
  worldPointSchema,
  type BodyAuraKind,
  type CombatCommand,
  type CombatHitOutcome,
  type CombatTelemetryEvent,
  type ControlSchemeId,
  type DamageType,
  type DebuffVisualKind,
  type ElementOrPhysical,
  type GroundAuraKind,
  type HeroBattleStanceId,
  type HeroStanceVisualMode,
  type SkillChannelSpec,
  type SkillCurrentMpDamageReductionSpec,
  type SkillDotSpec,
  type SkillGroundZoneSpec,
  type SkillMaxHpShredSpec,
  type SkillMpScaledMultiStageSpec,
  type SkillPassiveBaguaTrigramArraySpec,
  type SkillPassiveDirectionalVitalSpec,
  type SkillPassiveDotAuraSpec,
  type SkillPassiveWardAuraSpec,
  type SkillPassiveYinYangCounterMarkSpec,
  type SkillPreContactFootVisualSpec,
  type SkillSectGaugeBarrageSpec,
  type SkillSkyConstellationBarrageSpec,
  type SkillSlotId,
  type SkillUncontrollableBaguaBarrageSpec,
  type SkillVortexPullSpec,
  type WeaponAuraKind,
}

export const COMBAT_CONTEXTS = ['pve', 'pvp_duel', 'pvp_convoy'] as const
export type CombatContext = (typeof COMBAT_CONTEXTS)[number]

export function isPvpCombatContext(context?: CombatContext): boolean {
  return context === 'pvp_duel' || context === 'pvp_convoy'
}

export const HIT_RESOLUTION_MODES = [
  'melee_glancing',
  'projectile_evadable',
  'aoe_guaranteed',
] as const
export type HitResolutionMode = (typeof HIT_RESOLUTION_MODES)[number]

const SKILL_SPATIAL_TARGETING_MODES = [
  'single_target',
  'ground_target',
  'self_aoe',
  'melee_arc',
  'line_pierce',
  'projectile',
  'dash_strike',
  'ground_zone',
] as const
const skillSpatialTargetingModeSchema = z.enum(SKILL_SPATIAL_TARGETING_MODES)

const SKILL_VFX_ANCHOR_PLANES = ['body_25d', 'ground_25d'] as const
export const skillVfxAnchorPlaneSchema = z.enum(SKILL_VFX_ANCHOR_PLANES)

export const damageComponentSpecSchema = z
  .object({
    kind: z.enum(['physical', 'primordial', 'element']),
    element: z.enum(ELEMENTS).optional(),
    ratio: z.number().finite().positive(),
  })
  .strict()
  .refine((comp) => comp.kind !== 'element' || comp.element !== undefined, {
    message: 'Element damage component must specify an element',
  })

export type DamageComponentSpec = z.infer<typeof damageComponentSpecSchema>

export const SAFE_ASSET_PACK_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

const skillVfxDeliverySpecSchema = z
  .object({
    burstKind: z.string().min(1),
    vfxPackId: z.string().regex(SAFE_ASSET_PACK_ID_RE).nullable(),
    vfxFps: z.number().finite().positive(),
    vfxStartFrame: z.number().int().nonnegative(),
    vfxEndFrame: z.number().int().nonnegative(),
    vfxPeakFrame: z.number().int().nonnegative(),
    anchorPlane: skillVfxAnchorPlaneSchema,
    verticalOffsetPx: z.number().finite(),
    worldScale: z.number().finite().positive(),
    audioId: z.string().min(1).optional(),
    hasBellWardVisual: z.boolean().optional(),
    vfx3d: skillVfx3dSpecSchema.optional(),
  })
  .strict()
  .superRefine((vfx, ctx) => {
    if (vfx.vfxStartFrame > vfx.vfxPeakFrame || vfx.vfxPeakFrame > vfx.vfxEndFrame) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['vfxPeakFrame'],
        message: 'Expected vfxStartFrame <= vfxPeakFrame <= vfxEndFrame',
      })
    }
  })

const skillContinuousMobileLoopSpecSchema = z
  .object({
    standAnimClip: z.string().min(1),
    moveAnimClip: z.string().min(1),
    moveSpeedMultiplier: z.number().finite().min(0.4).max(1.2),
    holdSec: z.number().finite().min(0.3).max(3.0),
  })
  .strict()

const skillStageVariantSpecSchema = z
  .object({
    hand: z.enum(['left', 'right']),
    animClipOverride: z.string().min(1),
    animFrames: z.number().int().positive(),
    animFps: z.number().finite().positive(),
    contactFrame: z.number().int().nonnegative(),
    targetHurtAnimClip: z.string().min(1).optional(),
    targetHeavyHurtAnimClip: z.string().min(1).optional(),
    vfx: skillVfxDeliverySpecSchema.optional(),
  })
  .strict()

export const skillStageDeliverySpecSchema = z
  .object({
    stageId: z.string().min(1),
    animKey: z.enum(['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest']),
    animClipOverride: z.string().min(1).optional(),
    animTimeScaleOverride: z.number().finite().min(0.5).max(3.5).optional(),
    preserveActiveAnimClip: z.boolean().optional(),
    targetHurtAnimClip: z.string().min(1).optional(),
    targetHeavyHurtAnimClip: z.string().min(1).optional(),
    variantSpecs: z.array(skillStageVariantSpecSchema).min(1).optional(),
    animFrames: z.number().int().positive(),
    animFps: z.number().finite().positive(),
    contactFrame: z.number().int().nonnegative(),
    chainStartFrame: z.number().int().nonnegative().optional(),
    chainFollowThroughFrame: z.number().int().positive().optional(),
    stagePowerRatio: z.number().finite().min(0.15).max(2.0).default(1),
    flatBonusDamageScale: z.number().finite().min(0).max(3.0).optional(),
    stageCadenceSec: z.number().finite().min(0.2).max(3.5).optional(),
    minAttackSpeed: z.number().finite().min(0.5).max(2.5).optional(),
    fixedTiming: z.boolean().optional(),
    breakDamage: z.number().finite().min(0).max(120).optional(),
    windupBreakDamage: z.number().finite().min(0).max(180).optional(),
    armorPierceFraction: z.number().finite().min(0).max(1).optional(),
    targetingMode: skillSpatialTargetingModeSchema,
    forwardGroundOffsetPx: z.number().finite().nonnegative(),
    defaultAoeRadiusPx: z.number().finite().nonnegative(),
    arcAngleDeg: z.number().finite().positive().max(360).optional(),
    lineWidthPx: z.number().finite().positive().optional(),
    projectileSpeedPxPerSec: z.number().finite().positive().optional(),
    dashDistancePx: z.number().finite().positive().optional(),
    dashStopBeforeTarget: z.boolean().optional(),
    dashBehindTargetOffsetPx: z.number().finite().min(20).max(120).optional(),
    freeDirectionalDash: z.boolean().optional(),
    dashBackward: z.boolean().optional(),
    dashLandingAoe: z.boolean().optional(),
    deflectHostileProjectilesWindowSec: z.number().finite().min(0.05).max(1.5).optional(),
    singleTargetBonusDamageFraction: z.number().finite().min(0.05).max(0.5).optional(),
    tauntRadiusPx: z.number().finite().min(40).max(320).optional(),
    tauntDurationSec: z.number().finite().min(0.5).max(12.0).optional(),
    preContactFootVisualSpec: skillPreContactFootVisualSpecSchema.optional(),
    windupVfx3d: skillVfx3dSpecSchema.optional(),
    windupAudioId: z.string().min(1).optional(),
    audioPitch: z.number().finite().min(0.5).max(2.0).optional(),
    currentMpDamageReductionSpec: skillCurrentMpDamageReductionSpecSchema.optional(),
    projectileSpec: skillProjectileSpecSchema.optional(),
    secondaryProjectileSpec: skillSecondaryProjectileSpecSchema.optional(),
    groundZoneSpec: skillGroundZoneSpecSchema.optional(),
    dotOnHitSpec: skillDotSpecSchema.optional(),
    selfBuffSpec: skillSelfBuffSpecSchema.optional(),
    channelSpec: skillChannelSpecSchema.optional(),
    sectGaugeBarrageSpec: skillSectGaugeBarrageSpecSchema.optional(),
    skyConstellationBarrageSpec: skillSkyConstellationBarrageSpecSchema.optional(),
    continuousMobileLoop: skillContinuousMobileLoopSpecSchema.optional(),
    repeatHitSpec: skillRepeatHitSpecSchema.optional(),
    vortexPullSpec: skillVortexPullSpecSchema.optional(),
    uninterruptibleAnim: z.boolean().optional(),
    knockbackPx: z.number().finite().min(0).max(90).optional(),
    radialKnockback: z.boolean().optional(),
    radialKnockbackPx: z.number().finite().min(0).max(90).optional(),
    staggerSec: z.number().finite().min(0).max(0.75).optional(),
    iFrameDurationSec: z.number().finite().min(0).max(2.5).optional(),
    bonusMaxHpShredStacks: z.number().int().min(1).max(5).optional(),
    suppressPrimaryMaxHpShred: z.boolean().optional(),
    returnToOriginAfterSec: z.number().finite().min(0.05).max(5.0).optional(),
    returnBurstKind: z.string().min(1).optional(),
    contactBurstKind: z.string().min(1).optional(),
    contactVfx3d: skillVfx3dSpecSchema.optional(),
    contactAudioId: z.string().min(1).optional(),
    contactWorldScale: z.number().finite().min(0.4).max(2.5).optional(),
    onHitBurstKind: z.string().min(1).optional(),
    onHitVfx3d: skillVfx3dSpecSchema.optional(),
    onHitOncePerCast: z.boolean().optional(),
    onHitSkyBeamSpec: skillProjectileOnHitSkyBeamSpecSchema.optional(),
    vfx: skillVfxDeliverySpecSchema,
  })
  .strict()
  .superRefine((stage, ctx) => {
    if (stage.contactFrame >= stage.animFrames) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['contactFrame'],
        message: `contactFrame (${stage.contactFrame}) must be < animFrames (${stage.animFrames})`,
      })
    }
    if (stage.targetingMode === 'projectile' && !stage.projectileSpec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['projectileSpec'],
        message: 'targetingMode projectile requires projectileSpec',
      })
    }
    if (stage.targetingMode === 'ground_zone' && !stage.groundZoneSpec) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['groundZoneSpec'],
        message: 'targetingMode ground_zone requires groundZoneSpec',
      })
    }
  })

export type SkillStageDeliverySpec = z.infer<typeof skillStageDeliverySpecSchema>

const skillExtendedParryCounterSpecSchema = z
  .object({
    parryAnimClip: z.string().min(1),
    totalWindowSec: z.number().finite().min(0.35).max(2.5),
    perfectWindowSec: z.number().finite().min(0.1).max(0.8),
    normalCurrentHpBonusRatio: z.number().finite().min(0).max(0.5),
    perfectCurrentHpBonusRatio: z.number().finite().min(0).max(0.8),
    negateAllHitsInWindow: z.boolean().optional(),
    mpRestoreOnParryFraction: z.number().finite().min(0).max(0.25).optional(),
    normalCounterStage: skillStageDeliverySpecSchema,
    perfectCounterStage: skillStageDeliverySpecSchema,
  })
  .strict()

function computeStageEffectivePowerRatio(stage: SkillStageDeliverySpec): number {
  const rep = stage.repeatHitSpec
  const primary = rep
    ? rep.perHitPowerRatios && rep.perHitPowerRatios.length > 0
      ? rep.perHitPowerRatios.reduce((acc, r) => acc + r, 0)
      : rep.hitCount * rep.perHitPowerRatio
    : stage.defaultAoeRadiusPx === 0 && stage.secondaryProjectileSpec
      ? 0
      : stage.stagePowerRatio
  return primary + (stage.secondaryProjectileSpec?.powerRatio ?? 0)
}

export const combatSkillDefSchema = z
  .object({
    skillId: z.string().min(1),
    slotId: skillSlotIdSchema,
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    element: elementOrPhysicalSchema,
    damageType: damageTypeSchema,
    damageComponents: z.array(damageComponentSpecSchema).min(1),
    powerMultiplier: z.number().finite().positive(),
    flatBonusDamage: z.number().finite().nonnegative().optional(),
    postScaleFlatBonus: z.number().finite().nonnegative().optional(),
    armorPierceFraction: z.number().finite().min(0).max(1).optional(),
    mpCost: z.number().finite().nonnegative(),
    cooldownSec: z.number().finite().nonnegative(),
    maxCharges: z.number().int().min(1).max(5).optional(),
    chargeRechargeSec: z.number().finite().min(0.5).max(30).optional(),
    engageRangePx: z.number().finite().nonnegative(),
    meleeContactStandoffM: z.number().finite().min(0.6).max(4.0).optional(),
    meleeGapCloseRangeM: z.number().finite().min(0.8).max(6.0).optional(),
    sealElement: z.enum(ELEMENTS).optional(),
    sealStacksToAdd: z.number().int().nonnegative().optional(),
    canTriggerReactions: z.boolean(),
    moveSpeedMultiplier: z.number().finite().positive().optional(),
    fixedCadenceSec: z.number().finite().min(0.2).max(3.5).optional(),
    comboCycleCooldownSec: z.number().finite().min(0).max(5.0).optional(),
    comboResetTimeoutSec: z.number().finite().min(0.4).max(8.0).optional(),
    weaponQualification: weaponQualificationKeySchema.optional(),
    battleStanceId: heroBattleStanceIdSchema.optional(),
    comboExecutionMode: skillComboExecutionModeSchema.default('per_cast_cycle'),
    isPassiveSlot: z.boolean().optional(),
    passiveWardAuraSpec: skillPassiveWardAuraSpecSchema.optional(),
    passiveDirectionalVitalSpec: skillPassiveDirectionalVitalSpecSchema.optional(),
    extendedParryCounterSpec: skillExtendedParryCounterSpecSchema.optional(),
    passiveDotAuraSpec: skillPassiveDotAuraSpecSchema.optional(),
    passiveYinYangCounterMarkSpec: skillPassiveYinYangCounterMarkSpecSchema.optional(),
    uncontrollableBaguaBarrageSpec: skillUncontrollableBaguaBarrageSpecSchema.optional(),
    mpScaledMultiStageSpec: skillMpScaledMultiStageSpecSchema.optional(),
    passiveBaguaTrigramArraySpec: skillPassiveBaguaTrigramArraySpecSchema.optional(),
    toggleStanceSpec: skillToggleStanceSpecSchema.optional(),
    aerialStepSpec: skillAerialStepSpecSchema.optional(),
    audioId: z.string().min(1).optional(),
    stages: z.array(skillStageDeliverySpecSchema).min(1),
  })
  .strict()
  .superRefine((skill, ctx) => {
    if (skill.comboExecutionMode === 'multi_hit_sequence') {
      const hasSecProj = skill.stages.some((st) => st.secondaryProjectileSpec !== undefined)
      const ratioSum = skill.stages.reduce((acc, stage) => acc + computeStageEffectivePowerRatio(stage), 0)
      const invalid = hasSecProj ? ratioSum < 0.95 || ratioSum > 1.25 : Math.abs(ratioSum - 1) > 0.005
      if (invalid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['stages'],
          message: `multi_hit_sequence effective stagePowerRatio sum invalid (got ${ratioSum.toFixed(4)})`,
        })
      }
    }
  })

export type CombatSkillDef = z.infer<typeof combatSkillDefSchema>
export type CombatSkillDefInput = z.input<typeof combatSkillDefSchema>

export interface CombatEntity {
  id: CombatEntityId
  templateId?: string
  name: string
  type: 'player' | 'enemy'
  baseStats: ResolvedCombatStats
  stats: ResolvedCombatStats
  currentHp: number
  maxHp: number
  currentMp: number
  maxMp: number
  currentWard: number
  externalWard?: { sourceId: string; amount: number }
  currentEarthArmor: number
  maxEarthArmor: number
  effectiveMaxHpReductionFraction?: number
  unreducedMaxHp?: number
  secondsSinceLastHitLanded: number
  realmIndex: number
  zoneTierIndex: number
  breakthroughGrade?: number
  alive: boolean
  isElite?: boolean
  isBoss?: boolean
  undefeatable?: boolean
}

export const combatEntitySchema = z
  .object({
    id: z.string().min(1),
    templateId: z.string().min(1).optional(),
    name: z.string().min(1),
    type: z.enum(['player', 'enemy']),
    baseStats: resolvedCombatStatsSchema,
    stats: resolvedCombatStatsSchema,
    currentHp: z.number().finite().nonnegative(),
    maxHp: z.number().finite().positive(),
    currentMp: z.number().finite().nonnegative(),
    maxMp: z.number().finite().nonnegative(),
    currentWard: z.number().finite().nonnegative(),
    externalWard: z
      .object({
        sourceId: z.string().min(1),
        amount: z.number().finite().nonnegative(),
      })
      .strict()
      .optional(),
    currentEarthArmor: z.number().finite().nonnegative(),
    maxEarthArmor: z.number().finite().nonnegative(),
    effectiveMaxHpReductionFraction: z.number().finite().min(0).max(0.99).optional(),
    unreducedMaxHp: z.number().finite().positive().optional(),
    secondsSinceLastHitLanded: z.number().finite().nonnegative(),
    realmIndex: z.number().int().min(0).max(5),
    zoneTierIndex: z.number().int().min(0).max(5),
    breakthroughGrade: z.number().int().min(1).max(6).optional(),
    alive: z.boolean(),
    isElite: z.boolean().optional(),
    isBoss: z.boolean().optional(),
    undefeatable: z.boolean().optional(),
  })
  .strict()
