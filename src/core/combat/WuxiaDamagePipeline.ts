// 9-Step Wuxia Damage Pipeline 1:1 from XiaYiZhanJiangHu1 (v3.1.1, Ch. #10).
// Pure headless TypeScript running at 60Hz (1 turn = 2.0s) with NaN/0-div guards,
// Decision 2A (GetMainPianxiang x0.67), Decision 3A (EXCHANGE_PIANXIANG post-exponent x0.85),
// [Q] Perfect Parry before passive Dodge, HU_DUN <= 60% MaxHP, Leech <= 25% x healingEff,
// and NeiLi suppression floor >= 1.

import {
  computeOneWayCounterMultiplier,
  PIANXIANG_CROSS_MATRIX,
  PIANXIANG_IDS,
  sumPianxiang,
  type PianxiangId,
} from '../pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import {
  combineIndependentProbabilities,
  type AssembledUnitStats,
} from '../stats/UnitStatAssembler'
import { applyCombatContextDamageCap } from './CombatRulesetGuardrails'
import {
  evaluateXinfaDefensiveModifiers,
  evaluateXinfaOffensiveModifiers,
  evaluateXinfaPostHitEffects,
} from './XinfaCombatEffectsV3'
import { computeMartialSkillLevelMultiplier } from '../xinfa/XinfaContracts'
import { resolveGuantongForCast } from '../xinfa/XinfaDeck'
import { isOffNaturePianxiang } from './WeaponCastValidator'

export type WuxiaDamageType = 'internal' | 'external'
export type AttackFacingAngle = 'front' | 'flank' | 'back'

export interface CritSourceWeight {
  readonly multiplier: number
  readonly weight: number
}

export interface WuxiaSkillHitSpec {
  readonly skillId: string
  readonly damageType: WuxiaDamageType
  readonly pianxiang: PianxiangId
  readonly baseValue: number
  readonly addValue?: number
  readonly postScaleFlatDamage?: number
  readonly externalStatSource?: 'tiLi' | 'neiLi'
  readonly weaponLock?: WeaponMasteryKey
  readonly skillNodeLevel?: number
  readonly extraArmorPenRate?: number
  readonly extraCritRate?: number
  readonly extraTotalDamagePct?: number
  readonly spellGroupId?: string
  readonly spellGroupIds?: readonly string[]
  readonly forceExchangePianxiang?: boolean
  readonly isFollowUp?: boolean
  readonly hasDuHiep6Set?: boolean
  readonly postScaleDamageMultiplier?: number
}

export interface WuxiaDamageRolls {
  readonly hit01: number
  readonly block01: number
  readonly crit01: number
  readonly critTier01: number
  readonly multiHit01?: number
}

export interface WuxiaDamageInput {
  readonly attacker: AssembledUnitStats
  readonly defender: AssembledUnitStats
  readonly skill: WuxiaSkillHitSpec
  readonly attackerMainScrollId?: string | null
  readonly attackerActivePassiveIds?: readonly string[]
  readonly defenderActivePassiveIds?: readonly string[]
  readonly targetIsDebuffed?: boolean
  readonly distinctDebuffCount?: number
  readonly sucTheStacks?: number
  readonly isCounterHit?: boolean
  readonly isAutoAttack?: boolean
  readonly multiHitAllowed?: boolean
  readonly forceMultiHit?: boolean
  readonly forceGuaranteedCrit?: boolean
  readonly guaranteedCritMinMultiplier?: number
  readonly skillMpCost?: number
  readonly sectPianxiangOverride?: PianxiangId
  readonly sectOpposedNeiLiMultiplier?: number
  readonly attackerIsPlayer?: boolean
  readonly isPvp?: boolean
  readonly facing?: AttackFacingAngle
  readonly defenderPerfectParryActive?: boolean
  readonly defenderIsStunned?: boolean
  readonly defenderCurrentShield?: number
  readonly defenderExternalTakenPct?: number
  readonly critSources?: readonly CritSourceWeight[]
  readonly rolls: WuxiaDamageRolls
}

