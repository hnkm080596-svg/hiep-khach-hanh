// Detached M4 helper bridging active Profession Consumable buffs and passive telemetry counters
// (Natal Weapon combat stats, 3.0s Spirit Strikes, and Lethal Guard purged under V3 Wuxia Reboot).

import type { ElementOrPhysical } from '../contracts/combat'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { StatModifier } from '../contracts/stats'
import { recordMingJiCombatTelemetry } from '../natal-weapon/MingJiSystem'
import { grantNatalWeaponExp } from '../natal-weapon/NatalWeaponSystem'
import { resolveProfessionConsumableStatModifiers } from '../profession/WuXingProfessionSystem'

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

const CRIT_RATING_TO_RATE_SCALE = 0.0005
const SPEED_STAT_TO_ATTACK_SPEED_PCT_SCALE = 0.01
const DEFAULT_SPEED_ATTACK_SPEED_BONUS = 0.1

function mapM4ConsumableModifier(mod: StatModifier): StatModifier {
  if (mod.stat === 'critRating') {
    const rating = typeof mod.flat === 'number' && Number.isFinite(mod.flat) ? mod.flat : 0
    return {
      ...mod,
      stat: 'criticalRate',
      flat: Number((rating * CRIT_RATING_TO_RATE_SCALE).toFixed(6)),
    }
  }
  if (mod.stat === 'speed') {
    const pctBonus =
      typeof mod.flat === 'number' && Number.isFinite(mod.flat)
        ? Number((mod.flat * SPEED_STAT_TO_ATTACK_SPEED_PCT_SCALE).toFixed(6))
        : (mod.percent ?? DEFAULT_SPEED_ATTACK_SPEED_BONUS)
    return {
      ...mod,
      stat: 'speed',
      flat: 0,
      percent: pctBonus,
    }
  }
  return mod
}

export function buildM4CombatStatModifiers(input: {
  readonly natalWeapon?: NatalWeaponSlice
  readonly professionEconomy?: ProfessionEconomySlice
  readonly equipmentSuppressed?: boolean
  readonly nowMs: number
}): StatModifier[] {
  if (!input.professionEconomy || input.equipmentSuppressed) return []
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? input.nowMs : 0
  return resolveProfessionConsumableStatModifiers(input.professionEconomy, safeNow).map(mapM4ConsumableModifier)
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
