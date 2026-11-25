// Declarative executor for all 10 Wu Xing reaction payoffs (5 Sinh + 5 Khac).
// Scales Khac damage by elementPower, reactionEffectPercent, element qualification,
// target resistance/penetration, and PvP damage cap; applies all Sinh/Khac secondary effects.

import type { CombatContext } from '../contracts/combat'
import type { ElementType } from '../foundation/element'
import { getElementResistanceMitigation } from '../combat/Accuracy'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import { applyCombatContextDamageCap } from '../combat/CombatRulesetGuardrails'
import type { RealtimeTriggeredReactionSummary } from '../reaction/RealtimeReactionAdapter'
import { computeSpecializationBonus } from '../stats/QualificationSystem'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerVisualSource } from './WorldCombatSnapshot'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

type ElemStatTriple = {
  readonly power: 'woodPower' | 'firePower' | 'earthPower' | 'metalPower' | 'waterPower'
  readonly res: 'woodResistance' | 'fireResistance' | 'earthResistance' | 'metalResistance' | 'waterResistance'
  readonly pen: 'woodPenetration' | 'firePenetration' | 'earthPenetration' | 'metalPenetration' | 'waterPenetration'
}

const ELEM_KEYS: Readonly<Record<ElementType, ElemStatTriple>> = {
  wood: { power: 'woodPower', res: 'woodResistance', pen: 'woodPenetration' },
  fire: { power: 'firePower', res: 'fireResistance', pen: 'firePenetration' },
  earth: { power: 'earthPower', res: 'earthResistance', pen: 'earthPenetration' },
  metal: { power: 'metalPower', res: 'metalResistance', pen: 'metalPenetration' },
  water: { power: 'waterPower', res: 'waterResistance', pen: 'waterPenetration' },
}

export function executeWuXingReactionPayoff(input: {
  readonly rx: RealtimeTriggeredReactionSummary
  readonly player: PlayerVisualSource
  readonly target: WorldEnemyActor
  readonly hitPipeline: CombatHitPipeline
  readonly timedStatuses: WorldTimedStatusSystem
  readonly attackerElementQualification?: number
  readonly combatContext?: CombatContext
}): number {
  const { rx, player, target, hitPipeline, timedStatuses } = input
  const combatContext = input.combatContext ?? 'pve'
  const stats = player.combatEntity.stats
  const payoff = rx.payoff
  let reactionDamageDealt = 0

  if (payoff.reactionDamageCoefficient > 0) {
    const keys = ELEM_KEYS[rx.parentOrAttackerElement]
    const elemPower = stats[keys.power]
    const elemSpecBonus = computeSpecializationBonus({
      elementQualification: input.attackerElementQualification,
      zoneTierIndex: Math.max(player.combatEntity.zoneTierIndex, target.combatEntity.zoneTierIndex),
    })
    const resMit = getElementResistanceMitigation(
      target.combatEntity.stats[keys.res],
      stats[keys.pen],
      combatContext,
    )
    const raw =
      (stats.might + elemPower * 0.75) *
      payoff.reactionDamageCoefficient *
      (1 + Math.max(0, stats.reactionEffectPercent)) *
      (1 + elemSpecBonus) *
      (1 - resMit)
    const capped = applyCombatContextDamageCap(Math.max(5, raw), target.combatEntity.maxHp, combatContext)
    const minTargetHp = timedStatuses.getCasterNonLethalFloorHp(player.id)
    reactionDamageDealt = hitPipeline.applyReactionDamage(target.combatEntity, capped, player.id, minTargetHp)
  }

  applySinhSecondaryPayoffs(rx, player, target, hitPipeline, timedStatuses)
  applyKhacSecondaryPayoffs(rx, player, target, reactionDamageDealt, hitPipeline, timedStatuses)
  return reactionDamageDealt
}