export interface WuxiaDamageResult {
  readonly outcome: 'perfect_parry' | 'dodged' | 'hit'
  readonly finalDamage: number
  readonly hpDamage: number
  readonly shieldAbsorbed: number
  readonly leechedHp: number
  readonly blocked: boolean
  readonly isCrit: boolean
  readonly multiHitTriggered?: boolean
  readonly critMultiplier: number
  readonly offNaturePenaltyApplied: boolean
  readonly exchangePianxiangUsed: boolean
  readonly oneWayCounterMultiplier: number
  readonly neiLiSuppressionMultiplier: number
  readonly effectiveHitChance: number
  readonly activeGuantongEffectIds?: readonly string[]
  readonly reflectedDamage?: number
  readonly qiRestored?: number
  readonly splashDamage?: number
  readonly splashRadiusPx?: number
  readonly multiStrikeWaveDamage?: number
  readonly dispelAttemptChance?: number
  readonly armorShredBonusFraction?: number
  readonly antiYinReductionApplied?: boolean
  readonly sucTheBonusApplied?: number
}

export const INTERNAL_WEAPON_WEILI_SCALE = 0.6
export const INTERNAL_WEAPON_MASTERY_SCALE = 0.6

function computeInternalStep12(
  attacker: AssembledUnitStats,
  defender: AssembledUnitStats,
  skill: WuxiaSkillHitSpec,
  exchangeActive: boolean,
): number {
  const skillNature = skill.pianxiang
  const scaleCoeff = Math.max(0, skill.baseValue) / 10_000
  const flatAdd = Math.max(0, skill.addValue ?? 0) / 50_000

  const matrixSum = exchangeActive
    ? computeExchangeMatrixSum(attacker, defender, skillNature)
    : computeNormalMatrixSum(attacker, defender, skillNature)

  const weaponInternalBase = Math.max(0, Number.isFinite(attacker.weaponWeiLi) ? attacker.weaponWeiLi : 0) * INTERNAL_WEAPON_WEILI_SCALE
  const withInternalBonus = (matrixSum + weaponInternalBase) * Math.max(0, 1 + attacker.internalDamageBonusPct)
  const postScale = Math.max(0, skill.postScaleFlatDamage ?? 0)
  const raw = (withInternalBonus * scaleCoeff + flatAdd) * 0.9 + postScale
  const canKhonMit = Math.max(0, Math.min(0.25, defender.pianxiangResonance.internalDamageReductionPct))
  return raw * (1 - canKhonMit)
}

function computeExchangeMatrixSum(
  attacker: AssembledUnitStats,
  defender: AssembledUnitStats,
  skillNature: PianxiangId,
): number {
  // Decision 3A: Sum post-exponent Base_i (prevents 7.20x convex spike) * R_p_eff * 0.85.
  let postExpSum = 0
  for (const id of PIANXIANG_IDS) {
    const attr = attacker.pianxiang[id]
    if (Number.isFinite(attr) && attr > 0) {
      postExpSum += 4.7117 * Math.pow(attr, 1.2674)
    }
  }
  const totalAttr = Math.max(1, sumPianxiang(attacker.pianxiang))
  const defRes = Math.max(0, defender.pianxiangResists[skillNature])
  const pen = clampRate(attacker.neiResistanceIgnorePct, 0, 0.75)
  const effectiveRes = Math.max(0, defRes * (1 - pen))
  const rEff = Math.max(0.15, 1 - (0.75 * effectiveRes) / totalAttr)
  return postExpSum * rEff * 0.85
}

function computeNormalMatrixSum(
  attacker: AssembledUnitStats,
  defender: AssembledUnitStats,
  skillNature: PianxiangId,
): number {
  const pen = clampRate(attacker.neiResistanceIgnorePct, 0, 0.75)
  let positiveRawSum = 0
  let positiveSum = 0
  let negativeSum = 0
  for (const id of PIANXIANG_IDS) {
    const attr = attacker.pianxiang[id]
    if (!Number.isFinite(attr) || attr <= 0) continue
    const baseI = 4.7117 * Math.pow(attr, 1.2674)
    const alpha = PIANXIANG_CROSS_MATRIX[id][skillNature]
    if (alpha > 0) {
      const defRes = Math.max(0, defender.pianxiangResists[id])
      const effectiveRes = Math.max(0, defRes * (1 - pen))
      const rI = Math.max(0.15, 1 - (0.75 * effectiveRes) / attr)
      positiveRawSum += alpha * baseI
      positiveSum += alpha * baseI * rI
    } else if (alpha < 0) {
      negativeSum += alpha * baseI
    }
  }
  const effectivePositiveR = positiveRawSum > 1e-6 ? positiveSum / positiveRawSum : 1
  return Math.max(0, positiveSum + negativeSum * effectivePositiveR)
}

