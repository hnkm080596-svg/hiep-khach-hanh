// 2.5D hit resolution: delivery-aware hit modes, Backstab (+20%), Glancing (no procs),
// Khinh Cong I-Frames, Posture Break, Damage Reflection (Phan Sat Thuong), and combat reactions.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatHitOutcome, CombatSkillDef, CombatTelemetryEvent, ElementOrPhysical,
  SkillPassiveDirectionalVitalSpec, SkillSlotId, SkillStageDeliverySpec,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { ZoneId } from '../foundation/ids'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { WorldPoint } from '../foundation/spatial25d'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import { buildEntityAssembledStatsFromResolved } from '../combat/assembledCombatAdapter'
import { resolveV3EnemyActionHit } from '../combat/wuxiaCombatBridge'
import { resolvePlayerActionHitWithBridge, type WorldCombatActivityBridge } from './WorldCombatActivityBridge'
import { applyXinfaPlayerHitWorldEffects, applyXinfaReflectWorldEffect, isWorldTargetDebuffed } from '../combat/XinfaCombatEffectsV3'
import { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import {
  applyXinfaAutoHitWorldEffects, applyXinfaDodgeOrParryWorldEffects,
  evaluateWorldIncomingV34, evaluateWorldPlayerPreHitV34, mapElementToPianxiangV34,
  triggerXinfaPlayerDamagedWorldEffects,
} from './WorldXinfaPassiveHelper'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import {
  applyEnemyBreakGaugeDamage, applyStageOnHitEffects, buildCalloutVfxEvent,
  resolveHitResolutionMode, resolveStageBreakDamage,
} from './WorldCombatActionRules'
import { aggroEnemyActor, type WorldEnemyActor } from './WorldCombatEnemyAi'
import type { EnemyTelegraphKind } from './EnemySkillAndPhaseAi'
import {
  applyEnemyMeleeReflectIfActive, applyEnemyTargetHurtReaction, buildOrphanProjectileActor,
  buildPlayerHitContext, resolveIncomingPlayerFloorHp, rollAndEmitEnemyRawDrops, settlePlayerLethalTransition,
} from './WorldCombatEnemyHooksHelper'
import type { ActiveWorldProjectile } from './WorldProjectileSystem'
import type { WorldCombatSettlement } from './WorldCombatSettlement'
import type { MutableActionPlayer, PlayerVisualSource } from './WorldCombatSnapshot'
import type { EnemyTemplateEntry } from './WorldCombatSpawnSync'
import type { WorldDirectionalVitalTracker } from './WorldDirectionalVitalTracker'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import type { WorldMartialSkillEffectsV34 } from './WorldMartialSkillEffectsV34'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import { isPlayerImmuneToGroundHazard } from './WorldTheVanAerialHelper'
import type { MartialSkillTier } from '../xinfa/XinfaContracts'

export interface M2CombatResolverHook {
  getPreHitBonuses(slotId: SkillSlotId, skillElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey): {
    readonly armorPierceBonus: number; readonly scopedCritChanceBonus: number; readonly scopedCritDamageBonus: number
    readonly attackerWeaponKey?: WeaponQualificationKey; readonly attackerWeaponQualification?: number; readonly attackerElementQualification?: number
  }
  getDefenderWeaponQualification?(weaponKey: WeaponQualificationKey): number
  getIncomingDamageMultiplier(player: PlayerVisualSource): number
  shouldNegateEnemyStrike?(player: PlayerVisualSource): boolean
  tryTriggerLethalGuard?(player: PlayerVisualSource): boolean
  onPlayerHit(input: {
    readonly player: PlayerVisualSource; readonly target: WorldEnemyActor; readonly isCrit: boolean
    readonly nowMs: number; readonly damageElement: ElementOrPhysical; readonly hpDamage: number
  }): void
  onEnemyKilled(expGained: number, playerSlice: PlayerSlice, killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey): void
  onPlayerDamaged(input: {
    readonly player: PlayerVisualSource; readonly enemy: WorldEnemyActor; readonly damageTaken: number
    readonly hpDamage: number; readonly wardAbsorbed: number; readonly wardBrokeNow: boolean
  }): void
}

export interface HitResolverPorts {
  readonly hitPipeline: CombatHitPipeline; readonly settlement: WorldCombatSettlement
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
  readonly collisionWorld?: WorldCollisionWorld; readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void; readonly getActiveZoneId?: () => ZoneId
  readonly defeatTelemetry?: CombatDefeatTelemetry; readonly m2Hook?: M2CombatResolverHook
  readonly getV3AttackerStats?: () => AssembledUnitStats | null
  readonly getFallbackAttackerStats?: () => AssembledUnitStats
  readonly getPxPerMeter?: () => number
  readonly getActiveZoneTierIndex?: () => number
  readonly getV3MainScrollId?: () => string | null; readonly getV3AutoActivePassiveIds?: () => readonly string[]
  readonly getV3SkillNodeLevel?: (skillId: string) => number
  readonly getV3SpellGroupId?: (skillId: string) => string | undefined
  readonly getV3SpellGroupIds?: (skillId: string) => readonly string[] | undefined
  readonly getV3SkillPianxiang?: (skillId: string) => PianxiangId | undefined
  readonly getV3SkillTier?: (skillId: string) => MartialSkillTier | undefined
  readonly xinfaRuntime?: XinfaPassiveRuntimeV34
  readonly v34Effects?: WorldMartialSkillEffectsV34
  readonly onXinfaEnemyKilled?: (killerId: string) => void
  readonly onTryQuyTucRevive?: (player: MutableActionPlayer, allEnemies: readonly WorldEnemyActor[]) => boolean
  readonly onSilverEarned?: (silverReward: number) => void
  readonly onMaterialsDropped?: (drops: Readonly<Record<string, number>>) => void
  readonly activityBridge?: WorldCombatActivityBridge
  readonly onTryAvoidIncomingThreat?: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
  readonly random?: () => number
}

export class WorldCombatHitResolver {
  private readonly fallbackXinfaRuntime = new XinfaPassiveRuntimeV34()
  constructor(private readonly ports: HitResolverPorts) {}
  private getXinfaRuntime(): XinfaPassiveRuntimeV34 { return this.ports.xinfaRuntime ?? this.fallbackXinfaRuntime }
  getActivityBridgeCallbacks() { return this.ports.activityBridge?.getCallbacks() ?? null }
  resetXinfaCombatEffects(): void { this.getXinfaRuntime().reset() }

  private resolvePlayerAssembledStats(player: MutableActionPlayer, element: ElementOrPhysical = 'physical'): AssembledUnitStats {
    return (
      this.ports.getV3AttackerStats?.() ??
      this.ports.getFallbackAttackerStats?.() ??
      buildEntityAssembledStatsFromResolved(player.combatEntity, element)
    )
  }

  resolvePlayerHitOnTarget(input: {
    readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly stagePowerRatio?: number
    readonly hitPowerOverride?: number; readonly breakDamageOverride?: number; readonly stageHitTargetCount?: number
    readonly flatBonusDamageScaleOverride?: number; readonly postScaleDamageMultiplier?: number; readonly knockbackPxOverride?: number; readonly staggerSecOverride?: number
    readonly targetHurtClipOverride?: string; readonly targetHeavyHurtClipOverride?: string
    readonly allowSealApplication?: boolean
    readonly isPassivePayoffHit?: boolean; readonly triggersCounterMark?: boolean
    readonly aimAngleRad?: number; readonly dashOrigin?: WorldPoint; readonly knockbackOrigin?: WorldPoint; readonly hitGroupId: string; readonly castGroupId?: string
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): boolean {
    const { player, target, skill, hitGroupId, nowMs } = input
    const preHit = this.ports.m2Hook?.getPreHitBonuses(skill.slotId, skill.element, skill.weaponQualification)
    const prepared = buildPlayerHitContext({
      ...input,
      pxPerMeter: this.ports.getPxPerMeter?.(),
      preHit,
      timedStatuses: this.ports.timedStatuses,
    })
    const v3Attacker = this.resolvePlayerAssembledStats(player, skill.element)
    const rFn = this.ports.random ?? (() => 0.5)
    const activePassives = this.ports.getV3AutoActivePassiveIds?.() ?? []
    const isCounterHit = Boolean(input.triggersCounterMark)
    const effectiveSlotId = skill.slotId
    const preV34 = evaluateWorldPlayerPreHitV34({
      runtime: this.getXinfaRuntime(), activePassiveIds: activePassives, mainScrollId: this.ports.getV3MainScrollId?.(), skillSlotId: effectiveSlotId,
      skillPianxiang: this.ports.getV3SkillPianxiang?.(skill.skillId) ?? mapElementToPianxiangV34(skill.element),
      castGroupId: input.castGroupId, target, timedStatuses: this.ports.timedStatuses, playerEntity: player.combatEntity, isCounterHit,
    })
    const skillNodeLevel = this.ports.getV3SkillNodeLevel?.(skill.skillId) ?? 1
    const v34Pre = this.evaluateV34PreHit(skill.skillId, skill.slotId, skillNodeLevel, prepared.effectiveStage, player, target, input.stageHitTargetCount)
    const v3Action = resolvePlayerActionHitWithBridge({
      attacker: v3Attacker, player, target, zoneTierIndex: this.ports.getActiveZoneTierIndex?.() ?? 0,
      skill, stage: prepared.effectiveStage, stagePowerRatio: input.stagePowerRatio,
      hitPowerOverride: input.hitPowerOverride, flatBonusDamageScaleOverride: input.flatBonusDamageScaleOverride, postScaleDamageMultiplier: input.postScaleDamageMultiplier,
      isBackstab: prepared.facing === 'back', facing: prepared.facing,
      extraDamageMultiplier: (prepared.hitRequest.extraDamageMultiplier ?? 1) * preV34.extraDamageMult * v34Pre.extraDamageMult,
      extraCritRate: (prepared.hitRequest.scopedCritChanceBonus ?? 0) + preV34.extraCritRate + v34Pre.extraCritRate,
      armorPierceFraction: Math.min(0.95, (prepared.hitRequest.armorPierceFraction ?? 0) + v34Pre.extraArmorPierce),
      armorShredFraction: prepared.hitRequest.armorShredFraction ?? 0,
      defenderIsStunned: (target.brokenRemainingSec ?? 0) > 0 || Boolean(this.ports.timedStatuses?.isStaggered(target.id)),
      hitGroupId, minTargetHp: prepared.minTargetHp,
      rolls: { hit01: rFn(), block01: rFn(), crit01: rFn(), critTier01: rFn(), multiHit01: rFn() },
      vitals: this.ports.hitPipeline.vitals, mainScrollId: this.ports.getV3MainScrollId?.() ?? null,
      attackerActivePassiveIds: activePassives, targetIsDebuffed: preV34.distinctDebuffs > 0 || isWorldTargetDebuffed(target, this.ports.timedStatuses),
      distinctDebuffCount: preV34.distinctDebuffs, sucTheStacks: preV34.sucTheStacks, isCounterHit, isAutoAttack: effectiveSlotId === 'auto' && !isCounterHit,
      multiHitAllowed: preV34.canTriggerMultiHit, forceMultiHit: preV34.forceMultiHit,
      forceGuaranteedCrit: preV34.forceGuaranteedCrit, guaranteedCritMinMultiplier: preV34.guaranteedCritMinMultiplier,
      skillNodeLevel,
      spellGroupId: this.ports.getV3SpellGroupId?.(skill.skillId), spellGroupIds: this.ports.getV3SpellGroupIds?.(skill.skillId),
      pianxiangOverride: this.ports.getV3SkillPianxiang?.(skill.skillId), dashOrigin: input.dashOrigin,
      bridge: this.ports.activityBridge, nowMs,
    })
    const { outcome, v3Result } = v3Action
    const scaledBreakDmg = this.resolveScaledBreakOverride(prepared.effectiveStage, prepared.isWindupCounter, input.breakDamageOverride, v34Pre.breakDamageMult)
    const postureBroken = this.applyLandedPlayerHitSideEffects({
      outcome, player, target, skill, stage: prepared.effectiveStage, aimAngleRad: input.aimAngleRad ?? player.aimAngleRad,
      dashOrigin: input.dashOrigin, knockbackOrigin: input.knockbackOrigin, minTargetHp: prepared.minTargetHp, hitGroupId, playerSlice: input.playerSlice, nowMs,
      isWindupCounter: prepared.isWindupCounter,
      attackerElementQualification: prepared.attackerElementQualification,
      allowSealApplication: input.allowSealApplication !== false, breakDamageOverride: scaledBreakDmg,
    })
    if (outcome.outcome !== 'miss') {
      this.applyLandedHitXinfaAndV34({
        player, target, allEnemies: input.allEnemies, skill, stage: prepared.effectiveStage, skillNodeLevel,
        activePassives, effectiveSlotId, castGroupId: input.castGroupId, aimAngleRad: input.aimAngleRad ?? player.aimAngleRad,
        v3Attacker, minTargetHp: prepared.minTargetHp, outcome, v3Result, postureBroken, dispelRoll01: rFn(),
        targetHurtClipOverride: input.targetHurtClipOverride, targetHeavyHurtClipOverride: input.targetHeavyHurtClipOverride,
        playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs,
      })
    }
    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome: postureBroken ? { ...outcome, postureBroken: true } : outcome })
    target.lastCombatTimestampMs = nowMs; target.dummyOutOfCombatSec = 0
    aggroEnemyActor(target, nowMs, Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y))
    if (outcome.outcome !== 'miss' && !skill.isPassiveSlot && !input.isPassivePayoffHit) {
      this.ports.onPlayerSkillHitLanded?.({
        player, target, allEnemies: input.allEnemies, skill, hitGroupId, castGroupId: input.castGroupId,
        triggersCounterMark: Boolean(input.triggersCounterMark),
        playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs,
      })
    }
    this.settleEnemyDefeatIfDead(player.id, target, input.allEnemies, input.playerSlice, input.worldSlice, nowMs, skill.element, skill.weaponQualification)
    this.settleSharedGroupDefeatsIfDead(player.id, target, input.allEnemies, input.playerSlice, input.worldSlice, nowMs, skill.element, skill.weaponQualification)
    return outcome.outcome !== 'miss'
  }

  private evaluateV34PreHit(
    skillId: string, skillSlotId: SkillSlotId, skillLevel: number, stage: SkillStageDeliverySpec | undefined,
    player: MutableActionPlayer, target: WorldEnemyActor, stageHitTargetCount?: number,
  ) {
    return (
      this.ports.v34Effects?.evaluatePreHit({
        skillId, skillSlotId, skillLevel, skillTier: this.ports.getV3SkillTier?.(skillId),
        stage, player: player as PlayerActorState, target, stageHitTargetCount,
      }) ?? {
        extraDamageMult: 1, extraCritRate: 0, extraArmorPierce: 0, breakDamageMult: 1,
      }
    )
  }

  private routeDelegatedDamage(
    target: WorldEnemyActor,
    damage: number,
    nowMs: number,
    minTargetHp: number,
    playerId: string,
    reason: 'damage' | 'dot' | 'reflection' = 'damage',
  ): number {
    if (damage <= 0 || !target.combatEntity.alive || target.actorState === 'dead') return 0
    const cb = this.ports.activityBridge?.getCallbacks()
    if (target.delegateDamageToActivityBridge && target.dynamicTag && cb?.onDynamicActorDamaged) {
      const res = cb.onDynamicActorDamaged({ tag: target.dynamicTag, target, rawDamage: damage, hpDamage: damage, killerId: playerId, nowMs })
      return res ? res.appliedHpDamage : damage
    }
    const floorHp = Math.max(target.spawnSpec.isImmortalDummy ? 1 : 0, target.nonLethalMinHp ?? 0, minTargetHp)
    const applied = this.ports.hitPipeline.vitals.applyDirectDamage(target.combatEntity, damage, reason, playerId, floorHp)
    if (applied > 0) {
      if (target.dynamicTag) {
        cb?.onDynamicActorDamaged?.({ tag: target.dynamicTag, target, rawDamage: damage, hpDamage: applied, killerId: playerId, nowMs })
        if (target.nonLethalMinHp === 1 && target.combatEntity.currentHp <= 1) {
          cb?.onNonLethalSparFloorReached?.({ winner: 'player', sparActor: target, nowMs })
        }
      } else {
        cb?.onWorldEnemyHit?.({ target, hpDamage: applied, nowMs })
      }
    }
    return applied
  }

  applyRoutedAuxDamageToEnemy(input: {
    readonly playerId: string; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly damage: number; readonly reason: 'damage' | 'dot' | 'reflection'; readonly minTargetHp: number
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
    readonly killElement?: ElementOrPhysical; readonly skillWeaponQualification?: WeaponQualificationKey
  }): number {
    const applied = this.routeDelegatedDamage(input.target, input.damage, input.nowMs, input.minTargetHp, input.playerId, input.reason)
    this.settleEnemyDefeatIfDead(input.playerId, input.target, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, input.killElement, input.skillWeaponQualification)
    this.settleSharedGroupDefeatsIfDead(input.playerId, input.target, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, input.killElement, input.skillWeaponQualification)
    return applied
  }

  private settleSharedGroupDefeatsIfDead(
    killerId: string, sourceTarget: WorldEnemyActor, allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
    killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    const groupTag = sourceTarget.sharedGroupTag
    if (!groupTag) return
    for (const ally of allEnemies) {
      if (ally.id === sourceTarget.id || ally.sharedGroupTag !== groupTag || ally.actorState === 'dead') continue
      if (!ally.combatEntity.alive || ally.combatEntity.currentHp <= 0) {
        this.settleEnemyDefeatIfDead(killerId, ally, allEnemies, playerSlice, worldSlice, nowMs, killElement, skillWeaponQualification)
      }
    }
  }

  private resolveScaledBreakOverride(
    stage: SkillStageDeliverySpec | undefined, isWindupCounter: boolean, override: number | undefined, mult: number,
  ): number | undefined {
    if (mult <= 1) return override
    const base = override ?? resolveStageBreakDamage(stage, isWindupCounter)
    return Math.round(base * mult)
  }

  private applyLandedHitXinfaAndV34(input: {
    readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly skillNodeLevel: number
    readonly activePassives: readonly string[]; readonly effectiveSlotId: SkillSlotId; readonly castGroupId?: string
    readonly aimAngleRad: number; readonly v3Attacker: AssembledUnitStats; readonly minTargetHp: number
    readonly outcome: CombatHitOutcome; readonly v3Result: ReturnType<typeof resolvePlayerActionHitWithBridge>['v3Result']
    readonly postureBroken: boolean; readonly dispelRoll01: number
    readonly targetHurtClipOverride?: string; readonly targetHeavyHurtClipOverride?: string
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): void {
    const hitOut = this.getXinfaRuntime().onPlayerHitLanded({
      activePassiveIds: input.activePassives, mainScrollId: this.ports.getV3MainScrollId?.(), skillSlotId: input.effectiveSlotId, castGroupId: input.castGroupId, targetId: input.target.id,
      isCrit: input.outcome.critical, multiHitTriggered: Boolean(input.v3Result.multiHitTriggered), multiHitIcdSec: input.v3Attacker.multiHitIcdSec ?? 1.5,
      playerMaxHp: input.player.combatEntity.maxHp, playerMaxMp: input.player.combatEntity.maxMp, dealtDamage: Math.max(input.outcome.hpDamage, input.outcome.finalDamage),
    })
    applyXinfaAutoHitWorldEffects({ outcome: hitOut, player: input.player, target: input.target, vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses, applyBonusDamage: (e, dmg) => this.routeDelegatedDamage(e, dmg, input.nowMs, input.minTargetHp, input.player.id) })
    const skillPianxiang = this.ports.getV3SkillPianxiang?.(input.skill.skillId) ?? mapElementToPianxiangV34(input.skill.element)
    this.ports.v34Effects?.onPlayerHitLanded({
      skill: input.skill, skillLevel: input.skillNodeLevel, skillPianxiang, castGroupId: input.castGroupId, player: input.player as PlayerActorState, target: input.target,
      allEnemies: input.allEnemies, isCrit: input.outcome.critical,
      aimAngleRad: input.aimAngleRad, attackerStats: input.v3Attacker, vitals: this.ports.hitPipeline.vitals,
      timedStatuses: this.ports.timedStatuses, collisionWorld: this.ports.collisionWorld, minTargetHp: input.minTargetHp,
      nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx, pushAudio: this.ports.pushAudio, nowMs: input.nowMs,
      applyDelegatedAuxDamage: (enemy, damage) => {
        const floorHp = Math.max(enemy.spawnSpec.isImmortalDummy ? 1 : 0, enemy.nonLethalMinHp ?? 0, input.minTargetHp)
        this.routeDelegatedDamage(enemy, damage, input.nowMs, floorHp, input.player.id)
      },
      onBonusBreakDamage: (enemy, amount) => {
        const res = applyEnemyBreakGaugeDamage({
          target: enemy, amount, timedStatuses: this.ports.timedStatuses, pushVfx: this.ports.pushVfx, nextSeq: this.ports.nextSeq,
        })
        if (res.brokeNow && enemy.spawnSpec.tier !== 'normal') {
          this.ports.pushAudio('sfx_boss_break_stagger', 'combat', 'play_sfx', input.nowMs, enemy.position)
        }
      },
      onExtraEnemyDamaged: (e) => {
        this.settleEnemyDefeatIfDead(input.player.id, e, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, input.skill.element, input.skill.weaponQualification)
        this.settleSharedGroupDefeatsIfDead(input.player.id, e, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, input.skill.element, input.skill.weaponQualification)
      },
    })
    this.applyPostHitXinfaAndReflect({
      player: input.player, target: input.target, allEnemies: input.allEnemies, skill: input.skill, stage: input.stage,
      aimAngleRad: input.aimAngleRad, minTargetHp: input.minTargetHp, outcome: input.outcome, v3Result: input.v3Result,
      postureBroken: input.postureBroken, dispelRoll01: input.dispelRoll01,
      targetHurtClipOverride: input.targetHurtClipOverride, targetHeavyHurtClipOverride: input.targetHeavyHurtClipOverride,
      playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs: input.nowMs,
    })
    this.ports.pushAudio(input.outcome.critical ? 'sfx_hit_crit' : 'sfx_hit_impact', 'combat', 'play_sfx', input.nowMs, input.target.position)
  }

  private applyPostHitXinfaAndReflect(input: {
    readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly aimAngleRad: number
    readonly minTargetHp: number; readonly outcome: CombatHitOutcome
    readonly v3Result: ReturnType<typeof resolvePlayerActionHitWithBridge>['v3Result']
    readonly postureBroken: boolean; readonly dispelRoll01: number
    readonly targetHurtClipOverride?: string; readonly targetHeavyHurtClipOverride?: string
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): void {
    const { player, target, skill, outcome, v3Result } = input
    applyXinfaPlayerHitWorldEffects({
      effects: {
        reflectedDamage: 0, qiRestored: v3Result.qiRestored ?? 0, splashDamage: v3Result.splashDamage ?? 0,
        splashRadiusPx: v3Result.splashRadiusPx ?? 0, multiStrikeWaveDamage: v3Result.multiStrikeWaveDamage ?? 0,
        dispelAttemptChance: v3Result.dispelAttemptChance ?? 0, armorShredBonusFraction: v3Result.armorShredBonusFraction ?? 0,
      },
      playerEntity: player.combatEntity, primaryTarget: target, allEnemies: input.allEnemies, minTargetHp: input.minTargetHp,
      vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses, dispelRoll01: input.dispelRoll01,
      applySplashOrWaveDamage: (sTarget, damage) => {
        const enemyTarget = sTarget as WorldEnemyActor
        const floorHp = Math.max(enemyTarget.spawnSpec.isImmortalDummy ? 1 : 0, enemyTarget.nonLethalMinHp ?? 0, input.minTargetHp)
        this.routeDelegatedDamage(enemyTarget, damage, input.nowMs, floorHp, player.id)
      },
      onSplashEnemyDamaged: (sTarget) => {
        const enemyTarget = sTarget as WorldEnemyActor
        this.settleEnemyDefeatIfDead(player.id, enemyTarget, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, skill.element, skill.weaponQualification)
        this.settleSharedGroupDefeatsIfDead(player.id, enemyTarget, input.allEnemies, input.playerSlice, input.worldSlice, input.nowMs, skill.element, skill.weaponQualification)
      },
    })
    applyEnemyTargetHurtReaction({
      target, outcome, stage: input.stage, aimAngleRad: input.aimAngleRad, postureBroken: input.postureBroken,
      targetHurtClipOverride: input.targetHurtClipOverride, targetHeavyHurtClipOverride: input.targetHeavyHurtClipOverride,
    })
    if (outcome.hpDamage > 0) {
      const isMeleeHit = resolveHitResolutionMode(input.stage?.targetingMode) === 'melee_glancing' && !input.stage?.projectileSpec
      applyEnemyMeleeReflectIfActive({
        player, target, hpDamage: outcome.hpDamage, isMelee: isMeleeHit, vitals: this.ports.hitPipeline.vitals,
        minPlayerHp: this.ports.timedStatuses?.getCasterSelfNonLethalFloorHp(player.id) ?? 0,
        nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx, pushAudio: this.ports.pushAudio, worldSlice: input.worldSlice,
        defeatTelemetry: this.ports.defeatTelemetry,
        tryTriggerLethalGuard: (p) => (this.ports.onTryQuyTucRevive?.(player, input.allEnemies) ?? false) || (this.ports.m2Hook?.tryTriggerLethalGuard?.(p) ?? false),
        onPlayerDefeated: (attacker) => this.ports.activityBridge?.getCallbacks()?.onPlayerDefeatedInActivity?.({ attacker, nowMs: input.nowMs }),
        nowMs: input.nowMs,
      })
    }
  }

  resolveEnemyStrike(input: {
    readonly enemy: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly player: MutableActionPlayer; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
    readonly telegraphKindOverride?: EnemyTelegraphKind | null; readonly parryBreakBonusOverride?: number
    readonly powerMultiplierOverride?: number; readonly sourceSkillIdOverride?: string; readonly elementOverride?: ElementOrPhysical
    readonly incomingThreatOverride?: IncomingThreatGeometry; readonly isGroundHazard?: boolean
  }): void {
    const { enemy, player, nowMs } = input
    const isTelegraphHit = Boolean(input.telegraphKindOverride) || enemy.spawnSpec.tier === 'boss' || enemy.spawnSpec.tier === 'elite'
    const sourceSkillId = input.sourceSkillIdOverride ?? `${enemy.spawnSpec.templateId}:${enemy.spawnSpec.tier}`
    const recordDodged = () =>
      this.ports.defeatTelemetry?.recordDamageTaken({ sourceId: enemy.id, sourceSkillId, damageTaken: 0, isTelegraph: isTelegraphHit, dodged: true, timestampMs: nowMs })
    if (input.isGroundHazard && isPlayerImmuneToGroundHazard(player)) { recordDodged(); return }
    const activePassives = this.ports.getV3AutoActivePassiveIds?.() ?? []
    const inMods = evaluateWorldIncomingV34({
      runtime: this.getXinfaRuntime(), activePassiveIds: activePassives,
      element: input.elementOverride ?? enemy.spawnSpec.element, playerEntity: player.combatEntity,
    })
    if (this.tryHandleAvoidedEnemyStrike(player, activePassives, Boolean(inMods?.isInvulnerable), recordDodged)) return
    const threat: IncomingThreatGeometry = input.incomingThreatOverride ?? { kind: 'melee_cone', origin: enemy.position, aimAngleRad: enemy.aimAngleRad, radiusPx: enemy.spawnSpec.attackRangePx, arcAngleDeg: 110 }
    if (this.ports.onTryAvoidIncomingThreat?.(threat, false)) { recordDodged(); return }

    const playerAssembled = this.resolvePlayerAssembledStats(player, 'physical')
    const wasAliveBefore = player.combatEntity.alive && player.combatEntity.currentHp > 0
    const totalWardBefore = player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0)
    const enemyDmgOutMult = this.ports.timedStatuses?.getOutgoingDamageMultiplier(enemy.id) ?? 1
    const incomingMult = (this.ports.m2Hook?.getIncomingDamageMultiplier(player) ?? 1) * (this.ports.getExtraIncomingDamageMultiplier?.(player) ?? 1) * enemyDmgOutMult
    const rFn = this.ports.random ?? (() => 0.5)
    const strikeElement = input.elementOverride ?? enemy.spawnSpec.element
    const enemyHit = resolveV3EnemyActionHit({
      enemy, player, defenderStats: playerAssembled, defenderActivePassiveIds: activePassives,
      zoneTierIndex: this.ports.getActiveZoneTierIndex?.() ?? 0, element: strikeElement,
      damageTypeOverride:
        enemy.weaponQualification === 'hidden_flute' || strikeElement !== 'physical'
          ? 'internal'
          : 'external',
      skillId: sourceSkillId, powerMultiplier: input.powerMultiplierOverride ?? 1.0, incomingMultiplier: Math.max(0.01, incomingMult),
      manaShieldFraction: inMods?.manaShieldFraction, manaShieldMaxMpFraction: inMods?.manaShieldMaxMpFraction,
      perfectParryActive: false, hitGroupId: `hg_enemy_${enemy.id}_${this.ports.nextSeq()}`,
      minTargetHp: resolveIncomingPlayerFloorHp(this.ports.timedStatuses, player.id, false, enemy),
      rolls: { hit01: rFn(), block01: rFn(), crit01: rFn(), critTier01: rFn(), multiHit01: rFn() },
      vitals: this.ports.hitPipeline.vitals, pxPerMeter: this.ports.getPxPerMeter?.(),
    })
    const { outcome } = enemyHit
    if (outcome.outcome === 'miss') {
      this.notifyXinfaDodge(player, activePassives)
      recordDodged()
    } else {
      const enemyFloor = Math.max(enemy.spawnSpec.isImmortalDummy ? 1 : 0, enemy.nonLethalMinHp ?? 0, this.ports.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0)
      applyXinfaReflectWorldEffect({
        reflectedDamage: enemyHit.v3Result.reflectedDamage ?? 0, playerId: player.id, attackerEnemy: enemy,
        vitals: this.ports.hitPipeline.vitals, minTargetHp: enemyFloor,
        applyDelegatedDamage: (e, dmg) => {
          this.routeDelegatedDamage(e as WorldEnemyActor, dmg, nowMs, enemyFloor, player.id, 'reflection')
        },
      })
      this.settleSharedGroupDefeatsIfDead(player.id, enemy, input.allEnemies, input.playerSlice, input.worldSlice, nowMs)
      this.finalizeLandedEnemyStrike({ ...input, outcome, totalWardBefore, isTelegraphHit, sourceSkillId, wasAliveBefore, playerAssembled })
    }
    this.ports.pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome })
  }

  private notifyXinfaDodge(player: MutableActionPlayer, activePassives: readonly string[]): void {
    applyXinfaDodgeOrParryWorldEffects({ runtime: this.getXinfaRuntime(), kind: 'dodge', activePassiveIds: activePassives, player, vitals: this.ports.hitPipeline.vitals })
  }

  private tryHandleAvoidedEnemyStrike(
    player: MutableActionPlayer, activePassives: readonly string[], isInvuln: boolean, recordDodged: () => void,
  ): boolean {
    if ((player.iFrameRemainingSec ?? 0) > 0 || isInvuln) {
      this.ports.pushVfx(buildCalloutVfxEvent({ seq: this.ports.nextSeq(), burstKind: 'iframe', labelText: 'Lách Đòn', position: player.position, element: 'water' }))
      if (!isInvuln && (player.iFrameRemainingSec ?? 0) > 0) this.notifyXinfaDodge(player, activePassives)
      recordDodged(); return true
    }
    if (this.ports.m2Hook?.shouldNegateEnemyStrike?.(player)) { recordDodged(); return true }
    return false
  }

  resolveHostileProjectileHit(input: {
    readonly proj: ActiveWorldProjectile; readonly enemies: readonly WorldEnemyActor[]
    readonly player: MutableActionPlayer; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  }): 'consumed' | 'passed_through' {
    const { proj, enemies, player, nowMs } = input
    const originEnemy = enemies.find((e) => e.id === proj.originOwnerId)
    const sourceSkillId = proj.skill.skillId
    const isTelegraphHit = Boolean(originEnemy && (originEnemy.spawnSpec.tier === 'boss' || originEnemy.spawnSpec.tier === 'elite'))
    const recordDodged = () =>
      this.ports.defeatTelemetry?.recordDamageTaken({ sourceId: proj.originOwnerId, sourceSkillId, damageTaken: 0, isTelegraph: isTelegraphHit, dodged: true, timestampMs: nowMs })
    const activePassives = this.ports.getV3AutoActivePassiveIds?.() ?? []
    const inMods = evaluateWorldIncomingV34({ runtime: this.getXinfaRuntime(), activePassiveIds: activePassives, element: proj.skill.element, playerEntity: player.combatEntity })
    if (this.tryHandleAvoidedEnemyStrike(player, activePassives, Boolean(inMods?.isInvulnerable), recordDodged)) return 'consumed'
    if (this.ports.onTryAvoidIncomingThreat?.({ kind: 'projectile', origin: { x: proj.x, y: proj.y }, dirWx: proj.dirWx, dirWz: proj.dirWz, radiusPx: proj.radiusPx, maxRangePx: proj.maxRangePx }, false)) {
      recordDodged(); return 'passed_through'
    }
    const playerAssembled = this.resolvePlayerAssembledStats(player, 'physical')
    const wasAliveBefore = player.combatEntity.alive && player.combatEntity.currentHp > 0
    const totalWardBefore = player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0)
    const shooterDmgOutMult = originEnemy ? (this.ports.timedStatuses?.getOutgoingDamageMultiplier(originEnemy.id) ?? 1) : 1
    const incomingMult = (this.ports.m2Hook?.getIncomingDamageMultiplier(player) ?? 1) * (this.ports.getExtraIncomingDamageMultiplier?.(player) ?? 1) * shooterDmgOutMult
    const zoneTier = this.ports.getActiveZoneTierIndex?.() ?? 0
    const shooter = originEnemy ?? buildOrphanProjectileActor(proj, player.facing, this.ports.getActiveZoneId?.() ?? 'du_tien_dao', zoneTier, nowMs)
    const rFn = this.ports.random ?? (() => 0.5)
    const projHit = resolveV3EnemyActionHit({
      enemy: shooter, player, defenderStats: playerAssembled, defenderActivePassiveIds: activePassives,
      zoneTierIndex: zoneTier, element: proj.skill.element, skillId: sourceSkillId,
      powerMultiplier: Math.max(originEnemy ? 0.2 : 0.5, (proj.hostileBaseDamage ?? 20) / Math.max(10, shooter.combatEntity.stats.might)),
      incomingMultiplier: Math.max(0.01, incomingMult), manaShieldFraction: inMods?.manaShieldFraction, manaShieldMaxMpFraction: inMods?.manaShieldMaxMpFraction,
      hitGroupId: `hg_hproj_${proj.projectileId}_${this.ports.nextSeq()}`,
      minTargetHp: resolveIncomingPlayerFloorHp(this.ports.timedStatuses, player.id, false, originEnemy),
      rolls: { hit01: rFn(), block01: rFn(), crit01: rFn(), critTier01: rFn(), multiHit01: rFn() },
      vitals: this.ports.hitPipeline.vitals, pxPerMeter: this.ports.getPxPerMeter?.(),
    })
    this.finalizeHostileProjectileOutcome({ ...input, projHit, originEnemy, shooter, totalWardBefore, isTelegraphHit, sourceSkillId, activePassives, recordDodged, wasAliveBefore, playerAssembled })
    return 'consumed'
  }

  private finalizeHostileProjectileOutcome(input: {
    readonly proj: ActiveWorldProjectile; readonly enemies: readonly WorldEnemyActor[]; readonly player: MutableActionPlayer
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
    readonly projHit: ReturnType<typeof resolveV3EnemyActionHit>; readonly originEnemy?: WorldEnemyActor; readonly shooter: WorldEnemyActor
    readonly totalWardBefore: number; readonly isTelegraphHit: boolean; readonly sourceSkillId: string
    readonly activePassives: readonly string[]; readonly recordDodged: () => void; readonly wasAliveBefore: boolean; readonly playerAssembled: AssembledUnitStats
  }): void {
    const { proj, enemies, player, nowMs, projHit, originEnemy, shooter, sourceSkillId, wasAliveBefore } = input
    const { outcome } = projHit
    if (outcome.outcome === 'miss') { this.notifyXinfaDodge(player, input.activePassives); input.recordDodged() }
    else if (originEnemy) {
      const enemyFloor = Math.max(originEnemy.spawnSpec.isImmortalDummy ? 1 : 0, originEnemy.nonLethalMinHp ?? 0, this.ports.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0)
      applyXinfaReflectWorldEffect({
        reflectedDamage: projHit.v3Result.reflectedDamage ?? 0, playerId: player.id, attackerEnemy: originEnemy,
        vitals: this.ports.hitPipeline.vitals, minTargetHp: enemyFloor,
        applyDelegatedDamage: (e, dmg) => {
          this.routeDelegatedDamage(e as WorldEnemyActor, dmg, nowMs, enemyFloor, player.id, 'reflection')
        },
      })
      this.settleSharedGroupDefeatsIfDead(player.id, originEnemy, enemies, input.playerSlice, input.worldSlice, nowMs)
      this.finalizeLandedEnemyStrike({ enemy: originEnemy, allEnemies: enemies, player, playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs, outcome, totalWardBefore: input.totalWardBefore, isTelegraphHit: input.isTelegraphHit, sourceSkillId, wasAliveBefore, playerAssembled: input.playerAssembled })
    } else {
      player.isResting = false; player.hurtFlashRemainingMs = 160
      this.ports.pushAudio('q_hit', 'combat', 'play_sfx', nowMs, player.position)
      const damageTaken = outcome.hpDamage + outcome.wardAbsorbed + outcome.externalWardAbsorbed + outcome.earthArmorAbsorbed
      this.ports.defeatTelemetry?.recordDamageTaken({ sourceId: proj.originOwnerId, sourceSkillId, damageTaken, isTelegraph: false, dodged: false, timestampMs: nowMs })
      triggerXinfaPlayerDamagedWorldEffects({
        runtime: this.getXinfaRuntime(), activePassiveIds: input.activePassives, player, allEnemies: enemies,
        totalWardBefore: input.totalWardBefore, wasParry: false, playerGenGu: input.playerAssembled.genGu, damageTaken, isHeavyHit: input.isTelegraphHit, manaShieldAbsorbed: outcome.manaShieldAbsorbed,
        vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses,
        minTargetHp: this.ports.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0, nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx,
        applyDamageToEnemy: (e, dmg, floorHp) => {
          this.applyRoutedAuxDamageToEnemy({
            playerId: player.id, target: e, allEnemies: enemies, damage: dmg, reason: 'damage', minTargetHp: floorHp,
            playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs,
          })
        },
        onEnemyDamaged: (e) => this.settleEnemyDefeatIfDead(player.id, e, enemies, input.playerSlice, input.worldSlice, nowMs),
      })
      settlePlayerLethalTransition({
        wasAliveBefore, player, zoneId: this.ports.getActiveZoneId?.() ?? input.worldSlice.currentZoneId, nowMs,
        defeatTelemetry: this.ports.defeatTelemetry,
        tryTriggerLethalGuard: (p) => (this.ports.onTryQuyTucRevive?.(player, enemies) ?? false) || (this.ports.m2Hook?.tryTriggerLethalGuard?.(p) ?? false),
        pushAudio: this.ports.pushAudio,
        onPlayerDefeated: () => this.ports.activityBridge?.getCallbacks()?.onPlayerDefeatedInActivity?.({ attacker: shooter, nowMs }),
      })
    }
  }

  settleEnemyDefeatIfDead(
    killerId: string, target: WorldEnemyActor, allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
    killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    if (target.combatEntity.alive && target.combatEntity.currentHp > 0) return
    this.ports.timedStatuses?.clearTarget(target.id)
    this.getXinfaRuntime().clearTargetDebuffs(target.id)
    this.ports.v34Effects?.clearTarget(target.id)
    this.ports.vitalTracker?.clearTarget(target.id)
    this.ports.onClearTarget?.(target.id)
    target.postureBreakStacks = 0
    target.brokenRemainingSec = 0
    target.activeTelegraphKind = null; target.activeSkillId = null; target.activeAnimClip = null
    if (target.aiState) {
      target.aiState.activeSkill = null; target.aiState.pendingPhase2Shockwave = null
      target.aiState.lockedAimAngleRad = null; target.aiState.aimLocked = false
    }
    this.handleEnemyKilled(killerId, target, allEnemies, playerSlice, worldSlice, nowMs, killElement, skillWeaponQualification)
  }

  private applyLandedPlayerHitSideEffects(input: {
    readonly outcome: CombatHitOutcome; readonly player: MutableActionPlayer; readonly target: WorldEnemyActor
    readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec; readonly aimAngleRad: number
    readonly dashOrigin?: WorldPoint; readonly knockbackOrigin?: WorldPoint; readonly minTargetHp: number; readonly hitGroupId: string
    readonly playerSlice: PlayerSlice; readonly nowMs: number; readonly isWindupCounter: boolean
    readonly attackerElementQualification?: number; readonly allowSealApplication: boolean; readonly breakDamageOverride?: number
  }): boolean {
    const { outcome, player, target, skill } = input
    if (outcome.outcome === 'miss') return false
    target.hitFlashRemainingMs = 85
    this.emitDamageAndActionCallouts(target, skill.element, outcome.critical, outcome.hpDamage, outcome.glancing, outcome.backstab)
    if (outcome.glancing) return false

    let postureBroken = false
    if (target.combatEntity.alive) {
      const breakDmg = input.breakDamageOverride ?? resolveStageBreakDamage(input.stage, input.isWindupCounter)
      postureBroken = applyEnemyBreakGaugeDamage({ target, amount: breakDmg, timedStatuses: this.ports.timedStatuses, pushVfx: this.ports.pushVfx, nextSeq: this.ports.nextSeq }).brokeNow
      if (postureBroken && target.spawnSpec.tier !== 'normal') this.ports.pushAudio('sfx_boss_break_stagger', 'combat', 'play_sfx', input.nowMs, target.position)
      const unresistable = this.ports.timedStatuses?.hasCasterUnresistableEffects(player.id) ?? false
      applyStageOnHitEffects({
        player, target, stage: input.stage, aimAngleRad: input.aimAngleRad, knockbackOrigin: input.knockbackOrigin,
        vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses, collisionWorld: this.ports.collisionWorld, unresistable,
      })
      const shredSpec = this.ports.timedStatuses?.getCasterOnHitMaxHpShredSpec(player.id)
      if (shredSpec && this.ports.timedStatuses && !input.stage?.suppressPrimaryMaxHpShred) {
        const totalStacks = 1 + (input.stage?.bonusMaxHpShredStacks ?? 0)
        this.ports.timedStatuses.applyMaxHpShred(target, shredSpec, this.ports.hitPipeline.vitals, totalStacks, unresistable)
      }
      this.ports.vitalTracker?.onPlayerLandedHit({
        spec: this.ports.getActiveVitalSpec?.() ?? null, player, attackerStats: this.resolvePlayerAssembledStats(player, 'earth'), target, stage: input.stage,
        aimAngleRad: input.aimAngleRad, dashOrigin: input.dashOrigin, wasWindup: input.isWindupCounter,
        minTargetHp: input.minTargetHp, vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses,
        reduceAgileCooldown: (sec) => this.ports.reduceAgileCooldown?.(sec), nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx,
      })
    }
    this.ports.m2Hook?.onPlayerHit({ player, target, isCrit: outcome.critical, nowMs: input.nowMs, damageElement: skill.element, hpDamage: outcome.hpDamage })
    return postureBroken
  }

  private finalizeLandedEnemyStrike(input: {
    readonly enemy: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]; readonly player: MutableActionPlayer
    readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
    readonly outcome: CombatHitOutcome; readonly totalWardBefore: number
    readonly isTelegraphHit: boolean; readonly sourceSkillId: string; readonly wasAliveBefore: boolean; readonly playerAssembled?: AssembledUnitStats
  }): void {
    const { enemy, allEnemies, player, playerSlice, worldSlice, nowMs, outcome } = input
    player.isResting = false; player.hurtFlashRemainingMs = 180
    const hitSfxId = enemy.spawnSpec.tier === 'boss' && input.isTelegraphHit ? 'sfx_boss_heavy_impact' : 'q_hit'
    this.ports.pushAudio(hitSfxId, 'combat', 'play_sfx', nowMs, player.position)
    const totalWardAbsorbed = outcome.wardAbsorbed + outcome.externalWardAbsorbed
    const damageTaken = outcome.hpDamage + totalWardAbsorbed + outcome.earthArmorAbsorbed
    this.ports.defeatTelemetry?.recordDamageTaken({ sourceId: enemy.id, sourceSkillId: input.sourceSkillId, damageTaken, isTelegraph: input.isTelegraphHit, dodged: false, timestampMs: nowMs })
    const totalWardAfter = player.combatEntity.currentWard + (player.combatEntity.externalWard?.amount ?? 0)
    const wardBrokeNow = input.totalWardBefore > 0 && totalWardAfter <= 0
    this.ports.m2Hook?.onPlayerDamaged({ player, enemy, damageTaken, hpDamage: outcome.hpDamage, wardAbsorbed: totalWardAbsorbed, wardBrokeNow })
    triggerXinfaPlayerDamagedWorldEffects({
      runtime: this.getXinfaRuntime(), activePassiveIds: this.ports.getV3AutoActivePassiveIds?.(), player, allEnemies,
      wardBrokeNow, wasParry: false, playerGenGu: input.playerAssembled?.genGu ?? 20, damageTaken, isHeavyHit: input.isTelegraphHit, manaShieldAbsorbed: outcome.manaShieldAbsorbed,
      vitals: this.ports.hitPipeline.vitals, timedStatuses: this.ports.timedStatuses,
      minTargetHp: this.ports.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0, nextSeq: this.ports.nextSeq, pushVfx: this.ports.pushVfx,
      applyDamageToEnemy: (e, dmg, floorHp) => {
        this.applyRoutedAuxDamageToEnemy({
          playerId: player.id, target: e, allEnemies, damage: dmg, reason: 'damage', minTargetHp: floorHp,
          playerSlice, worldSlice, nowMs,
        })
      },
      onEnemyDamaged: (e) => this.settleEnemyDefeatIfDead(player.id, e, allEnemies, playerSlice, worldSlice, nowMs),
    })
    if (enemy.nonLethalMinHp === 1 && player.combatEntity.currentHp <= 1) this.ports.activityBridge?.getCallbacks()?.onNonLethalSparFloorReached?.({ winner: 'npc', sparActor: enemy, nowMs })
    settlePlayerLethalTransition({
      wasAliveBefore: input.wasAliveBefore, player, zoneId: this.ports.getActiveZoneId?.() ?? worldSlice.currentZoneId, nowMs,
      defeatTelemetry: this.ports.defeatTelemetry,
      tryTriggerLethalGuard: (p) => (this.ports.onTryQuyTucRevive?.(player, allEnemies) ?? false) || (this.ports.m2Hook?.tryTriggerLethalGuard?.(p) ?? false),
      pushAudio: this.ports.pushAudio, onPlayerDefeated: () => this.ports.activityBridge?.getCallbacks()?.onPlayerDefeatedInActivity?.({ attacker: enemy, nowMs }),
    })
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

  private handleEnemyKilled(
    killerId: string, target: WorldEnemyActor, allEnemies: readonly WorldEnemyActor[],
    playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
    killElement?: ElementOrPhysical, skillWeaponQualification?: WeaponQualificationKey,
  ): void {
    if (target.dynamicTag) {
      if (target.actorState === 'dead') return
      target.actorState = 'dead'; this.ports.onXinfaEnemyKilled?.(killerId); this.ports.activityBridge?.getCallbacks()?.onWorldEnemyDefeated?.({ target, killerId, nowMs }); this.emitEnemyDefeatSfxAndVfx(target, nowMs); return
    }
    const remaining = allEnemies.filter((e) => e.id !== target.id && e.spawnSpec.spawnId === target.spawnSpec.spawnId && e.actorState !== 'dead' && e.combatEntity.alive).length
    const tpl = this.ports.getEnemyTemplate(target.spawnSpec.templateId)
    const fortuneRate = this.ports.getV3AttackerStats?.()?.fortuneYieldBonusRate ?? 0
    const res = this.ports.settlement.settleEnemyDefeat({
      enemy: target, killerId, baseExpReward: target.combatExpReward ?? tpl?.combatExpReward ?? 25, remainingAliveInSpawn: remaining, worldSlice, nowMs,
      fortuneYieldBonusRate: fortuneRate,
    })
    if (!res.settled) return
    playerSlice.combatExp += res.combatExpGained
    if (res.silverReward > 0) this.ports.onSilverEarned?.(res.silverReward)
    rollAndEmitEnemyRawDrops({ target, fortuneYieldBonusRate: fortuneRate, rng: this.ports.random, onMaterialsDropped: this.ports.onMaterialsDropped })
    this.ports.m2Hook?.onEnemyKilled(res.combatExpGained, playerSlice, killElement, skillWeaponQualification)
    this.ports.onXinfaEnemyKilled?.(killerId)
    this.ports.activityBridge?.getCallbacks()?.onWorldEnemyDefeated?.({ target, killerId, nowMs })
    this.ports.pushTelemetry({
      type: 'actor_defeated', timestampMs: nowMs, actorId: target.id, killerId, templateId: target.spawnSpec.templateId,
      isBoss: target.spawnSpec.tier === 'boss', isElite: target.spawnSpec.tier === 'elite', combatExpGained: res.combatExpGained,
    })
    this.emitEnemyDefeatSfxAndVfx(target, nowMs)
  }

  private emitEnemyDefeatSfxAndVfx(target: WorldEnemyActor, nowMs: number): void {
    const isBoss = target.spawnSpec.tier === 'boss'
    this.ports.pushAudio(isBoss ? 'sfx_boss_defeat_gong' : 'sfx_enemy_defeat', 'combat', 'play_sfx', nowMs, target.position)
    if (!isBoss) return
    const seq = this.ports.nextSeq()
    this.ports.pushVfx({ id: `vfx_bdissolve_${seq}`, seq, kind: 'death_dissolve', burstKind: 'boss_defeat_dissolve', vfxPackId: null, x: target.position.x, y: target.position.y, rotationRad: 0, radiusPx: 72, worldScale: 1, anchorPlane: 'body_25d', verticalOffsetPx: -26, element: target.spawnSpec.element, delayMs: 0, ttlMs: 560 })
  }
}
