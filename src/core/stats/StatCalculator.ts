// Greenfield Wuxia stat calculator implementing linear x10 Flat scaling from Five Base Stats
// and unified Hyperbolic Rating conversion against exponential K_zone (zero quadratic attunement).

import {
  DEFAULT_FIVE_BASE_STATS,
  FIVE_BASE_STAT_EXTREME_MAX,
  FIVE_BASE_STAT_KEYS,
  FIVE_BASE_STAT_MIN,
  type FiveBaseStats,
  type ResolvedCombatStats,
  type StatKey,
  type StatModifier,
} from '../contracts/stats'
import {
  buildZoneRatingScale,
  computeHyperbolicRate,
  DEFAULT_RATING_BASE_K,
} from './HyperbolicRating'

const UNTAGGED_POOL = ''

const ATTR_MIGHT_PER_STR = 1.2
const ATTR_DEFENSE_PER_STR = 1.0
const ATTR_ACCURACY_PER_DEX = 1.5
const ATTR_EVASION_PER_DEX = 1.0
const ATTR_CRIT_RATING_PER_DEX = 1.0
const ATTR_CRIT_DMG_RATING_PER_INT = 1.0
const ATTR_AILMENT_RESIST_RATING_PER_INT = 1.0
const ATTR_AILMENT_POTENCY_RATING_PER_INT = 1.0
const ATTR_MAX_MP_PER_INT = 2.0
const ATTR_MP_REGEN_PER_INT = 0.25
const ATTR_ELEMENT_POWER_PER_ATTUNEMENT = 1.0
const ATTR_MAX_HP_PER_VIT = 10.0
const ATTR_HP_REGEN_PER_VIT = 0.15
const ATTR_ENDURANCE_THRESHOLD_PER_VIT = 0.5
const ATTR_CRIT_AVOIDANCE_RATING_PER_VIT = 0.8
const ATTR_GUARD_RATING_PER_VIT = 0.8

const ARMOR_MITIGATION_CAP = 0.75
const CRIT_RATE_BONUS_CAP = 0.7
const CRIT_DAMAGE_BONUS_CAP = 1.5
const CRIT_AVOIDANCE_CAP = 0.5
const CRIT_DAMAGE_REDUCTION_CAP = 0.45
const AILMENT_RESIST_CAP = 0.75
const AILMENT_POTENCY_CAP = 1.5

const ELEMENT_POWER_KEYS: readonly StatKey[] = [
  'woodPower',
  'firePower',
  'earthPower',
  'metalPower',
  'waterPower',
  'primordialPower',
]

type NumericStatMap = Record<StatKey, number>

function createZeroStatMap(baseStats: FiveBaseStats): NumericStatMap {
  return {
    strength: baseStats.strength,
    dexterity: baseStats.dexterity,
    intelligence: baseStats.intelligence,
    attunement: baseStats.attunement,
    vitality: baseStats.vitality,
    maxHp: 100,
    maxMp: 80,
    wardMax: 0,
    maxEarthArmor: 0,
    hpRegenPerSecond: 1.0,
    mpRegenPerSecond: 3.0,
    speed: 100,
    moveSpeedMultiplier: 1.0,
    might: 10,
    defense: 0,
    woodPower: 0,
    firePower: 0,
    earthPower: 0,
    metalPower: 0,
    waterPower: 0,
    primordialPower: 0,
    woodResistance: 0,
    fireResistance: 0,
    earthResistance: 0,
    metalResistance: 0,
    waterResistance: 0,
    woodPenetration: 0,
    firePenetration: 0,
    earthPenetration: 0,
    metalPenetration: 0,
    waterPenetration: 0,
    accuracyRating: 0,
    evasionRating: 0,
    armorRating: 0,
    critRating: 0,
    critDamageRating: 0,
    critAvoidanceRating: 0,
    guardRating: 0,
    ailmentResistRating: 0,
    ailmentPotencyRating: 0,
    armorMitigationPercent: 0,
    criticalRate: 0.05,
    criticalDamage: 1.5,
    criticalAvoidance: 0,
    critDamageReductionPercent: 0,
    ailmentResistPercent: 0,
    ailmentPotencyPercent: 0,
    blockChance: 0.05,
    blockEffectiveness: 0.35,
    enduranceThreshold: 0,
    endurancePercent: 0.2,
    manaShieldPercent: 0,
    wardBreakDamagePercent: 0,
    leechPercent: 0,
    healingEffectivenessPercent: 0,
    skillDamagePercent: 0,
    finalDamagePercent: 0,
    finalDamageReductionPercent: 0,
    dotResistancePercent: 0,
    chanceToIgnoreResistance: 0,
    reactionEffectPercent: 0,
    cooldownReductionPercent: 0,
  }
}

