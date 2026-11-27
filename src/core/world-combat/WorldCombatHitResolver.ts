// 2.5D hit resolution: delivery-aware hit modes, Backstab (+15%), Glancing (no procs),
// 0-CD Combat Stamina Melee Parry (75% refund), Khinh Cong I-Frames, Posture Break, 10 reactions.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatHitOutcome, CombatSkillDef, CombatTelemetryEvent, ElementOrPhysical,
  SkillPassiveDirectionalVitalSpec, SkillSlotId, SkillStageDeliverySpec,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { ElementType } from '../foundation/element'
import type { ZoneId } from '../foundation/ids'
import type { WorldPoint } from '../foundation/spatial25d'
import type { CombatHitPipeline, CombatHitRequest } from '../combat/CombatHitPipeline'
import { UNARMED_NATURAL_ARMOR_PIERCE_BONUS } from '../equipment/UnarmedMastery'
import { ALL_WUXING_REACTION_CAPABILITY } from '../reaction/ReactionCapabilities'
import { createDefaultSealProvenance } from '../reaction/ReactionProvenance'
import type { RealtimeReactionAdapter, RealtimeTriggeredReactionSummary } from '../reaction/RealtimeReactionAdapter'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import {
  PARRY_TUNING_CONFIG, RIPOSTE_DAMAGE_BONUS_MULT, WINDUP_COUNTER_DAMAGE_MULT,
  applyEnemyBreakGaugeDamage, applyStageOnHitEffects, buildCalloutVfxEvent,
  isBackstabAttack, resolveHitResolutionMode, resolveStageBreakDamage,
} from './WorldCombatActionRules'
import { aggroEnemyActor, type WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatSettlement } from './WorldCombatSettlement'
import type { PlayerVisualSource } from './WorldCombatSnapshot'
import type { EnemyTemplateEntry } from './WorldCombatSpawnSync'
import type { WorldDirectionalVitalTracker } from './WorldDirectionalVitalTracker'
import { resolveParryDeflectComboBC, type MutableParryPlayer } from './WorldParrySystem'
import { executeWuXingReactionPayoff } from './WorldReactionPayoffExecutor'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface M2CombatResolverHook {
  getPreHitBonuses(slotId: SkillSlotId, skillElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey): {
    readonly armorPierceBonus: number; readonly scopedCritChanceBonus: number; readonly scopedCritDamageBonus: number
    readonly attackerWeaponKey?: WeaponQualificationKey; readonly attackerWeaponQualification?: number; readonly attackerElementQualification?: number
  }
  getDefenderWeaponQualification?(weaponKey: WeaponQualificationKey): number
  tryGetGemSealInjectionElement?(slotId: SkillSlotId): ElementType | null
  getIncomingDamageMultiplier(player: PlayerVisualSource): number
  shouldNegateEnemyStrike?(player: PlayerVisualSource): boolean
  tryTriggerLethalGuard?(player: PlayerVisualSource): boolean
  onPlayerHit(input: {
    readonly player: PlayerVisualSource; readonly target: WorldEnemyActor; readonly isCrit: boolean
    readonly nowMs: number; readonly damageElement: ElementOrPhysical; readonly hpDamage: number
  }): void
  onReactionTriggered(input: {
    readonly player: PlayerVisualSource; readonly target: WorldEnemyActor
    readonly preReactionSeals?: Partial<Readonly<Record<ElementType, number>>>; readonly triggerElement?: ElementType; readonly playerSlice?: PlayerSlice
  }): void
  onEnemyKilled(expGained: number, playerSlice: PlayerSlice, killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey): void
  onPlayerDamaged(input: {
    readonly player: PlayerVisualSource; readonly enemy: WorldEnemyActor; readonly damageTaken: number
    readonly hpDamage: number; readonly wardAbsorbed: number; readonly wardBrokeNow: boolean
  }): void
}

