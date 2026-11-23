// Authoritative M7 Multiplayer, 1v1 Non-Lethal Duel, 3-Player Co-op, Manual Convoy,
// PK Telegraph/Robbery, Level A Capture, and Online Sat Khi decay handlers (Rule A13 pure).

import {
  createDefaultMultiplayerSlice,
  type ActiveCoopSession,
  type ActiveDuelSession,
  type ActiveManualConvoy,
  type MultiplayerSlice,
  type RemotePlayerInspectCard,
  type RemotePlayerStance,
  type ShardInfo,
  type WorldChatMessage,
} from '../contracts/multiplayer'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { ZoneId } from '../foundation/ids'
import { isZoneConvoyPvpEnabled } from '../multiplayer/ConvoyEscortPvpSystem'
import { applyDuelStrike } from '../multiplayer/DuelSessionStateMachine'
import type { MultiplayerShardPort } from '../multiplayer/MultiplayerShardPort'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { WorldRegionCategory, WorldZoneDef } from '../world/WorldMapContract'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent, getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'
import { ensureM6SlicePresent } from './SessionM6Actions'

export type M7ActionCommand =
  | { readonly kind: 'join_shard'; readonly shardId?: string | null }
  | {
      readonly kind: 'post_chat'
      readonly senderName: string
      readonly channel: 'world' | 'shard' | 'sect'
      readonly text: string
    }
  | {
      readonly kind: 'duel_invite'
      readonly opponentId: string
      readonly opponentName: string
      readonly opponentMaxHp?: number
      readonly challengerMaxHp?: number
    }
  | { readonly kind: 'duel_accept' }
  | { readonly kind: 'duel_strike'; readonly target: 'challenger' | 'opponent'; readonly rawDamage: number }
  | { readonly kind: 'duel_finish'; readonly winnerId: string }
  | { readonly kind: 'coop_create'; readonly dungeonId: string; readonly leaderId?: string }
  | { readonly kind: 'coop_join'; readonly memberId: string }
  | { readonly kind: 'coop_begin_starting'; readonly baseBossHp?: number }
  | { readonly kind: 'coop_activate' }
  | { readonly kind: 'coop_complete' }
  | {
      readonly kind: 'convoy_start'
      readonly routeZoneId: ZoneId
      readonly depositSilver: number
      readonly cargoValueSilver: number
    }
  | { readonly kind: 'convoy_advance'; readonly deltaProgress01: number }
  | { readonly kind: 'convoy_deliver' }
  | { readonly kind: 'convoy_pk_telegraph' }
  | {
      readonly kind: 'convoy_pk_robbery'
      readonly targetConvoyCargoSilver: number
      readonly elapsedTelegraphSec: number
      readonly robberyFraction?: number
    }
  | { readonly kind: 'wanted_capture_level_a'; readonly fineSilver?: number }

export interface M7UiSnapshot {
  readonly currentZoneId: ZoneId
  readonly regionCategory: WorldRegionCategory
  readonly isSafeZone: boolean
  readonly pvpEnabledInCurrentZone: boolean
  readonly preferredShardId: string | null
  readonly shards: readonly ShardInfo[]
  readonly nearbyPeers: readonly RemotePlayerInspectCard[]
  readonly worldChatHistory: readonly WorldChatMessage[]
  readonly activeConvoy: ActiveManualConvoy | null
  readonly fastTravelLockedByConvoy: boolean
  readonly stolenContrabandSilver: number
  readonly wantedBountySilver: number
  readonly prisonDebuffUntilMs: number
  readonly satKhi: number
  readonly duelWins: number
  readonly duelCooldownUntilMs: number
  readonly activeDuel: ActiveDuelSession | null
  readonly coopClears: number
  readonly activeCoop: ActiveCoopSession | null
}

export interface M7ActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly details?: Record<string, unknown>
}

export function ensureM7SlicePresent(slices: SaveV1SlicesBundle): MultiplayerSlice {
  if (!slices.multiplayer) slices.multiplayer = createDefaultMultiplayerSlice()
  return slices.multiplayer
}

