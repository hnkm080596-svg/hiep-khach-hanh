// Authoritative M7 Multiplayer, 1v1 Non-Lethal Duel, 3-Player Co-op, Manual Convoy,
// PK Telegraph/Robbery, Level A Capture, and Online Sat Khi decay handlers (Rule A13 pure).

import {
  createDefaultMultiplayerSlice,
  type ActiveCoopSession,
  type ActiveDuelSession,
  type ActiveManualConvoy,
  type MultiplayerSlice,
  type PeerTransitionPhase,
  type RemotePlayerInspectCard,
  type RemotePlayerStance,
  type ShardInfo,
  type WorldChatMessage,
} from '../contracts/multiplayer'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { FIRST_SERVER_M7_ONLINE_LOCKED } from '../contracts/launchScope'
import type { ZoneId } from '../foundation/ids'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import { applyDuelStrike } from '../multiplayer/DuelSessionStateMachine'
import type { MultiplayerShardPort } from '../multiplayer/MultiplayerShardPort'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import type { WorldRegionCategory, WorldZoneDef } from '../world/WorldMapContract'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { ensureSectSlicePresent, getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'
import { ensureM6SlicePresent } from './SessionM6Actions'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'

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
  | {
      readonly kind: 'sync_peer_transition'
      readonly peerId?: string
      readonly phase: PeerTransitionPhase
      readonly arrivalOffsetMeters?: { readonly dx: number; readonly dz: number }
    }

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
  if (isDungeonInstanceZoneId(input.zone.id)) return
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
  const inInstance = isDungeonInstanceZoneId(zone.id)
  const shards = inInstance ? [] : hub.listZoneShards(zone.id, regionCategory, nowMs)
  const shardId = inInstance ? null : (multiplayer.preferredShardId ?? shards[0]?.shardId ?? `${zone.id}#1`)
  const localStance: RemotePlayerStance = slices.combat.autoCombatEnabled ? 'combat' : 'peaceful'
  const nearbyPeers =
    inInstance || !shardId
      ? []
      : hub.listNearbyPeers({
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
    pvpEnabledInCurrentZone: false,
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

const MANUAL_CONVOY_MAX_CARGO_BY_ROUTE: Readonly<Record<string, number>> = {
  road_so_cap_giang_nam: 360,
  road_hiem_dia_tay_nam: 620,
}

function handleConvoyStartAction(input: {
  readonly multiplayer: MultiplayerSlice
  readonly hub: MultiplayerShardPort
  readonly equipment: ReturnType<typeof ensureM2SlicesPresent>['equipment']
  readonly kernel?: GameKernel
  readonly hasHomesteadV3: boolean
  readonly cmd: Extract<M7ActionCommand, { kind: 'convoy_start' }>
  readonly nowMs: number
}): M7ActionResult {
  const { multiplayer, hub, equipment, kernel, hasHomesteadV3, cmd, nowMs } = input
  const maxCargo = MANUAL_CONVOY_MAX_CARGO_BY_ROUTE[cmd.routeZoneId]
  if (!maxCargo) {
    return { ok: false, reason: 'invalid_convoy_route' }
  }
  const canonicalCargo = Math.min(maxCargo, Math.max(1, Math.round(Number.isFinite(cmd.cargoValueSilver) ? cmd.cargoValueSilver : 120)))
  const canonicalDeposit = Math.max(0, Math.min(maxCargo, Math.round(Number.isFinite(cmd.depositSilver) ? cmd.depositSilver : 0)))
  const r = hub.startManualConvoy({
    multiplayer,
    equipment,
    routeZoneId: cmd.routeZoneId,
    depositSilver: canonicalDeposit,
    cargoValueSilver: canonicalCargo,
    nowMs,
  })
  if (!r.ok) return { ok: false, reason: r.reason }
  if (!multiplayer.activeConvoy) return { ok: true, details: { pvpEnabled: false } }
  multiplayer.activeConvoy.pvpEnabled = false
  if (hasHomesteadV3 && kernel) {
    const v3Res = kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_pve_convoy',
      payload: {
        convoyId: multiplayer.activeConvoy.convoyId,
        routeId: cmd.routeZoneId,
        activityCostOnComplete: 25,
        rewardSilver: canonicalCargo,
      },
    })
    if (!v3Res.ok) {
      equipment.silver += canonicalDeposit
      multiplayer.activeConvoy = null
      return { ok: false, reason: v3Res.reason }
    }
  }
  return { ok: true, details: { pvpEnabled: false } }
}

function handleConvoyDeliverAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly multiplayer: MultiplayerSlice
  readonly hub: MultiplayerShardPort
  readonly equipment: ReturnType<typeof ensureM2SlicesPresent>['equipment']
  readonly professionEconomy: ReturnType<typeof ensureM4SlicesPresent>['professionEconomy']
  readonly kernel?: GameKernel
  readonly hasHomesteadV3: boolean
  readonly nowMs: number
}): M7ActionResult {
  const { slices, multiplayer, hub, equipment, professionEconomy, kernel, hasHomesteadV3, nowMs } = input
  if (hasHomesteadV3 && kernel) {
    const convoy = multiplayer.activeConvoy
    if (!convoy) return { ok: false, reason: 'no_active_convoy' }
    if (convoy.progress01 < 0.9999) return { ok: false, reason: 'convoy_incomplete' }
    const v3Done = kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_pve_convoy',
      payload: { silverLedger: professionEconomy.silverLedger, skipUnitStatsCredit: true },
    })
    if (!v3Done.ok) return { ok: false, reason: v3Done.reason }
    const remainingRatio = Math.max(0, 1 - convoy.robbedFraction)
    const depositRefunded = Math.round(convoy.depositSilver * remainingRatio)
    const creditedRewardSilver = typeof v3Done.data?.rewardSilver === 'number' ? v3Done.data.rewardSilver : 0
    equipment.silver += depositRefunded + creditedRewardSilver
    multiplayer.activeConvoy = null
    return { ok: true, details: { creditedRewardSilver, depositRefunded } }
  }
  const r = hub.deliverManualConvoy({
    multiplayer,
    equipment,
    profession: professionEconomy,
    selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
    nowMs,
  })
  return r.ok
    ? { ok: true, details: { creditedRewardSilver: r.creditedRewardSilver, depositRefunded: r.depositRefunded } }
    : { ok: false, reason: r.reason }
}

function handleConvoyAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly multiplayer: MultiplayerSlice
  readonly hub: MultiplayerShardPort
  readonly sectRegistry: MartialSectRegistry
  readonly zone: WorldZoneDef
  readonly kernel?: GameKernel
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
  const { slices, multiplayer, hub, kernel, cmd, nowMs } = input
  const { equipment } = ensureM2SlicesPresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const hasHomesteadV3 = Boolean(kernel?.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID))
  if (cmd.kind === 'convoy_start') {
    return handleConvoyStartAction({ multiplayer, hub, equipment, kernel, hasHomesteadV3, cmd, nowMs })
  }
  if (cmd.kind === 'convoy_advance') {
    if (!multiplayer.activeConvoy) return { ok: false, reason: 'no_active_convoy' }
    multiplayer.activeConvoy.progress01 = Math.max(0, Math.min(1, multiplayer.activeConvoy.progress01 + cmd.deltaProgress01))
    return { ok: true, details: { progress01: multiplayer.activeConvoy.progress01 } }
  }
  if (cmd.kind === 'convoy_deliver') {
    return handleConvoyDeliverAction({
      slices, multiplayer, hub, equipment, professionEconomy, kernel, hasHomesteadV3, nowMs,
    })
  }
  return { ok: false, reason: 'pvp_convoy_dormant' }
}

function isDuelM7Command(
  cmd: M7ActionCommand,
): cmd is Extract<M7ActionCommand, { readonly kind: `duel_${string}` }> {
  return cmd.kind.startsWith('duel_')
}

function isCoopM7Command(
  cmd: M7ActionCommand,
): cmd is Extract<M7ActionCommand, { readonly kind: `coop_${string}` }> {
  return cmd.kind.startsWith('coop_')
}

const LOCKED_LAUNCH_M7_KINDS: ReadonlySet<string> = new Set([
  'join_shard',
  'post_chat',
  'duel_invite',
  'duel_accept',
  'duel_strike',
  'duel_finish',
  'coop_create',
  'coop_join',
  'coop_begin_starting',
  'coop_activate',
  'coop_complete',
])

export function execPerformM7Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly hub: MultiplayerShardPort
  readonly sectRegistry: MartialSectRegistry
  readonly defaultZone: WorldZoneDef
  readonly cmd: M7ActionCommand
  readonly nowMs: number
  readonly kernel?: GameKernel
}): M7ActionResult {
  const { slices, hub, sectRegistry, defaultZone, cmd, nowMs, kernel } = input
  const multiplayer = ensureM7SlicePresent(slices)
  const sect = ensureSectSlicePresent(slices)
  const zone = getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
  if (FIRST_SERVER_M7_ONLINE_LOCKED && LOCKED_LAUNCH_M7_KINDS.has(cmd.kind)) {
    return { ok: false, reason: 'feature_not_open_yet' }
  }
  if (cmd.kind === 'join_shard') {
    if (isDungeonInstanceZoneId(zone.id)) {
      return { ok: false, reason: 'in_dungeon_instance' }
    }
    const category: WorldRegionCategory = zone.regionCategory ?? (zone.isSafeZone ? 'town' : 'wilderness')
    const shard = hub.joinZoneShard({ zoneId: zone.id, regionCategory: category, preferredShardId: cmd.shardId ?? null, nowMs })
    multiplayer.preferredShardId = shard.shardId
    return { ok: true, details: { shardId: shard.shardId, maxPlayers: shard.maxPlayers } }
  }
  if (cmd.kind === 'sync_peer_transition') {
    const pid = cmd.peerId ?? 'local'
    hub.syncPeerTransitionPhase?.({ multiplayer, shardId: multiplayer.preferredShardId, peerId: pid, phase: cmd.phase, arrivalOffsetMeters: cmd.arrivalOffsetMeters, nowMs })
    if (pid === 'local') hub.syncPeerTransitionPhase?.({ multiplayer, shardId: multiplayer.preferredShardId, peerId: 'local_player', phase: cmd.phase, arrivalOffsetMeters: cmd.arrivalOffsetMeters, nowMs })
    return { ok: true, details: { peerId: pid, phase: cmd.phase } }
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
  const beforeSilver = slices.equipment?.silver ?? 0
  const res = isDuelM7Command(cmd)
    ? handleDuelAction(slices, multiplayer, hub, cmd, nowMs)
    : isCoopM7Command(cmd)
      ? handleCoopAction(slices, multiplayer, hub, cmd, nowMs)
      : handleConvoyAction({ slices, multiplayer, hub, sectRegistry, zone, kernel, cmd, nowMs })
  if (
    kernel &&
    slices.equipment &&
    (slices.equipment.silver !== beforeSilver || (res.ok && (cmd.kind === 'convoy_start' || cmd.kind === 'convoy_deliver')))
  ) {
    syncEquipmentSilverToKernel(kernel, slices)
  }
  return res
}
