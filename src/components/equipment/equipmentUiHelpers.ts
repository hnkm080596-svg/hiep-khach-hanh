// Pure view-model and V3 formatting helpers for Wuxia Equipment & Storage Bags (Huong 2B).

import {
  BLUEPRINT_PASSIVE_BY_ID,
  PRECIOUS_MINERAL_BY_ID,
  resolvePreciousMineralBonuses,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import {
  SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance,
  type EquipmentRarity,
  type EquipmentSlice,
  type EquipmentSlotId,
  type MountState,
} from '@/core/contracts/equipment'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import {
  buildBlueprintAndMineralLayer2Contributions,
  computeWeaponWeiLi,
  resolveBareHandWeaponFallback,
  type EquippedMineralAndPassiveEntry,
} from '@/core/equipment/EquipmentV3Policy'
import { getMountMoveSpeedBonusByTier, resolveMountState } from '@/core/equipment/MountUpgradeSystem'
import type { StorageStackCell } from '@/core/equipment/InventoryBagCatalog'
import { buildCompactSlotV3Stats, resolveItemForgeUses } from '@/core/equipment/V3SubAffixCatalog'
import { REALM_IDS, type RealmId } from '@/core/foundation/realm'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import { inferWeaponQualificationFromTemplateId } from '@/core/stats/QualificationSystem'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'
import { resolveWeaponSlotArtUrl } from '@/ui/wuxiaRewardSlots'

export { resolveWeaponSlotArtUrl }

export const WUXIA_LOCK_ICON_URL = wuxiaControlUrl('icon-lock-wuxia-v1')
export const WUXIA_COIN_ICON_URL = wuxiaControlUrl('resource-coin-v1')
export const PREV_GLYPH = '\u2039'
export const NEXT_GLYPH = '\u203A'
export const UP_ARROW_GLYPH = '\u2191'
export const DOWN_ARROW_GLYPH = '\u2193'
export const DOT_SEP = ' \u00B7 '

export interface AnchorRectSnapshot {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
  readonly stageWidth?: number
  readonly stageHeight?: number
}

export interface EquipmentHoverState {
  readonly item: EquipmentItemInstance | null
  readonly emptySlotId?: EquipmentSlotId
  readonly mountState?: MountState
  readonly fromBag: boolean
  readonly fromOverflow?: boolean
  readonly anchorRect: AnchorRectSnapshot
}

export interface StorageHoverState {
  readonly cell: StorageStackCell
  readonly anchorRect: AnchorRectSnapshot
}

export interface V3StatDisplayRow {
  readonly statKey: string
  readonly kind: 'flat' | 'pct'
  readonly value: number
  readonly rollTier?: number
}

export const LEFT_PAPERDOLL_SLOTS: readonly EquipmentSlotId[] = ['weapon', 'armor', 'boots']
export const RIGHT_PAPERDOLL_SLOTS: readonly EquipmentSlotId[] = ['helmet', 'necklace', 'ring']

export const RARITY_COLORS: Readonly<Record<EquipmentRarity, string>> = {
  common: '#b8ae97',
  uncommon: '#64c27d',
  rare: '#63b3ed',
  epic: '#b784f5',
  legendary: '#f0c45a',
}

const PCT_STAT_KEYS = new Set([
  'attackSpeedPct',
  'critRate',
  'dodgeRate',
  'armorPenRate',
  'allDamageBonusPct',
  'externalDamageBonusPct',
  'internalDamageBonusPct',
  'multiHitRate',
  'moveSpeedMultiplier',
  'healingEffectiveness',
  'neiDefenceAddRate',
  'mpCostReductionRate',
  'leechRate',
  'startShieldMaxHpRate',
  'accuracy',
  'regenHpTurnPct',
  'regenMpTurnPct',
  'mountMoveSpeedBonus',
])

const WEAPON_TYPE_TO_V3_KEY: Readonly<Record<WeaponQualificationKey, WeaponMasteryKey>> = {
  fist: 'quyen',
  sword: 'kiem',
  saber: 'dao',
  spear_staff: 'con',
  dual_dagger: 'amkhi',
  hidden_flute: 'amluat',
}

export function resolveWeaponTypeV3Key(
  weaponType?: WeaponQualificationKey | string,
  templateId?: string,
): WeaponMasteryKey | null {
  if (weaponType) {
    if (weaponType in WEAPON_TYPE_TO_V3_KEY) {
      return WEAPON_TYPE_TO_V3_KEY[weaponType as WeaponQualificationKey]
    }
    if (
      weaponType === 'quyen' || weaponType === 'kiem' || weaponType === 'dao' ||
      weaponType === 'con' || weaponType === 'amkhi' || weaponType === 'amluat'
    ) {
      return weaponType
    }
  }
  if (templateId) {
    return WEAPON_TYPE_TO_V3_KEY[inferWeaponQualificationFromTemplateId(templateId)]
  }
  return null
}

export function resolveMountRarity(tier: number): EquipmentRarity | undefined {
  if (!Number.isFinite(tier)) return undefined
  const safeTier = Math.trunc(tier)
  if (safeTier <= 0) return undefined
  if (safeTier <= 2) return 'uncommon'
  if (safeTier <= 5) return 'rare'
  if (safeTier <= 8) return 'epic'
  return 'legendary'
}

export function formatFallbackText(
  template: string,
  params?: Readonly<Record<string, string | number>>,
): string {
  if (!params) return template
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match,
  )
}

