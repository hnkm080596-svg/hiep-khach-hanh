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

export const skillProjectileSpecSchema = z
  .object({
    speedPxPerSec: z.number().finite().min(200).max(1200),
    radiusPx: z.number().finite().min(10).max(60),
    maxRangePx: z.number().finite().min(80).max(420),
    pierceCount: z.number().int().min(0).max(8),
    spreadCount: z.number().int().min(1).max(7),
    spreadAngleDeg: z.number().finite().min(0).max(120),
    stopsAtObstacle: z.boolean(),
  })
  .strict()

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
    tickIntervalSec: z.number().finite().min(0.4).max(1.5),
    tickPowerMultiplier: z.number().finite().min(0.1).max(0.5),
    breakDamagePerTick: z.number().finite().min(0).max(50).optional(),
    applySealEveryNTicks: z.number().int().min(1).max(4),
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

export const GROUND_AURA_KINDS = ['swastika_golden'] as const
export type GroundAuraKind = (typeof GROUND_AURA_KINDS)[number]

export const DEBUFF_VISUAL_KINDS = ['lotus_five_petal'] as const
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

export const skillVfx3dSpecSchema = z
  .object({
    presetId: z.string().min(1),
    meshKind: vfx3dMeshKindSchema,
    textureSlot: z.string().min(1),
    elementPalette: elementOrPhysicalSchema,
    hdrIntensity: z.number().finite().min(0.8).max(4.0),
    lightRadiusM: z.number().finite().min(0).max(10.0),
    lightColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    hitstopMs: z.number().int().min(0).max(60),
    cameraShakePx: z.number().finite().min(0).max(10),
    groundConform: z.boolean().default(false),
    subUvRows: z.number().int().min(1).max(8).optional(),
    subUvCols: z.number().int().min(1).max(8).optional(),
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
  })
  .strict()

export type SkillChannelSpec = z.infer<typeof skillChannelSpecSchema>

export const skillRepeatHitSpecSchema = z
  .object({
    hitCount: z.number().int().min(1).max(20),
    intervalSec: z.number().finite().min(0.08).max(1.5),
    perHitPowerRatio: z.number().finite().min(0.02).max(1.0),
    perHitBreakDamage: z.number().finite().min(0).max(40).default(0),
    applySealOnExtraHits: z.boolean().default(false),
  })
  .strict()

export const skillSecondaryProjectileSpecSchema = z
  .object({
    projectileSpec: skillProjectileSpecSchema,
    powerRatio: z.number().finite().min(0.05).max(1.5),
    breakDamage: z.number().finite().min(0).max(80).default(0),
    delaySec: z.number().finite().min(0).max(3.0).default(0),
    burstKind: z.string().min(1).optional(),
    vfx3d: skillVfx3dSpecSchema.optional(),
    allowSealApplication: z.boolean().optional(),
    applyMaxHpShred: z.boolean().optional(),
  })
  .strict()
