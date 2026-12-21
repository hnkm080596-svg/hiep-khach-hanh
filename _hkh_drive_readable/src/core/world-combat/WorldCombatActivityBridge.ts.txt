// Bridge managing live 3D dynamic encounter actors (Bi Canh Arena, Rule A13 Sect Exit Formations,
// PvE Ho Tieu ambush bandits, 1-HP NPC Spar) and persistent hostile enemy ground hazard zones.
// Zero direct vitals mutation, zero sectId branching, and zero presentation/store imports.

import type { CombatEntity, CombatHitOutcome, CombatSkillDef, ElementOrPhysical, SkillStageDeliverySpec } from '../contracts/combat'
import type { Jx1AuraAffixId } from '../contracts/dungeonReward'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent, WorldEnemySpawnSpec, WorldEnemyTier } from '../contracts/worldRuntime'
import { asCombatEntityId, type ZoneId } from '../foundation/ids'
import type { RealmId } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { buildUncappedEnemyAssembledStats, type AttackFacingRelation } from '../combat/assembledCombatAdapter'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { elementToPianxiang, qualificationToWeaponMasteryKey } from '../combat/weaponKeyBridge'
import { resolveV3PlayerActionHit } from '../combat/wuxiaCombatBridge'
import { resolveWuxiaDamageHit, type WuxiaDamageResult, type WuxiaDamageRolls } from '../combat/WuxiaDamagePipeline'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import { createEnemyCombatAiState, type EnemyAttackStyle } from './EnemySkillAndPhaseAi'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { isPointWithinWorldCirclePx46 } from './spatial/worldCombatMeters'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import { applyEnemyHazardVitalsDamage, type HostileGroundZoneSpawnEvent } from './WorldCombatEnemyHooksHelper'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { MutableActionPlayer } from './WorldCombatSnapshot'
import type { IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface DynamicEncounterActorSpec {
  readonly id: string; readonly tag: string; readonly templateId: string
  readonly displayName: string; readonly spritePackId: string; readonly nameKey: string
  readonly tier: WorldEnemyTier; readonly realmId: RealmId; readonly zoneId: ZoneId
  readonly zoneTierIndex: number; readonly element: ElementOrPhysical; readonly position: WorldPoint
  readonly weaponQualification?: WeaponQualificationKey
  readonly attackRangePx?: number; readonly aggroRadiusPx?: number; readonly leashRadiusPx?: number
  readonly combatEntity: CombatEntity; readonly jx1Auras?: readonly Jx1AuraAffixId[]
  readonly attackStyle?: EnemyAttackStyle; readonly skillKitId?: string; readonly maxBreakGauge?: number
  readonly phase2TelegraphKey?: string; readonly phase2DamageMultiplier?: number; readonly formationSyncGroupId?: string
  readonly nonLethalMinHp?: number; readonly sharedGroupTag?: string; readonly delegateDamageToActivityBridge?: boolean
}

export interface DynamicEncounterCallbacks {
  readonly onDynamicActorDamaged?: (input: {
    readonly tag: string; readonly target: WorldEnemyActor; readonly rawDamage: number
    readonly hpDamage: number; readonly killerId: string; readonly nowMs: number
  }) => { readonly appliedHpDamage: number; readonly targetKilled: boolean } | void
  readonly onWorldEnemyHit?: (input: { readonly target: WorldEnemyActor; readonly hpDamage: number; readonly nowMs: number }) => void
  readonly onWorldEnemyDefeated?: (input: { readonly target: WorldEnemyActor; readonly killerId: string; readonly nowMs: number }) => void
  readonly onPlayerDefeatedInActivity?: (input: { readonly attacker: WorldEnemyActor; readonly nowMs: number }) => void
  readonly onNonLethalSparFloorReached?: (input: { readonly winner: 'player' | 'npc'; readonly sparActor: WorldEnemyActor; readonly nowMs: number }) => void
}

interface ActiveHostileGroundZone {
  readonly sourceId: string; readonly skillId: string; readonly origin: WorldPoint
  readonly radiusPx: number; readonly tickIntervalSec: number; readonly tickRawDamage: number
  readonly element: ElementOrPhysical; remainingSec: number; tickAccumSec: number
}

const MAX_HOSTILE_GROUND_ZONES = 10

function clampDynamicSpawnPosition(desired: WorldPoint, anchorPos: WorldPoint | null, collisionWorld: WorldCollisionWorld): WorldPoint {
  if (!collisionWorld.isPointBlocked(desired.x, desired.y, 14)) {
    return { x: Math.round(desired.x), y: Math.round(desired.y) }
  }
  if (anchorPos) {
    const clamped = collisionWorld.clampWalkableStep(anchorPos, desired, 14)
    return { x: Math.round(clamped.x), y: Math.round(clamped.y) }
  }
  return { x: Math.round(desired.x), y: Math.round(desired.y) }
}

function buildDynamicEncounterActor(
  spec: DynamicEncounterActorSpec, collisionWorld: WorldCollisionWorld, anchorPos: WorldPoint | null, nowMs: number,
): WorldEnemyActor {
  const pos = clampDynamicSpawnPosition(spec.position, anchorPos, collisionWorld)
  const attackRangePx = spec.attackRangePx ?? (spec.attackStyle === 'ranged' ? 210 : 78)
  const attackStyle: EnemyAttackStyle = spec.attackStyle ?? (attackRangePx >= 150 ? 'ranged' : 'melee')
  const spawnSpec: WorldEnemySpawnSpec = {
    spawnId: `dyn_${spec.tag}_${spec.id}`, zoneId: spec.zoneId, templateId: spec.templateId,
    spritePackId: spec.spritePackId, nameKey: spec.nameKey, tier: spec.tier, realmId: spec.realmId,
    zoneTierIndex: spec.zoneTierIndex, element: spec.element, behaviorType: spec.tier === 'boss' ? 'boss' : 'aggressive',
    position: { ...pos }, count: 1, spawnRadiusPx: 0, aggroRadiusPx: spec.aggroRadiusPx ?? 640,
    attackRangePx, leashRadiusPx: spec.leashRadiusPx ?? 1_600, respawnMs: 0, isImmortalDummy: false,
  }
  const defaultBossBreak = 160 + Math.min(3, Math.max(0, spec.zoneTierIndex)) * 55
  const maxBreak = spec.maxBreakGauge ?? (spec.tier === 'boss' ? defaultBossBreak : spec.tier === 'elite' ? 130 : 100)
  const aiState = createEnemyCombatAiState({
    tier: spec.tier, templateId: spec.templateId, attackStyle, jx1Auras: spec.jx1Auras,
    skillKitId: spec.skillKitId, element: spec.element,
    ...(spec.phase2DamageMultiplier !== undefined ? { phase2DamageMultiplier: spec.phase2DamageMultiplier } : {}),
  })
  return {
    id: spec.id, kind: 'enemy_actor', spawnSpec, weaponQualification: spec.weaponQualification ?? 'sword',
    weaponQualificationValue: 20 + spec.zoneTierIndex * 40, attackStyle, jx1Auras: aiState.jx1Auras,
    projectileSpeedPxPerSec: 380, dropTable: [], combatExpReward: 0, homePosition: { ...pos }, position: { ...pos },
    patrolWaypoints: [], displayName: spec.displayName, bodyRadiusPx: spec.tier === 'boss' ? 20 : 16,
    facing: 'south', aimAngleRad: Math.PI / 2, actorState: 'chase', combatEntity: spec.combatEntity,
    patrolWaypointIndex: 0, patrolWaitUntilMs: nowMs, basicCooldownRemainingSec: 0.7, windupElapsedSec: 0,
    windupDurationSec: 0.4, attackRecoverySec: 0, lastPathProgressAtMs: nowMs, lastProgressDistPx: 0,
    lastCombatTimestampMs: nowMs, hitFlashRemainingMs: 0, activeHurtClip: null, hurtAnimSeq: 0,
    hurtAnimRemainingSec: 0, postureBreakStacks: 0, breakGauge: maxBreak, maxBreakGauge: maxBreak,
    breakRegenDelayRemainingSec: 0, brokenRemainingSec: 0, aiState, activeTelegraphKind: null, activeSkillId: null,
    ...(spec.skillKitId ? { skillKitId: spec.skillKitId } : {}),
    ...(spec.phase2TelegraphKey ? { phase2TelegraphKey: spec.phase2TelegraphKey } : {}),
    ...(spec.phase2DamageMultiplier !== undefined ? { phase2DamageMultiplier: spec.phase2DamageMultiplier } : {}),
    ...(spec.formationSyncGroupId ? { formationSyncGroupId: spec.formationSyncGroupId } : {}),
    dynamicTag: spec.tag,
    ...(spec.nonLethalMinHp !== undefined ? { nonLethalMinHp: spec.nonLethalMinHp } : {}),
    ...(spec.sharedGroupTag ? { sharedGroupTag: spec.sharedGroupTag } : {}),
    ...(spec.delegateDamageToActivityBridge ? { delegateDamageToActivityBridge: true } : {}),
  }
}

function computeDelegatedActivityPlayerHit(input: {
  readonly attacker: AssembledUnitStats; readonly playerId: string; readonly target: WorldEnemyActor
  readonly zoneTierIndex: number; readonly skill: CombatSkillDef; readonly stage?: SkillStageDeliverySpec
  readonly stagePowerRatio?: number; readonly hitPowerOverride?: number; readonly flatBonusDamageScaleOverride?: number; readonly postScaleDamageMultiplier?: number
  readonly facing: AttackFacingRelation; readonly extraDamageMultiplier: number; readonly extraCritRate: number
  readonly armorPierceFraction: number; readonly armorShredFraction: number; readonly defenderIsStunned: boolean
  readonly hitGroupId: string; readonly rolls: WuxiaDamageRolls; readonly mainScrollId?: string | null
  readonly attackerActivePassiveIds?: readonly string[]; readonly targetIsDebuffed?: boolean
  readonly distinctDebuffCount?: number; readonly sucTheStacks?: number; readonly isCounterHit?: boolean; readonly isAutoAttack?: boolean; readonly skillNodeLevel?: number
  readonly spellGroupId?: string; readonly spellGroupIds?: readonly string[]; readonly pianxiangOverride?: PianxiangId
  readonly multiHitAllowed?: boolean; readonly forceMultiHit?: boolean
  readonly forceGuaranteedCrit?: boolean; readonly guaranteedCritMinMultiplier?: number
}): { readonly outcome: CombatHitOutcome; readonly v3Result: WuxiaDamageResult } {
  const { attacker, target, skill, stage } = input
  const defender = buildUncappedEnemyAssembledStats(target, input.zoneTierIndex)
  const rawRatio = input.hitPowerOverride ?? skill.powerMultiplier * (input.stagePowerRatio ?? 1)
  const baseValue = Math.max(100, Math.round(rawRatio * 10_000))
  const flatScale = input.flatBonusDamageScaleOverride ?? stage?.flatBonusDamageScale ?? 1
  const addValue = Math.max(0, Math.round((skill.flatBonusDamage ?? 0) * flatScale * 50_000))
  const postScaleFlatDamage = Math.max(0, (skill.postScaleFlatBonus ?? 0) * flatScale)
  const shieldNow = Math.max(0, target.combatEntity.currentWard + (target.combatEntity.externalWard?.amount ?? 0))
  const v3Result = resolveWuxiaDamageHit({
    attacker, defender,
    skill: {
      skillId: skill.skillId, damageType: skill.damageType === 'physical' ? 'external' : 'internal',
      pianxiang: input.pianxiangOverride ?? elementToPianxiang(skill.element),
      baseValue, addValue, postScaleFlatDamage,
      weaponLock: skill.weaponQualification ? qualificationToWeaponMasteryKey(skill.weaponQualification) : undefined,
      ...(input.skillNodeLevel !== undefined ? { skillNodeLevel: input.skillNodeLevel } : {}),
      ...(input.spellGroupId ? { spellGroupId: input.spellGroupId } : {}),
      ...(input.spellGroupIds ? { spellGroupIds: input.spellGroupIds } : {}),
      extraArmorPenRate: Math.min(0.95, input.armorPierceFraction + input.armorShredFraction),
      extraCritRate: input.extraCritRate, extraTotalDamagePct: Math.max(-0.5, input.extraDamageMultiplier - 1),
      ...(input.postScaleDamageMultiplier !== undefined ? { postScaleDamageMultiplier: input.postScaleDamageMultiplier } : {}),
    },
    attackerMainScrollId: input.mainScrollId ?? null, attackerActivePassiveIds: input.attackerActivePassiveIds,
    targetIsDebuffed: input.targetIsDebuffed, distinctDebuffCount: input.distinctDebuffCount,
    sucTheStacks: input.sucTheStacks, isCounterHit: input.isCounterHit, isAutoAttack: input.isAutoAttack,
    multiHitAllowed: input.multiHitAllowed, forceMultiHit: input.forceMultiHit,
    forceGuaranteedCrit: input.forceGuaranteedCrit, guaranteedCritMinMultiplier: input.guaranteedCritMinMultiplier,
    skillMpCost: skill.mpCost, attackerIsPlayer: true, facing: input.facing, defenderIsStunned: input.defenderIsStunned,
    defenderCurrentShield: shieldNow, rolls: input.rolls,
  })
  const missed = v3Result.outcome !== 'hit'
  return {
    v3Result,
    outcome: {
      sourceId: asCombatEntityId(input.playerId), targetId: asCombatEntityId(target.id), hitGroupId: input.hitGroupId,
      outcome: missed ? 'miss' : 'taken', damageType: skill.damageType,
      rawDamage: missed ? 0 : v3Result.finalDamage, finalDamage: missed ? 0 : v3Result.finalDamage,
      hpDamage: missed ? 0 : v3Result.finalDamage, earthArmorAbsorbed: 0, externalWardAbsorbed: 0,
      wardAbsorbed: 0, manaShieldAbsorbed: 0, critical: !missed && v3Result.isCrit, dodged: missed,
      blocked: !missed && v3Result.blocked, ...(input.facing === 'back' && !missed ? { backstab: true } : {}),
      evadeLayer: missed ? 'accuracy_evasion' : 'none', targetKilled: false,
    },
  }
}

type BridgePlayerHitInput = Parameters<typeof resolveV3PlayerActionHit>[0] & {
  readonly target: WorldEnemyActor; readonly bridge?: WorldCombatActivityBridge; readonly nowMs: number
}

function executeDelegatedBridgeHit(input: BridgePlayerHitInput, callbacks: DynamicEncounterCallbacks | null): { readonly outcome: CombatHitOutcome; readonly v3Result: WuxiaDamageResult } {
  const { target, player, nowMs } = input
  const computed = computeDelegatedActivityPlayerHit({
    attacker: input.attacker, playerId: player.id, target, zoneTierIndex: input.zoneTierIndex,
    skill: input.skill, stage: input.stage, stagePowerRatio: input.stagePowerRatio,
    hitPowerOverride: input.hitPowerOverride, flatBonusDamageScaleOverride: input.flatBonusDamageScaleOverride, postScaleDamageMultiplier: input.postScaleDamageMultiplier,
    facing: input.facing ?? (input.isBackstab ? 'back' : 'front'), extraDamageMultiplier: input.extraDamageMultiplier,
    extraCritRate: input.extraCritRate ?? 0, armorPierceFraction: input.armorPierceFraction ?? 0,
    armorShredFraction: input.armorShredFraction ?? 0, defenderIsStunned: input.defenderIsStunned,
    hitGroupId: input.hitGroupId, rolls: input.rolls, mainScrollId: input.mainScrollId,
    attackerActivePassiveIds: input.attackerActivePassiveIds, targetIsDebuffed: input.targetIsDebuffed,
    distinctDebuffCount: input.distinctDebuffCount, sucTheStacks: input.sucTheStacks, isCounterHit: input.isCounterHit, isAutoAttack: input.isAutoAttack,
    skillNodeLevel: input.skillNodeLevel, spellGroupId: input.spellGroupId, spellGroupIds: input.spellGroupIds,
    pianxiangOverride: input.pianxiangOverride, multiHitAllowed: input.multiHitAllowed, forceMultiHit: input.forceMultiHit,
    forceGuaranteedCrit: input.forceGuaranteedCrit, guaranteedCritMinMultiplier: input.guaranteedCritMinMultiplier,
  })
  if (computed.outcome.outcome === 'miss') return computed
  const res = callbacks?.onDynamicActorDamaged?.({
    tag: target.dynamicTag!, target, rawDamage: computed.outcome.finalDamage,
    hpDamage: computed.outcome.finalDamage, killerId: player.id, nowMs,
  })
  if (computed.v3Result.leechedHp > 0 && player.combatEntity.alive) {
    input.vitals.applyHealing(player.combatEntity, computed.v3Result.leechedHp, 'leech', asCombatEntityId(player.id))
  }
  return {
    v3Result: computed.v3Result,
    outcome: {
      ...computed.outcome,
      hpDamage: res ? res.appliedHpDamage : computed.outcome.hpDamage,
      targetKilled: res ? res.targetKilled : !target.combatEntity.alive,
    },
  }
}

function notifyNonDelegatedHit(
  callbacks: DynamicEncounterCallbacks | null, target: WorldEnemyActor, killerId: string, outcome: CombatHitOutcome, nowMs: number,
): void {
  if (outcome.outcome === 'miss') return
  if (target.dynamicTag) {
    callbacks?.onDynamicActorDamaged?.({ tag: target.dynamicTag, target, rawDamage: outcome.finalDamage, hpDamage: outcome.hpDamage, killerId, nowMs })
    if (target.nonLethalMinHp === 1 && target.combatEntity.currentHp <= 1) {
      callbacks?.onNonLethalSparFloorReached?.({ winner: 'player', sparActor: target, nowMs })
    }
    return
  }
  if (outcome.hpDamage > 0) callbacks?.onWorldEnemyHit?.({ target, hpDamage: outcome.hpDamage, nowMs })
}

export function resolvePlayerActionHitWithBridge(input: BridgePlayerHitInput): { readonly outcome: CombatHitOutcome; readonly v3Result: WuxiaDamageResult } {
  const callbacks = input.bridge?.getCallbacks() ?? null
  if (input.target.delegateDamageToActivityBridge && input.target.dynamicTag) {
    return executeDelegatedBridgeHit(input, callbacks)
  }
  const effectiveMinHp = Math.max(input.minTargetHp, input.target.nonLethalMinHp ?? 0)
  const hit = resolveV3PlayerActionHit({ ...input, minTargetHp: effectiveMinHp })
  notifyNonDelegatedHit(callbacks, input.target, input.player.id, hit.outcome, input.nowMs)
  return hit
}

export class WorldCombatActivityBridge {
  private callbacks: DynamicEncounterCallbacks | null = null
  private hostileZones: ActiveHostileGroundZone[] = []

  setCallbacks(callbacks: DynamicEncounterCallbacks | null): void { this.callbacks = callbacks }
  getCallbacks(): DynamicEncounterCallbacks | null { return this.callbacks }
  resetTransientHazards(): void { this.hostileZones = [] }

  spawnDynamicEncounterWave(
    enemies: WorldEnemyActor[], specs: readonly DynamicEncounterActorSpec[],
    collisionWorld: WorldCollisionWorld, anchorPos: WorldPoint | null, nowMs: number,
  ): WorldEnemyActor[] {
    if (specs.length === 0) return enemies
    const tagsToReplace = new Set(specs.map((s) => s.tag))
    const removedIds = new Set<string>()
    const preserved: WorldEnemyActor[] = []
    for (const e of enemies) {
      if (e.dynamicTag && tagsToReplace.has(e.dynamicTag)) removedIds.add(e.id)
      else preserved.push(e)
    }
    if (removedIds.size > 0 && this.hostileZones.length > 0) {
      this.hostileZones = this.hostileZones.filter((z) => !removedIds.has(z.sourceId))
    }
    for (const spec of specs) preserved.push(buildDynamicEncounterActor(spec, collisionWorld, anchorPos, nowMs))
    return preserved
  }

  clearDynamicEncounterActors(enemies: WorldEnemyActor[], tag?: string): WorldEnemyActor[] {
    const removedIds = new Set<string>()
    const kept: WorldEnemyActor[] = []
    for (const e of enemies) {
      const shouldRemove = tag ? e.dynamicTag === tag : Boolean(e.dynamicTag)
      if (shouldRemove) removedIds.add(e.id)
      else kept.push(e)
    }
    if (removedIds.size > 0 && this.hostileZones.length > 0) {
      this.hostileZones = this.hostileZones.filter((z) => !removedIds.has(z.sourceId))
    }
    return kept
  }

  hasDynamicActorsWithTag(enemies: readonly WorldEnemyActor[], tag: string): boolean {
    return enemies.some((e) => e.dynamicTag === tag && e.actorState !== 'dead' && e.combatEntity.alive)
  }

  registerHostileGroundZone(ev: HostileGroundZoneSpawnEvent): void {
    if (ev.durationSec <= 0 || ev.radiusPx <= 0) return
    if (this.hostileZones.length >= MAX_HOSTILE_GROUND_ZONES) this.hostileZones.shift()
    this.hostileZones.push({
      sourceId: ev.enemyId, skillId: ev.skillId, origin: { x: ev.origin.x, y: ev.origin.y },
      radiusPx: ev.radiusPx, tickIntervalSec: Math.max(0.25, ev.tickIntervalSec),
      tickRawDamage: Math.max(1, ev.tickRawDamage), element: ev.element, remainingSec: ev.durationSec, tickAccumSec: 0,
    })
  }

  tickHostileGroundZones(input: {
    readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies?: readonly WorldEnemyActor[]; readonly worldSlice: WorldSlice
    readonly vitals: EntityVitalsSystem; readonly timedStatuses: WorldTimedStatusSystem
    readonly xinfaRuntime?: XinfaPassiveRuntimeV34; readonly activePassiveIds?: readonly string[]; readonly isPoisonImmune?: boolean
    readonly defeatTelemetry?: CombatDefeatTelemetry; readonly tryTriggerLethalGuard?: (player: MutableActionPlayer) => boolean
    readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
    readonly zonePxPerMeter?: number
    readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
    readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
    readonly onPlayerDefeated?: (attacker?: WorldEnemyActor) => void
    readonly onTryAvoidIncomingThreat?: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
  }): void {
    if (this.hostileZones.length === 0 || input.dtSeconds <= 0) return
    const survivors: ActiveHostileGroundZone[] = []
    for (const zone of this.hostileZones) {
      zone.remainingSec -= input.dtSeconds
      zone.tickAccumSec += input.dtSeconds
      const isPoisonHazard =
        zone.element === 'wood' ||
        zone.skillId.includes('poison') ||
        zone.skillId.includes('venom') ||
        zone.skillId.includes('doc')
      while (zone.tickAccumSec + 1e-6 >= zone.tickIntervalSec) {
        zone.tickAccumSec = Math.max(0, zone.tickAccumSec - zone.tickIntervalSec)
        if (
          input.player.combatEntity.alive &&
          isPointWithinWorldCirclePx46(zone.origin, input.player.position, zone.radiusPx + input.player.bodyRadiusPx, input.zonePxPerMeter)
        ) {
          applyEnemyHazardVitalsDamage({
            sourceId: zone.sourceId, isTelegraph: true, player: input.player, allEnemies: input.enemies, worldSlice: input.worldSlice,
            rawDamage: zone.tickRawDamage, reason: 'dot', sourceSkillId: `${zone.skillId}:ground_dot`,
            element: zone.element, isPoisonHazard, isPoisonImmune: input.isPoisonImmune,
            xinfaRuntime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds,
            vitals: input.vitals, timedStatuses: input.timedStatuses, defeatTelemetry: input.defeatTelemetry,
            tryTriggerLethalGuard: input.tryTriggerLethalGuard, nextSeq: input.nextSeq, pushVfx: input.pushVfx,
            applyDamageToEnemy: input.applyDamageToEnemy, onEnemyDamaged: input.onEnemyDamaged,
            onPlayerDefeated: input.onPlayerDefeated, pxPerMeter: input.zonePxPerMeter,
            isGroundHazard: true, hazardThreat: { kind: 'circle', origin: zone.origin, radiusPx: zone.radiusPx },
            onTryAvoidIncomingThreat: input.onTryAvoidIncomingThreat, nowMs: input.nowMs,
          })
        }
      }
      if (zone.remainingSec > 1e-6) survivors.push(zone)
    }
    this.hostileZones = survivors
  }
}
