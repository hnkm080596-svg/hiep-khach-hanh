// Unified [Z] Toa Thien + Chu Thien meditation helper shared by SessionCoordinator.

import type { CombatCommand } from '../contracts/combat'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommandResult } from '../kernel/GameModule'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { SAFE_ZONE_REST_REASON } from '../combat/CombatActionGuard'
import { execToggleChuThienCultivation, isPositionAllowedForSafeRest } from './SessionHomesteadActions'
import { recordRealGameplayAction } from './SessionSectQuestActions'

export interface UnifiedRestCommandResult {
  readonly ok: boolean
  readonly reason?: string
  readonly chuThienToggled?: boolean
  readonly chuThienErrorReason?: string
  readonly autoStoppedCapReached?: boolean
}

// A rest cycle must contain actual uninterrupted safe rest, not merely toggling the pose.
const SAFE_REST_CYCLE_SECONDS = 10
const safeRestCycleByKernel = new WeakMap<GameKernel, { seconds: number; credited: boolean }>()

function resetSafeRestCycle(kernel: GameKernel): void {
  safeRestCycleByKernel.delete(kernel)
}

export function stepSafeRestCycle(input: {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly snapshot: ReturnType<WorldCombatRuntime['buildDetachedSnapshot']>
  readonly nowMs: number
  readonly rng: () => number
}): boolean {
  const { kernel, slices, snapshot } = input
  if (!snapshot.isResting || !snapshot.player.alive || snapshot.player.isMoving || snapshot.isInCombat ||
    hasActiveCombatThreat(snapshot) || !isPositionAllowedForSafeRest(slices.world.currentZoneId, snapshot.player)) {
    resetSafeRestCycle(kernel)
    return false
  }
  const state = safeRestCycleByKernel.get(kernel) ?? { seconds: 0, credited: false }
  if (state.credited) return false
  state.seconds += 1
  safeRestCycleByKernel.set(kernel, state)
  if (state.seconds < SAFE_REST_CYCLE_SECONDS) return false
  state.credited = true
  kernel.emitEvent('combat:telemetry', { kind: 'offline_chuthien', delta: 2 })
  recordRealGameplayAction({ slices, kernel, event: 'safe_zone_rest', nowMs: input.nowMs, rng: input.rng })
  return true
}

function hasActiveCombatThreat(
  snap: ReturnType<WorldCombatRuntime['buildDetachedSnapshot']>,
): boolean {
  if (snap.bacMinhSatTran?.active) return true
  return snap.enemies.some(
    (enemy) =>
      enemy.alive &&
      (enemy.inCombat === true ||
        enemy.pose === 'attack' ||
        enemy.pose === 'run' ||
        enemy.moveSpeedPxPerSec >= 100 ||
        (enemy.windupProgressPct ?? 0) > 0 ||
        Boolean(enemy.activeTelegraphKind)),
  )
}

