// Runtime step helpers for WorldCombatRuntime: periodic combat turn effects and enemy AI stepping.
// Split out to keep WorldCombatRuntime under the QA LOC gate. Receives a structural host so this
// module never imports back from the runtime class.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { WorldCombatM2Bridge, WorldCombatM2Context } from './WorldCombatM2Bridge'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import type { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import type { WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import type { WorldDirectionalVitalTracker } from './WorldDirectionalVitalTracker'
import type { WorldMartialSkillEffectsV34 } from './WorldMartialSkillEffectsV34'
import type { IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { stepWorldPeriodicTurnEffects } from './WorldCombatActionRules'
import { stepWorldEnemyAiWithHooks } from './WorldCombatEnemyHooksHelper'
import { tryTriggerQuyTucLethalSave } from './WorldXinfaPassiveHelper'

export interface RuntimeStepHost {
  readonly enemies: WorldEnemyActor[]
  readonly hitResolver: WorldCombatHitResolver
  readonly m2Bridge: WorldCombatM2Bridge
  readonly m2Context: WorldCombatM2Context | null
  readonly hitPipeline: { readonly vitals: EntityVitalsSystem }
  readonly timedStatuses: WorldTimedStatusSystem
  readonly defeatTelemetry: CombatDefeatTelemetry
  readonly xinfaRuntime: XinfaPassiveRuntimeV34
  readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem
  readonly groundZones: WorldGroundZoneSystem
  readonly consumableTracker?: { isPoisonImmune(nowMs: number): boolean }
  readonly vitalTracker: WorldDirectionalVitalTracker
  readonly baguaTracker: WorldBaguaAndYinYangTracker
  readonly v34Effects: WorldMartialSkillEffectsV34
  readonly activityBridge: {
    getCallbacks(): { readonly onPlayerDefeatedInActivity?: (input: { readonly attacker: WorldEnemyActor; readonly nowMs: number }) => void } | null
    registerHostileGroundZone(ev: unknown): void
    tickHostileGroundZones(input: Record<string, unknown>): void
  }
  readonly activeZone: WorldZoneDef | null
  readonly lastPlayerFallbackStats: AssembledUnitStats | null
  readonly periodicTurnAccumSec: number
  isPlayerInCombat(): boolean
  nextEventSeq(): number
  pushVfx(ev: SkillVfxEvent): void
  pushAudio(id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: { readonly x: number; readonly y: number }): void
  tryAvoidIncomingThreat(threat: IncomingThreatGeometry, isGroundHazard: boolean): boolean
}

export function executeRuntimePeriodicCombatTurn(input: {
  readonly host: RuntimeStepHost
  readonly dtSeconds: number
  readonly player: PlayerActorState
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
  readonly zone: WorldZoneDef
}): number {
  const { host, player, playerSlice, worldSlice, nowMs, zone } = input
  if (!player.combatEntity.alive) return 0
  return stepWorldPeriodicTurnEffects({
    phaseAccumSec: host.periodicTurnAccumSec,
    dtSeconds: input.dtSeconds,
    playerActor: player,
    enemies: host.enemies,
    zoneTierIndex: zone.zoneTierIndex,
    vitals: host.hitPipeline.vitals,
    inCombat: host.isPlayerInCombat(),
    playerAssembled:
      host.m2Bridge.getLastLiveAssembledStats() ?? host.m2Context?.getV3AssembledStats?.() ?? host.lastPlayerFallbackStats,
    activePassiveIds: host.m2Context?.xinfaAutoActivePassiveIds,
    applyDamageToEnemy: (target, dmg, floorHp) =>
      host.hitResolver.applyRoutedAuxDamageToEnemy({
        playerId: player.id, target, allEnemies: host.enemies, damage: dmg, reason: 'dot', minTargetHp: floorHp,
        playerSlice, worldSlice, nowMs, killElement: 'wood',
      }),
    onEnemyPoisonDamaged: (target) =>
      host.hitResolver.settleEnemyDefeatIfDead(player.id, target, host.enemies, playerSlice, worldSlice, nowMs, 'wood'),
  })
}

export function executeRuntimeEnemyAiStep(input: {
  readonly host: RuntimeStepHost
  readonly player: PlayerActorState
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly dtSeconds: number
  readonly nowMs: number
}): void {
  const { host, player, playerSlice, worldSlice, dtSeconds, nowMs } = input
  const activePassiveIds = host.m2Context?.xinfaAutoActivePassiveIds
  const liveAssembled = host.m2Bridge.getLastLiveAssembledStats() ?? host.m2Context?.getV3AssembledStats?.()
  const isPoisonImmune = Boolean(liveAssembled?.pianxiangResonance.poisonImmune || liveAssembled?.debuffImmune || host.consumableTracker?.isPoisonImmune(nowMs))
  const onEnemyDamaged = (e: WorldEnemyActor) =>
    host.hitResolver.settleEnemyDefeatIfDead(player.id, e, host.enemies, playerSlice, worldSlice, nowMs)
  const applyAuxDamageToEnemy = (e: WorldEnemyActor, dmg: number, floorHp: number) => {
    host.hitResolver.applyRoutedAuxDamageToEnemy({
      playerId: player.id, target: e, allEnemies: host.enemies, damage: dmg, reason: 'damage', minTargetHp: floorHp,
      playerSlice, worldSlice, nowMs,
    })
  }
  const onPlayerDefeated = (attacker?: WorldEnemyActor) => {
    const killer = attacker ?? host.enemies.find((e) => e.actorState !== 'dead' && e.combatEntity.alive)
    if (killer) host.activityBridge.getCallbacks()?.onPlayerDefeatedInActivity?.({ attacker: killer, nowMs })
  }
  const tryGuard = (p: PlayerActorState) =>
    tryTriggerQuyTucLethalSave({
      runtime: host.xinfaRuntime, player: p, allEnemies: host.enemies, activePassiveIds,
      collisionWorld: host.collisionWorld, vitals: host.hitPipeline.vitals,
      nextSeq: () => host.nextEventSeq(), pushVfx: (ev) => host.pushVfx(ev),
    })
  const sharedAi = {
    dtSeconds, nowMs, player, enemies: host.enemies, worldSlice, vitals: host.hitPipeline.vitals,
    timedStatuses: host.timedStatuses, defeatTelemetry: host.defeatTelemetry,
    nextSeq: () => host.nextEventSeq(), pushVfx: (ev: SkillVfxEvent) => host.pushVfx(ev),
    tryTriggerLethalGuard: (p: { readonly id: string }) => tryGuard(p as PlayerActorState),
    xinfaRuntime: host.xinfaRuntime, activePassiveIds, isPoisonImmune,
    applyDamageToEnemy: applyAuxDamageToEnemy, onEnemyDamaged, onPlayerDefeated,
    onTryAvoidIncomingThreat: (t: IncomingThreatGeometry, gh: boolean) => host.tryAvoidIncomingThreat(t, gh),
  }
  stepWorldEnemyAiWithHooks({
    ...sharedAi, zone: host.activeZone, collisionWorld: host.collisionWorld, projectiles: host.projectiles,
    groundZones: host.groundZones, playerSlice,
    pushAudio: (id, cat, act, ts, pt) => host.pushAudio(id, cat, act, ts, pt),
    onClearEnemyCombatState: (enemy) => {
      host.timedStatuses.clearOutOfCombatDebuffs(enemy, host.hitPipeline.vitals)
      host.vitalTracker.clearTarget(enemy.id)
      host.baguaTracker.clearTarget(enemy.id)
      host.v34Effects.clearTarget(enemy.id)
      host.groundZones.clearZonesByOwnerId(enemy.id)
    },
    onResolveEnemyStrike: (ev) => host.hitResolver.resolveEnemyStrike(ev),
    onSpawnHostileGroundZone: (ev) => host.activityBridge.registerHostileGroundZone(ev),
  })
  host.activityBridge.tickHostileGroundZones({ ...sharedAi, zonePxPerMeter: host.activeZone?.pxPerMeter })
}
