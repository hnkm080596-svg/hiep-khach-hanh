// Authoritative headless 2.5D world combat orchestrator (60Hz step, commands, skills, 10 reactions).
// Zero Vue, Pinia, Phaser, skillId branching, or Date.now() calls.

import type { BreakthroughPlayerSkillPort } from '../contracts/breakthrough'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatCommand, CombatSkillDef, CombatTelemetryEvent, SkillSlotId } from '../contracts/combat'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent, WorldCombatStateSnapshot, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import { resolveEffectiveCooldownSec } from '../combat/CombatTiming'
import type { ReactionDefinition } from '../reaction/ReactionDefinition'
import { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import { resolveCombatStats } from '../stats/StatCalculator'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { CombatDefeatTelemetry, type DefeatTelemetryReport } from './CombatDefeatTelemetry'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import { WorldCombatM2Bridge, type WorldCombatM2Context } from './WorldCombatM2Bridge'
import { applyM2BonusOutputToEntities, createM2CombatResolverHook } from './WorldCombatM2Hook'
import { buildSpiritStrikeVfx, stepNatalWeaponCombatTimers } from './WorldCombatM4Helper'
import {
  applyLocomotionOrRestCommand, beginEngageTarget, buildRestoredPlayerActorState,
  interactZoneRelayStation, shouldWalkInsteadOfNonDashCast, stepPlayerAutoCombat,
  stepPlayerLocomotionAndEngage, tickPlayerTimersAndRegen, walkPlayerTowardPoint,
  type PlayerActorState,
} from './WorldCombatPlayerOps'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { buildDetachedWorldCombatSnapshot } from './WorldCombatSnapshot'
import { createInitialCombatEntity, syncZoneEncounterSpawns, type EnemyTemplateEntry } from './WorldCombatSpawnSync'
import { buildSkillVfxEvent, resolveSkillStageDelivery } from './WorldSkillDeliverySystem'

export interface WorldCombatContentCatalog {
  readonly skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly reactionDefs: readonly ReactionDefinition[]
  readonly getSpawnsForZone: (zoneId: ZoneId) => readonly WorldEnemySpawnSpec[]
  readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
}

export interface WorldCombatRuntimeDeps {
  readonly catalog: WorldCombatContentCatalog
  readonly walkabilityPort?: ZoneWalkabilityPort
  readonly random?: () => number
  readonly clockSeconds?: () => number
}

const SLOTS_ORDER: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

export class WorldCombatRuntime {
  readonly eventBus = new EventBus<CombatPipelineEventMap>()
  readonly hitPipeline: CombatHitPipeline
  readonly collisionWorld: WorldCollisionWorld
  readonly reactionAdapter: RealtimeReactionAdapter
  readonly settlement: WorldCombatSettlement
  readonly m2Bridge = new WorldCombatM2Bridge()
  readonly defeatTelemetry = new CombatDefeatTelemetry()
  private readonly hitResolver: WorldCombatHitResolver
  private m2Context: WorldCombatM2Context | null = null

  private activeZone: WorldZoneDef | null = null
  private playerActor: PlayerActorState | null = null
  private enemies: WorldEnemyActor[] = []
  private selectedTargetId: string | null = null
  private pendingEngageTargetId: string | null = null
  private pendingSilverEarnedRaw = 0
  private eventSeq = 0
  private pendingVfxEvents: SkillVfxEvent[] = []
  private pendingAudioEvents: AudioTriggerEvent[] = []
  private telemetryQueue: CombatTelemetryEvent[] = []

  constructor(private readonly deps: WorldCombatRuntimeDeps) {
    this.hitPipeline = new CombatHitPipeline(this.eventBus, deps.clockSeconds)
    if (deps.random) this.hitPipeline.setRandomSource(deps.random)
    this.collisionWorld = new WorldCollisionWorld(deps.walkabilityPort ?? new WorldMovementSystem())
    this.reactionAdapter = new RealtimeReactionAdapter({ reactions: deps.catalog.reactionDefs })
    this.settlement = new WorldCombatSettlement(this.hitPipeline.vitals)
    this.hitResolver = new WorldCombatHitResolver({
      hitPipeline: this.hitPipeline, reactionAdapter: this.reactionAdapter, settlement: this.settlement,
      getEnemyTemplate: (id) => deps.catalog.getEnemyTemplate(id), nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      pushTelemetry: (ev) => this.telemetryQueue.push(ev),
      getActiveZoneId: () => this.activeZone?.id ?? 'unknown', defeatTelemetry: this.defeatTelemetry,
      onSilverEarned: (amt) => { this.pendingSilverEarnedRaw += amt },
      m2Hook: createM2CombatResolverHook({
        bridge: this.m2Bridge, getContext: () => this.m2Context, vitals: this.hitPipeline.vitals,
        hasTargetSeal: (id) => this.reactionAdapter.getActiveSealBadges(id).length > 0,
        getTargetSealStacks: (id) => Object.fromEntries(this.reactionAdapter.getActiveSealBadges(id).map((b) => [b.element, b.stacks])),
        reduceAgileCooldown: (sec) => {
          const curr = this.playerActor?.cooldownBySlot.get('agile') ?? 0
          if (curr > 0 && this.playerActor) this.playerActor.cooldownBySlot.set('agile', Math.max(0, curr - sec))
        },
      }),
    })
  }

  setM2Context(context: WorldCombatM2Context | null): void {
    this.m2Context = context
    if (context) this.m2Bridge.syncEquipmentSets(context.equipment, context.equipmentSuppressed)
  }

  getActiveSkillsBySlot(combatSlice: CombatSlice): Readonly<Record<SkillSlotId, CombatSkillDef>> {
    if (!this.m2Context) return this.deps.catalog.skillsBySlot
    return this.m2Bridge.resolveEquippedSkills(
      combatSlice,
      this.m2Context.progression,
      this.m2Context.equipment,
      this.m2Context.equipmentSuppressed,
      this.m2Context.sectRegistry,
      this.m2Context.sect,
    )
  }

  getBreakthroughSkillPort(combatSlice: CombatSlice, equipmentSuppressed = false): BreakthroughPlayerSkillPort {
    if (this.m2Context) {
      return this.m2Bridge.createBreakthroughSkillPort(
        combatSlice,
        this.m2Context.progression,
        this.m2Context.equipment,
        equipmentSuppressed,
        this.m2Context.sectRegistry,
        this.m2Context.sect,
      )
    }
    return { getEquippedSkills: () => this.deps.catalog.skillsBySlot, computeSkillDamageMultiplier: (s) => s.powerMultiplier }
  }

  resetZoneRuntime(
    zone: WorldZoneDef,
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    combatSlice: CombatSlice,
    nowMs: number,
  ): void {
    this.activeZone = zone
    this.collisionWorld.rebuildZone(zone, worldSlice.storyFlags)
    this.hitPipeline.resetRuntime()
    this.reactionAdapter.reset()
    this.settlement.resetAll()
    this.m2Bridge.reset()
    if (this.m2Context) this.m2Bridge.syncEquipmentSets(this.m2Context.equipment, this.m2Context.equipmentSuppressed)
    this.enemies = []
    this.selectedTargetId = null
    this.pendingEngageTargetId = null
    this.pendingSilverEarnedRaw = 0
    this.pendingVfxEvents = []
    this.pendingAudioEvents = []
    this.telemetryQueue = []
    this.defeatTelemetry.resetEncounter()

    const entity = createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hiệp Khách', type: 'player',
      baseStats: playerSlice.baseStats, zoneTierIndex: zone.zoneTierIndex, realmIndex: getRealmTierIndex(playerSlice.realmId),
    })
    this.playerActor = buildRestoredPlayerActorState({
      entity, combatSlice, worldSlice, zone, vitals: this.hitPipeline.vitals,
      isBlocked: (x, y) => this.collisionWorld.isPointBlocked(x, y, 14),
    })
    this.syncSpawns(zone, worldSlice, nowMs)
  }

  dispatchCommand(
    cmd: CombatCommand,
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    combatSlice: CombatSlice,
    nowMs: number,
  ): void {
    const player = this.playerActor
    if (!player) return
    if (applyLocomotionOrRestCommand(player, cmd)) {
      if (cmd.kind !== 'move_direction' || Math.hypot(cmd.dx, cmd.dy) > 0.01) this.pendingEngageTargetId = null
      return
    }
    if (cmd.kind === 'select_target') {
      this.selectedTargetId = cmd.actorId
      this.pendingEngageTargetId =
        cmd.engage && cmd.actorId
          ? beginEngageTarget({
              player, enemies: this.enemies, targetId: cmd.actorId,
              autoSkill: this.getActiveSkillsBySlot(combatSlice).auto,
              tryCastAuto: (aim) => this.tryCastPlayerSkill('auto', aim, playerSlice, worldSlice, combatSlice, nowMs),
            })
          : null
    } else if (cmd.kind === 'toggle_auto_combat') {
      combatSlice.autoCombatEnabled = cmd.enabled
      if (cmd.enabled) this.pendingEngageTargetId = null
    } else if (cmd.kind === 'cast_skill') {
      this.tryCastPlayerSkill(cmd.slotId, cmd.aimPoint ?? null, playerSlice, worldSlice, combatSlice, nowMs)
    } else if (cmd.kind === 'interact_relay') {
      const relayRes = interactZoneRelayStation({ zone: this.activeZone, player, worldSlice, relayId: cmd.relayId })
      if (relayRes.unlocked && relayRes.position) this.pushAudio('fight_curea_001', 'ui', 'play_sfx', nowMs, relayRes.position)
    } else if (cmd.kind === 'respawn_player') {
      this.respawnPlayer(worldSlice, nowMs)
    }
  }

  tick(
    dtSeconds: number,
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    combatSlice: CombatSlice,
    nowMs: number,
  ): { readonly combatExpGained: number; readonly silverEarnedRaw: number } {
    const zone = this.activeZone
    const player = this.playerActor
    if (!zone || !player || dtSeconds <= 0) return { combatExpGained: 0, silverEarnedRaw: 0 }

    const expBefore = playerSlice.combatExp
    const playerHpFrac = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
    const tickCtx = this.m2Context ? { ...this.m2Context, runtimeNowMs: nowMs } : null
    const nextStats = tickCtx
      ? this.m2Bridge.resolvePlayerStats({ zoneTierIndex: zone.zoneTierIndex, playerSlice, combatSlice, context: tickCtx, playerHpFraction: playerHpFrac })
      : resolveCombatStats(playerSlice.baseStats, [], { zoneTierIndex: zone.zoneTierIndex })
    player.combatEntity.stats = nextStats
    player.combatEntity.baseStats = nextStats
    this.hitPipeline.vitals.syncStatCeilings(player.combatEntity)
    if (tickCtx) {
      const m2Tick = this.m2Bridge.tick(dtSeconds, nextStats, tickCtx.equipmentSuppressed)
      const target = this.enemies.find((e) => e.id === this.selectedTargetId && e.combatEntity.alive)
      applyM2BonusOutputToEntities({ output: m2Tick, vitals: this.hitPipeline.vitals, playerEntity: player.combatEntity, targetEntity: target?.combatEntity })
      const strike = stepNatalWeaponCombatTimers({ timers: this.m2Bridge.m4Timers, dtSeconds, natalWeapon: tickCtx.natalWeapon, equipmentSuppressed: tickCtx.equipmentSuppressed, player, target, vitals: this.hitPipeline.vitals, nowMs })
      if (strike.spiritStrikeDamage > 0 && target) this.pushVfx(buildSpiritStrikeVfx(++this.eventSeq, target, strike.spiritStrikeDamage))
      if (target) this.hitResolver.settleEnemyDefeatIfDead(player.id, target, this.enemies, playerSlice, worldSlice, nowMs)
    }

    this.reactionAdapter.tick(dtSeconds)
    this.syncSpawns(zone, worldSlice, nowMs)
    tickPlayerTimersAndRegen(player, this.hitPipeline.vitals, dtSeconds, SLOTS_ORDER)
    const activeSkills = this.getActiveSkillsBySlot(combatSlice)
    this.pendingEngageTargetId = stepPlayerLocomotionAndEngage({
      player, enemies: this.enemies, pendingEngageTargetId: this.pendingEngageTargetId,
      selectedTargetId: this.selectedTargetId, autoSkill: activeSkills.auto,
      autoCombatEnabled: combatSlice.autoCombatEnabled, worldSlice, collisionWorld: this.collisionWorld, dtSeconds,
      tryCastAuto: (aim) => this.tryCastPlayerSkill('auto', aim, playerSlice, worldSlice, combatSlice, nowMs),
    })
    if (combatSlice.autoCombatEnabled && !player.isResting && player.combatEntity.alive) {
      stepPlayerAutoCombat({
        player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, autoSkill: activeSkills.auto,
        playerSlice, worldSlice, combatSlice, collisionWorld: this.collisionWorld, dtSeconds,
        setSelectedTargetId: (id) => { this.selectedTargetId = id },
        tryCastSkill: (slotId, aim) => this.tryCastPlayerSkill(slotId, aim, playerSlice, worldSlice, combatSlice, nowMs),
      })
    }

    this.stepEnemyAi(player, playerSlice, worldSlice, dtSeconds, nowMs)
    combatSlice.lastHpRatio = player.combatEntity.maxHp > 0 ? player.combatEntity.currentHp / player.combatEntity.maxHp : 1
    combatSlice.lastMpRatio = player.combatEntity.maxMp > 0 ? player.combatEntity.currentMp / player.combatEntity.maxMp : 1
    const silverEarnedRaw = this.pendingSilverEarnedRaw
    this.pendingSilverEarnedRaw = 0
    return { combatExpGained: Math.max(0, playerSlice.combatExp - expBefore), silverEarnedRaw }
  }

  getLastDefeatTelemetryReport(): DefeatTelemetryReport | null { return this.defeatTelemetry.getLastDefeatReport() }
  dismissDefeatTelemetryReport(): void { this.defeatTelemetry.dismissLastDefeatReport() }

  consumeTelemetryEvents(): CombatTelemetryEvent[] {
    const out = this.telemetryQueue
    this.telemetryQueue = []
    return out
  }

  buildDetachedSnapshot(
    playerSlice: PlayerSlice,
    worldSlice: WorldSlice,
    combatSlice: CombatSlice,
    tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number },
    nowMs: number,
    includeFrameEvents: boolean,
  ): WorldCombatStateSnapshot {
    return buildDetachedWorldCombatSnapshot({
      zone: this.activeZone, player: this.playerActor, enemies: this.enemies,
      selectedTargetId: this.selectedTargetId, skillsBySlot: this.getActiveSkillsBySlot(combatSlice),
      getSeals: (actorId) => this.reactionAdapter.getActiveSealBadges(actorId),
      playerSlice, worldSlice, combatSlice, tickerSnap, nowMs, eventSeq: this.eventSeq,
      vfxEvents: includeFrameEvents ? this.pendingVfxEvents.splice(0) : [],
      audioEvents: includeFrameEvents ? this.pendingAudioEvents.splice(0) : [],
      natalWeapon: this.m2Context?.natalWeapon,
    })
  }

  private syncSpawns(zone: WorldZoneDef, worldSlice: WorldSlice, nowMs: number): void {
    this.enemies = syncZoneEncounterSpawns({
      zone, specs: this.deps.catalog.getSpawnsForZone(zone.id), enemies: this.enemies, worldSlice,
      collisionWorld: this.collisionWorld, getEnemyTemplate: (id) => this.deps.catalog.getEnemyTemplate(id),
      clearSpawnSettlement: (spawnId) => this.settlement.clearSpawnSettlement(spawnId), nowMs,
    })
  }

  private stepEnemyAi(player: PlayerActorState, playerSlice: PlayerSlice, worldSlice: WorldSlice, dtSeconds: number, nowMs: number): void {
    tickEnemyActorsAi({
      dtSeconds,
      nowMs,
      playerActor: player,
      enemies: this.enemies,
      collisionWorld: this.collisionWorld,
      onEnemyStrikePlayer: (enemy) => this.hitResolver.resolveEnemyStrike({ enemy, allEnemies: this.enemies, player, playerSlice, worldSlice, nowMs }),
      onRefillDummy: (dummy) => {
        this.hitPipeline.vitals.restoreFullHp(dummy.combatEntity, 'regen', dummy.id)
      },
      onEmitWindupTelegraph: (enemy, aimRad, progress) => {
        if (progress >= 0.05) return
        this.pushVfx({
          id: `tele_${enemy.id}_${nowMs}`, kind: 'telegraph', burstKind: 'enemy_telegraph', vfxPackId: null,
          x: enemy.position.x, y: enemy.position.y, rotationRad: aimRad, radiusPx: enemy.spawnSpec.attackRangePx,
          worldScale: 1, anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: enemy.spawnSpec.element, delayMs: 0, ttlMs: 320,
        })
      },
    })
  }

  private tryCastPlayerSkill(
    slotId: SkillSlotId, aimPoint: WorldPoint | null, playerSlice: PlayerSlice,
    worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number,
  ): boolean {
    const player = this.playerActor
    const skill = this.getActiveSkillsBySlot(combatSlice)[slotId]
    if (!player || !player.combatEntity.alive || !skill) return false
    const mpMult = this.m2Context
      ? this.m2Bridge.talentState.getSkillCastModifiers(new Set(this.m2Context.progression.selectedTalentIds), slotId).mpCostMultiplier
      : 1
    const effectiveMpCost = Math.ceil(skill.mpCost * mpMult)
    if ((player.cooldownBySlot.get(slotId) ?? 0) > 0.001) return false
    if (player.combatEntity.currentMp < effectiveMpCost) {
      this.defeatTelemetry.recordOutOfManaCastFailure({
        skillId: skill.skillId, slotId, requiredMp: effectiveMpCost,
        currentMp: player.combatEntity.currentMp, timestampMs: nowMs,
      })
      return false
    }

    const stageIdx = player.comboStepBySkill.get(skill.skillId) ?? 0
    const stage = skill.stages[stageIdx % skill.stages.length] ?? skill.stages[0]!
    const lockedTarget = this.enemies.find((e) => e.id === this.selectedTargetId) ?? null
    if (shouldWalkInsteadOfNonDashCast({ player, skill, stage, lockedTarget, enemies: this.enemies })) {
      if (lockedTarget) walkPlayerTowardPoint(player, lockedTarget.position)
      return false
    }

    player.isResting = false
    this.hitPipeline.vitals.spendMp(player.combatEntity, effectiveMpCost, player.id)
    player.cooldownBySlot.set(slotId, resolveEffectiveCooldownSec(skill.cooldownSec, player.combatEntity.stats.cooldownReductionPercent))
    player.comboStepBySkill.set(skill.skillId, (stageIdx + 1) % skill.stages.length)
    if (this.m2Context) {
      const drainFrac = this.m2Bridge.getSkillHpDrainFraction(slotId, this.m2Context)
      if (drainFrac > 0 && player.combatEntity.currentHp > 1) {
        const drain = Math.min(player.combatEntity.currentHp - 1, Math.round(player.combatEntity.currentHp * drainFrac))
        if (drain > 0) this.hitPipeline.vitals.applyDirectDamage(player.combatEntity, drain, 'sacrifice', 'sect_backlash')
      }
      const castRes = this.m2Bridge.onSkillCast(slotId, player.combatEntity.stats, this.m2Context.progression, this.m2Context.equipmentSuppressed)
      applyM2BonusOutputToEntities({ output: castRes, vitals: this.hitPipeline.vitals, playerEntity: player.combatEntity })
    }

    const delivery = resolveSkillStageDelivery({ skill, stage, caster: player, lockedTarget, enemies: this.enemies, collisionWorld: this.collisionWorld, aimPoint })
    if (delivery.dashDestination) {
      player.position.x = delivery.dashDestination.x; player.position.y = delivery.dashDestination.y
      worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
    }
    player.aimAngleRad = delivery.aimAngleRad
    player.attackPoseRemainingSec = Math.max(0.25, delivery.timing.animDurationMs / 1000)

    this.telemetryQueue.push({ type: 'skill_cast', timestampMs: nowMs, actorId: player.id, skillId: skill.skillId, slotId, element: skill.element })
    this.pushVfx(buildSkillVfxEvent({ id: `vfx_skill_${++this.eventSeq}`, seq: this.eventSeq, skill, delivery, casterPos: player.position }))
    const audioId = stage.vfx.audioId ?? skill.audioId
    if (audioId) this.pushAudio(audioId, 'combat', 'play_sfx', nowMs, delivery.impactGroundPoint)

    const hitGroupId = `hg_${skill.skillId}_${++this.eventSeq}`
    for (const target of delivery.hitTargets) {
      this.hitResolver.resolvePlayerHitOnTarget({ player, target, allEnemies: this.enemies, skill, hitGroupId, playerSlice, worldSlice, nowMs })
    }
    combatSlice.lastHpRatio = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
    return true
  }

  private respawnPlayer(worldSlice: WorldSlice, nowMs: number): void {
    const player = this.playerActor; const zone = this.activeZone
    if (!player || !zone) return
    this.defeatTelemetry.resetEncounter()
    this.hitPipeline.vitals.respawnAtFraction(player.combatEntity, 1, 'respawn')
    player.position.x = zone.safeSpawn.x; player.position.y = zone.safeSpawn.y; player.isResting = false; this.pendingEngageTargetId = null
    worldSlice.position = { ...zone.safeSpawn }
    this.pushVfx({
      id: `vfx_respawn_${++this.eventSeq}`, seq: this.eventSeq, kind: 'respawn_beam', burstKind: 'respawn_beam',
      vfxPackId: null, x: zone.safeSpawn.x, y: zone.safeSpawn.y, rotationRad: 0, radiusPx: 48, worldScale: 1,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 500,
    })
    this.pushAudio('fight_curea_001', 'combat', 'play_sfx', nowMs, zone.safeSpawn)
  }

  private pushVfx(ev: SkillVfxEvent): void { this.pendingVfxEvents.push(ev); if (this.pendingVfxEvents.length > 96) this.pendingVfxEvents.shift() }
  private pushAudio(id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint): void {
    this.pendingAudioEvents.push({ id, category, action, timestampMs, ...(worldPoint ? { worldPoint: { x: worldPoint.x, y: worldPoint.y } } : {}) })
    if (this.pendingAudioEvents.length > 64) this.pendingAudioEvents.shift()
  }
}