function computeExternalStep12(
  attacker: AssembledUnitStats,
  skill: WuxiaSkillHitSpec,
  defenderExternalTakenPct: number,
): number {
  const statVal = skill.externalStatSource === 'neiLi' ? attacker.neiLi : attacker.tiLi
  const safeStat = Math.max(1, Number.isFinite(statVal) ? statVal : 1)
  const baseExt = 2.3558 * Math.pow(safeStat, 1.2674) + attacker.weaponWeiLi
  const extMult = Math.max(0, 1 + attacker.externalDamageBonusPct + defenderExternalTakenPct)
  const scaleCoeff = Math.max(0, skill.baseValue) / 10_000
  const flatAdd = Math.max(0, skill.addValue ?? 0) / 50_000
  const postScale = Math.max(0, skill.postScaleFlatDamage ?? 0)
  return ((baseExt * extMult + attacker.externalDamageFlat) * scaleCoeff + flatAdd) * 0.9 + postScale
}

function pickWeightedCritMultiplier(sources: readonly CritSourceWeight[], roll01: number): number {
  const valid = sources.filter((s) => Number.isFinite(s.multiplier) && s.multiplier > 1 && s.weight > 0)
  if (valid.length === 0) return 1.5
  let totalWeight = 0
  for (const s of valid) totalWeight += s.weight
  let cursor = clamp01(roll01) * totalWeight
  for (const s of valid) {
    cursor -= s.weight
    if (cursor <= 0) return s.multiplier
  }
  return valid[valid.length - 1]!.multiplier
}

function makeAvoidedResult(
  outcome: 'perfect_parry' | 'dodged',
  exchangeActive: boolean,
  effectiveHitChance: number,
): WuxiaDamageResult {
  return {
    outcome, finalDamage: 0, hpDamage: 0, shieldAbsorbed: 0, leechedHp: 0, blocked: false, isCrit: false,
    critMultiplier: 1, offNaturePenaltyApplied: false, exchangePianxiangUsed: exchangeActive,
    oneWayCounterMultiplier: 1, neiLiSuppressionMultiplier: 1, effectiveHitChance,
  }
}

function computeEffectiveHitChance(input: WuxiaDamageInput): number {
  if (input.defenderIsStunned) return 1
  const shenRatio = (10 + Math.max(0, input.defender.shenFa)) / (10 + Math.max(0, input.attacker.shenFa))
  const shenDodge = Math.max(0, Math.min(0.9, 0.1 * (Math.log(shenRatio) / Math.log(1.4))))
  const totalDodge = combineIndependentProbabilities([input.defender.dodgeRate, shenDodge])
  const hitFloor = input.isPvp ? 0.35 : 0.1
  return Math.min(1, Math.max(hitFloor, input.attacker.accuracy - totalDodge))
}

function applyStep3DefenceAndScaling(baseDmg: number, input: WuxiaDamageInput): number {
  const { attacker, defender, skill } = input
  let dmg = baseDmg + (input.attackerIsPlayer !== false ? 0.5 * attacker.neiLi + 1.0 * attacker.wuXing : 0)

  const totalArmorPen = Math.max(0, Math.min(0.75, attacker.armorPenRate + (skill.extraArmorPenRate ?? 0)))
  const defMitigation = Math.max(0, 1 - defender.neiDefenceMultiplier)
  const effectiveDefMult =
    defender.neiDefenceMultiplier < 1
      ? Math.max(0.25, 1 - defMitigation * (1 - totalArmorPen))
      : defender.neiDefenceMultiplier
  dmg *= effectiveDefMult

  if (skill.weaponLock) {
    const masteryBonus = attacker.weaponMasteryExtBonus[skill.weaponLock] ?? 0
    const masteryScale = skill.damageType === 'external' ? 1 : INTERNAL_WEAPON_MASTERY_SCALE
    dmg *= 1 + masteryBonus * masteryScale
  }
  const skillLevel =
    skill.skillNodeLevel !== undefined ? Math.max(1, Math.min(5, Math.trunc(skill.skillNodeLevel))) : 1
  return skillLevel > 1 ? dmg * computeMartialSkillLevelMultiplier(skillLevel) : dmg
}

