// Authoritative M7 World Shard assigner (town 40-50, wilderness/convoy_road 15-20, sect_hub 40),
// Wuxia-only Peer Inspect cards (0 pathwayId, vo_mon_* packs), and <= 30 world chat ring buffer.

import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import {
  REMOTE_PLAYER_STANCES,
  SECT_HUB_SHARD_CAPACITY,
  SHARD_LEASE_TTL_MS,
  TOWN_SHARD_MAX_CAPACITY,
  TOWN_SHARD_MIN_CAPACITY,
  WILDERNESS_SHARD_MAX_CAPACITY,
  WILDERNESS_SHARD_MIN_CAPACITY,
  WORLD_CHAT_MAX_MESSAGES,
  remotePlayerInspectCardSchema,
  shardInfoSchema,
  worldChatMessageSchema,
  type RemotePlayerInspectCard,
  type RemotePlayerStance,
  type ShardInfo,
  type WorldChatMessage,
} from '../contracts/multiplayer'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import { DEFAULT_STARTER_OUTFIT_ID, type WuxiaContentSlice } from '../contracts/wuxiaContent'
import type { ZoneId } from '../foundation/ids'
import type { WorldRegionCategory } from '../world/WorldMapContract'

interface RegionCapacityBounds {
  readonly min: number
  readonly max: number
  readonly defaultMax: number
}

function resolveRegionShardCapacityBounds(
  category: WorldRegionCategory,
): RegionCapacityBounds {
  if (category === 'wilderness' || category === 'convoy_road') {
    return {
      min: WILDERNESS_SHARD_MIN_CAPACITY,
      max: WILDERNESS_SHARD_MAX_CAPACITY,
      defaultMax: 18,
    }
  }
  if (category === 'sect_hub') {
    return {
      min: SECT_HUB_SHARD_CAPACITY,
      max: SECT_HUB_SHARD_CAPACITY,
      defaultMax: SECT_HUB_SHARD_CAPACITY,
    }
  }
  return {
    min: TOWN_SHARD_MIN_CAPACITY,
    max: TOWN_SHARD_MAX_CAPACITY,
    defaultMax: 45,
  }
}

export function buildDefaultZoneShards(
  zoneId: ZoneId,
  regionCategory: WorldRegionCategory,
  nowMs: number,
): ShardInfo[] {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const bounds = resolveRegionShardCapacityBounds(regionCategory)
  const initialCount = regionCategory === 'town' || regionCategory === 'sect_hub' ? 12 : 6
  return [
    shardInfoSchema.parse({
      shardId: `${zoneId}#1`,
      zoneId,
      regionCategory,
      activePlayers: Math.min(bounds.defaultMax, initialCount),
      maxPlayers: bounds.defaultMax,
      leaseExpiresAtMs: safeNow + SHARD_LEASE_TTL_MS,
    }),
  ]
}

export function assignZoneShard(input: {
  readonly zoneId: ZoneId
  readonly regionCategory: WorldRegionCategory
  readonly preferredShardId: string | null
  readonly shards: ShardInfo[]
  readonly nowMs: number
}): ShardInfo {
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  const bounds = resolveRegionShardCapacityBounds(input.regionCategory)
  const zoneShards = input.shards.filter((s) => s.zoneId === input.zoneId)

  if (input.preferredShardId) {
    const preferred = zoneShards.find((s) => s.shardId === input.preferredShardId)
    if (preferred && preferred.activePlayers < preferred.maxPlayers) {
      const updated = shardInfoSchema.parse({
        ...preferred,
        activePlayers: preferred.activePlayers + 1,
        leaseExpiresAtMs: safeNow + SHARD_LEASE_TTL_MS,
      })
      replaceShardInList(input.shards, updated)
      return updated
    }
  }

  const available = zoneShards.find((s) => s.activePlayers < s.maxPlayers)
  if (available) {
    const updated = shardInfoSchema.parse({
      ...available,
      activePlayers: available.activePlayers + 1,
      leaseExpiresAtMs: safeNow + SHARD_LEASE_TTL_MS,
    })
    replaceShardInList(input.shards, updated)
    return updated
  }

  const nextIndex = zoneShards.length + 1
  const created = shardInfoSchema.parse({
    shardId: `${input.zoneId}#${nextIndex}`,
    zoneId: input.zoneId,
    regionCategory: input.regionCategory,
    activePlayers: 1,
    maxPlayers: bounds.defaultMax,
    leaseExpiresAtMs: safeNow + SHARD_LEASE_TTL_MS,
  })
  input.shards.push(created)
  return created
}