function clampFinite(value: number, min: number, max?: number): number {
  if (!Number.isFinite(value)) {
    return min
  }
  const aboveMin = Math.max(min, value)
  return max === undefined ? aboveMin : Math.min(max, aboveMin)
}

function effectiveStacks(mod: StatModifier): number {
  const raw = mod.stacks ?? 1
  if (!Number.isFinite(raw) || raw < 0) {
    return 0
  }
  if (mod.maxStacks !== undefined && Number.isFinite(mod.maxStacks)) {
    return Math.min(raw, Math.max(0, mod.maxStacks))
  }
  return raw
}

interface ModifierBuckets {
  readonly flatMap: Partial<Record<StatKey, number>>
  readonly percentMap: Map<StatKey, Map<string, number>>
  readonly multMap: Partial<Record<StatKey, number[]>>
}

function accumulateModifier(buckets: ModifierBuckets, mod: StatModifier, stacks: number): void {
  if (mod.flat !== undefined && Number.isFinite(mod.flat)) {
    buckets.flatMap[mod.stat] = (buckets.flatMap[mod.stat] ?? 0) + mod.flat * stacks
  }
  if (mod.percent !== undefined && Number.isFinite(mod.percent)) {
    const tag = mod.tag ?? UNTAGGED_POOL
    const pools = buckets.percentMap.get(mod.stat) ?? new Map<string, number>()
    pools.set(tag, (pools.get(tag) ?? 0) + mod.percent * stacks)
    buckets.percentMap.set(mod.stat, pools)
  }
  if (mod.multiplier !== undefined && Number.isFinite(mod.multiplier)) {
    const list = buckets.multMap[mod.stat] ?? (buckets.multMap[mod.stat] = [])
    for (let i = 0; i < stacks; i += 1) {
      list.push(mod.multiplier)
    }
  }
}

function collectModifierBuckets(
  modifiers: readonly StatModifier[],
  onlyKeys?: ReadonlySet<StatKey>,
): ModifierBuckets {
  const buckets: ModifierBuckets = {
    flatMap: {},
    percentMap: new Map<StatKey, Map<string, number>>(),
    multMap: {},
  }
  for (const mod of modifiers) {
    if (onlyKeys && !onlyKeys.has(mod.stat)) continue
    const stacks = effectiveStacks(mod)
    if (stacks > 0) accumulateModifier(buckets, mod, stacks)
  }
  return buckets
}

function computeBucketedStatValue(baseValue: number, buckets: ModifierBuckets, key: StatKey): number {
  let val = baseValue + (buckets.flatMap[key] ?? 0)
  const pools = buckets.percentMap.get(key)
  if (pools) {
    for (const pct of pools.values()) val *= 1 + pct
  }
  for (const m of buckets.multMap[key] ?? []) val *= m
  return Number.isFinite(val) ? val : baseValue
}

