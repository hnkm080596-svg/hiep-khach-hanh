// Pure Wuxia v3.4 combat damage formula & live estimate helper for Vo Hoc inspection (Item 18).
// Mirrors the exact 9-step WuxiaDamagePipeline, repeatHitSpec / secondaryProjectileSpec stages,
// zero-damage Than Phap mobility metrics, tied-max on-nature protection, and MP discount calculation.

import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { resolveV34SkillTierBonus, type V34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import { DEFAULT_WORLD_PX_PER_METER } from '../foundation/spatial25d'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { assembleUnitStats, type AssembledUnitStats } from '../stats/UnitStatAssembler'
import {
  computeMartialSkillLevelMultiplier,
  getMartialSkillMasteryTier,
  type SkillSlotRole,
} from '../xinfa/XinfaContracts'
import { sliceUnlockedStagesByAttackSpeed } from './CombatTiming'
import { computeEffectiveMpCost, isOffNaturePianxiang } from './WeaponCastValidator'
import { qualificationToWeaponMasteryKey } from './weaponKeyBridge'
import {
  INTERNAL_WEAPON_MASTERY_SCALE,
  INTERNAL_WEAPON_WEILI_SCALE,
  resolveWuxiaDamageHit,
  type WuxiaDamageRolls,
} from './WuxiaDamagePipeline'

export interface SkillFormulaPreviewDescriptor {
  readonly skillId: string
  readonly slotRole: SkillSlotRole
  readonly pianxiangType: PianxiangId
  readonly damageType: 'internal' | 'external'
  readonly weaponQualification?: CombatSkillDef['weaponQualification']
  readonly requiredWeaponTypes?: readonly (WeaponMasteryKey | 'any')[]
  readonly mpCost: number
  readonly cooldownSec: number
  readonly powerMultiplier: number
  readonly armorPierceFraction?: number
  readonly spellGroupId?: string
  readonly spellGroupIds?: readonly string[]
  readonly combatSkillDef: CombatSkillDef | null
}

export interface SkillMobilityMetrics {
  readonly isPureMobility: boolean
  readonly dashDistancePx: number
  readonly dashMeterDistance: number
  readonly iFrameDurationSec: number
  readonly maxCharges: number
  readonly chargeRechargeSec: number | null
  readonly agileCooldownSec: number
  readonly isToggleStance?: boolean
  readonly palaceRadiusM?: number
  readonly activationMaxMpPct?: number
  readonly drainMaxMpPctPerSec?: number
  readonly dodgeRefundMaxMpPct?: number
}

export interface SkillStagePreview {
  readonly stageId: string
  readonly stagePowerRatio: number
  readonly primaryHitCount: number
  readonly primaryPerHitRatio: number
  readonly secondaryProjectileCount: number
  readonly secondaryPerHitRatio: number
  readonly totalEffectiveRatio: number
  readonly estimatedSingleTargetDamage: number
  readonly estimatedFullBarrageDamage: number
}

export interface SkillDamageFormulaPreview {
  readonly skillId: string
  readonly skillSlotRole: SkillSlotRole
  readonly skillLevel: 1 | 2 | 3 | 4 | 5
  readonly skillTierMultiplier: number
  readonly masteryTierId: string
  readonly damageType: 'internal' | 'external'
  readonly skillPianxiang: PianxiangId
  readonly isOffNature: boolean
  readonly offNatureMultiplier: number
  readonly baseMpCost: number
  readonly effectiveMpCost: number
  readonly scalingStatKey: 'tiLi' | 'neiLi' | 'pianxiang'
  readonly scalingStatValue: number
  readonly weaponWeiLi: number
  readonly formulaStep1Base: number
  readonly additiveBonusDamage: number
  readonly effectiveArmorPierceRate: number
  readonly weaponMasteryMultiplier: number
  readonly comboExecutionMode: CombatSkillDef['comboExecutionMode']
  readonly totalHitsPerCast: number
  readonly estimatedPerCastDamage: number
  readonly estimatedPerCastCritDamage: number
  readonly estimatedMinStageDamage: number
  readonly estimatedMaxStageDamage: number
  readonly stages: readonly SkillStagePreview[]
  readonly mobility: SkillMobilityMetrics | null
}

export interface SkillDamageFormulaPreviewInput {
  readonly skill: SkillFormulaPreviewDescriptor
  readonly attacker: AssembledUnitStats
  readonly defender?: AssembledUnitStats
  readonly skillLevel?: number
  readonly mainScrollId?: string | null
  readonly attackerActivePassiveIds?: readonly string[]
  readonly extraArmorPenRate?: number
  readonly extraTotalDamagePct?: number
  readonly talentMpMultiplier?: number
  readonly exchangePianxiangActive?: boolean
}

const NEUTRAL_NON_CRIT_ROLLS: WuxiaDamageRolls = { hit01: 0, block01: 1, crit01: 1, critTier01: 0 }
const GUARANTEED_CRIT_ROLLS: WuxiaDamageRolls = { hit01: 0, block01: 1, crit01: 0, critTier01: 0 }

let cachedNeutralDefender: AssembledUnitStats | null = null

function getNeutralPreviewDefender(): AssembledUnitStats {
  if (!cachedNeutralDefender) {
    cachedNeutralDefender = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: { tiLi: 0, shenFa: 0, genGu: 0, neiLi: 0, zhiJue: 0, jingJue: 0, wuXing: 0, fuYuan: 0 },
      layer0WeaponMasteries: { quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 0, amluat: 0 },
      contributions: [{ sourceId: 'preview_neutral_baseline', layer: 1, flatStats: { maxHp: 10_000 } }],
    })
  }
  return cachedNeutralDefender
}

