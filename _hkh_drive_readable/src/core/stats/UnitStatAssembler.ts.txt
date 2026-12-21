// 7-Layer UnitStatAssembler (Phuong An 2, Zero Intermediate Walls or Sub-Caps).
// Uses global safety ceiling (300 Luc Can / 200 Mastery / 200 WuXing / 100 FuYuan),
// smooth baseHp/baseMp & Bach Thu Thai Huyen scaling from self-cultivated stats,
// and uncapped in-combat L3/L4 buffs.

import type { RealmId } from '../foundation/realm'
import type { StatContribution, StatLayerIndex } from '../kernel/GameModule'
import {
  addPianxiang,
  createZeroPianxiang,
  type PianxiangId,
  type PianxiangRecord,
  type ReadonlyPianxiangRecord,
} from '../pianxiang/pianxiang'
import {
  evaluatePianxiangResonance,
  type PianxiangResonanceSummary,
} from '../pianxiang/PianxiangThresholds'
import {
  AWARENESS_STAT_KEYS,
  computeWeaponMasteryExternalBonus,
  CORE_FOUR_STAT_KEYS,
  FLAT_FUYUAN_CAP,
  FLAT_WUXING_CAP,
  getRealmCompactBudget,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  type Layer0BaseStats,
  type Layer0WeaponMasteries,
  type RealmCompactBudget,
  WEAPON_MASTERY_KEYS,
  type WeaponMasteryKey,
} from './CompactRealmCaps'
import {
  computeSmoothBaseHpFromSelfGenGu,
  computeSmoothBaseMpFromSelfNeiLi,
  computeSmoothDivineUnarmedWeiLi,
} from './SelfCultivatedStats'

export interface UnitStatLayerBreakdown {
  readonly layer0: number
  readonly layer1: number
  readonly layer2: number
  readonly layer5: number
  readonly layer6: number
  readonly inCombatBonus: number
  readonly outOfCombatTotal: number
  readonly finalTotal: number
  readonly realmCap: number
}

export interface AssembledUnitStats {
  readonly realmId: RealmId
  readonly realmBudget: RealmCompactBudget
  readonly tiLi: number
  readonly shenFa: number
  readonly genGu: number
  readonly neiLi: number
  readonly zhiJue: number
  readonly jingJue: number
  readonly wuXing: number
  readonly fuYuan: number
  readonly weaponMasteries: Readonly<Record<WeaponMasteryKey, number>>
  readonly weaponMasteryExtBonus: Readonly<Record<WeaponMasteryKey, number>>
  readonly pianxiang: ReadonlyPianxiangRecord
  readonly pianxiangResists: ReadonlyPianxiangRecord
  readonly pianxiangResonance: PianxiangResonanceSummary
  readonly mainPianxiang: PianxiangId | null
  readonly maxHp: number
  readonly maxMp: number
  readonly neiDefenceMultiplier: number
  readonly mpCostReductionRate: number
  readonly moveSpeedMultiplier: number
  readonly attackSpeed: number
  readonly maxAttackSpeed: number
  readonly qingGong: number
  readonly accuracy: number
  readonly critRate: number
  readonly critDamageBonusPct: number
  readonly criticalAvoidance: number
  readonly dodgeRate: number
  readonly counterRate: number
  readonly multiHitRate: number
  readonly multiHitIcdSec: number
  readonly outOfCombatMoveSpeed: number
  readonly blockRating: number
  readonly breakBlockRating: number
  readonly weaponWeiLi: number
  readonly externalDamageFlat: number
  readonly externalDamageBonusPct: number
  readonly internalDamageBonusPct: number
  readonly allDamageBonusPct: number
  readonly damageTakenReductionPct: number
  readonly armorPenRate: number
  readonly neiResistanceIgnorePct: number
  readonly healingEffectiveness: number
  readonly leechRate: number
  readonly insightGainMultiplier: number
  readonly nodeInsightDiscountRate: number
  readonly fortuneYieldBonusRate: number
  readonly startShieldMaxHpRate: number
  readonly regenHpTurnPct: number
  readonly regenMpTurnPct: number
  readonly flatHpRegenPerTick: number
  readonly flatMpRegenPerTick: number
  readonly hasHeavyCritSource: boolean
  readonly exchangePianxiangEnabled: boolean
  readonly debuffImmune: boolean
  readonly coldPoisonSlowImmune: boolean
  readonly hasBachThuThaiHuyen: boolean
  readonly maxBattleStamina: number
  readonly battleStaminaRegenPerSec: number
  readonly autoAttackStaminaCost: number
  readonly parryStaminaCost: number
  readonly breakdowns: Readonly<Record<keyof Layer0BaseStats, UnitStatLayerBreakdown>>
}