function resolveFacingMultiplier(facing: AttackFacingAngle | undefined): number {
  if (facing === 'back') return 1.2
  if (facing === 'flank') return 1.1
  return 1.0
}

function resolveDefaultCritSources(attacker: AssembledUnitStats): readonly CritSourceWeight[] {
  const sources: CritSourceWeight[] = [{ multiplier: 1.5, weight: 1 }]
  if (attacker.hasHeavyCritSource) sources.push({ multiplier: 1.8, weight: 1 })
  if (attacker.pianxiangResonance.monoByNature.gang.grantsExtraCritSource) {
    sources.push({ multiplier: 2.3, weight: 1 })
  }
  return sources
}

function resolveGuantongBonuses(input: WuxiaDamageInput): {
  readonly damageBonusPct: number
  readonly critRateBonus: number
  readonly armorPenBonus: number
  readonly grantsExchange: boolean
  readonly injectedEffectIds: readonly string[]
} {
  const groups = input.skill.spellGroupIds ?? (input.skill.spellGroupId ? [input.skill.spellGroupId] : [])
  if (!input.attackerMainScrollId || groups.length === 0) {
    return { damageBonusPct: 0, critRateBonus: 0, armorPenBonus: 0, grantsExchange: false, injectedEffectIds: [] }
  }
  const rules = resolveGuantongForCast(input.attackerMainScrollId, groups)
  let damageBonusPct = 0
  let critRateBonus = 0
  let armorPenBonus = 0
  let grantsExchange = false
  const injectedSet = new Set<string>()
  for (const r of rules) {
    damageBonusPct += r.damageBonusPct ?? 0
    critRateBonus += r.critRateBonus ?? 0
    armorPenBonus += r.armorPenBonus ?? 0
    if (r.grantsExchangePianxiang) grantsExchange = true
    for (const eff of r.injectedEffectIds) injectedSet.add(eff)
  }
  return { damageBonusPct, critRateBonus, armorPenBonus, grantsExchange, injectedEffectIds: [...injectedSet] }
}

export function computeWuxiaBlockChance(defenderBlockRating: number, attackerBreakBlockRating: number): number {
  const net = (Number.isFinite(defenderBlockRating) ? defenderBlockRating : 0) -
    (Number.isFinite(attackerBreakBlockRating) ? attackerBreakBlockRating : 0)
  return Math.max(0, Math.min(0.85, (net / 10) * 0.1))
}

function resolveStep7Crit(
  attacker: AssembledUnitStats,
  defender: AssembledUnitStats,
  skill: WuxiaSkillHitSpec,
  rolls: WuxiaDamageRolls,
  critSources: readonly CritSourceWeight[] | undefined,
  forceGuaranteedCrit: boolean,
  guaranteedCritMinMultiplier: number,
): { readonly isCrit: boolean; readonly critMultiplier: number } {
  const rawCritRate = combineIndependentProbabilities([attacker.critRate, skill.extraCritRate ?? 0])
  const critAvoid = Math.max(0, Math.min(0.45, Number.isFinite(defender.criticalAvoidance) ? defender.criticalAvoidance : 0))
  const effectiveCritRate = rawCritRate >= 1 ? 1 : Math.max(0, rawCritRate - critAvoid)
  const isCrit = forceGuaranteedCrit || clamp01(rolls.crit01) < effectiveCritRate
  const rawCritMult = isCrit
    ? pickWeightedCritMultiplier(critSources ?? resolveDefaultCritSources(attacker), rolls.critTier01) +
      Math.max(0, attacker.critDamageBonusPct ?? 0)
    : 1
  return {
    isCrit,
    critMultiplier: forceGuaranteedCrit ? Math.max(guaranteedCritMinMultiplier, rawCritMult) : rawCritMult,
  }
}

