// Pure orchestration helpers for 3D Bi Canh Arena real-zone entry, retreat, and anti-zombie actor sync.
// Extracted from SessionWorldActivityActions.ts to keep orchestration modules cleanly below 700 LOC.

import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { DungeonArenaRuntime, type DungeonArenaSnapshot } from '../dungeon/DungeonArenaRuntime'
import { isRewardQueueFull } from '../reward/ClaimResourcePool'
import { normalizeCharacterName } from '../foundation/characterName'
import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { isTravelBlockedByPveConvoy } from '../homestead/HomesteadSystem'
import type { GameKernel } from '../kernel/GameKernel'
import type { KyNgoCombatTrialHelper } from '../ky-ngo'
import { SectExitTrialRuntime } from '../sect/SectExitTrialRuntime'
import {
  getDungeonInstanceZoneDef,
  getDungeonInstanceZoneId,
  isDungeonInstanceZoneId,
} from '../world/dungeonInstanceZones'
import { isZonePointBlocked } from '../world/WorldMovementSystem'
import { getResolvedWorldZone } from '../world/WorldZoneRegistry'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { buildDungeonArenaDynamicSpecs, buildSectExitDynamicSpecs } from './SessionActivityBridgeHelpers'
import { ensureM6SlicePresent } from './SessionM6Actions'

export interface DungeonActivityHelperContext {
  readonly dungeonArena: DungeonArenaRuntime
  readonly sectExitTrial: SectExitTrialRuntime
  readonly kyNgoCombatTrial: KyNgoCombatTrialHelper
  readonly hasActiveEscortConvoy: () => boolean
  readonly getSlices: () => SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly vitals: EntityVitalsSystem
  readonly combatRuntime?: WorldCombatRuntime
  readonly getPlayerCombatEntity: () => CombatEntity | null
  readonly nowMs: () => number
  readonly random: () => number
  readonly syncAll: () => void
  readonly syncDynamicActorsAfterZoneReset: () => void
  readonly onDungeonEntered: () => void
}

function resolveAnchor(ctx: DungeonActivityHelperContext): WorldPoint {
  return ctx.combatRuntime?.getPlayerWorldPosition() ?? ctx.getSlices().world.position
}

export function resolveLivePlayer(ctx: Pick<DungeonActivityHelperContext, 'getPlayerCombatEntity' | 'getSlices'>): CombatEntity {
  const live = ctx.getPlayerCombatEntity()
  if (live) return live
  const slices = ctx.getSlices()
  return createInitialCombatEntity({
    id: 'player',
    templateId: 'vo_mon_nam',
    name: normalizeCharacterName(slices.player.characterName ?? '') || 'Hero',
    type: 'player',
    baseStats: slices.player.baseStats,
    zoneTierIndex: 0,
    realmIndex: getRealmTierIndex(slices.player.realmId),
    realmId: slices.player.realmId,
  })
}

export function readOwnedScrollIds(kernel: GameKernel, slices: SaveV1SlicesBundle): readonly string[] {
  if (kernel.hasModule(XINFA_MODULE_ID)) {
    return kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? []
  }
  return slices.xinfaV3?.ownedScrollIds ?? []
}

function syncCombatRatiosBeforeZoneReset(
  getPlayerCombatEntity: () => CombatEntity | null,
  slices: SaveV1SlicesBundle,
): void {
  const live = getPlayerCombatEntity()
  if (!live || live.maxHp <= 0 || live.maxMp <= 0) return
  slices.combat.lastHpRatio = Math.max(0.01, Math.min(1, live.currentHp / live.maxHp))
  slices.combat.lastMpRatio = Math.max(0, Math.min(1, live.currentMp / live.maxMp))
}

export function resolveReturnZoneAndPosition(
  previousZoneId: ZoneId | null,
  previousPosition: WorldPoint | null,
): { readonly zoneId: ZoneId; readonly position: WorldPoint } | null {
  const safeZoneId =
    previousZoneId && !isDungeonInstanceZoneId(previousZoneId) ? previousZoneId : DU_TIEN_DAO_ZONE_ID
  const zoneDef = getResolvedWorldZone(safeZoneId) ?? getResolvedWorldZone(DU_TIEN_DAO_ZONE_ID)
  if (!zoneDef) return null
  const usePrevious =
    previousPosition &&
    Number.isFinite(previousPosition.x) &&
    Number.isFinite(previousPosition.y) &&
    !isZonePointBlocked(zoneDef, previousPosition.x, previousPosition.y, 14)
  return {
    zoneId: zoneDef.id,
    position: usePrevious ? { x: previousPosition.x, y: previousPosition.y } : { ...zoneDef.safeSpawn },
  }
}

