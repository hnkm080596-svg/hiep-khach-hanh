// Detached M4 helper bridging Natal Weapon Stage 3 Lethal Guard, Stage 4 3.0s Spirit Strike,
// real 2.5D Ming Ji telemetry accumulation, and active Profession Consumable buffs.

import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { ElementOrPhysical } from '../contracts/combat'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { StatModifier } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { recordMingJiCombatTelemetry } from '../natal-weapon/MingJiSystem'
import {
  grantNatalWeaponExp,
  resolveNatalWeaponStatModifiers,
} from '../natal-weapon/NatalWeaponSystem'
import { resolveProfessionConsumableStatModifiers } from '../profession/WuXingProfessionSystem'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerVisualSource } from './WorldCombatSnapshot'

export const LETHAL_GUARD_INVULN_SECONDS = 3.0
export const LETHAL_GUARD_COOLDOWN_SECONDS = 60.0
export const SPIRIT_STRIKE_INTERVAL_SECONDS = 3.0

export interface NatalWeaponCombatTimers {
  lethalGuardInvulnRemainingSec: number
  lethalGuardCooldownRemainingSec: number
  spiritStrikeTimerSec: number
}

export function createNatalWeaponCombatTimers(): NatalWeaponCombatTimers {
  return {
    lethalGuardInvulnRemainingSec: 0,
    lethalGuardCooldownRemainingSec: 0,
    spiritStrikeTimerSec: 0,
  }
}

export function resetNatalWeaponCombatTimers(timers: NatalWeaponCombatTimers): void {
  timers.lethalGuardInvulnRemainingSec = 0
  timers.lethalGuardCooldownRemainingSec = 0
  timers.spiritStrikeTimerSec = 0
}

export function buildM4CombatStatModifiers(input: {
  readonly natalWeapon?: NatalWeaponSlice
  readonly professionEconomy?: ProfessionEconomySlice
  readonly equipmentSuppressed?: boolean
  readonly nowMs: number
}): StatModifier[] {
  const mods: StatModifier[] = []
  if (input.natalWeapon) {
    mods.push(...resolveNatalWeaponStatModifiers(input.natalWeapon, input.equipmentSuppressed))
  }
  if (input.professionEconomy && !input.equipmentSuppressed) {
    mods.push(...resolveProfessionConsumableStatModifiers(input.professionEconomy, input.nowMs))
  }
  return mods
}

export function stepNatalWeaponCombatTimers(input: {
  readonly timers: NatalWeaponCombatTimers
  readonly dtSeconds: number
  readonly natalWeapon?: NatalWeaponSlice
  readonly equipmentSuppressed?: boolean
  readonly player: PlayerVisualSource
  readonly target?: WorldEnemyActor
  readonly vitals: EntityVitalsSystem
  readonly nowMs?: number
}): { readonly spiritStrikeDamage: number } {
  const { timers, dtSeconds, natalWeapon, equipmentSuppressed, player, target, vitals, nowMs } = input
  timers.lethalGuardInvulnRemainingSec = Math.max(0, timers.lethalGuardInvulnRemainingSec - dtSeconds)
  timers.lethalGuardCooldownRemainingSec = Math.max(0, timers.lethalGuardCooldownRemainingSec - dtSeconds)

  if (equipmentSuppressed || !natalWeapon || natalWeapon.stage < 4 || !target || !target.combatEntity.alive || !player.combatEntity.alive) {
    return { spiritStrikeDamage: 0 }
  }

  timers.spiritStrikeTimerSec += dtSeconds
  if (timers.spiritStrikeTimerSec < SPIRIT_STRIKE_INTERVAL_SECONDS) {
    return { spiritStrikeDamage: 0 }
  }
  timers.spiritStrikeTimerSec -= SPIRIT_STRIKE_INTERVAL_SECONDS

  const rawDamage = Math.max(8, Math.round(player.combatEntity.stats.might * 0.45))
  const dealt = vitals.applyDirectDamage(target.combatEntity, rawDamage, 'damage', 'natal_spirit_strike')
  if (nowMs !== undefined) target.lastCombatTimestampMs = nowMs
  target.hitFlashRemainingMs = 160
  recordMingJiCombatTelemetry(natalWeapon, {
    damageElement: 'physical',
    damageAmount: Math.max(dealt, rawDamage),
  })
  return { spiritStrikeDamage: Math.max(dealt, rawDamage) }
}