function clampSkillLevel(level: number | undefined): 1 | 2 | 3 | 4 | 5 {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 1
  return Math.min(5, Math.max(1, Math.trunc(level))) as 1 | 2 | 3 | 4 | 5
}

function resolvePreviewWeaponLock(skill: SkillFormulaPreviewDescriptor): WeaponMasteryKey | undefined {
  const qual = skill.weaponQualification ?? skill.combatSkillDef?.weaponQualification
  if (qual) return qualificationToWeaponMasteryKey(qual)
  return skill.requiredWeaponTypes?.find((w): w is WeaponMasteryKey => w !== 'any')
}

function stageHasPrimaryDamage(stage: SkillStageDeliverySpec): boolean {
  if (stage.repeatHitSpec || stage.skyConstellationBarrageSpec || stage.sectGaugeBarrageSpec) return true
  if (stage.defaultAoeRadiusPx > 0) return true
  return stage.targetingMode === 'projectile' || stage.targetingMode === 'single_target' || stage.targetingMode === 'ground_zone'
}

function collectStageMobility(
  combatDef: CombatSkillDef | null,
  cooldownSec: number,
  hasAnyDamagingHit: boolean,
  tierBonus: V34SkillTierBonus | null,
  mainScrollId?: string | null,
): SkillMobilityMetrics | null {
  if (!combatDef) return null
  const toggleSpec = combatDef.toggleStanceSpec
  if (toggleSpec) {
    const baseRadius = toggleSpec.palaceRadiusM + (tierBonus?.palaceRadiusBonusM ?? 0)
    const fusionMult =
      mainScrollId && toggleSpec.fusionMainHeartScrollId === mainScrollId
        ? (toggleSpec.fusionPalaceRadiusMultiplier ?? 1)
        : 1
    const palaceRadiusM = Number((baseRadius * fusionMult).toFixed(2))
    const drainRed = Math.min(0.5, Math.max(0, tierBonus?.stanceDrainReductionFraction ?? 0))
    const refundFrac = toggleSpec.dodgeRefundMaxMpFraction + (tierBonus?.dodgeRefundBonusFraction ?? 0)
    return {
      isPureMobility: !hasAnyDamagingHit,
      dashDistancePx: Math.round(palaceRadiusM * DEFAULT_WORLD_PX_PER_METER),
      dashMeterDistance: palaceRadiusM,
      iFrameDurationSec: toggleSpec.microSidestepDurationSec,
      maxCharges: 1,
      chargeRechargeSec: null,
      agileCooldownSec: combatDef.cooldownSec ?? cooldownSec,
      isToggleStance: true,
      palaceRadiusM,
      activationMaxMpPct: Math.round(toggleSpec.activationMaxMpFraction * 100),
      drainMaxMpPctPerSec: Number((toggleSpec.drainMaxMpFractionPerSec * (1 - drainRed) * 100).toFixed(2)),
      dodgeRefundMaxMpPct: Number((refundFrac * 100).toFixed(2)),
    }
  }
  let rawDashPx = 0
  let rawIFrameSec = 0
  for (const st of combatDef.stages) {
    rawDashPx = Math.max(rawDashPx, st.dashDistancePx ?? 0)
    rawIFrameSec = Math.max(rawIFrameSec, st.iFrameDurationSec ?? 0)
  }
  if (rawDashPx <= 0 && rawIFrameSec <= 0 && (combatDef.maxCharges ?? 0) <= 1) return null
  const dashDistancePx = rawDashPx > 0 ? Math.round(rawDashPx * (1 + (tierBonus?.dashDistanceBonusFraction ?? 0))) : 0
  const iFrameDurationSec = rawIFrameSec > 0 ? Number((rawIFrameSec + (tierBonus?.iFrameBonusSec ?? 0)).toFixed(3)) : 0
  const chargeRechargeSec = combatDef.chargeRechargeSec ?? null
  return {
    isPureMobility: !hasAnyDamagingHit,
    dashDistancePx,
    dashMeterDistance: Number((dashDistancePx / DEFAULT_WORLD_PX_PER_METER).toFixed(2)),
    iFrameDurationSec,
    maxCharges: combatDef.maxCharges ?? 1,
    chargeRechargeSec,
    agileCooldownSec: chargeRechargeSec ?? combatDef.cooldownSec ?? cooldownSec,
  }
}