function applyModifierList(
  baseMap: NumericStatMap,
  modifiers: readonly StatModifier[],
  onlyKeys?: ReadonlySet<StatKey>,
): NumericStatMap {
  const out = { ...baseMap }
  const buckets = collectModifierBuckets(modifiers, onlyKeys)
  for (const key of Object.keys(out) as StatKey[]) {
    if (onlyKeys && !onlyKeys.has(key)) continue
    out[key] = computeBucketedStatValue(out[key], buckets, key)
  }
  return out
}

function flatAttrMod(sourceId: string, stat: StatKey, flat: number): StatModifier {
  return {
    id: `attribute:${sourceId}:${stat}`,
    sourceId,
    sourceType: 'attribute',
    stat,
    flat,
  }
}

function deriveFiveBaseStatModifiers(baseStats: FiveBaseStats): StatModifier[] {
  const mods: StatModifier[] = [
    flatAttrMod('strength', 'might', baseStats.strength * ATTR_MIGHT_PER_STR),
    flatAttrMod('strength', 'defense', baseStats.strength * ATTR_DEFENSE_PER_STR),
    flatAttrMod('dexterity', 'accuracyRating', baseStats.dexterity * ATTR_ACCURACY_PER_DEX),
    flatAttrMod('dexterity', 'evasionRating', baseStats.dexterity * ATTR_EVASION_PER_DEX),
    flatAttrMod('dexterity', 'critRating', baseStats.dexterity * ATTR_CRIT_RATING_PER_DEX),
    flatAttrMod('intelligence', 'critDamageRating', baseStats.intelligence * ATTR_CRIT_DMG_RATING_PER_INT),
    flatAttrMod('intelligence', 'ailmentResistRating', baseStats.intelligence * ATTR_AILMENT_RESIST_RATING_PER_INT),
    flatAttrMod('intelligence', 'ailmentPotencyRating', baseStats.intelligence * ATTR_AILMENT_POTENCY_RATING_PER_INT),
    flatAttrMod('intelligence', 'maxMp', baseStats.intelligence * ATTR_MAX_MP_PER_INT),
    flatAttrMod('intelligence', 'mpRegenPerSecond', baseStats.intelligence * ATTR_MP_REGEN_PER_INT),
    flatAttrMod('vitality', 'maxHp', baseStats.vitality * ATTR_MAX_HP_PER_VIT),
    flatAttrMod('vitality', 'hpRegenPerSecond', baseStats.vitality * ATTR_HP_REGEN_PER_VIT),
    flatAttrMod('vitality', 'enduranceThreshold', baseStats.vitality * ATTR_ENDURANCE_THRESHOLD_PER_VIT),
    flatAttrMod('vitality', 'critAvoidanceRating', baseStats.vitality * ATTR_CRIT_AVOIDANCE_RATING_PER_VIT),
    flatAttrMod('vitality', 'guardRating', baseStats.vitality * ATTR_GUARD_RATING_PER_VIT),
  ]

  // Attunement adds ONLY linear flat elemental power (zero quadratic percent multiplier).
  for (const stat of ELEMENT_POWER_KEYS) {
    mods.push(flatAttrMod('attunement', stat, baseStats.attunement * ATTR_ELEMENT_POWER_PER_ATTUNEMENT))
  }
  return mods
}

const BASE_STAT_KEY_SET: ReadonlySet<StatKey> = new Set<StatKey>(FIVE_BASE_STAT_KEYS)

export interface ResolveCombatStatsOptions {
  readonly zoneTierIndex?: number
  readonly baseK?: number
}

