// Detached M2/M3 combat hit-resolver hook & bonus output applier for WorldCombatRuntime.

import { applyCombatContextDamageCap } from '../combat/CombatRulesetGuardrails'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatContext, CombatEntity, SkillSlotId } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { isPlayerBareHanded, UNARMED_NATURAL_ARMOR_PIERCE_BONUS } from '../equipment/UnarmedMastery'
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

function applySlotCooldownReductions(
  output: M2CombatBonusOutput,
  reduceSlotCooldownFn?: (slotId: SkillSlotId, sec: number) => void,
  agileCooldownReduceFn?: (sec: number) => void,
): void {
  const slotMap = output.cooldownReduceBySlot
  if (slotMap && reduceSlotCooldownFn) {
    for (const [slotId, sec] of Object.entries(slotMap) as [SkillSlotId, number][]) {
      if (sec > 0) reduceSlotCooldownFn(slotId, sec)
    }
    const extraAgile = output.agileCooldownReduceSec - (slotMap.agile ?? 0)
    if (extraAgile > 0) reduceSlotCooldownFn('agile', extraAgile)
    return
  }
  if (output.agileCooldownReduceSec <= 0) return
  if (reduceSlotCooldownFn) reduceSlotCooldownFn('agile', output.agileCooldownReduceSec)
  else agileCooldownReduceFn?.(output.agileCooldownReduceSec)
}

function applyM2TargetEffects(input: {
  readonly output: M2CombatBonusOutput
  readonly vitals: EntityVitalsSystem
  readonly playerId: string
  readonly targetEntity?: CombatEntity
  readonly applyTargetDebuffsFn?: (
    targetId: string,
    debuffs: { readonly healCutFraction?: number; readonly slowFraction?: number },
  ) => void
  readonly combatContext: CombatContext
  readonly minTargetHp?: number
}): void {
  const { output, vitals, playerId, targetEntity, applyTargetDebuffsFn, combatContext } = input
  if (!targetEntity || !targetEntity.alive) return
  if (output.bonusDamage > 0) {
    const capped = applyCombatContextDamageCap(Math.round(output.bonusDamage), targetEntity.maxHp, combatContext)
    vitals.applyDirectDamage(targetEntity, Math.round(capped), 'damage', playerId, input.minTargetHp)
  }
  if ((output.targetMpDrainRatio ?? 0) > 0 && targetEntity.maxMp > 0) {
    vitals.spendMp(targetEntity, Math.max(1, Math.round(targetEntity.maxMp * output.targetMpDrainRatio!)), playerId)
  }
  if (applyTargetDebuffsFn && ((output.healCutFraction ?? 0) > 0 || (output.slowFraction ?? 0) > 0)) {
    applyTargetDebuffsFn(targetEntity.id, {
      healCutFraction: output.healCutFraction,
      slowFraction: output.slowFraction,
    })
  }
}

export function applyM2BonusOutputToEntities(input: {
  readonly output: M2CombatBonusOutput
  readonly vitals: EntityVitalsSystem
  readonly playerEntity: CombatEntity
  readonly targetEntity?: CombatEntity
  readonly agileCooldownReduceFn?: (sec: number) => void
  readonly reduceSlotCooldownFn?: (slotId: SkillSlotId, sec: number) => void
  readonly applyTargetDebuffsFn?: (
    targetId: string,
    debuffs: { readonly healCutFraction?: number; readonly slowFraction?: number },
  ) => void
  readonly combatContext?: CombatContext
  readonly minTargetHp?: number
}): void {
  const { output, vitals, playerEntity, targetEntity, agileCooldownReduceFn, reduceSlotCooldownFn, applyTargetDebuffsFn } = input
  if (output.healHp > 0) vitals.applyHealing(playerEntity, output.healHp, 'healing', 'm2_bonus')
  if (output.restoreMp > 0) vitals.applyRealtimeRegen(playerEntity, { mp: output.restoreMp }, 'm2_bonus')
  if (output.shieldWard > 0) vitals.grantExternalWard(playerEntity, output.shieldWard, 'm2_set_shield')
  applyM2TargetEffects({
    output,
    vitals,
    playerId: playerEntity.id,
    targetEntity,
    applyTargetDebuffsFn,
    combatContext: input.combatContext ?? 'pve',
    minTargetHp: input.minTargetHp,
  })
  applySlotCooldownReductions(output, reduceSlotCooldownFn, agileCooldownReduceFn)
}