export function resolveRealmIdFromTierIndex(tierIndex: number): RealmId {
  const idx = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(tierIndex)))
  return REALM_IDS[idx]!
}

export function resolveItemTierOriginKey(
  item: Pick<EquipmentItemInstance, 'origin' | 'tierOrigin'>,
): string {
  if (item.tierOrigin) return `equipment.tierOrigins.${item.tierOrigin}`
  return item.origin === 'merchant'
    ? 'equipment.tierOrigins.merchant'
    : 'equipment.tierOrigins.basic_blueprint'
}

export function resolveItemForgeUsesDisplay(
  item: EquipmentItemInstance | undefined,
): { readonly remaining: number; readonly total: number } | null {
  if (!item || item.slotId === 'mount') return null
  return resolveItemForgeUses(item)
}

export function resolveItemWeaponWeiLi(
  item: EquipmentItemInstance,
  equipment: EquipmentSlice,
): number | null {
  if (item.slotId !== 'weapon') return null
  return computeWeaponWeiLi({
    realmId: resolveRealmIdFromTierIndex(item.tierIndex),
    rarity: item.rarity,
    slotEnhanceLevel: equipment.slotEnhanceLevels.weapon,
    tierOrigin: item.tierOrigin,
    baseRollFactor: item.baseRollFactor,
  })
}

export interface MineralDisplayDetails {
  readonly mineralId: string
  readonly nameKey: string
  readonly pianxiang?: string
  readonly pianxiangVal?: number
  readonly statRows: readonly V3StatDisplayRow[]
  readonly grantsHeavyCritSource: boolean
}

export function resolveMineralDisplayDetails(
  mineralId: string | undefined,
  tierIndex: number,
  slotId: EquipmentSlotId,
): MineralDisplayDetails | null {
  if (!mineralId || slotId === 'mount') return null
  const def = PRECIOUS_MINERAL_BY_ID[mineralId]
  if (!def) return null
  const bonus = resolvePreciousMineralBonuses(mineralId, tierIndex, slotId)
  const statRows: V3StatDisplayRow[] = []
  for (const [statKey, value] of Object.entries(bonus.flatStats)) {
    if (value > 0) statRows.push({ statKey, kind: 'flat', value })
  }
  for (const [statKey, value] of Object.entries(bonus.pctStats)) {
    if (value > 0) statRows.push({ statKey, kind: 'pct', value })
  }
  const pxEntries = Object.entries(bonus.pianXiang)
  const firstPx = pxEntries.find(([, v]) => typeof v === 'number' && v > 0)
  return {
    mineralId,
    nameKey: def.nameKey,
    pianxiang: firstPx?.[0],
    pianxiangVal: firstPx?.[1],
    statRows,
    grantsHeavyCritSource: bonus.tags.includes('CRIT_SOURCE_HEAVY_1_8X'),
  }
}

