// Authoritative 4-chapter Body Progression & Hidden Extreme Body Realm controller (Ch. #6).
// Advances Body Refinement (6 tiers), Eight Meridians, Nine-Turns Qi (36 steps),
// Five Organs (5x3=15), and aggregates derived combat StatModifiers.

import type { EquipmentSlice } from '../contracts/equipment'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { StatKey, StatModifier } from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

export interface BodyStepOutcome {
  readonly ok: boolean
  readonly reason?:
    | 'max_reached'
    | 'realm_not_reached'
    | 'sub_tier_too_low'
    | 'already_unlocked'
    | 'insufficient_insight'
    | 'insufficient_material'
    | 'blocked_in_combat'
  readonly completedHiddenBodyRealm?: RealmId
}

export function advanceBodyRefinementTier(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly nextTierInsightCost: number
  readonly maxTier?: number
}): BodyStepOutcome {
  const { playerSlice, progressionSlice, nextTierInsightCost } = input
  const maxTier = input.maxTier ?? 6
  if (progressionSlice.bodyChapters.refinementTier >= maxTier) {
    return { ok: false, reason: 'max_reached' }
  }
  if (playerSlice.insightCurrent < nextTierInsightCost) {
    return { ok: false, reason: 'insufficient_insight' }
  }
  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - nextTierInsightCost).toFixed(4))
  progressionSlice.bodyChapters.refinementTier += 1
  return { ok: true }
}

export function unlockMeridianNode(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly meridianId: string
  readonly requiredSubTier: number
  readonly materialId: string
  readonly materialCost: number
  readonly insightCost: number
  readonly currentSubTier: number
}): BodyStepOutcome {
  const { playerSlice, progressionSlice, equipmentSlice, meridianId } = input
  if (getRealmTierIndex(playerSlice.realmId) < 1) {
    return { ok: false, reason: 'realm_not_reached' }
  }
  if (progressionSlice.bodyChapters.unlockedMeridianIds.includes(meridianId)) {
    return { ok: false, reason: 'already_unlocked' }
  }
  if (input.currentSubTier < input.requiredSubTier) {
    return { ok: false, reason: 'sub_tier_too_low' }
  }
  if (playerSlice.insightCurrent < input.insightCost) {
    return { ok: false, reason: 'insufficient_insight' }
  }
  const ownedMat = equipmentSlice.materials[input.materialId] ?? 0
  if (ownedMat < input.materialCost) {
    return { ok: false, reason: 'insufficient_material' }
  }
  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - input.insightCost).toFixed(4))
  equipmentSlice.materials[input.materialId] = ownedMat - input.materialCost
  progressionSlice.bodyChapters.unlockedMeridianIds.push(meridianId)
  return { ok: true }
}

export function advanceNineTurnsStep(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly insightCost: number
  readonly maxSteps?: number
}): BodyStepOutcome {
  const { playerSlice, progressionSlice, insightCost } = input
  if (getRealmTierIndex(playerSlice.realmId) < 2) {
    return { ok: false, reason: 'realm_not_reached' }
  }
  if (progressionSlice.bodyChapters.nineTurnsSteps >= (input.maxSteps ?? 36)) {
    return { ok: false, reason: 'max_reached' }
  }
  if (playerSlice.insightCurrent < insightCost) {
    return { ok: false, reason: 'insufficient_insight' }
  }
  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - insightCost).toFixed(4))
  progressionSlice.bodyChapters.nineTurnsSteps += 1
  return { ok: true }
}

export function advanceFiveOrganGrade(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly organId: string
  readonly insightCost: number
  readonly maxGrade?: number
}): BodyStepOutcome {
  const { playerSlice, progressionSlice, organId, insightCost } = input
  if (getRealmTierIndex(playerSlice.realmId) < 3) {
    return { ok: false, reason: 'realm_not_reached' }
  }
  const curr = progressionSlice.bodyChapters.fiveOrgansProgress[organId] ?? 0
  if (curr >= (input.maxGrade ?? 3)) {
    return { ok: false, reason: 'max_reached' }
  }
  if (playerSlice.insightCurrent < insightCost) {
    return { ok: false, reason: 'insufficient_insight' }
  }
  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - insightCost).toFixed(4))
  progressionSlice.bodyChapters.fiveOrgansProgress[organId] = curr + 1
  return { ok: true }
}

export function advanceHiddenBodyTrialStep(input: {
  readonly progressionSlice: ProgressionSlice
  readonly realmId: RealmId
  readonly targetSteps: number
}): BodyStepOutcome {
  const { progressionSlice, realmId, targetSteps } = input
  const curr = progressionSlice.bodyChapters.hiddenExtremeProgress[realmId] ?? 0
  if (curr >= targetSteps) {
    return { ok: false, reason: 'max_reached' }
  }
  const next = curr + 1
  progressionSlice.bodyChapters.hiddenExtremeProgress[realmId] = next
  if (next >= targetSteps && !progressionSlice.completedHiddenBodyRealms.includes(realmId)) {
    progressionSlice.completedHiddenBodyRealms.push(realmId)
    return { ok: true, completedHiddenBodyRealm: realmId }
  }
  return { ok: true }
}

export function aggregateBodyStatModifiers(input: {
  readonly progressionSlice: ProgressionSlice
  readonly refinementTiers: readonly { readonly tier: number; readonly modifiers: readonly StatModifier[] }[]
  readonly meridians: readonly { readonly meridianId: string; readonly modifiers: readonly StatModifier[] }[]
  readonly organs: readonly { readonly organId: string; readonly statKey: StatKey; readonly flatPerGrade: number }[]
}): StatModifier[] {
  const mods: StatModifier[] = []
  const { bodyChapters } = input.progressionSlice

  for (const tierDef of input.refinementTiers) {
    if (bodyChapters.refinementTier >= tierDef.tier) {
      mods.push(...tierDef.modifiers)
    }
  }
  for (const mer of input.meridians) {
    if (bodyChapters.unlockedMeridianIds.includes(mer.meridianId)) {
      mods.push(...mer.modifiers)
    }
  }
  if (bodyChapters.nineTurnsSteps > 0) {
    mods.push({
      id: 'body_nine_turns_might',
      sourceId: 'nine_turns_qi',
      sourceType: 'realm',
      stat: 'might',
      flat: bodyChapters.nineTurnsSteps * 18,
    })
  }
  for (const organ of input.organs) {
    const grade = bodyChapters.fiveOrgansProgress[organ.organId] ?? 0
    if (grade > 0) {
      mods.push({
        id: `body_organ_${organ.organId}`,
        sourceId: 'five_organs',
        sourceType: 'realm',
        stat: organ.statKey,
        flat: organ.flatPerGrade * grade,
      })
    }
  }
  return mods
}
