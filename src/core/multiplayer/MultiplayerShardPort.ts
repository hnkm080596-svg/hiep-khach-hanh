// Hexagonal core port for M7 Multiplayer: shards, peer inspect cards, world chat,
// 1v1 non-lethal duels, 3-player co-op arenas, manual convoys, and Level A bounty.

import type { EquipmentSlice } from '../contracts/equipment'
import type { DungeonRewardSlice, PendingBattleRewardOffer } from '../contracts/dungeonReward'
import type {
  ActiveCoopSession,
  ActiveDuelSession,
  ActiveManualConvoy,
  MultiplayerSlice,
  PeerTransitionPhase,
  RemotePlayerInspectCard,
  RemotePlayerStance,
  ShardInfo,
  WorldChatMessage,
} from '../contracts/multiplayer'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { WuxiaContentSlice } from '../contracts/wuxiaContent'
import type { ZoneId } from '../foundation/ids'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { WorldRegionCategory, WorldZoneDef } from '../world/WorldMapContract'

export type TransportConnectionMode = 'local_authoritative' | 'remote_ws_supabase'

export interface MultiplayerActionResult<T = Record<string, unknown>> {
  readonly ok: boolean
  readonly reason?: string
  readonly data?: T
}

export interface DuelStepOutcome {
  readonly activeDuel: ActiveDuelSession | null
  readonly completed: boolean
  readonly winnerId: string | null
}

export interface CoopCompleteOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly session?: ActiveCoopSession
  readonly rewardOffer?: PendingBattleRewardOffer
}

export interface ConvoyDeliverOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly depositRefunded: number
  readonly creditedRewardSilver: number
  readonly cappedRemainder: number
}

export interface ConvoyRobberyOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly stolenSilver: number
  readonly satKhiAfter: number
  readonly wantedBountySilver: number
}

export interface WantedCaptureOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly confiscatedContrabandSilver: number
  readonly finePaidSilver: number
  readonly prisonDebuffUntilMs: number
  readonly satKhiAfter: number
}

export interface MultiplayerShardPort {
  listZoneShards(zoneId: ZoneId, regionCategory: WorldRegionCategory, nowMs: number): readonly ShardInfo[]
  joinZoneShard(input: {
    readonly zoneId: ZoneId
    readonly regionCategory: WorldRegionCategory
    readonly preferredShardId: string | null
    readonly nowMs: number
  }): ShardInfo
  listNearbyPeers(input: {
    readonly shardId: string
    readonly zoneId: ZoneId
    readonly localStance: RemotePlayerStance
    readonly player: PlayerSlice
    readonly sect: SectSlice
    readonly combat: CombatSlice
    readonly content: WuxiaContentSlice
  }): readonly RemotePlayerInspectCard[]
  postChatMessage(input: {
    readonly history: WorldChatMessage[]
    readonly senderName: string
    readonly sectId: string | null
    readonly channel: 'world' | 'shard' | 'sect'
    readonly text: string
    readonly nowMs: number
  }): WorldChatMessage[]
  sendDuelInvite(input: {
    readonly multiplayer: MultiplayerSlice
    readonly combat: CombatSlice
    readonly challengerId: string
    readonly challengerMaxHp: number
    readonly opponentId: string
    readonly opponentName: string
    readonly opponentMaxHp?: number
    readonly nowMs: number
  }): MultiplayerActionResult<ActiveDuelSession>
  acceptDuelInvite(input: {
    readonly multiplayer: MultiplayerSlice
    readonly nowMs: number
  }): MultiplayerActionResult<ActiveDuelSession>
  stepDuelSession(input: {
    readonly multiplayer: MultiplayerSlice
    readonly combat: CombatSlice
    readonly dtSeconds: number
    readonly nowMs: number
    readonly challengerStrikeDamage?: number
    readonly opponentStrikeDamage?: number
  }): DuelStepOutcome
  finishDuelSession(input: {
    readonly multiplayer: MultiplayerSlice
    readonly combat: CombatSlice
    readonly winnerId: string
    readonly nowMs: number
  }): MultiplayerActionResult<ActiveDuelSession>
  createCoopSession(input: {
    readonly multiplayer: MultiplayerSlice
    readonly dungeonId: string
    readonly leaderId: string
  }): MultiplayerActionResult<ActiveCoopSession>
  joinCoopMember(input: {
    readonly multiplayer: MultiplayerSlice
    readonly memberId: string
  }): MultiplayerActionResult<ActiveCoopSession>
  beginCoopStarting(input: {
    readonly multiplayer: MultiplayerSlice
    readonly baseBossHp: number
  }): MultiplayerActionResult<ActiveCoopSession>
  activateCoopArena(input: {
    readonly multiplayer: MultiplayerSlice
  }): MultiplayerActionResult<ActiveCoopSession>
  completeCoopSession(input: {
    readonly multiplayer: MultiplayerSlice
    readonly rewardSlice: DungeonRewardSlice
    readonly nowMs: number
  }): CoopCompleteOutcome
  startManualConvoy(input: {
    readonly multiplayer: MultiplayerSlice
    readonly equipment: EquipmentSlice
    readonly routeZoneId: ZoneId
    readonly depositSilver: number
    readonly cargoValueSilver: number
    readonly nowMs: number
  }): MultiplayerActionResult<ActiveManualConvoy>
  deliverManualConvoy(input: {
    readonly multiplayer: MultiplayerSlice
    readonly equipment: EquipmentSlice
    readonly profession: ProfessionEconomySlice
    readonly selfLucCanSum?: number
    readonly nowMs: number
  }): ConvoyDeliverOutcome
  initiateConvoyPkTelegraph(input: {
    readonly multiplayer: MultiplayerSlice
    readonly sect: SectSlice
    readonly sectRegistry: MartialSectRegistry
    readonly zone: WorldZoneDef
  }): MultiplayerActionResult<{ readonly telegraphSec: number }>
  triggerConvoyPkRobbery(input: {
    readonly multiplayer: MultiplayerSlice
    readonly sect: SectSlice
    readonly sectRegistry: MartialSectRegistry
    readonly zone: WorldZoneDef
    readonly targetConvoyCargoSilver: number
    readonly elapsedTelegraphSec: number
    readonly robberyFraction?: number
  }): ConvoyRobberyOutcome
  settleWantedCaptureLevelA(input: {
    readonly multiplayer: MultiplayerSlice
    readonly equipment: EquipmentSlice
    readonly sect: SectSlice
    readonly sectRegistry: MartialSectRegistry
    readonly fineSilver?: number
    readonly nowMs: number
  }): WantedCaptureOutcome
  tickOnlineSatKhiDecay(input: {
    readonly multiplayer: MultiplayerSlice
    readonly sect: SectSlice
    readonly sectRegistry: MartialSectRegistry
    readonly zone: WorldZoneDef
    readonly dtSeconds: number
  }): number
  syncPeerTransitionPhase?(input: {
    readonly multiplayer?: MultiplayerSlice | null
    readonly shardId?: string | null
    readonly peerId: string
    readonly phase: PeerTransitionPhase
    readonly arrivalOffsetMeters?: { readonly dx: number; readonly dz: number }
    readonly nowMs?: number
  }): void
}
