// Cast-time Weapon Lock validator, Conditional [Q] Parry-tagged skill enforcement (zero Basic Guard),
// Mid-Cast swap cancellation, Auto-Combat weapon filter, and Skill Slot HUD State Contract (v3.2).

import type { PianxiangId, ReadonlyPianxiangRecord } from '../pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { SkillSlotKey } from '../xinfa/XinfaContracts'

export type SkillWeaponRequirement = WeaponMasteryKey | 'any'

export type CastBlockReason = 'wrong_weapon' | 'low_mp' | 'cooldown' | 'silenced' | 'sect_locked' | 'not_learned' | null

export interface CastableSkillDescriptor {
  readonly skillId: string
  readonly requiredWeaponTypes: readonly SkillWeaponRequirement[]
  readonly pianxiangType: PianxiangId
  readonly baseMpCost: number
  readonly sectExclusiveAffiliation?: string | null
  readonly isParrySkill?: boolean
  readonly tags?: readonly string[]
}

export interface SkillCastValidationInput {
  readonly slotKey: SkillSlotKey
  readonly skill: CastableSkillDescriptor | null
  readonly equippedWeaponType: WeaponMasteryKey
  readonly isSkillLearned: boolean
  readonly currentAffiliation: string | null
  readonly betrayedSectIds?: readonly string[]
  readonly currentMp: number
  readonly mpCostReductionRate: number
  readonly talentMpMultiplier?: number
  readonly cooldownRemainingSec: number
  readonly isSilenced: boolean
}

export interface SkillCastValidationResult {
  readonly allowed: boolean
  readonly blockReason: CastBlockReason
  readonly effectiveMpCost: number
  readonly effectiveWeaponType: WeaponMasteryKey
}

export interface SkillSlotHudContract {
  readonly slotKey: SkillSlotKey
  readonly skillId: string | null
  readonly castBlockReason: CastBlockReason
  readonly requiredWeaponTypes: readonly SkillWeaponRequirement[]
  readonly pianxiangType: PianxiangId | null
  readonly effectiveMpCost: number
  readonly offNaturePenalty: boolean
  readonly exchangePianxiangActive: boolean
  readonly penaltyBypassReason: string | null
  readonly isParrySkill: boolean
}

function matchesEquippedWeapon(
  requiredWeaponTypes: readonly SkillWeaponRequirement[],
  equippedWeaponType: WeaponMasteryKey,
): boolean {
  if (requiredWeaponTypes.length === 0) return true
  return requiredWeaponTypes.includes('any') || requiredWeaponTypes.includes(equippedWeaponType)
}

function isParryTaggedSkillDescriptor(skill: CastableSkillDescriptor | null | undefined): boolean {
  if (!skill) return false
  return skill.isParrySkill === true || Boolean(skill.tags?.includes('parry'))
}

export function computeEffectiveMpCost(baseMpCost: number, mpCostReductionRate: number): number {
  const safeBase = Number.isFinite(baseMpCost) && baseMpCost > 0 ? baseMpCost : 0
  if (safeBase === 0) return 0
  // Hard global cap [96] <= 50% MP cost reduction (Ch. #10 Sec 2.2).
  const clampedReduction = Math.max(0, Math.min(0.5, Number.isFinite(mpCostReductionRate) ? mpCostReductionRate : 0))
  return Math.max(1, Math.ceil(safeBase * (1 - clampedReduction)))
}

function evaluateBlockReason(input: SkillCastValidationInput, effectiveMpCost: number): CastBlockReason {
  const { skill } = input
  if (!skill) return 'not_learned'
  if (input.slotKey === 'slotQ' && !isParryTaggedSkillDescriptor(skill)) {
    return 'not_learned'
  }
  if (!input.isSkillLearned) return 'not_learned'
  if (
    skill.sectExclusiveAffiliation &&
    input.betrayedSectIds?.includes(skill.sectExclusiveAffiliation)
  ) {
    return 'sect_locked'
  }
  if (!matchesEquippedWeapon(skill.requiredWeaponTypes, input.equippedWeaponType)) {
    return 'wrong_weapon'
  }
  if (input.isSilenced) return 'silenced'
  if (input.cooldownRemainingSec > 1e-6) return 'cooldown'
  if (input.currentMp < effectiveMpCost) return 'low_mp'
  return null
}