export interface AssembleUnitStatsInput {
  readonly realmId: RealmId
  readonly layer0BaseStats: Layer0BaseStats
  readonly layer0WeaponMasteries: Layer0WeaponMasteries
  readonly contributions?:
    | readonly StatContribution[]
    | Readonly<Record<StatLayerIndex, readonly StatContribution[]>>
  readonly mainScrollPrimaryPianxiang?: PianxiangId | null
  readonly hasSpecialistTalent?: boolean
  readonly mountMoveSpeedBonus?: number
}

const PERSISTENT_LAYERS: readonly (0 | 1 | 2 | 5 | 6)[] = [0, 1, 2, 5, 6]

export function combineIndependentProbabilities(probabilities: readonly number[]): number {
  let missProduct = 1
  for (const raw of probabilities) {
    if (!Number.isFinite(raw) || raw <= 0) continue
    const clamped = Math.min(1, raw)
    missProduct *= 1 - clamped
  }
  return Math.max(0, Math.min(1, 1 - missProduct))
}

export function computeAwarenessBonusRate(awarenessStat: number): number {
  const safe = Number.isFinite(awarenessStat) ? awarenessStat : 0
  return clamp(0.0007 * safe - 0.007, 0, 0.25)
}

export function computeNeiDefenceMultiplier(genGu: number, neiDefenceAddRate: number): number {
  const safeGenGu = Math.max(0, Number.isFinite(genGu) ? genGu : 0)
  const safeAdd = clamp(Number.isFinite(neiDefenceAddRate) ? neiDefenceAddRate : 0, -0.75, 0.9)
  const baseReduction = (12 * Math.pow(1.14, 0.015 * safeGenGu) - 12) / 15
  const rawMult = (1 - baseReduction) * (1 - safeAdd)
  return Math.max(0.25, Math.min(1.5, rawMult))
}

const SHEN_FA_ATTACK_SPEED_PER_POINT = 0.0008
const ATTACK_SPEED_MIN = 0.6
const ATTACK_SPEED_DEFAULT_MAX = 1.8
const ATTACK_SPEED_TAIXUAN_MAX = 2.0

interface LayerBuckets {
  readonly byLayer: Record<StatLayerIndex, Record<string, number>>
  readonly pctTotals: Record<string, number>
  readonly critProbSources: number[]
  readonly dodgeProbSources: number[]
  readonly pianxiang: PianxiangRecord
  exchangePianxiangEnabled: boolean
  debuffImmune: boolean
  coldPoisonSlowImmune: boolean
  hasHeavyCritSource: boolean
  attackSpeedCap200: boolean
  multiHitIcdHalf: boolean
  hasBachThuThaiHuyen: boolean
  isUnarmedOrQuyen: boolean
}

const WEAPON_MASTERY_KEY_SET: ReadonlySet<string> = new Set(WEAPON_MASTERY_KEYS)

function mergeFlatStatsIntoBucket(
  bucket: Record<string, number>,
  flatStats: Readonly<Partial<Record<string, number>>> | undefined,
): void {
  if (!flatStats) return
  for (const [k, v] of Object.entries(flatStats)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      const normalizedKey = WEAPON_MASTERY_KEY_SET.has(k) ? `mastery_${k}` : k
      bucket[normalizedKey] = (bucket[normalizedKey] ?? 0) + v
    }
  }
}

function mergePctStatsIntoBuckets(
  pctTotals: Record<string, number>,
  critProbSources: number[],
  dodgeProbSources: number[],
  pctStats: Readonly<Partial<Record<string, number>>> | undefined,
): void {
  if (!pctStats) return
  for (const [k, v] of Object.entries(pctStats)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue
    if (k === 'critRate') critProbSources.push(v)
    else if (k === 'dodgeRate') dodgeProbSources.push(v)
    else pctTotals[k] = (pctTotals[k] ?? 0) + v
  }
}