type HitEvaluator = (rawRatio: number, stageArmor: number, rolls: WuxiaDamageRolls, flatScale?: number) => number

function createHitEvaluator(
  input: SkillDamageFormulaPreviewInput,
  defender: AssembledUnitStats,
  skillPianxiang: PianxiangId,
  skillLevel: 1 | 2 | 3 | 4 | 5,
  weaponLock: WeaponMasteryKey | undefined,
): HitEvaluator {
  const { skill, attacker } = input
  const combatDef = skill.combatSkillDef
  const tierBonus = resolveV34SkillTierBonus(skill.skillId, skillLevel)
  const caoCapPierce =
    skillLevel >= 5 ? (V34_MARTIAL_SKILL_SPECS_BY_ID.get(skill.skillId)?.effects?.caoCap?.armorPierceBonus ?? 0) : 0
  const baseArmor = skill.armorPierceFraction ?? combatDef?.armorPierceFraction ?? 0
  return (rawRatio, stageArmor, rolls, flatScale = 1) => {
    if (rawRatio <= 0) return 0
    return resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: {
        skillId: skill.skillId,
        damageType: skill.damageType,
        pianxiang: skillPianxiang,
        baseValue: Math.max(100, Math.round(skill.powerMultiplier * rawRatio * 10_000)),
        addValue: Math.max(0, Math.round((combatDef?.flatBonusDamage ?? 0) * flatScale * 50_000)),
        postScaleFlatDamage: Math.max(0, (combatDef?.postScaleFlatBonus ?? 0) * flatScale),
        weaponLock,
        skillNodeLevel: skillLevel,
        ...(skill.spellGroupId ? { spellGroupId: skill.spellGroupId } : {}),
        ...(skill.spellGroupIds?.length ? { spellGroupIds: skill.spellGroupIds } : {}),
        extraArmorPenRate: baseArmor + stageArmor + caoCapPierce + (tierBonus?.extraArmorPierce ?? 0) + (input.extraArmorPenRate ?? 0),
        extraTotalDamagePct: (tierBonus?.extraDamagePct ?? 0) + (input.extraTotalDamagePct ?? 0),
        forceExchangePianxiang: Boolean(input.exchangePianxiangActive),
      },
      attackerMainScrollId: input.mainScrollId ?? null,
      attackerActivePassiveIds: input.attackerActivePassiveIds,
      attackerIsPlayer: true,
      multiHitAllowed: false,
      rolls,
    }).finalDamage
  }
}

