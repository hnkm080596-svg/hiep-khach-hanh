// Pure TypeScript and Zod contracts for 3D skill delivery mechanics (projectiles,
// ground zones, DoTs, self-buffs) and declarative 3D VFX descriptors.

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'

const ELEMENT_OR_PHYSICAL_VALUES = [...ELEMENTS, 'physical'] as const
export const elementOrPhysicalSchema = z.enum(ELEMENT_OR_PHYSICAL_VALUES)
export type ElementOrPhysical = z.infer<typeof elementOrPhysicalSchema>

export const VFX3D_MESH_KINDS = [
  'slash_arc_wide',
  'slash_arc_crescent',
  'thrust_cone',
  'shockwave_ring',
  'vortex_pillar',
  'shield_dome',
  'projectile_bolt',
] as const

const vfx3dMeshKindSchema = z.enum(VFX3D_MESH_KINDS)

const SKILL_COMBO_EXECUTION_MODES = ['per_cast_cycle', 'multi_hit_sequence'] as const
export const skillComboExecutionModeSchema = z.enum(SKILL_COMBO_EXECUTION_MODES)

export const skillVfx3dSpecSchema = z
  .object({
    presetId: z.string().min(1),
    meshKind: vfx3dMeshKindSchema,
    customMeshId: z.string().min(1).optional(),
    textureSlot: z.string().min(1),
    secondaryTextureSlot: z.string().min(1).optional(),
    elementPalette: elementOrPhysicalSchema,
    hdrIntensity: z.number().finite().min(0.8).max(4.0),
    lightRadiusM: z.number().finite().min(0).max(10.0),
    lightColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accentColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    hitstopMs: z.number().int().min(0).max(60),
    cameraShakePx: z.number().finite().min(0).max(10),
    groundConform: z.boolean().default(false),
    subUvRows: z.number().int().min(1).max(8).optional(),
    subUvCols: z.number().int().min(1).max(8).optional(),
    previewLayer: z.enum(['full', 'skill_only', 'impact_only']).optional(),
  })
  .strict()

export const skillProjectileHomingSpecSchema = z
  .object({
    homingDelaySec: z.number().finite().min(0).max(1.0).default(0.04),
    turnRateRadPerSec: z.number().finite().min(0.5).max(30),
    turnAccelRadPerSec2: z.number().finite().min(0).max(60).default(0),
    maxSpeedMultiplier: z.number().finite().min(1.0).max(2.5).default(1.0),
    closeRangeTurnBoostPx: z.number().finite().min(0).max(240).default(0),
    fallbackForwardDistPx: z.number().finite().min(40).max(400).default(240),
  })
  .strict()

export type SkillProjectileHomingSpec = z.infer<typeof skillProjectileHomingSpecSchema>

const skillProjectileMpRatioSpreadSpecSchema = z
  .object({
    minCount: z.number().int().min(1).max(7),
    maxCount: z.number().int().min(1).max(12),
    angleStepDeg: z.number().finite().min(1).max(45),
  })
  .strict()
  .refine((spec) => spec.minCount <= spec.maxCount, {
    message: 'mpRatioSpreadSpec requires minCount <= maxCount',
  })

export const skillProjectileRadialEmitterSpecSchema = z
  .object({
    firstEmitDelaySec: z.number().finite().min(0).max(1.0),
    emitIntervalSec: z.number().finite().min(0.04).max(1.0),
    needlesPerRing: z.number().int().min(1).max(16),
    ringAngularStepDeg: z.number().finite().min(-180).max(180).default(27),
    finalNovaCount: z.number().int().min(0).max(24).default(0),
    childSpawnRimOffsetPx: z.number().finite().min(0).max(60).default(18),
    childSpeedPxPerSec: z.number().finite().min(200).max(1200),
    childRadiusPx: z.number().finite().min(8).max(48),
    childMaxRangePx: z.number().finite().min(60).max(360),
    childPierceCount: z.number().int().min(0).max(8).default(0),
    childStopsAtObstacle: z.boolean().default(true),
    childPowerRatio: z.number().finite().min(0.05).max(1.5),
    childBreakDamage: z.number().finite().min(0).max(40).default(1),
    childBurstKind: z.string().min(1),
    childVfx3d: skillVfx3dSpecSchema,
    childOnHitBurstKind: z.string().min(1).optional(),
    childOnHitVfx3d: skillVfx3dSpecSchema.optional(),
    ringAudioId: z.string().min(1).optional(),
    finalNovaAudioId: z.string().min(1).optional(),
  })
  .strict()

