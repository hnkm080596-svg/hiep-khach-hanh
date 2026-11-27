// Domain manager for the 3 Heart Method slots (Cultivation, Combat Box, Profession)
// enforcing single CombatKit authority on combatSlice, sect exclusivity, and weekly profession cooldown.

import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import type {
  CombatHeartMethodDef,
  CultivationHeartMethodDef,
  ProfessionHeartMethodDef,
  ProgressionSlice,
} from '../contracts/progression'
import { createDefaultQualificationProfile } from '../contracts/qualifications'
import { createDefaultDaCauQuyenProgress } from './DaCauQuyenMastery'

export function createDefaultProgressionSlice(
  starterCombatKitId = VO_MON_BASIC_KIT_ID,
): ProgressionSlice {
  return {
    equippedHeartMethods: {
      cultivationId: 'cultivation_vo_mon_basic',
      professionId: null,
    },
    ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic'],
    ownedCombatHeartMethodIds: [starterCombatKitId],
    ownedProfessionHeartMethodIds: [],
    combatTechniqueProgress: {
      [starterCombatKitId]: { level: 1, nodeLevels: {} },
    },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 0,
      unlockedMeridianIds: [],
      nineTurnsSteps: 0,
      fiveOrgansProgress: {},
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 0, successesToday: 0 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: false,
    breakthroughHistory: {},
    qualifications: createDefaultQualificationProfile(),
    daCauQuyen: createDefaultDaCauQuyenProgress(),
  }
}
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import { getOrCreateTechniqueProgress } from '../nodes/NodeSystem'

const MS_PER_DAY = 86_400_000
const DAYS_PER_WEEK = 7
// Offset epoch (1970-01-01 was Thursday) by +3 days so Monday 00:00 UTC starts a new bucket.
const MONDAY_EPOCH_OFFSET_DAYS = 3

function computeUtcWeekBucket(wallNowMs: number): number {
  const safeMs = Number.isFinite(wallNowMs) && wallNowMs >= 0 ? wallNowMs : 0
  const utcDays = Math.floor(safeMs / MS_PER_DAY)
  return Math.floor((utcDays + MONDAY_EPOCH_OFFSET_DAYS) / DAYS_PER_WEEK)
}

function getNextUtcWeekStartMs(currentWeekBucket: number): number {
  const nextUtcDays = (currentWeekBucket + 1) * DAYS_PER_WEEK - MONDAY_EPOCH_OFFSET_DAYS
  return Math.max(0, nextUtcDays * MS_PER_DAY)
}

export interface HeartMethodSwitchResult {
  readonly ok: boolean
  readonly reason?:
    | 'not_owned'
    | 'sect_exclusive_locked'
    | 'already_equipped'
    | 'weekly_cooldown_active'
    | 'max_level_reached'
    | 'insufficient_combat_exp'
    | 'insufficient_insight'
}

export interface ProfessionCooldownStatus {
  readonly canSwitchNow: boolean
  readonly currentWeekBucket: number
  readonly nextSwitchAvailableAtMs: number
}

function getProfessionSwitchCooldownStatus(
  progressionSlice: ProgressionSlice,
  wallNowMs: number,
): ProfessionCooldownStatus {
  const currentWeekBucket = computeUtcWeekBucket(wallNowMs)
  const activeProf = progressionSlice.equippedHeartMethods.professionId
  const lastSwitch = progressionSlice.lastProfessionSwitchWeekBucket
  const blocked = activeProf !== null && lastSwitch >= currentWeekBucket
  return {
    canSwitchNow: !blocked,
    currentWeekBucket,
    nextSwitchAvailableAtMs: blocked ? getNextUtcWeekStartMs(currentWeekBucket) : wallNowMs,
  }
}

export function equipCultivationHeartMethod(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly method: CultivationHeartMethodDef
}): HeartMethodSwitchResult {
  const { playerSlice, progressionSlice, method } = input
  if (!progressionSlice.ownedCultivationHeartMethodIds.includes(method.id)) {
    return { ok: false, reason: 'not_owned' }
  }
  if (method.sectExclusive && method.requiredSectId !== playerSlice.sectId) {
    return { ok: false, reason: 'sect_exclusive_locked' }
  }
  if (progressionSlice.equippedHeartMethods.cultivationId === method.id) {
    return { ok: false, reason: 'already_equipped' }
  }
  // Changing cultivation method keeps all previously settled Ngu Can intact.
  progressionSlice.equippedHeartMethods.cultivationId = method.id
  playerSlice.insightPerSecondBase = method.insightPerSecond
  return { ok: true }
}