interface EvaluatedStageRow {
  readonly preview: SkillStagePreview
  readonly critDamage: number
  readonly hasDamage: boolean
  readonly hitsInStage: number
}

function sumSameTargetCurve(hitCount: number, curve: readonly number[] | undefined): number {
  if (!curve || curve.length === 0) return hitCount
  let sum = 0
  for (let i = 0; i < hitCount; i += 1) {
    sum += curve[Math.min(i, curve.length - 1)] ?? 1
  }
  return sum
}

interface PrimaryStageSummary {
  readonly hitCount: number
  readonly perHitRatio: number
  readonly singleDmg: number
  readonly barrageDmg: number
  readonly critDmg: number
  readonly effectiveRatio: number
}

function evalRepeatHitPrimary(
  st: SkillStageDeliverySpec,
  stageArmor: number,
  flatScale: number,
  evalHit: HitEvaluator,
): PrimaryStageSummary {
  const rep = st.repeatHitSpec!
  const hitCount = rep.hitCount
  const perHitRatio = rep.perHitPowerRatio
  const hitFlat = rep.perHitFlatBonusScale ?? flatScale
  if (rep.perHitPowerRatios && rep.perHitPowerRatios.length > 0) {
    let singleDmg = 0
    let critDmg = 0
    let effectiveRatio = 0
    for (let i = 0; i < hitCount; i += 1) {
      const r = rep.perHitPowerRatios[Math.min(i, rep.perHitPowerRatios.length - 1)] ?? perHitRatio
      const fs = i === 0 ? flatScale : hitFlat
      singleDmg += evalHit(r, stageArmor, NEUTRAL_NON_CRIT_ROLLS, fs)
      critDmg += evalHit(r, stageArmor, GUARANTEED_CRIT_ROLLS, fs)
      effectiveRatio += r
    }
    return { hitCount, perHitRatio: effectiveRatio / Math.max(1, hitCount), singleDmg, barrageDmg: singleDmg, critDmg, effectiveRatio }
  }
  if (rep.initialHitUseStageSpec && !rep.suppressInitialStageHit) {
    const extraHits = Math.max(0, hitCount - 1)
    const singleDmg =
      evalHit(st.stagePowerRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, flatScale) +
      evalHit(perHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, hitFlat) * extraHits
    const critDmg =
      evalHit(st.stagePowerRatio, stageArmor, GUARANTEED_CRIT_ROLLS, flatScale) +
      evalHit(perHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, hitFlat) * extraHits
    return { hitCount, perHitRatio, singleDmg, barrageDmg: singleDmg, critDmg, effectiveRatio: st.stagePowerRatio + perHitRatio * extraHits }
  }
  const singleDmg = evalHit(perHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, hitFlat) * hitCount
  const critDmg = evalHit(perHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, hitFlat) * hitCount
  return { hitCount, perHitRatio, singleDmg, barrageDmg: singleDmg, critDmg, effectiveRatio: hitCount * perHitRatio }
}

