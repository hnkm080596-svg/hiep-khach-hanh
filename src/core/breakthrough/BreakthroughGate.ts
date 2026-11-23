// Pillar 3 Breakthrough Gate: pure insight-based eligibility, quality evaluation,
// zero-permadeath retreat, and F5-safe overworldAnchor + talent-roll idempotency.

import {
  ALL_TALENTS_BY_ID,
  GREAT_WISDOM_TALENT_ID,
  ORDINARY_APTITUDE_TALENT_ID,
  STANDARD_TALENT_POOL_34,
} from '../../data/talents/talentPoolCatalog'
import type {
  BreakthroughGateEligibility,
  BreakthroughOutcome,
  BreakthroughPhaseId,
  BreakthroughQualityGrade,
  OverworldAnchor,
} from '../contracts/breakthrough'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { evaluateBreakthroughGateEligibility, getNextLiveRealmId } from '../cultivation/CultivationSystem'
import type { ElementType } from '../foundation/element'
import { LIVE_REALM_IDS, type RealmId } from '../foundation/realm'
import {
  rollBreakthroughTalentChoices,
  transformOrdinaryAptitudeIfEligible,
  type TalentRollCatalog,
} from '../talent/TalentSystem'

const DEFAULT_TALENT_CATALOG: TalentRollCatalog = {
  pool34: STANDARD_TALENT_POOL_34,
  ordinaryAptitudeId: ORDINARY_APTITUDE_TALENT_ID,
  greatWisdomId: GREAT_WISDOM_TALENT_ID,
  byId: ALL_TALENTS_BY_ID,
}

const QUALITY_RANK: Readonly<Record<BreakthroughQualityGrade, number>> = {
  pham: 0,
  huyen: 1,
  dia: 2,
  thien: 3,
  vo_song: 4,
}

export interface BeginBreakthroughParams {
  readonly equipmentSuppressed: boolean
  readonly extremeChallenge?: boolean
}

export interface BeginBreakthroughResult {
  readonly accepted: boolean
  readonly reason?: 'not_eligible' | 'max_realm_reached'
  readonly targetRealmId?: RealmId
  readonly phase?: Exclude<BreakthroughPhaseId, 'settled'>
  readonly waveIndex?: number
  readonly equipmentSuppressed?: boolean
  readonly anchor?: OverworldAnchor
}

export interface SettleBreakthroughParams {
  readonly player: PlayerSlice
  readonly progression: ProgressionSlice
  readonly world: WorldSlice
  readonly equipmentSuppressedCleared: boolean
  readonly activeProfessionElement?: ElementType | null
  readonly rng: () => number
}

export function evaluatePlayerBreakthroughGate(player: PlayerSlice): BreakthroughGateEligibility {
  return evaluateBreakthroughGateEligibility(player.realmId, player.totalInsightGained)
}

export function evaluateBreakthroughQuality(
  progression: ProgressionSlice,
  equipmentSuppressedCleared: boolean,
): { readonly score: number; readonly grade: BreakthroughQualityGrade } {
  const body = progression.bodyChapters
  const organSum = Object.values(body.fiveOrgansProgress).reduce((acc, v) => acc + v, 0)
  const score =
    Math.min(24, body.refinementTier * 4) +
    Math.min(24, body.unlockedMeridianIds.length * 3) +
    Math.min(18, body.nineTurnsSteps * 0.5) +
    Math.min(15, organSum) +
    Math.min(9, progression.completedHiddenBodyRealms.length * 3) +
    (equipmentSuppressedCleared ? 10 : 0)

  let grade: BreakthroughQualityGrade = 'pham'
  if (score >= 90) grade = 'vo_song'
  else if (score >= 72) grade = 'thien'
  else if (score >= 50) grade = 'dia'
  else if (score >= 25) grade = 'huyen'

  return { score: Math.round(score), grade }
}

function captureOverworldAnchor(world: WorldSlice): OverworldAnchor {
  if (world.savedOverworldAnchor) {
    return world.savedOverworldAnchor
  }
  const anchor: OverworldAnchor = {
    zoneId: world.currentZoneId,
    position: { x: world.position.x, y: world.position.y },
    facing: world.facing,
  }
  // Keep world.position unchanged while the player fights inside the arena.
  world.savedOverworldAnchor = anchor
  return anchor
}

function restoreAndClearAnchor(world: WorldSlice): void {
  if (world.savedOverworldAnchor) {
    world.currentZoneId = world.savedOverworldAnchor.zoneId
    world.position = {
      x: world.savedOverworldAnchor.position.x,
      y: world.savedOverworldAnchor.position.y,
    }
    world.facing = world.savedOverworldAnchor.facing
    world.savedOverworldAnchor = undefined
  }
}