function collectLayerBuckets(
  layer0Stats: Layer0BaseStats,
  layer0Masteries: Layer0WeaponMasteries,
  contributions: readonly StatContribution[],
): LayerBuckets {
  const byLayer: Record<StatLayerIndex, Record<string, number>> = {
    0: { ...layer0Stats },
    1: {},
    2: {},
    3: {},
    4: {},
    5: {},
    6: {},
  }
  for (const key of WEAPON_MASTERY_KEYS) {
    byLayer[0][`mastery_${key}`] = layer0Masteries[key]
  }
  const pctTotals: Record<string, number> = {}
  const critProbSources: number[] = []
  const dodgeProbSources: number[] = []
  let pianxiang = createZeroPianxiang()
  let exchangePianxiangEnabled = false
  let debuffImmune = false
  let coldPoisonSlowImmune = false
  let hasHeavyCritSource = false
  let attackSpeedCap200 = false
  let multiHitIcdHalf = false
  let hasBachThuThaiHuyen = false
  let isUnarmedOrQuyen = false

  for (const contrib of contributions) {
    mergeFlatStatsIntoBucket(byLayer[contrib.layer], contrib.flatStats)
    mergePctStatsIntoBuckets(pctTotals, critProbSources, dodgeProbSources, contrib.pctStats)
    if (contrib.pianXiang) pianxiang = addPianxiang(pianxiang, contrib.pianXiang, 1)
    if (contrib.tags?.includes('EXCHANGE_PIANXIANG')) exchangePianxiangEnabled = true
    if (contrib.tags?.includes('DEBUFF_IMMUNE')) debuffImmune = true
    if (contrib.tags?.includes('COLD_POISON_SLOW_IMMUNE')) coldPoisonSlowImmune = true
    if (contrib.tags?.includes('CRIT_SOURCE_HEAVY_1_8X')) hasHeavyCritSource = true
    if (contrib.tags?.includes('ATTACK_SPEED_CAP_200')) attackSpeedCap200 = true
    if (contrib.tags?.includes('MULTIHIT_ICD_HALF')) multiHitIcdHalf = true
    if (contrib.tags?.includes('BACH_THU_THAI_HUYEN')) hasBachThuThaiHuyen = true
    if (contrib.tags?.includes('WEAPON_IS_UNARMED_OR_QUYEN')) isUnarmedOrQuyen = true
  }

  return {
    byLayer,
    pctTotals,
    critProbSources,
    dodgeProbSources,
    pianxiang,
    exchangePianxiangEnabled,
    debuffImmune,
    coldPoisonSlowImmune,
    hasHeavyCritSource,
    attackSpeedCap200,
    multiHitIcdHalf,
    hasBachThuThaiHuyen,
    isUnarmedOrQuyen,
  }
}

function resolveUncappedLayerStat(
  key: string,
  byLayer: Record<StatLayerIndex, Record<string, number>>,
  realmCap: number,
): UnitStatLayerBreakdown {
  const layer0 = Math.max(0, byLayer[0][key] ?? 0)
  const layer1 = Math.max(0, byLayer[1][key] ?? 0)
  const layer2 = Math.max(0, byLayer[2][key] ?? 0)
  const layer5 = Math.max(0, byLayer[5][key] ?? 0)
  const layer6 = Math.max(0, byLayer[6][key] ?? 0)
  const outOfCombatTotal = clamp(layer0 + layer1 + layer2 + layer5 + layer6, 0, realmCap)
  const inCombatBonus = (byLayer[3][key] ?? 0) + (byLayer[4][key] ?? 0)
  return {
    layer0,
    layer1,
    layer2,
    layer5,
    layer6,
    inCombatBonus,
    outOfCombatTotal,
    finalTotal: Math.max(0, outOfCombatTotal + inCombatBonus),
    realmCap,
  }
}

function sumAllLayers(key: string, byLayer: Record<StatLayerIndex, Record<string, number>>): number {
  let sum = 0
  for (const layer of [0, 1, 2, 3, 4, 5, 6] as const) {
    sum += byLayer[layer][key] ?? 0
  }
  return sum
}

