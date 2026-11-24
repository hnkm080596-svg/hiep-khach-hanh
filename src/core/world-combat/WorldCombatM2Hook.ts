// Detached M2/M3 combat hit-resolver hook & bonus output applier for WorldCombatRuntime.

import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import type { ElementType } from '../foundation/element'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import type { M2CombatResolverHook } from './WorldCombatHitResolver'
import type {
  M2CombatBonusOutput,
  WorldCombatM2Bridge,
  WorldCombatM2Context,
} from './WorldCombatM2Bridge'
import {
  recordM4EnemyKillTelemetry,
  recordM4PlayerDamagedTelemetry,
  recordM4PlayerHitTelemetry,
  recordM4ReactionTelemetry,
  tryTriggerNatalLethalGuard,
} from './WorldCombatM4Helper'

export function applyM2BonusOutputToEntities(input: {
  readonly output: M2CombatBonusOutput
  readonly vitals: EntityVitalsSystem
  readonly playerEntity: CombatEntity
  readonly targetEntity?: CombatEntity
  readonly agileCooldownReduceFn?: (sec: number) => void
}): void {
  const { output, vitals, playerEntity, targetEntity, agileCooldownReduceFn } = input
  if (output.healHp > 0) {
    vitals.applyHealing(playerEntity, output.healHp, 'healing', 'm2_bonus')
  }
  if (output.restoreMp > 0) {
    vitals.applyRealtimeRegen(playerEntity, { mp: output.restoreMp }, 'm2_bonus')
  }
  if (output.shieldWard > 0) {
    vitals.grantExternalWard(playerEntity, output.shieldWard, 'm2_set_shield')
  }
  if (output.bonusDamage > 0 && targetEntity && targetEntity.alive) {
    vitals.applyDirectDamage(targetEntity, Math.round(output.bonusDamage), 'damage', playerEntity.id)
  }
  if (output.agileCooldownReduceSec > 0 && agileCooldownReduceFn) {
    agileCooldownReduceFn(output.agileCooldownReduceSec)
  }
}

