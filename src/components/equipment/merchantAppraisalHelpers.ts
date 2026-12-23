// Pure appraisal, category filter, and equipped-gear comparison helpers for MerchantPanel.

import type {
  EquipmentItemInstance,
  EquipmentSlice,
  EquipmentSlotId,
  MerchantCatalogEntry,
} from '@/core/contracts/equipment'
import { BLUEPRINT_BY_ID } from '@/data/equipment/blueprintsAndMineralsCatalog'
import { computeWeaponWeiLi, resolveBareHandWeaponFallback } from '@/core/equipment/EquipmentV3Policy'
import { buildCompactSlotV3Stats } from '@/core/equipment/V3SubAffixCatalog'
import { getRealmTierIndex, type RealmId } from '@/core/foundation/realm'
import {
  evaluateEquipmentStatRequirement,
  type EquipmentStatRequirementResult,
  type SelfCultivatedBaseStats,
} from '@/core/stats/SelfCultivatedStats'
import { REAL_HERBS_BY_ID, REAL_HERBS_BY_SEED_ID } from '@/data/professions/realHerbsCatalog'
import { resolveMerchantScrollId } from '@/data/shops/starterMerchantCatalog'
import {
  formatV3StatLabel,
  formatV3StatValue,
  resolveRealmIdFromTierIndex,
} from './equipmentUiHelpers'

export type MerchantCategoryId = 'all' | 'weapon' | 'apparel' | 'jewelry' | 'blueprints' | 'manuals' | 'seeds'

export interface MerchantComparisonRow {
  readonly key: string
  readonly label: string
  readonly valueText: string
  readonly deltaText: string | null
  readonly direction: 'up' | 'down' | 'same'
}

type TranslateFn = (key: string, params?: Record<string, string | number>) => string
type HasKeyFn = (key: string) => boolean

export const MERCHANT_CATEGORIES: readonly {
  readonly id: MerchantCategoryId
  readonly labelKey: string
}[] = [
  { id: 'all', labelKey: 'merchant.categories.all' },
  { id: 'weapon', labelKey: 'merchant.categories.weapon' },
  { id: 'apparel', labelKey: 'merchant.categories.apparel' },
  { id: 'jewelry', labelKey: 'merchant.categories.jewelry' },
  { id: 'blueprints', labelKey: 'merchant.categories.blueprints' },
  { id: 'manuals', labelKey: 'merchant.categories.manuals' },
  { id: 'seeds', labelKey: 'merchant.categories.seeds' },
]

export function isMerchantManualEntry(entry: MerchantCatalogEntry): boolean {
  return entry.category === 'manuals' || resolveMerchantScrollId(entry.entryId) !== null
}

export function isMerchantBlueprintEntry(entry: MerchantCatalogEntry): boolean {
  return entry.category === 'blueprints' || Boolean(entry.materialId && BLUEPRINT_BY_ID[entry.materialId])
}

export function matchesMerchantCategory(
  slotOrEntry: EquipmentSlotId | MerchantCatalogEntry | undefined,
  category: MerchantCategoryId,
): boolean {
  if (typeof slotOrEntry === 'object' && slotOrEntry !== null) {
    if (isMerchantManualEntry(slotOrEntry)) {
      return category === 'all' || category === 'manuals'
    }
    if (isMerchantBlueprintEntry(slotOrEntry)) {
      return category === 'all' || category === 'blueprints'
    }
    if (slotOrEntry.entryKind === 'material') {
      return category === 'all' || category === 'seeds'
    }
    return matchesMerchantCategory(slotOrEntry.slotId, category)
  }
  const slotId = slotOrEntry
  if (!slotId || slotId === 'mount') return false
  if (category === 'all') return true
  if (category === 'seeds' || category === 'manuals' || category === 'blueprints') return false
  if (category === 'weapon') return slotId === 'weapon'
  if (category === 'apparel') return slotId === 'helmet' || slotId === 'armor' || slotId === 'boots'
  return slotId === 'ring' || slotId === 'necklace'
}

export function evaluateMerchantEntryStatRequirement(
  entry: MerchantCatalogEntry,
  selfStats: SelfCultivatedBaseStats,
): EquipmentStatRequirementResult {
  if (entry.entryKind !== 'equipment' || !entry.slotId || entry.slotId === 'mount') {
    return { met: true, statKey: null, requiredValue: 0, currentValue: 0, isMasterwork: false }
  }
  const tierIdx = entry.tierIndex ?? (entry.minRealmId ? Math.max(0, getRealmTierIndex(entry.minRealmId)) : 0)
  return evaluateEquipmentStatRequirement(
    {
      slotId: entry.slotId,
      weaponType: entry.weaponType,
      templateId: entry.templateId,
      tierIndex: tierIdx,
    },
    selfStats,
  )
}

