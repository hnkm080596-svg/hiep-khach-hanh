// Canonical self-cultivated base stat aggregator (L0 + L1 + L5 ONLY; zero Layer-2 Equipment),
// smooth organic growth curves, Equipment 2B self-stat gates, and monotonic Canh Gioi milestone resolver.

import { SHARED_PASSIVES_BY_ID_V3, type SharedPassiveModifierDef } from '../../data/xinfa/sharedPassivesV3'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import {
  buildBodyLayer1Contribution,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  resolveOrganRanks,
  type BodyChaptersV3State,
} from '../body/BodyMeridiansV3'
import type { EquipmentSlotId, EquipmentTierOrigin } from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { getRealmTierIndex, LIVE_REALM_IDS, type RealmId } from '../foundation/realm'
import type { StatContribution } from '../kernel/GameModule'
import { STARTER_XINFA_SCROLL_ID, type XinfaPersistedState } from '../xinfa/XinfaContracts'
import { getMaxSubScrollSlots, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import {
  FLAT_FUYUAN_CAP,
  FLAT_WUXING_CAP,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  WEAPON_MASTERY_KEYS,
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
  type Layer0BaseStats,
  type Layer0WeaponMasteries,
  type WeaponMasteryKey,
} from './CompactRealmCaps'

export interface SelfCultivatedUnitStatsInput {
  readonly layer0BaseStats?: Layer0BaseStats
  readonly layer0WeaponMasteries?: Layer0WeaponMasteries
  readonly activeSectId?: string | null
  readonly totalInsightGained?: number
}

export interface SelfCultivatedBaseStats {
  readonly tiLi: number
  readonly shenFa: number
  readonly genGu: number
  readonly neiLi: number
  readonly zhiJue: number
  readonly jingJue: number
  readonly wuXing: number
  readonly fuYuan: number
  readonly lucCanSum: number
  readonly weaponMasteries: Readonly<Record<WeaponMasteryKey, number>>
  readonly highestWeaponMastery: number
}

export type EquipmentRequiredStatKey = 'tiLi' | 'shenFa' | 'genGu' | 'neiLi'

export interface EquipmentStatRequirementResult {
  readonly met: boolean
  readonly statKey: EquipmentRequiredStatKey | null
  readonly requiredValue: number
  readonly currentValue: number
  readonly isMasterwork: boolean
}

export type WuxiaBuildFocus = 'balanced' | 'martial' | 'internal' | 'body'

export interface AutomaticRealmProgressInfo {
  readonly resolvedRealmId: RealmId
  readonly attainmentScore: number
  readonly buildFocus: WuxiaBuildFocus
  readonly achievedMilestones: readonly RealmId[]
  readonly selfStats: SelfCultivatedBaseStats
}

const STANDARD_TIER_STAT_THRESHOLDS: readonly number[] = [0, 30, 60, 90]
const MASTERWORK_TIER_STAT_THRESHOLDS: readonly number[] = [0, 35, 70, 105]

const AUTO_REALM_SCORE_THRESHOLDS: readonly { readonly realmId: RealmId; readonly minScore: number }[] = [
  { realmId: 'postnatal', minScore: 0 },
  { realmId: 'innate', minScore: 260 },
  { realmId: 'grandmaster', minScore: 850 },
  { realmId: 'great_grandmaster', minScore: 1200 },
]

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min
  return Math.max(min, Math.min(max, val))
}

function addContributionToMaps(
  contrib: StatContribution,
  flatStats: Record<string, number>,
  masteries: Record<WeaponMasteryKey, number>,
): void {
  if (!contrib.flatStats) return
  for (const [k, raw] of Object.entries(contrib.flatStats)) {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) continue
    if ((WEAPON_MASTERY_KEYS as readonly string[]).includes(k)) {
      const mKey = k as WeaponMasteryKey
      masteries[mKey] = masteries[mKey] + raw
    } else {
      flatStats[k] = (flatStats[k] ?? 0) + raw
    }
  }
}