export type SkillProjectileRadialEmitterSpec = z.infer<typeof skillProjectileRadialEmitterSpecSchema>

export const skillProjectileSpecSchema = z
  .object({
    speedPxPerSec: z.number().finite().min(200).max(1200),
    radiusPx: z.number().finite().min(10).max(60),
    endRadiusPx: z.number().finite().min(10).max(160).optional(),
    maxRangePx: z.number().finite().min(80).max(420),
    pierceCount: z.number().int().min(0).max(8),
    pierceAll: z.boolean().optional(),
    spreadCount: z.number().int().min(1).max(7),
    spreadAngleDeg: z.number().finite().min(0).max(120),
    stopsAtObstacle: z.boolean(),
    groundConform: z.boolean().optional(),
    spinSpeedRadPerSec: z.number().finite().min(-30).max(30).optional(),
    passThroughEnemies: z.boolean().optional(),
    initialFanAnglesDeg: z.array(z.number().finite().min(-180).max(180)).min(1).max(12).optional(),
    homingSpec: skillProjectileHomingSpecSchema.optional(),
    mpRatioSpreadSpec: skillProjectileMpRatioSpreadSpecSchema.optional(),
    sameTargetDamageMultipliers: z.array(z.number().finite().min(0.01).max(2.0)).min(1).max(16).optional(),
    radialEmitterSpec: skillProjectileRadialEmitterSpecSchema.optional(),
  })
  .strict()

export type SkillProjectileSpec = z.infer<typeof skillProjectileSpecSchema>

export const skillDotSpecSchema = z
  .object({
    effectId: z.string().min(1),
    dpsMightRatio: z.number().finite().min(0.05).max(0.5),
    durationSec: z.number().finite().min(1.0).max(8.0),
    maxStacks: z.number().int().min(1).max(6),
    healCutFraction: z.number().finite().min(0).max(0.45).optional(),
  })
  .strict()

export type SkillDotSpec = z.infer<typeof skillDotSpecSchema>

export const skillGroundZoneSpecSchema = z
  .object({
    zoneVisualId: z.string().min(1),
    radiusPx: z.number().finite().min(60).max(200),
    durationSec: z.number().finite().min(1.5).max(7.0),
    tickIntervalSec: z.number().finite().min(0.3).max(1.5),
    tickPowerMultiplier: z.number().finite().min(0.1).max(0.5),
    breakDamagePerTick: z.number().finite().min(0).max(50).optional(),
    applySealEveryNTicks: z.number().int().min(1).max(8),
    trapEnemiesInside: z.boolean().optional(),
    tickBurstKind: z.string().min(1).optional(),
    dotSpec: skillDotSpecSchema.optional(),
    slowFraction: z.number().finite().min(0).max(0.4).optional(),
    armorShredFraction: z.number().finite().min(0).max(0.25).optional(),
    wardRegenFraction: z.number().finite().min(0).max(0.08).optional(),
    maxActivePerCaster: z.number().int().min(1).max(3).default(2),
  })
  .strict()

export type SkillGroundZoneSpec = z.infer<typeof skillGroundZoneSpecSchema>

export const WEAPON_AURA_KINDS = ['golden_flame_blade'] as const
export type WeaponAuraKind = (typeof WEAPON_AURA_KINDS)[number]

export const BODY_AURA_KINDS = [
  'luu_van_cloud_ribbons',
  'di_hoa_lotus_shield',
  'floating_back_swords',
] as const
export type BodyAuraKind = (typeof BODY_AURA_KINDS)[number]

export const GROUND_AURA_KINDS = [
  'swastika_golden',
  'luong_nghi_dot_ring',
  'chan_vo_bagua_8trigram',
] as const
export type GroundAuraKind = (typeof GROUND_AURA_KINDS)[number]

export const DEBUFF_VISUAL_KINDS = [
  'lotus_five_petal',
  'tai_chi_vital',
  'yin_yang_mark',
  'chan_vo_target_bagua',
  'v34_target_stack',
  'poisoned',
  'internal_injury',
] as const
export type DebuffVisualKind = (typeof DEBUFF_VISUAL_KINDS)[number]