export interface BlueprintPassiveDisplayDetails {
  readonly passiveId: string
  readonly nameKey: string
  readonly descKey: string
  readonly statRows: readonly V3StatDisplayRow[]
  readonly equipBaseHpBonusPct?: number
  readonly extraForgeUses?: number
}

export function resolveBlueprintPassiveDisplay(
  passiveId: string | undefined,
): BlueprintPassiveDisplayDetails | null {
  if (!passiveId) return null
  const def = BLUEPRINT_PASSIVE_BY_ID[passiveId]
  if (!def) return null
  const statRows: V3StatDisplayRow[] = []
  for (const [statKey, value] of Object.entries(def.flatStats)) {
    if (value > 0) statRows.push({ statKey, kind: 'flat', value })
  }
  for (const [statKey, value] of Object.entries(def.pctStats)) {
    if (value > 0) statRows.push({ statKey, kind: 'pct', value })
  }
  return {
    passiveId: def.passiveId,
    nameKey: def.nameKey,
    descKey: def.descKey,
    statRows,
    equipBaseHpBonusPct: def.equipBaseHpBonusPct,
    extraForgeUses: def.extraForgeUses,
  }
}

export function formatV3StatLabel(
  tr: (key: string, params?: Record<string, string | number>) => string,
  statKey: string,
  te?: (key: string) => boolean,
): string {
  const resolveIfPresent = (key: string): string | null => {
    if (te) return te(key) ? tr(key) : null
    const val = tr(key)
    return val !== key ? val : null
  }
  if (statKey.startsWith('pianxiang_')) {
    const nature = statKey.slice('pianxiang_'.length)
    return resolveIfPresent(`v3.pianxiang.${nature}`) ?? nature
  }
  const direct = resolveIfPresent(`v3.equipment.statLabels.${statKey}`)
  if (direct !== null) return direct
  const detail = resolveIfPresent(`v3.char.detailStats.${statKey}.label`)
  if (detail !== null) return detail
  const row = resolveIfPresent(`v3.xinfa.ui.statRows.${statKey}`)
  if (row !== null) return row
  return statKey
}

export function formatV3StatRichText(
  tr: (key: string, params?: Record<string, string | number>) => string,
  statKey: string,
  te?: (key: string) => boolean,
): string {
  const label = formatV3StatLabel(tr, statKey, te)
  if (statKey === 'neiLi' && label === 'Nội Lực') return '[[lc:neiLi]]'
  return label
}

export function formatV3StatValue(statKey: string, kind: 'flat' | 'pct', value: number): string {
  if (kind === 'pct' || PCT_STAT_KEYS.has(statKey)) {
    const pct = value * 100
    const formatted = Math.abs(pct - Math.round(pct)) < 0.05 ? `${Math.round(pct)}%` : `${pct.toFixed(1)}%`
    return statKey === 'mpCostReductionRate' ? `-${formatted}` : `+${formatted}`
  }
  const rounded = Number.isInteger(value) ? value : Number(value.toFixed(1))
  return `+${rounded}`
}

