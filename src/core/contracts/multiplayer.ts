// Pure TypeScript and Zod contracts for Milestone M7 Multiplayer:
// Shards (40-50 town / 15-20 wilderness-road), 1v1 Non-Lethal Duel (1 HP floor),
// 3-player Co-op (24h ClaimResourcePool, 0 tickets), Manual Convoy PK, and Level A Bounty.

import { z } from 'zod'
import { preprocessCharacterNameNfc } from '../foundation/characterName'
import { REALM_IDS } from '../foundation/realm'
import type { WorldRegionCategory } from '../world/WorldMapContract'

const WORLD_REGION_CATEGORIES: readonly [WorldRegionCategory, ...WorldRegionCategory[]] = [
  'town',
  'wilderness',
  'convoy_road',
  'sect_hub',
  'homestead',
]

export const REMOTE_PLAYER_STANCES = ['walk', 'mount', 'peaceful', 'combat'] as const
export type RemotePlayerStance = (typeof REMOTE_PLAYER_STANCES)[number]
export const PEER_TRANSITION_PHASES = ['active', 'butterfly_arriving', 'reforming'] as const
export type PeerTransitionPhase = (typeof PEER_TRANSITION_PHASES)[number]

export const TOWN_SHARD_MIN_CAPACITY = 40
export const TOWN_SHARD_MAX_CAPACITY = 50
export const WILDERNESS_SHARD_MIN_CAPACITY = 15
export const WILDERNESS_SHARD_MAX_CAPACITY = 20
export const SECT_HUB_SHARD_CAPACITY = 40
export const SHARD_LEASE_TTL_MS = 45_000
export const WORLD_CHAT_MAX_MESSAGES = 30

export const DUEL_HP_FLOOR = 1
export const DUEL_INVITE_TTL_MS = 20_000
export const DUEL_COUNTDOWN_SEC = 3
export const DUEL_MAX_SEC = 180
export const DUEL_COOLDOWN_MS = 60_000

export const MAX_COOP_PARTY_SIZE = 3
export const COOP_RECONNECT_GRACE_MS = 90_000

export const NOVICE_CONVOY_ROAD_ZONE_ID = 'road_so_cap_giang_nam'
export const HIEM_DIA_CONVOY_ROAD_ZONE_ID = 'road_hiem_dia_tay_nam'
export const PK_WARMUP_TELEGRAPH_SEC = 3
export const CONVOY_ROBBERY_FRACTION = 0.55
export const CONVOY_ROBBERY_SAT_KHI_PENALTY = 100
export const SAT_KHI_DECAY_INTERVAL_SEC = 600
export const SAT_KHI_DECAY_STEP = 10
export const PRISON_DEBUFF_DURATION_MS = 300_000

export const remotePlayerInspectCardSchema = z
  .object({
    peerId: z.string().min(1),
    displayName: z.preprocess(preprocessCharacterNameNfc, z.string().min(1)),
    realmId: z.enum(REALM_IDS),
    martialSectId: z.string().min(1).nullable(),
    equippedCombatKitId: z.string().min(1),
    equippedOutfitId: z.string().min(1),
    spritePackId: z.string().min(1),
    equippedTitleId: z.string().min(1).nullable(),
    stance: z.enum(REMOTE_PLAYER_STANCES),
    satKhi: z.number().finite().nonnegative(),
    zoneId: z.string().min(1),
    transitionPhase: z.enum(PEER_TRANSITION_PHASES).default('active'),
    arrivalOffsetMeters: z.object({ dx: z.number().finite(), dz: z.number().finite() }).optional(),
  })
  .strict()

export type RemotePlayerInspectCard = z.infer<typeof remotePlayerInspectCardSchema>

export const shardInfoSchema = z
  .object({
    shardId: z.string().min(1),
    zoneId: z.string().min(1),
    regionCategory: z.enum(WORLD_REGION_CATEGORIES),
    activePlayers: z.number().int().nonnegative(),
    maxPlayers: z.number().int().positive(),
    leaseExpiresAtMs: z.number().finite().nonnegative(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const isSmall = s.regionCategory === 'wilderness' || s.regionCategory === 'convoy_road'
    const minCap = isSmall ? WILDERNESS_SHARD_MIN_CAPACITY : TOWN_SHARD_MIN_CAPACITY
    const maxCap = isSmall
      ? WILDERNESS_SHARD_MAX_CAPACITY
      : s.regionCategory === 'sect_hub'
        ? SECT_HUB_SHARD_CAPACITY
        : TOWN_SHARD_MAX_CAPACITY
    if (s.maxPlayers < minCap || s.maxPlayers > maxCap) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxPlayers'],
        message: `maxPlayers (${s.maxPlayers}) outside ${s.regionCategory} range [${minCap}, ${maxCap}]`,
      })
    }
    if (s.activePlayers > s.maxPlayers) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['activePlayers'],
        message: `activePlayers (${s.activePlayers}) exceeds maxPlayers (${s.maxPlayers})`,
      })
    }
  })

