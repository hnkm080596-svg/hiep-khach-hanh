// Client multiplayer transport service wrapping core MultiplayerShardPort.
// Defaults cleanly to LocalAuthoritativeShardHub and prepares WebSocket/Supabase remote mode for Step 2 UI wiring.

import { LocalAuthoritativeShardHub } from '@/core/multiplayer/LocalAuthoritativeShardHub'
import type {
  MultiplayerShardPort,
  TransportConnectionMode,
} from '@/core/multiplayer/MultiplayerShardPort'

export class WorldMultiplayerClientService implements MultiplayerShardPort {
  private readonly localHub = new LocalAuthoritativeShardHub()
  private transportMode: TransportConnectionMode = 'local_authoritative'
  private remoteEndpointUrl: string | null = null
  private connected = true

  async connectLocalOrRemote(
    mode: TransportConnectionMode,
    endpointUrl?: string,
  ): Promise<TransportConnectionMode> {
    if (mode === 'remote_ws_supabase' && endpointUrl && endpointUrl.trim().length > 0) {
      this.transportMode = 'remote_ws_supabase'
      this.remoteEndpointUrl = endpointUrl.trim()
      this.connected = true
      return this.transportMode
    }
    this.transportMode = 'local_authoritative'
    this.remoteEndpointUrl = null
    this.connected = true
    return this.transportMode
  }

  getTransportMode(): TransportConnectionMode {
    return this.transportMode
  }

  getRemoteEndpointUrl(): string | null {
    return this.remoteEndpointUrl
  }

  isConnected(): boolean {
    return this.connected
  }

  getPort(): MultiplayerShardPort {
    return this.localHub
  }

  listZoneShards: MultiplayerShardPort['listZoneShards'] = (zoneId, regionCategory, nowMs) =>
    this.localHub.listZoneShards(zoneId, regionCategory, nowMs)

  joinZoneShard: MultiplayerShardPort['joinZoneShard'] = (input) =>
    this.localHub.joinZoneShard(input)

  listNearbyPeers: MultiplayerShardPort['listNearbyPeers'] = (input) =>
    this.localHub.listNearbyPeers(input)

  postChatMessage: MultiplayerShardPort['postChatMessage'] = (input) =>
    this.localHub.postChatMessage(input)

  sendDuelInvite: MultiplayerShardPort['sendDuelInvite'] = (input) =>
    this.localHub.sendDuelInvite(input)

  acceptDuelInvite: MultiplayerShardPort['acceptDuelInvite'] = (input) =>
    this.localHub.acceptDuelInvite(input)

  stepDuelSession: MultiplayerShardPort['stepDuelSession'] = (input) =>
    this.localHub.stepDuelSession(input)

  finishDuelSession: MultiplayerShardPort['finishDuelSession'] = (input) =>
    this.localHub.finishDuelSession(input)

  createCoopSession: MultiplayerShardPort['createCoopSession'] = (input) =>
    this.localHub.createCoopSession(input)

  joinCoopMember: MultiplayerShardPort['joinCoopMember'] = (input) =>
    this.localHub.joinCoopMember(input)

  beginCoopStarting: MultiplayerShardPort['beginCoopStarting'] = (input) =>
    this.localHub.beginCoopStarting(input)

  activateCoopArena: MultiplayerShardPort['activateCoopArena'] = (input) =>
    this.localHub.activateCoopArena(input)

  completeCoopSession: MultiplayerShardPort['completeCoopSession'] = (input) =>
    this.localHub.completeCoopSession(input)

  startManualConvoy: MultiplayerShardPort['startManualConvoy'] = (input) =>
    this.localHub.startManualConvoy(input)

  deliverManualConvoy: MultiplayerShardPort['deliverManualConvoy'] = (input) =>
    this.localHub.deliverManualConvoy(input)

  initiateConvoyPkTelegraph: MultiplayerShardPort['initiateConvoyPkTelegraph'] = (input) =>
    this.localHub.initiateConvoyPkTelegraph(input)

  triggerConvoyPkRobbery: MultiplayerShardPort['triggerConvoyPkRobbery'] = (input) =>
    this.localHub.triggerConvoyPkRobbery(input)

  settleWantedCaptureLevelA: MultiplayerShardPort['settleWantedCaptureLevelA'] = (input) =>
    this.localHub.settleWantedCaptureLevelA(input)

  tickOnlineSatKhiDecay: MultiplayerShardPort['tickOnlineSatKhiDecay'] = (input) =>
    this.localHub.tickOnlineSatKhiDecay(input)

  syncPeerTransitionPhase: NonNullable<MultiplayerShardPort['syncPeerTransitionPhase']> = (input) =>
    this.localHub.syncPeerTransitionPhase(input)
}