const skillMaxHpShredSpecSchema = z
  .object({
    debuffId: z.string().min(1),
    visualKind: z.enum(DEBUFF_VISUAL_KINDS),
    reductionPerStack: z.number().finite().min(0.01).max(0.2),
    maxStacks: z.number().int().min(1).max(10),
    clearsOutOfCombat: z.boolean().default(true),
  })
  .strict()

export type SkillMaxHpShredSpec = z.infer<typeof skillMaxHpShredSpecSchema>

const skillTransformBuffSpecSchema = z
  .object({
    buffId: z.string().min(1),
    durationSec: z.number().finite().min(1.0).max(20.0),
    damageMultiplier: z.number().finite().min(1.0).max(3.0).default(1.0),
    nonLethalFloorHp: z.number().int().min(0).max(10).default(0),
    selfNonLethalFloorHp: z.number().int().min(0).max(10).default(0),
    unresistableEffects: z.boolean().default(false),
    weaponAuraKind: z.enum(WEAPON_AURA_KINDS).optional(),
    groundAuraKind: z.enum(GROUND_AURA_KINDS).optional(),
    onHitMaxHpShredSpec: skillMaxHpShredSpecSchema.optional(),
    slotOverrides: z
      .partialRecord(z.enum(['auto', 'special', 'agile', 'ultimate']), z.string().min(1))
      .optional(),
  })
  .strict()

export const skillSelfBuffSpecSchema = z
  .object({
    grantWardFraction: z.number().finite().min(0).max(0.3).optional(),
    forgeEarthArmorFraction: z.number().finite().min(0).max(0.45).optional(),
    armorBoostFraction: z.number().finite().min(0).max(0.5).optional(),
    moveSpeedBoostFraction: z.number().finite().min(0).max(0.35).optional(),
    durationSec: z.number().finite().min(0.5).max(20.0).optional(),
    targetMpDrainFraction: z.number().finite().min(0).max(0.12).optional(),
    slowOnHitFraction: z.number().finite().min(0).max(0.35).optional(),
    healCutOnHitFraction: z.number().finite().min(0).max(0.4).optional(),
    transformBuffSpec: skillTransformBuffSpecSchema.optional(),
  })
  .strict()

export const skillChannelSpecSchema = z
  .object({
    durationSec: z.number().finite().min(0.5).max(8.0),
    tickIntervalSec: z.number().finite().min(0.15).max(1.5),
    tickPowerRatio: z.number().finite().min(0.05).max(1.0),
    tickBreakDamage: z.number().finite().min(0).max(40).default(6),
    aoeRadiusPx: z.number().finite().min(40).max(240),
    moveSpeedMultiplier: z.number().finite().min(0.25).max(1.25).default(0.65),
    reflectProjectiles: z.boolean().default(false),
    reflectRadiusPx: z.number().finite().min(40).max(240).optional(),
    reflectDamageMultiplier: z.number().finite().min(0.5).max(3.0).default(1.25),
    standAnimClip: z.string().min(1),
    moveAnimClip: z.string().min(1),
    spinVfxPresetId: z.string().min(1),
    continuousUntilStopped: z.boolean().optional(),
    mpDrainMaxMpFractionPerSec: z.number().finite().min(0).max(0.25).optional(),
    stopWhenOutOfCombat: z.boolean().optional(),
    minChannelSec: z.number().finite().min(0).max(5.0).optional(),
    deflectProjectiles: z.boolean().optional(),
    deflectRadiusPx: z.number().finite().min(40).max(240).optional(),
    scaleTickRateByAttackSpeed: z.boolean().optional(),
    tickAudioId: z.string().min(1).optional(),
  })
  .strict()

export type SkillChannelSpec = z.infer<typeof skillChannelSpecSchema>