function replaceShardInList(shards: ShardInfo[], updated: ShardInfo): void {
  const idx = shards.findIndex((s) => s.shardId === updated.shardId)
  if (idx >= 0) {
    shards[idx] = updated
  }
}

function buildLocalPlayerInspectCard(input: {
  readonly peerId: string
  readonly displayName: string
  readonly zoneId: ZoneId
  readonly stance: RemotePlayerStance
  readonly player: PlayerSlice
  readonly sect: SectSlice
  readonly combat: CombatSlice
  readonly content: WuxiaContentSlice
}): RemotePlayerInspectCard {
  const validStance = REMOTE_PLAYER_STANCES.includes(input.stance) ? input.stance : 'peaceful'
  return remotePlayerInspectCardSchema.parse({
    peerId: input.peerId,
    displayName: input.displayName,
    realmId: input.player.realmId,
    martialSectId: input.sect.activeSectId,
    equippedCombatKitId: input.combat.equippedCombatKitId,
    equippedOutfitId: input.content.cosmeticGacha.equippedOutfitId,
    spritePackId: input.player.spritePackId,
    equippedTitleId: input.content.equippedTitleId,
    stance: validStance,
    satKhi: input.sect.satKhi,
    zoneId: input.zoneId,
  })
}

export function buildNearbyWuxiaPeerCards(input: {
  readonly shardId: string
  readonly zoneId: ZoneId
  readonly localStance: RemotePlayerStance
  readonly player: PlayerSlice
  readonly sect: SectSlice
  readonly combat: CombatSlice
  readonly content: WuxiaContentSlice
}): RemotePlayerInspectCard[] {
  const localCard = buildLocalPlayerInspectCard({
    peerId: `local@${input.shardId}`,
    displayName: 'Hiep Khach',
    zoneId: input.zoneId,
    stance: input.localStance,
    player: input.player,
    sect: input.sect,
    combat: input.combat,
    content: input.content,
  })
  const peerTwo = remotePlayerInspectCardSchema.parse({
    peerId: `peer_vo_mon_1@${input.shardId}`,
    displayName: 'Tieu Su Muoi',
    realmId: input.player.realmId,
    martialSectId: null,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    equippedOutfitId: DEFAULT_STARTER_OUTFIT_ID,
    spritePackId: 'vo_mon_nu_dd001',
    equippedTitleId: null,
    stance: 'walk',
    satKhi: 0,
    zoneId: input.zoneId,
  })
  const peerThree = remotePlayerInspectCardSchema.parse({
    peerId: `peer_vo_mon_2@${input.shardId}`,
    displayName: 'Luu Lang Tieu Su',
    realmId: 'innate',
    martialSectId: null,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    equippedOutfitId: DEFAULT_STARTER_OUTFIT_ID,
    spritePackId: 'vo_mon_nam_ba026',
    equippedTitleId: null,
    stance: 'mount',
    satKhi: 0,
    zoneId: input.zoneId,
  })
  return [localCard, peerTwo, peerThree]
}

export function appendWorldChatMessage(input: {
  readonly history: WorldChatMessage[]
  readonly senderName: string
  readonly sectId: string | null
  readonly channel: 'world' | 'shard' | 'sect'
  readonly text: string
  readonly nowMs: number
  readonly sequenceCounter?: number
}): WorldChatMessage[] {
  const trimmed = input.text.trim().slice(0, 240)
  if (!trimmed) return [...input.history]
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  const seq = input.sequenceCounter ?? input.history.length + 1
  const msg = worldChatMessageSchema.parse({
    messageId: `chat_${safeNow}_${seq}`,
    senderName: input.senderName.trim() || 'Vo Danh Khach',
    sectId: input.sectId,
    channel: input.channel,
    text: trimmed,
    sentAtMs: safeNow,
  })
  const next = [...input.history, msg]
  return next.length > WORLD_CHAT_MAX_MESSAGES
    ? next.slice(next.length - WORLD_CHAT_MAX_MESSAGES)
    : next
}