export function execStepM7OnlineRuntime(input: {
  readonly slices: SaveV1SlicesBundle
  readonly hub: MultiplayerShardPort
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
  readonly dtSeconds: number
  readonly nowMs: number
}): void {
  const sect = input.slices.sect
  const m = input.slices.multiplayer
  if (
    (!sect || sect.satKhi <= 0) &&
    !m?.activeDuel &&
    !(m?.activeConvoy && m.activeConvoy.pkTelegraphRemainingSec > 0)
  ) {
    return
  }
  const multiplayer = ensureM7SlicePresent(input.slices)
  const resolvedSect = ensureSectSlicePresent(input.slices)
  input.hub.tickOnlineSatKhiDecay({
    multiplayer,
    sect: resolvedSect,
    sectRegistry: input.sectRegistry,
    zone: input.zone,
    dtSeconds: input.dtSeconds,
  })
  if (multiplayer.activeDuel) {
    input.hub.stepDuelSession({
      multiplayer,
      combat: input.slices.combat,
      dtSeconds: input.dtSeconds,
      nowMs: input.nowMs,
    })
  }
  if (multiplayer.activeConvoy && multiplayer.activeConvoy.pkTelegraphRemainingSec > 0) {
    multiplayer.activeConvoy.pkTelegraphRemainingSec = Math.max(
      0,
      multiplayer.activeConvoy.pkTelegraphRemainingSec - Math.max(0, input.dtSeconds),
    )
  }
}

export function execGetM7Snapshot(
  slices: SaveV1SlicesBundle,
  hub: MultiplayerShardPort,
  defaultZone: WorldZoneDef,
  nowMs: number,
): M7UiSnapshot {
  const multiplayer = ensureM7SlicePresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const content = ensureM5SlicePresent(slices, nowMs)
  const zone = getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
  const regionCategory: WorldRegionCategory = zone.regionCategory ?? (zone.isSafeZone ? 'town' : 'wilderness')
  const shards = hub.listZoneShards(zone.id, regionCategory, nowMs)
  const shardId = multiplayer.preferredShardId ?? shards[0]?.shardId ?? `${zone.id}#1`
  const localStance: RemotePlayerStance = slices.combat.autoCombatEnabled ? 'combat' : 'peaceful'
  const nearbyPeers = hub.listNearbyPeers({
    shardId,
    zoneId: zone.id,
    localStance,
    player: slices.player,
    sect,
    combat: slices.combat,
    content,
  })
  return {
    currentZoneId: zone.id,
    regionCategory,
    isSafeZone: zone.isSafeZone,
    pvpEnabledInCurrentZone: isZoneConvoyPvpEnabled(zone.id, zone),
    preferredShardId: shardId,
    shards: structuredClone([...shards]),
    nearbyPeers: structuredClone([...nearbyPeers]),
    worldChatHistory: structuredClone(multiplayer.worldChatHistory),
    activeConvoy: multiplayer.activeConvoy ? structuredClone(multiplayer.activeConvoy) : null,
    fastTravelLockedByConvoy: Boolean(multiplayer.activeConvoy),
    stolenContrabandSilver: multiplayer.stolenContrabandSilver,
    wantedBountySilver: multiplayer.wantedBountySilver,
    prisonDebuffUntilMs: multiplayer.prisonDebuffUntilMs,
    satKhi: sect.satKhi,
    duelWins: multiplayer.duelWins,
    duelCooldownUntilMs: multiplayer.duelCooldownUntilMs,
    activeDuel: multiplayer.activeDuel ? structuredClone(multiplayer.activeDuel) : null,
    coopClears: multiplayer.coopClears,
    activeCoop: multiplayer.activeCoop ? structuredClone(multiplayer.activeCoop) : null,
  }
}

