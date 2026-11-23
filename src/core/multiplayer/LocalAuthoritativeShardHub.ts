// Local authoritative in-memory implementation of MultiplayerShardPort.
// Unifies shards, peer inspect cards, chat, 1v1 duel, 3-player co-op, manual convoy PK,
// Level A bounty capture, and online Sat Khi decay for headless & offline-capable client play.

import type { ShardInfo } from '../contracts/multiplayer'
import type { ZoneId } from '../foundation/ids'
import type { WorldRegionCategory } from '../world/WorldMapContract'
import {
  activateCoopArena,
  beginCoopStarting,
  completeCoopSession,
  createCoopSession,
  joinCoopMember,
} from './CoopArenaSessionContract'
import {
  deliverManualConvoy,
  initiateConvoyPkTelegraph,
  settleWantedCaptureLevelA,
  startManualConvoy,
  tickOnlineSatKhiDecay,
  triggerConvoyPkRobbery,
} from './ConvoyEscortPvpSystem'
import {
  acceptDuelInvite,
  finishDuelSession,
  sendDuelInvite,
  stepDuelSession,
} from './DuelSessionStateMachine'
import type { MultiplayerShardPort } from './MultiplayerShardPort'
import {
  appendWorldChatMessage,
  assignZoneShard,
  buildDefaultZoneShards,
  buildNearbyWuxiaPeerCards,
} from './WorldShardAssigner'

export class LocalAuthoritativeShardHub implements MultiplayerShardPort {
  private readonly shardsByZone = new Map<ZoneId, ShardInfo[]>()
  private chatSequence = 0

  listZoneShards(
    zoneId: ZoneId,
    regionCategory: WorldRegionCategory,
    nowMs: number,
  ): readonly ShardInfo[] {
    const list = this.ensureZoneShards(zoneId, regionCategory, nowMs)
    return list.map((s) => ({ ...s }))
  }

  joinZoneShard(input: {
    readonly zoneId: ZoneId
    readonly regionCategory: WorldRegionCategory
    readonly preferredShardId: string | null
    readonly nowMs: number
  }): ShardInfo {
    const shards = this.ensureZoneShards(input.zoneId, input.regionCategory, input.nowMs)
    return assignZoneShard({
      zoneId: input.zoneId,
      regionCategory: input.regionCategory,
      preferredShardId: input.preferredShardId,
      shards,
      nowMs: input.nowMs,
    })
  }

  listNearbyPeers: MultiplayerShardPort['listNearbyPeers'] = (input) =>
    buildNearbyWuxiaPeerCards(input)

  postChatMessage: MultiplayerShardPort['postChatMessage'] = (input) => {
    this.chatSequence += 1
    return appendWorldChatMessage({
      ...input,
      sequenceCounter: this.chatSequence,
    })
  }

  sendDuelInvite: MultiplayerShardPort['sendDuelInvite'] = (input) => sendDuelInvite(input)
  acceptDuelInvite: MultiplayerShardPort['acceptDuelInvite'] = (input) =>
    acceptDuelInvite(input.multiplayer, input.nowMs)
  stepDuelSession: MultiplayerShardPort['stepDuelSession'] = (input) => stepDuelSession(input)
  finishDuelSession: MultiplayerShardPort['finishDuelSession'] = (input) =>
    finishDuelSession(input)

  createCoopSession: MultiplayerShardPort['createCoopSession'] = (input) =>
    createCoopSession(input)
  joinCoopMember: MultiplayerShardPort['joinCoopMember'] = (input) => joinCoopMember(input)
  beginCoopStarting: MultiplayerShardPort['beginCoopStarting'] = (input) =>
    beginCoopStarting(input)
  activateCoopArena: MultiplayerShardPort['activateCoopArena'] = (input) =>
    activateCoopArena(input.multiplayer)
  completeCoopSession: MultiplayerShardPort['completeCoopSession'] = (input) =>
    completeCoopSession(input)

  startManualConvoy: MultiplayerShardPort['startManualConvoy'] = (input) =>
    startManualConvoy(input)
  deliverManualConvoy: MultiplayerShardPort['deliverManualConvoy'] = (input) =>
    deliverManualConvoy(input)
  initiateConvoyPkTelegraph: MultiplayerShardPort['initiateConvoyPkTelegraph'] = (input) =>
    initiateConvoyPkTelegraph(input)
  triggerConvoyPkRobbery: MultiplayerShardPort['triggerConvoyPkRobbery'] = (input) =>
    triggerConvoyPkRobbery(input)
  settleWantedCaptureLevelA: MultiplayerShardPort['settleWantedCaptureLevelA'] = (input) =>
    settleWantedCaptureLevelA(input)
  tickOnlineSatKhiDecay: MultiplayerShardPort['tickOnlineSatKhiDecay'] = (input) =>
    tickOnlineSatKhiDecay(input)

  private ensureZoneShards(
    zoneId: ZoneId,
    regionCategory: WorldRegionCategory,
    nowMs: number,
  ): ShardInfo[] {
    let existing = this.shardsByZone.get(zoneId)
    if (!existing) {
      existing = buildDefaultZoneShards(zoneId, regionCategory, nowMs)
      this.shardsByZone.set(zoneId, existing)
    }
    return existing
  }
}