function sumPersistentLayers(key: string, byLayer: Record<StatLayerIndex, Record<string, number>>): number {
  let sum = 0
  for (const layer of PERSISTENT_LAYERS) {
    sum += byLayer[layer][key] ?? 0
  }
  return sum
}

function flattenContributions(
  raw:
    | readonly StatContribution[]
    | Readonly<Record<StatLayerIndex, readonly StatContribution[]>>
    | undefined,
): readonly StatContribution[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  const grouped = raw as Readonly<Record<StatLayerIndex, readonly StatContribution[]>>
  const out: StatContribution[] = []
  for (const layer of [0, 1, 2, 3, 4, 5, 6] as const) {
    const list = grouped[layer]
    if (list) out.push(...list)
  }
  return out
}

function resolveWeaponMasteryTotals(
  byLayer: Readonly<Record<StatLayerIndex, Record<string, number>>>,
  weaponMasteryCap: number,
): {
  readonly weaponMasteries: Record<WeaponMasteryKey, number>
  readonly weaponMasteryExtBonus: Record<WeaponMasteryKey, number>
} {
  const weaponMasteries = {} as Record<WeaponMasteryKey, number>
  const weaponMasteryExtBonus = {} as Record<WeaponMasteryKey, number>
  for (const key of WEAPON_MASTERY_KEYS) {
    const persistent = clamp(sumPersistentLayers(`mastery_${key}`, byLayer), 0, weaponMasteryCap)
    const live = (byLayer[3][`mastery_${key}`] ?? 0) + (byLayer[4][`mastery_${key}`] ?? 0)
    const val = Math.max(0, persistent + live)
    weaponMasteries[key] = val
    weaponMasteryExtBonus[key] = computeWeaponMasteryExternalBonus(val)
  }
  return { weaponMasteries, weaponMasteryExtBonus }
}

function buildDerivedCombatStats(
  pctTotals: Readonly<Record<string, number>>,
  byLayer: Record<StatLayerIndex, Record<string, number>>,
  resonance: PianxiangResonanceSummary,
  jingJue: number,
  wuXing: number,
  fuYuan: number,
) {
  const pct = (k: string): number => pctTotals[k] ?? 0
  return {
    criticalAvoidance: clamp(jingJue * 0.001 + pct('criticalAvoidance'), 0, 0.45),
    counterRate: clamp(pct('counterRate'), 0, 0.5),
    multiHitRate: clamp(pct('multiHitRate'), 0, 0.5),
    outOfCombatMoveSpeed: clamp(pct('outOfCombatMoveSpeed'), 0, 0.4),
    blockRating: Math.max(0, sumAllLayers('blockRating', byLayer)),
    breakBlockRating: Math.max(0, sumAllLayers('breakBlockRating', byLayer)),
    weaponWeiLi: Math.max(0, Math.round(sumAllLayers('weaponWeiLi', byLayer) * (1 + clamp(pct('weaponWeiLiPct'), 0, 0.5)))),
    externalDamageFlat: Math.max(0, sumAllLayers('externalDamageFlat', byLayer)),
    externalDamageBonusPct: pct('externalDamageBonusPct') + resonance.externalDamageBonusPct,
    internalDamageBonusPct: pct('internalDamageBonusPct'),
    allDamageBonusPct: pct('allDamageBonusPct') + resonance.totalDamageBonusPct,
    damageTakenReductionPct: clamp(pct('damageTakenReductionPct') + resonance.totalDamageTakenReductionPct, -0.5, 0.75),
    armorPenRate: clamp(pct('armorPenRate'), 0, 0.75),
    neiResistanceIgnorePct: clamp(pct('neiResistanceIgnorePct'), 0, 0.75),
    healingEffectiveness: Math.max(0.1, 1.0 + pct('healingEffectiveness')),
    leechRate: clamp(pct('leechRate') + resonance.leechBonusPct, 0, 0.25),
    insightGainMultiplier: 1 + 0.005 * wuXing + Math.max(0, pct('chuThienInsightGainPct')),
    nodeInsightDiscountRate: Math.min(0.2, 0.001 * wuXing),
    fortuneYieldBonusRate: 0.005 * fuYuan,
    startShieldMaxHpRate: clamp(pct('startShieldMaxHpRate'), 0, 0.6),
    regenHpTurnPct: clamp(pct('regenHpTurnPct'), 0, 0.2),
    regenMpTurnPct: clamp(pct('regenMpTurnPct'), 0, 0.2),
    flatHpRegenPerTick: Math.max(0, sumAllLayers('flatHpRegenPerTick', byLayer)),
    flatMpRegenPerTick: Math.max(0, sumAllLayers('flatMpRegenPerTick', byLayer)),
  }
}