function evalRadialEmitterPrimary(
  st: SkillStageDeliverySpec,
  stageArmor: number,
  evalHit: HitEvaluator,
): PrimaryStageSummary {
  const pSpec = st.projectileSpec!
  const radial = pSpec.radialEmitterSpec!
  const flightSec = pSpec.maxRangePx / Math.max(1, pSpec.speedPxPerSec)
  const rings = flightSec >= radial.firstEmitDelaySec
    ? Math.floor((flightSec - radial.firstEmitDelaySec) / radial.emitIntervalSec) + 1
    : 0
  const totalEmitted = rings * radial.needlesPerRing + radial.finalNovaCount
  const hitCount = Math.min(Math.max(2, totalEmitted), 5)
  const perHitRatio = radial.childPowerRatio
  const curveSum = sumSameTargetCurve(hitCount, pSpec.sameTargetDamageMultipliers)
  const oneHit = evalHit(perHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, perHitRatio)
  const oneCrit = evalHit(perHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, perHitRatio)
  return {
    hitCount,
    perHitRatio,
    singleDmg: oneHit * curveSum,
    barrageDmg: oneHit * Math.max(hitCount, totalEmitted),
    critDmg: oneCrit * curveSum,
    effectiveRatio: curveSum * perHitRatio,
  }
}

function evalStandardPrimary(
  st: SkillStageDeliverySpec,
  stageArmor: number,
  flatScale: number,
  evalHit: HitEvaluator,
): PrimaryStageSummary {
  const pSpec = st.projectileSpec
  const hitCount = pSpec?.mpRatioSpreadSpec?.maxCount ?? pSpec?.initialFanAnglesDeg?.length ?? pSpec?.spreadCount ?? 1
  const perHitRatio = st.stagePowerRatio
  const oneHit = evalHit(perHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, flatScale)
  const oneCrit = evalHit(perHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, flatScale)
  const singleMult = pSpec?.homingSpec && hitCount > 1
    ? sumSameTargetCurve(hitCount, pSpec.sameTargetDamageMultipliers)
    : 1
  const singleDmg = oneHit * singleMult
  return {
    hitCount,
    perHitRatio,
    singleDmg,
    barrageDmg: pSpec?.homingSpec ? singleDmg : oneHit * Math.max(1, hitCount),
    critDmg: oneCrit * singleMult,
    effectiveRatio: (pSpec?.homingSpec ? singleMult : hitCount) * perHitRatio,
  }
}

function evalSkyConstellationPrimary(
  st: SkillStageDeliverySpec,
  stageArmor: number,
  flatScale: number,
  evalHit: HitEvaluator,
): PrimaryStageSummary {
  const spec = st.skyConstellationBarrageSpec!
  const hitCount = Math.max(1, spec.maxSwords)
  const perHitRatio = spec.perSwordPowerRatio
  const oneHit = evalHit(perHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, flatScale)
  const oneCrit = evalHit(perHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, flatScale)
  let decaySum = 0
  for (let i = 0; i < hitCount; i += 1) {
    decaySum += i === 0 ? 1 : Math.max(spec.sameTargetDecayFloor, Math.pow(spec.sameTargetDecayBase, i))
  }
  const bonusRatio =
    spec.maxSwordBonus && hitCount >= spec.maxSwordBonus.requiredSwords
      ? spec.maxSwordBonus.bonusPowerRatio
      : spec.fullConstellationBonus && hitCount >= spec.fullConstellationBonus.requiredSwords
        ? spec.fullConstellationBonus.bonusPowerRatio
        : 0
  const bonusHit = bonusRatio > 0 ? evalHit(bonusRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, flatScale) : 0
  const bonusCrit = bonusRatio > 0 ? evalHit(bonusRatio, stageArmor, GUARANTEED_CRIT_ROLLS, flatScale) : 0
  return {
    hitCount,
    perHitRatio,
    singleDmg: oneHit * decaySum + bonusHit,
    barrageDmg: oneHit * hitCount + bonusHit,
    critDmg: oneCrit * decaySum + bonusCrit,
    effectiveRatio: decaySum * perHitRatio + bonusRatio,
  }
}