export function equipCombatHeartMethodBox(input: {
  readonly playerSlice: PlayerSlice
  readonly combatSlice: CombatSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatBox: CombatHeartMethodDef
}): HeartMethodSwitchResult {
  const { playerSlice, combatSlice, progressionSlice, combatBox } = input
  if (!progressionSlice.ownedCombatHeartMethodIds.includes(combatBox.id)) {
    return { ok: false, reason: 'not_owned' }
  }
  if (combatBox.sectExclusive && combatBox.requiredSectId !== playerSlice.sectId) {
    return { ok: false, reason: 'sect_exclusive_locked' }
  }
  if (combatSlice.equippedCombatKitId === combatBox.id) {
    return { ok: false, reason: 'already_equipped' }
  }

  const progress = getOrCreateTechniqueProgress(
    progressionSlice.combatTechniqueProgress,
    combatBox.id,
  )
  combatSlice.equippedCombatKitId = combatBox.id
  const nextSkillLevels: Record<string, number> = {}
  for (const skill of combatBox.skills) {
    nextSkillLevels[skill.skillId] = Math.min(10, Math.max(1, progress.level))
  }
  combatSlice.skillLevels = nextSkillLevels
  return { ok: true }
}

function computeCombatBoxLevelCosts(nextLevel: number): {
  readonly combatExpCost: number
  readonly insightCost: number
} {
  const safeNext = Math.max(2, Math.floor(nextLevel))
  return {
    combatExpCost: safeNext * 60,
    insightCost: safeNext * 30,
  }
}

export function upgradeCombatHeartMethodLevel(input: {
  readonly playerSlice: PlayerSlice
  readonly combatSlice: CombatSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatBox: CombatHeartMethodDef
}): HeartMethodSwitchResult {
  const { playerSlice, combatSlice, progressionSlice, combatBox } = input
  if (!progressionSlice.ownedCombatHeartMethodIds.includes(combatBox.id)) {
    return { ok: false, reason: 'not_owned' }
  }
  const progress = getOrCreateTechniqueProgress(
    progressionSlice.combatTechniqueProgress,
    combatBox.id,
  )
  if (progress.level >= combatBox.maxLevel) {
    return { ok: false, reason: 'max_level_reached' }
  }

  const { combatExpCost, insightCost } = computeCombatBoxLevelCosts(progress.level + 1)
  if (playerSlice.combatExp < combatExpCost) {
    return { ok: false, reason: 'insufficient_combat_exp' }
  }
  if (playerSlice.insightCurrent < insightCost) {
    return { ok: false, reason: 'insufficient_insight' }
  }

  playerSlice.combatExp = Number((playerSlice.combatExp - combatExpCost).toFixed(4))
  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - insightCost).toFixed(4))
  progress.level += 1

  if (combatSlice.equippedCombatKitId === combatBox.id) {
    const nextSkillLevels: Record<string, number> = {}
    for (const skill of combatBox.skills) {
      nextSkillLevels[skill.skillId] = Math.min(10, Math.max(1, progress.level))
    }
    combatSlice.skillLevels = nextSkillLevels
  }
  return { ok: true }
}

export function unlockProfessionHeartMethod(input: {
  readonly progressionSlice: ProgressionSlice
  readonly professionMethod: ProfessionHeartMethodDef
}): { readonly ok: boolean; readonly reason?: 'already_owned' } {
  const { progressionSlice, professionMethod } = input
  if (progressionSlice.ownedProfessionHeartMethodIds.includes(professionMethod.id)) {
    return { ok: false, reason: 'already_owned' }
  }
  progressionSlice.ownedProfessionHeartMethodIds.push(professionMethod.id)
  getOrCreateTechniqueProgress(progressionSlice.professionTechniqueProgress, professionMethod.id)
  return { ok: true }
}

export function switchProfessionHeartMethod(input: {
  readonly progressionSlice: ProgressionSlice
  readonly professionMethod: ProfessionHeartMethodDef
  readonly wallNowMs: number
}): HeartMethodSwitchResult {
  const { progressionSlice, professionMethod, wallNowMs } = input
  if (!progressionSlice.ownedProfessionHeartMethodIds.includes(professionMethod.id)) {
    return { ok: false, reason: 'not_owned' }
  }
  const currId = progressionSlice.equippedHeartMethods.professionId
  if (currId === professionMethod.id) {
    return { ok: false, reason: 'already_equipped' }
  }
  const cooldown = getProfessionSwitchCooldownStatus(progressionSlice, wallNowMs)
  if (currId !== null && !cooldown.canSwitchNow) {
    return { ok: false, reason: 'weekly_cooldown_active' }
  }

  getOrCreateTechniqueProgress(progressionSlice.professionTechniqueProgress, professionMethod.id)
  if (currId !== null) {
    progressionSlice.lastProfessionSwitchWeekBucket = cooldown.currentWeekBucket
  }
  progressionSlice.equippedHeartMethods.professionId = professionMethod.id
  return { ok: true }
}