function buildXinfaPostHitFields(
  postHit: ReturnType<typeof evaluateXinfaPostHitEffects>,
  xinfaCtx: { readonly guantongEffectIds: readonly string[]; readonly antiYinReductionApplied: boolean; readonly sucTheBonusApplied: number },
): Partial<WuxiaDamageResult> {
  const extra: Record<string, unknown> = {}
  if (xinfaCtx.guantongEffectIds.length > 0) extra.activeGuantongEffectIds = xinfaCtx.guantongEffectIds
  if (postHit.reflectedDamage > 0) extra.reflectedDamage = postHit.reflectedDamage
  if (postHit.qiRestored > 0) extra.qiRestored = postHit.qiRestored
  if (postHit.splashDamage > 0) {
    extra.splashDamage = postHit.splashDamage
    extra.splashRadiusPx = postHit.splashRadiusPx
  }
  if (postHit.multiStrikeWaveDamage > 0) extra.multiStrikeWaveDamage = postHit.multiStrikeWaveDamage
  if (postHit.dispelAttemptChance > 0) extra.dispelAttemptChance = postHit.dispelAttemptChance
  if (postHit.armorShredBonusFraction > 0) extra.armorShredBonusFraction = postHit.armorShredBonusFraction
  if (xinfaCtx.antiYinReductionApplied) extra.antiYinReductionApplied = true
  if (xinfaCtx.sucTheBonusApplied > 0) extra.sucTheBonusApplied = xinfaCtx.sucTheBonusApplied
  return extra as Partial<WuxiaDamageResult>
}

