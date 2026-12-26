// Authoritative 3-player Co-op party contract (forming -> starting -> active -> cleared).
// Zero entry Stamina cost, zero tickets, 90s reconnect grace, and locked boss MaxHP on start.
// Grants a ClaimResourcePool (24h) PendingBattleRewardOffer ONLY upon reaching 'cleared'.

import { WUXIA_DUNGEONS_BY_ID } from '../../data/dungeons/wuxiaDungeonsCatalog'
import type { DungeonRewardSlice } from '../contracts/dungeonReward'
import {
  COOP_RECONNECT_GRACE_MS,
  MAX_COOP_PARTY_SIZE,
  activeCoopSessionSchema,
  type ActiveCoopSession,
  type MultiplayerSlice,
  type PeerTransitionPhase,
} from '../contracts/multiplayer'
import { createPendingRewardOffer } from '../reward/ClaimResourcePool'
import { computeDungeonBossHpMultiplier } from '../dungeon/DungeonPolicyV3'
import type { CoopCompleteOutcome, MultiplayerActionResult } from './MultiplayerShardPort'

export function createCoopSession(input: {
  readonly multiplayer: MultiplayerSlice
  readonly dungeonId: string
  readonly leaderId: string
}): MultiplayerActionResult<ActiveCoopSession> {
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }
  if (!dungeon.allowCoop) return { ok: false, reason: 'coop_not_supported_for_dungeon' }

  const existing = input.multiplayer.activeCoop
  if (existing && existing.status !== 'cleared' && existing.status !== 'failed') {
    return { ok: false, reason: 'coop_already_active' }
  }

  const session = activeCoopSessionSchema.parse({
    coopId: `coop_${input.dungeonId}_${input.leaderId}`,
    dungeonId: input.dungeonId,
    leaderId: input.leaderId,
    memberIds: [input.leaderId],
    status: 'forming',
    lockedBossMaxHp: 0,
    currentBossHp: 0,
    reconnectDeadlinesByMember: {},
    rewardOfferEmitted: false,
  })
  input.multiplayer.activeCoop = session
  return { ok: true, data: session }
}

export function joinCoopMember(input: {
  readonly multiplayer: MultiplayerSlice
  readonly memberId: string
}): MultiplayerActionResult<ActiveCoopSession> {
  const session = input.multiplayer.activeCoop
  if (!session || session.status !== 'forming') {
    return { ok: false, reason: 'coop_not_forming' }
  }
  if (session.memberIds.includes(input.memberId)) {
    return { ok: false, reason: 'member_already_in_party' }
  }
  if (session.memberIds.length >= MAX_COOP_PARTY_SIZE) {
    return { ok: false, reason: 'coop_party_full' }
  }
  session.memberIds.push(input.memberId)
  return { ok: true, data: session }
}

export function beginCoopStarting(input: {
  readonly multiplayer: MultiplayerSlice
  readonly baseBossHp: number
  readonly worldMode?: 'solo' | 'online_hub' | 'coop_instance'
}): MultiplayerActionResult<ActiveCoopSession> {
  const session = input.multiplayer.activeCoop
  if (!session || session.status !== 'forming') {
    return { ok: false, reason: 'coop_not_forming' }
  }
  const safeBase = Number.isFinite(input.baseBossHp) && input.baseBossHp > 0 ? input.baseBossHp : 1_000
  const humanPlayerCount = Math.max(1, session.memberIds.length)
  const partyScale = computeDungeonBossHpMultiplier({
    worldMode: input.worldMode ?? 'coop_instance',
    humanPlayerCount,
  })
  const lockedHp = Math.max(1, Math.round(safeBase * partyScale))
  session.status = 'starting'
  session.memberTransitionPhases = Object.fromEntries(session.memberIds.map((id) => [id, 'butterfly_arriving' as const]))
  session.lockedBossMaxHp = lockedHp
  session.currentBossHp = lockedHp
  return { ok: true, data: session }
}

export function activateCoopArena(
  multiplayer: MultiplayerSlice,
): MultiplayerActionResult<ActiveCoopSession> {
  const session = multiplayer.activeCoop
  if (!session || session.status !== 'starting') {
    return { ok: false, reason: 'coop_not_starting' }
  }
  session.status = 'active'
  return { ok: true, data: session }
}

export function markCoopMemberDisconnected(input: {
  readonly multiplayer: MultiplayerSlice
  readonly memberId: string
  readonly nowMs: number
}): MultiplayerActionResult<ActiveCoopSession> {
  const session = input.multiplayer.activeCoop
  if (!session || !session.memberIds.includes(input.memberId)) {
    return { ok: false, reason: 'coop_member_not_found' }
  }
  session.reconnectDeadlinesByMember[input.memberId] =
    Math.max(0, input.nowMs) + COOP_RECONNECT_GRACE_MS
  return { ok: true, data: session }
}

export function reconnectCoopMember(input: {
  readonly multiplayer: MultiplayerSlice
  readonly memberId: string
  readonly nowMs: number
}): MultiplayerActionResult<ActiveCoopSession> {
  const session = input.multiplayer.activeCoop
  if (!session) return { ok: false, reason: 'no_coop_session' }
  const deadline = session.reconnectDeadlinesByMember[input.memberId]
  if (deadline === undefined) return { ok: false, reason: 'member_not_disconnected' }
  if (input.nowMs > deadline) return { ok: false, reason: 'reconnect_grace_expired' }
  delete session.reconnectDeadlinesByMember[input.memberId]
  return { ok: true, data: session }
}

export function completeCoopSession(input: {
  readonly multiplayer: MultiplayerSlice
  readonly rewardSlice: DungeonRewardSlice
  readonly nowMs: number
}): CoopCompleteOutcome {
  const session = input.multiplayer.activeCoop
  if (!session || session.status !== 'active') {
    return { ok: false, reason: 'coop_not_active' }
  }
  if (session.rewardOfferEmitted) {
    return { ok: false, reason: 'coop_reward_already_emitted' }
  }
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(session.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }

  session.status = 'cleared'
  session.currentBossHp = 0
  session.rewardOfferEmitted = true
  input.multiplayer.coopClears += 1

  const offer = createPendingRewardOffer({
    slice: input.rewardSlice,
    sourceKind: 'dungeon',
    sourceId: dungeon.dungeonId,
    titleKey: dungeon.nameKey,
    baseStaminaCost: dungeon.baseStaminaCost,
    zoneTierIndex: dungeon.zoneTierIndex,
    rewards: dungeon.rewards,
    rareRollPending: true,
    nowMs: input.nowMs,
  })
  return { ok: true, session, rewardOffer: offer }
}

export function setCoopMemberTransitionPhase(input: {
  readonly multiplayer: MultiplayerSlice
  readonly memberId: string
  readonly phase: PeerTransitionPhase
}): MultiplayerActionResult<ActiveCoopSession> {
  const session = input.multiplayer.activeCoop
  if (!session) return { ok: false, reason: 'no_active_coop' }
  if (!session.memberIds.includes(input.memberId)) return { ok: false, reason: 'member_not_in_coop' }
  session.memberTransitionPhases = { ...(session.memberTransitionPhases ?? {}), [input.memberId]: input.phase }
  return { ok: true, data: session }
}
