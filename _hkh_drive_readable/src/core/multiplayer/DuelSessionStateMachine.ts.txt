// Authoritative 1v1 Non-Lethal Sparring Duel state machine (invite -> countdown -> active -> finished).
// Enforces DUEL_HP_FLOOR = 1, restores pre-duel HP/MP ratios cleanly, grants +1 win & 60s cooldown,
// and never applies death or killing-intent penalties.

import {
  DUEL_COOLDOWN_MS,
  DUEL_COUNTDOWN_SEC,
  DUEL_HP_FLOOR,
  DUEL_INVITE_TTL_MS,
  DUEL_MAX_SEC,
  activeDuelSessionSchema,
  type ActiveDuelSession,
  type MultiplayerSlice,
} from '../contracts/multiplayer'
import type { CombatSlice } from '../contracts/saveSlices'
import type { DuelStepOutcome, MultiplayerActionResult } from './MultiplayerShardPort'

export function sendDuelInvite(input: {
  readonly multiplayer: MultiplayerSlice
  readonly combat: CombatSlice
  readonly duelMode?: 'pvp' | 'ghost_ai'
  readonly challengerId: string
  readonly challengerMaxHp: number
  readonly opponentId: string
  readonly opponentName: string
  readonly opponentMaxHp?: number
  readonly nowMs: number
}): MultiplayerActionResult<ActiveDuelSession> {
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  const duelMode = input.duelMode ?? 'pvp'
  if (input.multiplayer.prisonDebuffUntilMs > safeNow) {
    return { ok: false, reason: 'prison_debuff_active' }
  }
  if (duelMode === 'pvp' && input.multiplayer.duelCooldownUntilMs > safeNow) {
    return { ok: false, reason: 'duel_on_cooldown' }
  }
  const existing = input.multiplayer.activeDuel
  if (existing && existing.status !== 'finished') {
    if (existing.status === 'invite' && safeNow >= existing.inviteExpiresAtMs) {
      input.multiplayer.activeDuel = null
    } else {
      return { ok: false, reason: 'duel_already_active' }
    }
  }
  const chHp = Math.max(DUEL_HP_FLOOR, Math.round(input.challengerMaxHp))
  const opHp = Math.max(DUEL_HP_FLOOR, Math.round(input.opponentMaxHp ?? chHp))
  const duel = activeDuelSessionSchema.parse({
    duelId: `duel_${safeNow}_${input.opponentId}`,
    duelMode,
    challengerId: input.challengerId,
    opponentId: input.opponentId,
    opponentName: input.opponentName,
    status: 'invite',
    inviteExpiresAtMs: safeNow + DUEL_INVITE_TTL_MS,
    countdownRemainingSec: DUEL_COUNTDOWN_SEC,
    elapsedSec: 0,
    challengerHp: chHp,
    opponentHp: opHp,
    preDuelHpRatio: input.combat.lastHpRatio,
    preDuelMpRatio: input.combat.lastMpRatio,
    winnerId: null,
  })
  input.multiplayer.activeDuel = duel
  return { ok: true, data: duel }
}

export function acceptDuelInvite(
  multiplayer: MultiplayerSlice,
  nowMs: number,
): MultiplayerActionResult<ActiveDuelSession> {
  const duel = multiplayer.activeDuel
  if (!duel || duel.status !== 'invite') {
    return { ok: false, reason: 'no_pending_duel_invite' }
  }
  if (nowMs > duel.inviteExpiresAtMs) {
    multiplayer.activeDuel = null
    return { ok: false, reason: 'duel_invite_expired' }
  }
  duel.status = 'countdown'
  duel.countdownRemainingSec = DUEL_COUNTDOWN_SEC
  return { ok: true, data: duel }
}

export function finishDuelSession(input: {
  readonly multiplayer: MultiplayerSlice
  readonly combat: CombatSlice
  readonly winnerId: string
  readonly nowMs: number
}): MultiplayerActionResult<ActiveDuelSession> {
  const duel = input.multiplayer.activeDuel
  if (!duel || duel.status === 'finished') {
    return { ok: false, reason: 'no_active_duel' }
  }
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  input.combat.lastHpRatio = duel.preDuelHpRatio
  input.combat.lastMpRatio = duel.preDuelMpRatio
  duel.status = 'finished'
  duel.winnerId = input.winnerId
  // Async Ghost AI sparring never inflates PvP duelWins or locks the 60s PvP duel cooldown.
  if (duel.duelMode !== 'ghost_ai') {
    if (input.winnerId === duel.challengerId) {
      input.multiplayer.duelWins += 1
    }
    input.multiplayer.duelCooldownUntilMs = safeNow + DUEL_COOLDOWN_MS
  }
  return { ok: true, data: duel }
}