function evalSectGaugeBarragePrimary(
  st: SkillStageDeliverySpec,
  stageArmor: number,
  flatScale: number,
  evalHit: HitEvaluator,
): PrimaryStageSummary {
  const spec = st.sectGaugeBarrageSpec!
  const hitCount = Math.max(1, spec.maxCount)
  const tiers = spec.sizeTiers
  const largeTier = tiers.find((t) => t.id === 'large') ?? tiers[tiers.length - 1]!
  const avgRatio = tiers.reduce((sum, t) => sum + t.powerRatio, 0) / Math.max(1, tiers.length)
  const curve = spec.overlapDamageCurve
  let singleDmg = 0
  let barrageDmg = 0
  let critDmg = 0
  let effectiveRatio = 0
  let ratioSum = 0
  for (let i = 0; i < hitCount; i += 1) {
    const ratio = i === hitCount - 1 ? largeTier.powerRatio : avgRatio
    const overlapMult = curve[Math.min(i, curve.length - 1)] ?? 1
    const hitDmg = evalHit(ratio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, flatScale)
    const critDmgHit = evalHit(ratio, stageArmor, GUARANTEED_CRIT_ROLLS, flatScale)
    singleDmg += hitDmg * overlapMult
    barrageDmg += hitDmg
    critDmg += critDmgHit * overlapMult
    effectiveRatio += ratio * overlapMult
    ratioSum += ratio
  }
  return {
    hitCount,
    perHitRatio: ratioSum / hitCount,
    singleDmg,
    barrageDmg,
    critDmg,
    effectiveRatio,
  }
}

function evaluateSingleStagePreview(st: SkillStageDeliverySpec, evalHit: HitEvaluator): EvaluatedStageRow {
  const flatScale = st.flatBonusDamageScale ?? 1
  const stageArmor = st.armorPierceFraction ?? 0
  const hasPrimary = stageHasPrimaryDamage(st)
  const primary: PrimaryStageSummary = !hasPrimary
    ? { hitCount: 0, perHitRatio: 0, singleDmg: 0, barrageDmg: 0, critDmg: 0, effectiveRatio: 0 }
    : st.skyConstellationBarrageSpec
      ? evalSkyConstellationPrimary(st, stageArmor, flatScale, evalHit)
      : st.sectGaugeBarrageSpec
        ? evalSectGaugeBarragePrimary(st, stageArmor, flatScale, evalHit)
        : st.repeatHitSpec
          ? evalRepeatHitPrimary(st, stageArmor, flatScale, evalHit)
          : st.projectileSpec?.radialEmitterSpec
            ? evalRadialEmitterPrimary(st, stageArmor, evalHit)
            : evalStandardPrimary(st, stageArmor, flatScale, evalHit)

  const secSpec = st.secondaryProjectileSpec
  const secondaryProjectileCount = secSpec?.projectileSpec.spreadCount ?? 0
  const secondaryPerHitRatio = secSpec?.powerRatio ?? 0
  const secSingle = secSpec ? evalHit(secondaryPerHitRatio, stageArmor, NEUTRAL_NON_CRIT_ROLLS, 1) : 0
  const secCrit = secSpec ? evalHit(secondaryPerHitRatio, stageArmor, GUARANTEED_CRIT_ROLLS, 1) : 0

  return {
    preview: {
      stageId: st.stageId,
      stagePowerRatio: st.stagePowerRatio,
      primaryHitCount: primary.hitCount,
      primaryPerHitRatio: primary.perHitRatio,
      secondaryProjectileCount,
      secondaryPerHitRatio,
      totalEffectiveRatio: Number((primary.effectiveRatio + secondaryPerHitRatio).toFixed(4)),
      estimatedSingleTargetDamage: Math.round(primary.singleDmg + secSingle),
      estimatedFullBarrageDamage: Math.round(primary.barrageDmg + secSingle * Math.max(1, secondaryProjectileCount)),
    },
    critDamage: Math.round(primary.critDmg + secCrit),
    hasDamage: hasPrimary || Boolean(secSpec),
    hitsInStage: primary.hitCount + (secSpec ? 1 : 0),
  }
}

