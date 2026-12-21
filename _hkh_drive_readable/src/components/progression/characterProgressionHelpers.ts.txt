// Shared constants, tier classifiers, and defensive extractors for Wuxia 1:1 progression panels (Owner 03).
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { RealmId } from '@/core/foundation/realm'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { FLAT_FUYUAN_CAP, FLAT_WUXING_CAP, GLOBAL_LUC_CAN_TOTAL_CAP, type Layer0BaseStatKey, type WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import type { AssembledUnitStats, UnitStatLayerBreakdown } from '@/core/stats/UnitStatAssembler'

export type WeaponMasteryVisualTier = 'iron' | 'bronze' | 'silver' | 'gold'

export const CORE_SIX_STAT_KEYS: readonly Layer0BaseStatKey[] = [
  'tiLi',
  'shenFa',
  'genGu',
  'neiLi',
  'zhiJue',
  'jingJue',
]

export const PIANXIANG_ORDER: readonly PianxiangId[] = ['yin', 'rou', 'yang', 'gang', 'du']

export const WEAPON_MASTERY_ORDER: readonly WeaponMasteryKey[] = [
  'kiem',
  'dao',
  'con',
  'quyen',
  'amkhi',
  'amluat',
]

export function classifyWeaponMasteryTier(value: number): {
  readonly tier: WeaponMasteryVisualTier
  readonly pips: number
} {
  if (value >= 150) return { tier: 'gold', pips: 4 }
  if (value >= 100) return { tier: 'silver', pips: 3 }
  if (value >= 50) return { tier: 'bronze', pips: 2 }
  return { tier: 'iron', pips: value >= 15 ? 1 : 0 }
}

export function formatStatNumber(val: number): string {
  const safe = Number.isFinite(val) ? val : 0
  if (Math.abs(safe - Math.round(safe)) < 0.05) return String(Math.round(safe))
  return safe.toFixed(1)
}

function formatSignedDelta(val: number): string {
  const formatted = formatStatNumber(val)
  return val > 0 ? `+${formatted}` : formatted
}

export function formatStatSourceBreakdown(
  bd: UnitStatLayerBreakdown,
  translate: (key: string, params: Record<string, string | number>) => string,
): string {
  const parts: string[] = [translate('v3.char.statBreakdown.base', { val: formatStatNumber(bd.layer0) })]
  if (bd.layer1 !== 0) parts.push(translate('v3.char.statBreakdown.body', { val: formatSignedDelta(bd.layer1) }))
  if (bd.layer2 !== 0) parts.push(translate('v3.char.statBreakdown.equipment', { val: formatSignedDelta(bd.layer2) }))
  if (bd.layer5 !== 0) parts.push(translate('v3.char.statBreakdown.heartMethod', { val: formatSignedDelta(bd.layer5) }))
  if (bd.layer6 !== 0) parts.push(translate('v3.char.statBreakdown.talent', { val: formatSignedDelta(bd.layer6) }))
  if (bd.inCombatBonus !== 0) {
    parts.push(translate('v3.char.statBreakdown.combat', { val: formatSignedDelta(bd.inCombatBonus) }))
  }
  return parts.join(' \u00b7 ')
}

function buildFallbackCoreStatValue(
  key: Layer0BaseStatKey,
  baseStats: FiveBaseStats,
): number {
  if (key === 'tiLi') return baseStats.strength
  if (key === 'shenFa') return baseStats.dexterity
  if (key === 'genGu') return baseStats.vitality
  if (key === 'neiLi') return baseStats.attunement
  if (key === 'wuXing') return baseStats.intelligence
  return 0
}

export function resolveCoreBreakdown(
  key: Layer0BaseStatKey,
  assembled: AssembledUnitStats | null | undefined,
  baseStats: FiveBaseStats,
  _realmId?: RealmId,
): UnitStatLayerBreakdown {
  if (assembled?.breakdowns?.[key]) return assembled.breakdowns[key]
  const fallback = buildFallbackCoreStatValue(key, baseStats)
  const realmCap =
    key === 'wuXing'
      ? FLAT_WUXING_CAP
      : key === 'fuYuan'
        ? FLAT_FUYUAN_CAP
        : GLOBAL_LUC_CAN_TOTAL_CAP
  return {
    layer0: fallback,
    layer1: 0,
    layer2: 0,
    layer5: 0,
    layer6: 0,
    inCombatBonus: 0,
    outOfCombatTotal: fallback,
    finalTotal: fallback,
    realmCap,
  }
}
