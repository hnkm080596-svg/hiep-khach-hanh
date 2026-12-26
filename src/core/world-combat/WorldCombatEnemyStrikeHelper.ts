// Enemy strike resolution helpers for WorldCombatHitResolver.
// Split out to keep the resolver class under the QA LOC gate.
// Uses structural port types so this module never imports back from the resolver.

import type { ElementOrPhysical } from '../contracts/combat'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { MutableActionPlayer } from './WorldCombatSnapshot'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { resolveV3EnemyActionHit } from '../combat/wuxiaCombatBridge'
import { resolveIncomingPlayerFloorHp } from './WorldCombatEnemyHooksHelper'

export interface EnemyStrikePorts {
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly m2Hook?: { getIncomingDamageMultiplier(player: MutableActionPlayer): number }
  readonly getExtraIncomingDamageMultiplier?: (player: MutableActionPlayer) => number
  readonly random?: () => number
  readonly getActiveZoneTierIndex?: () => number
  readonly nextSeq: () => number
  readonly hitPipeline: { readonly vitals: import('../combat/EntityVitalsSystem').EntityVitalsSystem }
  readonly getPxPerMeter?: () => number
}

export interface EnemyIncomingMods {
  readonly isInvulnerable?: boolean
  readonly manaShieldFraction?: number
  readonly manaShieldMaxMpFraction?: number
  readonly manaShieldDamagePerMp?: number
  readonly manaShieldMinMpFloorFraction?: number
}

export function resolveEnemyActionHitWithPorts(args: {
  readonly ports: EnemyStrikePorts
  readonly enemy: WorldEnemyActor
  readonly player: MutableActionPlayer
  readonly playerAssembled: AssembledUnitStats
  readonly activePassives: readonly string[]
  readonly inMods: EnemyIncomingMods | undefined
  readonly sourceSkillId: string
  readonly elementOverride?: ElementOrPhysical
  readonly powerMultiplierOverride?: number
}) {
  const { ports, enemy, player, playerAssembled, activePassives, inMods, sourceSkillId } = args
  const enemyDmgOutMult = ports.timedStatuses?.getOutgoingDamageMultiplier(enemy.id) ?? 1
  const incomingMult =
    (ports.m2Hook?.getIncomingDamageMultiplier(player) ?? 1) *
    (ports.getExtraIncomingDamageMultiplier?.(player) ?? 1) *
    enemyDmgOutMult
  const rFn = ports.random ?? (() => 0.5)
  const strikeElement = args.elementOverride ?? enemy.spawnSpec.element
  return resolveV3EnemyActionHit({
    enemy, player, defenderStats: playerAssembled, defenderActivePassiveIds: activePassives,
    zoneTierIndex: ports.getActiveZoneTierIndex?.() ?? 0, element: strikeElement,
    damageTypeOverride:
      enemy.weaponQualification === 'hidden_flute' || strikeElement !== 'physical'
        ? 'internal'
        : 'external',
    skillId: sourceSkillId, powerMultiplier: args.powerMultiplierOverride ?? 1.0,
    incomingMultiplier: Math.max(0.01, incomingMult),
    manaShieldFraction: inMods?.manaShieldFraction, manaShieldMaxMpFraction: inMods?.manaShieldMaxMpFraction, manaShieldDamagePerMp: inMods?.manaShieldDamagePerMp, manaShieldMinMpFloorFraction: inMods?.manaShieldMinMpFloorFraction,
    perfectParryActive: false, hitGroupId: `hg_enemy_${enemy.id}_${ports.nextSeq()}`,
    minTargetHp: resolveIncomingPlayerFloorHp(ports.timedStatuses, player.id, false, enemy),
    rolls: { hit01: rFn(), block01: rFn(), crit01: rFn(), critTier01: rFn(), multiHit01: rFn() },
    vitals: ports.hitPipeline.vitals, pxPerMeter: ports.getPxPerMeter?.(),
  })
}

export function resolveEnemyStrikeFloorHp(input: {
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly enemy: WorldEnemyActor
  readonly playerId: string
}): number {
  const { timedStatuses, enemy, playerId } = input
  return Math.max(
    enemy.spawnSpec.isImmortalDummy ? 1 : 0,
    enemy.nonLethalMinHp ?? 0,
    timedStatuses?.getCasterNonLethalFloorHp(playerId) ?? 0,
  )
}