function sanitizeFiveBaseStats(raw: Partial<FiveBaseStats> | undefined): FiveBaseStats {
  return {
    strength: clampFinite(
      raw?.strength ?? DEFAULT_FIVE_BASE_STATS.strength,
      FIVE_BASE_STAT_MIN,
      FIVE_BASE_STAT_EXTREME_MAX,
    ),
    dexterity: clampFinite(
      raw?.dexterity ?? DEFAULT_FIVE_BASE_STATS.dexterity,
      FIVE_BASE_STAT_MIN,
      FIVE_BASE_STAT_EXTREME_MAX,
    ),
    intelligence: clampFinite(
      raw?.intelligence ?? DEFAULT_FIVE_BASE_STATS.intelligence,
      FIVE_BASE_STAT_MIN,
      FIVE_BASE_STAT_EXTREME_MAX,
    ),
    attunement: clampFinite(
      raw?.attunement ?? DEFAULT_FIVE_BASE_STATS.attunement,
      FIVE_BASE_STAT_MIN,
      FIVE_BASE_STAT_EXTREME_MAX,
    ),
    vitality: clampFinite(
      raw?.vitality ?? DEFAULT_FIVE_BASE_STATS.vitality,
      FIVE_BASE_STAT_MIN,
      FIVE_BASE_STAT_EXTREME_MAX,
    ),
  }
}