export function resolveMerchantFlavorKey(entry: MerchantCatalogEntry): string {
  if (isMerchantManualEntry(entry)) return 'merchant.manualFlavor'
  if (isMerchantBlueprintEntry(entry)) return 'merchant.blueprintFlavor'
  if (entry.entryKind === 'material') return 'merchant.seedFlavor'
  if (entry.slotId === 'weapon' && entry.weaponType) {
    return `merchant.weaponFlavors.${entry.weaponType}`
  }
  return `merchant.slotFlavors.${entry.slotId ?? 'weapon'}`
}

function formatDeltaText(statKey: string, kind: 'flat' | 'pct', delta: number): string {
  const abs = Math.abs(delta)
  const sign = delta > 0 ? '+' : '-'
  const raw = formatV3StatValue(statKey, kind, abs).replace(/^\+/, '')
  const arrow = delta > 0 ? ' \u25b2' : ' \u25bc'
  return `(${sign}${raw}${arrow})`
}

function resolveDeltaDirection(delta: number, epsilon: number): 'up' | 'down' | 'same' {
  if (delta > epsilon) return 'up'
  if (delta < -epsilon) return 'down'
  return 'same'
}

function buildWeaponWeiLiRow(
  entry: MerchantCatalogEntry,
  realmId: RealmId,
  equipped: EquipmentItemInstance | null,
  slotEnhance: number,
  t: TranslateFn,
  te?: HasKeyFn,
  selfStats?: SelfCultivatedBaseStats,
): MerchantComparisonRow | null {
  if (entry.slotId !== 'weapon') return null
  const candidateWeiLi = computeWeaponWeiLi({
    realmId,
    rarity: entry.rarity,
    slotEnhanceLevel: slotEnhance,
    tierOrigin: 'merchant',
  })
  const equippedWeiLi = equipped
    ? computeWeaponWeiLi({
        realmId: resolveRealmIdFromTierIndex(equipped.tierIndex),
        rarity: equipped.rarity,
        slotEnhanceLevel: slotEnhance,
        tierOrigin: equipped.tierOrigin,
        baseRollFactor: equipped.baseRollFactor,
      })
    : resolveBareHandWeaponFallback(
        selfStats
          ? {
              quyenMastery: selfStats.weaponMasteries.quyen,
              selfTiLi: selfStats.tiLi,
              selfNeiLi: selfStats.neiLi,
            }
          : undefined,
      ).weaponWeiLi
  const delta = candidateWeiLi - equippedWeiLi
  return {
    key: 'weaponWeiLi',
    label: formatV3StatLabel(t, 'weaponWeiLi', te),
    valueText: `${candidateWeiLi}`,
    deltaText: delta !== 0 ? formatDeltaText('weaponWeiLi', 'flat', delta) : null,
    direction: resolveDeltaDirection(delta, 0),
  }
}

function buildFlatComparisonRows(
  candFlat: Record<string, number>,
  eqFlat: Record<string, number> | null,
  enhanceScale: number,
  t: TranslateFn,
  te?: HasKeyFn,
): MerchantComparisonRow[] {
  const rows: MerchantComparisonRow[] = []
  for (const [statKey, rawVal] of Object.entries(candFlat)) {
    const val = Math.round(rawVal * enhanceScale * 10) / 10
    if (val <= 0) continue
    const eqVal = eqFlat ? Math.round((eqFlat[statKey] ?? 0) * enhanceScale * 10) / 10 : 0
    const delta = Math.round((val - eqVal) * 10) / 10
    rows.push({
      key: `flat_${statKey}`,
      label: formatV3StatLabel(t, statKey, te),
      valueText: formatV3StatValue(statKey, 'flat', val),
      deltaText: delta !== 0 ? formatDeltaText(statKey, 'flat', delta) : null,
      direction: resolveDeltaDirection(delta, 0),
    })
  }
  return rows
}

function buildPctComparisonRows(
  candPct: Record<string, number>,
  eqPct: Record<string, number> | null,
  enhanceScale: number,
  t: TranslateFn,
  te?: HasKeyFn,
): MerchantComparisonRow[] {
  const rows: MerchantComparisonRow[] = []
  for (const [statKey, rawVal] of Object.entries(candPct)) {
    const val = Math.round(rawVal * enhanceScale * 10000) / 10000
    if (val <= 0) continue
    const eqVal = eqPct ? Math.round((eqPct[statKey] ?? 0) * enhanceScale * 10000) / 10000 : 0
    const delta = Math.round((val - eqVal) * 10000) / 10000
    rows.push({
      key: `pct_${statKey}`,
      label: formatV3StatLabel(t, statKey, te),
      valueText: formatV3StatValue(statKey, 'pct', val),
      deltaText: Math.abs(delta) >= 0.0005 ? formatDeltaText(statKey, 'pct', delta) : null,
      direction: resolveDeltaDirection(delta, 0.0005),
    })
  }
  return rows
}