function buildAllStageRows(
  skillId: string,
  combatDef: CombatSkillDef | null,
  evalHit: HitEvaluator,
  attackSpeed: number,
): readonly EvaluatedStageRow[] {
  const unlockedStages = combatDef
    ? sliceUnlockedStagesByAttackSpeed(combatDef.stages, attackSpeed, combatDef.comboExecutionMode)
    : []
  if (unlockedStages.length > 0) return unlockedStages.map((st) => evaluateSingleStagePreview(st, evalHit))
  const baseDmg = evalHit(1, 0, NEUTRAL_NON_CRIT_ROLLS, 1)
  const critDmg = evalHit(1, 0, GUARANTEED_CRIT_ROLLS, 1)
  return [{
    preview: {
      stageId: `${skillId}_base`,
      stagePowerRatio: 1,
      primaryHitCount: 1,
      primaryPerHitRatio: 1,
      secondaryProjectileCount: 0,
      secondaryPerHitRatio: 0,
      totalEffectiveRatio: 1,
      estimatedSingleTargetDamage: baseDmg,
      estimatedFullBarrageDamage: baseDmg,
    },
    critDamage: critDmg,
    hasDamage: true,
    hitsInStage: 1,
  }]
}

function summarizeStageRows(
  rows: readonly EvaluatedStageRow[],
  comboMode: CombatSkillDef['comboExecutionMode'],
): {
  readonly stages: readonly SkillStagePreview[]
  readonly hasAnyDamagingHit: boolean
  readonly totalHitsPerCast: number
  readonly estimatedPerCastDamage: number
  readonly estimatedPerCastCritDamage: number
  readonly estimatedMinStageDamage: number
  readonly estimatedMaxStageDamage: number
} {
  const stages = rows.map((r) => r.preview)
  const hasAnyDamagingHit = rows.some((r) => r.hasDamage)
  const damages = stages.map((s) => s.estimatedSingleTargetDamage)
  const isSequence = comboMode === 'multi_hit_sequence'
  const divisor = Math.max(1, rows.length)
  const sumBase = damages.reduce((acc, v) => acc + v, 0)
  const sumCrit = rows.reduce((acc, r) => acc + r.critDamage, 0)
  const maxHits = rows.reduce((acc, r) => Math.max(acc, r.hitsInStage), 0)
  const sumHits = rows.reduce((acc, r) => acc + r.hitsInStage, 0)
  return {
    stages,
    hasAnyDamagingHit,
    totalHitsPerCast: hasAnyDamagingHit ? (isSequence ? sumHits : maxHits) : 0,
    estimatedPerCastDamage: !hasAnyDamagingHit ? 0 : isSequence ? sumBase : Math.round(sumBase / divisor),
    estimatedPerCastCritDamage: !hasAnyDamagingHit ? 0 : isSequence ? sumCrit : Math.round(sumCrit / divisor),
    estimatedMinStageDamage: damages.length > 0 ? Math.min(...damages) : 0,
    estimatedMaxStageDamage: damages.length > 0 ? Math.max(...damages) : 0,
  }
}

