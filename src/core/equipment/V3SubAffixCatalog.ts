// Compact V3 equipment sub-affix & slot base stat catalog (zero 10^tier bloat, v3.1.1).
// Maps all 7 slots and forge sub-affixes cleanly into UnitStatAssembler Layer-2 stat keys.

import type {
  EquipmentItemInstance,
  EquipmentRarity,
  EquipmentSlotId,
  EquipmentTierOrigin,
  V3SubAffixEntry,
} from '../contracts/equipment'
import {
  BLUEPRINT_PASSIVE_BY_ID,
  MASTERWORK_BLUEPRINT_BASELINE_MULT,
  MERCHANT_TIER1_BASELINE_MULT,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import type { StatKey, StatModifier } from '../contracts/stats'
import type { RealmId } from '../foundation/realm'

export type V3SubAffixRollTier = 1 | 2 | 3 | 4

export interface V3SubAffixCatalogSpec {
  readonly statKey: string
  readonly legacyStatKey: StatKey
  readonly kind: 'flat' | 'pct'
  readonly tierRanges: Readonly<Record<V3SubAffixRollTier, readonly [number, number]>>
  readonly precision: number
  readonly allowedSlots?: readonly EquipmentSlotId[]
}

export const V3_SUB_AFFIX_CATALOG: readonly V3SubAffixCatalogSpec[] = [
  {
    statKey: 'tiLi',
    legacyStatKey: 'strength',
    kind: 'flat',
    tierRanges: { 1: [1, 2], 2: [2, 4], 3: [4, 6], 4: [6, 9] },
    precision: 0,
  },
  {
    statKey: 'shenFa',
    legacyStatKey: 'dexterity',
    kind: 'flat',
    tierRanges: { 1: [1, 2], 2: [2, 4], 3: [4, 6], 4: [6, 9] },
    precision: 0,
  },
  {
    statKey: 'genGu',
    legacyStatKey: 'vitality',
    kind: 'flat',
    tierRanges: { 1: [1, 2], 2: [2, 4], 3: [4, 6], 4: [6, 9] },
    precision: 0,
  },
  {
    statKey: 'neiLi',
    legacyStatKey: 'intelligence',
    kind: 'flat',
    tierRanges: { 1: [1, 2], 2: [2, 4], 3: [4, 6], 4: [6, 9] },
    precision: 0,
  },
  {
    statKey: 'maxHp',
    legacyStatKey: 'maxHp',
    kind: 'flat',
    tierRanges: { 1: [24, 48], 2: [52, 88], 3: [95, 145], 4: [150, 220] },
    precision: 0,
  },
  {
    statKey: 'maxMp',
    legacyStatKey: 'maxMp',
    kind: 'flat',
    tierRanges: { 1: [10, 22], 2: [24, 42], 3: [46, 72], 4: [76, 115] },
    precision: 0,
  },
  {
    statKey: 'externalDamageFlat',
    legacyStatKey: 'might',
    kind: 'flat',
    tierRanges: { 1: [3, 6], 2: [7, 12], 3: [13, 20], 4: [21, 32] },
    precision: 0,
  },
  {
    statKey: 'blockRating',
    legacyStatKey: 'guardRating',
    kind: 'flat',
    tierRanges: { 1: [2, 4], 2: [5, 8], 3: [9, 13], 4: [14, 20] },
    precision: 0,
  },
  {
    statKey: 'breakBlockRating',
    legacyStatKey: 'accuracyRating',
    kind: 'flat',
    tierRanges: { 1: [2, 4], 2: [5, 8], 3: [9, 13], 4: [14, 20] },
    precision: 0,
  },
  {
    statKey: 'critRate',
    legacyStatKey: 'critRating',
    kind: 'pct',
    tierRanges: { 1: [0.008, 0.015], 2: [0.016, 0.025], 3: [0.026, 0.036], 4: [0.038, 0.05] },
    precision: 4,
  },
  {
    statKey: 'dodgeRate',
    legacyStatKey: 'evasionRating',
    kind: 'pct',
    tierRanges: { 1: [0.008, 0.015], 2: [0.016, 0.025], 3: [0.026, 0.036], 4: [0.038, 0.05] },
    precision: 4,
  },
  {
    statKey: 'armorPenRate',
    legacyStatKey: 'chanceToIgnoreResistance',
    kind: 'pct',
    tierRanges: { 1: [0.01, 0.02], 2: [0.022, 0.035], 3: [0.038, 0.052], 4: [0.055, 0.075] },
    precision: 4,
  },
  {
    statKey: 'allDamageBonusPct',
    legacyStatKey: 'skillDamagePercent',
    kind: 'pct',
    tierRanges: { 1: [0.01, 0.02], 2: [0.022, 0.035], 3: [0.038, 0.055], 4: [0.058, 0.08] },
    precision: 4,
  },
  {
    statKey: 'attackSpeedPct',
    legacyStatKey: 'speed',
    kind: 'pct',
    tierRanges: { 1: [0.02, 0.035], 2: [0.038, 0.055], 3: [0.058, 0.08], 4: [0.085, 0.12] },
    precision: 4,
    allowedSlots: ['weapon', 'ring', 'necklace'],
  },
]

export const V3_SUB_AFFIX_BY_KEY: ReadonlyMap<string, V3SubAffixCatalogSpec> = new Map(
  V3_SUB_AFFIX_CATALOG.map((spec) => [spec.statKey, spec]),
)

const COMPACT_REALM_MULT: Readonly<Record<RealmId, number>> = {
  postnatal: 1.0,
  innate: 1.5,
  grandmaster: 2.1,
  great_grandmaster: 2.8,
  martial_sovereign: 3.4,
  martial_monarch: 4.0,
}

const COMPACT_RARITY_MULT: Readonly<Record<EquipmentRarity, number>> = {
  common: 1.0,
  uncommon: 1.15,
  rare: 1.32,
  epic: 1.5,
  legendary: 1.72,
}

const ITEM_RARITY_SUBSTATS_RANGE: Readonly<Record<EquipmentRarity, readonly [number, number]>> = {
  common: [0, 1],
  uncommon: [1, 2],
  rare: [1, 3],
  epic: [2, 4],
  legendary: [3, 5],
}

export const ITEM_RARITY_FORGE_USES: Readonly<Record<EquipmentRarity, number>> = {
  common: 2,
  uncommon: 3,
  rare: 4,
  epic: 5,
  legendary: 6,
}

const MAX_CREATION_TIER_BY_RARITY: Readonly<Record<EquipmentRarity, V3SubAffixRollTier>> = {
  common: 1,
  uncommon: 2,
  rare: 3,
  epic: 4,
  legendary: 4,
}

export function resolveItemForgeUses(
  item: Pick<EquipmentItemInstance, 'slotId' | 'rarity' | 'forgeUsesTotal' | 'forgeUsesRemaining' | 'blueprintPassiveId'>,
): { readonly total: number; readonly remaining: number } {
  if (item.slotId === 'mount') {
    return { total: 0, remaining: 0 }
  }
  const extraUses = item.blueprintPassiveId
    ? (BLUEPRINT_PASSIVE_BY_ID[item.blueprintPassiveId]?.extraForgeUses ?? 0)
    : 0
  const defaultTotal = (ITEM_RARITY_FORGE_USES[item.rarity] ?? 2) + extraUses
  const total =
    typeof item.forgeUsesTotal === 'number' && Number.isFinite(item.forgeUsesTotal) && item.forgeUsesTotal > 0
      ? Math.trunc(item.forgeUsesTotal)
      : defaultTotal
  const remainingRaw =
    typeof item.forgeUsesRemaining === 'number' && Number.isFinite(item.forgeUsesRemaining)
      ? Math.trunc(item.forgeUsesRemaining)
      : total
  return { total, remaining: Math.max(0, Math.min(total, remainingRaw)) }
}

function clampUnitRoll(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

function rollWeightedCreationTier(maxTier: V3SubAffixRollTier, rng: () => number): V3SubAffixRollTier {
  const weights: readonly [V3SubAffixRollTier, number][] = [
    [1, 60],
    [2, 25],
    [3, 10],
    [4, 5],
  ]
  const eligible = weights.filter(([t]) => t <= maxTier)
  const totalWeight = eligible.reduce((acc, [, w]) => acc + w, 0)
  let roll = clampUnitRoll(rng) * totalWeight
  for (const [tier, w] of eligible) {
    roll -= w
    if (roll < 0) return tier
  }
  return eligible[eligible.length - 1]?.[0] ?? 1
}

function pickWeightedAffixSpec(
  pool: V3SubAffixCatalogSpec[],
  preferredSet: ReadonlySet<string>,
  rng: () => number,
): V3SubAffixCatalogSpec {
  if (preferredSet.size === 0) {
    const idx = Math.min(pool.length - 1, Math.floor(clampUnitRoll(rng) * pool.length))
    return pool.splice(idx, 1)[0]!
  }
  const weights = pool.map((spec) => (preferredSet.has(spec.statKey) ? 3 : 1))
  const totalWeight = weights.reduce((acc, w) => acc + w, 0)
  let roll = clampUnitRoll(rng) * totalWeight
  for (let i = 0; i < pool.length; i += 1) {
    roll -= weights[i]!
    if (roll < 0) return pool.splice(i, 1)[0]!
  }
  return pool.splice(pool.length - 1, 1)[0]!
}

/** Rolls 0..N initial V3 sub-affixes on item creation with optional Mineral bias or tier bounds. */
export function rollInitialV3SubAffixesForCreation(input: {
  readonly instanceId: string
  readonly slotId: EquipmentSlotId
  readonly rarity: EquipmentRarity
  readonly rng?: () => number
  readonly preferredStatKeys?: readonly string[]
  readonly minRollFrac?: number
  readonly biasHighAffixCount?: boolean
  readonly minSubAffixCount?: number
  readonly maxSubAffixCount?: number
}): V3SubAffixEntry[] {
  if (input.slotId === 'mount') return []
  const rng = input.rng ?? Math.random
  const [rawMinCount, rawMaxCount] = ITEM_RARITY_SUBSTATS_RANGE[input.rarity] ?? [0, 1]
  const flooredMin =
    typeof input.minSubAffixCount === 'number'
      ? Math.max(rawMinCount, Math.trunc(input.minSubAffixCount))
      : rawMinCount
  const maxCount =
    typeof input.maxSubAffixCount === 'number'
      ? Math.max(1, Math.min(5, Math.trunc(input.maxSubAffixCount)))
      : rawMaxCount
  const boundedMin = Math.min(maxCount, flooredMin)
  const minCount = input.biasHighAffixCount
    ? Math.min(maxCount, Math.ceil((boundedMin + maxCount) / 2))
    : boundedMin
  const span = Math.max(1, maxCount - minCount + 1)
  const count = minCount + Math.min(span - 1, Math.floor(clampUnitRoll(rng) * span))
  if (count <= 0) return []

  const maxTier = MAX_CREATION_TIER_BY_RARITY[input.rarity] ?? 1
  const pool = V3_SUB_AFFIX_CATALOG.filter(
    (spec) => !spec.allowedSlots || spec.allowedSlots.includes(input.slotId),
  )
  const preferredSet = new Set(input.preferredStatKeys ?? [])
  const minFrac = Math.max(0, Math.min(0.95, input.minRollFrac ?? 0))
  const out: V3SubAffixEntry[] = []

  for (let i = 0; i < count && pool.length > 0; i += 1) {
    const spec = pickWeightedAffixSpec(pool, preferredSet, rng)
    const rollTier = rollWeightedCreationTier(maxTier, rng)
    const [minV, maxV] = spec.tierRanges[rollTier]
    const rollFrac = minFrac + (1 - minFrac) * clampUnitRoll(rng)
    const value = roundV3AffixValue(minV + (maxV - minV) * rollFrac, spec.precision)
    out.push({
      id: `${input.instanceId}_v3sub_${i}`,
      statKey: spec.statKey,
      kind: spec.kind,
      value,
      rollTier,
    })
  }
  return out
}

export function roundV3AffixValue(val: number, precision: number): number {
  const factor = Math.pow(10, Math.max(0, precision))
  return Math.round(val * factor) / factor
}

export function buildCompactSlotV3Stats(
  slotId: EquipmentSlotId,
  realmId: RealmId,
  rarity: EquipmentRarity,
  options?: {
    readonly tierOrigin?: EquipmentTierOrigin
    readonly baseRollFactor?: number
  },
): {
  readonly flatStats: Readonly<Record<string, number>>
  readonly pctStats: Readonly<Record<string, number>>
  readonly mountMoveSpeedBonus?: number
} {
  const originScale =
    options?.tierOrigin === 'merchant'
      ? MERCHANT_TIER1_BASELINE_MULT
      : options?.tierOrigin === 'masterwork_blueprint'
        ? MASTERWORK_BLUEPRINT_BASELINE_MULT
        : 1.0
  const rollScale =
    typeof options?.baseRollFactor === 'number' && Number.isFinite(options.baseRollFactor)
      ? options.baseRollFactor
      : 1.0
  const om = originScale * rollScale
  const m = COMPACT_REALM_MULT[realmId] * COMPACT_RARITY_MULT[rarity] * om
  if (slotId === 'weapon') {
    return {
      flatStats: { externalDamageFlat: Math.round(8 * m) },
      pctStats: {},
    }
  }
  if (slotId === 'helmet') {
    return {
      flatStats: { maxHp: Math.round(55 * m), zhiJue: Math.max(1, Math.round(2 * m)) },
      pctStats: { neiDefenceAddRate: Number(Math.min(0.14, 0.02 * m).toFixed(4)) },
    }
  }
  if (slotId === 'armor') {
    return {
      flatStats: { maxHp: Math.round(75 * m), genGu: Math.max(1, Math.round(3 * m)) },
      pctStats: { neiDefenceAddRate: Number(Math.min(0.18, 0.03 * m).toFixed(4)) },
    }
  }
  if (slotId === 'boots') {
    return {
      flatStats: { shenFa: Math.max(1, Math.round(3 * m)) },
      pctStats: { dodgeRate: Number(Math.min(0.09, 0.015 * m).toFixed(4)) },
    }
  }
  if (slotId === 'ring') {
    return {
      flatStats: { breakBlockRating: Math.round(4 * m) },
      pctStats: { critRate: Number(Math.min(0.09, 0.015 * m).toFixed(4)) },
    }
  }
  if (slotId === 'necklace') {
    return {
      flatStats: { maxMp: Math.round(28 * m), neiLi: Math.max(1, Math.round(2 * m)) },
      pctStats: { mpCostReductionRate: Number(Math.min(0.14, 0.018 * m).toFixed(4)) },
    }
  }
  // Mount (#7): movement speed bonus scaled gently by realm & rarity, capped well below 0.40 max.
  const mountBase = Number(Math.min(0.28, 0.1 + (COMPACT_REALM_MULT[realmId] - 1) * 0.04 + (COMPACT_RARITY_MULT[rarity] - 1) * 0.06).toFixed(4))
  return {
    flatStats: {},
    pctStats: {},
    mountMoveSpeedBonus: mountBase,
  }
}

export function v3SubAffixesToStatModifiers(
  item: Pick<EquipmentItemInstance, 'templateId' | 'v3SubAffixes'>,
): StatModifier[] {
  const entries = item.v3SubAffixes ?? []
  return entries.map((entry: V3SubAffixEntry) => {
    const spec = V3_SUB_AFFIX_BY_KEY.get(entry.statKey)
    const stat: StatKey = spec?.legacyStatKey ?? 'maxHp'
    if (entry.kind === 'pct') {
      return {
        id: entry.id,
        sourceId: item.templateId,
        sourceType: 'equipment',
        stat,
        percent: entry.value,
      }
    }
    return {
      id: entry.id,
      sourceId: item.templateId,
      sourceType: 'equipment',
      stat,
      flat: entry.value,
    }
  })
}

export function clampLegacyCompactFlatStats(
  flatStats: Readonly<Record<string, number>>,
): Record<string, number> {
  const sanitized: Record<string, number> = {}
  for (const [key, raw] of Object.entries(flatStats)) {
    if (!Number.isFinite(raw) || raw === 0) continue
    // Cap absurd pre-V3 10^tier integers safely while preserving normal V3 stats.
    const cap = key === 'maxHp' ? 1_200 : key === 'maxMp' ? 600 : key === 'weaponWeiLi' ? 2_600 : 120
    sanitized[key] = Math.max(-cap, Math.min(cap, raw))
  }
  return sanitized
}