export function createM2CombatResolverHook(input: {
  readonly bridge: WorldCombatM2Bridge
  readonly getContext: () => WorldCombatM2Context | null
  readonly vitals: EntityVitalsSystem
  readonly hasTargetSeal: (targetId: string) => boolean
  readonly getTargetSealStacks?: (targetId: string) => Partial<Readonly<Record<ElementType, number>>>
  readonly reduceAgileCooldown: (sec: number) => void
}): M2CombatResolverHook {
  return {
    getPreHitBonuses: (slotId, skillElement = 'physical') => {
      const ctx = input.getContext()
      if (!ctx) return { armorPierceBonus: 0, scopedCritChanceBonus: 0, scopedCritDamageBonus: 0 }
      const talentSet = new Set(ctx.progression.selectedTalentIds)
      const cast = input.bridge.talentState.getSkillCastModifiers(talentSet, slotId)
      const quals = input.bridge.resolveAttackQualifications(ctx, skillElement)
      return {
        armorPierceBonus: input.bridge.talentState.peekArmorPenetration(talentSet),
        scopedCritChanceBonus: cast.scopedCritChanceBonus,
        scopedCritDamageBonus: cast.scopedCritDamageBonus,
        attackerWeaponQualification: quals.weaponQualification,
        attackerElementQualification: quals.elementQualification,
      }
    },
    getIncomingDamageMultiplier: (player) => {
      const ctx = input.getContext()
      if (!ctx) return 1
      const hpFrac = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
      const talentMult = input.bridge.talentState.getIncomingDamageMultiplier(
        new Set(ctx.progression.selectedTalentIds),
        hpFrac,
      )
      if (!ctx.sect || !ctx.sectRegistry) return talentMult
      const gauge = evaluateActiveSectCombatGauge(ctx.sect, ctx.progression, ctx.sectRegistry)
      return talentMult * Math.max(0.5, 1 - gauge.damageReductionFraction)
    },
    shouldNegateEnemyStrike: () => input.bridge.m4Timers.lethalGuardInvulnRemainingSec > 0,
    tryTriggerLethalGuard: (player) => {
      const ctx = input.getContext()
      return tryTriggerNatalLethalGuard({
        timers: input.bridge.m4Timers,
        natalWeapon: ctx?.natalWeapon,
        equipmentSuppressed: ctx?.equipmentSuppressed,
        player,
        vitals: input.vitals,
      })
    },
    onPlayerHit: ({ player, target, isCrit, damageElement, hpDamage }) => {
      const ctx = input.getContext()
      if (!ctx) return
      const targetSealStacks = input.getTargetSealStacks?.(target.id) ?? {}
      const targetMpRatio = target.combatEntity.maxMp > 0 ? target.combatEntity.currentMp / target.combatEntity.maxMp : 1
      const res = input.bridge.onPlayerHit({
        isCrit,
        targetHasSeal: input.hasTargetSeal(target.id),
        targetSealStacks,
        targetMpRatio,
        targetTelegraphing: target.actorState === 'windup',
        playerHasWard:
          player.combatEntity.currentWard > 0 || (player.combatEntity.externalWard?.amount ?? 0) > 0,
        playerHpFraction: player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp),
        stats: player.combatEntity.stats,
        progression: ctx.progression,
        suppressed: ctx.equipmentSuppressed,
      })
      const extra =
        res.extraFinalDamageMult > 1
          ? Math.round(player.combatEntity.stats.might * (res.extraFinalDamageMult - 1))
          : 0
      applyM2BonusOutputToEntities({
        output: { ...res, bonusDamage: res.bonusDamage + extra },
        vitals: input.vitals,
        playerEntity: player.combatEntity,
        targetEntity: target.combatEntity,
        agileCooldownReduceFn: input.reduceAgileCooldown,
      })
      recordM4PlayerHitTelemetry({ natalWeapon: ctx.natalWeapon, damageElement, hpDamage, healHp: res.healHp })
    },
    onReactionTriggered: ({ player, target }) => {
      const ctx = input.getContext()
      if (!ctx) return
      const targetSealStacks = input.getTargetSealStacks?.(target.id) ?? {}
      applyM2BonusOutputToEntities({
        output: input.bridge.onReactionTriggered(
          player.combatEntity.stats,
          ctx.equipmentSuppressed,
          ctx.progression,
          targetSealStacks,
        ),
        vitals: input.vitals,
        playerEntity: player.combatEntity,
        targetEntity: target.combatEntity,
      })
      recordM4ReactionTelemetry(ctx.natalWeapon)
    },
    onEnemyKilled: (expGained, playerSlice) => {
      const ctx = input.getContext()
      if (!ctx) return
      input.bridge.onEnemyKilled(expGained, playerSlice, ctx.progression, ctx)
      recordM4EnemyKillTelemetry(ctx.natalWeapon, expGained)
    },
    onPlayerDamaged: ({ player, enemy, damageTaken, hpDamage, wardAbsorbed, wardBrokeNow }) => {
      const ctx = input.getContext()
      if (!ctx) return
      const targetSealStacks = input.getTargetSealStacks?.(enemy.id) ?? {}
      const res = input.bridge.onPlayerDamaged({
        damageTaken,
        playerHasWard:
          player.combatEntity.currentWard > 0 || (player.combatEntity.externalWard?.amount ?? 0) > 0,
        wardBrokeNow,
        stats: player.combatEntity.stats,
        progression: ctx.progression,
        targetSealStacks,
        suppressed: ctx.equipmentSuppressed,
      })
      applyM2BonusOutputToEntities({
        output: res,
        vitals: input.vitals,
        playerEntity: player.combatEntity,
        targetEntity: enemy.combatEntity,
      })
      recordM4PlayerDamagedTelemetry({ natalWeapon: ctx.natalWeapon, hpDamage, wardAbsorbed })
    },
  }
}