function applySinhSecondaryPayoffs(
  rx: RealtimeTriggeredReactionSummary,
  player: PlayerVisualSource,
  target: WorldEnemyActor,
  hitPipeline: CombatHitPipeline,
  timedStatuses: WorldTimedStatusSystem,
): void {
  if (rx.relation !== 'sinh') return
  const { payoff } = rx
  const parentStacks = Math.max(1, rx.parentOrAttackerStacks)

  if ((payoff.childPeriodicDamageMultiplier ?? 1) > 1) {
    const bonusPct = Math.max(0, payoff.childPeriodicDamageMultiplier! - 1)
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: `sinh_periodic_${rx.reactionId}`,
      durationSec: 5.0,
      periodicDamageBonusPercent: bonusPct,
    })
  }
  if ((payoff.childElementalPenetrationBonus ?? 0) > 0) {
    const penKey = ELEM_KEYS[rx.childOrDefenderElement].pen
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: `sinh_pen_${rx.reactionId}`,
      durationSec: 5.0,
      statModifiers: [
        {
          id: `sinh_pen_mod_${rx.reactionId}`,
          sourceId: rx.reactionId,
          sourceType: 'buff',
          stat: penKey,
          flat: payoff.childElementalPenetrationBonus!,
        },
      ],
    })
  }
  if (payoff.staggerFraction > 0) {
    timedStatuses.applyStagger({ target, staggerSec: Math.min(0.5, 0.25 + payoff.staggerFraction) })
    const eaBasis =
      player.combatEntity.maxEarthArmor > 0
        ? player.combatEntity.maxEarthArmor
        : Math.round(player.combatEntity.maxHp * 0.2)
    const eaAmount = Math.max(1, Math.round(eaBasis * Math.min(0.35, 0.08 * parentStacks)))
    if (player.combatEntity.maxEarthArmor > 0) {
      hitPipeline.vitals.forgeEarthArmor(player.combatEntity, eaAmount, 'ward_grant', rx.reactionId)
    } else {
      hitPipeline.vitals.grantExternalWard(player.combatEntity, eaAmount, rx.reactionId)
    }
  }
  if ((payoff.extendedChildDurationSec ?? 0) > 0) {
    const mpRestore = Math.max(1, Math.round(player.combatEntity.maxMp * Math.min(0.2, 0.04 * parentStacks)))
    hitPipeline.vitals.applyRealtimeRegen(player.combatEntity, { mp: mpRestore }, rx.reactionId)
  }
}

function applyKhacSecondaryPayoffs(
  rx: RealtimeTriggeredReactionSummary,
  player: PlayerVisualSource,
  target: WorldEnemyActor,
  reactionDamageDealt: number,
  hitPipeline: CombatHitPipeline,
  timedStatuses: WorldTimedStatusSystem,
): void {
  if (rx.relation !== 'khac') return
  const { payoff } = rx

  if (payoff.staggerFraction > 0) {
    timedStatuses.applyStagger({ target, staggerSec: Math.min(0.55, 0.28 + payoff.staggerFraction) })
  }
  for (const statusId of payoff.appliedStatusIds) {
    const dur = payoff.appliedStatusDurations?.[statusId] ?? 4.0
    if (statusId === 'defense_break') {
      timedStatuses.applyArmorShred(target.id, 0.18, Math.max(2.0, dur))
    } else if (statusId === 'defense_erosion') {
      timedStatuses.applyArmorShred(target.id, 0.12, Math.max(3.0, dur))
    } else if (statusId === 'cam_cong') {
      timedStatuses.applyAttackSlow(target.id, 0.25, Math.max(1.5, dur))
    } else if (statusId === 'reaction_bleed') {
      const potency = payoff.appliedStatusPotency?.[statusId] ?? 1
      timedStatuses.applyDot({
        targetId: target.id,
        sourceId: player.id,
        spec: {
          effectId: 'reaction_bleed',
          dpsMightRatio: 0.14,
          durationSec: Math.max(3.0, dur),
          maxStacks: 4,
        },
        sourceMight: player.combatEntity.stats.might,
        sourceAilmentPotencyPercent: player.combatEntity.stats.ailmentPotencyPercent,
        damageMultiplier: potency,
      })
    }
  }
  if (payoff.healFraction > 0 && reactionDamageDealt > 0 && player.combatEntity.alive) {
    const healCut = timedStatuses.getHealCutFraction(player.id)
    const rawHeal = Math.min(
      player.combatEntity.maxHp * Math.max(0.05, payoff.healCapRatio),
      reactionDamageDealt * payoff.healFraction,
    )
    const effectiveHeal = Math.max(0, rawHeal * (1 - healCut))
    if (effectiveHeal > 0) {
      hitPipeline.vitals.applyHealing(player.combatEntity, effectiveHeal, 'healing', rx.reactionId)
    }
  }
}