export function syncArenaActorsAfterZoneResetHelper(
  ctx: DungeonActivityHelperContext,
  slices: SaveV1SlicesBundle,
  zoneId: ZoneId,
  anchor: WorldPoint,
  nowMs: number,
): void {
  const snap = ctx.dungeonArena.getSnapshot()
  if (snap.stage === 'idle' || snap.stage === 'retreated') {
    if (ctx.combatRuntime?.hasDynamicActorsWithTag('dungeon_arena')) {
      ctx.combatRuntime.clearDynamicEncounterActors('dungeon_arena')
    }
    return
  }
  if (ctx.dungeonArena.recordZoneChanged(zoneId, nowMs).ok) {
    if (slices.dungeonReward) slices.dungeonReward.activeDungeonId = null
    ctx.combatRuntime?.clearDynamicEncounterActors('dungeon_arena')
    return
  }
  if (snap.stage === 'wave_1_elites' || snap.stage === 'wave_2_elites' || snap.stage === 'wave_3_boss') {
    ctx.combatRuntime?.spawnDynamicEncounterWave(buildDungeonArenaDynamicSpecs(ctx.dungeonArena, zoneId, anchor), nowMs)
  } else {
    ctx.combatRuntime?.clearDynamicEncounterActors('dungeon_arena')
  }
}

export function syncSectExitActorsAfterZoneResetHelper(
  ctx: DungeonActivityHelperContext,
  zoneId: ZoneId,
  anchor: WorldPoint,
  nowMs: number,
): void {
  const snap = ctx.sectExitTrial.getSnapshot()
  if (snap.status === 'idle' || snap.status === 'retreated') {
    if (ctx.combatRuntime?.hasDynamicActorsWithTag('sect_exit_trial')) {
      ctx.combatRuntime.clearDynamicEncounterActors('sect_exit_trial')
    }
    return
  }
  if (ctx.sectExitTrial.recordZoneChanged(zoneId, nowMs).ok) {
    ctx.combatRuntime?.clearDynamicEncounterActors('sect_exit_trial')
    return
  }
  if (snap.status === 'active') {
    ctx.combatRuntime?.spawnDynamicEncounterWave(buildSectExitDynamicSpecs(ctx.sectExitTrial, zoneId, anchor), nowMs)
  } else {
    ctx.combatRuntime?.clearDynamicEncounterActors('sect_exit_trial')
  }
}

function validateDungeonArenaEntryHelper(
  ctx: DungeonActivityHelperContext,
  slices: SaveV1SlicesBundle,
  dungeonId: string,
): { readonly ok: boolean; readonly reason?: string } {
  if (slices.dungeonReward && isRewardQueueFull(slices.dungeonReward, ctx.nowMs())) return { ok: false, reason: 'reward_queue_full' }
  const livePlayer = resolveLivePlayer(ctx)
  if (!livePlayer.alive || livePlayer.currentHp <= 0) return { ok: false, reason: 'player_not_alive' }
  const snap = ctx.dungeonArena.getSnapshot()
  const activeCombatStage =
    snap.stage === 'wave_1_elites' || snap.stage === 'wave_2_elites' || snap.stage === 'wave_3_boss'
  if (isDungeonInstanceZoneId(slices.world.currentZoneId) || activeCombatStage) {
    return { ok: false, reason: 'dungeon_already_active' }
  }
  if (
    ctx.hasActiveEscortConvoy() ||
    Boolean(slices.multiplayer?.activeConvoy) ||
    Boolean(slices.sixArtsHomestead && isTravelBlockedByPveConvoy(slices.sixArtsHomestead))
  ) {
    return { ok: false, reason: 'convoy_blocks_dungeon' }
  }
  if (ctx.sectExitTrial.getSnapshot().status === 'active' || ctx.kyNgoCombatTrial.isActive()) {
    return { ok: false, reason: 'activity_already_active' }
  }
  if (ctx.combatRuntime?.isPlayerInCombat()) return { ok: false, reason: 'locked_in_combat' }
  const instanceZoneId = getDungeonInstanceZoneId(dungeonId)
  if (!instanceZoneId || !getDungeonInstanceZoneDef(instanceZoneId)) {
    return { ok: false, reason: 'unknown_dungeon' }
  }
  return { ok: true }
}