export interface HitResolverPorts {
  readonly hitPipeline: CombatHitPipeline; readonly reactionAdapter: RealtimeReactionAdapter; readonly settlement: WorldCombatSettlement
  readonly timedStatuses?: WorldTimedStatusSystem; readonly vitalTracker?: WorldDirectionalVitalTracker
  readonly getActiveVitalSpec?: () => SkillPassiveDirectionalVitalSpec | null
  readonly reduceAgileCooldown?: (sec: number) => void
  readonly getExtraIncomingDamageMultiplier?: (player: MutableActionPlayer) => number
  readonly onClearTarget?: (targetId: string) => void
  readonly onPlayerSkillHitLanded?: (input: {
    readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef; readonly hitGroupId: string; readonly castGroupId?: string; readonly triggersCounterMark: boolean
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }) => void
  readonly tryResolveExtendedParry?: (input: {
    readonly enemy: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly player: MutableActionPlayer; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }) => { readonly parried: boolean; readonly isPerfect: boolean; readonly fullyNegated: boolean; readonly damageMultiplier: number; readonly executeCounter: () => void } | null
  readonly collisionWorld?: WorldCollisionWorld; readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void; readonly getActiveZoneId?: () => ZoneId
  readonly defeatTelemetry?: CombatDefeatTelemetry; readonly m2Hook?: M2CombatResolverHook
  readonly onSilverEarned?: (silverReward: number) => void; readonly random?: () => number
}

export type MutableActionPlayer = MutableParryPlayer

function resolveScaledFlatBonus(
  skill: CombatSkillDef,
  stage?: SkillStageDeliverySpec,
  flatBonusScaleOverride?: number,
): number | undefined {
  if (skill.flatBonusDamage === undefined) return undefined
  return skill.flatBonusDamage * (flatBonusScaleOverride ?? stage?.flatBonusDamageScale ?? 1)
}

function resolveDirectionalFallbackHurtClip(
  target: WorldEnemyActor,
  aimAngleRad: number,
  isBackstab: boolean,
): string {
  if (isBackstab) return 'hurt_colong_d1'
  // Compare strike vector against enemy facing (+cos, +sin) to pick L/R/T directional recoil.
  const incomingAngle = aimAngleRad + Math.PI
  let delta = incomingAngle - target.aimAngleRad
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  if (delta > 0.38) return 'hurt_colong_l1'
  if (delta < -0.38) return 'hurt_colong_r1'
  return (target.hurtAnimSeq ?? 0) % 2 === 0 ? 'hurt_colong_t1' : 'hurt_colong_l1'
}

function applyEnemyTargetHurtReaction(input: {
  readonly target: WorldEnemyActor
  readonly outcome: CombatHitOutcome
  readonly stage?: SkillStageDeliverySpec
  readonly aimAngleRad: number
  readonly postureBroken: boolean
  readonly targetHurtClipOverride?: string
  readonly targetHeavyHurtClipOverride?: string
}): void {
  const { target, outcome, stage, postureBroken } = input
  if (!target.combatEntity.alive || target.combatEntity.currentHp <= 0) {
    target.activeHurtClip = 'hurt_colong_die'
    target.hurtAnimRemainingSec = 2.25
    target.hurtAnimSeq = (target.hurtAnimSeq ?? 0) + 1
    return
  }
  const isUnbrokenBossWindup =
    (target.combatEntity.isBoss || target.spawnSpec.tier === 'boss') &&
    target.actorState === 'windup' &&
    (target.brokenRemainingSec ?? 0) <= 0
  if (isUnbrokenBossWindup) return

  const heavyCrit = outcome.critical && (stage?.breakDamage ?? 0) >= 24
  if (postureBroken || heavyCrit) {
    target.activeHurtClip =
      input.targetHeavyHurtClipOverride ?? stage?.targetHeavyHurtAnimClip ?? 'hurt_colong_bighurt'
    target.hurtAnimRemainingSec = target.spawnSpec.isImmortalDummy ? 0.95 : 1.15
  } else if (outcome.glancing) {
    target.activeHurtClip =
      input.targetHurtClipOverride ?? stage?.targetHurtAnimClip ?? 'hurt_colong_b1'
    target.hurtAnimRemainingSec = 0.52
  } else {
    target.activeHurtClip =
      input.targetHurtClipOverride ??
      stage?.targetHurtAnimClip ??
      resolveDirectionalFallbackHurtClip(target, input.aimAngleRad, Boolean(outcome.backstab))
    target.hurtAnimRemainingSec = 0.75
  }
  target.hurtAnimSeq = (target.hurtAnimSeq ?? 0) + 1
}