// Strict Weapon Lock evaluated at cast time (v3.2).
// Slot [Q] Parry executes ONLY when an explicit, learned, parry-tagged, weapon-compatible skill is equipped.
// Zero Basic Guard fallback exists.
export function validateSkillCastAtTime(input: SkillCastValidationInput): SkillCastValidationResult {
  const baseDiscounted = input.skill
    ? computeEffectiveMpCost(input.skill.baseMpCost, input.mpCostReductionRate)
    : 0
  const safeTalentMult =
    typeof input.talentMpMultiplier === 'number' && Number.isFinite(input.talentMpMultiplier) && input.talentMpMultiplier > 0
      ? input.talentMpMultiplier
      : 1
  const effectiveMpCost = input.skill ? Math.ceil(baseDiscounted * safeTalentMult) : 0

  if (input.slotKey === 'slotQ' && !isParryTaggedSkillDescriptor(input.skill)) {
    return {
      allowed: false,
      blockReason: 'not_learned',
      effectiveMpCost: 0,
      effectiveWeaponType: input.equippedWeaponType,
    }
  }

  const blockReason = evaluateBlockReason(input, effectiveMpCost)

  return {
    allowed: blockReason === null,
    blockReason,
    effectiveMpCost,
    effectiveWeaponType: input.equippedWeaponType,
  }
}

// Mid-Cast Swap check: cancels active channeling / pending multi-hit stages if weapon type no longer matches.
export function shouldCancelMidCastOnWeaponSwap(
  activeSkillRequirements: readonly SkillWeaponRequirement[],
  newEquippedWeaponType: WeaponMasteryKey,
): boolean {
  return !matchesEquippedWeapon(activeSkillRequirements, newEquippedWeaponType)
}

// Auto-Combat filter: omits [1..4] slots that fail weapon compatibility so AI never stalls spamming errors.
export function filterAutoCombatCastableSlots<T extends { readonly slotKey: SkillSlotKey; readonly skill: CastableSkillDescriptor | null }>(
  slots: readonly T[],
  equippedWeaponType: WeaponMasteryKey,
  betrayedSectIds?: readonly string[],
): readonly T[] {
  return slots.filter(
    (entry) =>
      entry.slotKey !== 'slotQ' &&
      entry.skill !== null &&
      !(entry.skill.sectExclusiveAffiliation && betrayedSectIds?.includes(entry.skill.sectExclusiveAffiliation)) &&
      matchesEquippedWeapon(entry.skill.requiredWeaponTypes, equippedWeaponType),
  )
}

export function isOffNaturePianxiang(
  skillPianxiang: PianxiangId,
  pianxiangTotals: ReadonlyPianxiangRecord | undefined,
  fallbackMainPianxiang: PianxiangId | null,
): boolean {
  if (pianxiangTotals) {
    const maxNatureVal = Math.max(
      pianxiangTotals.yin ?? 0,
      pianxiangTotals.rou ?? 0,
      pianxiangTotals.yang ?? 0,
      pianxiangTotals.gang ?? 0,
      pianxiangTotals.du ?? 0,
    )
    if (maxNatureVal > 1e-6) {
      const mainConsistentWithTotals =
        fallbackMainPianxiang === null || (pianxiangTotals[fallbackMainPianxiang] ?? 0) >= maxNatureVal - 1e-6
      if (mainConsistentWithTotals) {
        return (pianxiangTotals[skillPianxiang] ?? 0) < maxNatureVal - 1e-6
      }
      return skillPianxiang !== fallbackMainPianxiang
    }
    if (fallbackMainPianxiang === null) return false
  }
  return fallbackMainPianxiang !== null && skillPianxiang !== fallbackMainPianxiang
}

export function buildSkillSlotHudContract(input: {
  readonly validation: SkillCastValidationInput
  readonly unitMainPianxiang: PianxiangId | null
  readonly unitPianxiangTotals?: ReadonlyPianxiangRecord
  readonly exchangePianxiangActive: boolean
  readonly penaltyBypassReason?: string | null
}): SkillSlotHudContract {
  const res = validateSkillCastAtTime(input.validation)
  const skill = input.validation.skill
  const mismatchNature =
    skill !== null &&
    isOffNaturePianxiang(skill.pianxiangType, input.unitPianxiangTotals, input.unitMainPianxiang)
  const offNaturePenalty = mismatchNature && !input.exchangePianxiangActive

  return {
    slotKey: input.validation.slotKey,
    skillId: skill?.skillId ?? null,
    castBlockReason: res.blockReason,
    requiredWeaponTypes: skill ? [...skill.requiredWeaponTypes] : [],
    pianxiangType: skill?.pianxiangType ?? null,
    effectiveMpCost: res.effectiveMpCost,
    offNaturePenalty,
    exchangePianxiangActive: input.exchangePianxiangActive,
    penaltyBypassReason: mismatchNature && input.exchangePianxiangActive ? (input.penaltyBypassReason ?? 'EXCHANGE_PIANXIANG') : null,
    isParrySkill: isParryTaggedSkillDescriptor(skill),
  }
}