export function assembleUnitStats(input: AssembleUnitStatsInput): AssembledUnitStats {
  const budget = getRealmCompactBudget(input.realmId)
  const buckets = collectLayerBuckets(
    input.layer0BaseStats,
    input.layer0WeaponMasteries,
    flattenContributions(input.contributions),
  )
  const { byLayer, pctTotals } = buckets

  const breakdowns = {} as Record<keyof Layer0BaseStats, UnitStatLayerBreakdown>
  for (const key of CORE_FOUR_STAT_KEYS) {
    breakdowns[key] = resolveUncappedLayerStat(key, byLayer, GLOBAL_LUC_CAN_TOTAL_CAP)
  }
  for (const key of AWARENESS_STAT_KEYS) {
    breakdowns[key] = resolveUncappedLayerStat(key, byLayer, GLOBAL_LUC_CAN_TOTAL_CAP)
  }
  breakdowns.wuXing = resolveUncappedLayerStat('wuXing', byLayer, FLAT_WUXING_CAP)
  breakdowns.fuYuan = resolveUncappedLayerStat('fuYuan', byLayer, FLAT_FUYUAN_CAP)

  const tiLi = breakdowns.tiLi.finalTotal
  const shenFa = breakdowns.shenFa.finalTotal
  const genGu = breakdowns.genGu.finalTotal
  const neiLi = breakdowns.neiLi.finalTotal
  const zhiJue = breakdowns.zhiJue.finalTotal
  const jingJue = breakdowns.jingJue.finalTotal
  const wuXing = breakdowns.wuXing.finalTotal
  const fuYuan = breakdowns.fuYuan.finalTotal

  const { weaponMasteries, weaponMasteryExtBonus } = resolveWeaponMasteryTotals(byLayer, GLOBAL_WEAPON_MASTERY_CAP)

  const resonance = evaluatePianxiangResonance({
    totals: buckets.pianxiang,
    neiLi,
    mainScrollPrimaryPianxiang: input.mainScrollPrimaryPianxiang ?? null,
    hasSpecialistTalent: input.hasSpecialistTalent ?? false,
  })

  const selfTiLi = clamp((byLayer[0].tiLi ?? 0) + (byLayer[1].tiLi ?? 0) + (byLayer[5].tiLi ?? 0), 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const selfGenGu = clamp((byLayer[0].genGu ?? 0) + (byLayer[1].genGu ?? 0) + (byLayer[5].genGu ?? 0), 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const selfNeiLi = clamp((byLayer[0].neiLi ?? 0) + (byLayer[1].neiLi ?? 0) + (byLayer[5].neiLi ?? 0), 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const smoothBaseHp = computeSmoothBaseHpFromSelfGenGu(selfGenGu)
  const smoothBaseMp = computeSmoothBaseMpFromSelfNeiLi(selfNeiLi)

  const flatHp = sumAllLayers('maxHp', byLayer)
  const flatMp = sumAllLayers('maxMp', byLayer)
  const hpCurve = Math.floor(1.0463 * Math.pow(Math.max(0, genGu), 2.1747) * 0.1)
  const mpCurve = Math.floor(7.3109 * Math.pow(Math.max(0, neiLi), 1.2712) * 0.1)
  const maxHp = Math.max(1, Math.round((smoothBaseHp + hpCurve + flatHp) * (1 + (pctTotals.maxHpPct ?? 0))))
  const maxMp = Math.max(1, Math.round((smoothBaseMp + mpCurve + flatMp) * (1 + (pctTotals.maxMpPct ?? 0))))

  const neiDefenceMultiplier = computeNeiDefenceMultiplier(genGu, pctTotals.neiDefenceAddRate ?? 0)
  const mpCostReductionRate = clamp(pctTotals.mpCostReductionRate ?? 0, 0, 0.5)
  const mountBonus = Math.max(0, input.mountMoveSpeedBonus ?? 0)
  const moveSpeedMultiplier = Math.max(
    0.4,
    1.0 +
      clamp(shenFa / 600, 0, 0.35) +
      clamp((pctTotals.moveSpeedMultiplier ?? 0) + (pctTotals.moveSpeedBonusPct ?? 0), -0.5, 0.6),
  )
  const maxAttackSpeed = buckets.attackSpeedCap200 ? ATTACK_SPEED_TAIXUAN_MAX : ATTACK_SPEED_DEFAULT_MAX
  const rawAttackSpeed = 1.0 + shenFa * SHEN_FA_ATTACK_SPEED_PER_POINT + (pctTotals.attackSpeedPct ?? 0)
  const attackSpeed = Number(clamp(rawAttackSpeed, ATTACK_SPEED_MIN, maxAttackSpeed).toFixed(4))
  const qingGong = shenFa * 2 + sumAllLayers('qingGong', byLayer)

  const accuracy = Math.max(0.1, 1.0 + (pctTotals.accuracy ?? 0))
  const critRate = combineIndependentProbabilities([
    0.05,
    computeAwarenessBonusRate(zhiJue),
    resonance.critRateBonus,
    ...buckets.critProbSources,
  ])
  const dodgeRate = combineIndependentProbabilities([
    0.05,
    computeAwarenessBonusRate(jingJue),
    ...buckets.dodgeProbSources,
  ])

  const derived = buildDerivedCombatStats(pctTotals, byLayer, resonance, jingJue, wuXing, fuYuan)
  const effectiveWeaponWeiLi =
    buckets.hasBachThuThaiHuyen && buckets.isUnarmedOrQuyen
      ? Math.max(derived.weaponWeiLi, computeSmoothDivineUnarmedWeiLi(weaponMasteries.quyen, selfTiLi, selfNeiLi))
      : derived.weaponWeiLi
  const critDamageBonusPct = Number(
    clamp(
      (pctTotals.critDamageBonusPct ?? 0) +
        (buckets.hasBachThuThaiHuyen && !buckets.isUnarmedOrQuyen ? 0.2 : 0),
      0,
      1.5,
    ).toFixed(4),
  )

  return {
    realmId: input.realmId,
    realmBudget: budget,
    tiLi,
    shenFa,
    genGu,
    neiLi,
    zhiJue,
    jingJue,
    wuXing,
    fuYuan,
    weaponMasteries,
    weaponMasteryExtBonus,
    pianxiang: { ...buckets.pianxiang },
    pianxiangResists: { ...buckets.pianxiang },
    pianxiangResonance: resonance,
    mainPianxiang: resonance.mainPianxiang,
    maxHp,
    maxMp,
    neiDefenceMultiplier,
    mpCostReductionRate,
    moveSpeedMultiplier,
    attackSpeed,
    maxAttackSpeed,
    qingGong,
    accuracy,
    critRate,
    critDamageBonusPct,
    dodgeRate,
    ...derived,
    outOfCombatMoveSpeed: clamp(derived.outOfCombatMoveSpeed + mountBonus, 0, 0.5),
    weaponWeiLi: effectiveWeaponWeiLi,
    multiHitIcdSec: buckets.multiHitIcdHalf ? 0.75 : 1.5,
    hasHeavyCritSource: buckets.hasHeavyCritSource,
    exchangePianxiangEnabled: buckets.exchangePianxiangEnabled,
    debuffImmune: buckets.debuffImmune,
    coldPoisonSlowImmune: buckets.coldPoisonSlowImmune || buckets.debuffImmune,
    hasBachThuThaiHuyen: buckets.hasBachThuThaiHuyen,
    maxBattleStamina: Math.max(20, Math.round(80 + sumAllLayers('battleStaminaMaxBonus', byLayer))),
    battleStaminaRegenPerSec: Math.max(1, Number((10 + sumAllLayers('battleStaminaRegenBonus', byLayer)).toFixed(2))),
    autoAttackStaminaCost: Math.max(1, Math.round(6 + sumAllLayers('autoAttackStaminaCostDelta', byLayer))),
    parryStaminaCost: Math.max(1, Math.round(18 + sumAllLayers('parryStaminaCostDelta', byLayer))),
    breakdowns,
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}
