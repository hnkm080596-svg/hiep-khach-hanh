// Unit tests for WorldMultiplayerClientService transport wrapper & MultiplayerShardPort forwarding.

import { describe, expect, it } from 'vitest'
import { TOWN_SHARD_MAX_CAPACITY, TOWN_SHARD_MIN_CAPACITY } from '@/core/contracts/multiplayer'
import { WorldMultiplayerClientService } from './WorldMultiplayerClientService'

describe('WorldMultiplayerClientService', () => {
  it('connects in local_authoritative and remote_ws_supabase modes and forwards shard queries', async () => {
    const service = new WorldMultiplayerClientService()
    expect(service.getTransportMode()).toBe('local_authoritative')
    expect(service.isConnected()).toBe(true)

    const modeRemote = await service.connectLocalOrRemote(
      'remote_ws_supabase',
      'https://example.supabase.co/realtime/v1',
    )
    expect(modeRemote).toBe('remote_ws_supabase')
    expect(service.getRemoteEndpointUrl()).toBe('https://example.supabase.co/realtime/v1')

    const modeLocal = await service.connectLocalOrRemote('local_authoritative')
    expect(modeLocal).toBe('local_authoritative')
    expect(service.getRemoteEndpointUrl()).toBeNull()

    const shards = service.getPort().listZoneShards('town_gia_hung', 'town', 10_000)
    expect(shards[0]?.maxPlayers).toBeGreaterThanOrEqual(TOWN_SHARD_MIN_CAPACITY)
    expect(shards[0]?.maxPlayers).toBeLessThanOrEqual(TOWN_SHARD_MAX_CAPACITY)
  })
})