function resolveCombinedArmorPierce(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec | undefined,
  preHitArmorPierceBonus: number | undefined,
): number {
  const baseUnarmed = skill.weaponQualification === 'fist' ? UNARMED_NATURAL_ARMOR_PIERCE_BONUS : 0
  const preHitVal = preHitArmorPierceBonus !== undefined ? preHitArmorPierceBonus : baseUnarmed
  return Math.min(0.95, (stage?.armorPierceFraction ?? 0) + (skill.armorPierceFraction ?? 0) + preHitVal)
}

function resolveEffectiveStageOverride(
  stage: SkillStageDeliverySpec | undefined,
  knockbackPxOverride: number | undefined,
  staggerSecOverride: number | undefined,
): SkillStageDeliverySpec | undefined {
  if (!stage || (knockbackPxOverride === undefined && staggerSecOverride === undefined)) return stage
  return {
    ...stage,
    ...(knockbackPxOverride !== undefined ? { knockbackPx: knockbackPxOverride } : {}),
    ...(staggerSecOverride !== undefined ? { staggerSec: staggerSecOverride } : {}),
  }
}

interface PreparedPlayerHitContext {
  readonly isWindupCounter: boolean
  readonly hasRiposte: boolean
  readonly minTargetHp: number
  readonly attackerElementQualification: number | undefined
  readonly effectiveStage: SkillStageDeliverySpec | undefined
  readonly hitRequest: CombatHitRequest
}

function buildPlayerHitContext(input: {
  readonly player: MutableActionPlayer
  readonly target: WorldEnemyActor
  readonly skill: CombatSkillDef
  readonly stage?: SkillStageDeliverySpec
  readonly stagePowerRatio?: number
  readonly hitPowerOverride?: number
  readonly flatBonusDamageScaleOverride?: number
  readonly knockbackPxOverride?: number
  readonly staggerSecOverride?: number
  readonly hitGroupId: string
  readonly preHit?: ReturnType<M2CombatResolverHook['getPreHitBonuses']>
  readonly timedStatuses?: WorldTimedStatusSystem
}): PreparedPlayerHitContext {
  const { player, target, skill, preHit } = input
  const defenderSameStyleQual =
    preHit?.attackerWeaponKey && target.weaponQualification === preHit.attackerWeaponKey
      ? (target.weaponQualificationValue ?? 0)
      : 0
  const isWindupCounter = target.actorState === 'windup'
  const hasRiposte = (player.riposteRemainingSec ?? 0) > 0
  const isBrokenBoss = (target.combatEntity.isBoss || target.spawnSpec.tier === 'boss') && (target.brokenRemainingSec ?? 0) > 0
  const bossBrokenMult = isBrokenBoss ? 1 + PARRY_TUNING_CONFIG.bossBreakVulnerabilityBonus : 1
  const casterTransformMult = input.timedStatuses?.getCasterDamageMultiplier(player.id) ?? 1
  const minTargetHp = input.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0
  const extraDamageMultiplier =
    (isWindupCounter ? WINDUP_COUNTER_DAMAGE_MULT : 1) *
    (hasRiposte ? RIPOSTE_DAMAGE_BONUS_MULT : 1) *
    bossBrokenMult *
    casterTransformMult

  return {
    isWindupCounter,
    hasRiposte,
    minTargetHp,
    attackerElementQualification: preHit?.attackerElementQualification,
    effectiveStage: resolveEffectiveStageOverride(input.stage, input.knockbackPxOverride, input.staggerSecOverride),
    hitRequest: {
      hitGroupId: input.hitGroupId,
      damageType: skill.damageType,
      components: skill.damageComponents,
      powerMultiplier: input.hitPowerOverride ?? skill.powerMultiplier * (input.stagePowerRatio ?? 1),
      flatBonusDamage: resolveScaledFlatBonus(skill, input.stage, input.flatBonusDamageScaleOverride),
      armorPierceFraction: resolveCombinedArmorPierce(skill, input.stage, preHit?.armorPierceBonus),
      armorShredFraction: input.timedStatuses?.getArmorShredFraction(target.id) ?? 0,
      scopedCritChanceBonus: (preHit?.scopedCritChanceBonus ?? 0) + (hasRiposte ? (player.riposteCritChanceBonus ?? 0) : 0),
      scopedCritDamageBonus: preHit?.scopedCritDamageBonus,
      attackerWeaponQualification: preHit?.attackerWeaponQualification,
      attackerElementQualification: preHit?.attackerElementQualification,
      defenderWeaponQualification: defenderSameStyleQual,
      hitResolutionMode: resolveHitResolutionMode(input.stage?.targetingMode),
      isBackstab: isBackstabAttack(player.position, target.position, target.aimAngleRad),
      extraDamageMultiplier,
      spatialHitConfirmed: true,
      minTargetHp,
    },
  }
}