function sumPersistentStats(
  l0: Layer0BaseStats,
  l0Masteries: Layer0WeaponMasteries,
  bodyContrib: StatContribution | null,
  xinfaContribs: readonly StatContribution[],
): SelfCultivatedBaseStats {
  const flats: Record<string, number> = {
    tiLi: l0.tiLi,
    shenFa: l0.shenFa,
    genGu: l0.genGu,
    neiLi: l0.neiLi,
    zhiJue: l0.zhiJue,
    jingJue: l0.jingJue,
    wuXing: l0.wuXing,
    fuYuan: l0.fuYuan,
  }
  const masteries: Record<WeaponMasteryKey, number> = {
    kiem: l0Masteries.kiem,
    dao: l0Masteries.dao,
    con: l0Masteries.con,
    quyen: l0Masteries.quyen,
    amkhi: l0Masteries.amkhi,
    amluat: l0Masteries.amluat,
  }
  if (bodyContrib) {
    addContributionToMaps(bodyContrib, flats, masteries)
  }
  for (const c of xinfaContribs) {
    if (c.layer === 1 || c.layer === 5) {
      addContributionToMaps(c, flats, masteries)
    }
  }
  const tiLi = clamp(flats.tiLi ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const shenFa = clamp(flats.shenFa ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const genGu = clamp(flats.genGu ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const neiLi = clamp(flats.neiLi ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const zhiJue = clamp(flats.zhiJue ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const jingJue = clamp(flats.jingJue ?? 0, 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  const wuXing = clamp(flats.wuXing ?? 0, 0, FLAT_WUXING_CAP)
  const fuYuan = clamp(flats.fuYuan ?? 0, 0, FLAT_FUYUAN_CAP)
  let highestWeaponMastery = 0
  for (const k of WEAPON_MASTERY_KEYS) {
    masteries[k] = clamp(masteries[k], 0, GLOBAL_WEAPON_MASTERY_CAP)
    if (masteries[k] > highestWeaponMastery) highestWeaponMastery = masteries[k]
  }
  return {
    tiLi,
    shenFa,
    genGu,
    neiLi,
    zhiJue,
    jingJue,
    wuXing,
    fuYuan,
    lucCanSum: tiLi + shenFa + genGu + neiLi + zhiJue + jingJue,
    weaponMasteries: masteries,
    highestWeaponMastery,
  }
}

export function computeSelfCultivatedBaseStats(
  unitStats?: SelfCultivatedUnitStatsInput | null,
  bodyState?: BodyChaptersV3State | null,
  xinfaState?: XinfaPersistedState | null,
  sharedPassivesMap: ReadonlyMap<string, SharedPassiveModifierDef> = SHARED_PASSIVES_BY_ID_V3,
): SelfCultivatedBaseStats {
  const l0 = unitStats?.layer0BaseStats ?? createInitialLayer0BaseStats()
  const l0Masteries = unitStats?.layer0WeaponMasteries ?? createInitialWeaponMasteries()
  const bodyContrib = bodyState ? buildBodyLayer1Contribution(bodyState) : null
  if (!xinfaState) {
    return sumPersistentStats(l0, l0Masteries, bodyContrib, [])
  }
  let neiLiGuess = clamp(l0.neiLi + (bodyContrib?.flatStats?.neiLi ?? 0), 0, GLOBAL_LUC_CAN_TOTAL_CAP)
  let result = sumPersistentStats(l0, l0Masteries, bodyContrib, [])
  for (let pass = 0; pass < 3; pass += 1) {
    const prevSlots = getMaxSubScrollSlots(neiLiGuess)
    const deck = resolveXinfaDeckEffects({
      state: xinfaState,
      selfCultivatedNeiLi: neiLiGuess,
      activeSectId: unitStats?.activeSectId ?? null,
      sharedPassivesMap,
    })
    result = sumPersistentStats(l0, l0Masteries, bodyContrib, deck.contributions)
    const nextSlots = getMaxSubScrollSlots(result.neiLi)
    if (nextSlots <= prevSlots && Math.abs(result.neiLi - neiLiGuess) <= 1e-6) {
      break
    }
    neiLiGuess = result.neiLi
  }
  return result
}

export function computeSmoothBaseHpFromSelfGenGu(selfGenGu: number): number {
  const delta = Math.max(0, (Number.isFinite(selfGenGu) ? selfGenGu : 0) - 20)
  return Math.round(600 + 0.057 * delta * delta)
}

export function computeSmoothBaseMpFromSelfNeiLi(selfNeiLi: number): number {
  const delta = Math.max(0, (Number.isFinite(selfNeiLi) ? selfNeiLi : 0) - 25)
  return Math.round(120 + 0.0056 * delta * delta)
}

export function computeSmoothBareHandWeaponWeiLi(
  quyenMastery: number,
  selfTiLi: number,
  selfNeiLi: number,
): number {
  const q = Math.max(0, Number.isFinite(quyenMastery) ? quyenMastery : 0)
  const body = Math.max(0, (Number.isFinite(selfTiLi) ? selfTiLi : 0) + (Number.isFinite(selfNeiLi) ? selfNeiLi : 0))
  return Math.round(52 + q * 1.45 + body * 0.4)
}

export function computeSmoothDivineUnarmedWeiLi(
  quyenMastery: number,
  selfTiLi: number,
  selfNeiLi: number,
): number {
  const q = Math.max(0, Number.isFinite(quyenMastery) ? quyenMastery : 0)
  const body = Math.max(0, (Number.isFinite(selfTiLi) ? selfTiLi : 0) + (Number.isFinite(selfNeiLi) ? selfNeiLi : 0))
  return Math.round(150 + q * 3.5 + body * 0.9)
}

function inferRequiredWeaponStatFromKey(rawType: string | undefined, templateId?: string): EquipmentRequiredStatKey {
  const key = (rawType ?? '').toLowerCase()
  if (key === 'sword' || key === 'kiem' || key === 'hidden_weapon' || key === 'dual_dagger' || key === 'amkhi') {
    return 'shenFa'
  }
  if (key === 'instrument' || key === 'hidden_flute' || key === 'amluat') {
    return 'neiLi'
  }
  if (key === 'saber' || key === 'dao' || key === 'spear_staff' || key === 'con' || key === 'fist' || key === 'quyen') {
    return 'tiLi'
  }
  const tpl = (templateId ?? '').toLowerCase()
  if (tpl.includes('kiem') || tpl.includes('jian') || tpl.includes('sword') || tpl.includes('amkhi') || tpl.includes('cham') || tpl.includes('tieu_')) {
    return 'shenFa'
  }
  if (tpl.includes('amluat') || tpl.includes('cam') || tpl.includes('sao') || tpl.includes('flute') || tpl.includes('dich')) {
    return 'neiLi'
  }
  return 'tiLi'
}

function resolveEquipmentRequiredStatKey(item: {
  readonly slotId: EquipmentSlotId
  readonly weaponType?: WeaponQualificationKey | WeaponMasteryKey | string
  readonly templateId?: string
}): EquipmentRequiredStatKey | null {
  if (item.slotId === 'mount') return null
  if (item.slotId === 'helmet' || item.slotId === 'armor') return 'genGu'
  if (item.slotId === 'boots') return 'shenFa'
  if (item.slotId === 'ring' || item.slotId === 'necklace') return 'neiLi'
  return inferRequiredWeaponStatFromKey(item.weaponType, item.templateId)
}

export function evaluateEquipmentStatRequirement(
  item: {
    readonly slotId: EquipmentSlotId
    readonly weaponType?: WeaponQualificationKey | WeaponMasteryKey | string
    readonly templateId?: string
    readonly tierIndex: number
    readonly blueprintPassiveId?: string
    readonly tierOrigin?: EquipmentTierOrigin
  },
  selfStats: SelfCultivatedBaseStats,
): EquipmentStatRequirementResult {
  const tierIdx = Number.isFinite(item.tierIndex) ? Math.max(0, Math.trunc(item.tierIndex)) : 0
  const isMasterwork = Boolean(item.blueprintPassiveId) || item.tierOrigin === 'masterwork_blueprint'
  if (tierIdx <= 0 || item.slotId === 'mount') {
    return { met: true, statKey: null, requiredValue: 0, currentValue: 0, isMasterwork }
  }
  const statKey = resolveEquipmentRequiredStatKey(item)
  if (!statKey) {
    return { met: true, statKey: null, requiredValue: 0, currentValue: 0, isMasterwork }
  }
  const clampedIdx = Math.min(3, tierIdx)
  const table = isMasterwork ? MASTERWORK_TIER_STAT_THRESHOLDS : STANDARD_TIER_STAT_THRESHOLDS
  const requiredValue = table[clampedIdx] ?? table[table.length - 1]!
  const currentValue = Math.floor(selfStats[statKey] + 1e-6)
  return {
    met: currentValue >= requiredValue,
    statKey,
    requiredValue,
    currentValue,
    isMasterwork,
  }
}

const LUC_CAN_DEPTH_RANK_WEIGHTS = [1.35, 1.0, 0.72, 0.36, 0.18, 0.1] as const
const MERIDIAN_RANK_DEPTH_SCORES = [0, 3.2, 9.5, 21, 40] as const
const ORGAN_RANK_DEPTH_SCORES = [0, 3.2, 10.5, 25, 40, 56, 74, 94, 116, 140] as const
const XINFA_REALM_TIER_WEIGHTS = [0, 0.5, 1.0, 2.2, 4.0, 6.5] as const
const STARTER_XINFA_REALM_WEIGHT = 0.30
const HEART_PAID_LEVEL_POINTS = 6.0
const MARTIAL_PAID_LEVEL_POINTS = 2.0

function computeLucCanDepthScore(selfStats: SelfCultivatedBaseStats): number {
  const sorted = [
    selfStats.tiLi,
    selfStats.shenFa,
    selfStats.genGu,
    selfStats.neiLi,
    selfStats.zhiJue,
    selfStats.jingJue,
  ].sort((a, b) => b - a)
  let total = 0
  for (let i = 0; i < sorted.length; i += 1) {
    const val = Math.max(0, sorted[i] ?? 0)
    const weight = LUC_CAN_DEPTH_RANK_WEIGHTS[i] ?? 0.1
    total += Math.pow(val, 1.38) * 0.24 * weight
  }
  return total
}

function scoreBodyStepSequence(steps: number, bounds: readonly number[], weights: readonly number[]): number {
  let total = 0
  const count = Math.max(0, Math.trunc(steps))
  for (let step = 1; step <= count; step += 1) {
    let weight = weights[weights.length - 1] ?? 1
    for (let i = 0; i < bounds.length; i += 1) {
      if (step <= bounds[i]!) {
        weight = weights[i] ?? weight
        break
      }
    }
    total += weight
  }
  return total
}

function clampBodyStep(raw: number | undefined, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0
  return Math.min(max, Math.max(0, Math.trunc(raw)))
}

function computeBodyDepthScore(bodyState?: BodyChaptersV3State | null): number {
  if (!bodyState) return 0
  const toiCotScore = scoreBodyStepSequence(
    clampBodyStep(bodyState.toiCotLevel, MAX_TOI_COT_LEVEL),
    [6, 12, 18, 24],
    [2.2, 4.8, 8.5, 13.5],
  )
  let meridianScore = 0
  for (const id of MERIDIAN_IDS) {
    const rank = clampBodyStep(bodyState.meridianRanks?.[id], MAX_MERIDIAN_RANK)
    meridianScore += MERIDIAN_RANK_DEPTH_SCORES[rank] ?? 0
    const sub = clampBodyStep(bodyState.meridianSubNodes?.[id], 4)
    if (sub > 0 && rank < 4) {
      meridianScore += sub * 0.45 * (rank + 1)
    }
  }
  const cuuChuyenScore = scoreBodyStepSequence(
    clampBodyStep(bodyState.cuuChuyenStep, MAX_CUU_CHUYEN_STEPS),
    [9, 18, 27, 36],
    [1.5, 3.5, 6.8, 11.5],
  )
  const organs = resolveOrganRanks(bodyState)
  let organScore = 0
  for (const rawRank of Object.values(organs)) {
    const rank = clampBodyStep(rawRank, MAX_ORGAN_RANK)
    organScore += ORGAN_RANK_DEPTH_SCORES[rank] ?? 0
  }
  const honNguyenScore = clampBodyStep(bodyState.kimCangLevel, MAX_HON_NGUYEN_STEPS) * 4.5
  return (toiCotScore + meridianScore + cuuChuyenScore + organScore + honNguyenScore) * 0.32
}

function isBodyRankComplete(bodyState: BodyChaptersV3State | null | undefined, requiredRank: 1 | 2 | 3): boolean {
  if (!bodyState) return false
  if (bodyState.toiCotLevel < MAX_TOI_COT_LEVEL) return false
  if (!MERIDIAN_IDS.every((id) => (bodyState.meridianRanks?.[id] ?? 0) >= requiredRank)) return false
  if (requiredRank >= 2 && clampBodyStep(bodyState.cuuChuyenStep, MAX_CUU_CHUYEN_STEPS) < 9) return false
  if (requiredRank >= 3) {
    if (clampBodyStep(bodyState.cuuChuyenStep, MAX_CUU_CHUYEN_STEPS) < 18) return false
    const organs = resolveOrganRanks(bodyState)
    if (!Object.values(organs).every((r) => clampBodyStep(r, MAX_ORGAN_RANK) >= 3)) return false
  }
  return true
}

function countPaidScrollLevels(scrollId: string, nodeLevels: Readonly<Record<string, number>>): number {
  const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)
  const freeRootNodeId = scroll?.nodes.find((n) => n.isRoot && n.insightCostPerLevel === 0)?.nodeId
  let paid = 0
  for (const [nodeId, rawLv] of Object.entries(nodeLevels)) {
    if (!Number.isFinite(rawLv) || rawLv <= 0) continue
    const lv = Math.trunc(rawLv)
    paid += nodeId === freeRootNodeId ? Math.max(0, lv - 1) : lv
  }
  return paid
}

function computeXinfaDagBreakdown(
  xinfaState?: XinfaPersistedState | null,
  maxSubScrollSlots = 3,
): {
  readonly heartScore: number
  readonly martialManualScore: number
  readonly totalScore: number
} {
  if (!xinfaState?.scrollGraphsById) return { heartScore: 0, martialManualScore: 0, totalScore: 0 }
  const mainId = xinfaState.xinfaDeck?.mainScrollId ?? null
  const activeSubs = (xinfaState.xinfaDeck?.subScrollIds ?? []).slice(0, Math.max(0, maxSubScrollSlots))
  const subSet = new Set(activeSubs)
  let heartScore = 0
  const martialValues: number[] = []
  for (const [scrollId, graph] of Object.entries(xinfaState.scrollGraphsById)) {
    const paidLevels = countPaidScrollLevels(scrollId, graph.nodeLevels ?? {})
    if (paidLevels <= 0) continue
    const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)
    const tierWeight =
      scrollId === STARTER_XINFA_SCROLL_ID
        ? STARTER_XINFA_REALM_WEIGHT
        : XINFA_REALM_TIER_WEIGHTS[Math.min(5, Math.max(1, Math.trunc(scroll?.tier ?? 1)))] ?? 1.0
    if (scroll?.manualCategory === 'martial_skill') {
      martialValues.push(paidLevels * tierWeight * MARTIAL_PAID_LEVEL_POINTS)
    } else {
      const slotWeight = mainId === scrollId ? 1.0 : subSet.has(scrollId) ? 0.6 : 0.2
      heartScore += paidLevels * tierWeight * HEART_PAID_LEVEL_POINTS * slotWeight
    }
  }
  martialValues.sort((a, b) => b - a)
  let martialManualScore = 0
  for (let i = 0; i < martialValues.length; i += 1) {
    const weight = i < 4 ? 1.0 : 0.15 * Math.pow(0.5, i - 4)
    martialManualScore += (martialValues[i] ?? 0) * weight
  }
  return {
    heartScore,
    martialManualScore,
    totalScore: heartScore + martialManualScore,
  }
}

function determineBuildFocus(
  selfStats: SelfCultivatedBaseStats,
  bodyScore: number,
  heartScore: number,
  martialManualScore: number,
  masteryScore: number,
): WuxiaBuildFocus {
  const primaryMartialStat = Math.max(selfStats.tiLi, selfStats.shenFa)
  const secondaryMartialStat = Math.min(selfStats.tiLi, selfStats.shenFa)
  const martialAxis =
    masteryScore + martialManualScore * 1.22 + primaryMartialStat * 1.45 + secondaryMartialStat * 0.55
  const internalAxis = heartScore * 0.85 + selfStats.neiLi * 2.25
  const bodyAxis = bodyScore * 1.3 + selfStats.genGu * 2.25
  const maxAxis = Math.max(martialAxis, internalAxis, bodyAxis)
  if (maxAxis <= 40) return 'balanced'
  const avg = (martialAxis + internalAxis + bodyAxis) / 3
  if (maxAxis < avg * 1.24) return 'balanced'
  if (bodyAxis >= martialAxis && bodyAxis >= internalAxis) return 'body'
  if (internalAxis >= martialAxis && internalAxis >= bodyAxis) return 'internal'
  return 'martial'
}

function meetsRealmDepthFloor(
  realmId: RealmId,
  selfStats: SelfCultivatedBaseStats,
  bodyState?: BodyChaptersV3State | null,
  unitStats?: SelfCultivatedUnitStatsInput | null,
  xinfaState?: XinfaPersistedState | null,
): boolean {
  if (realmId === 'postnatal') return true
  const maxLucCan = Math.max(
    selfStats.tiLi,
    selfStats.shenFa,
    selfStats.genGu,
    selfStats.neiLi,
    selfStats.zhiJue,
    selfStats.jingJue,
  )
  if (realmId === 'innate') {
    return maxLucCan >= 30 || selfStats.highestWeaponMastery >= 55 || isBodyRankComplete(bodyState, 1)
  }
  if (realmId === 'grandmaster') {
    return maxLucCan >= 75 || selfStats.highestWeaponMastery >= 110 || isBodyRankComplete(bodyState, 2)
  }
  if (realmId === 'great_grandmaster') {
    const rawMastery = Math.max(0, ...Object.values(unitStats?.layer0WeaponMasteries ?? {}))
    const mainId = xinfaState?.xinfaDeck.mainScrollId
    const main = mainId ? XINFA_SCROLLS_BY_ID.get(mainId) : undefined
    const graph = mainId ? xinfaState?.scrollGraphsById[mainId] : undefined
    const root = main?.nodes.find(n => n.isRoot)
    const deepHeart = Boolean(main && main.tier >= 4 && root && (graph?.nodeLevels[root.nodeId] ?? 0) >= 4 && countPaidScrollLevels(main.scrollId, graph?.nodeLevels ?? {}) >= 15 && selfStats.neiLi >= 90)
    return maxLucCan >= 135 || (rawMastery >= 200 && Math.max(selfStats.tiLi, selfStats.shenFa, selfStats.neiLi) >= 55) || deepHeart || isBodyRankComplete(bodyState, 3)
  }
  return false
}

export function evaluateAutomaticRealmProgress(
  unitStats?: SelfCultivatedUnitStatsInput | null,
  bodyState?: BodyChaptersV3State | null,
  xinfaState?: XinfaPersistedState | null,
  prevRealmId: RealmId = 'postnatal',
  sharedPassivesMap: ReadonlyMap<string, SharedPassiveModifierDef> = SHARED_PASSIVES_BY_ID_V3,
): AutomaticRealmProgressInfo {
  const selfStats = computeSelfCultivatedBaseStats(unitStats, bodyState, xinfaState, sharedPassivesMap)
  const nonBodyStats = computeSelfCultivatedBaseStats(unitStats, null, xinfaState, sharedPassivesMap)
  const lucCanScore = computeLucCanDepthScore(nonBodyStats)
  const bodyScore = computeBodyDepthScore(bodyState)
  const xinfaBreakdown = computeXinfaDagBreakdown(xinfaState, getMaxSubScrollSlots(selfStats.neiLi))
  const masteryScore = selfStats.highestWeaponMastery * 0.9
  const insightScore = Math.sqrt(Math.max(0, unitStats?.totalInsightGained ?? 0)) * 0.22
  const attainmentScore = Math.round(lucCanScore + bodyScore + xinfaBreakdown.totalScore + masteryScore + insightScore)

  let computedRealm: RealmId = 'postnatal'
  for (const tier of AUTO_REALM_SCORE_THRESHOLDS) {
    if (attainmentScore >= tier.minScore && meetsRealmDepthFloor(tier.realmId, nonBodyStats, bodyState, unitStats, xinfaState)) {
      computedRealm = tier.realmId
    }
  }
  const prevIdx = getRealmTierIndex(prevRealmId)
  const nextIdx = getRealmTierIndex(computedRealm)
  const resolvedRealmId: RealmId = prevIdx >= nextIdx ? prevRealmId : computedRealm
  const resolvedIdx = getRealmTierIndex(resolvedRealmId)
  const achievedMilestones = LIVE_REALM_IDS.filter((r) => getRealmTierIndex(r) <= resolvedIdx)

  return {
    resolvedRealmId,
    attainmentScore,
    buildFocus: determineBuildFocus(
      selfStats,
      bodyScore * 2.5,
      xinfaBreakdown.heartScore,
      xinfaBreakdown.martialManualScore,
      masteryScore,
    ),
    achievedMilestones,
    selfStats,
  }
}

export function resolveAutomaticRealmTitle(
  unitStats?: SelfCultivatedUnitStatsInput | null,
  bodyState?: BodyChaptersV3State | null,
  xinfaState?: XinfaPersistedState | null,
  prevRealmId: RealmId = 'postnatal',
  sharedPassivesMap: ReadonlyMap<string, SharedPassiveModifierDef> = SHARED_PASSIVES_BY_ID_V3,
): RealmId {
  return evaluateAutomaticRealmProgress(unitStats, bodyState, xinfaState, prevRealmId, sharedPassivesMap).resolvedRealmId
}
