// 7-Slot Equipment V3 Policy (Huong 2B): compact WeaponWeiLi table,
// +4%/level Slot Enhance (0..20 -> max x1.80), Bare-Handed 65% WeaponWeiLi fallback,
// per-item Forge Uses (2/3/4/5/6, +1 for Vo Song Tao Nghe), Mount moveSpeedBonus,
// 7 Precious Minerals (1 unified tier scaled by Blueprint Realm), and 12 Masterwork Passives.

import type {
  EquipmentItemInstance,
  EquipmentRarity,
  EquipmentTierOrigin,
  SocketableSlotId,
} from '../contracts/equipment'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import type { StatContribution } from '../kernel/GameModule'
import { addPianxiang, createZeroPianxiang } from '../pianxiang/pianxiang'
import { computeSmoothBareHandWeaponWeiLi } from '../stats/SelfCultivatedStats'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import {
  BLUEPRINT_PASSIVE_BY_ID,
  MASTERWORK_BLUEPRINT_BASELINE_MULT,
  MERCHANT_TIER1_BASELINE_MULT,
  resolvePreciousMineralBonuses,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { buildCompactSlotV3Stats } from './V3SubAffixCatalog'

const WEAPON_WEILI_RANGE_BY_REALM: Readonly<Record<RealmId, readonly [number, number]>> = {
  postnatal: [80, 150],
  innate: [180, 340],
  grandmaster: [360, 680],
  great_grandmaster: [700, 1_200],
  martial_sovereign: [1_250, 1_850],
  martial_monarch: [1_900, 2_600],
}

const RARITY_FACTOR: Readonly<Record<EquipmentRarity, number>> = {
  common: 0,
  uncommon: 0.25,
  rare: 0.5,
  epic: 0.75,
  legendary: 1.0,
}

export function computeWeaponWeiLi(input: {
  readonly realmId: RealmId
  readonly rarity: EquipmentRarity
  readonly slotEnhanceLevel: number
  readonly tierOrigin?: EquipmentTierOrigin
  readonly baseRollFactor?: number
}): number {
  const [minW, maxW] = WEAPON_WEILI_RANGE_BY_REALM[input.realmId]
  const base = minW + (maxW - minW) * RARITY_FACTOR[input.rarity]
  const enhance = Math.max(0, Math.min(20, Math.trunc(input.slotEnhanceLevel)))
  const enhanceScale = 1 + enhance * 0.04
  const originScale =
    input.tierOrigin === 'merchant'
      ? MERCHANT_TIER1_BASELINE_MULT
      : input.tierOrigin === 'masterwork_blueprint'
        ? MASTERWORK_BLUEPRINT_BASELINE_MULT
        : 1.0
  const rollScale =
    typeof input.baseRollFactor === 'number' && Number.isFinite(input.baseRollFactor)
      ? input.baseRollFactor
      : 1.0
  return Math.round(base * originScale * rollScale * enhanceScale)
}

// Bare-hand fallback: empty weapon slot resolves to 'quyen' scaled smoothly from quyen mastery + self TiLi/NeiLi.
export function resolveBareHandWeaponFallback(input?: {
  readonly quyenMastery?: number
  readonly selfTiLi?: number
  readonly selfNeiLi?: number
}): {
  readonly weaponType: WeaponMasteryKey
  readonly weaponWeiLi: number
} {
  return {
    weaponType: 'quyen',
    weaponWeiLi: computeSmoothBareHandWeaponWeiLi(
      input?.quyenMastery ?? 0,
      input?.selfTiLi ?? 0,
      input?.selfNeiLi ?? 0,
    ),
  }
}

export interface EquippedMineralAndPassiveEntry {
  readonly slotId: SocketableSlotId
  readonly effectiveTierIndex: number
  readonly infusedMineralId?: string
  readonly blueprintPassiveId?: string
  readonly baseSlotMaxHp?: number
}

function mergeRoundedStatMap(
  target: Record<string, number>,
  source: Readonly<Record<string, number>>,
): boolean {
  let changed = false
  for (const [k, v] of Object.entries(source)) {
    target[k] = Number(((target[k] ?? 0) + v).toFixed(4))
    changed = true
  }
  return changed
}

function accumulateSingleMineralEntry(
  entry: EquippedMineralAndPassiveEntry,
  mineralFlat: Record<string, number>,
  mineralPct: Record<string, number>,
  mineralTags: Set<string>,
  state: { pianXiang: ReturnType<typeof createZeroPianxiang>; hasAny: boolean },
): void {
  if (!entry.infusedMineralId) return
  const m = resolvePreciousMineralBonuses(entry.infusedMineralId, entry.effectiveTierIndex, entry.slotId)
  if (mergeRoundedStatMap(mineralFlat, m.flatStats)) state.hasAny = true
  if (mergeRoundedStatMap(mineralPct, m.pctStats)) state.hasAny = true
  for (const [pKey, pVal] of Object.entries(m.pianXiang)) {
    if (typeof pVal === 'number' && pVal > 0) {
      state.pianXiang = addPianxiang(state.pianXiang, { [pKey]: pVal }, 1)
      state.hasAny = true
    }
  }
  for (const tag of m.tags) {
    mineralTags.add(tag)
    state.hasAny = true
  }
}

function accumulateSinglePassiveEntry(
  entry: EquippedMineralAndPassiveEntry,
  passiveFlat: Record<string, number>,
  passivePct: Record<string, number>,
  state: { hasAny: boolean },
): void {
  const passive = entry.blueprintPassiveId ? BLUEPRINT_PASSIVE_BY_ID[entry.blueprintPassiveId] : undefined
  if (!passive) return
  if (mergeRoundedStatMap(passiveFlat, passive.flatStats)) state.hasAny = true
  if (mergeRoundedStatMap(passivePct, passive.pctStats)) state.hasAny = true
  if (passive.equipBaseHpBonusPct && entry.baseSlotMaxHp && entry.baseSlotMaxHp > 0) {
    const bonusHp = Math.round(entry.baseSlotMaxHp * passive.equipBaseHpBonusPct)
    if (bonusHp > 0) {
      passiveFlat.maxHp = (passiveFlat.maxHp ?? 0) + bonusHp
      state.hasAny = true
    }
  }
}

export function buildBlueprintAndMineralLayer2Contributions(
  entries: readonly EquippedMineralAndPassiveEntry[],
): readonly StatContribution[] {
  const mineralFlat: Record<string, number> = {}
  const mineralPct: Record<string, number> = {}
  const mineralTags = new Set<string>()
  const mineralState = { pianXiang: createZeroPianxiang(), hasAny: false }

  const passiveFlat: Record<string, number> = {}
  const passivePct: Record<string, number> = {}
  const passiveState = { hasAny: false }

  for (const entry of entries) {
    accumulateSingleMineralEntry(entry, mineralFlat, mineralPct, mineralTags, mineralState)
    accumulateSinglePassiveEntry(entry, passiveFlat, passivePct, passiveState)
  }

  const out: StatContribution[] = []
  if (mineralState.hasAny) {
    out.push({
      sourceId: 'precious_minerals_v3',
      layer: 2,
      flatStats: mineralFlat,
      pctStats: mineralPct,
      pianXiang: mineralState.pianXiang,
      ...(mineralTags.size > 0 ? { tags: [...mineralTags] } : {}),
    })
  }
  if (passiveState.hasAny) {
    out.push({
      sourceId: 'blueprint_passives_v3',
      layer: 2,
      flatStats: passiveFlat,
      pctStats: passivePct,
    })
  }
  return out
}

const V3_FLAT_POWER_WEIGHTS: Readonly<Record<string, number>> = {
  tiLi: 18,
  shenFa: 18,
  genGu: 18,
  neiLi: 18,
  zhiJue: 16,
  jingJue: 16,
  externalDamageFlat: 10,
  maxHp: 0.9,
  maxMp: 1.4,
  blockRating: 12,
  breakBlockRating: 12,
}

const V3_PCT_POWER_WEIGHTS: Readonly<Record<string, number>> = {
  critRate: 1_600,
  dodgeRate: 1_500,
  armorPenRate: 1_500,
  allDamageBonusPct: 1_800,
  externalDamageBonusPct: 1_600,
  internalDamageBonusPct: 1_600,
  multiHitRate: 1_400,
  moveSpeedMultiplier: 1_100,
  healingEffectiveness: 1_100,
  neiDefenceAddRate: 1_200,
  mpCostReductionRate: 1_100,
  leechRate: 1_400,
  startShieldMaxHpRate: 1_300,
  accuracy: 1_200,
  regenHpTurnPct: 1_500,
  attackSpeedPct: 1_400,
  regenMpTurnPct: 1_300,
}

function scoreFlatRecord(rec: Readonly<Record<string, number>> | undefined, scale = 1): number {
  if (!rec) return 0
  let total = 0
  for (const [k, v] of Object.entries(rec)) {
    if (!Number.isFinite(v) || v <= 0) continue
    total += v * scale * (V3_FLAT_POWER_WEIGHTS[k] ?? 6)
  }
  return total
}

function scorePctRecord(rec: Readonly<Record<string, number>> | undefined, scale = 1): number {
  if (!rec) return 0
  let total = 0
  for (const [k, v] of Object.entries(rec)) {
    if (!Number.isFinite(v) || v <= 0) continue
    total += v * scale * (V3_PCT_POWER_WEIGHTS[k] ?? 1_000)
  }
  return total
}

function scoreV3SubAffixes(subAffixes: EquipmentItemInstance['v3SubAffixes']): number {
  let score = 0
  for (const sub of subAffixes ?? []) {
    if (!Number.isFinite(sub.value) || sub.value <= 0) continue
    const weight =
      sub.kind === 'pct'
        ? (V3_PCT_POWER_WEIGHTS[sub.statKey] ?? 1_000)
        : (V3_FLAT_POWER_WEIGHTS[sub.statKey] ?? 6)
    score += sub.value * weight + (sub.rollTier ?? 1) * 8
  }
  return score
}

export function computeEquipmentItemV3Power(
  item: Pick<
    EquipmentItemInstance,
    | 'slotId'
    | 'tierIndex'
    | 'rarity'
    | 'v3SubAffixes'
    | 'tierOrigin'
    | 'baseRollFactor'
    | 'infusedMineralId'
    | 'blueprintPassiveId'
  >,
  slotEnhanceLevel = 0,
): number {
  if (item.slotId === 'mount') return 0
  const clampedRealmIdx = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(item.tierIndex)))
  const realmId: RealmId = REALM_IDS[clampedRealmIdx] ?? 'postnatal'
  const clampedEnhance = Math.max(0, Math.min(20, Math.trunc(slotEnhanceLevel)))
  const enhanceScale = 1 + clampedEnhance * 0.04
  const compact = buildCompactSlotV3Stats(item.slotId, realmId, item.rarity, {
    tierOrigin: item.tierOrigin,
    baseRollFactor: item.baseRollFactor,
  })

  let score = scoreFlatRecord(compact.flatStats, enhanceScale) + scorePctRecord(compact.pctStats, enhanceScale)
  if (item.slotId === 'weapon') {
    score +=
      computeWeaponWeiLi({
        realmId,
        rarity: item.rarity,
        slotEnhanceLevel: clampedEnhance,
        tierOrigin: item.tierOrigin,
        baseRollFactor: item.baseRollFactor,
      }) * 2
  }
  score += scoreV3SubAffixes(item.v3SubAffixes)

  if (item.infusedMineralId) {
    const mineral = resolvePreciousMineralBonuses(item.infusedMineralId, clampedRealmIdx, item.slotId)
    score += scoreFlatRecord(mineral.flatStats) + scorePctRecord(mineral.pctStats)
    for (const pVal of Object.values(mineral.pianXiang)) {
      if (typeof pVal === 'number') score += pVal * 15
    }
    if (mineral.tags.includes('CRIT_SOURCE_HEAVY_1_8X')) score += 80
  }

  if (item.blueprintPassiveId) {
    const passive = BLUEPRINT_PASSIVE_BY_ID[item.blueprintPassiveId]
    if (passive) {
      score += 120 + scoreFlatRecord(passive.flatStats) + scorePctRecord(passive.pctStats)
      if (passive.equipBaseHpBonusPct && compact.flatStats.maxHp) {
        score += Math.round(compact.flatStats.maxHp * passive.equipBaseHpBonusPct) * 0.9
      }
    }
  }
  return Math.round(score)
}