function handleDuelAction(
  slices: SaveV1SlicesBundle,
  multiplayer: MultiplayerSlice,
  hub: MultiplayerShardPort,
  cmd: Extract<M7ActionCommand, { kind: 'duel_invite' | 'duel_accept' | 'duel_strike' | 'duel_finish' }>,
  nowMs: number,
): M7ActionResult {
  if (cmd.kind === 'duel_invite') {
    const defaultMaxHp = Math.max(100, Math.round(250 + slices.player.baseStats.vitality * 20))
    const r = hub.sendDuelInvite({
      multiplayer,
      combat: slices.combat,
      challengerId: 'local_player',
      challengerMaxHp: cmd.challengerMaxHp ?? defaultMaxHp,
      opponentId: cmd.opponentId,
      opponentName: cmd.opponentName,
      opponentMaxHp: cmd.opponentMaxHp,
      nowMs,
    })
    return r.ok ? { ok: true, details: { duelId: r.data?.duelId } } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'duel_accept') {
    const r = hub.acceptDuelInvite({ multiplayer, nowMs })
    return r.ok ? { ok: true } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'duel_strike') {
    const out = applyDuelStrike({
      multiplayer,
      combat: slices.combat,
      target: cmd.target,
      rawDamage: cmd.rawDamage,
      nowMs,
    })
    return { ok: true, details: { completed: out.completed, winnerId: out.winnerId } }
  }
  const r = hub.finishDuelSession({ multiplayer, combat: slices.combat, winnerId: cmd.winnerId, nowMs })
  return r.ok ? { ok: true } : { ok: false, reason: r.reason }
}

function handleCoopAction(
  slices: SaveV1SlicesBundle,
  multiplayer: MultiplayerSlice,
  hub: MultiplayerShardPort,
  cmd: Extract<
    M7ActionCommand,
    { kind: 'coop_create' | 'coop_join' | 'coop_begin_starting' | 'coop_activate' | 'coop_complete' }
  >,
  nowMs: number,
): M7ActionResult {
  if (cmd.kind === 'coop_create') {
    const r = hub.createCoopSession({ multiplayer, dungeonId: cmd.dungeonId, leaderId: cmd.leaderId ?? 'local_player' })
    return r.ok ? { ok: true, details: { coopId: r.data?.coopId } } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'coop_join') {
    const r = hub.joinCoopMember({ multiplayer, memberId: cmd.memberId })
    return r.ok ? { ok: true } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'coop_begin_starting') {
    const r = hub.beginCoopStarting({ multiplayer, baseBossHp: cmd.baseBossHp ?? 5_000 })
    return r.ok ? { ok: true, details: { lockedBossMaxHp: r.data?.lockedBossMaxHp } } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'coop_activate') {
    const r = hub.activateCoopArena({ multiplayer })
    return r.ok ? { ok: true } : { ok: false, reason: r.reason }
  }
  const rewardSlice = ensureM6SlicePresent(slices, nowMs)
  const out = hub.completeCoopSession({ multiplayer, rewardSlice, nowMs })
  return out.ok
    ? { ok: true, details: { offerId: out.rewardOffer?.offerId } }
    : { ok: false, reason: out.reason }
}

function handleConvoyAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly multiplayer: MultiplayerSlice
  readonly hub: MultiplayerShardPort
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
  readonly cmd: Extract<
    M7ActionCommand,
    | { kind: 'convoy_start' }
    | { kind: 'convoy_advance' }
    | { kind: 'convoy_deliver' }
    | { kind: 'convoy_pk_telegraph' }
    | { kind: 'convoy_pk_robbery' }
    | { kind: 'wanted_capture_level_a' }
  >
  readonly nowMs: number
}): M7ActionResult {
  const { slices, multiplayer, hub, sectRegistry, zone, cmd, nowMs } = input
  const { equipment } = ensureM2SlicesPresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const sect = ensureSectSlicePresent(slices)
  if (cmd.kind === 'convoy_start') {
    const r = hub.startManualConvoy({
      multiplayer,
      equipment,
      routeZoneId: cmd.routeZoneId,
      depositSilver: cmd.depositSilver,
      cargoValueSilver: cmd.cargoValueSilver,
      nowMs,
    })
    return r.ok ? { ok: true, details: { pvpEnabled: r.data?.pvpEnabled } } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'convoy_advance') {
    if (!multiplayer.activeConvoy) return { ok: false, reason: 'no_active_convoy' }
    multiplayer.activeConvoy.progress01 = Math.max(0, Math.min(1, multiplayer.activeConvoy.progress01 + cmd.deltaProgress01))
    return { ok: true, details: { progress01: multiplayer.activeConvoy.progress01 } }
  }
  if (cmd.kind === 'convoy_deliver') {
    const r = hub.deliverManualConvoy({
      multiplayer,
      equipment,
      profession: professionEconomy,
      realmId: slices.player.realmId,
      nowMs,
    })
    return r.ok ? { ok: true, details: { creditedRewardSilver: r.creditedRewardSilver, depositRefunded: r.depositRefunded } } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'convoy_pk_telegraph') {
    const r = hub.initiateConvoyPkTelegraph({ multiplayer, sect, sectRegistry, zone })
    return r.ok ? { ok: true, details: r.data } : { ok: false, reason: r.reason }
  }
  if (cmd.kind === 'convoy_pk_robbery') {
    const r = hub.triggerConvoyPkRobbery({
      multiplayer,
      sect,
      sectRegistry,
      zone,
      targetConvoyCargoSilver: cmd.targetConvoyCargoSilver,
      elapsedTelegraphSec: cmd.elapsedTelegraphSec,
      robberyFraction: cmd.robberyFraction,
    })
    return r.ok ? { ok: true, details: { stolenSilver: r.stolenSilver, satKhiAfter: r.satKhiAfter, wantedBountySilver: r.wantedBountySilver } } : { ok: false, reason: r.reason }
  }
  const r = hub.settleWantedCaptureLevelA({ multiplayer, equipment, sect, sectRegistry, fineSilver: cmd.fineSilver, nowMs })
  return r.ok
    ? { ok: true, details: { confiscatedContrabandSilver: r.confiscatedContrabandSilver, finePaidSilver: r.finePaidSilver, prisonDebuffUntilMs: r.prisonDebuffUntilMs } }
    : { ok: false, reason: r.reason }
}

export function execPerformM7Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly hub: MultiplayerShardPort
  readonly sectRegistry: MartialSectRegistry
  readonly defaultZone: WorldZoneDef
  readonly cmd: M7ActionCommand
  readonly nowMs: number
}): M7ActionResult {
  const { slices, hub, sectRegistry, defaultZone, cmd, nowMs } = input
  const multiplayer = ensureM7SlicePresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const zone = getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
  if (cmd.kind === 'join_shard') {
    const category: WorldRegionCategory = zone.regionCategory ?? (zone.isSafeZone ? 'town' : 'wilderness')
    const shard = hub.joinZoneShard({ zoneId: zone.id, regionCategory: category, preferredShardId: cmd.shardId ?? null, nowMs })
    multiplayer.preferredShardId = shard.shardId
    return { ok: true, details: { shardId: shard.shardId, maxPlayers: shard.maxPlayers } }
  }
  if (cmd.kind === 'post_chat') {
    multiplayer.worldChatHistory = hub.postChatMessage({
      history: multiplayer.worldChatHistory,
      senderName: cmd.senderName,
      sectId: sect.activeSectId,
      channel: cmd.channel,
      text: cmd.text,
      nowMs,
    })
    return { ok: true }
  }
  if (cmd.kind === 'duel_invite' || cmd.kind === 'duel_accept' || cmd.kind === 'duel_strike' || cmd.kind === 'duel_finish') {
    return handleDuelAction(slices, multiplayer, hub, cmd, nowMs)
  }
  if (cmd.kind === 'coop_create' || cmd.kind === 'coop_join' || cmd.kind === 'coop_begin_starting' || cmd.kind === 'coop_activate' || cmd.kind === 'coop_complete') {
    return handleCoopAction(slices, multiplayer, hub, cmd, nowMs)
  }
  return handleConvoyAction({ slices, multiplayer, hub, sectRegistry, zone, cmd, nowMs })
}