export function executeEnterDungeonArenaHelper(
  ctx: DungeonActivityHelperContext,
  dungeonId: string,
): { ok: boolean; reason?: string; state?: DungeonArenaSnapshot } {
  const slices = ctx.getSlices()
  const nowMs = ctx.nowMs()
  const guard = validateDungeonArenaEntryHelper(ctx, slices, dungeonId)
  if (!guard.ok) return { ok: false, reason: guard.reason }
  const instanceZoneId = getDungeonInstanceZoneId(dungeonId)!
  const arenaZone = getDungeonInstanceZoneDef(instanceZoneId)!
  const previousZoneId = slices.world.currentZoneId
  const previousPosition = { ...resolveAnchor(ctx) }
  const previousFacing = slices.world.facing
  syncCombatRatiosBeforeZoneReset(ctx.getPlayerCombatEntity, slices)
  slices.player.isCultivatingChuThien = false
  slices.combat.autoCombatEnabled = false
  slices.world.currentZoneId = arenaZone.id
  slices.world.position = { x: arenaZone.safeSpawn.x, y: arenaZone.safeSpawn.y }
  slices.world.facing = 'north'
  ctx.combatRuntime?.resetZoneRuntime(arenaZone, slices.player, slices.world, slices.combat, nowMs, true)
  const res = ctx.dungeonArena.enterArena({
    dungeonId,
    playerEntity: resolveLivePlayer(ctx),
    playerRealmId: slices.player.realmId,
    previousZoneId,
    previousPosition,
    nowMs,
    dungeonSlice: ensureM6SlicePresent(slices, nowMs),
    ownedScrollIds: readOwnedScrollIds(ctx.kernel, slices),
    rng: ctx.random,
  })
  if (!res.ok) {
    slices.world.currentZoneId = previousZoneId
    slices.world.position = previousPosition
    slices.world.facing = previousFacing
    const fallbackZone = getResolvedWorldZone(previousZoneId)
    if (fallbackZone) ctx.combatRuntime?.resetZoneRuntime(fallbackZone, slices.player, slices.world, slices.combat, nowMs, true)
    return { ok: false, reason: res.reason }
  }
  ctx.onDungeonEntered()
  slices.world.storyFlags.prologue_dungeon_entered = true
  ctx.syncDynamicActorsAfterZoneReset()
  ctx.syncAll()
  return { ok: true, state: ctx.dungeonArena.getSnapshot() }
}

export function executeRetreatDungeonArenaHelper(
  ctx: DungeonActivityHelperContext,
): { ok: boolean; previousZoneId?: string } {
  const slices = ctx.getSlices()
  const nowMs = ctx.nowMs()
  const beforeSnap = ctx.dungeonArena.getSnapshot()
  const wasInDungeonZone = isDungeonInstanceZoneId(slices.world.currentZoneId)
  const res = ctx.dungeonArena.retreatFromArena(nowMs)
  if (slices.dungeonReward && slices.dungeonReward.activeDungeonId) {
    slices.dungeonReward.activeDungeonId = null
  }
  ctx.combatRuntime?.clearDynamicEncounterActors('dungeon_arena')
  const recovered = wasInDungeonZone
    ? resolveReturnZoneAndPosition(beforeSnap.previousZoneId, beforeSnap.previousPosition)
    : null
  if (recovered) {
    syncCombatRatiosBeforeZoneReset(ctx.getPlayerCombatEntity, slices)
    slices.combat.autoCombatEnabled = false
    slices.world.currentZoneId = recovered.zoneId
    slices.world.position = recovered.position
    const returnZoneDef = getResolvedWorldZone(recovered.zoneId)
    if (returnZoneDef) ctx.combatRuntime?.resetZoneRuntime(returnZoneDef, slices.player, slices.world, slices.combat, nowMs, true)
    ctx.syncDynamicActorsAfterZoneReset()
    ctx.syncAll()
  }
  const returnZoneId = res.returnZoneId ?? recovered?.zoneId ?? beforeSnap.previousZoneId ?? undefined
  if (res.ok || wasInDungeonZone) {
    return { ok: true, ...(returnZoneId ? { previousZoneId: returnZoneId } : {}) }
  }
  return { ok: false }
}
