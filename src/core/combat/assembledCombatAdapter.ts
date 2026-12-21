// Unified v3.1.1 combat stat and damage adapters replacing legacy StatCalculator in live combat.
// Projects AssembledUnitStats cleanly for players/enemies and routes auxiliary damage through WuxiaDamagePipeline.

import type { CombatContext, CombatEntity, CombatHitOutcome, ElementOrPhysical } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { DEFAULT_FIVE_BASE_STATS, type FiveBaseStats, type ResolvedCombatStats, type StatModifier } from '../contracts/stats'
import { createZeroPianxiang, type PianxiangId } from '../pianxiang/pianxiang'
import { evaluatePianxiangResonance } from '../pianxiang/PianxiangThresholds'
import { asCombatEntityId } from '../foundation/ids'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import { DEFAULT_WORLD_PX_PER_METER, WORLD_25D_GROUND_Y_RATIO, type WorldPoint } from '../foundation/spatial25d'
import type { StatContribution } from '../kernel/GameModule'
import {
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
  FLAT_FUYUAN_CAP,
  FLAT_WUXING_CAP,
  getRealmCompactBudget,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  type Layer0BaseStats,
} from '../stats/CompactRealmCaps'
import { buildZoneRatingScale, computeHyperbolicRate, DEFAULT_RATING_BASE_K } from '../stats/HyperbolicRating'
import {
  assembleUnitStats,
  combineIndependentProbabilities,
  computeAwarenessBonusRate,
  computeNeiDefenceMultiplier,
  type AssembledUnitStats,
  type UnitStatLayerBreakdown,
} from '../stats/UnitStatAssembler'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import { elementToPianxiang, qualificationToWeaponMasteryKey } from './weaponKeyBridge'
import { computeWuxiaBlockChance, resolveWuxiaDamageHit, type WuxiaDamageRolls } from './WuxiaDamagePipeline'

export type AttackFacingRelation = 'front' | 'flank' | 'back'

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min
  return Math.max(min, Math.min(max, v))
}

function clampMin(v: number, min: number): number {
  return Number.isFinite(v) ? Math.max(min, v) : min
}

function sumMod(mods: readonly StatModifier[], stat: StatModifier['stat']): { flat: number; pct: number; mult: number } {
  let flat = 0
  let pct = 0
  let mult = 1
  for (const m of mods) {
    if (m.stat !== stat) continue
    const stacks = m.stacks ?? 1
    if (typeof m.flat === 'number' && Number.isFinite(m.flat)) flat += m.flat * stacks
    if (typeof m.percent === 'number' && Number.isFinite(m.percent)) pct += m.percent * stacks
    if (typeof m.multiplier === 'number' && Number.isFinite(m.multiplier) && m.multiplier >= 0) {
      mult *= Math.pow(m.multiplier, stacks)
    }
  }
  return { flat, pct, mult }
}

function sumModFiltered(
  mods: readonly StatModifier[],
  stat: StatModifier['stat'],
  predicate: (m: StatModifier) => boolean,
): { flat: number; pct: number; mult: number } {
  return sumMod(mods.filter(predicate), stat)
}

export function resolveMeterSpaceFacingRelation(
  attackerPos: WorldPoint,
  targetPos: WorldPoint,
  targetAimAngleRad: number,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
): AttackFacingRelation {
  const safePxM = pxPerMeter > 0 && Number.isFinite(pxPerMeter) ? pxPerMeter : DEFAULT_WORLD_PX_PER_METER
  const pyPerM = safePxM * WORLD_25D_GROUND_Y_RATIO
  const dxM = (attackerPos.x - targetPos.x) / safePxM
  const dzM = (attackerPos.y - targetPos.y) / pyPerM
  const distM = Math.hypot(dxM, dzM)
  if (distM <= 1e-4) return 'front'
  const aimFxM = Math.cos(targetAimAngleRad) / safePxM
  const aimFzM = Math.sin(targetAimAngleRad) / pyPerM
  const aimLenM = Math.hypot(aimFxM, aimFzM)
  if (aimLenM <= 1e-4) return 'front'
  const dot = (dxM / distM) * (aimFxM / aimLenM) + (dzM / distM) * (aimFzM / aimLenM)
  if (dot < -0.5) return 'back'
  if (dot <= 0.35) return 'flank'
  return 'front'
}

type LucCanCoreKey = 'tiLi' | 'shenFa' | 'genGu' | 'neiLi' | 'zhiJue' | 'jingJue'

const LUC_CAN_CORE_KEYS: readonly LucCanCoreKey[] = ['tiLi', 'shenFa', 'genGu', 'neiLi', 'zhiJue', 'jingJue']
const LUC_CAN_TAG_PREFIX = 'luc_can_'
const LUC_CAN_LEGACY_STAT_MAP: Readonly<Partial<Record<StatModifier['stat'], LucCanCoreKey>>> = {
  strength: 'tiLi',
  dexterity: 'shenFa',
  vitality: 'genGu',
  attunement: 'neiLi',
  intelligence: 'neiLi',
}

export function resolveLucCanKeyFromModifier(m: StatModifier): LucCanCoreKey | null {
  if (m.tag?.startsWith(LUC_CAN_TAG_PREFIX)) {
    const key = m.tag.slice(LUC_CAN_TAG_PREFIX.length) as LucCanCoreKey
    if (LUC_CAN_CORE_KEYS.includes(key)) return key
  }
  if ((LUC_CAN_CORE_KEYS as readonly string[]).includes(m.stat)) return m.stat as LucCanCoreKey
  return LUC_CAN_LEGACY_STAT_MAP[m.stat] ?? null
}

function sumNonLucCanMod(mods: readonly StatModifier[], stat: StatModifier['stat']): { flat: number; pct: number; mult: number } {
  return sumModFiltered(mods, stat, (m) => resolveLucCanKeyFromModifier(m) === null)
}

function hpCurveValue(genGu: number): number {
  return Math.floor(1.0463 * Math.pow(Math.max(0, genGu), 2.1747) * 0.1)
}

function mpCurveValue(neiLi: number): number {
  return Math.floor(7.3109 * Math.pow(Math.max(0, neiLi), 1.2712) * 0.1)
}

function swapAwarenessProb(currentProb: number, prevStat: number, nextStat: number): number {
  const prevRate = computeAwarenessBonusRate(prevStat)
  const nextRate = computeAwarenessBonusRate(nextStat)
  const withoutPrev = prevRate >= 1 ? currentProb : 1 - clamp((1 - currentProb) / Math.max(0.01, 1 - prevRate), 0, 1)
  return combineIndependentProbabilities([withoutPrev, nextRate])
}

