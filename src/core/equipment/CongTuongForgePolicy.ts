// Cong Tuong (0..200) Forge Policy (v3.1.1): zero realm gates, 4 craftsmanship tiers,
// Wash preview/lock without stat loss, and strictly monotonic-upward Refine (gain small or large, never negative).

import { type EquipmentRarity, type CombatEquipmentSlotId, EQUIPMENT_RARITIES, type EquipmentItemInstance, type EquipmentSlotId, type V3SubAffixEntry } from '../contracts/equipment'
import {
  roundV3AffixValue,
  V3_SUB_AFFIX_BY_KEY,
  V3_SUB_AFFIX_CATALOG,
  type V3SubAffixRollTier,
} from './V3SubAffixCatalog'

export interface CongTuongBracket {
  readonly id: 'apprentice' | 'journeyman' | 'artisan' | 'master_smith'
  readonly minScore: number
  readonly maxScore: number
  readonly maxAffixCountCap: 2 | 3 | 4
  readonly minRollTier: V3SubAffixRollTier
  readonly maxRollTier: V3SubAffixRollTier
  readonly washDiscountRate: number
  readonly refineMinStepFrac: number
  readonly refineMaxStepFrac: number
  readonly maxSlotEnhanceLevel: 5 | 10 | 15 | 20
  readonly maxLockedAffixes: 0 | 1 | 2 | 3
  readonly silverFeeDiscountRate: number
  readonly refineMinGainFloorRate: number
}

export interface CongTuongForgePerks {
  readonly bracketId: CongTuongBracket['id']
  readonly congTuongScore: number
  readonly maxSlotEnhanceLevel: 5 | 10 | 15 | 20
  readonly maxLockedAffixes: 0 | 1 | 2 | 3
  readonly silverFeeDiscountRate: number
  readonly refineMinGainFloorRate: number
  readonly dissolveYieldMultiplier: number
}

const CONG_TUONG_BRACKETS: readonly CongTuongBracket[] = [
  {
    id: 'apprentice',
    minScore: 0,
    maxScore: 39,
    maxAffixCountCap: 2,
    minRollTier: 1,
    maxRollTier: 2,
    washDiscountRate: 0,
    refineMinStepFrac: 0.05,
    refineMaxStepFrac: 0.35,
    maxSlotEnhanceLevel: 5,
    maxLockedAffixes: 0,
    silverFeeDiscountRate: 0,
    refineMinGainFloorRate: 0,
  },
  {
    id: 'journeyman',
    minScore: 40,
    maxScore: 89,
    maxAffixCountCap: 3,
    minRollTier: 1,
    maxRollTier: 3,
    washDiscountRate: 0.05,
    refineMinStepFrac: 0.1,
    refineMaxStepFrac: 0.48,
    maxSlotEnhanceLevel: 10,
    maxLockedAffixes: 1,
    silverFeeDiscountRate: 0.05,
    refineMinGainFloorRate: 0.1,
  },
  {
    id: 'artisan',
    minScore: 90,
    maxScore: 149,
    maxAffixCountCap: 4,
    minRollTier: 2,
    maxRollTier: 4,
    washDiscountRate: 0.12,
    refineMinStepFrac: 0.2,
    refineMaxStepFrac: 0.65,
    maxSlotEnhanceLevel: 15,
    maxLockedAffixes: 2,
    silverFeeDiscountRate: 0.12,
    refineMinGainFloorRate: 0.2,
  },
  {
    id: 'master_smith',
    minScore: 150,
    maxScore: 200,
    maxAffixCountCap: 4,
    minRollTier: 3,
    maxRollTier: 4,
    washDiscountRate: 0.2,
    refineMinStepFrac: 0.3,
    refineMaxStepFrac: 0.85,
    maxSlotEnhanceLevel: 20,
    maxLockedAffixes: 3,
    silverFeeDiscountRate: 0.2,
    refineMinGainFloorRate: 0.3,
  },
]

export function resolveCongTuongBracket(congTuongScore: number): CongTuongBracket {
  const clamped = Math.max(0, Math.min(200, Math.floor(Number.isFinite(congTuongScore) ? congTuongScore : 0)))
  for (const b of CONG_TUONG_BRACKETS) {
    if (clamped >= b.minScore && clamped <= b.maxScore) return b
  }
  return CONG_TUONG_BRACKETS[0]!
}