export function applyDuelStrike(input: {
  readonly multiplayer: MultiplayerSlice
  readonly combat: CombatSlice
  readonly target: 'challenger' | 'opponent'
  readonly rawDamage: number
  readonly nowMs: number
}): DuelStepOutcome {
  const duel = input.multiplayer.activeDuel
  if (!duel || duel.status !== 'active') {
    return { activeDuel: duel, completed: false, winnerId: duel?.winnerId ?? null }
  }
  const dmg = Number.isFinite(input.rawDamage) && input.rawDamage > 0 ? input.rawDamage : 0
  if (input.target === 'opponent') {
    duel.opponentHp = Math.max(DUEL_HP_FLOOR, duel.opponentHp - dmg)
    if (duel.opponentHp <= DUEL_HP_FLOOR) {
      finishDuelSession({ multiplayer: input.multiplayer, combat: input.combat, winnerId: duel.challengerId, nowMs: input.nowMs })
      return { activeDuel: duel, completed: true, winnerId: duel.challengerId }
    }
  } else {
    duel.challengerHp = Math.max(DUEL_HP_FLOOR, duel.challengerHp - dmg)
    if (duel.challengerHp <= DUEL_HP_FLOOR) {
      finishDuelSession({ multiplayer: input.multiplayer, combat: input.combat, winnerId: duel.opponentId, nowMs: input.nowMs })
      return { activeDuel: duel, completed: true, winnerId: duel.opponentId }
    }
  }
  return { activeDuel: duel, completed: false, winnerId: null }
}

export function stepDuelSession(input: {
  readonly multiplayer: MultiplayerSlice
  readonly combat: CombatSlice
  readonly dtSeconds: number
  readonly nowMs: number
  readonly challengerStrikeDamage?: number
  readonly opponentStrikeDamage?: number
}): DuelStepOutcome {
  const duel = input.multiplayer.activeDuel
  if (!duel || duel.status === 'finished') {
    return { activeDuel: duel, completed: false, winnerId: duel?.winnerId ?? null }
  }
  if (duel.status === 'invite') {
    if (input.nowMs >= duel.inviteExpiresAtMs) {
      input.multiplayer.activeDuel = null
      return { activeDuel: null, completed: false, winnerId: null }
    }
    return { activeDuel: duel, completed: false, winnerId: null }
  }
  const dt = Number.isFinite(input.dtSeconds) && input.dtSeconds > 0 ? input.dtSeconds : 0
  if (duel.status === 'countdown') {
    duel.countdownRemainingSec = Math.max(0, duel.countdownRemainingSec - dt)
    if (duel.countdownRemainingSec <= 0) duel.status = 'active'
    return { activeDuel: duel, completed: false, winnerId: null }
  }

  duel.elapsedSec = Math.min(DUEL_MAX_SEC, duel.elapsedSec + dt)
  if ((input.challengerStrikeDamage ?? 0) > 0) {
    const out = applyDuelStrike({
      multiplayer: input.multiplayer,
      combat: input.combat,
      target: 'opponent',
      rawDamage: input.challengerStrikeDamage ?? 0,
      nowMs: input.nowMs,
    })
    if (out.completed) return out
  }
  if ((input.opponentStrikeDamage ?? 0) > 0) {
    const out = applyDuelStrike({
      multiplayer: input.multiplayer,
      combat: input.combat,
      target: 'challenger',
      rawDamage: input.opponentStrikeDamage ?? 0,
      nowMs: input.nowMs,
    })
    if (out.completed) return out
  }
  if (duel.elapsedSec >= DUEL_MAX_SEC) {
    const winnerId = duel.challengerHp >= duel.opponentHp ? duel.challengerId : duel.opponentId
    finishDuelSession({ multiplayer: input.multiplayer, combat: input.combat, winnerId, nowMs: input.nowMs })
    return { activeDuel: duel, completed: true, winnerId }
  }
  return { activeDuel: duel, completed: false, winnerId: null }
}