export function resolveItemV3BaseRows(
  item: EquipmentItemInstance,
  slotEnhanceLevel: number,
): readonly V3StatDisplayRow[] {
  const realmId = resolveRealmIdFromTierIndex(item.tierIndex)
  const enhanceScale =
    item.slotId === 'mount'
      ? 1 + Math.max(0, slotEnhanceLevel) * 0.01
      : 1 + Math.max(0, slotEnhanceLevel) * 0.04
  const compact = buildCompactSlotV3Stats(item.slotId, realmId, item.rarity, {
    tierOrigin: item.tierOrigin,
    baseRollFactor: item.baseRollFactor,
  })
  const rows: V3StatDisplayRow[] = []
  for (const [statKey, raw] of Object.entries(compact.flatStats)) {
    const val = Math.round(raw * enhanceScale * 10) / 10
    if (val > 0) rows.push({ statKey, kind: 'flat', value: val })
  }
  for (const [statKey, raw] of Object.entries(compact.pctStats)) {
    const val = Math.round(raw * enhanceScale * 10000) / 10000
    if (val > 0) rows.push({ statKey, kind: 'pct', value: val })
  }
  if (typeof compact.mountMoveSpeedBonus === 'number' && compact.mountMoveSpeedBonus > 0) {
    rows.push({
      statKey: 'mountMoveSpeedBonus',
      kind: 'pct',
      value: Math.min(0.4, Math.round(compact.mountMoveSpeedBonus * enhanceScale * 10000) / 10000),
    })
  }
  return rows
}

function accumulateEquippedV3Entry(
  totals: Map<string, { kind: 'flat' | 'pct'; value: number }>,
  statKey: string,
  kind: 'flat' | 'pct',
  delta: number,
): void {
  if (!Number.isFinite(delta) || delta === 0) return
  const prev = totals.get(statKey) ?? { kind, value: 0 }
  prev.value += delta
  totals.set(statKey, prev)
}

function collectSlotStatsV3(
  slotId: EquipmentSlotId,
  equipment: EquipmentSlice,
  totals: Map<string, { kind: 'flat' | 'pct'; value: number }>,
  entries: EquippedMineralAndPassiveEntry[],
): void {
  const item = equipment.equipped[slotId]
  if (!item) return
  const enhanceLevel = equipment.slotEnhanceLevels[slotId] ?? 0
  if (slotId === 'weapon') {
    const weiLi = resolveItemWeaponWeiLi(item, equipment)
    if (weiLi) accumulateEquippedV3Entry(totals, 'weaponWeiLi', 'flat', weiLi)
  }
  const baseRows = resolveItemV3BaseRows(item, enhanceLevel)
  for (const row of baseRows) {
    accumulateEquippedV3Entry(totals, row.statKey, row.kind, row.value)
  }
  for (const sub of item.v3SubAffixes ?? []) {
    accumulateEquippedV3Entry(totals, sub.statKey, sub.kind, sub.value)
  }
  if (slotId === 'mount') return
  if (item.infusedMineralId || item.blueprintPassiveId) {
    const compact = buildCompactSlotV3Stats(slotId, resolveRealmIdFromTierIndex(item.tierIndex), item.rarity, {
      tierOrigin: item.tierOrigin,
      baseRollFactor: item.baseRollFactor,
    })
    entries.push({
      slotId,
      effectiveTierIndex: item.tierIndex,
      ...(item.infusedMineralId ? { infusedMineralId: item.infusedMineralId } : {}),
      ...(item.blueprintPassiveId ? { blueprintPassiveId: item.blueprintPassiveId } : {}),
      ...(typeof compact.flatStats.maxHp === 'number' ? { baseSlotMaxHp: compact.flatStats.maxHp } : {}),
    })
  }
}

function accumulateLayer2Contributions(
  totals: Map<string, { kind: 'flat' | 'pct'; value: number }>,
  entries: readonly EquippedMineralAndPassiveEntry[],
): void {
  for (const contrib of buildBlueprintAndMineralLayer2Contributions(entries)) {
    for (const [k, v] of Object.entries(contrib.flatStats ?? {})) {
      if (typeof v === 'number') accumulateEquippedV3Entry(totals, k, 'flat', v)
    }
    for (const [k, v] of Object.entries(contrib.pctStats ?? {})) {
      if (typeof v === 'number') accumulateEquippedV3Entry(totals, k, 'pct', v)
    }
    for (const [nature, val] of Object.entries(contrib.pianXiang ?? {})) {
      if (typeof val === 'number' && val > 0) {
        accumulateEquippedV3Entry(totals, `pianxiang_${nature}`, 'flat', val)
      }
    }
  }
}