function applyStep5To9Multipliers(
  baseDmg: number,
  input: WuxiaDamageInput,
  skill: WuxiaSkillHitSpec,
  exchangeActive: boolean,
  effectiveHitChance: number,
  xinfaCtx: {
    readonly guantongEffectIds: readonly string[]
    readonly forceGuaranteedCrit: boolean
    readonly guaranteedCritMinMultiplier: number
    readonly incomingDamageMultiplier: number
    readonly antiYinReductionApplied: boolean
    readonly sucTheBonusApplied: number
  },
): WuxiaDamageResult {
  const { attacker, defender, rolls } = input
  let dmg = baseDmg

  // Step 5: Passive Block (GE_DANG vs PO_ZHAO) reduces External only by 40%.
  const blockChance = computeWuxiaBlockChance(defender.blockRating, attacker.breakBlockRating)
  const blocked = skill.damageType === 'external' && !input.defenderIsStunned && clamp01(rolls.block01) < blockChance
  if (blocked) dmg *= 0.6

  // Step 6: Off-nature x0.67 (tied-max on-nature protected) + One-Way Counter (1.0..1.45) + Sect Opposed NeiLi hook.
  const offNaturePenaltyApplied = !exchangeActive && isOffNaturePianxiang(skill.pianxiang, attacker.pianxiang, attacker.mainPianxiang)
  if (offNaturePenaltyApplied) dmg *= 0.67
  const oneWayCounterMultiplier = computeOneWayCounterMultiplier(skill.pianxiang, defender.mainPianxiang, attacker.neiLi)
  dmg *= oneWayCounterMultiplier
  if (typeof input.sectOpposedNeiLiMultiplier === 'number' && Number.isFinite(input.sectOpposedNeiLiMultiplier)) {
    dmg *= Math.max(0.75, Math.min(1.35, input.sectOpposedNeiLiMultiplier))
  }

  // Step 7: Multi-tier weighted Crit resisted by defender Canh Giac criticalAvoidance (or guaranteed counter crit).
  const { isCrit, critMultiplier } = resolveStep7Crit(
    attacker, defender, skill, rolls, input.critSources,
    xinfaCtx.forceGuaranteedCrit, xinfaCtx.guaranteedCritMinMultiplier,
  )
  dmg *= critMultiplier

  // Step 8: 3D Facing, Total Damage %, Follow-up factor, anti-Yin/Du ward, and multi-hit proc.
  dmg *= resolveFacingMultiplier(input.facing) * Math.max(0.1, 1 + attacker.allDamageBonusPct + (skill.extraTotalDamagePct ?? 0))
  dmg *= Math.max(0.25, 1 - defender.damageTakenReductionPct) * xinfaCtx.incomingDamageMultiplier
  const multiHitAllowed = input.multiHitAllowed !== false
  const multiHitTriggered = Boolean(
    !skill.isFollowUp &&
      multiHitAllowed &&
      (input.forceMultiHit ||
        (attacker.multiHitRate > 0 && rolls.multiHit01 !== undefined && clamp01(rolls.multiHit01) < attacker.multiHitRate)),
  )
  if (skill.isFollowUp) dmg *= skill.hasDuHiep6Set ? 0.75 : 0.5
  else if (multiHitTriggered) dmg *= skill.hasDuHiep6Set ? 1.75 : 1.5
  if (skill.postScaleDamageMultiplier !== undefined && Number.isFinite(skill.postScaleDamageMultiplier)) {
    dmg *= Math.max(0.01, skill.postScaleDamageMultiplier)
  }

  // Step 9: NeiLi Suppression + Floor >= 1 + HU_DUN (<= 60% MaxHP) + Leech (<= 25% * healingEff).
  const neiRatio = (10 + Math.max(0, defender.neiLi)) / (10 + Math.max(0, attacker.neiLi))
  const neiLiSuppressionMultiplier = Math.pow(0.795, Math.max(0, Math.min(3, Math.log(neiRatio) / Math.log(1.28))))
  const rawFinalDamage = Math.max(1, Math.round(Number.isFinite(dmg * neiLiSuppressionMultiplier) ? dmg * neiLiSuppressionMultiplier : 1))
  const finalDamage = input.isPvp
    ? Math.max(1, Math.round(applyCombatContextDamageCap(rawFinalDamage, defender.maxHp, 'pvp_duel')))
    : rawFinalDamage

  const cappedShield = Math.min(Math.max(0, Math.floor(input.defenderCurrentShield ?? 0)), Math.floor(defender.maxHp * 0.6))
  const shieldAbsorbed = Math.min(cappedShield, finalDamage)
  const hpDamage = Math.max(0, finalDamage - shieldAbsorbed)
  const leechedHp = Math.floor(hpDamage * Math.max(0, Math.min(0.25, attacker.leechRate)) * Math.max(0.1, attacker.healingEffectiveness))

  const postHit = evaluateXinfaPostHitEffects({
    attackerPassiveIds: input.attackerActivePassiveIds,
    defenderPassiveIds: input.defenderActivePassiveIds,
    defenderCounterRate: defender.counterRate,
    guantongEffectIds: xinfaCtx.guantongEffectIds,
    finalDamage,
    skillMpCost: input.skillMpCost,
    skillWeaponLock: skill.weaponLock,
    isAutoAttack: input.isAutoAttack,
  })

  return {
    outcome: 'hit',
    finalDamage,
    hpDamage,
    shieldAbsorbed,
    leechedHp,
    blocked,
    isCrit,
    ...(multiHitTriggered ? { multiHitTriggered: true } : {}),
    critMultiplier,
    offNaturePenaltyApplied,
    exchangePianxiangUsed: exchangeActive,
    oneWayCounterMultiplier,
    neiLiSuppressionMultiplier,
    effectiveHitChance,
    ...buildXinfaPostHitFields(postHit, xinfaCtx),
  }
}