interface LucCanProjection {
  readonly tiLi: number
  readonly shenFa: number
  readonly genGu: number
  readonly neiLi: number
  readonly zhiJue: number
  readonly jingJue: number
  readonly hpCurveDelta: number
  readonly mpCurveDelta: number
  readonly genGuRatio: number
  readonly shenFaAsDelta: number
  readonly shenFaMoveDelta: number
  readonly qingGongDelta: number
  readonly baseCritRate: number
  readonly baseDodgeRate: number
  readonly jingJueCritAvoidDelta: number
  readonly breakdowns: AssembledUnitStats['breakdowns']
}

interface LucCanModTotals {
  readonly flat: Record<LucCanCoreKey, number>
  readonly pct: Record<LucCanCoreKey, number>
  readonly mult: Record<LucCanCoreKey, number>
}

function zeroLucCanRecord(initVal: number): Record<LucCanCoreKey, number> {
  return { tiLi: initVal, shenFa: initVal, genGu: initVal, neiLi: initVal, zhiJue: initVal, jingJue: initVal }
}

function collectLucCanModTotals(modifiers: readonly StatModifier[]): LucCanModTotals {
  const flat = zeroLucCanRecord(0)
  const pct = zeroLucCanRecord(0)
  const mult = zeroLucCanRecord(1)
  for (const m of modifiers) {
    const key = resolveLucCanKeyFromModifier(m)
    if (!key) continue
    const s = m.stacks ?? 1
    if (typeof m.flat === 'number' && Number.isFinite(m.flat)) flat[key] += m.flat * s
    if (typeof m.percent === 'number' && Number.isFinite(m.percent)) pct[key] += m.percent * s
    if (typeof m.multiplier === 'number' && Number.isFinite(m.multiplier) && m.multiplier >= 0) mult[key] *= Math.pow(m.multiplier, s)
  }
  return { flat, pct, mult }
}

function resolveLucCanProjection(assembled: AssembledUnitStats, modifiers: readonly StatModifier[]): LucCanProjection {
  const { flat, pct, mult } = collectLucCanModTotals(modifiers)
  const next = {} as Record<LucCanCoreKey, number>
  const breakdowns = { ...assembled.breakdowns } as Record<keyof AssembledUnitStats['breakdowns'], UnitStatLayerBreakdown>
  for (const k of LUC_CAN_CORE_KEYS) {
    const base = assembled[k]
    const touched = flat[k] !== 0 || pct[k] !== 0 || mult[k] !== 1
    next[k] = touched ? Math.max(0, Math.round((base + flat[k]) * Math.max(0, 1 + pct[k]) * mult[k])) : base
    const delta = next[k] - base
    if (delta !== 0 && breakdowns[k]) {
      breakdowns[k] = { ...breakdowns[k], inCombatBonus: breakdowns[k].inCombatBonus + delta, finalTotal: next[k] }
    }
  }
  const baseGenGuMult = computeNeiDefenceMultiplier(assembled.genGu, 0)
  const nextGenGuMult = next.genGu === assembled.genGu ? baseGenGuMult : computeNeiDefenceMultiplier(next.genGu, 0)
  const shenFaDelta = next.shenFa - assembled.shenFa
  return {
    ...next,
    hpCurveDelta: next.genGu === assembled.genGu ? 0 : hpCurveValue(next.genGu) - hpCurveValue(assembled.genGu),
    mpCurveDelta: next.neiLi === assembled.neiLi ? 0 : mpCurveValue(next.neiLi) - mpCurveValue(assembled.neiLi),
    genGuRatio: baseGenGuMult > 1e-6 ? nextGenGuMult / baseGenGuMult : 1,
    shenFaAsDelta: shenFaDelta * 0.0008,
    shenFaMoveDelta: clamp(next.shenFa / 600, 0, 0.35) - clamp(assembled.shenFa / 600, 0, 0.35),
    qingGongDelta: shenFaDelta * 2,
    baseCritRate: next.zhiJue === assembled.zhiJue ? assembled.critRate : swapAwarenessProb(assembled.critRate, assembled.zhiJue, next.zhiJue),
    baseDodgeRate: next.jingJue === assembled.jingJue ? assembled.dodgeRate : swapAwarenessProb(assembled.dodgeRate, assembled.jingJue, next.jingJue),
    jingJueCritAvoidDelta: (next.jingJue - assembled.jingJue) * 0.001,
    breakdowns,
  }
}

const TIMED_MOD_PAIR_MAP: Record<
  string,
  { flatKey?: string; pctKey?: string; flatScale?: number; flatToPctScale?: number; pctScale?: number }
> = {
  might: { flatKey: 'externalDamageFlat', pctKey: 'externalDamageBonusPct', flatScale: 0.5 },
  maxHp: { flatKey: 'maxHp', pctKey: 'maxHpPct' },
  maxMp: { flatKey: 'maxMp', pctKey: 'maxMpPct' },
  defense: { pctKey: 'neiDefenceAddRate', pctScale: 0.5 },
  armorRating: { pctKey: 'neiDefenceAddRate', pctScale: 0.5 },
  blockRating: { flatKey: 'blockRating' },
  guardRating: { flatKey: 'blockRating' },
  breakBlockRating: { flatKey: 'breakBlockRating' },
  speed: { pctKey: 'attackSpeedPct', flatToPctScale: 0.01 },
  critRating: { pctKey: 'critRate', flatToPctScale: 0.0005 },
  criticalRate: { pctKey: 'critRate', flatToPctScale: 1 },
  criticalDamage: { pctKey: 'critDamageBonusPct', flatToPctScale: 1 },
  criticalAvoidance: { pctKey: 'criticalAvoidance', flatToPctScale: 1 },
  accuracyRating: { pctKey: 'accuracy', flatToPctScale: 0.002 },
  multiHitRate: { pctKey: 'multiHitRate', flatToPctScale: 1 },
  counterRate: { pctKey: 'counterRate', flatToPctScale: 1 },
  externalDamageFlat: { flatKey: 'externalDamageFlat', pctKey: 'externalDamageBonusPct' },
  internalPower: { pctKey: 'internalDamageBonusPct' },
  evasionRating: { pctKey: 'dodgeRate', flatToPctScale: 0.001 },
  neiResistanceIgnorePct: { pctKey: 'neiResistanceIgnorePct', flatToPctScale: 1 },
  chanceToIgnoreResistance: { pctKey: 'armorPenRate', flatToPctScale: 1 },
  healingEffectivenessPercent: { pctKey: 'healingEffectiveness', flatToPctScale: 1 },
  leechPercent: { pctKey: 'leechRate', flatToPctScale: 1 },
  regenMpTurnPct: { pctKey: 'regenMpTurnPct', flatToPctScale: 1 },
  hpRegenPerSecond: { flatKey: 'flatHpRegenPerTick', flatScale: 2 },
  mpRegenPerSecond: { flatKey: 'flatMpRegenPerTick', flatScale: 2 },
  skillDamagePercent: { pctKey: 'allDamageBonusPct', flatToPctScale: 1 },
  finalDamagePercent: { pctKey: 'allDamageBonusPct', flatToPctScale: 1 },
  finalDamageReductionPercent: { pctKey: 'damageTakenReductionPct', flatToPctScale: 1 },
}