export function resolveCombatStats(
  rawBaseStats: FiveBaseStats,
  modifiers: readonly StatModifier[] = [],
  options: ResolveCombatStatsOptions = {},
): ResolvedCombatStats {
  const initialBase = sanitizeFiveBaseStats(rawBaseStats)
  const zoneScale = buildZoneRatingScale(
    options.zoneTierIndex ?? 0,
    options.baseK ?? DEFAULT_RATING_BASE_K,
  )

  const pass1 = applyModifierList(createZeroStatMap(initialBase), modifiers, BASE_STAT_KEY_SET)
  const finalizedBase = sanitizeFiveBaseStats({
    strength: pass1.strength,
    dexterity: pass1.dexterity,
    intelligence: pass1.intelligence,
    attunement: pass1.attunement,
    vitality: pass1.vitality,
  })

  const derivedMods = deriveFiveBaseStatModifiers(finalizedBase)
  const raw = applyModifierList(createZeroStatMap(initialBase), [...modifiers, ...derivedMods])

  const defense = clampFinite(raw.defense, 0)
  const totalArmorRating = clampFinite(defense + raw.armorRating, 0)
  const critRating = clampFinite(raw.critRating, 0)
  const critDamageRating = clampFinite(raw.critDamageRating, 0)
  const critAvoidanceRating = clampFinite(raw.critAvoidanceRating, 0)
  const guardRating = clampFinite(raw.guardRating, 0)
  const ailmentResistRating = clampFinite(raw.ailmentResistRating, 0)
  const ailmentPotencyRating = clampFinite(raw.ailmentPotencyRating, 0)

  const armorMitigationPercent = computeHyperbolicRate(totalArmorRating, ARMOR_MITIGATION_CAP, zoneScale.kZone)
  const criticalRate = clampFinite(raw.criticalRate + computeHyperbolicRate(critRating, CRIT_RATE_BONUS_CAP, zoneScale.kZone), 0, 1)
  const criticalDamage = clampFinite(raw.criticalDamage + computeHyperbolicRate(critDamageRating, CRIT_DAMAGE_BONUS_CAP, zoneScale.kZone), 1)
  const criticalAvoidance = clampFinite(raw.criticalAvoidance + computeHyperbolicRate(critAvoidanceRating, CRIT_AVOIDANCE_CAP, zoneScale.kZone), 0, CRIT_AVOIDANCE_CAP)
  const critDamageReductionPercent = clampFinite(raw.critDamageReductionPercent + computeHyperbolicRate(guardRating, CRIT_DAMAGE_REDUCTION_CAP, zoneScale.kZone), 0, CRIT_DAMAGE_REDUCTION_CAP)
  const ailmentResistPercent = clampFinite(raw.ailmentResistPercent + computeHyperbolicRate(ailmentResistRating, AILMENT_RESIST_CAP, zoneScale.kZone), 0, AILMENT_RESIST_CAP)
  const ailmentPotencyPercent = clampFinite(raw.ailmentPotencyPercent + computeHyperbolicRate(ailmentPotencyRating, AILMENT_POTENCY_CAP, zoneScale.kZone), 0)

  return {
    ...finalizedBase,
    maxHp: Math.max(1, Math.round(clampFinite(raw.maxHp, 1))),
    maxMp: Math.max(0, Math.round(clampFinite(raw.maxMp, 0))),
    wardMax: Math.max(0, Math.round(clampFinite(raw.wardMax, 0))),
    maxEarthArmor: Math.max(0, Math.round(clampFinite(raw.maxEarthArmor, 0))),
    hpRegenPerSecond: clampFinite(raw.hpRegenPerSecond, 0),
    mpRegenPerSecond: clampFinite(raw.mpRegenPerSecond, 0),
    speed: clampFinite(raw.speed, 10),
    moveSpeedMultiplier: clampFinite(raw.moveSpeedMultiplier, 0.25),
    might: clampFinite(raw.might, 0),
    defense,
    woodPower: clampFinite(raw.woodPower, 0),
    firePower: clampFinite(raw.firePower, 0),
    earthPower: clampFinite(raw.earthPower, 0),
    metalPower: clampFinite(raw.metalPower, 0),
    waterPower: clampFinite(raw.waterPower, 0),
    primordialPower: clampFinite(raw.primordialPower, 0),
    woodResistance: clampFinite(raw.woodResistance, -100, 100),
    fireResistance: clampFinite(raw.fireResistance, -100, 100),
    earthResistance: clampFinite(raw.earthResistance, -100, 100),
    metalResistance: clampFinite(raw.metalResistance, -100, 100),
    waterResistance: clampFinite(raw.waterResistance, -100, 100),
    woodPenetration: clampFinite(raw.woodPenetration, 0),
    firePenetration: clampFinite(raw.firePenetration, 0),
    earthPenetration: clampFinite(raw.earthPenetration, 0),
    metalPenetration: clampFinite(raw.metalPenetration, 0),
    waterPenetration: clampFinite(raw.waterPenetration, 0),
    accuracyRating: clampFinite(raw.accuracyRating, 0),
    evasionRating: clampFinite(raw.evasionRating, 0),
    armorRating: totalArmorRating,
    critRating,
    critDamageRating,
    critAvoidanceRating,
    guardRating,
    ailmentResistRating,
    ailmentPotencyRating,
    armorMitigationPercent,
    criticalRate,
    criticalDamage,
    criticalAvoidance,
    critDamageReductionPercent,
    ailmentResistPercent,
    ailmentPotencyPercent,
    blockChance: clampFinite(raw.blockChance, 0, 0.9),
    blockEffectiveness: clampFinite(raw.blockEffectiveness, 0, 0.75),
    enduranceThreshold: clampFinite(raw.enduranceThreshold, 0),
    endurancePercent: clampFinite(raw.endurancePercent, 0, 0.75),
    manaShieldPercent: clampFinite(raw.manaShieldPercent, 0, 0.8),
    wardBreakDamagePercent: clampFinite(raw.wardBreakDamagePercent, 0),
    leechPercent: clampFinite(raw.leechPercent, 0, 0.25),
    healingEffectivenessPercent: clampFinite(raw.healingEffectivenessPercent, 0),
    skillDamagePercent: clampFinite(raw.skillDamagePercent, 0),
    finalDamagePercent: clampFinite(raw.finalDamagePercent, -1),
    finalDamageReductionPercent: clampFinite(raw.finalDamageReductionPercent, -1, 0.75),
    dotResistancePercent: clampFinite(raw.dotResistancePercent, -1, 0.75),
    chanceToIgnoreResistance: clampFinite(raw.chanceToIgnoreResistance, 0, 1),
    reactionEffectPercent: clampFinite(raw.reactionEffectPercent, 0),
    cooldownReductionPercent: clampFinite(raw.cooldownReductionPercent, 0, 0.6),
    zoneScale,
  }
}
