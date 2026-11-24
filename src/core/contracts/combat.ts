// Pure TypeScript and Zod contracts for real-time 2.5D combat entities, declarative skill
// stages (zero skillId branching), input commands, hit outcomes, and combat telemetry events.

import { z } from 'zod'
import { ELEMENTS, type ElementType, type WuxingRelation } from '../foundation/element'
import type { CombatEntityId, SkillId } from '../foundation/ids'
import { resolvedCombatStatsSchema, type ResolvedCombatStats } from './stats'

export const SKILL_SLOT_IDS = ['auto', 'special', 'agile', 'ultimate'] as const
export const skillSlotIdSchema = z.enum(SKILL_SLOT_IDS)
export type SkillSlotId = z.infer<typeof skillSlotIdSchema>

export const COMBAT_CONTEXTS = ['pve', 'pvp_duel', 'pvp_convoy'] as const
export type CombatContext = (typeof COMBAT_CONTEXTS)[number]

export function isPvpCombatContext(context?: CombatContext): boolean {
  return context === 'pvp_duel' || context === 'pvp_convoy'
}

const DAMAGE_TYPES = ['physical', 'primordial', 'elemental'] as const
const damageTypeSchema = z.enum(DAMAGE_TYPES)
export type DamageType = z.infer<typeof damageTypeSchema>

const ELEMENT_OR_PHYSICAL_VALUES = [...ELEMENTS, 'physical'] as const
export const elementOrPhysicalSchema = z.enum(ELEMENT_OR_PHYSICAL_VALUES)
export type ElementOrPhysical = z.infer<typeof elementOrPhysicalSchema>

const SKILL_SPATIAL_TARGETING_MODES = [
  'single_target',
  'ground_target',
  'self_aoe',
  'melee_arc',
  'line_pierce',
  'projectile',
  'dash_strike',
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

export const skillStageDeliverySpecSchema = z
  .object({
    stageId: z.string().min(1),
    animKey: z.enum(['idle', 'walk', 'run', 'attack', 'hurt', 'die', 'rest']),
    animFrames: z.number().int().positive(),
    animFps: z.number().finite().positive(),
    contactFrame: z.number().int().nonnegative(),
    targetingMode: skillSpatialTargetingModeSchema,
    forwardGroundOffsetPx: z.number().finite().nonnegative(),
    defaultAoeRadiusPx: z.number().finite().nonnegative(),
    arcAngleDeg: z.number().finite().positive().max(360).optional(),
    lineWidthPx: z.number().finite().positive().optional(),
    projectileSpeedPxPerSec: z.number().finite().positive().optional(),
    dashDistancePx: z.number().finite().positive().optional(),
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
  })

export type SkillStageDeliverySpec = z.infer<typeof skillStageDeliverySpecSchema>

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
    armorPierceFraction: z.number().finite().min(0).max(1).optional(),
    mpCost: z.number().finite().nonnegative(),
    cooldownSec: z.number().finite().nonnegative(),
    engageRangePx: z.number().finite().nonnegative(),
    sealElement: z.enum(ELEMENTS).optional(),
    sealStacksToAdd: z.number().int().nonnegative().optional(),
    canTriggerReactions: z.boolean(),
    moveSpeedMultiplier: z.number().finite().positive().optional(),
    audioId: z.string().min(1).optional(),
    stages: z.array(skillStageDeliverySpecSchema).min(1),
  })
  .strict()

export type CombatSkillDef = z.infer<typeof combatSkillDefSchema>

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

export const worldPointSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict()

export const combatCommandSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('move_direction'),
      dx: z.number().finite(),
      dy: z.number().finite(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('move_to_point'),
      point: worldPointSchema,
    })
    .strict(),
  z.object({ kind: z.literal('stop_move') }).strict(),
  z
    .object({
      kind: z.literal('select_target'),
      actorId: z.string().min(1).nullable(),
      engage: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('cast_skill'),
      slotId: skillSlotIdSchema,
      aimPoint: worldPointSchema.nullable().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('toggle_rest'),
      active: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('toggle_auto_combat'),
      enabled: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('use_portal'),
      portalId: z.string().min(1),
    })
    .strict(),
  z
    .object({
      kind: z.literal('interact_relay'),
      relayId: z.string().min(1),
    })
    .strict(),
  z.object({ kind: z.literal('respawn_player') }).strict(),
])

export type CombatCommand = z.infer<typeof combatCommandSchema>

export type HitOutcome = 'miss' | 'absorbed' | 'taken'
export type EvadeLayer = 'none' | 'spatial_miss' | 'accuracy_evasion'

export interface CombatHitOutcome {
  readonly sourceId: CombatEntityId
  readonly targetId: CombatEntityId
  readonly hitGroupId: string
  readonly outcome: HitOutcome
  readonly damageType: DamageType
  readonly rawDamage: number
  readonly finalDamage: number
  readonly hpDamage: number
  readonly earthArmorAbsorbed: number
  readonly externalWardAbsorbed: number
  readonly wardAbsorbed: number
  readonly manaShieldAbsorbed: number
  readonly critical: boolean
  readonly dodged: boolean
  readonly blocked: boolean
  readonly evadeLayer: EvadeLayer
  readonly targetKilled: boolean
  readonly triggeredReaction?: {
    readonly reactionId: string
    readonly relation: Exclude<WuxingRelation, 'neutral'>
    readonly triggerElement: ElementType
    readonly damageDealt: number
  }
}

export type CombatTelemetryEvent =
  | {
      readonly type: 'skill_cast'
      readonly timestampMs: number
      readonly actorId: string
      readonly skillId: SkillId
      readonly slotId: SkillSlotId
      readonly element: ElementOrPhysical
    }
  | {
      readonly type: 'hit_resolved'
      readonly timestampMs: number
      readonly outcome: CombatHitOutcome
    }
  | {
      readonly type: 'reaction_triggered'
      readonly timestampMs: number
      readonly sourceId: string
      readonly targetId: string
      readonly reactionId: string
      readonly relation: 'sinh' | 'khac'
      readonly triggerElement: ElementType
      readonly damageDealt: number
      readonly x: number
      readonly y: number
    }
  | {
      readonly type: 'actor_defeated'
      readonly timestampMs: number
      readonly actorId: string
      readonly killerId: string
      readonly templateId?: string
      readonly isBoss: boolean
      readonly isElite: boolean
      readonly combatExpGained: number
    }
  | {
      readonly type: 'vitals_changed'
      readonly timestampMs: number
      readonly entityId: string
      readonly hpBefore: number
      readonly hpAfter: number
      readonly maxHp: number
      readonly mpAfter: number
      readonly maxMp: number
      readonly wardAfter: number
      readonly earthArmorAfter: number
      readonly reason: string
    }