function applyFallbackTimedModifier(
  m: StatModifier,
  addFlat: (k: string, v: number) => void,
  addPct: (k: string, v: number) => void,
): void {
  const s = m.stacks ?? 1
  const lucCanKey = resolveLucCanKeyFromModifier(m)
  if (lucCanKey) {
    if (m.flat) addFlat(lucCanKey, m.flat * s)
    return
  }
  if (m.stat === 'moveSpeedMultiplier') {
    const multPct = m.multiplier !== undefined && m.multiplier < 1 ? (m.multiplier - 1) * s : 0
    const total = (m.percent ?? 0) * s + multPct
    if (total !== 0) addPct('moveSpeedMultiplier', total)
    return
  }
  if (m.stat === 'cooldownReductionPercent' && m.id.includes('mpCostReductionRate')) {
    const total = ((m.flat ?? 0) + (m.percent ?? 0)) * s
    if (total !== 0) addPct('mpCostReductionRate', total)
    return
  }
  const pair = TIMED_MOD_PAIR_MAP[m.stat]
  if (!pair) return
  if (pair.flatKey && m.flat) addFlat(pair.flatKey, m.flat * (pair.flatScale ?? 1) * s)
  if (!pair.pctKey) return
  const pctDelta = (m.percent ?? 0) * (pair.pctScale ?? 1) * s + (pair.flatToPctScale ? (m.flat ?? 0) * pair.flatToPctScale * s : 0)
  if (pctDelta !== 0) addPct(pair.pctKey, pctDelta)
}