export function resolveWuxiaDamageHit(input: WuxiaDamageInput): WuxiaDamageResult {
  const { attacker, defender, rolls } = input
  const guantong = resolveGuantongBonuses(input)
  const effectivePianxiang = input.sectPianxiangOverride ?? input.skill.pianxiang
  const offensive = evaluateXinfaOffensiveModifiers({
    attackerPassiveIds: input.attackerActivePassiveIds,
    guantongEffectIds: guantong.injectedEffectIds,
    skillPianxiang: effectivePianxiang,
    skillDamageType: input.skill.damageType,
    skillWeaponLock: input.skill.weaponLock,
    defenderMainPianxiang: defender.mainPianxiang,
    targetIsDebuffed: input.targetIsDebuffed,
    distinctDebuffCount: input.distinctDebuffCount,
    sucTheStacks: input.sucTheStacks,
    isCounterHit: input.isCounterHit,
  })
  const defensive = evaluateXinfaDefensiveModifiers({
    defenderPassiveIds: input.defenderActivePassiveIds,
    incomingPianxiang: effectivePianxiang,
  })
  const skill: WuxiaSkillHitSpec = {
    ...input.skill,
    pianxiang: effectivePianxiang,
    extraArmorPenRate: (input.skill.extraArmorPenRate ?? 0) + guantong.armorPenBonus + offensive.extraArmorPenRate,
    extraCritRate: (input.skill.extraCritRate ?? 0) + guantong.critRateBonus,
    extraTotalDamagePct:
      (input.skill.extraTotalDamagePct ?? 0) + guantong.damageBonusPct + offensive.extraTotalDamagePct,
  }
  const exchangeActive = Boolean(
    attacker.exchangePianxiangEnabled || skill.forceExchangePianxiang || guantong.grantsExchange,
  )

  // Step 4A (Mandatory): [Q] Perfect Parry (0.15s) checked STRICTLY BEFORE passive Dodge.
  if (input.defenderPerfectParryActive) return makeAvoidedResult('perfect_parry', exchangeActive, 0)

  // Step 4B: Passive Dodge vs Accuracy.
  const effectiveHitChance = computeEffectiveHitChance(input)
  if (!input.defenderIsStunned && clamp01(rolls.hit01) >= effectiveHitChance) {
    return makeAvoidedResult('dodged', exchangeActive, effectiveHitChance)
  }

  // Step 1-3: Internal vs External base + Extra Damage + Unified NeiDefence + Mastery + Jingjie.
  const step12 =
    skill.damageType === 'internal'
      ? computeInternalStep12(attacker, defender, skill, exchangeActive)
      : computeExternalStep12(attacker, skill, input.defenderExternalTakenPct ?? 0)
  let dmg = applyStep3DefenceAndScaling(step12, { ...input, skill })
  const poisonEligible =
    skill.pianxiang === 'du' &&
    attacker.pianxiangResonance.poisonBonusDamage > 0 &&
    !defender.pianxiangResonance.poisonImmune &&
    !defender.debuffImmune
  if (poisonEligible) dmg += attacker.pianxiangResonance.poisonBonusDamage

  return applyStep5To9Multipliers(dmg, input, skill, exchangeActive, effectiveHitChance, {
    guantongEffectIds: guantong.injectedEffectIds,
    forceGuaranteedCrit: Boolean(offensive.forceGuaranteedCrit || input.forceGuaranteedCrit),
    guaranteedCritMinMultiplier: Math.max(offensive.guaranteedCritMinMultiplier, input.guaranteedCritMinMultiplier ?? 1),
    incomingDamageMultiplier: defensive.incomingDamageMultiplier,
    antiYinReductionApplied: defensive.antiYinReductionApplied,
    sucTheBonusApplied: offensive.sucTheBonusApplied,
  })
}

const WUXIA_COMBAT_TURN_SECONDS = 2.0

