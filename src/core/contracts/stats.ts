// Pure TypeScript and Zod contracts for Five Base Stats (Ngu Can), modifiers,
// unified Hyperbolic Rating scale (K_zone), and resolved linear x10 combat stats.

import { z } from 'zod'

export const FIVE_BASE_STAT_KEYS = [
  'strength',
  'dexterity',
  'intelligence',
  'attunement',
  'vitality',
] as const

export type FiveBaseStatKey = (typeof FIVE_BASE_STAT_KEYS)[number]

export const FIVE_BASE_STAT_MIN = 10
export const FIVE_BASE_STAT_MAX = 10_000
export const FIVE_BASE_STAT_EXTREME_MAX = 14_000

const fiveBaseStatValueSchema = z
  .number()
  .finite()
  .min(FIVE_BASE_STAT_MIN)
  .max(FIVE_BASE_STAT_EXTREME_MAX)

export const fiveBaseStatsSchema = z
  .object({
    strength: fiveBaseStatValueSchema,
    dexterity: fiveBaseStatValueSchema,
    intelligence: fiveBaseStatValueSchema,
    attunement: fiveBaseStatValueSchema,
    vitality: fiveBaseStatValueSchema,
  })
  .strict()

export type FiveBaseStats = z.infer<typeof fiveBaseStatsSchema>

export const DEFAULT_FIVE_BASE_STATS: FiveBaseStats = {
  strength: FIVE_BASE_STAT_MIN,
  dexterity: FIVE_BASE_STAT_MIN,
  intelligence: FIVE_BASE_STAT_MIN,
  attunement: FIVE_BASE_STAT_MIN,
  vitality: FIVE_BASE_STAT_MIN,
}

export const DERIVED_STAT_KEYS = [
  'maxHp',
  'maxMp',
  'wardMax',
  'maxEarthArmor',
  'hpRegenPerSecond',
  'mpRegenPerSecond',
  'speed',
  'moveSpeedMultiplier',
  'might',
  'defense',
  'woodPower',
  'firePower',
  'earthPower',
  'metalPower',
  'waterPower',
  'primordialPower',
  'woodResistance',
  'fireResistance',
  'earthResistance',
  'metalResistance',
  'waterResistance',
  'woodPenetration',
  'firePenetration',
  'earthPenetration',
  'metalPenetration',
  'waterPenetration',
  'accuracyRating',
  'evasionRating',
  'armorRating',
  'critRating',
  'critDamageRating',
  'critAvoidanceRating',
  'guardRating',
  'ailmentResistRating',
  'ailmentPotencyRating',
  'armorMitigationPercent',
  'criticalRate',
  'criticalDamage',
  'criticalAvoidance',
  'critDamageReductionPercent',
  'ailmentResistPercent',
  'ailmentPotencyPercent',
  'blockChance',
  'blockEffectiveness',
  'enduranceThreshold',
  'endurancePercent',
  'manaShieldPercent',
  'wardBreakDamagePercent',
  'leechPercent',
  'healingEffectivenessPercent',
  'skillDamagePercent',
  'finalDamagePercent',
  'finalDamageReductionPercent',
  'dotResistancePercent',
  'chanceToIgnoreResistance',
  'neiResistanceIgnorePct',
  'multiHitRate',
  'blockRating',
  'breakBlockRating',
  'counterRate',
  'regenMpTurnPct',
  'externalDamageFlat',
  'internalPower',
  'reactionEffectPercent',
  'cooldownReductionPercent',
] as const

export type DerivedStatKey = (typeof DERIVED_STAT_KEYS)[number]
export type StatKey = FiveBaseStatKey | DerivedStatKey

const statKeySchema = z.enum([...FIVE_BASE_STAT_KEYS, ...DERIVED_STAT_KEYS])

const MODIFIER_SOURCE_TYPES = [
  'realm',
  'attribute',
  'heart_method',
  'sect',
  'equipment',
  'buff',
  'debuff',
  'profession',
  'natal_weapon',
] as const

const statModifierSourceTypeSchema = z.enum(MODIFIER_SOURCE_TYPES)

export const statModifierSchema = z
  .object({
    id: z.string().min(1),
    sourceId: z.string().min(1),
    sourceType: statModifierSourceTypeSchema,
    stat: statKeySchema,
    tag: z.string().min(1).optional(),
    flat: z.number().finite().optional(),
    percent: z.number().finite().optional(),
    multiplier: z.number().finite().optional(),
    stacks: z.number().finite().nonnegative().optional(),
    maxStacks: z.number().finite().positive().optional(),
  })
  .strict()

export type StatModifier = z.infer<typeof statModifierSchema>

