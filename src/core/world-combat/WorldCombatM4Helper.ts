// Detached M4 helper bridging Natal Weapon Stage 3 Lethal Guard, Stage 4 3.0s Spirit Strike,
// real 2.5D Ming Ji telemetry accumulation, and active Profession Consumable buffs.

import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { ElementOrPhysical } from '../contracts/combat'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { StatModifier } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { ElementType } from '../foundation/element'
import { recordMingJiCombatTelemetry } from '../natal-weapon/MingJiSystem'
import {
  grantNatalWeaponExp,
  resolveNatalWeaponStatModifiers,
} from '../natal-weapon/NatalWeaponSystem'
import {
  getEquippedProfessionElement,
  resolveProfessionConsumableStatModifiers,
} from '../profession/WuXingProfessionSystem'
import { ALL_WUXING_REACTION_CAPABILITY } from '../reaction/ReactionCapabilities'
import { createDefaultSealProvenance } from '../reaction/ReactionProvenance'
import type { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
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

const MING_JI_ELEMENT_MAP: Readonly<Record<string, ElementType>> = {
  khi: 'metal',
  khoang: 'earth',
  lam: 'wood',
  thao: 'wood',
  dan: 'water',
  tuu: 'fire',
}

function resolveNatalSpiritStrikeElement(
  natalWeapon: NatalWeaponSlice,
  progression?: ProgressionSlice,
): ElementType {
  if (progression) {
    const profElem = getEquippedProfessionElement(progression)
    if (profElem) return profElem
  }
  const activeMingJi = natalWeapon.inscribedCharacterId
  if (activeMingJi && MING_JI_ELEMENT_MAP[activeMingJi]) {
    return MING_JI_ELEMENT_MAP[activeMingJi]!
  }
  return natalWeapon.weaponType === 'seal' ? 'earth' : 'metal'
}

export function stepNatalWeaponCombatTimers(input: {
  readonly timers: NatalWeaponCombatTimers
  readonly dtSeconds: number
  readonly natalWeapon?: NatalWeaponSlice
  readonly progression?: ProgressionSlice
  readonly equipmentSuppressed?: boolean
  readonly player: PlayerVisualSource
  readonly target?: WorldEnemyActor
  readonly vitals: EntityVitalsSystem
  readonly hitPipeline?: CombatHitPipeline
  readonly reactionAdapter?: RealtimeReactionAdapter
  readonly nowMs?: number
  readonly minTargetHp?: number
}): { readonly spiritStrikeDamage: number; readonly strikeElement?: ElementOrPhysical } {
  const {
    timers,
    dtSeconds,
    natalWeapon,
    progression,
    equipmentSuppressed,
    player,
    target,
    vitals,
    hitPipeline,
    reactionAdapter,
    nowMs,
  } = input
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

  const strikeElement = resolveNatalSpiritStrikeElement(natalWeapon, progression)
  let dealt = 0
  if (hitPipeline) {
    const outcome = hitPipeline.resolveActionHit(player.combatEntity, target.combatEntity, {
      hitGroupId: `hg_natal_${nowMs ?? 0}_${target.id}`,
      damageType: 'elemental',
      components: [{ kind: 'element', element: strikeElement, ratio: 1 }],
      powerMultiplier: 0.45,
      spatialHitConfirmed: true,
      unevadable: true,
      minTargetHp: input.minTargetHp,
    })
    dealt = Math.max(outcome.hpDamage, Math.round(outcome.finalDamage))
    if (target.combatEntity.alive && reactionAdapter) {
      reactionAdapter.resolveHitPhase({
        targetId: target.id,
        appliedStacks: 1,
        provenance: createDefaultSealProvenance(player.combatEntity.id, 'natal_spirit_strike'),
        phase: {
          hitGroupId: `hg_natal_${nowMs ?? 0}_${target.id}`,
          phaseIndex: 0,
          element: strikeElement,
          sourceId: player.id,
          capability: ALL_WUXING_REACTION_CAPABILITY,
        },
      })
    }
  } else {
    const rawDamage = Math.max(8, Math.round(player.combatEntity.stats.might * 0.45))
    dealt = Math.max(rawDamage, vitals.applyDirectDamage(target.combatEntity, rawDamage, 'damage', 'natal_spirit_strike', input.minTargetHp))
  }
  if (nowMs !== undefined) target.lastCombatTimestampMs = nowMs
  target.dummyOutOfCombatSec = 0
  target.hitFlashRemainingMs = 160
  recordMingJiCombatTelemetry(natalWeapon, {
    damageElement: strikeElement,
    damageAmount: dealt,
  })
  return { spiritStrikeDamage: dealt, strikeElement }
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
