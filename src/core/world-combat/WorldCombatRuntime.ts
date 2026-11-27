// Authoritative headless 2.5D world combat orchestrator (60Hz step, commands, skills,
// 3D projectiles, ground zones, timed statuses, 0-CD stamina parry, posture break, 10 reactions).
// Zero Vue, Pinia, Phaser, skillId/sectId branching, or Date.now() calls.

import type { BreakthroughPlayerSkillPort } from '../contracts/breakthrough'
import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatCommand, CombatSkillDef, CombatTelemetryEvent,
  SkillPassiveDirectionalVitalSpec, SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec,
} from '../contracts/combat'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent, WorldCombatStateSnapshot, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex } from '../foundation/realm'
import { DEFAULT_WORLD_PX_PER_METER, type WorldPoint } from '../foundation/spatial25d'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import type { ReactionDefinition } from '../reaction/ReactionDefinition'
import { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import { isPlayerBareHanded, UNARMED_PARRY_STAMINA_COST_MULT } from '../equipment/UnarmedMastery'
import { isMeleeWeaponQualification } from '../stats/QualificationSystem'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { CombatDefeatTelemetry, type DefeatTelemetryReport } from './CombatDefeatTelemetry'
import { WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import { COMBAT_STAMINA_REGEN_PAUSE_SEC, PARRY_TUNING_CONFIG, type PendingMultiHitStage } from './WorldCombatActionRules'
import {
  applyPostCastM2Effects, buildEnemyTelegraphVfx, buildRespawnBeamVfx, buildTrailingMultiHitStages,
  checkSkillSlotUnlockedAndNotify, checkSkillWeaponCompatibilityAndNotify, executeWorldSkillStage,
  getLockedSlotsForActiveKit, handleDaCauQuyenPunchHit, resolveActiveKitStanceVisualMode, resolveActiveParryWeapon, resolveEquippedWeaponKey,
  stepActiveWorldCombatEffects, syncPlayerStatsAndTickM2,
} from './WorldCombatCastHelper'
import { cancelPlayerChannel, startPlayerChannel } from './WorldCombatChannelHelper'
import { getBreakthroughGradeFromProgression } from './WorldCombatDualSealHelper'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { clearPlayerFacingLock, engagePlayerFacingLock, stepPlayerFacingLock } from './WorldCombatFacingAndCombo'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import { WorldComboSystem } from './WorldComboSystem'
import { WorldCombatM2Bridge, type WorldCombatM2Context } from './WorldCombatM2Bridge'
import { createM2CombatResolverHook } from './WorldCombatM2Hook'
import {
  applyLocomotionOrRestCommand, beginEngageTarget, buildRestoredPlayerActorState, interactZoneRelayStation,
  shouldWalkInsteadOfNonDashCast, stepPlayerAutoCombat, stepPlayerLocomotionAndEngage, tickPlayerTimersAndRegen, walkPlayerTowardPoint, type PlayerActorState,
} from './WorldCombatPlayerOps'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { buildDetachedWorldCombatSnapshot } from './WorldCombatSnapshot'
import { createInitialCombatEntity, syncZoneEncounterSpawns, type EnemyTemplateEntry } from './WorldCombatSpawnSync'
import {
  applyPassiveWardAuraCeilingAndInit, consumePlayerSkillCharge, findActivePassiveDirectionalVitalSpec,
  findActivePassiveWardAuraSpec, hasAvailablePlayerSkillCharge, mergeEnemyDebuffVisuals,
  reducePlayerSlotCooldownOrCharge, syncPlayerSkillCharges, WorldDirectionalVitalTracker,
} from './WorldDirectionalVitalTracker'
import { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { handleVoDangLandedSkillHit, resolveExtendedParryStrike, stepVoDangRuntimeMechanics, tryExecuteDeclarativeSpecialCast } from './WorldVoDangMechanicsHelper'

export interface WorldCombatContentCatalog {
  readonly skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>; readonly reactionDefs: readonly ReactionDefinition[]
  readonly getSpawnsForZone: (zoneId: ZoneId) => readonly WorldEnemySpawnSpec[]
  readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
}

export interface WorldCombatRuntimeDeps {
  readonly catalog: WorldCombatContentCatalog; readonly walkabilityPort?: ZoneWalkabilityPort
  readonly random?: () => number; readonly clockSeconds?: () => number
}

const SLOTS_ORDER: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

export class WorldCombatRuntime {
  readonly eventBus = new EventBus<CombatPipelineEventMap>()
  readonly hitPipeline: CombatHitPipeline; readonly collisionWorld: WorldCollisionWorld
  readonly reactionAdapter: RealtimeReactionAdapter; readonly settlement: WorldCombatSettlement
  readonly m2Bridge = new WorldCombatM2Bridge(); readonly defeatTelemetry = new CombatDefeatTelemetry()
  readonly projectiles = new WorldProjectileSystem(); readonly groundZones = new WorldGroundZoneSystem()
  readonly timedStatuses = new WorldTimedStatusSystem(); readonly comboSystem = new WorldComboSystem()
  readonly vitalTracker = new WorldDirectionalVitalTracker(); readonly baguaTracker = new WorldBaguaAndYinYangTracker()
  private readonly hitResolver: WorldCombatHitResolver; private m2Context: WorldCombatM2Context | null = null
  private activeVitalSpec: SkillPassiveDirectionalVitalSpec | null = null
  private activeZone: WorldZoneDef | null = null; private playerActor: PlayerActorState | null = null
  private enemies: WorldEnemyActor[] = []; private selectedTargetId: string | null = null
  private pendingEngageTargetId: string | null = null; private pendingMultiHitStages: PendingMultiHitStage[] = []
  private lastDaCauCountedHitGroupId: string | null = null
  private pendingSilverEarnedRaw = 0; private eventSeq = 0
  private pendingVfxEvents: SkillVfxEvent[] = []; private pendingAudioEvents: AudioTriggerEvent[] = []
  private telemetryQueue: CombatTelemetryEvent[] = []

  constructor(private readonly deps: WorldCombatRuntimeDeps) {
    this.hitPipeline = new CombatHitPipeline(this.eventBus, deps.clockSeconds)
    if (deps.random) this.hitPipeline.setRandomSource(deps.random)
    this.collisionWorld = new WorldCollisionWorld(deps.walkabilityPort ?? new WorldMovementSystem())
    this.reactionAdapter = new RealtimeReactionAdapter({ reactions: deps.catalog.reactionDefs })
    this.settlement = new WorldCombatSettlement(this.hitPipeline.vitals)
    this.hitResolver = new WorldCombatHitResolver({
      hitPipeline: this.hitPipeline, reactionAdapter: this.reactionAdapter, settlement: this.settlement,
      timedStatuses: this.timedStatuses, vitalTracker: this.vitalTracker,
      getActiveVitalSpec: () => this.activeVitalSpec, reduceAgileCooldown: (sec) => this.reduceSlotCooldown('agile', sec),
      getExtraIncomingDamageMultiplier: (p) => this.baguaTracker.getIncomingMpDrMultiplier(p),
      onClearTarget: (id) => this.baguaTracker.clearTarget(id),
      onPlayerSkillHitLanded: (ev) => {
        const punchGroupKey = ev.castGroupId ?? ev.hitGroupId
        if (ev.skill.scalesWithDaCauQuyen && punchGroupKey !== this.lastDaCauCountedHitGroupId) {
          this.lastDaCauCountedHitGroupId = punchGroupKey
          handleDaCauQuyenPunchHit({
            skill: ev.skill, target: ev.target, playerPos: ev.player.position,
            m2Context: this.m2Context, nextSeq: () => ++this.eventSeq, pushVfx: (v) => this.pushVfx(v),
          })
        }
        handleVoDangLandedSkillHit({
          ...ev, tracker: this.baguaTracker, playerActor: this.playerActor, collisionWorld: this.collisionWorld,
          hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
          random: deps.random, nextSeq: () => ++this.eventSeq, pushVfx: (v) => this.pushVfx(v),
        })
      },
      tryResolveExtendedParry: (inp) => resolveExtendedParryStrike({
        tracker: this.baguaTracker, enemy: inp.enemy, player: inp.player, worldSlice: inp.worldSlice,
        nowMs: inp.nowMs, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev),
        pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
        executeCounterStage: (cSkill, cStage, tgt) => this.executeParryCounterStage(inp.player as PlayerActorState, cSkill, cStage, tgt, inp.playerSlice, inp.worldSlice, inp.nowMs),
      }),
      collisionWorld: this.collisionWorld, random: deps.random,
      getEnemyTemplate: (id) => deps.catalog.getEnemyTemplate(id), nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      pushTelemetry: (ev) => this.telemetryQueue.push(ev),
      getActiveZoneId: () => this.activeZone?.id ?? 'unknown', defeatTelemetry: this.defeatTelemetry,
      onSilverEarned: (amt) => { this.pendingSilverEarnedRaw += amt },
      m2Hook: createM2CombatResolverHook({
        bridge: this.m2Bridge, getContext: () => this.m2Context, vitals: this.hitPipeline.vitals,
        hasTargetSeal: (id) => this.reactionAdapter.getActiveSealBadges(id).length > 0,
        getTargetSealStacks: (id) => Object.fromEntries(this.reactionAdapter.getActiveSealBadges(id).map((b) => [b.element, b.stacks])),
        getMinTargetHp: (casterId) => this.timedStatuses.getCasterNonLethalFloorHp(casterId),
        reduceAgileCooldown: (sec) => this.reduceSlotCooldown('agile', sec),
        reduceSlotCooldown: (slot, sec) => this.reduceSlotCooldown(slot, sec),
        applyTargetDebuffs: (tid, d) => {
          if ((d.healCutFraction ?? 0) > 0) this.timedStatuses.applyHealCut(tid, d.healCutFraction!, 4.0)
          if ((d.slowFraction ?? 0) > 0) this.timedStatuses.applySlow(tid, d.slowFraction!, 3.0)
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
    const slotOverrides = this.timedStatuses.getActiveSlotOverrides(this.playerActor?.id ?? 'player')
    return this.m2Bridge.resolveEquippedSkills(combatSlice, this.m2Context.progression, this.m2Context.equipment, this.m2Context.equipmentSuppressed, this.m2Context.sectRegistry, this.m2Context.sect, slotOverrides)
  }

  getBreakthroughSkillPort(combatSlice: CombatSlice, equipmentSuppressed = false): BreakthroughPlayerSkillPort {
    if (this.m2Context) return this.m2Bridge.createBreakthroughSkillPort(combatSlice, this.m2Context.progression, this.m2Context.equipment, equipmentSuppressed, this.m2Context.sectRegistry, this.m2Context.sect)
    return { getEquippedSkills: () => this.deps.catalog.skillsBySlot, computeSkillDamageMultiplier: (s) => s.powerMultiplier }
  }

  resetZoneRuntime(zone: WorldZoneDef, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): void {
    this.activeZone = zone; this.collisionWorld.rebuildZone(zone, worldSlice.storyFlags)
    this.hitPipeline.resetRuntime(); this.reactionAdapter.reset(); this.settlement.resetAll(); this.m2Bridge.reset()
    this.projectiles.reset(); this.groundZones.reset(); this.timedStatuses.reset(); this.comboSystem.reset()
    this.vitalTracker.reset(); this.baguaTracker.reset(); this.activeVitalSpec = null; this.defeatTelemetry.resetEncounter()
    this.pendingMultiHitStages = []; this.enemies = []; this.selectedTargetId = null; this.pendingEngageTargetId = null
    this.lastDaCauCountedHitGroupId = null
    this.pendingSilverEarnedRaw = 0; this.pendingVfxEvents = []; this.pendingAudioEvents = []; this.telemetryQueue = []
    if (this.m2Context) this.m2Bridge.syncEquipmentSets(this.m2Context.equipment, this.m2Context.equipmentSuppressed)
    const entity = createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hiệp Khách', type: 'player',
      baseStats: playerSlice.baseStats, zoneTierIndex: zone.zoneTierIndex, realmIndex: getRealmTierIndex(playerSlice.realmId),
    })
    if (this.m2Context) entity.breakthroughGrade = getBreakthroughGradeFromProgression(this.m2Context.progression)
    this.playerActor = buildRestoredPlayerActorState({ entity, combatSlice, worldSlice, zone, vitals: this.hitPipeline.vitals, isBlocked: (x, y) => this.collisionWorld.isPointBlocked(x, y, 14) })
    this.syncSpawns(zone, worldSlice, nowMs)
    const bootKit = this.refreshKitPassivesAndCharges(this.playerActor, combatSlice, true)
    applyPassiveWardAuraCeilingAndInit(this.playerActor, this.hitPipeline.vitals, bootKit.passiveWardSpec, combatSlice.equippedCombatKitId)
    this.syncActiveVitals(this.playerActor)
  }

  dispatchCommand(cmd: CombatCommand, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): void {
    const player = this.playerActor
    if (!player) return
    if (applyLocomotionOrRestCommand(player, cmd)) {
      if (cmd.kind !== 'move_direction' || Math.hypot(cmd.dx, cmd.dy) > 0.01) this.pendingEngageTargetId = null
      return
    }
    if (cmd.kind === 'select_target') {
      this.setSelectedTargetWithComboSync(cmd.actorId, player)
      this.refreshKitPassivesAndCharges(player, combatSlice, false); this.syncActiveVitals(player)
      this.pendingEngageTargetId = cmd.engage && cmd.actorId
        ? beginEngageTarget({ player, enemies: this.enemies, pxPerMeter: this.activeZone?.pxPerMeter, targetId: cmd.actorId, autoSkill: this.getActiveSkillsBySlot(combatSlice).auto, tryCastAuto: (aim) => this.tryCastPlayerSkill('auto', aim, playerSlice, worldSlice, combatSlice, nowMs) })
        : null
    } else if (cmd.kind === 'toggle_auto_combat') { combatSlice.autoCombatEnabled = cmd.enabled; if (cmd.enabled) this.pendingEngageTargetId = null }
    else if (cmd.kind === 'cast_skill') { this.tryCastPlayerSkill(cmd.slotId, cmd.aimPoint ?? null, playerSlice, worldSlice, combatSlice, nowMs) }
    else if (cmd.kind === 'parry') { this.tryActivateParry(player, combatSlice, nowMs) }
    else if (cmd.kind === 'interact_relay') {
      const relayRes = interactZoneRelayStation({ zone: this.activeZone, player, worldSlice, relayId: cmd.relayId })
      if (relayRes.unlocked && relayRes.position) this.pushAudio('fight_curea_001', 'ui', 'play_sfx', nowMs, relayRes.position)
    } else if (cmd.kind === 'respawn_player') { this.respawnPlayer(worldSlice, nowMs) }
  }

  tick(dtSeconds: number, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): { readonly combatExpGained: number; readonly silverEarnedRaw: number } {
    const zone = this.activeZone; const player = this.playerActor
    if (!zone || !player || dtSeconds <= 0) return { combatExpGained: 0, silverEarnedRaw: 0 }
    const expBefore = playerSlice.combatExp
    const preKit = this.refreshKitPassivesAndCharges(player, combatSlice, false)
    syncPlayerStatsAndTickM2({
      dtSeconds, zone, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId,
      playerSlice, worldSlice, combatSlice, m2Context: this.m2Context, m2Bridge: this.m2Bridge,
      timedStatuses: this.timedStatuses, hitPipeline: this.hitPipeline, reactionAdapter: this.reactionAdapter,
      hitResolver: this.hitResolver, passiveWardSpec: preKit.passiveWardSpec, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), nowMs,
    })
    this.reactionAdapter.tick(dtSeconds); this.syncSpawns(zone, worldSlice, nowMs); this.syncActiveVitals(player)
    syncPlayerSkillCharges(player, preKit.activeSkills)
    tickPlayerTimersAndRegen(player, this.hitPipeline.vitals, dtSeconds, SLOTS_ORDER, preKit.passiveWardSpec); this.comboSystem.tick(dtSeconds)
    stepVoDangRuntimeMechanics({
      dtSeconds, tracker: this.baguaTracker, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
      playerSlice, worldSlice, nowMs, random: this.deps.random, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev),
      executeChainedStage: (sk, st, aim, cg, off) => { this.executeSkillStage(player, sk, st, aim, cg, playerSlice, worldSlice, combatSlice, nowMs, { animStartOffsetSec: off, comboEntryMode: 'chained', attackPoseDurationSec: Math.max(0.2, st.animFrames / Math.max(1, st.animFps) - off) }) },
      onTauntedDummyStrike: (dummy) => this.hitResolver.resolveEnemyStrike({ enemy: dummy, allEnemies: this.enemies, player, playerSlice, worldSlice, nowMs }),
    })
    this.pendingMultiHitStages = stepActiveWorldCombatEffects({
      dtSeconds, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, pendingMultiHitStages: this.pendingMultiHitStages,
      projectiles: this.projectiles, groundZones: this.groundZones, timedStatuses: this.timedStatuses, baguaTracker: this.baguaTracker,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver,
      playerSlice, worldSlice, nowMs, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      executeStage: (p, sk, st, aim, cg, ps, ws, t, pushPending) => this.executeSkillStage(p, sk, st, aim, cg, ps, ws, combatSlice, t, undefined, pushPending),
    })
    this.baguaTracker.syncBarrageSwordRecovery(
      player.attackPoseRemainingSec,
      this.pendingMultiHitStages.some((p) => p.castGroupId === this.baguaTracker.barrageCastGroupId),
    )
    const activeSkills = this.getActiveSkillsBySlot(combatSlice)
    this.pendingEngageTargetId = stepPlayerLocomotionAndEngage({
      player, enemies: this.enemies, pendingEngageTargetId: this.pendingEngageTargetId, selectedTargetId: this.selectedTargetId,
      autoSkill: activeSkills.auto, autoCombatEnabled: combatSlice.autoCombatEnabled, worldSlice, collisionWorld: this.collisionWorld, dtSeconds, pxPerMeter: zone.pxPerMeter,
      tryCastAuto: (aim) => this.tryCastPlayerSkill('auto', aim, playerSlice, worldSlice, combatSlice, nowMs),
    })
    if (combatSlice.autoCombatEnabled && !player.isResting && player.combatEntity.alive) {
      stepPlayerAutoCombat({
        player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, autoSkill: activeSkills.auto,
        playerSlice, worldSlice, combatSlice, collisionWorld: this.collisionWorld, dtSeconds, pxPerMeter: zone.pxPerMeter, lockedSlots: preKit.lockedSlots,
        setSelectedTargetId: (id) => this.setSelectedTargetWithComboSync(id, player),
        tryCastSkill: (slotId, aim) => this.tryCastPlayerSkill(slotId, aim, playerSlice, worldSlice, combatSlice, nowMs),
      })
    }
    this.stepEnemyAi(player, playerSlice, worldSlice, dtSeconds, nowMs)
    this.groundZones.enforceTrappedEnemies(this.enemies, this.collisionWorld)
    this.syncActiveVitals(player)
    stepPlayerFacingLock(player, this.enemies, worldSlice, dtSeconds)
    if (!player.combatEntity.alive) this.forceCancelActiveMotion(player)
    combatSlice.lastHpRatio = player.combatEntity.maxHp > 0 ? player.combatEntity.currentHp / player.combatEntity.maxHp : 1
    combatSlice.lastMpRatio = player.combatEntity.maxMp > 0 ? player.combatEntity.currentMp / player.combatEntity.maxMp : 1
    const silverEarnedRaw = this.pendingSilverEarnedRaw; this.pendingSilverEarnedRaw = 0
    return { combatExpGained: Math.max(0, playerSlice.combatExp - expBefore), silverEarnedRaw }
  }

  private refreshKitPassivesAndCharges(player: PlayerActorState, combatSlice: CombatSlice, resetFull: boolean): {
    readonly activeSkills: Readonly<Record<SkillSlotId, CombatSkillDef>>; readonly lockedSlots: ReadonlySet<SkillSlotId>; readonly passiveWardSpec: SkillPassiveWardAuraSpec | null
  } {
    const activeSkills = this.getActiveSkillsBySlot(combatSlice)
    const lockedSlots = getLockedSlotsForActiveKit(combatSlice, this.m2Context)
    this.activeVitalSpec = findActivePassiveDirectionalVitalSpec(activeSkills, lockedSlots)
    this.baguaTracker.syncPassiveSpecs(activeSkills, lockedSlots)
    syncPlayerSkillCharges(player, activeSkills, resetFull)
    return { activeSkills, lockedSlots, passiveWardSpec: findActivePassiveWardAuraSpec(activeSkills, lockedSlots) }
  }

  private syncActiveVitals(player: PlayerActorState): void {
    this.vitalTracker.syncActiveVitals({ spec: this.activeVitalSpec, playerPos: player.position, playerAlive: player.combatEntity.alive, enemies: this.enemies, selectedTargetId: this.selectedTargetId })
  }

  private setSelectedTargetWithComboSync(nextId: string | null, player: PlayerActorState): void {
    if (nextId !== this.selectedTargetId) {
      const playingChannel =
        player.uninterruptibleAnimRemainingSec > 0.001 || this.baguaTracker.hasPendingMpScaledStages() ||
        this.pendingMultiHitStages.some((p) => !p.isContactStrike && p.stage.animClipOverride === player.activeAnimClip)
      if (this.comboSystem.onTargetChanged(nextId, player, playingChannel) && !playingChannel) {
        this.pendingMultiHitStages = this.pendingMultiHitStages.filter((p) => !(p.isContactStrike && p.skill.comboExecutionMode !== 'multi_hit_sequence'))
      }
    }
    this.selectedTargetId = nextId
  }

  getLastDefeatTelemetryReport(): DefeatTelemetryReport | null { return this.defeatTelemetry.getLastDefeatReport() }
  dismissDefeatTelemetryReport(): void { this.defeatTelemetry.dismissLastDefeatReport() }
  consumeTelemetryEvents(): CombatTelemetryEvent[] { const out = this.telemetryQueue; this.telemetryQueue = []; return out }

  buildDetachedSnapshot(
    playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice,
    tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number }, nowMs: number, includeFrameEvents: boolean,
  ): WorldCombatStateSnapshot {
    return buildDetachedWorldCombatSnapshot({
      zone: this.activeZone, player: this.playerActor, enemies: this.enemies,
      selectedTargetId: this.selectedTargetId, skillsBySlot: this.getActiveSkillsBySlot(combatSlice),
      getSeals: (actorId) => this.reactionAdapter.getActiveSealBadges(actorId),
      getDebuffs: (actorId) =>
        mergeEnemyDebuffVisuals(
          mergeEnemyDebuffVisuals(
            mergeEnemyDebuffVisuals(
              this.timedStatuses.getTargetDebuffVisuals(actorId),
              this.vitalTracker.getDebuffVisualById(actorId, this.enemies),
            ),
            this.baguaTracker.getYinYangDebuffVisual(actorId, this.enemies),
          ),
          this.baguaTracker.getTargetBaguaDebuffVisual(actorId, this.enemies),
        ),
      playerSlice, worldSlice, combatSlice, tickerSnap, nowMs, eventSeq: this.eventSeq,
      vfxEvents: includeFrameEvents ? this.pendingVfxEvents.splice(0) : [],
      audioEvents: includeFrameEvents ? this.pendingAudioEvents.splice(0) : [],
      activeProjectiles: this.projectiles.getVisualStates(), activeGroundZones: this.groundZones.getVisualStates(),
      parryAvailable: isMeleeWeaponQualification(resolveActiveParryWeapon(combatSlice, this.m2Context)),
      equippedWeaponType: resolveEquippedWeaponQualification(this.m2Context?.equipment, this.m2Context?.equipmentSuppressed),
      lockedSlots: getLockedSlotsForActiveKit(combatSlice, this.m2Context),
      natalWeapon: this.m2Context?.natalWeapon,
      stanceVisualMode: resolveActiveKitStanceVisualMode(combatSlice, this.m2Context),
      barrageFloatingSwordCount: this.baguaTracker.getBarrageSwordOverride(),
      activeBodyAuraOverride: this.baguaTracker.getActiveBodyAuraKind(),
      passiveGroundAuraKind: this.baguaTracker.getPassiveGroundAuraKind(),
      baguaLitMask: this.baguaTracker.getBaguaLitMask(),
      activeTransformVisual: this.timedStatuses.getActiveTransformVisual(this.playerActor?.id ?? 'player'),
    })
  }

  private forceCancelActiveMotion(player: PlayerActorState): void {
    cancelPlayerChannel(player, this.timedStatuses); this.baguaTracker.cancelActiveMotion(player); this.pendingMultiHitStages = []; clearPlayerFacingLock(player)
    player.pendingReturnOrigin = null; player.castOriginAnchor = null; player.uninterruptibleAnimRemainingSec = 0
    player.attackPoseRemainingSec = 0; player.activeAnimClip = null; player.activeAnimStartOffsetSec = 0; player.comboEntryMode = null
  }

  private tryActivateParry(player: PlayerActorState, combatSlice: CombatSlice, nowMs: number): boolean {
    if (!player.combatEntity.alive || player.isResting || (player.uninterruptibleAnimRemainingSec > 0.001 && !this.baguaTracker.isBarrageParryCancelable())) return false
    const parryWeapon = resolveActiveParryWeapon(combatSlice, this.m2Context)
    if (!isMeleeWeaponQualification(parryWeapon)) return false
    const cost = isPlayerBareHanded(this.m2Context?.equipment, this.m2Context?.equipmentSuppressed)
      ? PARRY_TUNING_CONFIG.staminaCostBase * UNARMED_PARRY_STAMINA_COST_MULT : PARRY_TUNING_CONFIG.staminaCostBase
    if (player.parryWindowRemainingSec > 0.001 || player.combatStamina < cost) return false
    this.forceCancelActiveMotion(player)
    const windowSec = PARRY_TUNING_CONFIG.normalWindowSec + (parryWeapon === 'sword' ? PARRY_TUNING_CONFIG.swordBonusWindowSec : 0)
    player.combatStamina = Math.max(0, player.combatStamina - cost)
    player.lastParryStaminaCost = cost; player.activeParryWeaponType = parryWeapon; player.combatStaminaRegenPauseSec = COMBAT_STAMINA_REGEN_PAUSE_SEC
    player.parryCooldownRemainingSec = 0; player.parryElapsedSec = 0; player.parryWindowRemainingSec = windowSec
    this.pushAudio('q_blade_voice', 'combat', 'play_sfx', nowMs, player.position)
    return true
  }

  private reduceSlotCooldown(slotId: SkillSlotId, sec: number): void { if (this.playerActor) reducePlayerSlotCooldownOrCharge(this.playerActor, slotId, sec) }

  private syncSpawns(zone: WorldZoneDef, worldSlice: WorldSlice, nowMs: number): void {
    this.enemies = syncZoneEncounterSpawns({
      zone, specs: this.deps.catalog.getSpawnsForZone(zone.id), enemies: this.enemies, worldSlice,
      collisionWorld: this.collisionWorld, getEnemyTemplate: (id) => this.deps.catalog.getEnemyTemplate(id),
      clearSpawnSettlement: (spawnId) => this.settlement.clearSpawnSettlement(spawnId), nowMs,
    })
  }

  private stepEnemyAi(player: PlayerActorState, playerSlice: PlayerSlice, worldSlice: WorldSlice, dtSeconds: number, nowMs: number): void {
    tickEnemyActorsAi({
      dtSeconds, nowMs, playerActor: player, enemies: this.enemies, collisionWorld: this.collisionWorld,
      getSlowFraction: (id) => this.timedStatuses.getSlowFraction(id), getAttackSlowFraction: (id) => this.timedStatuses.getAttackSlowFraction(id),
      isStaggered: (id) => this.timedStatuses.isStaggered(id),
      onEnemyStrikePlayer: (enemy) => this.hitResolver.resolveEnemyStrike({ enemy, allEnemies: this.enemies, player, playerSlice, worldSlice, nowMs }),
      onRefillDummy: (dummy) => { this.hitPipeline.vitals.restoreFullHp(dummy.combatEntity, 'regen', dummy.id) },
      onEnemyLeaveCombat: (enemy) => { this.timedStatuses.clearOutOfCombatDebuffs(enemy, this.hitPipeline.vitals); this.vitalTracker.clearTarget(enemy.id); this.baguaTracker.clearTarget(enemy.id) },
      onEmitWindupTelegraph: (enemy, aimRad, progress) => { if (progress < 0.05) this.pushVfx(buildEnemyTelegraphVfx(enemy, aimRad, nowMs)) },
    })
  }

  private resolvePrimaryCastTarget(player: PlayerActorState, locked: WorldEnemyActor | null, skill: CombatSkillDef): WorldEnemyActor | null {
    if (locked && locked.actorState !== 'dead' && locked.combatEntity.alive) return locked
    const pxPerMeter = this.activeZone?.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER
    const maxRangePx =
      skill.meleeGapCloseRangeM !== undefined
        ? Math.max(skill.engageRangePx, skill.meleeGapCloseRangeM * pxPerMeter)
        : skill.engageRangePx
    return this.enemies.find((e) => e.actorState !== 'dead' && e.combatEntity.alive && Math.hypot(e.position.x - player.position.x, e.position.y - player.position.y) <= maxRangePx + e.bodyRadiusPx + player.bodyRadiusPx) ?? null
  }

  private finalizeCastFollowups(
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, isMultiHit: boolean,
    slotId: SkillSlotId, castGroupId: string, aimPoint: WorldPoint | null,
    sealTarget: WorldEnemyActor | null, worldSlice: WorldSlice, nowMs: number, combatSlice: CombatSlice, skipStageQueue = false,
  ): void {
    if (!skipStageQueue) {
      if (stage.channelSpec) startPlayerChannel({ player, skill, stage, finisherStage: isMultiHit ? (skill.stages[1] ?? null) : null, castGroupId, aimPoint, timedStatuses: this.timedStatuses })
      else {
        engagePlayerFacingLock({ player, skill, stage, target: sealTarget, aimPoint, worldSlice })
        this.pendingMultiHitStages.push(...buildTrailingMultiHitStages(skill, stage, aimPoint, castGroupId, 1, player.aimAngleRad, player.activeAnimStartOffsetSec))
      }
    }
    if (this.m2Context) {
      applyPostCastM2Effects({
        slotId, player, sealTarget, m2Bridge: this.m2Bridge, m2Context: this.m2Context, vitals: this.hitPipeline.vitals,
        reactionAdapter: this.reactionAdapter, timedStatuses: this.timedStatuses, reduceSlotCooldown: (s, sec) => this.reduceSlotCooldown(s, sec),
      })
    }
    this.telemetryQueue.push({ type: 'skill_cast', timestampMs: nowMs, actorId: player.id, skillId: skill.skillId, slotId, element: skill.element })
    combatSlice.lastHpRatio = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
  }

  private canStartPlayerSkillCast(player: PlayerActorState | null, skill: CombatSkillDef | undefined, slotId: SkillSlotId): player is PlayerActorState {
    if (!player || !player.combatEntity.alive || player.uninterruptibleAnimRemainingSec > 0.001 || !skill || skill.isPassiveSlot) return false
    if ((player.cooldownBySlot.get(slotId) ?? 0) > 0.001 || !hasAvailablePlayerSkillCharge(player, slotId)) return false
    return !player.activeChannel || slotId === 'agile'
  }

  private tryCastPlayerSkill(slotId: SkillSlotId, aimPoint: WorldPoint | null, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): boolean {
    const player = this.playerActor
    if (!player) return false
    const { activeSkills, lockedSlots } = this.refreshKitPassivesAndCharges(player, combatSlice, false)
    const skill = activeSkills[slotId]
    if (!this.canStartPlayerSkillCast(player, skill, slotId)) return false
    if (!checkSkillSlotUnlockedAndNotify({ player, slotId, lockedSlots, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) })) return false
    if (!checkSkillWeaponCompatibilityAndNotify({ player, combatSlice, m2Context: this.m2Context, skill, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) })) return false
    const mpMult = this.m2Context ? this.m2Bridge.talentState.getSkillCastModifiers(new Set(this.m2Context.progression.selectedTalentIds), slotId).mpCostMultiplier : 1
    const effectiveMpCost = Math.ceil(skill.mpCost * mpMult)
    if (player.combatEntity.currentMp < effectiveMpCost) {
      this.defeatTelemetry.recordOutOfManaCastFailure({ skillId: skill.skillId, slotId, requiredMp: effectiveMpCost, currentMp: player.combatEntity.currentMp, timestampMs: nowMs })
      return false
    }
    const isMultiHit = skill.comboExecutionMode === 'multi_hit_sequence' && skill.stages.length > 1
    const peekStage = skill.stages[(isMultiHit ? 0 : this.comboSystem.getStageIndex(skill.skillId)) % skill.stages.length] ?? skill.stages[0]!
    const lockedTarget = this.enemies.find((e) => e.id === this.selectedTargetId) ?? null
    if (shouldWalkInsteadOfNonDashCast({ player, skill, stage: peekStage, lockedTarget, enemies: this.enemies, pxPerMeter: this.activeZone?.pxPerMeter })) {
      if (lockedTarget) walkPlayerTowardPoint(player, lockedTarget.position); return false
    }
    if (slotId === 'agile') this.forceCancelActiveMotion(player)
    const primaryTarget = this.resolvePrimaryCastTarget(player, lockedTarget, skill)
    const declRes = tryExecuteDeclarativeSpecialCast({
      tracker: this.baguaTracker, slotId, skill, effectiveMpCost, primaryTarget, aimPoint, player, enemies: this.enemies,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
      playerSlice, worldSlice, nowMs, random: this.deps.random, nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      executeStage: (st, cg, off, mode, dur) => this.executeSkillStage(player, skill, st, aimPoint, cg, playerSlice, worldSlice, combatSlice, nowMs, { animStartOffsetSec: off, comboEntryMode: mode, attackPoseDurationSec: dur }),
    })
    if (declRes.handled) {
      if (!declRes.started) return false
      this.finalizeCastFollowups(player, skill, peekStage, false, slotId, declRes.castGroupId ?? 'cg_decl', aimPoint, lockedTarget ?? declRes.hitTarget ?? null, worldSlice, nowMs, combatSlice, true)
      return true
    }
    this.baguaTracker.clearBarrageIfIdle()
    if (skill.stages.some((st) => st.returnToOriginAfterSec !== undefined)) player.castOriginAnchor = { x: player.position.x, y: player.position.y }
    player.isResting = false; consumePlayerSkillCharge(player, slotId); this.hitPipeline.vitals.spendMp(player.combatEntity, effectiveMpCost, player.id)
    const weaponKey = resolveEquippedWeaponKey(combatSlice, this.m2Context, skill)
    const comboRes = this.comboSystem.resolveAndAdvanceCast({ skill, slotId, weaponKey, cooldownReductionPercent: player.combatEntity.stats.cooldownReductionPercent, targetId: primaryTarget?.id ?? null, random: this.deps.random })
    player.cooldownBySlot.set(slotId, comboRes.cooldownSec)
    const castGroupId = `cg_${skill.skillId}_${++this.eventSeq}`
    const firstHitTarget = this.executeSkillStage(player, skill, comboRes.stage, aimPoint, castGroupId, playerSlice, worldSlice, combatSlice, nowMs, comboRes)
    this.finalizeCastFollowups(player, skill, comboRes.stage, isMultiHit, slotId, castGroupId, aimPoint, lockedTarget ?? firstHitTarget, worldSlice, nowMs, combatSlice)
    return true
  }

  private executeParryCounterStage(
    player: PlayerActorState, counterSkill: CombatSkillDef, counterStage: SkillStageDeliverySpec,
    target: WorldEnemyActor, playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number,
  ): void {
    const castGroupId = `cg_ext_cnt_${++this.eventSeq}`
    const poseSec = Math.max(0.25, counterStage.animFrames / Math.max(1, counterStage.animFps))
    const curSlotCd = player.cooldownBySlot.get(counterSkill.slotId) ?? 0
    if (curSlotCd < poseSec) player.cooldownBySlot.set(counterSkill.slotId, poseSec)
    executeWorldSkillStage({
      player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, overrideLockedTarget: target,
      skill: counterSkill, stage: counterStage, aimPoint: target.position, castGroupId,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver,
      projectiles: this.projectiles, groundZones: this.groundZones, timedStatuses: this.timedStatuses, baguaTracker: this.baguaTracker,
      playerSlice, worldSlice, equippedWeaponType: player.activeParryWeaponType,
      comboAnimStartOffsetSec: 0, comboEntryMode: 'from_stance', attackPoseDurationOverrideSec: poseSec,
      nowMs, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev),
      pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      pushPendingStage: (item) => this.pendingMultiHitStages.push(item),
    })
    engagePlayerFacingLock({ player, skill: counterSkill, stage: counterStage, target, aimPoint: target.position, worldSlice })
    this.pendingMultiHitStages.push(...buildTrailingMultiHitStages(counterSkill, counterStage, target.position, castGroupId, 1, player.aimAngleRad, 0))
  }

  private executeSkillStage(
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
    castGroupId: string, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number,
    comboTiming?: { readonly animStartOffsetSec: number; readonly comboEntryMode: 'chained' | 'from_stance'; readonly attackPoseDurationSec: number },
    pushPendingStage: (item: PendingMultiHitStage) => void = (item) => this.pendingMultiHitStages.push(item),
  ): WorldEnemyActor | null {
    return executeWorldSkillStage({
      player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, skill, stage, aimPoint, castGroupId,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver,
      projectiles: this.projectiles, groundZones: this.groundZones, timedStatuses: this.timedStatuses, baguaTracker: this.baguaTracker,
      pxPerMeter: this.activeZone?.pxPerMeter,
      playerSlice, worldSlice, equippedWeaponType: resolveActiveParryWeapon(combatSlice, this.m2Context),
      comboAnimStartOffsetSec: comboTiming?.animStartOffsetSec, comboEntryMode: comboTiming?.comboEntryMode,
      attackPoseDurationOverrideSec: comboTiming?.attackPoseDurationSec, nowMs, nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt), pushPendingStage,
    })
  }

  private respawnPlayer(worldSlice: WorldSlice, nowMs: number): void {
    const player = this.playerActor; const zone = this.activeZone
    if (!player || !zone) return
    this.forceCancelActiveMotion(player); this.defeatTelemetry.resetEncounter(); this.comboSystem.reset()
    this.hitPipeline.vitals.respawnAtFraction(player.combatEntity, 1, 'respawn'); player.combatStamina = player.maxCombatStamina
    player.passiveWardInitKitId = null; player.passiveWardCeilingApplied = 0
    for (const st of player.chargesBySlot.values()) { st.charges = st.maxCharges; st.rechargeRemainingSec = 0 }
    player.parryWindowRemainingSec = 0; player.parryElapsedSec = 0; player.riposteRemainingSec = 0; player.riposteCritChanceBonus = 0; player.iFrameRemainingSec = 0
    player.position.x = zone.safeSpawn.x; player.position.y = zone.safeSpawn.y; player.isResting = false; this.pendingEngageTargetId = null; worldSlice.position = { ...zone.safeSpawn }
    this.pushVfx(buildRespawnBeamVfx(++this.eventSeq, zone.safeSpawn)); this.pushAudio('fight_curea_001', 'combat', 'play_sfx', nowMs, zone.safeSpawn)
  }

  private pushVfx(ev: SkillVfxEvent): void { this.pendingVfxEvents.push(ev); if (this.pendingVfxEvents.length > 96) this.pendingVfxEvents.shift() }
  private pushAudio(id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint): void {
    this.pendingAudioEvents.push({ id, category, action, timestampMs, ...(worldPoint ? { worldPoint: { x: worldPoint.x, y: worldPoint.y } } : {}) })
    if (this.pendingAudioEvents.length > 64) this.pendingAudioEvents.shift()
  }
}