export function createM2CombatResolverHook(input: {
  readonly bridge: WorldCombatM2Bridge
  readonly getContext: () => WorldCombatM2Context | null
  readonly vitals: EntityVitalsSystem
  readonly hasTargetSeal: (targetId: string) => boolean
  readonly getTargetSealStacks?: (targetId: string) => Partial<Readonly<Record<ElementType, number>>>
  readonly getMinTargetHp?: (casterId: string) => number
  readonly reduceAgileCooldown: (sec: number) => void
  readonly reduceSlotCooldown?: (slotId: SkillSlotId, sec: number) => void
  readonly applyTargetDebuffs?: (
    targetId: string,
    debuffs: { readonly healCutFraction?: number; readonly slowFraction?: number },
  ) => void
}): M2CombatResolverHook {
  return {
    getPreHitBonuses: (slotId, skillElement = 'physical', skillWeaponQualification?: WeaponQualificationKey) => {
      const ctx = input.getContext()
      if (!ctx) return { armorPierceBonus: 0, scopedCritChanceBonus: 0, scopedCritDamageBonus: 0 }
      const talentSet = new Set(ctx.progression.selectedTalentIds)
      const cast = input.bridge.talentState.getSkillCastModifiers(talentSet, slotId)
      const quals = input.bridge.resolveAttackQualifications(ctx, skillElement, skillWeaponQualification)
      const unarmedPierce = isPlayerBareHanded(ctx.equipment, ctx.equipmentSuppressed)
        ? UNARMED_NATURAL_ARMOR_PIERCE_BONUS
        : 0
      return {
        armorPierceBonus: input.bridge.talentState.peekArmorPenetration(talentSet) + unarmedPierce,
        scopedCritChanceBonus: cast.scopedCritChanceBonus,
        scopedCritDamageBonus: cast.scopedCritDamageBonus,
        attackerWeaponKey: quals.weaponKey,
        attackerWeaponQualification: quals.weaponQualification,
        attackerElementQualification: quals.elementQualification,
      }
    },
    getDefenderWeaponQualification: (weaponKey) => {
      const ctx = input.getContext()
      return ctx ? input.bridge.resolveDefenderWeaponQualification(ctx.progression, weaponKey) : 0
    },
    tryGetGemSealInjectionElement: (slotId) => {
      const ctx = input.getContext()
      if (!ctx) return null
      return input.bridge.tryConsumeGemSealInjection(slotId, ctx.equipment, ctx.equipmentSuppressed)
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
      const extra = res.extraFinalDamageMult > 1 ? Math.round(hpDamage * (res.extraFinalDamageMult - 1)) : 0
      applyM2BonusOutputToEntities({
        output: { ...res, bonusDamage: res.bonusDamage + extra },
        vitals: input.vitals,
        playerEntity: player.combatEntity,
        targetEntity: target.combatEntity,
        agileCooldownReduceFn: input.reduceAgileCooldown,
        reduceSlotCooldownFn: input.reduceSlotCooldown,
        applyTargetDebuffsFn: input.applyTargetDebuffs,
        minTargetHp: input.getMinTargetHp?.(player.id),
      })
      recordM4PlayerHitTelemetry({ natalWeapon: ctx.natalWeapon, damageElement, hpDamage, healHp: res.healHp })
    },
    onReactionTriggered: ({ player, target, preReactionSeals, triggerElement, playerSlice }) => {
      const ctx = input.getContext()
      if (!ctx) return
      const targetSealStacks = preReactionSeals ?? input.getTargetSealStacks?.(target.id) ?? {}
      applyM2BonusOutputToEntities({
        output: input.bridge.onReactionTriggered(
          player.combatEntity.stats,
          ctx.equipmentSuppressed,
          ctx.progression,
          targetSealStacks,
          triggerElement,
          playerSlice,
        ),
        vitals: input.vitals,
        playerEntity: player.combatEntity,
        targetEntity: target.combatEntity,
        agileCooldownReduceFn: input.reduceAgileCooldown,
        reduceSlotCooldownFn: input.reduceSlotCooldown,
        applyTargetDebuffsFn: input.applyTargetDebuffs,
        minTargetHp: input.getMinTargetHp?.(player.id),
      })
      recordM4ReactionTelemetry(ctx.natalWeapon)
    },
    onEnemyKilled: (expGained, playerSlice, killElement, skillWeaponQualification) => {
      const ctx = input.getContext()
      if (!ctx) return
      input.bridge.onEnemyKilled(
        expGained,
        playerSlice,
        ctx.progression,
        ctx,
        killElement,
        skillWeaponQualification,
      )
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
        agileCooldownReduceFn: input.reduceAgileCooldown,
        reduceSlotCooldownFn: input.reduceSlotCooldown,
        applyTargetDebuffsFn: input.applyTargetDebuffs,
        minTargetHp: input.getMinTargetHp?.(player.id),
      })
      recordM4PlayerDamagedTelemetry({ natalWeapon: ctx.natalWeapon, hpDamage, wardAbsorbed })
    },
  }
}