export class WorldCombatHitResolver {
  constructor(private readonly ports: HitResolverPorts) {}

  resolvePlayerHitOnTarget(input: {
    readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly stagePowerRatio?: number
    readonly hitPowerOverride?: number; readonly breakDamageOverride?: number
    readonly flatBonusDamageScaleOverride?: number; readonly knockbackPxOverride?: number; readonly staggerSecOverride?: number
    readonly targetHurtClipOverride?: string; readonly targetHeavyHurtClipOverride?: string
    readonly allowSealApplication?: boolean
    readonly isPassivePayoffHit?: boolean; readonly triggersCounterMark?: boolean
    readonly aimAngleRad?: number; readonly dashOrigin?: WorldPoint; readonly hitGroupId: string; readonly castGroupId?: string
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): boolean {
    const { player, target, skill, hitGroupId, nowMs } = input
    const preHit = this.ports.m2Hook?.getPreHitBonuses(skill.slotId, skill.element, skill.weaponQualification)
    const prepared = buildPlayerHitContext({ ...input, preHit, timedStatuses: this.ports.timedStatuses })
    const outcome = this.ports.hitPipeline.resolveActionHit(player.combatEntity, target.combatEntity, prepared.hitRequest)

    const postureBroken = this.applyLandedPlayerHitSideEffects({
      outcome, player, target, skill, stage: prepared.effectiveStage, aimAngleRad: input.aimAngleRad ?? player.aimAngleRad,
      dashOrigin: input.dashOrigin, minTargetHp: prepared.minTargetHp, hitGroupId, playerSlice: input.playerSlice, nowMs,
      isWindupCounter: prepared.isWindupCounter, hasRiposte: prepared.hasRiposte,
      attackerElementQualification: prepared.attackerElementQualification,
      allowSealApplication: input.allowSealApplication !== false, breakDamageOverride: input.breakDamageOverride,
    })
    if (outcome.outcome !== 'miss') {
      applyEnemyTargetHurtReaction({
        target, outcome, stage: prepared.effectiveStage, aimAngleRad: input.aimAngleRad ?? player.aimAngleRad,
        postureBroken, targetHurtClipOverride: input.targetHurtClipOverride,
        targetHeavyHurtClipOverride: input.targetHeavyHurtClipOverride,
      })
    }
    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome: postureBroken ? { ...outcome, postureBroken: true } : outcome })
    target.lastCombatTimestampMs = nowMs; target.dummyOutOfCombatSec = 0
    aggroEnemyActor(target, nowMs, Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y))
    if (outcome.outcome !== 'miss' && !skill.isPassiveSlot && !input.isPassivePayoffHit) {
      this.ports.onPlayerSkillHitLanded?.({
        player, target, allEnemies: input.allEnemies, skill, hitGroupId, castGroupId: input.castGroupId,
        triggersCounterMark: input.triggersCounterMark ?? Boolean(skill.extendedParryCounterSpec),
        playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs,
      })
    }
    this.settleEnemyDefeatIfDead(player.id, target, input.allEnemies, input.playerSlice, input.worldSlice, nowMs, skill.element, skill.weaponQualification)
    return outcome.outcome !== 'miss'
  }

  resolveEnemyStrike(input: {
    readonly enemy: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly player: MutableActionPlayer; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): void {
    const { enemy, player, nowMs } = input
    const isTelegraphHit = enemy.spawnSpec.tier === 'boss' || enemy.spawnSpec.tier === 'elite'
    const sourceSkillId = `${enemy.spawnSpec.templateId}:${enemy.spawnSpec.tier}`
    const recordDodged = () =>
      this.ports.defeatTelemetry?.recordDamageTaken({ sourceId: enemy.id, sourceSkillId, damageTaken: 0, isTelegraph: isTelegraphHit, dodged: true, timestampMs: nowMs })

    if ((player.iFrameRemainingSec ?? 0) > 0) {
      this.ports.pushVfx(buildCalloutVfxEvent({ seq: this.ports.nextSeq(), burstKind: 'iframe', labelText: 'Lách Đòn', position: player.position, element: 'water' }))
      recordDodged(); return
    }
    if (this.ports.m2Hook?.shouldNegateEnemyStrike?.(player)) { recordDodged(); return }

    const extParry = this.ports.tryResolveExtendedParry?.(input) ?? null
    const parryRes = extParry
      ? { parried: true, isPerfect: extParry.isPerfect, fullyNegated: extParry.fullyNegated, damageMultiplier: extParry.damageMultiplier, postureBroken: false, autoRiposteDamage: 0 }
      : resolveParryDeflectComboBC({
          player, enemy, worldSlice: input.worldSlice, hitPipeline: this.ports.hitPipeline,
          timedStatuses: this.ports.timedStatuses, collisionWorld: this.ports.collisionWorld,
          nowMs, nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx, pushAudio: this.ports.pushAudio, pushTelemetry: this.ports.pushTelemetry,
        })
    if (parryRes.autoRiposteDamage > 0) {
      this.settleEnemyDefeatIfDead(player.id, enemy, input.allEnemies, input.playerSlice, input.worldSlice, nowMs, 'physical')
    }
    if (parryRes.isPerfect && parryRes.postureBroken && enemy.combatEntity.alive) {
      this.ports.vitalTracker?.activateGrandArrayOnTarget(enemy, this.ports.getActiveVitalSpec?.() ?? null)
    }
    if (parryRes.fullyNegated || (parryRes.parried && player.combatEntity.currentHp <= 1)) {
      extParry?.executeCounter(); recordDodged(); return
    }

    const totalWardBefore = player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0)
    const extraInMult = this.ports.getExtraIncomingDamageMultiplier?.(player) ?? 1
    const baseIncomingMult = (this.ports.m2Hook?.getIncomingDamageMultiplier(player) ?? 1) * parryRes.damageMultiplier * extraInMult
    const nonLethalCap = parryRes.parried
      ? Math.max(0.01, (player.combatEntity.currentHp - 1) / Math.max(1, enemy.combatEntity.stats.might * 2.5))
      : baseIncomingMult
    const incomingMult = parryRes.parried ? Math.min(baseIncomingMult, nonLethalCap) : baseIncomingMult
    const defenderWeaponQual = enemy.weaponQualification ? (this.ports.m2Hook?.getDefenderWeaponQualification?.(enemy.weaponQualification) ?? 0) : 0
    const playerSelfFloorHp = this.ports.timedStatuses?.getCasterSelfNonLethalFloorHp(player.id) ?? 0
    const outcome = this.ports.hitPipeline.resolveActionHit(enemy.combatEntity, player.combatEntity, {
      hitGroupId: `hg_enemy_${enemy.id}_${this.ports.nextSeq()}`, damageType: 'physical',
      powerMultiplier: Math.max(0.01, incomingMult), attackerWeaponQualification: enemy.weaponQualificationValue,
      defenderWeaponQualification: defenderWeaponQual, spatialHitConfirmed: true, minTargetHp: playerSelfFloorHp,
    })
    if (outcome.outcome === 'miss') recordDodged()
    else this.finalizeLandedEnemyStrike({ ...input, outcome, parried: parryRes.parried, totalWardBefore, isTelegraphHit, sourceSkillId })
    extParry?.executeCounter()
    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome: parryRes.parried ? { ...outcome, parried: true } : outcome })
  }

  settleEnemyDefeatIfDead(
    killerId: string, target: WorldEnemyActor, allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
    killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    if (target.combatEntity.alive && target.combatEntity.currentHp > 0) return
    this.ports.timedStatuses?.clearTarget(target.id)
    this.ports.vitalTracker?.clearTarget(target.id)
    this.ports.onClearTarget?.(target.id)
    target.postureBreakStacks = 0
    target.brokenRemainingSec = 0
    this.handleEnemyKilled(killerId, target, allEnemies, playerSlice, worldSlice, nowMs, killElement, skillWeaponQualification)
  }

  private applyLandedPlayerHitSideEffects(input: {
    readonly outcome: CombatHitOutcome; readonly player: MutableActionPlayer; readonly target: WorldEnemyActor
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly aimAngleRad: number
    readonly dashOrigin?: WorldPoint; readonly minTargetHp: number; readonly hitGroupId: string
    readonly playerSlice: PlayerSlice; readonly nowMs: number; readonly isWindupCounter: boolean; readonly hasRiposte: boolean
    readonly attackerElementQualification?: number; readonly allowSealApplication: boolean; readonly breakDamageOverride?: number
  }): boolean {
    const { outcome, player, target, skill } = input
    if (outcome.outcome === 'miss') return false
    target.hitFlashRemainingMs = 85
    this.emitDamageAndActionCallouts(target, skill.element, outcome.critical, outcome.hpDamage, outcome.glancing, outcome.backstab)
    if (outcome.glancing) return false

    if (input.hasRiposte) { player.riposteRemainingSec = 0; player.riposteCritChanceBonus = 0 }
    let postureBroken = false
    if (target.combatEntity.alive) {
      const breakDmg = input.breakDamageOverride ?? resolveStageBreakDamage(input.stage, input.isWindupCounter)
      postureBroken = applyEnemyBreakGaugeDamage({
        target, amount: breakDmg, timedStatuses: this.ports.timedStatuses,
        pushVfx: this.ports.pushVfx, nextSeq: this.ports.nextSeq,
      }).brokeNow
      const unresistable = this.ports.timedStatuses?.hasCasterUnresistableEffects(player.id) ?? false
      applyStageOnHitEffects({
        player, target, stage: input.stage, aimAngleRad: input.aimAngleRad,
        vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses, collisionWorld: this.ports.collisionWorld, unresistable,
      })
      const shredSpec = this.ports.timedStatuses?.getCasterOnHitMaxHpShredSpec(player.id)
      if (shredSpec && this.ports.timedStatuses && !input.stage?.suppressPrimaryMaxHpShred) {
        const totalStacks = 1 + (input.stage?.bonusMaxHpShredStacks ?? 0)
        this.ports.timedStatuses.applyMaxHpShred(target, shredSpec, this.ports.hitPipeline.vitals, totalStacks, unresistable)
      }
      this.ports.vitalTracker?.onPlayerLandedHit({
        spec: this.ports.getActiveVitalSpec?.() ?? null, player, target, stage: input.stage,
        aimAngleRad: input.aimAngleRad, dashOrigin: input.dashOrigin, wasWindup: input.isWindupCounter,
        minTargetHp: input.minTargetHp, vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses,
        reduceAgileCooldown: (sec) => this.ports.reduceAgileCooldown?.(sec), nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx,
      })
      if (target.combatEntity.alive) {
        this.tryTriggerReaction(player, target, skill, input.hitGroupId, input.playerSlice, input.nowMs, input.attackerElementQualification, input.allowSealApplication)
      }
    }
    this.ports.m2Hook?.onPlayerHit({ player, target, isCrit: outcome.critical, nowMs: input.nowMs, damageElement: skill.element, hpDamage: outcome.hpDamage })
    return postureBroken
  }

  private finalizeLandedEnemyStrike(input: {
    readonly enemy: WorldEnemyActor
    readonly allEnemies: readonly WorldEnemyActor[]
    readonly player: MutableActionPlayer
    readonly playerSlice: PlayerSlice
    readonly worldSlice: WorldSlice
    readonly nowMs: number
    readonly outcome: CombatHitOutcome
    readonly parried: boolean
    readonly totalWardBefore: number
    readonly isTelegraphHit: boolean
    readonly sourceSkillId: string
  }): void {
    const { enemy, allEnemies, player, playerSlice, worldSlice, nowMs, outcome, parried } = input
    player.hurtFlashRemainingMs = parried ? 80 : 180
    if (!parried) this.ports.pushAudio('q_hit', 'combat', 'play_sfx', nowMs, player.position)
    const damageTaken = outcome.hpDamage + outcome.wardAbsorbed
    this.ports.defeatTelemetry?.recordDamageTaken({
      sourceId: enemy.id, sourceSkillId: input.sourceSkillId, damageTaken, isTelegraph: input.isTelegraphHit, dodged: false, timestampMs: nowMs,
    })
    const totalWardAfter = player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0)
    this.ports.m2Hook?.onPlayerDamaged({
      player, enemy, damageTaken, hpDamage: outcome.hpDamage, wardAbsorbed: outcome.wardAbsorbed,
      wardBrokeNow: input.totalWardBefore > 0 && totalWardAfter <= 0,
    })
    if (!player.combatEntity.alive || player.combatEntity.currentHp <= 0) this.ports.m2Hook?.tryTriggerLethalGuard?.(player)
    if (!player.combatEntity.alive || player.combatEntity.currentHp <= 0) {
      this.ports.defeatTelemetry?.buildDefeatReport({
        zoneId: this.ports.getActiveZoneId?.() ?? worldSlice.currentZoneId, playerMaxHp: player.combatEntity.maxHp, defeatedAtMs: nowMs,
      })
    }
    this.settleEnemyDefeatIfDead(player.id, enemy, allEnemies, playerSlice, worldSlice, nowMs)
  }

  private emitDamageAndActionCallouts(
    target: WorldEnemyActor, element: CombatSkillDef['element'], isCrit: boolean, hpDamage: number, glancing?: boolean, backstab?: boolean,
  ): void {
    const seq = this.ports.nextSeq()
    this.ports.pushVfx({
      id: `txt_dmg_${seq}`, seq, kind: 'floating_text', burstKind: isCrit ? 'crit' : 'damage', vfxPackId: null,
      x: target.position.x, y: target.position.y - 28, rotationRad: 0, radiusPx: 0, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: -28, element, isCrit, amount: hpDamage, labelText: `${hpDamage}`, delayMs: 0, ttlMs: 650,
    })
    if (glancing) this.ports.pushVfx(buildCalloutVfxEvent({ seq: this.ports.nextSeq(), burstKind: 'glancing', labelText: 'Sượt', position: target.position, element }))
    else if (backstab) this.ports.pushVfx(buildCalloutVfxEvent({ seq: this.ports.nextSeq(), burstKind: 'backstab', labelText: 'Đánh Lưng', position: target.position, element }))
  }

  private snapshotTargetSeals(targetId: string): Partial<Record<ElementType, number>> {
    return Object.fromEntries(this.ports.reactionAdapter.getActiveSealBadges(targetId).map((b) => [b.element, b.stacks]))
  }

  private tryTriggerReaction(
    player: PlayerVisualSource, target: WorldEnemyActor, skill: CombatSkillDef, hitGroupId: string,
    playerSlice: PlayerSlice, nowMs: number, attackerElementQualification: number | undefined, allowSealApplication: boolean,
  ): void {
    if (!allowSealApplication) return
    let triggered: RealtimeTriggeredReactionSummary | undefined
    let preReactionSeals = this.snapshotTargetSeals(target.id)
    if (skill.canTriggerReactions && skill.sealElement && (skill.sealStacksToAdd ?? 1) > 0) {
      triggered = this.ports.reactionAdapter.resolveHitPhase({
        targetId: target.id, appliedStacks: skill.sealStacksToAdd ?? 1,
        provenance: createDefaultSealProvenance(player.combatEntity.id, skill.skillId),
        phase: { hitGroupId, phaseIndex: 0, element: skill.sealElement, sourceId: player.id, capability: ALL_WUXING_REACTION_CAPABILITY },
      }).triggeredReaction
    }
    if (!triggered && target.combatEntity.alive) {
      const gemElem = this.ports.m2Hook?.tryGetGemSealInjectionElement?.(skill.slotId) ?? null
      if (gemElem) {
        preReactionSeals = this.snapshotTargetSeals(target.id)
        triggered = this.ports.reactionAdapter.resolveHitPhase({
          targetId: target.id, appliedStacks: 1,
          provenance: createDefaultSealProvenance(player.combatEntity.id, `${skill.skillId}:gem`),
          phase: { hitGroupId, phaseIndex: 1, element: gemElem, sourceId: player.id, capability: ALL_WUXING_REACTION_CAPABILITY },
        }).triggeredReaction
      }
    }
    if (!triggered) return
    this.finalizeReactionTrigger(player, target, triggered, preReactionSeals, playerSlice, nowMs, attackerElementQualification)
  }

  private finalizeReactionTrigger(
    player: PlayerVisualSource, target: WorldEnemyActor, rx: RealtimeTriggeredReactionSummary,
    preReactionSeals: Partial<Readonly<Record<ElementType, number>>>, playerSlice: PlayerSlice,
    nowMs: number, attackerElementQualification: number | undefined,
  ): void {
    const rxDmg = this.ports.timedStatuses
      ? executeWuXingReactionPayoff({ rx, player, target, hitPipeline: this.ports.hitPipeline, timedStatuses: this.ports.timedStatuses, attackerElementQualification })
      : rx.payoff.reactionDamageCoefficient > 0
        ? this.ports.hitPipeline.applyReactionDamage(target.combatEntity, Math.max(5, Math.round(player.combatEntity.stats.might * rx.payoff.reactionDamageCoefficient)), player.id)
        : 0
    this.ports.m2Hook?.onReactionTriggered({ player, target, preReactionSeals, triggerElement: rx.triggerElement, playerSlice })
    this.ports.pushTelemetry({
      type: 'reaction_triggered', timestampMs: nowMs, sourceId: player.id, targetId: target.id,
      reactionId: rx.reactionId, relation: rx.relation, triggerElement: rx.triggerElement, damageDealt: rxDmg, x: target.position.x, y: target.position.y,
    })
    const seq = this.ports.nextSeq()
    this.ports.pushVfx({
      id: `vfx_rx_${seq}`, seq, kind: 'reaction_burst', burstKind: 'wuxing_burst', vfxPackId: 'vfx_wuxing_burst',
      x: target.position.x, y: target.position.y, rotationRad: 0, radiusPx: 72, worldScale: 1.3,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: rx.triggerElement, reactionId: rx.reactionId, reactionRelation: rx.relation, amount: rxDmg, delayMs: 0, ttlMs: 600,
    })
  }

  private handleEnemyKilled(
    killerId: string, target: WorldEnemyActor, allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
    killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    const remaining = allEnemies.filter((e) => e.id !== target.id && e.spawnSpec.spawnId === target.spawnSpec.spawnId && e.actorState !== 'dead' && e.combatEntity.alive).length
    const tpl = this.ports.getEnemyTemplate(target.spawnSpec.templateId)
    const res = this.ports.settlement.settleEnemyDefeat({
      enemy: target, killerId, baseExpReward: tpl?.combatExpReward ?? 25, remainingAliveInSpawn: remaining, worldSlice, nowMs,
    })
    if (!res.settled) return
    playerSlice.combatExp += res.combatExpGained
    if (res.silverReward > 0) this.ports.onSilverEarned?.(res.silverReward)
    this.ports.m2Hook?.onEnemyKilled(res.combatExpGained, playerSlice, killElement, skillWeaponQualification)
    this.ports.pushTelemetry({
      type: 'actor_defeated', timestampMs: nowMs, actorId: target.id, killerId, templateId: target.spawnSpec.templateId,
      isBoss: target.spawnSpec.tier === 'boss', isElite: target.spawnSpec.tier === 'elite', combatExpGained: res.combatExpGained,
    })
    this.ports.pushAudio('die', 'combat', 'play_sfx', nowMs, target.position)
  }
}