export const skillRepeatHitSpecSchema = z
  .object({
    hitCount: z.number().int().min(1).max(6),
    intervalSec: z.number().finite().min(0.08).max(1.5),
    firstPulseDelaySec: z.number().finite().min(0.04).max(1.5).optional(),
    suppressInitialStageHit: z.boolean().optional(),
    initialHitUseStageSpec: z.boolean().optional(),
    perHitPowerRatio: z.number().finite().min(0.02).max(2.0),
    perHitPowerRatios: z.array(z.number().finite().min(0.02).max(2.0)).min(1).max(6).optional(),
    perHitFlatBonusScale: z.number().finite().min(0).max(3.0).optional(),
    perHitBreakDamage: z.number().finite().min(0).max(40).default(0),
    perHitBreakDamages: z.array(z.number().finite().min(0).max(80)).min(1).max(6).optional(),
    perHitKnockbackPx: z.number().finite().min(0).max(120).optional(),
    perHitStaggerSec: z.number().finite().min(0).max(1.2).optional(),
    perHitTargetHurtAnimClip: z.string().min(1).optional(),
    perHitTargetHeavyHurtAnimClip: z.string().min(1).optional(),
    perHitBurstKind: z.string().min(1).optional(),
    perHitBurstKinds: z.array(z.string().min(1)).min(1).max(6).optional(),
    perHitVfx3d: skillVfx3dSpecSchema.optional(),
    perHitVfx3ds: z.array(skillVfx3dSpecSchema).min(1).max(6).optional(),
    applySealOnExtraHits: z.boolean().default(false),
    anchorToCastOrigin: z.boolean().optional(),
    lockImpactPoint: z.boolean().optional(),
    perPulseAngleOffsetsDeg: z.array(z.number().finite().min(-180).max(180)).min(1).max(6).optional(),
    finalPulseOnlyKnockback: z.boolean().optional(),
    perHitAudioId: z.string().min(1).optional(),
    perHitAudioIds: z.array(z.string().min(1)).min(1).max(6).optional(),
    perHitAudioPitches: z.array(z.number().finite().min(0.5).max(2.0)).min(1).max(6).optional(),
    finalPulseAudioId: z.string().min(1).optional(),
    finalPulseWorldScale: z.number().finite().min(0.4).max(2.5).optional(),
    finalPulseIsClimax: z.boolean().optional(),
  })
  .strict()
  .refine((spec) => spec.hitCount >= 2 || spec.suppressInitialStageHit === true, {
    message: 'repeatHitSpec requires hitCount >= 2 unless suppressInitialStageHit is true',
  })

export const skillSecondaryProjectileSpecSchema = z
  .object({
    projectileSpec: skillProjectileSpecSchema,
    powerRatio: z.number().finite().min(0.05).max(1.5),
    breakDamage: z.number().finite().min(0).max(80).default(0),
    knockbackPx: z.number().finite().min(0).max(90).optional(),
    staggerSec: z.number().finite().min(0).max(0.75).optional(),
    delaySec: z.number().finite().min(0).max(3.0).default(0),
    burstKind: z.string().min(1).optional(),
    vfx3d: skillVfx3dSpecSchema.optional(),
    onHitBurstKind: z.string().min(1).optional(),
    onHitVfx3d: skillVfx3dSpecSchema.optional(),
    onHitOncePerCast: z.boolean().optional(),
    allowSealApplication: z.boolean().optional(),
    applyMaxHpShred: z.boolean().optional(),
    launchPerRepeatPulse: z.boolean().optional(),
    launchFromCastOrigin: z.boolean().optional(),
    launchFromImpactPoint: z.boolean().optional(),
  })
  .strict()

export const skillSectGaugeBarrageTierSchema = z
  .object({
    id: z.enum(['small', 'medium', 'large']),
    aoeRadiusPx: z.number().finite().min(28).max(180),
    vfxScale: z.number().finite().min(0.4).max(2.2),
    powerRatio: z.number().finite().min(0.05).max(2.0),
    breakDamage: z.number().finite().min(0).max(60).default(6),
  })
  .strict()

export const skillSectGaugeBarrageSpecSchema = z
  .object({
    requiredGaugeNameKey: z.string().min(1),
    baseCount: z.number().int().min(1).max(8),
    pointsPerExtra: z.number().finite().min(1).max(100),
    maxCount: z.number().int().min(1).max(12),
    totalDurationSec: z.number().finite().min(0.2).max(3.0),
    firstDropDelaySec: z.number().finite().min(0).max(1.0),
    scatterRadiusPx: z.number().finite().min(0).max(180),
    nearbyTargetSearchRadiusPx: z.number().finite().min(40).max(360),
    sizeTiers: z.array(skillSectGaugeBarrageTierSchema).min(1).max(5),
    overlapDamageCurve: z.array(z.number().finite().min(0.05).max(1.5)).min(1).max(12),
    palmBurstKind: z.string().min(1),
    palmVfx3d: skillVfx3dSpecSchema,
    palmAudioId: z.string().min(1).optional(),
    finalPalmBurstKind: z.string().min(1),
    finalPalmVfx3d: skillVfx3dSpecSchema,
    finalPalmAudioId: z.string().min(1).optional(),
  })
  .strict()