function finiteOrZero(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export interface PeriodicTurnRegenInput {
  readonly maxHp?: number
  readonly maxMp?: number
  readonly healingEffectiveness?: number
  readonly flatHpRegenPerTick?: number
  readonly flatMpRegenPerTick?: number
  readonly regenHpTurnPct?: number
  readonly regenMpTurnPct?: number
  readonly pianxiangResonance?: {
    readonly regenHpPerTurn?: number
    readonly regenMpPerTurn?: number
  }
  readonly extraFlatHpRegenPerTick?: number
  readonly extraFlatMpRegenPerTick?: number
  readonly turnsTriggered?: number
}

export function computePeriodicTurnRegenPreview(input: PeriodicTurnRegenInput): {
  readonly hpHealed: number
  readonly mpRestored: number
} {
  const turnsTriggered = Math.max(1, Math.floor(finiteOrZero(input.turnsTriggered)))
  const maxHp = Math.max(0, finiteOrZero(input.maxHp))
  const maxMp = Math.max(0, finiteOrZero(input.maxMp))
  const resHp = finiteOrZero(input.pianxiangResonance?.regenHpPerTurn)
  const resMp = finiteOrZero(input.pianxiangResonance?.regenMpPerTurn)
  const actorFlatHp = Math.max(0, finiteOrZero(input.flatHpRegenPerTick))
  const extraFlatHp = Math.max(0, finiteOrZero(input.extraFlatHpRegenPerTick))
  const actorFlatMp = Math.max(0, finiteOrZero(input.flatMpRegenPerTick))
  const extraFlatMp = Math.max(0, finiteOrZero(input.extraFlatMpRegenPerTick))
  const regenHpPct = Math.max(0, finiteOrZero(input.regenHpTurnPct))
  const healEff =
    typeof input.healingEffectiveness === 'number' && Number.isFinite(input.healingEffectiveness)
      ? input.healingEffectiveness
      : 1
  const healPerTurn = (resHp + actorFlatHp + extraFlatHp + Math.floor(maxHp * regenHpPct)) * Math.max(0.1, healEff)
  const hpHealed = Math.max(0, Math.floor(healPerTurn * turnsTriggered))
  const regenMpPct = clampRate(finiteOrZero(input.regenMpTurnPct), 0, 0.2)
  const qiScale = Math.max(1, healEff)
  const rawMpRestored =
    Math.floor((resMp + actorFlatMp + extraFlatMp) * turnsTriggered) +
    Math.floor(maxMp * regenMpPct) * turnsTriggered
  const mpRestored = Math.max(0, Math.floor(rawMpRestored * qiScale))
  return { hpHealed, mpRestored }
}

// 60Hz -> Turn-Based (1 turn = 2.0s) continuous phase accumulator for Yang regen, Sinh Mach gem, and Du poison aura.
export function stepCombatPeriodicTurnEffects(input: {
  readonly phaseAccumSec: number
  readonly dtSeconds: number
  readonly actor: AssembledUnitStats
  readonly attackerForPoisonAura?: AssembledUnitStats
  readonly extraFlatHpRegenPerTick?: number
  readonly extraFlatMpRegenPerTick?: number
}): {
  readonly nextPhaseAccumSec: number
  readonly turnsTriggered: number
  readonly hpHealed: number
  readonly mpRestored: number
  readonly poisonAuraDamage: number
} {
  const safeDt = Number.isFinite(input.dtSeconds) && input.dtSeconds > 0 ? input.dtSeconds : 0
  const total = Math.max(0, Number.isFinite(input.phaseAccumSec) ? input.phaseAccumSec : 0) + safeDt
  const turnsTriggered = Math.floor(total / WUXIA_COMBAT_TURN_SECONDS)
  const nextPhaseAccumSec = Number((total - turnsTriggered * WUXIA_COMBAT_TURN_SECONDS).toFixed(4))
  if (turnsTriggered <= 0) {
    return { nextPhaseAccumSec, turnsTriggered: 0, hpHealed: 0, mpRestored: 0, poisonAuraDamage: 0 }
  }
  const { hpHealed, mpRestored } = computePeriodicTurnRegenPreview({
    ...input.actor,
    extraFlatHpRegenPerTick: input.extraFlatHpRegenPerTick,
    extraFlatMpRegenPerTick: input.extraFlatMpRegenPerTick,
    turnsTriggered,
  })
  const res = input.actor.pianxiangResonance
  const auraRaw = input.attackerForPoisonAura?.pianxiangResonance.poisonAuraDamagePerTurn ?? 0
  const immune = res.poisonImmune || input.actor.debuffImmune
  const poisonAuraDamage = !immune && auraRaw > 0 ? Math.floor(auraRaw * turnsTriggered) : 0
  return { nextPhaseAccumSec, turnsTriggered, hpHealed, mpRestored, poisonAuraDamage }
}

function clamp01(val: number): number {
  return Number.isFinite(val) ? Math.max(0, Math.min(0.999999, val)) : 0.5
}

function clampRate(val: number | undefined, min: number, max: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : min
}