function accumulateMountSpeedBonus(
  totals: Map<string, { kind: 'flat' | 'pct'; value: number }>,
  equipment: EquipmentSlice,
): void {
  const mountSpeed = getMountMoveSpeedBonusByTier(resolveMountState(equipment).tier)
  if (mountSpeed > 0) accumulateEquippedV3Entry(totals, 'mountMoveSpeedBonus', 'pct', mountSpeed)
}

export function summarizeEquippedStatsV3(
  equipment: EquipmentSlice,
  bareHandContext?: { readonly quyenMastery?: number; readonly selfTiLi?: number; readonly selfNeiLi?: number },
): readonly V3StatDisplayRow[] {
  const totals = new Map<string, { kind: 'flat' | 'pct'; value: number }>()
  const entries: EquippedMineralAndPassiveEntry[] = []
  if (!equipment.equipped.weapon) {
    const bareWeiLi = resolveBareHandWeaponFallback(bareHandContext).weaponWeiLi
    if (bareWeiLi > 0) accumulateEquippedV3Entry(totals, 'weaponWeiLi', 'flat', bareWeiLi)
  }
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    collectSlotStatsV3(slotId, equipment, totals, entries)
  }
  accumulateLayer2Contributions(totals, entries)
  accumulateMountSpeedBonus(totals, equipment)
  return [...totals.entries()]
    .map(([statKey, entry]) => ({
      statKey,
      kind: entry.kind,
      value: entry.kind === 'pct' ? Math.round(entry.value * 10000) / 10000 : Math.round(entry.value * 10) / 10,
    }))
    .filter((row) => row.value > 0)
}

export function captureAnchorRect(el: HTMLElement | null | undefined): AnchorRectSnapshot {
  if (!el || typeof el.getBoundingClientRect !== 'function') {
    return { left: 240, top: 180, width: 56, height: 56 }
  }
  const r = el.getBoundingClientRect()
  const canvas = el.closest<HTMLElement>('.scene-design-canvas')
  if (canvas) {
    const cr = canvas.getBoundingClientRect()
    const stageWidth = canvas.offsetWidth || 1440
    const stageHeight = canvas.offsetHeight || 810
    const scaleX = cr.width > 0 ? cr.width / stageWidth : 1
    const scaleY = cr.height > 0 ? cr.height / stageHeight : 1
    return {
      left: (r.left - cr.left) / scaleX,
      top: (r.top - cr.top) / scaleY,
      width: r.width / scaleX,
      height: r.height / scaleY,
      stageWidth,
      stageHeight,
    }
  }
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

export function computeTooltipBoxStyle(
  anchor: AnchorRectSnapshot,
  boxWidth: number,
  boxHeight: number,
): Readonly<Record<string, string>> {
  const winW = anchor.stageWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 1440)
  const winH = anchor.stageHeight ?? (typeof window !== 'undefined' ? window.innerHeight : 810)
  const preferLeft = anchor.left + anchor.width + 12 + boxWidth > winW - 16
  const rawLeft = preferLeft ? anchor.left - boxWidth - 12 : anchor.left + anchor.width + 12
  const left = Math.max(12, Math.min(winW - boxWidth - 12, rawLeft))
  const maxAllowedH = Math.max(180, winH - 24)
  const desiredH = Math.min(Math.max(120, Math.ceil(boxHeight) + 6), maxAllowedH)
  const top = Math.max(12, Math.min(winH - desiredH - 12, anchor.top - 8))
  const maxHeight = Math.max(180, Math.round(winH - top - 12))
  return { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`, maxHeight: `${maxHeight}px` }
}