export const zoneRatingScaleSchema = z
  .object({
    zoneTierIndex: z.number().int().min(0).max(5),
    baseK: z.number().finite().positive(),
    scaleFactor: z.number().finite().positive(),
    kZone: z.number().finite().positive(),
  })
  .strict()

export type ZoneRatingScale = z.infer<typeof zoneRatingScaleSchema>

export const resolvedCombatStatsSchema = z
  .object({
    strength: fiveBaseStatValueSchema,
    dexterity: fiveBaseStatValueSchema,
    intelligence: fiveBaseStatValueSchema,
    attunement: fiveBaseStatValueSchema,
    vitality: fiveBaseStatValueSchema,
    maxHp: z.number().finite().positive(),
    maxMp: z.number().finite().nonnegative(),
    wardMax: z.number().finite().nonnegative(),
    maxEarthArmor: z.number().finite().nonnegative(),
    hpRegenPerSecond: z.number().finite().nonnegative(),
    mpRegenPerSecond: z.number().finite().nonnegative(),
    speed: z.number().finite().positive(),
    attackSpeed: z.number().finite().min(0.6).max(2.0).optional(),
    moveSpeedMultiplier: z.number().finite().positive(),
    might: z.number().finite().nonnegative(),
    defense: z.number().finite().nonnegative(),
    woodPower: z.number().finite().nonnegative(),
    firePower: z.number().finite().nonnegative(),
    earthPower: z.number().finite().nonnegative(),
    metalPower: z.number().finite().nonnegative(),
    waterPower: z.number().finite().nonnegative(),
    primordialPower: z.number().finite().nonnegative(),
    woodResistance: z.number().finite(),
    fireResistance: z.number().finite(),
    earthResistance: z.number().finite(),
    metalResistance: z.number().finite(),
    waterResistance: z.number().finite(),
    woodPenetration: z.number().finite().nonnegative(),
    firePenetration: z.number().finite().nonnegative(),
    earthPenetration: z.number().finite().nonnegative(),
    metalPenetration: z.number().finite().nonnegative(),
    waterPenetration: z.number().finite().nonnegative(),
    accuracyRating: z.number().finite().nonnegative(),
    evasionRating: z.number().finite().nonnegative(),
    armorRating: z.number().finite().nonnegative(),
    critRating: z.number().finite().nonnegative(),
    critDamageRating: z.number().finite().nonnegative(),
    critAvoidanceRating: z.number().finite().nonnegative(),
    guardRating: z.number().finite().nonnegative(),
    ailmentResistRating: z.number().finite().nonnegative(),
    ailmentPotencyRating: z.number().finite().nonnegative(),
    armorMitigationPercent: z.number().finite().min(0).max(0.75),
    criticalRate: z.number().finite().min(0).max(1),
    criticalDamage: z.number().finite().min(1),
    criticalAvoidance: z.number().finite().min(0).max(0.5),
    critDamageReductionPercent: z.number().finite().min(0).max(0.45),
    ailmentResistPercent: z.number().finite().min(0).max(0.75),
    ailmentPotencyPercent: z.number().finite().min(0),
    blockChance: z.number().finite().min(0).max(0.9),
    blockEffectiveness: z.number().finite().min(0).max(0.75),
    enduranceThreshold: z.number().finite().nonnegative(),
    endurancePercent: z.number().finite().min(0).max(0.75),
    manaShieldPercent: z.number().finite().min(0).max(0.8),
    wardBreakDamagePercent: z.number().finite().min(0),
    leechPercent: z.number().finite().min(0).max(0.25),
    healingEffectivenessPercent: z.number().finite().min(-0.9),
    skillDamagePercent: z.number().finite().min(0),
    finalDamagePercent: z.number().finite().min(-1),
    finalDamageReductionPercent: z.number().finite().min(-1).max(0.75),
    dotResistancePercent: z.number().finite().min(-1).max(0.75),
    chanceToIgnoreResistance: z.number().finite().min(0).max(1),
    neiResistanceIgnorePct: z.number().finite().min(0).max(0.75).optional(),
    multiHitRate: z.number().finite().min(0).max(0.5).optional(),
    breakBlockRating: z.number().finite().nonnegative().optional(),
    counterRate: z.number().finite().min(0).max(0.5).optional(),
    regenMpTurnPct: z.number().finite().min(0).max(0.2).optional(),
    externalDamageFlat: z.number().finite().nonnegative().optional(),
    internalPower: z.number().finite().nonnegative().optional(),
    reactionEffectPercent: z.number().finite().min(0),
    cooldownReductionPercent: z.number().finite().min(0).max(0.6),
    zoneScale: zoneRatingScaleSchema,
  })
  .strict()

export type ResolvedCombatStats = z.infer<typeof resolvedCombatStatsSchema>
