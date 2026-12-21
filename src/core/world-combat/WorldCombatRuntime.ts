// Authoritative headless 2.5D world combat orchestrator (60Hz step, commands, skills,
// 3D projectiles, ground zones, timed statuses, posture break, safe-zone rest).
// Zero Vue, Pinia, Phaser, skillId/sectId branching, or Date.now() calls.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatCommand, CombatEntity, CombatSkillDef, CombatTelemetryEvent, SkillPassiveDirectionalVitalSpec, SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent, WorldCombatStateSnapshot, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import type { ZoneId } from '../foundation/ids'
import { getRealmTierIndex } from '../foundation/realm'
import { DEFAULT_WORLD_PX_PER_METER, type WorldPoint } from '../foundation/spatial25d'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { px46ToMeters, worldDirToLogicalDeltaPx, worldGroundDeltaMeters, worldGroundDistanceMeters } from './spatial/worldCombatMeters'
import { CombatDefeatTelemetry, type DefeatTelemetryReport } from './CombatDefeatTelemetry'
import { WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import { buildCalloutVfxEvent, stepWorldPeriodicTurnEffects, type PendingMultiHitStage } from './WorldCombatActionRules'
import { WorldCombatActivityBridge, type DynamicEncounterActorSpec, type DynamicEncounterCallbacks } from './WorldCombatActivityBridge'
import { applyPostCastM2Effects, buildRespawnBeamVfx, buildTrailingMultiHitStages, checkSkillSlotUnlockedAndNotify, checkSkillWeaponCompatibilityAndNotify, executeWorldSkillStage, getLockedSlotsForActiveKit, resolveActiveCombatWeapon, resolveActiveKitStanceVisualMode, resolveEquippedWeaponKey, shouldCancelIncompatibleMidCast, stepActiveWorldCombatEffects, syncInitialBootPlayerStats, syncPlayerStatsAndTickM2, syncPlayerXinfaStaminaSpec } from './WorldCombatCastHelper'
import { cancelPlayerChannel, startPlayerChannel } from './WorldCombatChannelHelper'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { mergeMaterialDrops, resolvePlayerSafeRegion, stepWorldEnemyAiWithHooks } from './WorldCombatEnemyHooksHelper'
import { applyCombatTargetFacingAndBackpedal, clearPlayerFacingLock, engagePlayerFacingLock, shouldPruneAutoAcquiredTarget, stepPlayerFacingLock } from './WorldCombatFacingAndCombo'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import { WorldComboSystem } from './WorldComboSystem'
import { WorldCombatM2Bridge, type WorldCombatM2Context } from './WorldCombatM2Bridge'
import { createM2CombatResolverHook } from './WorldCombatM2Hook'
import { applyLocomotionOrRestCommand, applyPlayerRespawnState, buildRestoredPlayerActorState, canStartPlayerSkillCast, hasProximityAutoCombatTarget, interactZoneRelayStation, resolvePrimaryCastTarget, spendAutoStaminaIfNeeded, stepPlayerAutoCombat, stepPlayerManualLocomotion, tickPlayerTimersAndRegen, type PlayerActorState } from './WorldCombatPlayerOps'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { buildDetachedWorldCombatSnapshot } from './WorldCombatSnapshot'
import { createInitialCombatEntity, syncZoneEncounterSpawns, type EnemyTemplateEntry } from './WorldCombatSpawnSync'
import { applyPassiveWardAuraCeilingAndInit, consumePlayerSkillCharge, findActivePassiveDirectionalVitalSpec, findActivePassiveWardAuraSpec, mergeEnemyDebuffVisuals, reducePlayerSlotCooldownOrCharge, syncPlayerSkillCharges, WorldDirectionalVitalTracker } from './WorldDirectionalVitalTracker'
import { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import { computePreCastMpRatio } from './WorldProjectileBehaviorHelper'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { applyV34TierBonusesToTrailingStages, resolveEffectiveV34CastStage, WorldMartialSkillEffectsV34 } from './WorldMartialSkillEffectsV34'
import { WorldSkillCastTracker } from './WorldSkillCastTracker'
import { WorldCombatConsumableTracker, type CombatConsumableUseResult } from './WorldCombatConsumableHelper'
import { hasCoBanOutOfCombatRegenX2, XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import { buildRuntimeHeartMethodAuraState } from '../combat/HeartMethodAuraStateV34'
import { applyXinfaCastStartedWorldEffects, applyXinfaDodgeOrParryWorldEffects, applyXinfaKillRewardWorldEffects, applyXinfaStepWorldEffects, buildXinfaLiveStatModifiersForPlayer, evaluatePlayerSkillCastEligibility, resolvePlayerSlotEffectiveMpCost, resolvePlayerSlotMpCostModifiers, tryTriggerQuyTucLethalSave } from './WorldXinfaPassiveHelper'
import { createLangBaStanceState, deactivateLangBaStance, stepLangBaStance, tryAutoDodgeIncomingThreat, tryCastToggleStanceSkill } from './WorldLangBaStanceHelper'
import type { IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import { isPlayerImmuneToGroundHazard, resetPlayerAerialState, stepPlayerAerialState } from './WorldTheVanAerialHelper'
import type { AlchemyPoisonRecipeDef } from '../../data/professions/alchemyPoisonRecipes'
import { handleVoDangLandedSkillHit, stepVoDangRuntimeMechanics, tryExecuteDeclarativeSpecialCast } from './WorldVoDangMechanicsHelper'
import { executeWorldCombatKyNgoEffect, executeWorldCombatScriptedDefeat, type WorldCombatKyNgoEffectSpec } from './WorldCombatScriptedDefeatHelper'
import { buildSatTranVisualSnapshot, consumeWorldCombatSatTranSettlement, createWorldCombatSatTranState, handleSatTranHostileProjectileHit, resetWorldCombatSatTran, startWorldCombatSatTran, stepWorldCombatSatTran } from './WorldCombatSatTranHelper'
import type { SatTranSettlementEvent, SatTranStartInput } from '../ky-ngo/BacMinhSatTranController'

export interface WorldCombatContentCatalog {
  readonly skillsBySlot: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly getSpawnsForZone: (zoneId: ZoneId) => readonly WorldEnemySpawnSpec[]
  readonly getEnemyTemplate: (templateId: string) => EnemyTemplateEntry | undefined
}

export interface WorldCombatRuntimeDeps {
  readonly catalog: WorldCombatContentCatalog; readonly walkabilityPort?: ZoneWalkabilityPort
  readonly random?: () => number; readonly clockSeconds?: () => number
  readonly onTelemetryEvent?: (ev: CombatTelemetryEvent) => void
}

const SLOTS_ORDER: readonly SkillSlotId[] = ['auto', 'special', 'agile', 'ultimate']

export class WorldCombatRuntime {
  readonly eventBus = new EventBus<CombatPipelineEventMap>()
  readonly hitPipeline: CombatHitPipeline; readonly collisionWorld: WorldCollisionWorld
  readonly settlement: WorldCombatSettlement
  readonly m2Bridge = new WorldCombatM2Bridge(); readonly defeatTelemetry = new CombatDefeatTelemetry()
  readonly projectiles = new WorldProjectileSystem(); readonly groundZones = new WorldGroundZoneSystem()
  readonly timedStatuses = new WorldTimedStatusSystem(); readonly comboSystem = new WorldComboSystem()
  readonly vitalTracker = new WorldDirectionalVitalTracker(); readonly baguaTracker = new WorldBaguaAndYinYangTracker(); readonly consumables = new WorldCombatConsumableTracker(); readonly activityBridge = new WorldCombatActivityBridge(); readonly xinfaRuntime = new XinfaPassiveRuntimeV34(); readonly v34Effects = new WorldMartialSkillEffectsV34(); readonly castTracker = new WorldSkillCastTracker(); private readonly langBaStance = createLangBaStanceState(); readonly satTran = createWorldCombatSatTranState()
  private readonly hitResolver: WorldCombatHitResolver; private m2Context: WorldCombatM2Context | null = null
  private activeVitalSpec: SkillPassiveDirectionalVitalSpec | null = null
  private activeZone: WorldZoneDef | null = null; private playerActor: PlayerActorState | null = null
  private lastPlayerFallbackStats: AssembledUnitStats | null = null
  private lastFallbackRealmId: PlayerSlice['realmId'] | null = null
  private lastFallbackStatsTuple: readonly [number, number, number, number, number] | null = null
  private enemies: WorldEnemyActor[] = []; private selectedTargetId: string | null = null; private selectedTargetAutoAcquired = false; private autoHuntWalkEnabled = false; private autoHuntWalkExplicitToggle = false; private lastObservedAutoCombatEnabled = false
  private pendingMultiHitStages: PendingMultiHitStage[] = []
  private periodicTurnAccumSec = 0
  private pendingSilverEarnedRaw = 0; private pendingMaterialDrops: Record<string, number> = {}; private eventSeq = 0; private scriptedDefeatReasonKey: string | null = null
  private pendingVfxEvents: SkillVfxEvent[] = []; private pendingAudioEvents: AudioTriggerEvent[] = []
  private telemetryQueue: CombatTelemetryEvent[] = []

  constructor(private readonly deps: WorldCombatRuntimeDeps) {
    this.hitPipeline = new CombatHitPipeline(this.eventBus, deps.clockSeconds)
    if (deps.random) this.hitPipeline.setRandomSource(deps.random)
    this.collisionWorld = new WorldCollisionWorld(deps.walkabilityPort ?? new WorldMovementSystem())
    this.settlement = new WorldCombatSettlement(this.hitPipeline.vitals)
    this.hitResolver = new WorldCombatHitResolver({
      hitPipeline: this.hitPipeline, settlement: this.settlement,
      timedStatuses: this.timedStatuses, vitalTracker: this.vitalTracker,
      getActiveVitalSpec: () => this.activeVitalSpec, reduceAgileCooldown: (sec) => this.reduceSlotCooldown('agile', sec),
      getExtraIncomingDamageMultiplier: (p) => this.baguaTracker.getIncomingMpDrMultiplier(p),
      onClearTarget: (id) => { this.baguaTracker.clearTarget(id); this.v34Effects.clearTarget(id) },
      onPlayerSkillHitLanded: (ev) => {
        if (this.playerActor) {
          this.playerActor.combatStanceRemainingSec = Math.max(this.playerActor.combatStanceRemainingSec, 6.0)
          this.consumables.onPlayerHitEnemy({ target: ev.target, playerEntity: this.playerActor.combatEntity, timedStatuses: this.timedStatuses, nowMs: ev.nowMs })
        }
        const deferredCast = this.castTracker.consumeDeferredCastOnHit({ castGroupId: ev.castGroupId, nowMs: ev.nowMs })
        if (deferredCast) this.pushTelemetry(deferredCast)
        handleVoDangLandedSkillHit({
          ...ev, tracker: this.baguaTracker, playerActor: this.playerActor, collisionWorld: this.collisionWorld,
          getAttackerStats: () => this.m2Context?.getV3AssembledStats?.() ?? this.lastPlayerFallbackStats,
          hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
          random: deps.random, nextSeq: () => ++this.eventSeq, pushVfx: (v) => this.pushVfx(v),
        })
      },
      collisionWorld: this.collisionWorld, random: deps.random,
      getEnemyTemplate: (id) => deps.catalog.getEnemyTemplate(id), nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      pushTelemetry: (ev) => this.pushTelemetry(ev), getActiveZoneId: () => this.activeZone?.id ?? 'unknown', defeatTelemetry: this.defeatTelemetry,
      getV3AttackerStats: () => this.m2Bridge.getLastLiveAssembledStats() ?? this.m2Context?.getV3AssembledStats?.() ?? null,
      getFallbackAttackerStats: () => this.lastPlayerFallbackStats ?? buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: DEFAULT_FIVE_BASE_STATS }),
      getPxPerMeter: () => this.activeZone?.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER, getActiveZoneTierIndex: () => this.activeZone?.zoneTierIndex ?? 0,
      getV3MainScrollId: () => this.m2Context?.v3MainScrollId ?? null, getV3AutoActivePassiveIds: () => this.m2Context?.xinfaAutoActivePassiveIds ?? [],
      getV3SkillNodeLevel: (skillId) => this.m2Context?.xinfaSkillNodeLevels?.[skillId] ?? 1,
      getV3SpellGroupId: (skillId) => resolveV3MartialSkill(skillId, this.m2Context?.sectRegistry)?.spellGroupId,
      getV3SpellGroupIds: (skillId) => resolveV3MartialSkill(skillId, this.m2Context?.sectRegistry)?.spellGroupIds,
      getV3SkillPianxiang: (skillId) => resolveV3MartialSkill(skillId, this.m2Context?.sectRegistry)?.pianxiangType,
      getV3SkillTier: (skillId) => resolveV3MartialSkill(skillId, this.m2Context?.sectRegistry)?.skillTier,
      xinfaRuntime: this.xinfaRuntime, v34Effects: this.v34Effects,
      onXinfaEnemyKilled: () => applyXinfaKillRewardWorldEffects({ runtime: this.xinfaRuntime, activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds, player: this.playerActor, vitals: this.hitPipeline.vitals, resetAgileCooldown: () => this.reduceSlotCooldown('agile', 999) }),
      onTryQuyTucRevive: (p, es) => tryTriggerQuyTucLethalSave({ runtime: this.xinfaRuntime, player: p, allEnemies: es, activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds, collisionWorld: this.collisionWorld, vitals: this.hitPipeline.vitals, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) }),
      onSilverEarned: (amt) => { this.pendingSilverEarnedRaw += amt }, onMaterialsDropped: (drops) => mergeMaterialDrops(this.pendingMaterialDrops, drops),
      activityBridge: this.activityBridge, onTryAvoidIncomingThreat: (t, gh) => this.tryAvoidIncomingThreat(t, gh),
      m2Hook: createM2CombatResolverHook({
        bridge: this.m2Bridge, getContext: () => this.m2Context, vitals: this.hitPipeline.vitals, hasTargetSeal: () => false, getTargetSealStacks: () => ({}),
        getMinTargetHp: (casterId) => this.timedStatuses.getCasterNonLethalFloorHp(casterId),
        reduceAgileCooldown: (sec) => this.reduceSlotCooldown('agile', sec), reduceSlotCooldown: (slot, sec) => this.reduceSlotCooldown(slot, sec),
        applyDelegatedBonusDamage: (t, dmg, ts) => Boolean(this.activityBridge.getCallbacks()?.onDynamicActorDamaged?.({ tag: t.dynamicTag!, target: t as WorldEnemyActor, rawDamage: dmg, hpDamage: dmg, killerId: this.playerActor?.id ?? 'player', nowMs: ts })),
        applyTargetDebuffs: (tid, d) => { if ((d.healCutFraction ?? 0) > 0) this.timedStatuses.applyHealCut(tid, d.healCutFraction!, 4.0); if ((d.slowFraction ?? 0) > 0) this.timedStatuses.applySlow(tid, d.slowFraction!, 3.0) },
      }),
    })
  }

  setM2Context(context: WorldCombatM2Context | null): void {
    this.m2Context = context
    if (this.playerActor) syncPlayerXinfaStaminaSpec(this.playerActor, context, false)
  }

  getActiveSkillsBySlot(combatSlice: CombatSlice): Readonly<Record<SkillSlotId, CombatSkillDef>> {
    if (!this.m2Context) return this.deps.catalog.skillsBySlot
    const slotOverrides = this.timedStatuses.getActiveSlotOverrides(this.playerActor?.id ?? 'player')
    return this.m2Bridge.resolveEquippedSkills(
      combatSlice,
      this.m2Context.progression,
      this.m2Context.equipment,
      this.m2Context.equipmentSuppressed,
      this.m2Context.sectRegistry,
      this.m2Context.sect,
      slotOverrides,
      this.m2Context.xinfaLoadout,
    )
  }

  isPlayerInCombat(): boolean {
    const p = this.playerActor
    if ((p?.travelDepartureImmunitySec ?? 0) > 0) return false
    if (this.hasActiveCombatEnemies() || this.satTran.controller.isActive()) return true
    if (!p || !p.combatEntity.alive || p.isResting) return false
    return p.combatStanceRemainingSec > 0.001 || p.attackPoseRemainingSec > 0.001 || Boolean(p.activeChannel) || p.hurtFlashRemainingMs > 0
  }

  armTravelDepartureProtection(durationSec = 2.5): void {
    const p = this.playerActor
    if (!p) return
    if (durationSec <= 0) {
      p.travelDepartureImmunitySec = 0
      return
    }
    p.travelDepartureImmunitySec = Math.max(p.travelDepartureImmunitySec ?? 0, durationSec)
    p.iFrameRemainingSec = Math.max(p.iFrameRemainingSec, durationSec)
    p.combatStanceRemainingSec = 0
  }

  isCurrentZoneSafeZone(): boolean { return resolvePlayerSafeRegion(this.activeZone, this.playerActor?.position) }
  getSlotMpCostModifiers(slotId: SkillSlotId, skillId: string): { readonly extraMpReduction: number; readonly talentMpMultiplier: number } {
    const base = resolvePlayerSlotMpCostModifiers({ runtime: this.xinfaRuntime, m2Bridge: this.m2Bridge, m2Context: this.m2Context, slotId, skillId })
    const chainMult = this.v34Effects.peekAgileChainCombo(skillId).mpCostMultiplier
    return chainMult === 1 ? base : { ...base, talentMpMultiplier: Number((base.talentMpMultiplier * chainMult).toFixed(4)) }
  }
  getPlayerCombatEntity(): CombatEntity | null { return this.playerActor?.combatEntity ?? null }
  getPlayerWorldPosition(): WorldPoint | null { return this.playerActor ? { x: this.playerActor.position.x, y: this.playerActor.position.y } : null }
  isPlayerInvulnerable(): boolean { return (this.playerActor?.iFrameRemainingSec ?? 0) > 0 }
  getPlayerSelfNonLethalFloorHp(): number { return this.playerActor ? this.timedStatuses.getCasterSelfNonLethalFloorHp(this.playerActor.id) : 0 }
  tryTriggerPlayerLethalGuard(): boolean {
    if (!this.playerActor) return false
    return tryTriggerQuyTucLethalSave({
      runtime: this.xinfaRuntime, player: this.playerActor, allEnemies: this.enemies,
      activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds, collisionWorld: this.collisionWorld,
      vitals: this.hitPipeline.vitals, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev),
    })
  }
  setActivityCallbacks(callbacks: DynamicEncounterCallbacks | null): void { this.activityBridge.setCallbacks(callbacks) }
  spawnDynamicEncounterWave(specs: readonly DynamicEncounterActorSpec[], nowMs: number): void {
    this.enemies = this.activityBridge.spawnDynamicEncounterWave(this.enemies, specs, this.collisionWorld, this.playerActor?.position ?? null, nowMs)
  }
  clearDynamicEncounterActors(tag?: string): void {
    this.enemies = this.activityBridge.clearDynamicEncounterActors(this.enemies, tag)
    if (this.selectedTargetId && !this.enemies.some((e) => e.id === this.selectedTargetId)) this.selectedTargetId = null
  }
  hasDynamicActorsWithTag(tag: string): boolean { return this.activityBridge.hasDynamicActorsWithTag(this.enemies, tag) }
  startBacMinhSatTran(input: SatTranStartInput): void { startWorldCombatSatTran(this.satTran, input, this.projectiles) }
  consumePendingSatTranSettlement(): SatTranSettlementEvent | null { return consumeWorldCombatSatTranSettlement(this.satTran) }
  pushActivityCallout(labelText: string, element: CombatSkillDef['element'] = 'metal'): void {
    if (!this.playerActor) return
    this.pushVfx(buildCalloutVfxEvent({ seq: ++this.eventSeq, burstKind: 'activity_callout', labelText, position: this.playerActor.position, element }))
  }

  useAlchemyConsumable(recipe: AlchemyPoisonRecipeDef, originHealBonusPct: number, nowMs: number): CombatConsumableUseResult {
    return this.consumables.useConsumable({ recipe, player: this.playerActor, enemies: this.enemies, selectedTargetId: this.selectedTargetId, hitPipeline: this.hitPipeline, timedStatuses: this.timedStatuses, originHealBonusPct, pxPerMeter: this.activeZone?.pxPerMeter, nowMs })
  }

  resetZoneRuntime(zone: WorldZoneDef, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): void {
    this.activeZone = zone; this.collisionWorld.rebuildZone(zone, worldSlice.storyFlags)
    this.lastPlayerFallbackStats = buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: playerSlice.baseStats })
    this.hitPipeline.resetRuntime(); this.settlement.resetAll(); this.m2Bridge.reset(); this.hitResolver.resetXinfaCombatEffects()
    this.projectiles.reset(); this.groundZones.reset(); this.timedStatuses.reset(); this.comboSystem.reset()
    this.vitalTracker.reset(); this.baguaTracker.reset(); this.consumables.reset(); this.v34Effects.reset(); this.castTracker.reset(); this.activityBridge.resetTransientHazards(); resetWorldCombatSatTran(this.satTran, this.projectiles); this.activeVitalSpec = null; this.defeatTelemetry.resetEncounter()
    this.pendingMultiHitStages = []; this.enemies = []; this.selectedTargetId = null; this.selectedTargetAutoAcquired = false
    combatSlice.autoCombatEnabled = false
    this.autoHuntWalkEnabled = false; this.autoHuntWalkExplicitToggle = false; this.lastObservedAutoCombatEnabled = false
    this.periodicTurnAccumSec = 0
    this.pendingSilverEarnedRaw = 0; this.pendingMaterialDrops = {}; this.pendingVfxEvents = []; this.pendingAudioEvents = []; this.telemetryQueue = []; this.scriptedDefeatReasonKey = null
    const entity = createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hiệp Khách', type: 'player',
      baseStats: playerSlice.baseStats, zoneTierIndex: zone.zoneTierIndex, realmIndex: getRealmTierIndex(playerSlice.realmId),
    })
    syncInitialBootPlayerStats({ entity, zoneTierIndex: zone.zoneTierIndex, playerSlice, combatSlice, m2Context: this.m2Context, m2Bridge: this.m2Bridge, hitPipeline: this.hitPipeline, nowMs })
    this.playerActor = buildRestoredPlayerActorState({ entity, combatSlice, worldSlice, zone, vitals: this.hitPipeline.vitals, isBlocked: (x, y) => this.collisionWorld.isPointBlocked(x, y, 14) })
    deactivateLangBaStance(this.langBaStance, this.playerActor)
    syncPlayerXinfaStaminaSpec(this.playerActor, this.m2Context, true)
    this.syncSpawns(zone, worldSlice, nowMs)
    const bootKit = this.refreshKitPassivesAndCharges(this.playerActor, combatSlice, true)
    applyPassiveWardAuraCeilingAndInit(this.playerActor, this.hitPipeline.vitals, bootKit.passiveWardSpec, combatSlice.equippedCombatKitId)
    this.syncActiveVitals(this.playerActor)
  }

  dispatchCommand(cmd: CombatCommand, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): void {
    const player = this.playerActor
    if (!player) return
    if (applyLocomotionOrRestCommand(player, cmd, this.isCurrentZoneSafeZone())) {
      const cancelsAction = (cmd.kind === 'move_direction' && Math.hypot(cmd.dx, cmd.dy) > 0.01) || cmd.kind === 'move_to' || (cmd.kind === 'toggle_rest' && player.isResting)
      if (cmd.kind === 'toggle_rest' && player.isResting) { cancelPlayerChannel(player, this.timedStatuses); resetPlayerAerialState(player); deactivateLangBaStance(this.langBaStance, player) }
      if (cancelsAction) this.cancelInterruptibleLocomotionCombatState(player)
      return
    }
    if (cmd.kind === 'select_target') { this.selectedTargetAutoAcquired = false; this.setSelectedTargetWithComboSync(cmd.actorId, player); this.refreshKitPassivesAndCharges(player, combatSlice, false); this.syncActiveVitals(player); return }
    if (cmd.kind === 'cast_skill') { this.tryCastPlayerSkill(cmd.slotId, cmd.aimPoint ?? null, playerSlice, worldSlice, combatSlice, nowMs, cmd.steerDirection ?? null); return }
    this.dispatchUtilityCommand(cmd, player, worldSlice, combatSlice, nowMs)
  }

  private dispatchUtilityCommand(cmd: CombatCommand, player: PlayerActorState, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): void {
    if (cmd.kind === 'toggle_auto_combat') {
      combatSlice.autoCombatEnabled = cmd.enabled; combatSlice.autoCombatModeV2 = true; this.autoHuntWalkEnabled = cmd.enabled; this.autoHuntWalkExplicitToggle = cmd.enabled
      if (!cmd.enabled && this.selectedTargetAutoAcquired) { this.selectedTargetId = null; this.selectedTargetAutoAcquired = false }
    } else if (cmd.kind === 'toggle_auto_attack') {
      combatSlice.autoCombatModeV2 = true
      combatSlice.autoCastBySlot = { ...(combatSlice.autoCastBySlot ?? { special: true, agile: false, ultimate: true }), auto: cmd.enabled }
      if (!cmd.enabled && this.selectedTargetAutoAcquired) { this.selectedTargetId = null; this.selectedTargetAutoAcquired = false }
    } else if (cmd.kind === 'set_mount_ride') { player.mountRideEnabled = cmd.enabled }
    else if (cmd.kind === 'interact_relay') {
      const relayRes = interactZoneRelayStation({ zone: this.activeZone, player, worldSlice, relayId: cmd.relayId })
      if (relayRes.unlocked && relayRes.position) this.pushAudio('uise_common_reward01', 'ui', 'play_sfx', nowMs, relayRes.position)
    } else if (cmd.kind === 'respawn_player') { this.respawnPlayer(worldSlice, combatSlice, nowMs) }
  }

  private syncFallbackStatsIfNeeded(playerSlice: PlayerSlice): void {
    if (this.m2Context?.getV3AssembledStats) return
    const b = playerSlice.baseStats; const p = this.lastFallbackStatsTuple
    if (this.lastFallbackRealmId === playerSlice.realmId && p && p[0] === b.strength && p[1] === b.dexterity && p[2] === b.intelligence && p[3] === b.attunement && p[4] === b.vitality) return
    this.lastFallbackRealmId = playerSlice.realmId; this.lastFallbackStatsTuple = [b.strength, b.dexterity, b.intelligence, b.attunement, b.vitality]
    this.lastPlayerFallbackStats = buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: b })
  }

  tick(dtSeconds: number, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number): { readonly combatExpGained: number; readonly silverEarnedRaw: number; readonly materialDrops?: Readonly<Record<string, number>> } {
    const zone = this.activeZone; const player = this.playerActor
    if (!zone || !player || dtSeconds <= 0) return { combatExpGained: 0, silverEarnedRaw: 0 }
    const wasAliveBeforeTick = player.combatEntity.alive && player.combatEntity.currentHp > 0
    this.syncFallbackStatsIfNeeded(playerSlice)
    const expBefore = playerSlice.combatExp
    const preKit = this.refreshKitPassivesAndCharges(player, combatSlice, false)
    if (shouldCancelIncompatibleMidCast(player, combatSlice, this.m2Context, player.activeChannel?.skill ?? null, this.pendingMultiHitStages)) this.forceCancelActiveMotion(player)
    syncPlayerStatsAndTickM2({
      dtSeconds, zone, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, playerSlice, worldSlice, combatSlice,
      m2Context: this.m2Context, m2Bridge: this.m2Bridge, timedStatuses: this.timedStatuses, hitPipeline: this.hitPipeline,
      hitResolver: this.hitResolver, passiveWardSpec: preKit.passiveWardSpec,
      extraLiveModifiers: [...buildXinfaLiveStatModifiersForPlayer({ runtime: this.xinfaRuntime, player, m2Context: this.m2Context }), ...this.v34Effects.getActiveLiveStatModifiers()],
      nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), nowMs,
    })
    if (player.isResting && !this.isCurrentZoneSafeZone()) player.isResting = false
    player.agileSpeedBoostActive = this.timedStatuses.getCasterBuffRemainingSec(player.id, 'skill_spd_skill_gh_kim_nhan_cong') > 0
    this.syncSpawns(zone, worldSlice, nowMs); this.syncActiveVitals(player); syncPlayerSkillCharges(player, preKit.activeSkills)
    const keepActiveClipThisTick = this.pendingMultiHitStages.some((item) => !item.isPulseTick && !item.isContactStrike && !item.stage.stageId.endsWith('_sec_proj') && Boolean(item.stage.preserveActiveAnimClip) && item.stage.animClipOverride === player.activeAnimClip && item.remainingDelaySec <= dtSeconds + 1e-4)
    const inCombatNow = this.isPlayerInCombat()
    const oocHpRegenMult = !inCombatNow && hasCoBanOutOfCombatRegenX2(this.m2Context?.xinfaAutoActivePassiveIds) ? 2 : 1
    tickPlayerTimersAndRegen(player, this.hitPipeline.vitals, dtSeconds, SLOTS_ORDER, preKit.passiveWardSpec, keepActiveClipThisTick, oocHpRegenMult, inCombatNow); this.comboSystem.tick(dtSeconds); this.consumables.tick(dtSeconds, player, this.hitPipeline)
    stepPlayerAerialState(player, dtSeconds, () => ++this.eventSeq, (ev) => this.pushVfx(ev))
    stepLangBaStance({ state: this.langBaStance, player, equippedAgileSkillId: preKit.activeSkills.agile.skillId, equippedAgileSkillLevel: this.m2Context?.xinfaSkillNodeLevels?.[preKit.activeSkills.agile.skillId] ?? 1, mainHeartScrollId: this.m2Context?.v3MainScrollId, previewMainHeartScrollId: this.m2Context?.previewMainHeartScrollId, vitals: this.hitPipeline.vitals, dtSeconds })
    this.v34Effects.step({ dtSeconds, player, projectiles: this.projectiles, vitals: this.hitPipeline.vitals, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), zonePxPerMeter: zone.pxPerMeter })
    applyXinfaStepWorldEffects({
      runtime: this.xinfaRuntime, dtSeconds, inCombat: inCombatNow, player, enemies: this.enemies,
      activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds, vitals: this.hitPipeline.vitals,
      resetAgileCooldown: () => this.reduceSlotCooldown('agile', 999),
      applyDamageToEnemy: (t, dmg, floorHp) => {
        this.hitResolver.applyRoutedAuxDamageToEnemy({
          playerId: player.id, target: t, allEnemies: this.enemies, damage: dmg, reason: 'dot', minTargetHp: floorHp,
          playerSlice, worldSlice, nowMs, killElement: 'wood',
        })
      },
      onEnemyDamaged: (t) => this.hitResolver.settleEnemyDefeatIfDead(player.id, t, this.enemies, playerSlice, worldSlice, nowMs, 'wood'),
    })
    stepVoDangRuntimeMechanics({
      dtSeconds, tracker: this.baguaTracker, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
      playerSlice, worldSlice, nowMs,
      getAttackerStats: () => this.m2Context?.getV3AssembledStats?.() ?? this.lastPlayerFallbackStats,
      random: this.deps.random, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev),
      executeChainedStage: (sk, st, aim, cg, off) => { this.executeSkillStage(player, sk, st, aim, cg, playerSlice, worldSlice, combatSlice, nowMs, { animStartOffsetSec: off, comboEntryMode: 'chained', attackPoseDurationSec: Math.max(0.2, st.animFrames / Math.max(1, st.animFps) - off) }) },
      onTauntedDummyStrike: (dummy) => this.hitResolver.resolveEnemyStrike({ enemy: dummy, allEnemies: this.enemies, player, playerSlice, worldSlice, nowMs }),
    })
    stepWorldCombatSatTran({ state: this.satTran, dtSeconds, currentZoneId: zone.id, zonePxPerMeter: zone.pxPerMeter, player, vitals: this.hitPipeline.vitals, projectiles: this.projectiles, combatSlice, nowMs, tryAvoidIncomingThreat: (t, gh) => this.tryAvoidIncomingThreat(t, gh), triggerScriptedDefeat: (src, rk, ts, cs) => this.triggerScriptedDefeat(src, rk, ts, cs), nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt) })
    this.pendingMultiHitStages = stepActiveWorldCombatEffects({
      dtSeconds, player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, pendingMultiHitStages: this.pendingMultiHitStages,
      projectiles: this.projectiles, groundZones: this.groundZones, timedStatuses: this.timedStatuses, baguaTracker: this.baguaTracker,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, hasActiveCombatEnemies: this.hasActiveCombatEnemies(),
      playerSlice, worldSlice, nowMs, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      executeStage: (p, sk, st, aim, cg, ps, ws, t, pushPending) => this.executeSkillStage(p, sk, st, aim, cg, ps, ws, combatSlice, t, undefined, pushPending),
      onSpecialHostileProjectileHit: (proj) => handleSatTranHostileProjectileHit({ state: this.satTran, proj, player, projectiles: this.projectiles, combatSlice, nowMs, tryAvoidIncomingThreat: (t, gh) => this.tryAvoidIncomingThreat(t, gh), triggerScriptedDefeat: (src, rk, ts, cs) => this.triggerScriptedDefeat(src, rk, ts, cs), nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt) }),
      hasLearnedSkill: (id) => Boolean(this.m2Context?.xinfaLearnedSkillIds?.includes(id) || (this.m2Context?.xinfaSkillNodeLevels?.[id] ?? 0) > 0), resolveSkillDef: (id) => resolveV3MartialSkill(id, this.m2Context?.sectRegistry)?.combatSkillDef ?? null,
      onContinuousChannelCastCycle: (sk) => this.pushTelemetry({ type: 'skill_cast', timestampMs: nowMs, actorId: player.id, skillId: sk.skillId, slotId: sk.slotId, element: sk.element, inCombat: true }),
    })
    this.baguaTracker.syncBarrageSwordRecovery(player.attackPoseRemainingSec, this.pendingMultiHitStages.some((p) => p.castGroupId === this.baguaTracker.barrageCastGroupId))
    this.stepAutoCombatAndLocomotion(player, zone, preKit.activeSkills, preKit.lockedSlots, playerSlice, worldSlice, combatSlice, dtSeconds, nowMs)
    this.stepEnemyAi(player, playerSlice, worldSlice, dtSeconds, nowMs)
    if (player.hurtFlashRemainingMs > 0) player.combatStanceRemainingSec = Math.max(player.combatStanceRemainingSec, 6.0)
    this.stepPeriodicCombatTurnIfActive(dtSeconds, player, playerSlice, worldSlice, nowMs, zone)
    this.groundZones.enforceTrappedEnemies(this.enemies, this.collisionWorld)
    this.syncActiveVitals(player)
    stepPlayerFacingLock(player, this.enemies, worldSlice, dtSeconds)
    applyCombatTargetFacingAndBackpedal({ player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, inCombat: this.isPlayerInCombat(), worldSlice })
    if (!player.combatEntity.alive) {
      if (wasAliveBeforeTick && !this.pendingAudioEvents.some((e) => e.id === 'collapse')) this.pushAudio('collapse', 'combat', 'play_sfx', nowMs, player.position)
      player.combatStanceRemainingSec = 0; this.forceCancelActiveMotion(player); resetPlayerAerialState(player); deactivateLangBaStance(this.langBaStance, player)
    }
    combatSlice.lastHpRatio = player.combatEntity.maxHp > 0 ? player.combatEntity.currentHp / player.combatEntity.maxHp : 1
    combatSlice.lastMpRatio = player.combatEntity.maxMp > 0 ? player.combatEntity.currentMp / player.combatEntity.maxMp : 1
    const silverEarnedRaw = this.pendingSilverEarnedRaw; this.pendingSilverEarnedRaw = 0
    const materialDrops = this.pendingMaterialDrops; this.pendingMaterialDrops = {}
    return { combatExpGained: Math.max(0, playerSlice.combatExp - expBefore), silverEarnedRaw, materialDrops }
  }

  private isAutoAttackSlotOn(combatSlice: CombatSlice): boolean {
    return combatSlice.autoCombatModeV2 === true ? combatSlice.autoCastBySlot?.auto !== false : Boolean(combatSlice.autoCombatEnabled && combatSlice.autoCastBySlot?.auto !== false)
  }

  private resolveNextStageForSkill(sk: CombatSkillDef) {
    const stageIdx = (sk.comboExecutionMode === 'multi_hit_sequence' && sk.stages.length > 1 ? 0 : this.comboSystem.getStageIndex(sk.skillId)) % Math.max(1, sk.stages.length)
    const stage = sk.stages[stageIdx]
    return stage ? resolveEffectiveV34CastStage(sk, stage, this.m2Context?.xinfaSkillNodeLevels?.[sk.skillId] ?? 1) : undefined
  }
  private canStartProximityAuto(player: PlayerActorState, skill: CombatSkillDef, lockedSlots: ReadonlySet<SkillSlotId>, autoCastOn: boolean): boolean {
    return autoCastOn && !player.isResting && player.combatEntity.alive && canStartPlayerSkillCast(player, skill, 'auto') && player.battleStamina >= player.autoAttackStaminaCost && !lockedSlots.has('auto')
  }
  private stepAutoCombatAndLocomotion(player: PlayerActorState, zone: WorldZoneDef, activeSkills: Readonly<Record<SkillSlotId, CombatSkillDef>>, lockedSlots: ReadonlySet<SkillSlotId>, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, dtSeconds: number, nowMs: number): void {
    const resolveNextStage = (sk: CombatSkillDef) => this.resolveNextStageForSkill(sk)
    const hasManualMoveInput = Math.hypot(player.moveDirX, player.moveDirY) > 0.01 || Boolean(player.autoWalkTarget)
    const activeEnemies = this.hasActiveCombatEnemies()
    if (!activeEnemies && !this.selectedTargetId && hasManualMoveInput && player.attackPoseRemainingSec <= 0.001 && !player.activeChannel) player.combatStanceRemainingSec = 0
    const autoCastOn = this.isAutoAttackSlotOn(combatSlice)
    const preInCombat = activeEnemies || (this.canStartProximityAuto(player, activeSkills.auto, lockedSlots, autoCastOn) && hasProximityAutoCombatTarget(player, this.enemies, this.selectedTargetId, this.selectedTargetAutoAcquired, activeSkills.auto, resolveNextStage(activeSkills.auto), zone.pxPerMeter))
    const oocMoveSpeed = this.m2Bridge.getLastLiveAssembledStats()?.outOfCombatMoveSpeed ?? this.m2Context?.getV3AssembledStats?.()?.outOfCombatMoveSpeed ?? 0
    stepPlayerManualLocomotion(player, worldSlice, this.collisionWorld, dtSeconds, oocMoveSpeed, preInCombat)
    if (player.isMoving) this.cancelInterruptibleLocomotionCombatState(player)
    const effectiveAutoHuntWalk = this.syncAutoHuntWalkFlag(combatSlice.autoCombatEnabled)
    if (!player.isResting && player.combatEntity.alive && (combatSlice.autoCombatEnabled || autoCastOn)) {
      stepPlayerAutoCombat({
        player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, selectedTargetAutoAcquired: this.selectedTargetAutoAcquired, autoSkill: activeSkills.auto,
        playerSlice, worldSlice, combatSlice, collisionWorld: this.collisionWorld, dtSeconds, pxPerMeter: zone.pxPerMeter, hasActiveCombatEnemies: activeEnemies, hasManualMoveInput, autoHuntWalkEnabled: effectiveAutoHuntWalk,
        setSelectedTargetId: (id) => { this.selectedTargetAutoAcquired = true; this.setSelectedTargetWithComboSync(id, player) },
        onAutoCastTargetEngaged: (id) => this.engageAutoCastTarget(id), resolveNextStage,
        activeSkillsBySlot: activeSkills, equippedWeapon: resolveEquippedWeaponQualification(this.m2Context?.equipment, Boolean(this.m2Context?.equipmentSuppressed)),
        lockedSlots, tryCastSkill: (slotId, aim) => this.tryCastPlayerSkill(slotId, aim, playerSlice, worldSlice, combatSlice, nowMs, null, true),
      })
    }
    this.pruneAutoAcquiredTarget(player, autoCastOn, combatSlice.autoCombatEnabled, activeEnemies)
  }
  private engageAutoCastTarget(id: string): void { if (!this.selectedTargetId || this.selectedTargetAutoAcquired) { this.selectedTargetAutoAcquired = true; this.selectedTargetId = id } }
  private pruneAutoAcquiredTarget(player: PlayerActorState, autoCastOn: boolean, autoHuntOn: boolean, activeEnemies: boolean): void {
    if (this.selectedTargetAutoAcquired && ((!autoCastOn && !autoHuntOn) || shouldPruneAutoAcquiredTarget(player, this.enemies, this.selectedTargetId, activeEnemies))) { this.selectedTargetId = null; this.selectedTargetAutoAcquired = false }
  }
  private syncAutoHuntWalkFlag(enabled: boolean): boolean {
    if (!enabled) { this.autoHuntWalkEnabled = false; this.autoHuntWalkExplicitToggle = false }
    else if (!this.lastObservedAutoCombatEnabled) { this.autoHuntWalkEnabled = true; this.autoHuntWalkExplicitToggle = true }
    this.lastObservedAutoCombatEnabled = enabled
    return enabled && this.autoHuntWalkEnabled && (!this.isCurrentZoneSafeZone() || this.autoHuntWalkExplicitToggle)
  }
  private stepPeriodicCombatTurnIfActive(dtSeconds: number, player: PlayerActorState, playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number, zone: WorldZoneDef): void {
    if (!player.combatEntity.alive) { this.periodicTurnAccumSec = 0; return }
    const inCombatNow = this.isPlayerInCombat()
    this.periodicTurnAccumSec = stepWorldPeriodicTurnEffects({
      phaseAccumSec: this.periodicTurnAccumSec, dtSeconds, playerActor: player, enemies: this.enemies, zoneTierIndex: zone.zoneTierIndex, vitals: this.hitPipeline.vitals, inCombat: inCombatNow,
      playerAssembled: this.m2Bridge.getLastLiveAssembledStats() ?? this.m2Context?.getV3AssembledStats?.() ?? this.lastPlayerFallbackStats,
      activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds,
      applyDamageToEnemy: (target, dmg, floorHp) => this.hitResolver.applyRoutedAuxDamageToEnemy({ playerId: player.id, target, allEnemies: this.enemies, damage: dmg, reason: 'dot', minTargetHp: floorHp, playerSlice, worldSlice, nowMs, killElement: 'wood' }),
      onEnemyPoisonDamaged: (target) => this.hitResolver.settleEnemyDefeatIfDead(player.id, target, this.enemies, playerSlice, worldSlice, nowMs, 'wood'),
    })
  }
  private refreshKitPassivesAndCharges(player: PlayerActorState, combatSlice: CombatSlice, resetFull: boolean): { readonly activeSkills: Readonly<Record<SkillSlotId, CombatSkillDef>>; readonly lockedSlots: ReadonlySet<SkillSlotId>; readonly passiveWardSpec: SkillPassiveWardAuraSpec | null } {
    const activeSkills = this.getActiveSkillsBySlot(combatSlice), lockedSlots = getLockedSlotsForActiveKit(combatSlice, this.m2Context)
    this.activeVitalSpec = findActivePassiveDirectionalVitalSpec(activeSkills, lockedSlots)
    this.baguaTracker.syncPassiveSpecs(activeSkills, lockedSlots)
    syncPlayerSkillCharges(player, activeSkills, resetFull)
    return { activeSkills, lockedSlots, passiveWardSpec: findActivePassiveWardAuraSpec(activeSkills, lockedSlots) }
  }
  private syncActiveVitals(player: PlayerActorState): void {
    this.vitalTracker.syncActiveVitals({ spec: this.activeVitalSpec, playerPos: player.position, playerAlive: player.combatEntity.alive, enemies: this.enemies, selectedTargetId: this.selectedTargetId })
  }
  private hasActiveCombatEnemies(): boolean { return this.enemies.some((e) => e.actorState === 'chase' || e.actorState === 'windup' || e.actorState === 'attack') }
  private cancelInterruptibleLocomotionCombatState(player: PlayerActorState): void {
    if (player.activeChannel || (player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) || player.uninterruptibleAnimRemainingSec > 0.001 || player.attackCommitRemainingSec > 0.001) return
    const hasCombatEngagement = this.hasActiveCombatEnemies() || Boolean(this.selectedTargetId) || player.combatStanceRemainingSec > 1.55
    if (!hasCombatEngagement) this.pendingMultiHitStages = this.pendingMultiHitStages.filter((p) => !(p.isContactStrike && !p.isAutoCast && p.skill.comboExecutionMode !== 'multi_hit_sequence' && p.stage.vortexPullSpec?.anchorMode !== 'impact_point'))
    if (!this.hasActiveCombatEnemies() && !this.selectedTargetId && player.combatStanceRemainingSec <= 1.55) player.combatStanceRemainingSec = 0
  }

  private setSelectedTargetWithComboSync(nextId: string | null, player: PlayerActorState): void {
    if (nextId !== this.selectedTargetId) {
      const playingChannel =
        player.uninterruptibleAnimRemainingSec > 0.001 || this.baguaTracker.hasPendingMpScaledStages() ||
        this.pendingMultiHitStages.some((p) => !p.isContactStrike && p.stage.animClipOverride === player.activeAnimClip)
      if (this.comboSystem.onTargetChanged(nextId, player, playingChannel) && !playingChannel) {
        this.pendingMultiHitStages = this.pendingMultiHitStages.filter((p) => !(p.isContactStrike && p.skill.comboExecutionMode !== 'multi_hit_sequence' && p.stage.vortexPullSpec?.anchorMode !== 'impact_point'))
      }
    }
    if (nextId === null && !this.hasActiveCombatEnemies()) player.combatStanceRemainingSec = 0
    this.selectedTargetId = nextId
  }

  getLastDefeatTelemetryReport(): DefeatTelemetryReport | null { return this.defeatTelemetry.getLastDefeatReport() }
  dismissDefeatTelemetryReport(): void { this.defeatTelemetry.dismissLastDefeatReport() }
  consumeTelemetryEvents(): CombatTelemetryEvent[] { const out = this.telemetryQueue; this.telemetryQueue = []; return out }

  buildDetachedSnapshot(
    playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice,
    tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number }, nowMs: number, includeFrameEvents: boolean,
    islandActivityClipOverride?: string | null,
  ): WorldCombatStateSnapshot {
    const pid = this.playerActor?.id ?? 'player'
    return buildDetachedWorldCombatSnapshot({
      zone: this.activeZone, player: this.playerActor, enemies: this.enemies,
      selectedTargetId: this.selectedTargetId, skillsBySlot: this.getActiveSkillsBySlot(combatSlice), getSeals: () => [],
      getDebuffs: (actorId) => mergeEnemyDebuffVisuals(this.timedStatuses.getTargetDebuffVisuals(actorId), this.vitalTracker.getDebuffVisualById(actorId, this.enemies), this.baguaTracker.getYinYangDebuffVisual(actorId, this.enemies), this.baguaTracker.getTargetBaguaDebuffVisual(actorId, this.enemies), this.v34Effects.getTargetStackDebuffVisuals(actorId)),
      playerSlice, worldSlice, combatSlice, tickerSnap, nowMs, eventSeq: this.eventSeq,
      vfxEvents: includeFrameEvents ? this.pendingVfxEvents.splice(0) : [], audioEvents: includeFrameEvents ? this.pendingAudioEvents.splice(0) : [],
      activeProjectiles: this.projectiles.getVisualStates(), activeGroundZones: this.groundZones.getVisualStates(),
      equippedWeaponType: resolveEquippedWeaponQualification(this.m2Context?.equipment, Boolean(this.m2Context?.equipmentSuppressed)),
      lockedSlots: getLockedSlotsForActiveKit(combatSlice, this.m2Context),
      resolveEffectiveMpCost: (slotId, skill) => resolvePlayerSlotEffectiveMpCost({ runtime: this.xinfaRuntime, m2Bridge: this.m2Bridge, m2Context: this.m2Context, slotId, skill, extraMpMultiplier: this.v34Effects.peekAgileChainCombo(skill.skillId).mpCostMultiplier }),
      stanceVisualMode: resolveActiveKitStanceVisualMode(combatSlice, this.m2Context),
      barrageFloatingSwordCount: this.baguaTracker.getBarrageSwordOverride(), activeBodyAuraOverride: this.baguaTracker.getActiveBodyAuraKind(),
      passiveGroundAuraKind: this.baguaTracker.getPassiveGroundAuraKind(), baguaLitMask: this.baguaTracker.getBaguaLitMask(), islandActivityClipOverride,
      mountTier: this.m2Context?.equipment.mountState?.tier ?? 0,
      heartMethodAura: buildRuntimeHeartMethodAuraState(this.m2Context?.v3MainScrollId, this.xinfaRuntime.getAuraSignals(), this.playerActor?.combatEntity, this.hasActiveCombatEnemies(), Boolean(this.playerActor?.isResting)),
      activeTransformVisual: this.timedStatuses.getActiveTransformVisual(pid), scriptedDefeatReasonKey: this.scriptedDefeatReasonKey ?? undefined,
      bacMinhSatTran: buildSatTranVisualSnapshot(this.satTran),
      agileActiveMeta: { kimNhanSpeedRem: this.timedStatuses.getCasterBuffRemainingSec(pid, 'skill_spd_skill_gh_kim_nhan_cong'), externalWardRem: this.v34Effects.getExternalWardRemainingSec(), theVanChainRem: this.v34Effects.getAgileChainRemainingSec('the_van_dap_khong') },
      outOfCombatMoveSpeed: this.m2Bridge.getLastLiveAssembledStats()?.outOfCombatMoveSpeed ?? this.m2Context?.getV3AssembledStats?.()?.outOfCombatMoveSpeed ?? 0,
    })
  }

  private forceCancelActiveMotion(player: PlayerActorState, steerDirection?: { readonly dx: number; readonly dy: number } | null): void {
    cancelPlayerChannel(player, this.timedStatuses); player.activeMobileLoop = null; this.baguaTracker.cancelActiveMotion(player); this.pendingMultiHitStages = []; clearPlayerFacingLock(player)
    player.pendingReturnOrigin = null; player.castOriginAnchor = null; player.restStandUpHoldRemainingSec = 0; player.uninterruptibleAnimRemainingSec = 0; player.attackCommitRemainingSec = 0
    player.attackPoseRemainingSec = 0; player.activeAnimClip = null; player.activeAnimStartOffsetSec = 0; player.activeAnimTimeScale = 1; player.comboEntryMode = null
    if (steerDirection && Math.hypot(steerDirection.dx, steerDirection.dy) > 0.01) {
      player.moveDirX = steerDirection.dx; player.moveDirY = steerDirection.dy
    }
  }

  private tryAvoidIncomingThreat(threat: IncomingThreatGeometry, isGroundHazard: boolean): boolean {
    const player = this.playerActor
    if (!player || !player.combatEntity.alive) return false
    if (isGroundHazard && isPlayerImmuneToGroundHazard(player)) return true
    const prevX = player.position.x
    const prevY = player.position.y
    const dodged = tryAutoDodgeIncomingThreat({
      state: this.langBaStance, player, mainHeartScrollId: this.m2Context?.v3MainScrollId, previewMainHeartScrollId: this.m2Context?.previewMainHeartScrollId, threat, collisionWorld: this.collisionWorld, zonePxPerMeter: this.activeZone?.pxPerMeter,
      vitals: this.hitPipeline.vitals, nextEventSeq: () => ++this.eventSeq, pushVfxEvent: (ev) => this.pushVfx(ev),
      onDodged: () => applyXinfaDodgeOrParryWorldEffects({ runtime: this.xinfaRuntime, kind: 'dodge', activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds ?? [], player, vitals: this.hitPipeline.vitals }),
    })
    if (dodged) this.keepPlayerInsideSatTranArena(player, prevX, prevY)
    return dodged
  }

  // Inside the Bac Minh Sat Tran ring a Lang Ba sidestep must not move the player: the ring would
  // either settle the trial as 'fled' (left_arena) or park them on the edge for the next detonation.
  // The dodge still counts and still refunds MP; only the positional shift is suppressed.
  private keepPlayerInsideSatTranArena(player: PlayerActorState, prevX: number, prevY: number): void {
    if (!this.satTran.controller.isActive()) return
    player.position.x = prevX
    player.position.y = prevY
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
    const activePassiveIds = this.m2Context?.xinfaAutoActivePassiveIds
    const liveAssembled = this.m2Bridge.getLastLiveAssembledStats() ?? this.m2Context?.getV3AssembledStats?.()
    const isPoisonImmune = Boolean(liveAssembled?.pianxiangResonance.poisonImmune || liveAssembled?.debuffImmune)
    const onEnemyDamaged = (e: WorldEnemyActor) => this.hitResolver.settleEnemyDefeatIfDead(player.id, e, this.enemies, playerSlice, worldSlice, nowMs)
    const applyAuxDamageToEnemy = (e: WorldEnemyActor, dmg: number, floorHp: number) => {
      this.hitResolver.applyRoutedAuxDamageToEnemy({
        playerId: player.id, target: e, allEnemies: this.enemies, damage: dmg, reason: 'damage', minTargetHp: floorHp,
        playerSlice, worldSlice, nowMs,
      })
    }
    const onPlayerDefeated = (attacker?: WorldEnemyActor) => {
      const killer = attacker ?? this.enemies.find((e) => e.actorState !== 'dead' && e.combatEntity.alive)
      if (killer) this.activityBridge.getCallbacks()?.onPlayerDefeatedInActivity?.({ attacker: killer, nowMs })
    }
    const tryGuard = (p: PlayerActorState) => tryTriggerQuyTucLethalSave({ runtime: this.xinfaRuntime, player: p, allEnemies: this.enemies, activePassiveIds, collisionWorld: this.collisionWorld, vitals: this.hitPipeline.vitals, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) })
    const sharedAi = {
      dtSeconds, nowMs, player, enemies: this.enemies, worldSlice, vitals: this.hitPipeline.vitals, timedStatuses: this.timedStatuses,
      defeatTelemetry: this.defeatTelemetry, nextSeq: () => ++this.eventSeq, pushVfx: (ev: SkillVfxEvent) => this.pushVfx(ev),
      tryTriggerLethalGuard: (p: { readonly id: string }) => tryGuard(p as PlayerActorState), xinfaRuntime: this.xinfaRuntime, activePassiveIds,
      isPoisonImmune, applyDamageToEnemy: applyAuxDamageToEnemy, onEnemyDamaged, onPlayerDefeated,
      onTryAvoidIncomingThreat: (t: IncomingThreatGeometry, gh: boolean) => this.tryAvoidIncomingThreat(t, gh),
    }
    stepWorldEnemyAiWithHooks({
      ...sharedAi, zone: this.activeZone, collisionWorld: this.collisionWorld, projectiles: this.projectiles, groundZones: this.groundZones, playerSlice,
      pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      onClearEnemyCombatState: (enemy) => { this.timedStatuses.clearOutOfCombatDebuffs(enemy, this.hitPipeline.vitals); this.vitalTracker.clearTarget(enemy.id); this.baguaTracker.clearTarget(enemy.id); this.v34Effects.clearTarget(enemy.id) },
      onResolveEnemyStrike: (ev) => this.hitResolver.resolveEnemyStrike(ev), onSpawnHostileGroundZone: (ev) => this.activityBridge.registerHostileGroundZone(ev),
    })
    this.activityBridge.tickHostileGroundZones({ ...sharedAi, zonePxPerMeter: this.activeZone?.pxPerMeter })
  }

  private enqueueFollowupStages(
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, isMultiHit: boolean,
    castGroupId: string, aimPoint: WorldPoint | null, sealTarget: WorldEnemyActor | null, worldSlice: WorldSlice,
    animTimeScale: number, preCastMpRatio?: number,
  ): void {
    if (stage.channelSpec) {
      startPlayerChannel({ player, skill, stage, finisherStage: isMultiHit ? (skill.stages[1] ?? null) : null, castGroupId, aimPoint, timedStatuses: this.timedStatuses })
      return
    }
    engagePlayerFacingLock({ player, skill, stage, target: sealTarget, aimPoint, worldSlice })
    const barrageCtx = stage.sectGaugeBarrageSpec || stage.skyConstellationBarrageSpec ? { player, enemies: this.enemies, lockedTarget: sealTarget, gauge: this.m2Bridge.getActiveSectCombatGauge(this.m2Context), preCastMpRatio, zonePxPerMeter: this.activeZone?.pxPerMeter, random: this.deps.random, nextSeq: () => ++this.eventSeq, pushVfx: (ev: SkillVfxEvent) => this.pushVfx(ev) } : undefined
    const lockStageImpact = stage.vortexPullSpec?.anchorMode === 'impact_point' || Boolean(stage.repeatHitSpec?.lockImpactPoint)
    const trailing = buildTrailingMultiHitStages(skill, stage, lockStageImpact ? (player.lastVortexImpactPoint ?? aimPoint) : aimPoint, castGroupId, 1, player.aimAngleRad, player.activeAnimStartOffsetSec, animTimeScale, player.position, barrageCtx, this.activeZone?.pxPerMeter)
    this.pendingMultiHitStages.push(...applyV34TierBonusesToTrailingStages(trailing, skill, this.m2Context?.xinfaSkillNodeLevels?.[skill.skillId] ?? 1, stage.stageId))
  }

  private finalizeCastFollowups(
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, isMultiHit: boolean,
    slotId: SkillSlotId, castGroupId: string, aimPoint: WorldPoint | null,
    sealTarget: WorldEnemyActor | null, playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number, combatSlice: CombatSlice,
    skipStageQueue = false, hadCombat = false, animTimeScale = 1, isAutoCast = false, preCastMpRatio?: number,
  ): void {
    const enterCombatStance = (isAutoCast && skill.powerMultiplier > 0) || sealTarget !== null || this.hasActiveCombatEnemies()
    if (slotId !== 'agile' || sealTarget !== null || this.hasActiveCombatEnemies()) {
      player.combatStanceRemainingSec = Math.max(player.combatStanceRemainingSec, enterCombatStance ? 6.0 : 1.5)
    }
    if (!skipStageQueue) this.enqueueFollowupStages(player, skill, stage, isMultiHit, castGroupId, aimPoint, sealTarget, worldSlice, animTimeScale, preCastMpRatio)
    if (this.m2Context && !skill.toggleStanceSpec) {
      applyPostCastM2Effects({
        slotId, player, sealTarget, m2Bridge: this.m2Bridge, m2Context: this.m2Context, vitals: this.hitPipeline.vitals,
        timedStatuses: this.timedStatuses, reduceSlotCooldown: (s, sec) => this.reduceSlotCooldown(s, sec),
        applyDelegatedBonusDamage: (t, dmg) => this.hitResolver.applyRoutedAuxDamageToEnemy({ playerId: player.id, target: t, allEnemies: this.enemies, damage: dmg, reason: 'damage', minTargetHp: this.timedStatuses.getCasterNonLethalFloorHp(player.id), playerSlice, worldSlice, nowMs }),
      })
    }
    this.pushTelemetry(this.castTracker.buildSkillCastTelemetry({ player, castGroupId, skill, stage, slotId, nowMs, hitTarget: hadCombat ? sealTarget : null, hasActiveCombatEnemies: hadCombat || this.hasActiveCombatEnemies(), enemies: this.enemies, selectedTargetId: this.selectedTargetId, zonePxPerMeter: this.activeZone?.pxPerMeter }))
    combatSlice.lastHpRatio = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
  }

  private canPassCastGuards(player: PlayerActorState, skill: CombatSkillDef, slotId: SkillSlotId, lockedSlots: ReadonlySet<SkillSlotId>, combatSlice: CombatSlice): boolean {
    if (!canStartPlayerSkillCast(player, skill, slotId)) return false
    if (slotId === 'auto' && player.battleStamina < player.autoAttackStaminaCost) return false
    if (!checkSkillSlotUnlockedAndNotify({ player, slotId, lockedSlots, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) })) return false
    return checkSkillWeaponCompatibilityAndNotify({ player, combatSlice, m2Context: this.m2Context, skill, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) })
  }

  private tryHandleToggleStanceCast(
    player: PlayerActorState, skill: CombatSkillDef, slotId: SkillSlotId, aimPoint: WorldPoint | null,
    playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number,
  ): boolean {
    const stRes = tryCastToggleStanceSkill({ state: this.langBaStance, player, skill, slotId, skillLevel: this.m2Context?.xinfaSkillNodeLevels?.[skill.skillId] ?? 1, mainHeartScrollId: this.m2Context?.v3MainScrollId, previewMainHeartScrollId: this.m2Context?.previewMainHeartScrollId, vitals: this.hitPipeline.vitals, nextEventSeq: () => ++this.eventSeq, pushVfxEvent: (ev) => this.pushVfx(ev) })
    if (stRes.activated) {
      if (this.m2Context) this.m2Bridge.onSkillCast('agile', player.combatEntity.stats, this.m2Context.progression, Boolean(this.m2Context.equipmentSuppressed), {})
      const locked = this.enemies.find((e) => e.id === this.selectedTargetId) ?? null
      this.finalizeCastFollowups(player, skill, skill.stages[0]!, false, slotId, `cg_${skill.skillId}_${++this.eventSeq}`, aimPoint, locked, playerSlice, worldSlice, nowMs, combatSlice, true, this.hasActiveCombatEnemies())
    }
    return stRes.handled && !stRes.insufficientMp
  }

  private tryCastPlayerSkill(
    slotId: SkillSlotId, aimPoint: WorldPoint | null, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number,
    steerDirection: { readonly dx: number; readonly dy: number } | null = null,
    isAutoCast = false,
  ): boolean {
    const player = this.playerActor
    if (!player) return false
    const { activeSkills, lockedSlots } = this.refreshKitPassivesAndCharges(player, combatSlice, false)
    const skill = activeSkills[slotId]
    if (!this.canPassCastGuards(player, skill, slotId, lockedSlots, combatSlice)) return false
    if (skill.toggleStanceSpec) return this.tryHandleToggleStanceCast(player, skill, slotId, aimPoint, playerSlice, worldSlice, combatSlice, nowMs)
    const chainPeek = this.v34Effects.peekAgileChainCombo(skill.skillId)
    const elig = evaluatePlayerSkillCastEligibility({
      runtime: this.xinfaRuntime, m2Bridge: this.m2Bridge, m2Context: this.m2Context, player, slotId, skill,
      requiredWeapon: resolveEquippedWeaponKey(combatSlice, this.m2Context, skill), defeatTelemetry: this.defeatTelemetry, nowMs,
      extraMpMultiplier: chainPeek.mpCostMultiplier,
    })
    if (!elig.allowed) return false
    const effectiveMpCost = elig.effectiveMpCost
    const isMultiHit = skill.comboExecutionMode === 'multi_hit_sequence' && skill.stages.length > 1
    const peekStage = skill.stages[(isMultiHit ? 0 : this.comboSystem.getStageIndex(skill.skillId)) % skill.stages.length] ?? skill.stages[0]!
    const lockedTarget = this.enemies.find((e) => e.id === this.selectedTargetId) ?? null
    if (slotId === 'agile') this.forceCancelActiveMotion(player, steerDirection)
    const primaryTarget = resolvePrimaryCastTarget(player, this.enemies, lockedTarget, skill, this.activeZone?.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER)
    const declRes = tryExecuteDeclarativeSpecialCast({
      tracker: this.baguaTracker, slotId, skill, effectiveMpCost, primaryTarget, aimPoint, player, enemies: this.enemies,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver, timedStatuses: this.timedStatuses,
      playerSlice, worldSlice, nowMs, random: this.deps.random, nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt),
      executeStage: (st, cg, off, mode, dur) => this.executeSkillStage(player, skill, st, aimPoint, cg, playerSlice, worldSlice, combatSlice, nowMs, { animStartOffsetSec: off, comboEntryMode: mode, attackPoseDurationSec: dur }),
    })
    if (declRes.handled) {
      if (!declRes.started) return false
      player.isResting = false; player.restStandUpHoldRemainingSec = 0
      spendAutoStaminaIfNeeded(player, slotId)
      const hadCombat = Boolean(declRes.hitTarget !== null || this.hasActiveCombatEnemies())
      this.finalizeCastFollowups(player, skill, peekStage, false, slotId, declRes.castGroupId ?? 'cg_decl', aimPoint, lockedTarget ?? declRes.hitTarget ?? null, playerSlice, worldSlice, nowMs, combatSlice, true, hadCombat)
      return true
    }
    this.baguaTracker.clearBarrageIfIdle()
    if (skill.stages.some((st) => st.returnToOriginAfterSec !== undefined)) player.castOriginAnchor = { x: player.position.x, y: player.position.y }
    const preCastMpRatio = computePreCastMpRatio(player.combatEntity)
    player.isResting = false; player.restStandUpHoldRemainingSec = 0; consumePlayerSkillCharge(player, slotId); this.hitPipeline.vitals.spendMp(player.combatEntity, effectiveMpCost, player.id)
    spendAutoStaminaIfNeeded(player, slotId)
    const weaponKey = resolveEquippedWeaponKey(combatSlice, this.m2Context, skill)
    const skillLevel = this.m2Context?.xinfaSkillNodeLevels?.[skill.skillId] ?? 1
    const comboRes = this.comboSystem.resolveAndAdvanceCast({ skill, slotId, weaponKey, cooldownReductionPercent: player.combatEntity.stats.cooldownReductionPercent, attackSpeed: player.combatEntity.stats.attackSpeed ?? 1, targetId: primaryTarget?.id ?? null, random: this.deps.random })
    const castChain = this.v34Effects.onCastStarted({ skill, stage: comboRes.stage, player, vitals: this.hitPipeline.vitals, skillLevel })
    const castStage = resolveEffectiveV34CastStage(skill, comboRes.stage, skillLevel, castChain.distanceMultiplier, castChain.castCount)
    player.cooldownBySlot.set(slotId, comboRes.cooldownSec)
    const castGroupId = `cg_${skill.skillId}_${++this.eventSeq}`
    applyXinfaCastStartedWorldEffects({ runtime: this.xinfaRuntime, slotId, castGroupId, activePassiveIds: this.m2Context?.xinfaAutoActivePassiveIds, player, vitals: this.hitPipeline.vitals })
    const firstHitTarget = this.executeSkillStage(player, skill, castStage, aimPoint, castGroupId, playerSlice, worldSlice, combatSlice, nowMs, comboRes, undefined, isAutoCast, preCastMpRatio)
    const hadCombat = Boolean(firstHitTarget !== null || this.hasActiveCombatEnemies())
    this.finalizeCastFollowups(player, skill, castStage, isMultiHit, slotId, castGroupId, aimPoint, lockedTarget ?? firstHitTarget, playerSlice, worldSlice, nowMs, combatSlice, false, hadCombat, comboRes.animTimeScale, isAutoCast, preCastMpRatio)
    return true
  }

  private executeSkillStage(
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
    castGroupId: string, playerSlice: PlayerSlice, worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number,
    comboTiming?: { readonly animStartOffsetSec: number; readonly comboEntryMode: 'chained' | 'from_stance'; readonly attackPoseDurationSec: number; readonly animTimeScale?: number },
    pushPendingStage: (item: PendingMultiHitStage) => void = (item) => this.pendingMultiHitStages.push(item),
    isAutoCast = false, preCastMpRatio?: number,
  ): WorldEnemyActor | null {
    return executeWorldSkillStage({
      player, enemies: this.enemies, selectedTargetId: this.selectedTargetId, skill, stage, aimPoint, castGroupId,
      collisionWorld: this.collisionWorld, hitPipeline: this.hitPipeline, hitResolver: this.hitResolver,
      projectiles: this.projectiles, groundZones: this.groundZones, timedStatuses: this.timedStatuses, baguaTracker: this.baguaTracker,
      pxPerMeter: this.activeZone?.pxPerMeter, hasActiveCombatEnemies: this.hasActiveCombatEnemies(), isAutoCast, preCastMpRatio,
      playerSlice, worldSlice, equippedWeaponType: resolveActiveCombatWeapon(combatSlice, this.m2Context),
      comboAnimStartOffsetSec: comboTiming?.animStartOffsetSec, comboEntryMode: comboTiming?.comboEntryMode,
      attackPoseDurationOverrideSec: comboTiming?.attackPoseDurationSec, animTimeScale: comboTiming?.animTimeScale, nowMs, nextSeq: () => ++this.eventSeq,
      pushVfx: (ev) => this.pushVfx(ev), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt), pushPendingStage,
    })
  }

  triggerScriptedDefeat(sourceId: string, reasonKey: string, nowMs: number, combatSlice?: CombatSlice): boolean {
    const res = executeWorldCombatScriptedDefeat({ player: this.playerActor, vitals: this.hitPipeline.vitals, langBaStance: this.langBaStance, sourceId, reasonKey, nowMs, combatSlice, forceCancelActiveMotion: (p) => this.forceCancelActiveMotion(p), pushAudio: (id, cat, act, ts, pt) => this.pushAudio(id, cat, act, ts, pt), pushTelemetry: (ev) => this.pushTelemetry(ev) })
    if (res.defeated) this.scriptedDefeatReasonKey = reasonKey; return res.defeated
  }
  applyKyNgoCombatEffect(effect: WorldCombatKyNgoEffectSpec, nowMs: number, combatSlice?: CombatSlice) { return executeWorldCombatKyNgoEffect({ player: this.playerActor, vitals: this.hitPipeline.vitals, timedStatuses: this.timedStatuses, effect, nowMs, combatSlice, nextSeq: () => ++this.eventSeq, pushVfx: (ev) => this.pushVfx(ev) }) }

  respawnPlayer(worldSlice: WorldSlice, combatSlice: CombatSlice, nowMs: number, emitVisualAndAudio = true): void {
    const player = this.playerActor; const zone = this.activeZone
    if (!player || !zone) return
    if ((player.combatEntity.effectiveMaxHpReductionFraction ?? 0) > 0) {
      this.hitPipeline.vitals.setEffectiveMaxHpReduction(player.combatEntity, 0, 'respawn')
    }
    this.scriptedDefeatReasonKey = null; this.timedStatuses.clearTarget(player.id); this.forceCancelActiveMotion(player); resetPlayerAerialState(player); deactivateLangBaStance(this.langBaStance, player); this.defeatTelemetry.resetEncounter(); this.comboSystem.reset(); this.xinfaRuntime.reset(); this.v34Effects.reset()
    this.projectiles.reset(); this.activityBridge.resetTransientHazards(); resetWorldCombatSatTran(this.satTran, this.projectiles); this.selectedTargetId = null; this.selectedTargetAutoAcquired = false
    applyPlayerRespawnState({
      player, zone, enemies: this.enemies, worldSlice, combatSlice, vitals: this.hitPipeline.vitals,
      onClearEnemyCombatState: (e) => { this.timedStatuses.clearOutOfCombatDebuffs(e, this.hitPipeline.vitals); this.vitalTracker.clearTarget(e.id); this.baguaTracker.clearTarget(e.id) },
    })
    if (emitVisualAndAudio) { this.pushVfx(buildRespawnBeamVfx(++this.eventSeq, zone.safeSpawn)); this.pushAudio('fight_curea_001', 'combat', 'play_sfx', nowMs, zone.safeSpawn) }
  }

  private pushVfx(ev: SkillVfxEvent): void { this.pendingVfxEvents.push(ev); if (this.pendingVfxEvents.length > 96) this.pendingVfxEvents.shift() }
  private pushTelemetry(ev: CombatTelemetryEvent): void { this.telemetryQueue.push(ev); this.deps.onTelemetryEvent?.(ev) }
  private pushAudio(id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint): void {
    this.pendingAudioEvents.push({ id, category, action, timestampMs, ...(worldPoint ? { worldPoint: { x: worldPoint.x, y: worldPoint.y } } : {}) })
    if (this.pendingAudioEvents.length > 64) this.pendingAudioEvents.shift()
  }
}
