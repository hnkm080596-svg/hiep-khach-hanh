// Pure Spirit-Butterfly transition & 1.5s cancelable post-reform grace guard (Rule A13).
import type { CombatCommand } from '../contracts/combat'
import type { PlayerActorState } from './WorldCombatPlayerOps'

const SPIRIT_BUTTERFLY_HOLD_IMMUNITY_SEC = 60
export const POST_REFORM_GRACE_DEFAULT_SEC = 1.5

export { isActorProtectedByButterflyOrGrace } from './WorldTravelProtection'

export function shouldSuppressAutoCombatForButterfly(player: PlayerActorState): boolean {
  return Boolean(player.spiritButterflyActive) || (player.postReformGraceSec ?? 0) > 0
}

export function setActorSpiritButterflyState(
  player: PlayerActorState | null,
  active: boolean,
  postReformGraceSec = POST_REFORM_GRACE_DEFAULT_SEC,
): void {
  if (!player) return
  if (active) {
    player.spiritButterflyActive = true
    player.postReformGraceSec = 0
    player.travelDepartureImmunitySec = Math.max(player.travelDepartureImmunitySec ?? 0, SPIRIT_BUTTERFLY_HOLD_IMMUNITY_SEC)
    player.iFrameRemainingSec = Math.max(player.iFrameRemainingSec, 0.5)
    player.combatStanceRemainingSec = 0
    player.moveDirX = 0; player.moveDirY = 0; player.autoWalkTarget = null
    player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
    return
  }
  player.spiritButterflyActive = false
  const grace = Math.max(0, postReformGraceSec)
  player.postReformGraceSec = grace
  player.travelDepartureImmunitySec = grace
  player.iFrameRemainingSec = grace > 0 ? Math.max(player.iFrameRemainingSec, grace) : 0
}

export function tickActorSpiritButterflyGuard(player: PlayerActorState, dtSeconds: number): void {
  if (player.spiritButterflyActive) {
    player.travelDepartureImmunitySec = SPIRIT_BUTTERFLY_HOLD_IMMUNITY_SEC
    player.iFrameRemainingSec = Math.max(player.iFrameRemainingSec, 0.5)
    player.combatStanceRemainingSec = 0
    player.moveDirX = 0; player.moveDirY = 0; player.autoWalkTarget = null
    player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
    return
  }
  const rem = player.postReformGraceSec ?? 0
  if (rem <= 0) return
  const next = Math.max(0, rem - Math.max(0, dtSeconds))
  player.postReformGraceSec = next
  player.travelDepartureImmunitySec = Math.max(player.travelDepartureImmunitySec ?? 0, next)
  if (next > 0) player.iFrameRemainingSec = Math.max(player.iFrameRemainingSec, next)
}

export function handleManualCommandDuringButterflyOrGrace(
  player: PlayerActorState,
  cmd: CombatCommand,
): 'blocked' | 'proceed' {
  if (player.spiritButterflyActive) {
    if (cmd.kind === 'move_direction' || cmd.kind === 'move_to' || cmd.kind === 'cast_skill' || cmd.kind === 'toggle_rest') {
      return 'blocked'
    }
    return 'proceed'
  }
  if ((player.postReformGraceSec ?? 0) > 0) {
    const isExplicitMoveOrCast =
      (cmd.kind === 'move_direction' && Math.hypot(cmd.dx, cmd.dy) > 0.01) ||
      cmd.kind === 'move_to' ||
      cmd.kind === 'cast_skill'
    if (isExplicitMoveOrCast) {
      player.postReformGraceSec = 0
      player.travelDepartureImmunitySec = 0
      player.iFrameRemainingSec = 0
    }
  }
  return 'proceed'
}