export type SkillSectGaugeBarrageTier = z.infer<typeof skillSectGaugeBarrageTierSchema>
export type SkillSectGaugeBarrageSpec = z.infer<typeof skillSectGaugeBarrageSpecSchema>

const skillSkyConstellationFullBonusSpecSchema = z
  .object({
    requiredSwords: z.number().int().min(2).max(12),
    delayAfterLastImpactSec: z.number().finite().min(0).max(1.0),
    bonusPowerRatio: z.number().finite().min(0.05).max(2.0),
    bonusBreakDamage: z.number().finite().min(0).max(80).default(24),
    aoeRadiusPx: z.number().finite().min(28).max(180),
    burstKind: z.string().min(1),
    vfx3d: skillVfx3dSpecSchema,
    audioId: z.string().min(1).optional(),
  })
  .strict()

const skillSkyConstellationMaxSwordBonusSpecSchema = z
  .object({
    requiredSwords: z.number().int().min(1).max(12),
    bonusPowerRatio: z.number().finite().min(0.05).max(2.0),
    bonusBreakDamage: z.number().finite().min(0).max(80).default(24),
    impactWorldScale: z.number().finite().min(0.5).max(3.0).default(1.38),
    audioId: z.string().min(1).optional(),
  })
  .strict()

export const skillSkyConstellationBarrageSpecSchema = z
  .object({
    minSwords: z.number().int().min(1).max(7).default(1),
    maxSwords: z.number().int().min(1).max(12).default(7),
    starOffsetsM: z.array(z.tuple([z.number().finite(), z.number().finite()])).min(1).max(12).optional(),
    randomScatterRadiusM: z.number().finite().min(0).max(4).optional(),
    constellationEdges: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])).optional(),
    staggerIntervalSec: z.number().finite().min(0.02).max(0.5),
    swordGatherSec: z.number().finite().min(0.02).max(0.8),
    swordPlungeSec: z.number().finite().min(0.02).max(0.8),
    swordAoeRadiusPx: z.number().finite().min(20).max(140),
    perSwordPowerRatio: z.number().finite().min(0.05).max(1.5),
    perSwordBreakDamage: z.number().finite().min(0).max(40).default(5),
    sameTargetDecayBase: z.number().finite().min(0.2).max(1.0).default(0.72),
    sameTargetDecayFloor: z.number().finite().min(0.05).max(1.0).default(0.3),
    swordBurstKind: z.string().min(1),
    swordVfx3d: skillVfx3dSpecSchema,
    swordImpactBurstKind: z.string().min(1),
    swordImpactVfx3d: skillVfx3dSpecSchema,
    swordAudioId: z.string().min(1).optional(),
    fullConstellationBonus: skillSkyConstellationFullBonusSpecSchema.optional(),
    maxSwordBonus: skillSkyConstellationMaxSwordBonusSpecSchema.optional(),
  })
  .strict()
  .refine(
    (spec) =>
      spec.minSwords <= spec.maxSwords &&
      ((spec.starOffsetsM !== undefined && spec.starOffsetsM.length >= spec.maxSwords) ||
        spec.randomScatterRadiusM !== undefined),
    {
      message: 'skyConstellationBarrageSpec requires minSwords <= maxSwords and either starOffsetsM (>= maxSwords) or randomScatterRadiusM',
    },
  )

export type SkillSkyConstellationBarrageSpec = z.infer<typeof skillSkyConstellationBarrageSpecSchema>

export const skillProjectileOnHitSkyBeamSpecSchema = z
  .object({
    requiredLearnedSkillId: z.string().min(1),
    gatherSec: z.number().finite().min(0.02).max(0.8),
    plungeSec: z.number().finite().min(0.02).max(0.8),
    aoeRadiusPx: z.number().finite().min(20).max(140),
    fallbackPowerRatio: z.number().finite().min(0.05).max(1.5),
    fallbackBreakDamage: z.number().finite().min(0).max(40).default(5),
    beamBurstKind: z.string().min(1),
    beamVfx3d: skillVfx3dSpecSchema,
    impactBurstKind: z.string().min(1),
    impactVfx3d: skillVfx3dSpecSchema,
    audioId: z.string().min(1).optional(),
  })
  .strict()

export type SkillProjectileOnHitSkyBeamSpec = z.infer<typeof skillProjectileOnHitSkyBeamSpecSchema>