export type ShardInfo = z.infer<typeof shardInfoSchema>

export const activeManualConvoySchema = z
  .object({
    convoyId: z.string().min(1),
    routeZoneId: z.string().min(1),
    pvpEnabled: z.boolean(),
    depositSilver: z.number().int().nonnegative(),
    cargoValueSilver: z.number().int().positive(),
    progress01: z.number().finite().min(0).max(1),
    pkTelegraphRemainingSec: z.number().finite().min(0).max(PK_WARMUP_TELEGRAPH_SEC),
    robbedFraction: z.number().finite().min(0).max(1),
  })
  .strict()

export type ActiveManualConvoy = z.infer<typeof activeManualConvoySchema>

export const activeDuelSessionSchema = z
  .object({
    duelId: z.string().min(1),
    duelMode: z.enum(['pvp', 'ghost_ai']).default('pvp'),
    challengerId: z.string().min(1),
    opponentId: z.string().min(1),
    opponentName: z.string().min(1),
    status: z.enum(['invite', 'countdown', 'active', 'finished']),
    inviteExpiresAtMs: z.number().finite().nonnegative(),
    countdownRemainingSec: z.number().finite().nonnegative(),
    elapsedSec: z.number().finite().nonnegative().max(DUEL_MAX_SEC),
    challengerHp: z.number().finite().min(DUEL_HP_FLOOR),
    opponentHp: z.number().finite().min(DUEL_HP_FLOOR),
    preDuelHpRatio: z.number().finite().min(0).max(1),
    preDuelMpRatio: z.number().finite().min(0).max(1),
    winnerId: z.string().min(1).nullable(),
  })
  .strict()

export type ActiveDuelSession = z.infer<typeof activeDuelSessionSchema>

export const activeCoopSessionSchema = z
  .object({
    coopId: z.string().min(1),
    dungeonId: z.string().min(1),
    leaderId: z.string().min(1),
    memberIds: z.array(z.string().min(1)).min(1).max(MAX_COOP_PARTY_SIZE),
    status: z.enum(['forming', 'starting', 'active', 'cleared', 'failed']),
    lockedBossMaxHp: z.number().int().nonnegative(),
    currentBossHp: z.number().int().nonnegative(),
    reconnectDeadlinesByMember: z.record(z.string().min(1), z.number().finite().nonnegative()),
    rewardOfferEmitted: z.boolean(),
    memberTransitionPhases: z.record(z.string().min(1), z.enum(PEER_TRANSITION_PHASES)).default({}),
  })
  .strict()

export type ActiveCoopSession = z.infer<typeof activeCoopSessionSchema>

export const worldChatMessageSchema = z
  .object({
    messageId: z.string().min(1),
    senderName: z.string().min(1),
    sectId: z.string().min(1).nullable(),
    channel: z.enum(['world', 'shard', 'sect']),
    text: z.string().min(1).max(240),
    sentAtMs: z.number().finite().nonnegative(),
  })
  .strict()

export type WorldChatMessage = z.infer<typeof worldChatMessageSchema>

export const multiplayerSliceSchema = z
  .object({
    preferredShardId: z.string().min(1).nullable(),
    activeConvoy: activeManualConvoySchema.nullable(),
    stolenContrabandSilver: z.number().int().nonnegative(),
    wantedBountySilver: z.number().int().nonnegative(),
    prisonDebuffUntilMs: z.number().finite().nonnegative(),
    duelWins: z.number().int().nonnegative(),
    duelCooldownUntilMs: z.number().finite().nonnegative(),
    coopClears: z.number().int().nonnegative(),
    satKhiDecayAccumSec: z.number().finite().nonnegative(),
    worldChatHistory: z.array(worldChatMessageSchema).max(WORLD_CHAT_MAX_MESSAGES),
    activeDuel: activeDuelSessionSchema.nullable().default(null),
    activeCoop: activeCoopSessionSchema.nullable().default(null),
  })
  .strict()

export type MultiplayerSlice = z.infer<typeof multiplayerSliceSchema>

export function createDefaultMultiplayerSlice(): MultiplayerSlice {
  return {
    preferredShardId: null,
    activeConvoy: null,
    stolenContrabandSilver: 0,
    wantedBountySilver: 0,
    prisonDebuffUntilMs: 0,
    duelWins: 0,
    duelCooldownUntilMs: 0,
    coopClears: 0,
    satKhiDecayAccumSec: 0,
    worldChatHistory: [],
    activeDuel: null,
    activeCoop: null,
  }
}