export function previewSkillDamageFormula(input: SkillDamageFormulaPreviewInput): SkillDamageFormulaPreview {
  const { skill, attacker } = input
  const defender = input.defender ?? getNeutralPreviewDefender()
  const skillLevel = clampSkillLevel(input.skillLevel)
  const combatDef = skill.combatSkillDef
  const skillPianxiang = skill.pianxiangType
  const isOffNature =
    !input.exchangePianxiangActive &&
    isOffNaturePianxiang(skillPianxiang, attacker.pianxiang, attacker.mainPianxiang)
  const weaponLock = resolvePreviewWeaponLock(skill)
  const evalHit = createHitEvaluator(input, defender, skillPianxiang, skillLevel, weaponLock)
  const rows = buildAllStageRows(skill.skillId, combatDef, evalHit, attacker.attackSpeed)
  const comboMode = combatDef?.comboExecutionMode ?? 'per_cast_cycle'
  const summary = summarizeStageRows(rows, comboMode)
  const isExternal = skill.damageType === 'external'
  const scalingStatValue = isExternal ? attacker.tiLi : (attacker.pianxiang[skillPianxiang] ?? 0)
  const formulaStep1Base = isExternal
    ? Number((2.3558 * Math.pow(Math.max(1, attacker.tiLi), 1.2674) + attacker.weaponWeiLi).toFixed(2))
    : Number(
        (
          4.7117 * Math.pow(Math.max(0, scalingStatValue), 1.2674) +
          Math.max(0, attacker.weaponWeiLi) * INTERNAL_WEAPON_WEILI_SCALE
        ).toFixed(2),
      )

  const tierBonus = resolveV34SkillTierBonus(skill.skillId, skillLevel)
  const caoCapPierce =
    skillLevel >= 5 ? (V34_MARTIAL_SKILL_SPECS_BY_ID.get(skill.skillId)?.effects?.caoCap?.armorPierceBonus ?? 0) : 0
  const baseDiscountedMp = computeEffectiveMpCost(skill.mpCost, attacker.mpCostReductionRate)
  const safeTalentMpMult =
    typeof input.talentMpMultiplier === 'number' &&
    Number.isFinite(input.talentMpMultiplier) &&
    input.talentMpMultiplier > 0
      ? input.talentMpMultiplier
      : 1
  const effectiveMpCost = baseDiscountedMp > 0 ? Math.ceil(baseDiscountedMp * safeTalentMpMult) : 0

  return {
    skillId: skill.skillId,
    skillSlotRole: skill.slotRole,
    skillLevel,
    skillTierMultiplier: computeMartialSkillLevelMultiplier(skillLevel),
    masteryTierId: getMartialSkillMasteryTier(skillLevel)?.id ?? 'so_luyen_chieu_thuc',
    damageType: skill.damageType,
    skillPianxiang,
    isOffNature,
    offNatureMultiplier: isOffNature ? 0.67 : input.exchangePianxiangActive ? 0.85 : 1,
    baseMpCost: skill.mpCost,
    effectiveMpCost,
    scalingStatKey: isExternal ? 'tiLi' : 'pianxiang',
    scalingStatValue,
    weaponWeiLi: attacker.weaponWeiLi,
    formulaStep1Base,
    additiveBonusDamage: Number((0.5 * attacker.neiLi + 1.0 * attacker.wuXing).toFixed(2)),
    effectiveArmorPierceRate: Math.min(
      0.75,
      attacker.armorPenRate +
        (skill.armorPierceFraction ?? combatDef?.armorPierceFraction ?? 0) +
        caoCapPierce +
        (tierBonus?.extraArmorPierce ?? 0) +
        (input.extraArmorPenRate ?? 0),
    ),
    weaponMasteryMultiplier: weaponLock
      ? 1 + (attacker.weaponMasteryExtBonus[weaponLock] ?? 0) * (isExternal ? 1 : INTERNAL_WEAPON_MASTERY_SCALE)
      : 1,
    comboExecutionMode: comboMode,
    totalHitsPerCast: summary.totalHitsPerCast,
    estimatedPerCastDamage: summary.estimatedPerCastDamage,
    estimatedPerCastCritDamage: summary.estimatedPerCastCritDamage,
    estimatedMinStageDamage: summary.estimatedMinStageDamage,
    estimatedMaxStageDamage: summary.estimatedMaxStageDamage,
    stages: summary.stages,
    mobility: collectStageMobility(combatDef, skill.cooldownSec, summary.hasAnyDamagingHit, tierBonus, input.mainScrollId),
  }
}