export function beginBreakthroughAttempt(
  player: PlayerSlice,
  progression: ProgressionSlice,
  world: WorldSlice,
  params: BeginBreakthroughParams,
): BeginBreakthroughResult {
  const eligibility = evaluatePlayerBreakthroughGate(player)
  const extremeMode = params.extremeChallenge === true
  if (extremeMode && !eligibility.eligibleExtreme) {
    return { accepted: false, reason: 'not_eligible' }
  }
  if (!extremeMode && !eligibility.eligibleStandard) {
    return {
      accepted: false,
      reason: eligibility.nextRealmId === null ? 'max_realm_reached' : 'not_eligible',
    }
  }

  const targetRealmId = eligibility.nextRealmId ?? player.realmId
  const anchor = captureOverworldAnchor(world)
  const existing = progression.activeBreakthroughCheckpoint
  if (existing && existing.targetRealmId === targetRealmId) {
    return {
      accepted: true,
      targetRealmId: existing.targetRealmId,
      phase: existing.phase,
      waveIndex: existing.waveIndex,
      equipmentSuppressed: existing.equipmentSuppressed,
      anchor,
    }
  }

  const checkpoint = {
    targetRealmId,
    phase: 'mind_demon' as const,
    waveIndex: 1,
    equipmentSuppressed: params.equipmentSuppressed,
  }
  progression.activeBreakthroughCheckpoint = checkpoint

  return {
    accepted: true,
    targetRealmId,
    phase: checkpoint.phase,
    waveIndex: checkpoint.waveIndex,
    equipmentSuppressed: checkpoint.equipmentSuppressed,
    anchor,
  }
}

export function updateBreakthroughCheckpointProgress(
  progression: ProgressionSlice,
  phase: BreakthroughPhaseId,
  waveIndex: number,
): void {
  const cp = progression.activeBreakthroughCheckpoint
  if (!cp || phase === 'settled') return
  cp.phase = phase
  cp.waveIndex = Math.max(1, Math.min(9, Math.trunc(waveIndex)))
}

export function settleBreakthroughSuccess(params: SettleBreakthroughParams): BreakthroughOutcome {
  const { player, progression, world, equipmentSuppressedCleared, rng } = params
  const checkpoint = progression.activeBreakthroughCheckpoint
  const targetRealmId =
    checkpoint?.targetRealmId ?? getNextLiveRealmId(player.realmId) ?? player.realmId
  const suppressedCleared =
    equipmentSuppressedCleared || (checkpoint?.equipmentSuppressed ?? false)

  const prevRecord = progression.breakthroughHistory[targetRealmId]
  const alreadyRecordedForTarget = prevRecord !== undefined
  const evaluated = evaluateBreakthroughQuality(progression, suppressedCleared)

  const bestGrade =
    prevRecord && QUALITY_RANK[prevRecord.quality] > QUALITY_RANK[evaluated.grade]
      ? prevRecord.quality
      : evaluated.grade

  progression.breakthroughHistory[targetRealmId] = {
    quality: bestGrade,
    equipmentSuppressedCleared: (prevRecord?.equipmentSuppressedCleared ?? false) || suppressedCleared,
  }

  if (
    player.realmId !== targetRealmId &&
    (LIVE_REALM_IDS as readonly string[]).includes(targetRealmId)
  ) {
    player.realmId = targetRealmId
  }

  if (suppressedCleared) {
    transformOrdinaryAptitudeIfEligible(
      progression,
      ORDINARY_APTITUDE_TALENT_ID,
      GREAT_WISDOM_TALENT_ID,
      true,
    )
  }

  let unlockedTalentRollPending = false
  if (!alreadyRecordedForTarget && progression.pendingBreakthroughTalentChoices.length === 0) {
    const rolled = rollBreakthroughTalentChoices({
      progressionSlice: progression,
      catalog: DEFAULT_TALENT_CATALOG,
      activeProfessionElement: params.activeProfessionElement ?? null,
      roll01: rng,
    })
    unlockedTalentRollPending = rolled.length > 0
  } else if (progression.pendingBreakthroughTalentChoices.length > 0) {
    unlockedTalentRollPending = true
  }

  progression.activeBreakthroughCheckpoint = undefined
  restoreAndClearAnchor(world)

  return {
    status: 'victory',
    quality: bestGrade,
    nextRealmId: targetRealmId,
    equipmentSuppressedCleared: suppressedCleared,
    unlockedTalentRollPending,
    zeroPenalty: true,
  }
}

export function retreatBreakthrough(
  progression: ProgressionSlice,
  world: WorldSlice,
): BreakthroughOutcome {
  // Zero permadeath, zero item/stat/insight loss on retreat or defeat.
  progression.activeBreakthroughCheckpoint = undefined
  restoreAndClearAnchor(world)
  return {
    status: 'retreated',
    equipmentSuppressedCleared: false,
    unlockedTalentRollPending: false,
    zeroPenalty: true,
  }
}