export function buildFallbackPlayerAssembledStats(input: {
  readonly realmId: RealmId
  readonly baseStats: FiveBaseStats
  readonly timedModifiers?: readonly StatModifier[]
}): AssembledUnitStats {
  const layer0: Layer0BaseStats = {
    tiLi: clamp(input.baseStats.strength, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    shenFa: clamp(input.baseStats.dexterity, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    genGu: clamp(input.baseStats.vitality, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    neiLi: clamp(input.baseStats.attunement, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    zhiJue: clamp(input.baseStats.dexterity, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    jingJue: clamp(input.baseStats.intelligence, 1, GLOBAL_LUC_CAN_TOTAL_CAP),
    wuXing: clamp(input.baseStats.intelligence, 1, FLAT_WUXING_CAP),
    fuYuan: clamp(input.baseStats.vitality, 1, FLAT_FUYUAN_CAP),
  }
  const extraFlat: Record<string, number> = {}
  const extraPct: Record<string, number> = {}
  const addFlat = (k: string, v: number) => { extraFlat[k] = (extraFlat[k] ?? 0) + v }
  const addPct = (k: string, v: number) => { extraPct[k] = (extraPct[k] ?? 0) + v }
  for (const m of input.timedModifiers ?? []) applyFallbackTimedModifier(m, addFlat, addPct)
  const mods = input.timedModifiers ?? []
  const contributions: StatContribution[] = mods.length > 0 ? [{ sourceId: 'timed_l3', layer: 3, flatStats: extraFlat, pctStats: extraPct }] : []
  return assembleUnitStats({
    realmId: input.realmId,
    layer0BaseStats: layer0,
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    contributions,
  })
}

export function buildResolvedCombatStatsFromAssembled(input: {
  readonly assembled: AssembledUnitStats
  readonly zoneTierIndex: number
  readonly timedModifiers?: readonly StatModifier[]
}): ResolvedCombatStats {
  const { assembled, zoneTierIndex } = input
  const mods = input.timedModifiers ?? []
  const proj = resolveLucCanProjection(assembled, mods)
  const zoneScale = buildZoneRatingScale(zoneTierIndex, DEFAULT_RATING_BASE_K)
  const sum = (stat: StatModifier['stat']) => sumMod(mods, stat)
  const [hpMod, mpMod, spdMod, spdStat, mightMod, defMod] = [sum('maxHp'), sum('maxMp'), sum('moveSpeedMultiplier'), sum('speed'), sum('might'), sum('defense')]
  const cdrMod = sumModFiltered(mods, 'cooldownReductionPercent', (m) => !m.id.includes('mpCostReductionRate'))
  const [wardMod, dmgOutMod, dmgInMod] = [sum('wardMax'), sum('finalDamagePercent'), sum('finalDamageReductionPercent')]
  const [critMod, critRatingMod, critAvoidMod, critDmgMod] = [sum('criticalRate'), sum('critRating'), sum('criticalAvoidance'), sum('criticalDamage')]
  const [blockMod, blockRatingMod, guardMod, breakBlockMod] = [sum('blockChance'), sum('blockRating'), sum('guardRating'), sum('breakBlockRating')]
  const [multiHitMod, neiResIgnoreMod, counterMod, regenMpMod] = [sum('multiHitRate'), sum('neiResistanceIgnorePct'), sum('counterRate'), sum('regenMpTurnPct')]
  const [extFlatMod, intPowerMod, leechMod, healEffMod] = [sum('externalDamageFlat'), sum('internalPower'), sum('leechPercent'), sum('healingEffectivenessPercent')]
  const [skillDmgMod, armorPenMod, hpRegenMod, mpRegenMod] = [sum('skillDamagePercent'), sum('chanceToIgnoreResistance'), sum('hpRegenPerSecond'), sum('mpRegenPerSecond')]
  const ailmentResMod = sum('ailmentResistPercent')
  const accMod = sumNonLucCanMod(mods, 'accuracyRating')

  const maxHp = Math.max(1, Math.round((assembled.maxHp + proj.hpCurveDelta + hpMod.flat) * Math.max(0.2, 1 + hpMod.pct) * hpMod.mult))
  const maxMp = Math.max(0, Math.round((assembled.maxMp + proj.mpCurveDelta + mpMod.flat) * Math.max(0.2, 1 + mpMod.pct) * mpMod.mult))
  const wardMax = Math.max(
    0,
    Math.min(
      Math.floor(maxHp * 0.6),
      Math.round((maxHp * assembled.startShieldMaxHpRate + wardMod.flat) * Math.max(0.1, 1 + wardMod.pct) * wardMod.mult),
    ),
  )
  const speed = clampMin((100 + (assembled.qingGong + proj.qingGongDelta) * 0.25 + spdStat.flat) * Math.max(0.4, 1 + spdStat.pct) * spdStat.mult, 25)
  const rawAttackSpeedDelta = spdStat.flat * 0.01 + spdStat.pct
  const blockedSlow = (assembled.debuffImmune || assembled.coldPoisonSlowImmune) && rawAttackSpeedDelta < 0
  const maxAs = assembled.maxAttackSpeed ?? 1.8
  const attackSpeed = Number(
    clamp(
      ((assembled.attackSpeed ?? 1.0) + proj.shenFaAsDelta + (blockedSlow ? 0 : rawAttackSpeedDelta)) *
        (blockedSlow && spdStat.mult < 1 ? 1 : spdStat.mult),
      0.6,
      maxAs,
    ).toFixed(4),
  )
  const moveSpeedMultiplier = clamp(
    ((assembled.moveSpeedMultiplier + proj.shenFaMoveDelta) * (1 + spdMod.pct) + spdMod.flat) * spdMod.mult,
    0.25,
    2.5,
  )
  const extBase = 2.3558 * Math.pow(Math.max(1, proj.tiLi), 1.2674) + assembled.weaponWeiLi
  const might = Math.max(
    10,
    Math.round(
      (extBase * (1 + assembled.externalDamageBonusPct + extFlatMod.pct) + assembled.externalDamageFlat + extFlatMod.flat + mightMod.flat) *
        Math.max(0.2, 1 + mightMod.pct) *
        mightMod.mult,
    ),
  )
  const maxPianxiang = Math.max(assembled.pianxiang.yin, assembled.pianxiang.rou, assembled.pianxiang.yang, assembled.pianxiang.gang, assembled.pianxiang.du)
  const pianxiangPower = maxPianxiang > 0 ? 4.7117 * Math.pow(maxPianxiang, 1.2674) : 0
  const neiLiPower = 2.3558 * Math.pow(Math.max(1, proj.neiLi), 1.2674)
  const internalPower = Math.max(
    10,
    Math.round((Math.max(pianxiangPower, neiLiPower) * (1 + assembled.internalDamageBonusPct) + intPowerMod.flat) * Math.max(0.2, 1 + intPowerMod.pct) * intPowerMod.mult),
  )
  const effectiveBlockRating = Math.max(0, assembled.blockRating + guardMod.flat + blockRatingMod.flat)
  const armorRating = clampMin((proj.genGu * 3 + effectiveBlockRating + defMod.flat) * Math.max(0.2, 1 + defMod.pct) * defMod.mult, 0)
  const armorMitigationPercent = clamp(1 - assembled.neiDefenceMultiplier * proj.genGuRatio, 0, 0.75)

  return {
    strength: clamp(proj.tiLi * 5, 10, 14_000), dexterity: clamp(proj.shenFa * 5, 10, 14_000),
    intelligence: clamp(assembled.wuXing * 5, 10, 14_000), attunement: clamp(proj.neiLi * 5, 10, 14_000), vitality: clamp(proj.genGu * 5, 10, 14_000),
    maxHp, maxMp, wardMax, maxEarthArmor: 0,
    hpRegenPerSecond: clampMin((1 + proj.genGu * 0.08) * Math.max(0.2, 1 + hpRegenMod.pct) * hpRegenMod.mult, 0),
    mpRegenPerSecond: clampMin((3 + proj.neiLi * 0.12) * Math.max(0.2, 1 + mpRegenMod.pct) * mpRegenMod.mult, 0),
    speed, attackSpeed, moveSpeedMultiplier, might,
    defense: clampMin((proj.genGu * 2 + defMod.flat) * Math.max(0.2, 1 + defMod.pct) * defMod.mult, 0),
    woodPower: Math.round(assembled.pianxiang.du * 4), firePower: Math.round(assembled.pianxiang.yang * 4),
    earthPower: Math.round(assembled.pianxiang.rou * 4), metalPower: Math.round(assembled.pianxiang.gang * 4),
    waterPower: Math.round(assembled.pianxiang.yin * 4), primordialPower: Math.round(assembled.weaponWeiLi * 0.4),
    woodResistance: Math.round(assembled.pianxiangResists.du), fireResistance: Math.round(assembled.pianxiangResists.yang),
    earthResistance: Math.round(assembled.pianxiangResists.rou), metalResistance: Math.round(assembled.pianxiangResists.gang),
    waterResistance: Math.round(assembled.pianxiangResists.yin),
    woodPenetration: 0, firePenetration: 0, earthPenetration: 0, metalPenetration: 0, waterPenetration: 0,
    accuracyRating: Math.round(proj.zhiJue * 4 + (assembled.accuracy - 1 + accMod.pct) * 120 + accMod.flat),
    evasionRating: Math.round(proj.jingJue * 3 + proj.baseDodgeRate * 250), armorRating,
    critRating: Math.round(proj.zhiJue * 3 + proj.baseCritRate * 200),
    critDamageRating: Math.round(proj.tiLi * 2), critAvoidanceRating: Math.round(proj.jingJue * 3),
    guardRating: Math.round(effectiveBlockRating), ailmentResistRating: Math.round(proj.genGu * 2),
    ailmentPotencyRating: Math.round(assembled.pianxiang.du * 2), armorMitigationPercent,
    criticalRate: clamp(proj.baseCritRate + critMod.flat + critMod.pct + critRatingMod.flat * 0.0005 + critRatingMod.pct, 0, 1),
    criticalDamage: Math.max(1, (assembled.hasHeavyCritSource ? 1.8 : 1.5) + (assembled.critDamageBonusPct ?? 0) + critDmgMod.flat),
    criticalAvoidance: clamp(assembled.criticalAvoidance + proj.jingJueCritAvoidDelta + critAvoidMod.flat + critAvoidMod.pct, 0, 0.5),
    critDamageReductionPercent: clamp(proj.jingJue * 0.0008, 0, 0.45),
    ailmentResistPercent: clamp(proj.genGu * 0.002 + ailmentResMod.flat + ailmentResMod.pct, 0, 0.75), ailmentPotencyPercent: clampMin(assembled.pianxiang.du * 0.004, 0),
    blockChance: clamp(computeWuxiaBlockChance(effectiveBlockRating, 0) + blockMod.flat, 0, 0.85), blockEffectiveness: 0.4,
    enduranceThreshold: Math.round(proj.genGu * 2), endurancePercent: 0.2, manaShieldPercent: 0, wardBreakDamagePercent: 0,
    leechPercent: clamp(assembled.leechRate + leechMod.flat, 0, 0.25),
    healingEffectivenessPercent: clamp(assembled.healingEffectiveness - 1 + healEffMod.flat + healEffMod.pct, -0.9, 3),
    skillDamagePercent: clampMin(assembled.allDamageBonusPct + skillDmgMod.flat + skillDmgMod.pct, 0),
    finalDamagePercent: clamp(dmgOutMod.flat + dmgOutMod.pct, -1, 5),
    finalDamageReductionPercent: clamp(assembled.damageTakenReductionPct + dmgInMod.flat + dmgInMod.pct, -1, 0.75),
    dotResistancePercent: clamp(proj.genGu * 0.0015, -1, 0.75),
    chanceToIgnoreResistance: clamp(assembled.armorPenRate + armorPenMod.flat, 0, 1),
    neiResistanceIgnorePct: clamp(assembled.neiResistanceIgnorePct + neiResIgnoreMod.flat + neiResIgnoreMod.pct, 0, 0.75),
    multiHitRate: clamp(assembled.multiHitRate + multiHitMod.flat + multiHitMod.pct, 0, 0.5),
    breakBlockRating: Math.round(Math.max(0, assembled.breakBlockRating + breakBlockMod.flat)),
    counterRate: clamp(assembled.counterRate + counterMod.flat + counterMod.pct, 0, 0.5),
    regenMpTurnPct: clamp(assembled.regenMpTurnPct + regenMpMod.flat + regenMpMod.pct, 0, 0.2),
    externalDamageFlat: might, internalPower, reactionEffectPercent: 0, cooldownReductionPercent: clamp(cdrMod.flat, 0, 0.6), zoneScale,
  }
}

export function buildUncappedEnemyResolvedStats(input: {
  readonly baseStats: FiveBaseStats
  readonly zoneTierIndex: number
  readonly element?: ElementOrPhysical
  readonly maxHpBonus?: number
  readonly speedOverride?: number
  readonly isElite?: boolean
  readonly isBoss?: boolean
}): ResolvedCombatStats {
  const b = { ...DEFAULT_FIVE_BASE_STATS, ...input.baseStats }
  const zoneScale = buildZoneRatingScale(input.zoneTierIndex, DEFAULT_RATING_BASE_K)
  const hpMult = input.isBoss ? 1.25 : input.isElite ? 1.1 : 1
  const maxHp = Math.max(1, Math.round((100 + b.vitality * 10 + (input.maxHpBonus ?? 0)) * hpMult))
  const maxMp = Math.max(0, Math.round(80 + b.intelligence * 2))
  const armorRating = clampMin(b.strength * 1.0, 0)
  const armorMit = computeHyperbolicRate(armorRating, 0.75, zoneScale.kZone)

  return {
    strength: clamp(b.strength, 10, 14_000),
    dexterity: clamp(b.dexterity, 10, 14_000),
    intelligence: clamp(b.intelligence, 10, 14_000),
    attunement: clamp(b.attunement, 10, 14_000),
    vitality: clamp(b.vitality, 10, 14_000),
    maxHp, maxMp, wardMax: 0, maxEarthArmor: 0,
    hpRegenPerSecond: clampMin(1 + b.vitality * 0.15, 0),
    mpRegenPerSecond: clampMin(3 + b.intelligence * 0.25, 0),
    speed: clampMin(input.speedOverride ?? 100, 10),
    moveSpeedMultiplier: 1.0,
    might: Math.max(10, Math.round(10 + b.strength * 1.2)),
    defense: clampMin(b.strength, 0),
    woodPower: b.attunement, firePower: b.attunement, earthPower: b.attunement, metalPower: b.attunement, waterPower: b.attunement, primordialPower: 0,
    woodResistance: 0, fireResistance: 0, earthResistance: 0, metalResistance: 0, waterResistance: 0,
    woodPenetration: 0, firePenetration: 0, earthPenetration: 0, metalPenetration: 0, waterPenetration: 0,
    accuracyRating: clampMin(b.dexterity * 1.5, 0),
    evasionRating: clampMin(b.dexterity * 1.0, 0),
    armorRating,
    critRating: clampMin(b.dexterity * 1.0, 0),
    critDamageRating: clampMin(b.intelligence * 1.0, 0),
    critAvoidanceRating: clampMin(b.vitality * 0.8, 0),
    guardRating: clampMin(b.vitality * 0.8, 0),
    ailmentResistRating: clampMin(b.intelligence * 1.0, 0),
    ailmentPotencyRating: clampMin(b.intelligence * 1.0, 0),
    armorMitigationPercent: armorMit,
    criticalRate: clamp(0.05 + computeHyperbolicRate(b.dexterity, 0.7, zoneScale.kZone), 0, 1),
    criticalDamage: clampMin(1.5 + computeHyperbolicRate(b.intelligence, 1.5, zoneScale.kZone), 1),
    criticalAvoidance: clamp(computeHyperbolicRate(b.vitality * 0.8, 0.5, zoneScale.kZone), 0, 0.5),
    critDamageReductionPercent: clamp(computeHyperbolicRate(b.vitality * 0.8, 0.45, zoneScale.kZone), 0, 0.45),
    ailmentResistPercent: clamp(computeHyperbolicRate(b.intelligence, 0.75, zoneScale.kZone), 0, 0.75),
    ailmentPotencyPercent: clampMin(computeHyperbolicRate(b.intelligence, 1.5, zoneScale.kZone), 0),
    blockChance: 0.05, blockEffectiveness: 0.35,
    enduranceThreshold: Math.round(b.vitality * 0.5), endurancePercent: 0.2,
    manaShieldPercent: 0, wardBreakDamagePercent: 0,
    leechPercent: 0, healingEffectivenessPercent: 0, skillDamagePercent: 0,
    finalDamagePercent: 0, finalDamageReductionPercent: 0, dotResistancePercent: 0,
    chanceToIgnoreResistance: 0, reactionEffectPercent: 0, cooldownReductionPercent: 0, zoneScale,
  }
}

export interface EnemyAssembledInput {
  readonly combatEntity: CombatEntity
  readonly weaponQualification?: WeaponQualificationKey
  readonly weaponQualificationValue?: number
  readonly spawnSpec: { readonly element: ElementOrPhysical }
}

export function buildUncappedEnemyAssembledStats(
  enemy: EnemyAssembledInput,
  zoneTierIndex: number,
): AssembledUnitStats {
  const realmIdx = clamp(Math.trunc(Math.max(zoneTierIndex, enemy.combatEntity.realmIndex)), 0, 5)
  const realmId: RealmId = REALM_IDS[realmIdx] ?? 'postnatal'
  const budget = getRealmCompactBudget(realmId)
  const raw = enemy.combatEntity.stats
  const toCompact = (v: number) => Math.max(8, Math.round(v / 5))
  const tiLi = Math.max(toCompact(raw.strength), Math.round(raw.might / 1.5))
  const shenFa = toCompact(raw.dexterity)
  const genGu = toCompact(raw.vitality)
  const neiLi = Math.max(toCompact(raw.attunement), toCompact(raw.intelligence))
  const zhiJue = Math.max(8, Math.round(raw.accuracyRating / 4))
  const jingJue = Math.max(8, Math.round(raw.critAvoidanceRating / 4))
  const wuXing = Math.min(FLAT_WUXING_CAP, Math.max(10, toCompact(raw.intelligence)))
  const baseLayer0 = { ...createInitialLayer0BaseStats(), tiLi, shenFa, genGu, neiLi, zhiJue, jingJue, wuXing }
  const masteries = createInitialWeaponMasteries()
  const wKey = qualificationToWeaponMasteryKey(enemy.weaponQualification ?? 'fist')
  masteries[wKey] = Math.max(0, Math.round(enemy.weaponQualificationValue ?? 0))
  const emptyBreakdown = {
    layer0: 0, layer1: 0, layer2: 0, layer5: 0, layer6: 0, inCombatBonus: 0, outOfCombatTotal: 0, finalTotal: 0, realmCap: GLOBAL_LUC_CAN_TOTAL_CAP,
  }
  const primaryPianxiang = elementToPianxiang(enemy.spawnSpec.element)
  const tierPxBonus = enemy.combatEntity.isBoss ? 14 : enemy.combatEntity.isElite ? 6 : 0
  const enemyPianxiang = { ...createZeroPianxiang(), [primaryPianxiang]: 8 + realmIdx * 16 + tierPxBonus }
  const uniformAuraRes = Math.max(
    0,
    Math.min(raw.waterResistance, raw.earthResistance, raw.fireResistance, raw.metalResistance, raw.woodResistance),
  )
  return {
    realmId, realmBudget: budget,
    tiLi, shenFa, genGu, neiLi, zhiJue, jingJue, wuXing, fuYuan: 10,
    weaponMasteries: masteries,
    weaponMasteryExtBonus: {
      kiem: Math.min(0.2, masteries.kiem * 0.001), dao: Math.min(0.2, masteries.dao * 0.001),
      con: Math.min(0.2, masteries.con * 0.001), quyen: Math.min(0.2, masteries.quyen * 0.001),
      amkhi: Math.min(0.2, masteries.amkhi * 0.001), amluat: Math.min(0.2, masteries.amluat * 0.001),
    },
    pianxiang: enemyPianxiang,
    pianxiangResists: {
      yin: enemyPianxiang.yin + uniformAuraRes,
      rou: enemyPianxiang.rou + uniformAuraRes,
      yang: enemyPianxiang.yang + uniformAuraRes,
      gang: enemyPianxiang.gang + uniformAuraRes,
      du: enemyPianxiang.du + uniformAuraRes,
    },
    pianxiangResonance: evaluatePianxiangResonance({ totals: enemyPianxiang, neiLi }),
    mainPianxiang: primaryPianxiang,
    maxHp: Math.max(1, enemy.combatEntity.maxHp), maxMp: Math.max(0, enemy.combatEntity.maxMp),
    neiDefenceMultiplier: computeNeiDefenceMultiplier(genGu, clamp(raw.finalDamageReductionPercent, 0, 0.5)),
    mpCostReductionRate: 0, moveSpeedMultiplier: raw.moveSpeedMultiplier,
    attackSpeed: clamp(raw.attackSpeed ?? 1, 0.6, 1.8), maxAttackSpeed: 1.8, critDamageBonusPct: 0,
    multiHitIcdSec: 1.5, coldPoisonSlowImmune: false, hasBachThuThaiHuyen: false, qingGong: shenFa * 2,
    accuracy: clamp(0.85 + raw.accuracyRating / 400, 0.8, 1.5),
    critRate: clamp(raw.criticalRate, 0.02, 0.75), criticalAvoidance: clamp(raw.criticalAvoidance, 0, 0.45),
    dodgeRate: clamp(raw.evasionRating / 600, 0, 0.45), counterRate: 0, multiHitRate: 0, outOfCombatMoveSpeed: 0,
    blockRating: Math.max(0, raw.guardRating), breakBlockRating: Math.max(0, raw.accuracyRating * 0.25),
    weaponWeiLi: realmIdx * 20, externalDamageFlat: 0,
    externalDamageBonusPct: clamp(raw.skillDamagePercent, 0, 1), internalDamageBonusPct: clamp(raw.skillDamagePercent, 0, 1),
    allDamageBonusPct: clamp(raw.finalDamagePercent, -0.5, 2),
    damageTakenReductionPct: clamp(raw.finalDamageReductionPercent, -0.5, 0.75),
    armorPenRate: clamp(raw.chanceToIgnoreResistance, 0, 0.75), neiResistanceIgnorePct: 0,
    healingEffectiveness: Math.max(0.1, 1 + raw.healingEffectivenessPercent), leechRate: clamp(raw.leechPercent, 0, 0.25),
    insightGainMultiplier: 1, nodeInsightDiscountRate: 0, fortuneYieldBonusRate: 0, startShieldMaxHpRate: 0,
    regenHpTurnPct: 0, regenMpTurnPct: 0, flatHpRegenPerTick: 0, flatMpRegenPerTick: 0,
    hasHeavyCritSource: false, exchangePianxiangEnabled: false, debuffImmune: false,
    maxBattleStamina: 80, battleStaminaRegenPerSec: 10, autoAttackStaminaCost: 6, parryStaminaCost: 18,
    breakdowns: {
      tiLi: { ...emptyBreakdown, layer0: baseLayer0.tiLi, outOfCombatTotal: baseLayer0.tiLi, finalTotal: tiLi },
      shenFa: { ...emptyBreakdown, layer0: baseLayer0.shenFa, outOfCombatTotal: baseLayer0.shenFa, finalTotal: shenFa },
      genGu: { ...emptyBreakdown, layer0: baseLayer0.genGu, outOfCombatTotal: baseLayer0.genGu, finalTotal: genGu },
      neiLi: { ...emptyBreakdown, layer0: baseLayer0.neiLi, outOfCombatTotal: baseLayer0.neiLi, finalTotal: neiLi },
      zhiJue: { ...emptyBreakdown, layer0: baseLayer0.zhiJue, outOfCombatTotal: baseLayer0.zhiJue, finalTotal: zhiJue },
      jingJue: { ...emptyBreakdown, layer0: baseLayer0.jingJue, outOfCombatTotal: baseLayer0.jingJue, finalTotal: jingJue },
      wuXing: { ...emptyBreakdown, layer0: baseLayer0.wuXing, outOfCombatTotal: baseLayer0.wuXing, finalTotal: wuXing, realmCap: FLAT_WUXING_CAP },
      fuYuan: { ...emptyBreakdown, layer0: 10, outOfCombatTotal: 10, finalTotal: 10, realmCap: FLAT_FUYUAN_CAP },
    },
  }
}

export function buildEntityAssembledStatsFromResolved(
  entity: CombatEntity,
  element: ElementOrPhysical = 'physical',
  _realmId: RealmId = REALM_IDS[clamp(entity.realmIndex, 0, 5)] ?? 'postnatal',
): AssembledUnitStats {
  return buildUncappedEnemyAssembledStats(
    { combatEntity: entity, weaponQualification: 'fist', weaponQualificationValue: 0, spawnSpec: { element } },
    entity.zoneTierIndex,
  )
}

export function resolveWuxiaAuxBonusHit(input: {
  readonly attacker: AssembledUnitStats
  readonly attackerEntity: CombatEntity
  readonly targetEntity: CombatEntity
  readonly targetElement?: ElementOrPhysical
  readonly hitGroupId: string
  readonly element: ElementOrPhysical
  readonly pianxiangOverride?: PianxiangId
  readonly skipVitalsApply?: boolean
  readonly damageTypeOverride?: 'external' | 'internal'
  readonly armorPierceFraction?: number
  readonly skillId: string
  readonly powerMultiplier: number
  readonly flatBonus?: number
  readonly postScaleDamageMultiplier?: number
  readonly rolls?: WuxiaDamageRolls
  readonly minTargetHp?: number
  readonly combatContext?: CombatContext
  readonly vitals: EntityVitalsSystem
}): CombatHitOutcome {
  const defender = buildEntityAssembledStatsFromResolved(input.targetEntity, input.targetElement ?? 'physical')
  const dmgType = input.damageTypeOverride ?? (input.element === 'physical' ? 'external' : 'internal')
  const addVal = Math.max(0, Math.round((input.flatBonus ?? 0) * 50_000))
  const v3 = resolveWuxiaDamageHit({
    attacker: input.attacker,
    defender,
    skill: {
      skillId: input.skillId,
      damageType: dmgType,
      pianxiang: input.pianxiangOverride ?? elementToPianxiang(input.element),
      baseValue: Math.max(100, Math.round(input.powerMultiplier * 10_000)),
      addValue: addVal,
      ...(input.armorPierceFraction && input.armorPierceFraction > 0 ? { extraArmorPenRate: input.armorPierceFraction } : {}),
      ...(input.postScaleDamageMultiplier !== undefined ? { postScaleDamageMultiplier: input.postScaleDamageMultiplier } : {}),
    },
    defenderCurrentShield: Math.max(0, input.targetEntity.currentWard + (input.targetEntity.externalWard?.amount ?? 0)),
    defenderIsStunned: true,
    isPvp: Boolean(input.combatContext && input.combatContext !== 'pve'),
    rolls: input.rolls ?? { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
  })
  const absorb = input.skipVitalsApply
    ? { hpDamage: v3.finalDamage, earthArmorAbsorbed: 0, externalWardAbsorbed: 0, wardAbsorbed: 0, manaShieldAbsorbed: 0 }
    : input.vitals.resolveLandedHitAbsorbAndDamage(input.targetEntity, {
        incomingDamage: v3.finalDamage, manaShieldFraction: 0, reason: 'damage',
        sourceId: input.attackerEntity.id, minTargetHp: input.minTargetHp,
      })
  return {
    sourceId: asCombatEntityId(input.attackerEntity.id),
    targetId: asCombatEntityId(input.targetEntity.id),
    hitGroupId: input.hitGroupId,
    outcome: absorb.hpDamage > 0 ? 'taken' : 'absorbed',
    damageType: dmgType === 'external' ? 'physical' : 'elemental',
    rawDamage: v3.finalDamage,
    finalDamage: v3.finalDamage,
    hpDamage: absorb.hpDamage,
    earthArmorAbsorbed: absorb.earthArmorAbsorbed,
    externalWardAbsorbed: absorb.externalWardAbsorbed,
    wardAbsorbed: absorb.wardAbsorbed,
    manaShieldAbsorbed: absorb.manaShieldAbsorbed,
    critical: v3.isCrit,
    dodged: false,
    blocked: v3.blocked,
    evadeLayer: 'none',
    targetKilled: !input.targetEntity.alive,
  }
}

export function applyCombatModifiersToAssembledStats(
  assembled: AssembledUnitStats,
  modifiers: readonly StatModifier[],
): AssembledUnitStats {
  if (modifiers.length === 0) return assembled
  const proj = resolveLucCanProjection(assembled, modifiers)
  const sum = (stat: StatModifier['stat']) => sumMod(modifiers, stat)
  const [hpMod, mpMod, mightMod, defMod, armorMod] = [sum('maxHp'), sum('maxMp'), sum('might'), sum('defense'), sum('armorRating')]
  const [guardMod, blockRatingMod, breakBlockMod] = [sum('guardRating'), sum('blockRating'), sum('breakBlockRating')]
  const [critMod, critRatingMod, critAvoidMod, critDmgMod, evasionMod] = [
    sum('criticalRate'),
    sum('critRating'),
    sum('criticalAvoidance'),
    sum('criticalDamage'),
    sum('evasionRating'),
  ]
  const [counterMod, multiHitMod, dmgOutMod] = [sum('counterRate'), sum('multiHitRate'), sum('finalDamagePercent')]
  const accMod = sumNonLucCanMod(modifiers, 'accuracyRating')
  const mpCdrMod = sumModFiltered(modifiers, 'cooldownReductionPercent', (m) => m.id.includes('mpCostReductionRate'))
  const [skillDmgMod, dmgInMod, leechMod, healEffMod] = [sum('skillDamagePercent'), sum('finalDamageReductionPercent'), sum('leechPercent'), sum('healingEffectivenessPercent')]
  const [armorPenMod, neiResIgnoreMod, regenMpMod, hpRegenMod, mpRegenMod] = [sum('chanceToIgnoreResistance'), sum('neiResistanceIgnorePct'), sum('regenMpTurnPct'), sum('hpRegenPerSecond'), sum('mpRegenPerSecond')]
  const [extFlatMod, intPowerMod, spdMod, speedStatMod] = [sum('externalDamageFlat'), sum('internalPower'), sum('moveSpeedMultiplier'), sum('speed')]

  const maxHp = Math.max(1, Math.round((assembled.maxHp + proj.hpCurveDelta + hpMod.flat) * Math.max(0.2, 1 + hpMod.pct) * hpMod.mult))
  const maxMp = Math.max(0, Math.round((assembled.maxMp + proj.mpCurveDelta + mpMod.flat) * Math.max(0.2, 1 + mpMod.pct) * mpMod.mult))
  const defPctBonus = clamp((defMod.pct + armorMod.pct) * 0.5, -0.5, 0.5)
  const neiDefenceMultiplier = clamp(assembled.neiDefenceMultiplier * proj.genGuRatio * (1 - defPctBonus), 0.25, 1.5)
  const rawAsDelta = speedStatMod.flat * 0.01 + speedStatMod.pct
  const blockSlow = (assembled.debuffImmune || assembled.coldPoisonSlowImmune) && rawAsDelta < 0
  const maxAs = assembled.maxAttackSpeed ?? 1.8
  const attackSpeed = Number(clamp(((assembled.attackSpeed ?? 1.0) + proj.shenFaAsDelta + (blockSlow ? 0 : rawAsDelta)) * (blockSlow && speedStatMod.mult < 1 ? 1 : speedStatMod.mult), 0.6, maxAs).toFixed(4))
  const critRatingBonus = critRatingMod.flat * 0.0005 + critRatingMod.pct

  return {
    ...assembled,
    tiLi: proj.tiLi, shenFa: proj.shenFa, genGu: proj.genGu, neiLi: proj.neiLi, zhiJue: proj.zhiJue, jingJue: proj.jingJue,
    maxHp, maxMp, neiDefenceMultiplier, attackSpeed,
    mpCostReductionRate: clamp(assembled.mpCostReductionRate + mpCdrMod.flat + mpCdrMod.pct, 0, 0.5),
    qingGong: assembled.qingGong + proj.qingGongDelta,
    moveSpeedMultiplier: clamp(((assembled.moveSpeedMultiplier + proj.shenFaMoveDelta) * (1 + spdMod.pct) + spdMod.flat) * spdMod.mult, 0.25, 2.5),
    accuracy: clamp(assembled.accuracy + accMod.flat * 0.002 + accMod.pct, 0.1, 2.5),
    critRate: clamp(proj.baseCritRate + critMod.flat + critMod.pct + critRatingBonus, 0, 1),
    critDamageBonusPct: clamp((assembled.critDamageBonusPct ?? 0) + critDmgMod.flat + critDmgMod.pct, -0.4, 2.0),
    criticalAvoidance: clamp(assembled.criticalAvoidance + proj.jingJueCritAvoidDelta + critAvoidMod.flat + critAvoidMod.pct, 0, 0.45),
    dodgeRate: clamp(proj.baseDodgeRate + evasionMod.flat * 0.001 + evasionMod.pct, 0, 0.9),
    counterRate: clamp(assembled.counterRate + counterMod.flat + counterMod.pct, 0, 0.5),
    multiHitRate: clamp(assembled.multiHitRate + multiHitMod.flat + multiHitMod.pct, 0, 0.5),
    blockRating: clampMin((assembled.blockRating + guardMod.flat + blockRatingMod.flat) * Math.max(0.2, 1 + guardMod.pct + blockRatingMod.pct) * guardMod.mult * blockRatingMod.mult, 0),
    breakBlockRating: clampMin((assembled.breakBlockRating + breakBlockMod.flat) * Math.max(0.2, 1 + breakBlockMod.pct) * breakBlockMod.mult, 0),
    externalDamageFlat: clampMin(assembled.externalDamageFlat + extFlatMod.flat + mightMod.flat * 0.5, 0),
    externalDamageBonusPct: assembled.externalDamageBonusPct + mightMod.pct + extFlatMod.pct,
    internalDamageBonusPct: assembled.internalDamageBonusPct + intPowerMod.pct,
    allDamageBonusPct: assembled.allDamageBonusPct + skillDmgMod.flat + skillDmgMod.pct + dmgOutMod.flat + dmgOutMod.pct,
    damageTakenReductionPct: clamp(assembled.damageTakenReductionPct + dmgInMod.flat + dmgInMod.pct, -0.5, 0.75),
    armorPenRate: clamp(assembled.armorPenRate + armorPenMod.flat + armorPenMod.pct, 0, 0.75),
    neiResistanceIgnorePct: clamp(assembled.neiResistanceIgnorePct + neiResIgnoreMod.flat + neiResIgnoreMod.pct, 0, 0.75),
    healingEffectiveness: clamp(assembled.healingEffectiveness + healEffMod.flat + healEffMod.pct, 0.1, 4),
    leechRate: clamp(assembled.leechRate + leechMod.flat + leechMod.pct, 0, 0.25),
    regenMpTurnPct: clamp(assembled.regenMpTurnPct + regenMpMod.flat + regenMpMod.pct, 0, 0.2),
    flatHpRegenPerTick: Math.max(0, (assembled.flatHpRegenPerTick ?? 0) + hpRegenMod.flat * 2),
    flatMpRegenPerTick: Math.max(0, (assembled.flatMpRegenPerTick ?? 0) + mpRegenMod.flat * 2),
    breakdowns: proj.breakdowns,
  }
}