export function tryTriggerNatalLethalGuard(input: {
  readonly timers: NatalWeaponCombatTimers
  readonly natalWeapon?: NatalWeaponSlice
  readonly equipmentSuppressed?: boolean
  readonly player: PlayerVisualSource
  readonly vitals: EntityVitalsSystem
}): boolean {
  const { timers, natalWeapon, equipmentSuppressed, player, vitals } = input
  if (equipmentSuppressed || !natalWeapon || natalWeapon.stage < 3) return false
  if (timers.lethalGuardCooldownRemainingSec > 0) return false
  if (player.combatEntity.alive && player.combatEntity.currentHp > 0) return false

  const guardHp = Math.max(1, Math.round(player.combatEntity.maxHp * 0.15))
  vitals.reviveFromLethalGuard(player.combatEntity, guardHp, 'natal_weapon_guard')
  timers.lethalGuardInvulnRemainingSec = LETHAL_GUARD_INVULN_SECONDS
  timers.lethalGuardCooldownRemainingSec = LETHAL_GUARD_COOLDOWN_SECONDS
  recordMingJiCombatTelemetry(natalWeapon, { lethalGuardsTriggered: 1 })
  return true
}

export function recordM4PlayerHitTelemetry(input: {
  readonly natalWeapon?: NatalWeaponSlice
  readonly damageElement: ElementOrPhysical
  readonly hpDamage: number
  readonly healHp: number
}): void {
  if (!input.natalWeapon) return
  recordMingJiCombatTelemetry(input.natalWeapon, {
    damageElement: input.damageElement,
    damageAmount: input.hpDamage,
    effectiveHeal: input.healHp,
  })
}

export function recordM4ReactionTelemetry(natalWeapon: NatalWeaponSlice | undefined): void {
  if (!natalWeapon) return
  recordMingJiCombatTelemetry(natalWeapon, { reactionsTriggered: 1 })
}

export function recordM4EnemyKillTelemetry(natalWeapon: NatalWeaponSlice | undefined, combatExpGained: number): void {
  if (!natalWeapon) return
  recordMingJiCombatTelemetry(natalWeapon, { killsTotal: 1 })
  const weaponExp = Math.max(1, Math.round(Math.max(1, combatExpGained) * 0.35))
  grantNatalWeaponExp(natalWeapon, weaponExp)
}

export function recordM4PlayerDamagedTelemetry(input: {
  readonly natalWeapon?: NatalWeaponSlice
  readonly hpDamage: number
  readonly wardAbsorbed: number
}): void {
  if (!input.natalWeapon) return
  recordMingJiCombatTelemetry(input.natalWeapon, {
    directHpLost: input.hpDamage,
    wardAbsorbed: input.wardAbsorbed,
  })
}

export function buildSpiritStrikeVfx(seq: number, target: WorldEnemyActor, damage: number): SkillVfxEvent {
  return {
    id: `txt_natal_${seq}`,
    seq,
    kind: 'floating_text',
    burstKind: 'crit',
    vfxPackId: null,
    x: target.position.x,
    y: target.position.y - 36,
    rotationRad: 0,
    radiusPx: 0,
    worldScale: 1,
    anchorPlane: 'body_25d',
    verticalOffsetPx: -36,
    element: 'physical',
    isCrit: true,
    amount: damage,
    labelText: `${damage}`,
    delayMs: 0,
    ttlMs: 650,
  }
}