export function resolveCongTuongForgePerks(congTuongScore: number): CongTuongForgePerks {
  const clamped = Math.max(0, Math.min(200, Math.floor(Number.isFinite(congTuongScore) ? congTuongScore : 0)))
  const bracket = resolveCongTuongBracket(clamped)
  const dissolveYieldMultiplier = Number((1 + (clamped / 200) * 0.6).toFixed(4))
  return {
    bracketId: bracket.id,
    congTuongScore: clamped,
    maxSlotEnhanceLevel: bracket.maxSlotEnhanceLevel,
    maxLockedAffixes: bracket.maxLockedAffixes,
    silverFeeDiscountRate: bracket.silverFeeDiscountRate,
    refineMinGainFloorRate: bracket.refineMinGainFloorRate,
    dissolveYieldMultiplier,
  }
}

export function computeWashSilverCost(input: {
  readonly tierIndex: number
  readonly lockedCount: number
  readonly congTuongScore: number
}): number {
  const base = 40 * (Math.max(0, input.tierIndex) + 1)
  const lockSurcharge = 1 + Math.max(0, input.lockedCount) * 0.5
  const bracket = resolveCongTuongBracket(input.congTuongScore)
  return Math.max(10, Math.round(base * lockSurcharge * (1 - bracket.washDiscountRate)))
}

export function computeRefineSilverCost(input: {
  readonly tierIndex: number
  readonly rarity: EquipmentRarity
  readonly congTuongScore: number
}): number {
  const rarityIdx = Math.max(0, EQUIPMENT_RARITIES.indexOf(input.rarity))
  const bracket = resolveCongTuongBracket(input.congTuongScore)
  const raw = 100 * (rarityIdx + 1) * (Math.max(0, input.tierIndex) + 1)
  return Math.max(25, Math.round(raw * (1 - bracket.washDiscountRate * 0.5)))
}

function rollUnit01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

function rollSingleAffixEntry(input: {
  readonly instanceId: string
  readonly slotId: EquipmentSlotId
  readonly index: number
  readonly bracket: CongTuongBracket
  readonly usedKeys: Set<string>
  readonly rng: () => number
}): V3SubAffixEntry {
  const slotAllowed = V3_SUB_AFFIX_CATALOG.filter(
    (s) => !s.allowedSlots || s.allowedSlots.includes(input.slotId),
  )
  const scopedCatalog = slotAllowed.length > 0 ? slotAllowed : V3_SUB_AFFIX_CATALOG
  const candidates = scopedCatalog.filter((s) => !input.usedKeys.has(s.statKey))
  const pool = candidates.length > 0 ? candidates : scopedCatalog
  const pickIdx = Math.min(pool.length - 1, Math.floor(rollUnit01(input.rng) * pool.length))
  const spec = pool[pickIdx]!
  input.usedKeys.add(spec.statKey)

  const tierSpan = input.bracket.maxRollTier - input.bracket.minRollTier + 1
  const tierOffset = Math.min(tierSpan - 1, Math.floor(rollUnit01(input.rng) * tierSpan))
  const rollTier = Math.max(1, Math.min(4, input.bracket.minRollTier + tierOffset)) as V3SubAffixRollTier
  const [minV, maxV] = spec.tierRanges[rollTier]
  const value = roundV3AffixValue(minV + (maxV - minV) * rollUnit01(input.rng), spec.precision)

  return {
    id: `${input.instanceId}_v3sub_${input.index}`,
    statKey: spec.statKey,
    kind: spec.kind,
    value,
    rollTier,
  }
}

export function rollV3SubAffixesForWash(input: {
  readonly item: EquipmentItemInstance
  readonly lockedIndices: readonly number[]
  readonly congTuongScore: number
  readonly rng: () => number
}): {
  readonly entries: V3SubAffixEntry[]
  readonly appliedLockedIndices: number[]
} {
  const bracket = resolveCongTuongBracket(input.congTuongScore)
  const perks = resolveCongTuongForgePerks(input.congTuongScore)
  const current = input.item.v3SubAffixes ?? []
  const targetCount = Math.min(5, current.length)
  if (targetCount <= 0) {
    return { entries: [], appliedLockedIndices: [] }
  }
  const maxAllowedLocks = Math.min(perks.maxLockedAffixes, Math.max(0, targetCount - 1))
  const cleanLocks = Array.from(
    new Set(input.lockedIndices.filter((idx) => Number.isInteger(idx) && idx >= 0 && idx < current.length)),
  ).slice(0, maxAllowedLocks)

  const usedKeys = new Set<string>()
  for (const lockIdx of cleanLocks) {
    const lockedEntry = current[lockIdx]
    if (lockedEntry) usedKeys.add(lockedEntry.statKey)
  }

  const out: V3SubAffixEntry[] = []
  for (let i = 0; i < targetCount; i += 1) {
    if (cleanLocks.includes(i) && current[i]) {
      out.push({ ...current[i]! })
    } else {
      out.push(
        rollSingleAffixEntry({
          instanceId: input.item.instanceId,
          slotId: input.item.slotId,
          index: i,
          bracket,
          usedKeys,
          rng: input.rng,
        }),
      )
    }
  }
  return { entries: out, appliedLockedIndices: cleanLocks }
}

