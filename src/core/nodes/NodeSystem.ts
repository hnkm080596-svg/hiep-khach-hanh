// Authoritative Node Tree and Shared Passive Pool manager (Rule A3 single owner).
// Stores node levels exclusively in combatTechniqueProgress / professionTechniqueProgress,
// unlocks Passives into the shared pool, supports full Respec with passive revocation,
// and enforces 4 + realmIndex passive slots bound strictly by passiveId (never slot index).

import type { HeartMethodNodeDef, ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

const BASE_PASSIVE_SLOT_COUNT = 4

export function getMaxPassiveSlotsForRealm(realmId: RealmId): number {
  return BASE_PASSIVE_SLOT_COUNT + getRealmTierIndex(realmId)
}

export interface NodeUpgradeResult {
  readonly ok: boolean
  readonly reason?:
    | 'node_not_found'
    | 'max_level_reached'
    | 'prerequisite_not_met'
    | 'insufficient_insight'
  readonly newLevel: number
  readonly insightSpent: number
  readonly insightRefundedByTalent: number
  readonly unlockedPassiveId?: string
}

export interface NodeRespecResult {
  readonly ok: boolean
  readonly refundedInsight: number
  readonly revokedPassiveIds: readonly string[]
}

export interface PassiveEquipResult {
  readonly ok: boolean
  readonly reason?: 'passive_not_unlocked' | 'already_equipped' | 'passive_slots_full' | 'not_equipped'
}

export function getOrCreateTechniqueProgress(
  recordMap: Record<string, { level: number; nodeLevels: Record<string, number> }>,
  techniqueId: string,
): { level: number; nodeLevels: Record<string, number> } {
  const existing = recordMap[techniqueId]
  if (existing) return existing
  const created = { level: 1, nodeLevels: {} }
  recordMap[techniqueId] = created
  return created
}

export function upgradeHeartMethodNode(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly scope: 'combat' | 'profession'
  readonly techniqueId: string
  readonly nodes: readonly HeartMethodNodeDef[]
  readonly nodeId: string
  readonly refundTriggerRoll?: number
  readonly refundChance?: number
  readonly refundFraction?: number
}): NodeUpgradeResult {
  const { playerSlice, progressionSlice, scope, techniqueId, nodes, nodeId } = input
  const node = nodes.find((n) => n.nodeId === nodeId)
  if (!node) {
    return { ok: false, reason: 'node_not_found', newLevel: 0, insightSpent: 0, insightRefundedByTalent: 0 }
  }

  const map =
    scope === 'combat'
      ? progressionSlice.combatTechniqueProgress
      : progressionSlice.professionTechniqueProgress
  const progress = getOrCreateTechniqueProgress(map, techniqueId)
  const currLevel = progress.nodeLevels[nodeId] ?? 0
  if (currLevel >= node.maxLevel) {
    return { ok: false, reason: 'max_level_reached', newLevel: currLevel, insightSpent: 0, insightRefundedByTalent: 0 }
  }

  for (const prereqId of node.prerequisiteNodeIds) {
    if ((progress.nodeLevels[prereqId] ?? 0) <= 0) {
      return { ok: false, reason: 'prerequisite_not_met', newLevel: currLevel, insightSpent: 0, insightRefundedByTalent: 0 }
    }
  }

  const cost = node.insightCostByLevel[currLevel] ?? 0
  if (playerSlice.insightCurrent < cost) {
    return { ok: false, reason: 'insufficient_insight', newLevel: currLevel, insightSpent: 0, insightRefundedByTalent: 0 }
  }

  playerSlice.insightCurrent = Number((playerSlice.insightCurrent - cost).toFixed(4))
  const nextLevel = currLevel + 1
  progress.nodeLevels[nodeId] = nextLevel

  let insightRefundedByTalent = 0
  const chance = input.refundChance ?? 0
  const frac = input.refundFraction ?? 0
  if (cost > 0 && chance > 0 && frac > 0 && (input.refundTriggerRoll ?? 1) < chance) {
    insightRefundedByTalent = Math.floor(cost * frac)
    playerSlice.insightCurrent = Number((playerSlice.insightCurrent + insightRefundedByTalent).toFixed(4))
  }

  let unlockedPassiveId: string | undefined
  if (node.kind === 'passive_unlock' && node.unlocksPassiveId) {
    unlockedPassiveId = node.unlocksPassiveId
    if (!progressionSlice.unlockedPassiveIds.includes(unlockedPassiveId)) {
      progressionSlice.unlockedPassiveIds.push(unlockedPassiveId)
    }
  }

  return {
    ok: true,
    newLevel: nextLevel,
    insightSpent: cost,
    insightRefundedByTalent,
    ...(unlockedPassiveId ? { unlockedPassiveId } : {}),
  }
}

export function respecHeartMethodNodes(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly scope: 'combat' | 'profession'
  readonly techniqueId: string
  readonly nodes: readonly HeartMethodNodeDef[]
}): NodeRespecResult {
  const { playerSlice, progressionSlice, scope, techniqueId, nodes } = input
  const map =
    scope === 'combat'
      ? progressionSlice.combatTechniqueProgress
      : progressionSlice.professionTechniqueProgress
  const progress = map[techniqueId]
  if (!progress) {
    return { ok: true, refundedInsight: 0, revokedPassiveIds: [] }
  }

  let refunded = 0
  const revokedPassiveIds: string[] = []
  for (const node of nodes) {
    const level = progress.nodeLevels[node.nodeId] ?? 0
    if (level <= 0) continue
    for (let i = 0; i < level; i += 1) {
      refunded += node.insightCostByLevel[i] ?? 0
    }
    if (node.kind === 'passive_unlock' && node.unlocksPassiveId) {
      revokedPassiveIds.push(node.unlocksPassiveId)
    }
  }

  progress.nodeLevels = {}
  if (refunded > 0) {
    playerSlice.insightCurrent = Number((playerSlice.insightCurrent + refunded).toFixed(4))
  }
  if (revokedPassiveIds.length > 0) {
    const revokedSet = new Set(revokedPassiveIds)
    progressionSlice.unlockedPassiveIds = progressionSlice.unlockedPassiveIds.filter(
      (id) => !revokedSet.has(id),
    )
    progressionSlice.equippedPassiveIds = progressionSlice.equippedPassiveIds.filter(
      (id) => !revokedSet.has(id),
    )
  }

  return { ok: true, refundedInsight: refunded, revokedPassiveIds }
}

export function equipSharedPassive(
  playerSlice: PlayerSlice,
  progressionSlice: ProgressionSlice,
  passiveId: string,
): PassiveEquipResult {
  if (!progressionSlice.unlockedPassiveIds.includes(passiveId)) {
    return { ok: false, reason: 'passive_not_unlocked' }
  }
  if (progressionSlice.equippedPassiveIds.includes(passiveId)) {
    return { ok: false, reason: 'already_equipped' }
  }
  const maxSlots = getMaxPassiveSlotsForRealm(playerSlice.realmId)
  if (progressionSlice.equippedPassiveIds.length >= maxSlots) {
    return { ok: false, reason: 'passive_slots_full' }
  }
  progressionSlice.equippedPassiveIds.push(passiveId)
  return { ok: true }
}

export function unequipSharedPassive(
  progressionSlice: ProgressionSlice,
  passiveId: string,
): PassiveEquipResult {
  const idx = progressionSlice.equippedPassiveIds.indexOf(passiveId)
  if (idx < 0) return { ok: false, reason: 'not_equipped' }
  progressionSlice.equippedPassiveIds.splice(idx, 1)
  return { ok: true }
}