function buildMountComparisonRow(
  candSpeed: number | undefined,
  eqSpeed: number | undefined,
  enhanceScale: number,
  t: TranslateFn,
  te?: HasKeyFn,
): MerchantComparisonRow | null {
  if (typeof candSpeed !== 'number' || candSpeed <= 0) return null
  const val = Math.min(0.4, Math.round(candSpeed * enhanceScale * 10000) / 10000)
  const eqVal =
    typeof eqSpeed === 'number'
      ? Math.min(0.4, Math.round(eqSpeed * enhanceScale * 10000) / 10000)
      : 0
  const delta = Math.round((val - eqVal) * 10000) / 10000
  return {
    key: 'mountMoveSpeedBonus',
    label: formatV3StatLabel(t, 'mountMoveSpeedBonus', te),
    valueText: formatV3StatValue('mountMoveSpeedBonus', 'pct', val),
    deltaText: Math.abs(delta) >= 0.0005 ? formatDeltaText('mountMoveSpeedBonus', 'pct', delta) : null,
    direction: resolveDeltaDirection(delta, 0.0005),
  }
}

export function buildMerchantComparisonRows(
  entry: MerchantCatalogEntry,
  equipment: EquipmentSlice | null | undefined,
  t: TranslateFn,
  te?: HasKeyFn,
  ownedScrollIds?: readonly string[],
  selfStats?: SelfCultivatedBaseStats,
): readonly MerchantComparisonRow[] {
  if (isMerchantManualEntry(entry)) {
    const scrollId = resolveMerchantScrollId(entry.entryId)
    const owned = Boolean(scrollId && ownedScrollIds?.includes(scrollId))
    return [
      {
        key: 'manual_status',
        label: t('merchant.manualStatusLabel'),
        valueText: owned ? t('merchant.alreadyOwnedBadge') : t('merchant.manualAvailableBadge'),
        deltaText: null,
        direction: owned ? 'up' : 'same',
      },
    ]
  }
  if (entry.entryKind === 'material') {
    const bp = entry.materialId ? BLUEPRINT_BY_ID[entry.materialId] : undefined
    if (bp) {
      return [
        {
          key: 'bp_realm',
          label: t('merchant.blueprintRealmLabel'),
          valueText: t(`realms.${bp.realmId}`),
          deltaText: null,
          direction: 'same',
        },
        {
          key: 'bp_slots',
          label: t('merchant.blueprintSlotsLabel'),
          valueText: bp.allowedSlots.map((s) => t(`equipment.slots.${s}`)).join(', '),
          deltaText: null,
          direction: 'same',
        },
      ]
    }
    const herb = entry.materialId ? (REAL_HERBS_BY_ID.get(entry.materialId) ?? REAL_HERBS_BY_SEED_ID.get(entry.materialId)) : null
    if (!herb) return []
    return [
      {
        key: 'seed_grow',
        label: t('merchant.seedGrowLabel', { mins: herb.growMinutes }),
        valueText: `${herb.growMinutes}m`,
        deltaText: null,
        direction: 'same',
      },
      {
        key: 'seed_yield',
        label: t('merchant.seedYieldLabel', {
          min: herb.harvestYieldMin,
          max: herb.harvestYieldMax,
        }),
        valueText: `${herb.harvestYieldMin}-${herb.harvestYieldMax}`,
        deltaText: null,
        direction: 'same',
      },
      {
        key: 'seed_cost',
        label: t('merchant.seedHarvestCostLabel', { cost: herb.harvestHoatLuc }),
        valueText: `${herb.harvestHoatLuc}`,
        deltaText: null,
        direction: 'same',
      },
    ]
  }
  const slotId = entry.slotId ?? 'weapon'
  const realmId = resolveRealmIdFromTierIndex(entry.tierIndex)
  const equipped = equipment?.equipped[slotId] ?? null
  const slotEnhance = equipment?.slotEnhanceLevels[slotId] ?? 0
  const candStats = buildCompactSlotV3Stats(slotId, realmId, entry.rarity, { tierOrigin: 'merchant' })
  const eqStats = equipped
    ? buildCompactSlotV3Stats(
        equipped.slotId,
        resolveRealmIdFromTierIndex(equipped.tierIndex),
        equipped.rarity,
        { tierOrigin: equipped.tierOrigin, baseRollFactor: equipped.baseRollFactor },
      )
    : null
  const enhanceScale =
    slotId === 'mount'
      ? 1 + Math.max(0, slotEnhance) * 0.01
      : 1 + Math.max(0, slotEnhance) * 0.04

  const rows: MerchantComparisonRow[] = []
  const weaponRow = buildWeaponWeiLiRow(entry, realmId, equipped, slotEnhance, t, te, selfStats)
  if (weaponRow) rows.push(weaponRow)
  rows.push(...buildFlatComparisonRows(candStats.flatStats, eqStats?.flatStats ?? null, enhanceScale, t, te))
  rows.push(...buildPctComparisonRows(candStats.pctStats, eqStats?.pctStats ?? null, enhanceScale, t, te))
  const mountRow = buildMountComparisonRow(
    candStats.mountMoveSpeedBonus,
    eqStats?.mountMoveSpeedBonus,
    enhanceScale,
    t,
    te,
  )
  if (mountRow) rows.push(mountRow)
  return rows
}