export function execUnifiedRestCommand(input: {
  readonly cmd: Extract<CombatCommand, { kind: 'toggle_rest' }>
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly inCombat: boolean
  readonly nowMs: number
  readonly rng: () => number
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}): UnifiedRestCommandResult {
  const snap = input.combatRuntime.buildDetachedSnapshot(
    input.slices.player,
    input.slices.world,
    input.slices.combat,
    { tickCount: 0, elapsedSimSeconds: 0 },
    input.nowMs,
    false,
  )
  const wasResting = snap.isResting
  const inSafeRegion = isPositionAllowedForSafeRest(input.slices.world.currentZoneId, {
    x: snap.player.x,
    y: snap.player.y,
  })
  const wantsRest = input.cmd.active ?? !wasResting
  if (!wantsRest || !wasResting) resetSafeRestCycle(input.kernel)
  if (wantsRest && !snap.player.alive) {
    input.slices.player.isCultivatingChuThien = false
    return { ok: false, reason: 'player_not_alive' }
  }
  if (wantsRest && !inSafeRegion) {
    input.slices.player.isCultivatingChuThien = false
    return { ok: false, reason: SAFE_ZONE_REST_REASON }
  }
  if (wantsRest && hasActiveCombatThreat(snap)) {
    input.slices.player.isCultivatingChuThien = false
    input.syncKernelToSlices()
    input.syncM2Context()
    return { ok: false, reason: 'locked_in_combat', chuThienErrorReason: 'locked_in_combat' }
  }
  if (!wantsRest) {
    input.slices.player.isCultivatingChuThien = false
  }
  input.combatRuntime.dispatchCommand(
    { kind: 'toggle_rest', active: wantsRest },
    input.slices.player,
    input.slices.world,
    input.slices.combat,
    input.nowMs,
  )
  const afterSnap = input.combatRuntime.buildDetachedSnapshot(
    input.slices.player,
    input.slices.world,
    input.slices.combat,
    { tickCount: 0, elapsedSimSeconds: 0 },
    input.nowMs,
    false,
  )
  const activeCombatLock = afterSnap.isInCombat
  if (wantsRest && activeCombatLock) {
    // Revert combatRuntime rest flag so locked_in_combat never strands the player in rest pose.
    input.combatRuntime.dispatchCommand(
      { kind: 'toggle_rest', active: false },
      input.slices.player,
      input.slices.world,
      input.slices.combat,
      input.nowMs,
    )
    input.slices.player.isCultivatingChuThien = false
    input.syncKernelToSlices()
    input.syncM2Context()
    return { ok: false, reason: 'locked_in_combat', chuThienErrorReason: 'locked_in_combat' }
  }
  const nowResting = afterSnap.isResting
  let chuThienToggled = false
  let chuThienErrorReason: string | undefined
  let autoStoppedCapReached = false
  if (!nowResting) {
    input.slices.player.isCultivatingChuThien = false
  } else {
    if (!input.slices.player.isCultivatingChuThien) {
      const ctRes = execToggleChuThienCultivation({
        kernel: input.kernel,
        slices: input.slices,
        inCombat: activeCombatLock,
        isAlive: afterSnap.player.alive,
        playerPosition: { x: afterSnap.player.x, y: afterSnap.player.y },
        nowMs: input.nowMs,
      })
      chuThienToggled = ctRes.ok && ctRes.data?.isCultivatingChuThien === true
      if (!ctRes.ok) {
        chuThienErrorReason = ctRes.reason
        autoStoppedCapReached = ctRes.reason === 'daily_online_chu_thien_cap_reached'
      }
    }
  }
  input.syncKernelToSlices()
  input.syncM2Context()
  return {
    ok: true,
    ...(chuThienToggled ? { chuThienToggled: true } : {}),
    ...(chuThienErrorReason ? { chuThienErrorReason } : {}),
    ...(autoStoppedCapReached ? { autoStoppedCapReached: true } : {}),
  }
}

export function execUnifiedChuThienToggle(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly stopMove: () => void
  readonly inCombat: boolean
  readonly nowMs: number
  readonly rng: () => number
  readonly syncKernelToSlices: () => void
  readonly syncM2Context: () => void
}): KernelCommandResult {
  const wasActive = input.slices.player.isCultivatingChuThien === true
  const snap = input.combatRuntime.buildDetachedSnapshot(
    input.slices.player,
    input.slices.world,
    input.slices.combat,
    { tickCount: 0, elapsedSimSeconds: 0 },
    input.nowMs,
    false,
  )
  const activeCombatLock = hasActiveCombatThreat(snap)
  const r = execToggleChuThienCultivation({
    kernel: input.kernel,
    slices: input.slices,
    stopMove: input.stopMove,
    inCombat: activeCombatLock,
    isAlive: snap.player.alive,
    playerPosition: { x: snap.player.x, y: snap.player.y },
    nowMs: input.nowMs,
  })
  if (r.ok) {
    const nextActive = input.slices.player.isCultivatingChuThien === true
    input.combatRuntime.dispatchCommand(
      { kind: 'toggle_rest', active: nextActive },
      input.slices.player,
      input.slices.world,
      input.slices.combat,
      input.nowMs,
    )
    if (!nextActive || !wasActive) resetSafeRestCycle(input.kernel)
    input.syncKernelToSlices()
    input.syncM2Context()
  }
  return r
}