// Strict monotonic-upward Tinh Luyen (Owner Ruling #5):
// Preserves rarity & affix line count; only increases values upward until ceiling.
export function refineV3SubAffixesUpward(input: {
  readonly item: EquipmentItemInstance
  readonly congTuongScore: number
  readonly rng: () => number
}): { readonly entries: V3SubAffixEntry[]; readonly anyStatIncreased: boolean } {
  const bracket = resolveCongTuongBracket(input.congTuongScore)
  const perks = resolveCongTuongForgePerks(input.congTuongScore)
  const current = [...(input.item.v3SubAffixes ?? [])]
  if (current.length === 0) {
    return { entries: [], anyStatIncreased: false }
  }
  let anyStatIncreased = false

  const refined: V3SubAffixEntry[] = current.map((entry) => {
    const spec = V3_SUB_AFFIX_BY_KEY.get(entry.statKey)
    if (!spec) return { ...entry }

    const currentTier = (entry.rollTier ?? 1) as V3SubAffixRollTier
    const maxAllowedTier = Math.max(currentTier, bracket.maxRollTier) as V3SubAffixRollTier
    const minFrac = Math.max(bracket.refineMinStepFrac, perks.refineMinGainFloorRate)
    const maxFrac = Math.max(minFrac, bracket.refineMaxStepFrac)
    const stepFrac = minFrac + (maxFrac - minFrac) * rollUnit01(input.rng)
    const ceilingVal = spec.tierRanges[4][1]
    const prevValue = entry.value

    if (prevValue >= ceilingVal) {
      return { ...entry, rollTier: 4 }
    }

    const tierMax = spec.tierRanges[maxAllowedTier][1]
    const headroom = Math.max(0, Math.max(tierMax, ceilingVal) - prevValue)
    const minStep = Math.pow(10, -spec.precision)
    const floorIncrease = headroom * perks.refineMinGainFloorRate
    const rawIncrease = Math.max(minStep, floorIncrease, headroom * stepFrac)
    const nextValue = Math.min(
      ceilingVal,
      roundV3AffixValue(Math.max(prevValue + minStep, prevValue + rawIncrease), spec.precision),
    )

    let nextTier = currentTier
    for (const t of [1, 2, 3, 4] as const) {
      if (nextValue >= spec.tierRanges[t][0] && t > nextTier) nextTier = t
    }
    if (nextValue > prevValue || nextTier > currentTier) {
      anyStatIncreased = true
    }

    return {
      ...entry,
      value: Math.max(prevValue, nextValue),
      rollTier: nextTier,
    }
  })

  return { entries: refined, anyStatIncreased }
}

// Silk/cloth armor slots tailored with To Tam (Tier 1..2) and Lua Tuyet (Tier 3..4) from Du Tien Dao Nuoi Tam.
const SILK_TAILORED_COMBAT_SLOTS: ReadonlySet<CombatEquipmentSlotId> = new Set([
  'armor',
  'helmet',
  'boots',
])

export function isSilkTailoredCombatSlot(slotId: CombatEquipmentSlotId): boolean {
  return SILK_TAILORED_COMBAT_SLOTS.has(slotId)
}

export function resolveSilkTailoringMaterial(
  tierIndex: 0 | 1 | 2 | 3,
  slotId: CombatEquipmentSlotId,
): { readonly materialId: 'to_tam' | 'lua_tuyet'; readonly qty: number } | null {
  if (!SILK_TAILORED_COMBAT_SLOTS.has(slotId)) return null
  if (tierIndex <= 1) {
    return { materialId: 'to_tam', qty: tierIndex === 0 ? 2 : 4 }
  }
  return { materialId: 'lua_tuyet', qty: tierIndex === 2 ? 2 : 4 }
}
