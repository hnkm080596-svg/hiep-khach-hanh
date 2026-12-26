// Runtime bridge wiring WuxiaDamagePipeline (9-step Ch. #10), WeaponCastValidator
// (cast-time Weapon Lock + Mid-Cast Swap + Auto-Combat filter),
// and UnitStatAssembler into live WorldCombatRuntime & WorldCombatHitResolver.

import type { CombatContext, CombatEntity, CombatHitOutcome, CombatSkillDef, ElementOrPhysical, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { asCombatEntityId } from '../foundation/ids'
import { DEFAULT_WORLD_PX_PER_METER, type WorldPoint } from '../foundation/spatial25d'
import type { PianxiangId } from '../pianxiang/pianxiang'
import { type AssembledUnitStats } from '../stats/UnitStatAssembler'
import type { SkillSlotKey } from '../xinfa/XinfaContracts'
import { resolveStaticV3MartialSkill } from '../../data/xinfa/v3MartialSkillsCatalog'
import {
  buildUncappedEnemyAssembledStats,
  resolveMeterSpaceFacingRelation,
  type AttackFacingRelation,
} from './assembledCombatAdapter'
import type { EntityVitalsSystem } from './EntityVitalsSystem'
import {
  elementToPianxiang,
  qualificationToWeaponMasteryKey,
  skillSlotIdToSlotKey,
} from './weaponKeyBridge'
import {
  filterAutoCombatCastableSlots,
  shouldCancelMidCastOnWeaponSwap,
  validateSkillCastAtTime,
  type CastBlockReason,
  type CastableSkillDescriptor,
} from './WeaponCastValidator'
import { resolveWuxiaDamageHit, type WuxiaDamageResult, type WuxiaDamageRolls } from './WuxiaDamagePipeline'

function buildCastDescriptor(
  skill: CombatSkillDef,
  requiredWeapon: WeaponQualificationKey,
  sectExclusiveAffiliation?: string | null,
): CastableSkillDescriptor {
  const resolvedAffiliation =
    sectExclusiveAffiliation !== undefined
      ? sectExclusiveAffiliation
      : (resolveStaticV3MartialSkill(skill.skillId)?.sectExclusiveAffiliation ?? null)
  return {
    skillId: skill.skillId,
    requiredWeaponTypes: [qualificationToWeaponMasteryKey(requiredWeapon)],
    pianxiangType: elementToPianxiang(skill.element),
    baseMpCost: skill.mpCost,
    ...(resolvedAffiliation ? { sectExclusiveAffiliation: resolvedAffiliation } : {}),
  }
}

export function evaluateRuntimeSkillCast(input: {
  readonly slotId: SkillSlotId
  readonly skill: CombatSkillDef | null
  readonly requiredWeapon: WeaponQualificationKey
  readonly equippedWeapon: WeaponQualificationKey
  readonly isSkillLearned: boolean
  readonly activeSectId: string | null
  readonly sectExclusiveAffiliation?: string | null
  readonly betrayedSectIds?: readonly string[]
  readonly currentMp: number
  readonly mpCostReductionRate: number
  readonly talentMpMultiplier: number
  readonly cooldownRemainingSec: number
  readonly isSilenced: boolean
}): {
  readonly allowed: boolean
  readonly blockReason: CastBlockReason
  readonly effectiveMpCost: number
} {
  const descriptor = input.skill
    ? buildCastDescriptor(input.skill, input.requiredWeapon, input.sectExclusiveAffiliation)
    : null
  const res = validateSkillCastAtTime({
    slotKey: skillSlotIdToSlotKey(input.slotId),
    skill: descriptor,
    equippedWeaponType: qualificationToWeaponMasteryKey(input.equippedWeapon),
    isSkillLearned: input.isSkillLearned,
    currentAffiliation: input.activeSectId,
    betrayedSectIds: input.betrayedSectIds,
    currentMp: input.currentMp,
    mpCostReductionRate: input.mpCostReductionRate,
    talentMpMultiplier: input.talentMpMultiplier,
    cooldownRemainingSec: input.cooldownRemainingSec,
    isSilenced: input.isSilenced,
  })
  return { allowed: res.allowed, blockReason: res.blockReason, effectiveMpCost: res.effectiveMpCost }
}

export function filterRuntimeAutoCombatSlots(
  entries: readonly { readonly slotId: SkillSlotId; readonly skill: CombatSkillDef; readonly requiredWeapon: WeaponQualificationKey }[],
  equippedWeapon: WeaponQualificationKey,
  betrayedSectIds?: readonly string[],
): readonly SkillSlotId[] {
  const mapped: Array<{ readonly slotKey: SkillSlotKey; readonly skill: CastableSkillDescriptor | null; readonly slotId: SkillSlotId }> =
    entries.map((entry) => ({
      slotKey: skillSlotIdToSlotKey(entry.slotId),
      skill: buildCastDescriptor(entry.skill, entry.requiredWeapon),
      slotId: entry.slotId,
    }))
  return filterAutoCombatCastableSlots(mapped, qualificationToWeaponMasteryKey(equippedWeapon), betrayedSectIds).map((e) => e.slotId)
}

export function shouldCancelActiveCastOnWeaponChange(
  requiredWeapon: WeaponQualificationKey,
  newEquippedWeapon: WeaponQualificationKey,
): boolean {
  return shouldCancelMidCastOnWeaponSwap(
    [qualificationToWeaponMasteryKey(requiredWeapon)],
    qualificationToWeaponMasteryKey(newEquippedWeapon),
  )
}

export interface BridgePlayerActor {
  readonly id: string
  readonly combatEntity: CombatEntity
  readonly position: WorldPoint
  readonly aimAngleRad: number
  readonly isResting: boolean
}

export interface BridgeEnemyActor {
  readonly id: string
  readonly combatEntity: CombatEntity
  readonly position: WorldPoint
  readonly aimAngleRad: number
  readonly weaponQualification?: WeaponQualificationKey
  readonly weaponQualificationValue?: number
  readonly spawnSpec: { readonly element: ElementOrPhysical; readonly name?: string }
  readonly template?: { readonly element?: ElementOrPhysical }
}

export function resolveV3PlayerActionHit(input: {
  readonly attacker: AssembledUnitStats
  readonly player: BridgePlayerActor
  readonly target: BridgeEnemyActor
  readonly zoneTierIndex: number
  readonly skill: CombatSkillDef
  readonly stage?: SkillStageDeliverySpec
  readonly stagePowerRatio?: number
  readonly hitPowerOverride?: number
  readonly flatBonusDamageScaleOverride?: number
  readonly postScaleDamageMultiplier?: number
  readonly isBackstab: boolean
  readonly facing?: AttackFacingRelation
  readonly extraDamageMultiplier: number
  readonly extraCritRate?: number
  readonly armorPierceFraction?: number
  readonly armorShredFraction?: number
  readonly defenderIsStunned: boolean
  readonly hitGroupId: string
  readonly minTargetHp: number
  readonly rolls: WuxiaDamageRolls
  readonly vitals: EntityVitalsSystem
  readonly mainScrollId?: string | null
  readonly attackerActivePassiveIds?: readonly string[]
  readonly targetIsDebuffed?: boolean
  readonly distinctDebuffCount?: number
  readonly sucTheStacks?: number
  readonly isCounterHit?: boolean
  readonly isAutoAttack?: boolean
  readonly multiHitAllowed?: boolean
  readonly forceMultiHit?: boolean
  readonly forceGuaranteedCrit?: boolean
  readonly guaranteedCritMinMultiplier?: number
  readonly skillNodeLevel?: number
  readonly spellGroupId?: string
  readonly spellGroupIds?: readonly string[]
  readonly pianxiangOverride?: PianxiangId
  readonly dashOrigin?: WorldPoint
}): { readonly outcome: CombatHitOutcome; readonly v3Result: WuxiaDamageResult } {
  const { attacker, player, target, skill, stage } = input
  const defender = buildUncappedEnemyAssembledStats(target, input.zoneTierIndex)
  const rawRatio = input.hitPowerOverride ?? skill.powerMultiplier * (input.stagePowerRatio ?? 1)
  const baseValue = Math.max(100, Math.round(rawRatio * 10_000))
  const flatScale = input.flatBonusDamageScaleOverride ?? stage?.flatBonusDamageScale ?? 1
  const addValue = Math.max(0, Math.round((skill.flatBonusDamage ?? 0) * flatScale * 50_000))
  const postScaleFlatDamage = Math.max(0, (skill.postScaleFlatBonus ?? 0) * flatScale)
  const shieldNow = Math.max(0, target.combatEntity.currentWard + (target.combatEntity.externalWard?.amount ?? 0))
  const v3DamageType = skill.damageType === 'physical' ? 'external' : 'internal'
  const effectiveFacing: AttackFacingRelation = input.facing ?? (input.isBackstab ? 'back' : 'front')

  const v3Result = resolveWuxiaDamageHit({
    attacker,
    defender,
    skill: {
      skillId: skill.skillId,
      damageType: v3DamageType,
      pianxiang: input.pianxiangOverride ?? elementToPianxiang(skill.element),
      baseValue,
      addValue,
      postScaleFlatDamage,
      weaponLock: skill.weaponQualification ? qualificationToWeaponMasteryKey(skill.weaponQualification) : undefined,
      ...(input.skillNodeLevel !== undefined ? { skillNodeLevel: input.skillNodeLevel } : {}),
      ...(input.spellGroupId ? { spellGroupId: input.spellGroupId } : {}),
      ...(input.spellGroupIds?.length ? { spellGroupIds: input.spellGroupIds } : {}),
      extraArmorPenRate: Math.min(
        0.95,
        (input.armorPierceFraction ?? ((stage?.armorPierceFraction ?? 0) + (skill.armorPierceFraction ?? 0))) +
          (input.armorShredFraction ?? 0),
      ),
      extraCritRate: input.extraCritRate ?? 0,
      extraTotalDamagePct: Math.max(-0.5, input.extraDamageMultiplier - 1),
      ...(input.postScaleDamageMultiplier !== undefined ? { postScaleDamageMultiplier: input.postScaleDamageMultiplier } : {}),
    },
    attackerMainScrollId: input.mainScrollId ?? null,
    attackerActivePassiveIds: input.attackerActivePassiveIds,
    targetIsDebuffed: input.targetIsDebuffed,
    distinctDebuffCount: input.distinctDebuffCount,
    sucTheStacks: input.sucTheStacks,
    isCounterHit: input.isCounterHit,
    isAutoAttack: input.isAutoAttack,
    multiHitAllowed: input.multiHitAllowed,
    forceMultiHit: input.forceMultiHit,
    forceGuaranteedCrit: input.forceGuaranteedCrit,
    guaranteedCritMinMultiplier: input.guaranteedCritMinMultiplier,
    skillMpCost: skill.mpCost,
    attackerIsPlayer: true,
    facing: effectiveFacing,
    defenderIsStunned: input.defenderIsStunned,
    defenderCurrentShield: shieldNow,
    rolls: input.rolls,
  })

  if (v3Result.outcome !== 'hit') {
    return {
      v3Result,
      outcome: {
        sourceId: asCombatEntityId(player.id),
        targetId: asCombatEntityId(target.id),
        hitGroupId: input.hitGroupId,
        outcome: 'miss',
        damageType: skill.damageType,
        rawDamage: 0,
        finalDamage: 0,
        hpDamage: 0,
        earthArmorAbsorbed: 0,
        externalWardAbsorbed: 0,
        wardAbsorbed: 0,
        manaShieldAbsorbed: 0,
        critical: false,
        dodged: true,
        blocked: false,
        evadeLayer: 'accuracy_evasion',
        targetKilled: false,
      },
    }
  }

  const absorb = input.vitals.resolveLandedHitAbsorbAndDamage(target.combatEntity, {
    incomingDamage: v3Result.finalDamage,
    manaShieldFraction: 0,
    reason: 'damage',
    sourceId: asCombatEntityId(player.id),
    minTargetHp: input.minTargetHp,
  })
  if (v3Result.leechedHp > 0 && player.combatEntity.alive) {
    input.vitals.applyHealing(player.combatEntity, v3Result.leechedHp, 'leech', asCombatEntityId(player.id))
  }

  return {
    v3Result,
    outcome: {
      sourceId: asCombatEntityId(player.id),
      targetId: asCombatEntityId(target.id),
      hitGroupId: input.hitGroupId,
      outcome: absorb.hpDamage > 0 ? 'taken' : 'absorbed',
      damageType: skill.damageType,
      rawDamage: v3Result.finalDamage,
      finalDamage: v3Result.finalDamage,
      hpDamage: absorb.hpDamage,
      earthArmorAbsorbed: absorb.earthArmorAbsorbed,
      externalWardAbsorbed: absorb.externalWardAbsorbed,
      wardAbsorbed: absorb.wardAbsorbed,
      manaShieldAbsorbed: absorb.manaShieldAbsorbed,
      critical: v3Result.isCrit,
      dodged: false,
      blocked: v3Result.blocked,
      ...(effectiveFacing === 'back' ? { backstab: true } : {}),
      evadeLayer: 'none',
      targetKilled: !target.combatEntity.alive,
    },
  }
}

export function resolveV3EnemyActionHit(input: {
  readonly enemy: BridgeEnemyActor
  readonly player: BridgePlayerActor
  readonly defenderStats: AssembledUnitStats
  readonly defenderActivePassiveIds?: readonly string[]
  readonly zoneTierIndex: number
  readonly element: ElementOrPhysical
  readonly damageTypeOverride?: 'external' | 'internal'
  readonly skillId: string
  readonly powerMultiplier: number
  readonly incomingMultiplier: number
  readonly manaShieldFraction?: number
  readonly manaShieldMaxMpFraction?: number
  readonly manaShieldDamagePerMp?: number
  readonly manaShieldMinMpFloorFraction?: number
  readonly perfectParryActive?: boolean
  readonly hitGroupId: string
  readonly minTargetHp: number
  readonly combatContext?: CombatContext
  readonly rolls: WuxiaDamageRolls
  readonly vitals: EntityVitalsSystem
  readonly pxPerMeter?: number
}): { readonly outcome: CombatHitOutcome; readonly v3Result: WuxiaDamageResult } {
  const { enemy, player, defenderStats } = input
  const attacker = buildUncappedEnemyAssembledStats(enemy, input.zoneTierIndex)
  const facing = resolveMeterSpaceFacingRelation(
    enemy.position,
    player.position,
    player.aimAngleRad,
    input.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER,
  )
  const v3DamageType = input.damageTypeOverride ?? (input.element === 'physical' ? 'external' : 'internal')
  const shieldNow = Math.max(0, player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0))
  const v3Result = resolveWuxiaDamageHit({
    attacker,
    defender: defenderStats,
    skill: {
      skillId: input.skillId,
      damageType: v3DamageType,
      pianxiang: elementToPianxiang(input.element),
      baseValue: Math.max(100, Math.round(input.powerMultiplier * 10_000)),
    },
    attackerIsPlayer: false,
    defenderActivePassiveIds: input.defenderActivePassiveIds,
    facing,
    defenderPerfectParryActive: input.perfectParryActive,
    defenderIsStunned: Boolean(player.isResting),
    defenderCurrentShield: shieldNow,
    isPvp: Boolean(input.combatContext && input.combatContext !== 'pve'),
    rolls: input.rolls,
  })
  if (v3Result.outcome === 'perfect_parry') {
    return {
      v3Result,
      outcome: {
        sourceId: enemy.combatEntity.id,
        targetId: player.combatEntity.id,
        hitGroupId: input.hitGroupId,
        outcome: 'absorbed',
        damageType: input.element === 'physical' ? 'physical' : 'elemental',
        rawDamage: 0,
        finalDamage: 0,
        hpDamage: 0,
        earthArmorAbsorbed: 0,
        externalWardAbsorbed: 0,
        wardAbsorbed: 0,
        manaShieldAbsorbed: 0,
        critical: false,
        dodged: false,
        blocked: false,
        parried: true,
        evadeLayer: 'none',
        targetKilled: false,
      },
    }
  }
  if (v3Result.outcome === 'dodged') {
    return {
      v3Result,
      outcome: {
        sourceId: enemy.combatEntity.id,
        targetId: player.combatEntity.id,
        hitGroupId: input.hitGroupId,
        outcome: 'miss',
        damageType: input.element === 'physical' ? 'physical' : 'elemental',
        rawDamage: 0,
        finalDamage: 0,
        hpDamage: 0,
        earthArmorAbsorbed: 0,
        externalWardAbsorbed: 0,
        wardAbsorbed: 0,
        manaShieldAbsorbed: 0,
        critical: false,
        dodged: true,
        blocked: false,
        evadeLayer: 'accuracy_evasion',
        targetKilled: false,
      },
    }
  }
  const scaledDmg = Math.max(0, Math.round(v3Result.finalDamage * Math.max(0, input.incomingMultiplier)))
  const absorb = input.vitals.resolveLandedHitAbsorbAndDamage(player.combatEntity, {
    incomingDamage: scaledDmg,
    manaShieldFraction: input.manaShieldFraction ?? 0,
    ...(input.manaShieldMaxMpFraction !== undefined ? { manaShieldMaxMpFraction: input.manaShieldMaxMpFraction } : {}),
    ...(input.manaShieldDamagePerMp !== undefined ? { manaShieldDamagePerMp: input.manaShieldDamagePerMp } : {}),
    ...(input.manaShieldMinMpFloorFraction !== undefined ? { manaShieldMinMpFloorFraction: input.manaShieldMinMpFloorFraction } : {}),
    reason: 'damage',
    sourceId: enemy.combatEntity.id,
    minTargetHp: input.minTargetHp,
  })
  return {
    v3Result,
    outcome: {
      sourceId: enemy.combatEntity.id,
      targetId: player.combatEntity.id,
      hitGroupId: input.hitGroupId,
      outcome: absorb.hpDamage > 0 ? 'taken' : 'absorbed',
      damageType: input.element === 'physical' ? 'physical' : 'elemental',
      rawDamage: scaledDmg,
      finalDamage: scaledDmg,
      hpDamage: absorb.hpDamage,
      earthArmorAbsorbed: absorb.earthArmorAbsorbed,
      externalWardAbsorbed: absorb.externalWardAbsorbed,
      wardAbsorbed: absorb.wardAbsorbed,
      manaShieldAbsorbed: absorb.manaShieldAbsorbed,
      critical: v3Result.isCrit,
      dodged: false,
      blocked: v3Result.blocked,
      ...(facing === 'back' ? { backstab: true } : {}),
      evadeLayer: 'none',
      targetKilled: !player.combatEntity.alive,
    },
  }
}