export const skillVortexPullSpecSchema = z
  .object({
    anchorMode: z.enum(['caster', 'impact_point']).optional(),
    radiusPx: z.number().finite().min(40).max(420),
    pullDistancePx: z.number().finite().min(10).max(360).optional(),
    pullSpeedPxPerSec: z.number().finite().min(10).max(800).optional(),
    minDistanceFromCasterPx: z.number().finite().min(12).max(120).default(56),
    stopDistancePx: z.number().finite().min(8).max(120).optional(),
    durationSec: z.number().finite().min(0.1).max(1.5).default(0.65),
    interruptWindup: z.boolean().optional(),
    slowFraction: z.number().finite().min(0).max(0.45).optional(),
  })
  .strict()
  .refine((spec) => spec.pullDistancePx !== undefined || spec.pullSpeedPxPerSec !== undefined, {
    message: 'skillVortexPullSpec requires pullDistancePx or pullSpeedPxPerSec',
  })

export type SkillVortexPullSpec = z.infer<typeof skillVortexPullSpecSchema>

export const skillPassiveWardAuraSpecSchema = z
  .object({
    bodyAuraKind: z.enum(BODY_AURA_KINDS),
    maxHpWardFraction: z.number().finite().min(0.05).max(0.45),
    regenMaxHpFractionPerSec: z.number().finite().min(0.005).max(0.15),
  })
  .strict()

export type SkillPassiveWardAuraSpec = z.infer<typeof skillPassiveWardAuraSpecSchema>

export const skillPassiveDirectionalVitalSpecSchema = z
  .object({
    debuffId: z.string().min(1),
    visualKind: z.enum(DEBUFF_VISUAL_KINDS),
    singleHitsBeforeGrandArray: z.number().int().min(2).max(6).default(3),
    vitalBonusMightMultiplier: z.number().finite().min(0.1).max(2.5),
    vitalMaxHpCapFraction: z.number().finite().min(0.02).max(0.25).default(0.08),
    grandArrayBonusMightMultiplier: z.number().finite().min(0.4).max(4.5),
    wardRefillMaxHpFraction: z.number().finite().min(0).max(0.3).default(0.08),
    agileCooldownRefundSec: z.number().finite().min(0).max(8.0).default(2.2),
    windupBreakDamageBonus: z.number().finite().min(0).max(80).default(28),
    windupStaggerSec: z.number().finite().min(0).max(0.75).default(0.45),
    vitalHitBurstKind: z.string().min(1),
    vitalHitVfx3d: skillVfx3dSpecSchema,
    grandArrayDetonateBurstKind: z.string().min(1),
    grandArrayDetonateVfx3d: skillVfx3dSpecSchema,
  })
  .strict()

export type SkillPassiveDirectionalVitalSpec = z.infer<typeof skillPassiveDirectionalVitalSpecSchema>

export const skillToggleStanceSpecSchema = z
  .object({
    activationMaxMpFraction: z.number().finite().min(0).max(0.25),
    drainMaxMpFractionPerSec: z.number().finite().min(0).max(0.25),
    dodgeRefundMaxMpFraction: z.number().finite().min(0).max(0.25),
    dodgeRefundIcdSec: z.number().finite().min(0).max(5.0),
    palaceRadiusM: z.number().finite().min(0.6).max(6.0),
    microSidestepDurationSec: z.number().finite().min(0.08).max(1.0),
    fusionMainHeartScrollId: z.string().min(1).optional(),
    fusionPalaceRadiusMultiplier: z.number().finite().min(1.0).max(3.0).optional(),
  })
  .strict()

export type SkillToggleStanceSpec = z.infer<typeof skillToggleStanceSpecSchema>

export const skillAerialStepSpecSchema = z
  .object({
    peakHeightM: z.number().finite().min(0.3).max(3.5),
    sustainWindowSec: z.number().finite().min(0.15).max(3.0),
    totalAirDurationSec: z.number().finite().min(0.25).max(3.5),
    hazardImmuneMinHeightM: z.number().finite().min(0.1).max(2.0),
    secondStageApexHeightM: z.number().finite().min(0.4).max(4.0),
    secondStageExtendSec: z.number().finite().min(0.15).max(3.0),
    cloudPadPresetId: z.string().min(1),
  })
  .strict()

export type SkillAerialStepSpec = z.infer<typeof skillAerialStepSpecSchema>
