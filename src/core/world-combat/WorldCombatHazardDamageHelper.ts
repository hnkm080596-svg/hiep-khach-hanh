// Hazard damage resolution for enemy ground zones (mitigation, poison immunity, xinfa resists).
// Split out of WorldCombatEnemyHooksHelper to keep both files under the QA LOC gate.

import type { ElementOrPhysical } from '../contracts/combat'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { applyHazardDamageWithXinfaResists, mapElementToPianxiangV34 } from './WorldXinfaPassiveHelper'

export interface HazardDamageOutcome {
  readonly applied: number
  readonly totalHit: number
  readonly manaShieldAbsorbed: number
  readonly wardBrokeNow: boolean
}

function resolveHazardMitigationMultiplier(ce: PlayerActorState['combatEntity']): number {
  const drMult = Math.max(0.25, 1 - Math.max(-0.5, Math.min(0.75, ce.stats.finalDamageReductionPercent ?? 0)))
  const neiDefMult = Math.max(0.25, 1 - Math.max(0, Math.min(0.75, ce.stats.armorMitigationPercent ?? 0)))
  return drMult * neiDefMult
}

function applyHazardDamageWithoutXinfa(input: {
  readonly player: PlayerActorState
  readonly rawDamage: number
  readonly reason: 'dot' | 'damage'
  readonly sourceId: string
  readonly minFloorHp: number
  readonly vitals: EntityVitalsSystem
}): HazardDamageOutcome {
  const ce = input.player.combatEntity
  const mitigated = Math.max(1, Math.round(input.rawDamage * resolveHazardMitigationMultiplier(ce)))
  const wardBefore = ce.currentWard + (ce.externalWard?.amount ?? 0)
  const absorbed = input.vitals.resolveLandedHitAbsorbAndDamage(ce, {
    incomingDamage: mitigated,
    manaShieldFraction: 0,
    reason: input.reason,
    sourceId: input.sourceId,
    minTargetHp: input.minFloorHp,
  })
  const wardAfter = ce.currentWard + (ce.externalWard?.amount ?? 0)
  return {
    applied: absorbed.hpDamage,
    totalHit: absorbed.hpDamage + absorbed.wardAbsorbed + absorbed.externalWardAbsorbed + absorbed.earthArmorAbsorbed,
    manaShieldAbsorbed: 0,
    wardBrokeNow: wardBefore > 0 && wardAfter <= 0,
  }
}

export function resolveHazardDamageOutcome(input: {
  readonly xinfaRuntime?: XinfaPassiveRuntimeV34
  readonly activePassiveIds?: readonly string[]
  readonly player: PlayerActorState
  readonly rawDamage: number
  readonly isPoison: boolean
  readonly isPoisonImmune?: boolean
  readonly element?: ElementOrPhysical
  readonly reason: 'dot' | 'damage'
  readonly sourceId: string
  readonly minFloorHp: number
  readonly vitals: EntityVitalsSystem
}): HazardDamageOutcome | null {
  if (!input.xinfaRuntime) {
    if (input.isPoison && input.isPoisonImmune) return null
    return applyHazardDamageWithoutXinfa({
      player: input.player,
      rawDamage: input.rawDamage,
      reason: input.reason,
      sourceId: input.sourceId,
      minFloorHp: input.minFloorHp,
      vitals: input.vitals,
    })
  }
  const haz = applyHazardDamageWithXinfaResists({
    runtime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds, playerEntity: input.player.combatEntity,
    rawDamage: input.rawDamage, isPoisonHazard: input.isPoison, isPoisonImmune: input.isPoisonImmune,
    incomingPianxiang: input.isPoison ? 'du' : mapElementToPianxiangV34(input.element ?? 'physical'),
    reason: input.reason, sourceId: input.sourceId, minFloorHp: input.minFloorHp, vitals: input.vitals,
  })
  return {
    applied: haz.applied,
    totalHit: haz.totalAbsorbedAndDamage,
    manaShieldAbsorbed: haz.manaShieldAbsorbed,
    wardBrokeNow: haz.wardBrokeNow,
  }
}

export function isPoisonHazardSource(input: {
  readonly isPoisonHazard?: boolean
  readonly sourceSkillId: string
  readonly element?: ElementOrPhysical
}): boolean {
  return Boolean(
    input.isPoisonHazard ||
      input.sourceSkillId.includes('doc_vu') ||
      input.sourceSkillId.includes('poison') ||
      input.sourceSkillId.includes('venom') ||
      input.element === 'wood',
  )
}
