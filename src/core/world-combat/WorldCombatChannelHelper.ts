// Generic declarative skill channeling helper (e.g. moving whirlwind spin with projectile reflection
// and automatic completion finisher). Zero skillId/sectId branching; clean cancellation by Parry/Agile/Death.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { buildCalloutVfxEvent, buildParryClashVfxEvent, type PendingMultiHitStage } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { ActivePlayerChannelState, PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import { angleToWorldDirection } from './WorldNavSteering'
import { isPointWithinWorldCirclePx46, resolveZonePxPerMeter, worldAngleOffsetLogicalPoint } from './spatial/worldCombatMeters'
import { computeHomingFallbackPoint } from './WorldProjectileBehaviorHelper'
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import { resolveSkillStageDelivery, type ResolvedSkillDelivery } from './WorldSkillDeliverySystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import type { PushCombatAudioFn } from './WorldCombatSkillAudioHelper'
export { buildRepeatHitPulses, executeRepeatHitPulse } from './WorldCombatRepeatHitHelper'

const CHANNEL_SPEED_BUFF_ID = 'active_channel_move_speed'

export function startPlayerChannel(input: {
  readonly player: PlayerActorState; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly finisherStage: SkillStageDeliverySpec | null; readonly castGroupId: string
  readonly aimPoint: WorldPoint | null; readonly timedStatuses: WorldTimedStatusSystem
}): ActivePlayerChannelState | null {
  const spec = input.stage.channelSpec
  if (!spec) return null
  const { player, skill, stage, finisherStage, castGroupId, aimPoint, timedStatuses } = input
  const state: ActivePlayerChannelState = {
    skill, stage, spec, finisherStage, castGroupId, aimPoint: aimPoint ? { ...aimPoint } : null,
    remainingSec: spec.durationSec, elapsedSec: 0, tickAccumSec: spec.tickIntervalSec, tickIndex: 0,
  }
  player.activeChannel = state
  player.attackPoseRemainingSec = spec.durationSec
  const nextClip = player.isMoving ? spec.moveAnimClip : spec.standAnimClip
  if (player.activeAnimClip !== nextClip) player.activeAnimSeq += 1
  player.activeAnimClip = nextClip
  player.activeAnimStartOffsetSec = 0
  player.comboEntryMode = 'from_stance'
  if (spec.moveSpeedMultiplier < 0.999) {
    timedStatuses.applyCasterTempBuff({
      casterId: player.id, buffId: CHANNEL_SPEED_BUFF_ID,
      durationSec: spec.durationSec + 0.25, moveSpeedMultiplier: spec.moveSpeedMultiplier,
    })
  }
  return state
}

export function cancelPlayerChannel(player: PlayerActorState, timedStatuses: WorldTimedStatusSystem): boolean {
  if (!player.activeChannel) return false
  player.activeChannel = null
  timedStatuses.clearCasterTempBuff(player.id, CHANNEL_SPEED_BUFF_ID)
  player.attackPoseRemainingSec = 0; player.activeAnimClip = null
  player.activeAnimStartOffsetSec = 0; player.activeAnimTimeScale = 1; player.comboEntryMode = null
  return true
}

function handleChannelProjectileDefense(input: {
  readonly ch: ActivePlayerChannelState; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld; readonly projectiles: WorldProjectileSystem; readonly nowMs: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { ch, player, enemies, collisionWorld, projectiles, nowMs } = input
  const { spec } = ch
  if (spec.reflectProjectiles) {
    const reflected = projectiles.reflectHostileProjectiles({
      center: player.position, radiusPx: spec.reflectRadiusPx ?? spec.aoeRadiusPx,
      newOwnerId: player.id, damageMultiplier: spec.reflectDamageMultiplier, enemies,
      zonePxPerMeter: collisionWorld.getZonePxPerMeter(),
    })
    for (const proj of reflected) {
      input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), { x: proj.x, y: proj.y }, proj.rotationRad))
      input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'projectile_reflected', labelText: 'Phản Đạn!', position: player.position, element: ch.skill.element }))
      input.pushAudio('sfx_parry_clang', 'combat', 'play_sfx', nowMs, player.position)
    }
  }
  if (spec.deflectProjectiles) {
    const deflected = projectiles.destroyHostileProjectilesInCircle({
      center: player.position, radiusPx: spec.deflectRadiusPx ?? spec.aoeRadiusPx,
      playerId: player.id, zonePxPerMeter: collisionWorld.getZonePxPerMeter(),
    })
    for (const proj of deflected) {
      input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), { x: proj.x, y: proj.y }, proj.rotationRad))
      input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'projectile_reflected', labelText: 'Phá Đạn!', position: player.position, element: ch.skill.element }))
      input.pushAudio('sfx_parry_clang', 'combat', 'play_sfx', nowMs, player.position)
    }
  }
}

function shouldStopContinuousChannel(
  ch: ActivePlayerChannelState,
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  collisionWorld: WorldCollisionWorld,
  hasActiveCombatEnemies: boolean,
): boolean {
  if (player.combatEntity.currentMp <= 0.01) return true
  if (!ch.spec.stopWhenOutOfCombat) return false
  if (ch.elapsedSec < (ch.spec.minChannelSec ?? 0.5)) return false
  if (hasActiveCombatEnemies) return false
  const zonePx = collisionWorld.getZonePxPerMeter()
  const reachPad = ch.spec.aoeRadiusPx + 48
  return !enemies.some(
    (e) => e.actorState !== 'dead' && e.combatEntity.alive && isPointWithinWorldCirclePx46(player.position, e.position, reachPad + e.bodyRadiusPx, zonePx),
  )
}

function applyContinuousChannelDrain(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly dtSeconds: number
  readonly vitals?: EntityVitalsSystem
}): void {
  const drainFrac = input.ch.spec.mpDrainMaxMpFractionPerSec ?? 0
  if (drainFrac <= 0 || !input.vitals) return
  input.vitals.spendMp(
    input.player.combatEntity,
    input.player.combatEntity.maxMp * drainFrac * input.dtSeconds,
    input.player.id,
  )
}

function applyChannelSpeedBuff(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly timedStatuses: WorldTimedStatusSystem
}): void {
  const { spec } = input.ch
  if (spec.moveSpeedMultiplier >= 0.999) return
  input.timedStatuses.applyCasterTempBuff({
    casterId: input.player.id,
    buffId: CHANNEL_SPEED_BUFF_ID,
    durationSec: 0.5,
    moveSpeedMultiplier: spec.moveSpeedMultiplier,
  })
}

function advanceChannelTimer(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly timedStatuses: WorldTimedStatusSystem
  readonly dtSeconds: number
  readonly vitals?: EntityVitalsSystem
  readonly hasActiveCombatEnemies?: boolean
}): boolean {
  const { ch, player, dtSeconds } = input
  const { spec } = ch
  ch.elapsedSec += dtSeconds
  if (!spec.continuousUntilStopped) {
    ch.remainingSec -= dtSeconds
    return true
  }
  applyContinuousChannelDrain({ ch, player, dtSeconds, vitals: input.vitals })
  if (shouldStopContinuousChannel(ch, player, input.enemies, input.collisionWorld, Boolean(input.hasActiveCombatEnemies))) {
    cancelPlayerChannel(player, input.timedStatuses)
    return false
  }
  ch.remainingSec = Math.max(0.5, spec.durationSec)
  applyChannelSpeedBuff({ ch, player, timedStatuses: input.timedStatuses })
  return true
}

function resolveChannelTickInterval(
  ch: NonNullable<PlayerActorState['activeChannel']>,
  player: PlayerActorState,
): { readonly effTickInterval: number; readonly ticksPerCastCycle: number } {
  const { spec } = ch
  const attackSpeedScale = spec.scaleTickRateByAttackSpeed
    ? Math.max(0.6, Math.min(2.0, player.combatEntity.stats.attackSpeed ?? 1))
    : 1
  const effTickInterval = Math.max(0.12, spec.tickIntervalSec / attackSpeedScale)
  const ticksPerCastCycle = Math.max(2, Math.round(0.95 / effTickInterval))
  return { effTickInterval, ticksPerCastCycle }
}

function resolveChannelTickHits(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
}): boolean {
  const { ch, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const { spec } = ch
  const targets = collisionWorld.queryActorsInCircle(player.position, spec.aoeRadiusPx, enemies)
  const hitGroupId = `hg_ch_${ch.castGroupId}_${ch.tickIndex}`
  let landedAny = false
  for (const target of targets) {
    const landed = hitResolver.resolvePlayerHitOnTarget({
      player, target, allEnemies: enemies, skill: ch.skill, stage: ch.stage,
      hitPowerOverride: ch.skill.powerMultiplier * spec.tickPowerRatio, breakDamageOverride: spec.tickBreakDamage,
      stageHitTargetCount: targets.length, allowSealApplication: ch.tickIndex % 2 === 1, aimAngleRad: player.aimAngleRad,
      hitGroupId, castGroupId: ch.castGroupId, playerSlice, worldSlice, nowMs,
    })
    if (landed) landedAny = true
  }
  return landedAny
}

function advanceChannelTicks(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
  readonly dtSeconds: number
  readonly pushAudio?: PushCombatAudioFn
  readonly onContinuousChannelCastCycle?: (skill: CombatSkillDef) => void
}): void {
  const { ch, player, dtSeconds } = input
  const { spec } = ch
  const { effTickInterval, ticksPerCastCycle } = resolveChannelTickInterval(ch, player)
  ch.tickAccumSec += dtSeconds
  while (ch.tickAccumSec >= effTickInterval) {
    ch.tickAccumSec -= effTickInterval
    ch.tickIndex += 1
    if (spec.tickAudioId) {
      input.pushAudio?.(spec.tickAudioId, 'combat', 'play_sfx', input.nowMs, player.position, {
        pitch: Number((0.97 + (ch.tickIndex % 3) * 0.03).toFixed(3)),
        volume: 0.82,
      })
    }
    const landedAny = resolveChannelTickHits(input)
    if (spec.continuousUntilStopped && landedAny && ch.tickIndex % ticksPerCastCycle === 0) {
      input.onContinuousChannelCastCycle?.(ch.skill)
    }
  }
}

function finishChannelIfComplete(input: {
  readonly ch: NonNullable<PlayerActorState['activeChannel']>
  readonly player: PlayerActorState
  readonly timedStatuses: WorldTimedStatusSystem
  readonly onChannelCompletedFinisher: (skill: CombatSkillDef, finisherStage: SkillStageDeliverySpec, aimPoint: WorldPoint | null, castGroupId: string) => void
}): void {
  const { ch, player, timedStatuses } = input
  if (ch.spec.continuousUntilStopped || ch.remainingSec > 0) return
  const { finisherStage, skill, aimPoint, castGroupId } = ch
  player.activeChannel = null
  timedStatuses.clearCasterTempBuff(player.id, CHANNEL_SPEED_BUFF_ID)
  if (finisherStage) {
    input.onChannelCompletedFinisher(skill, finisherStage, aimPoint, castGroupId)
    return
  }
  player.attackPoseRemainingSec = 0
  player.activeAnimClip = null
}

export function stepPlayerChannel(input: {
  readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld; readonly projectiles: WorldProjectileSystem
  readonly timedStatuses: WorldTimedStatusSystem; readonly hitResolver: WorldCombatHitResolver
  readonly vitals?: EntityVitalsSystem; readonly hasActiveCombatEnemies?: boolean
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: PushCombatAudioFn
  readonly onChannelCompletedFinisher: (skill: CombatSkillDef, finisherStage: SkillStageDeliverySpec, aimPoint: WorldPoint | null, castGroupId: string) => void
  readonly onContinuousChannelCastCycle?: (skill: CombatSkillDef) => void
}): void {
  const { dtSeconds, player, enemies, collisionWorld, projectiles, timedStatuses, hitResolver, playerSlice, worldSlice, nowMs } = input
  const ch = player.activeChannel
  if (!ch) return
  if (!player.combatEntity.alive || player.isResting) {
    cancelPlayerChannel(player, timedStatuses)
    return
  }

  const { spec } = ch
  const stillRunning = advanceChannelTimer({
    ch, player, enemies, collisionWorld, timedStatuses, dtSeconds,
    vitals: input.vitals, hasActiveCombatEnemies: input.hasActiveCombatEnemies,
  })
  if (!stillRunning) return

  player.activeAnimClip = player.isMoving ? spec.moveAnimClip : spec.standAnimClip
  player.attackPoseRemainingSec = Math.max(0.016, ch.remainingSec)
  handleChannelProjectileDefense({ ch, player, enemies, collisionWorld, projectiles, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })

  advanceChannelTicks({
    ch, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs, dtSeconds,
    pushAudio: input.pushAudio, onContinuousChannelCastCycle: input.onContinuousChannelCastCycle,
  })
  finishChannelIfComplete({
    ch, player, timedStatuses,
    onChannelCompletedFinisher: input.onChannelCompletedFinisher,
  })
}

function emitStageContactOnHitVfx(input: {
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly player: PlayerActorState
  readonly target: WorldEnemyActor; readonly aimAngleRad: number; readonly radiusPx: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const { skill, stage, player, target, aimAngleRad, radiusPx, nextSeq, pushVfx } = input
  if (!stage.onHitBurstKind) return
  const seq = nextSeq()
  const ground = Boolean(stage.onHitVfx3d?.groundConform)
  pushVfx({
    id: `vfx_onhit_${seq}`, seq, kind: 'skill_burst', burstKind: stage.onHitBurstKind,
    vfxPackId: stage.vfx.vfxPackId ?? 'vfx_wuxing_burst',
    x: target.position.x, y: target.position.y, fromX: player.position.x, fromY: player.position.y,
    rotationRad: aimAngleRad, radiusPx: Math.max(48, radiusPx), worldScale: stage.vfx.worldScale,
    anchorPlane: ground ? 'ground_25d' : stage.vfx.anchorPlane,
    verticalOffsetPx: ground ? 0 : stage.vfx.verticalOffsetPx,
    element: skill.element, delayMs: 0, ttlMs: 520,
    ...(stage.onHitVfx3d ? { vfx3d: stage.onHitVfx3d } : {}),
  })
}

function emitStageContactBurstVfx(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>
  readonly player: PlayerActorState
  readonly nowMs: number
  readonly nextSeq: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly pushAudio?: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { skill, stage, delivery, player, nextSeq, pushVfx } = input
  if (!stage.contactBurstKind || !pushVfx) return
  const cSeq = nextSeq()
  const cVfx = stage.contactVfx3d
  const cGround = cVfx ? Boolean(cVfx.groundConform) : stage.vfx.anchorPlane === 'ground_25d'
  pushVfx({
    id: `vfx_contact_${cSeq}`, seq: cSeq, kind: 'skill_burst', burstKind: stage.contactBurstKind,
    vfxPackId: stage.vfx.vfxPackId, x: delivery.impactGroundPoint.x, y: delivery.impactGroundPoint.y,
    fromX: player.position.x, fromY: player.position.y, rotationRad: delivery.aimAngleRad,
    radiusPx: delivery.effectiveAoeRadiusPx, worldScale: stage.contactWorldScale ?? stage.vfx.worldScale,
    anchorPlane: cGround ? 'ground_25d' : 'body_25d', verticalOffsetPx: cGround ? 0 : stage.vfx.verticalOffsetPx,
    element: skill.element, delayMs: 0, ttlMs: 560, ...(cVfx ? { vfx3d: cVfx } : {}),
  })
  if (stage.contactAudioId && input.pushAudio) {
    input.pushAudio(stage.contactAudioId, 'combat', 'play_sfx', input.nowMs, delivery.impactGroundPoint)
  }
}

function resolveInitialStageHitParams(stage: SkillStageDeliverySpec): {
  readonly initialStage: SkillStageDeliverySpec
  readonly initialPowerRatio: number
  readonly initialBreakOverride: number | undefined
} {
  const spec = stage.repeatHitSpec
  const keepStageOnHit1 = Boolean(spec?.initialHitUseStageSpec)
  const initialPowerRatio = spec?.perHitPowerRatios?.[0] ?? (spec && !keepStageOnHit1 ? spec.perHitPowerRatio : stage.stagePowerRatio)
  const initialBreakOverride = spec?.perHitBreakDamages?.[0] ?? (spec && !keepStageOnHit1 ? spec.perHitBreakDamage : undefined)
  const hasCc = Boolean(stage.knockbackPx || stage.radialKnockbackPx || stage.staggerSec)
  const stripHit1Cc = Boolean(spec && spec.hitCount > 1 && (!keepStageOnHit1 || spec.finalPulseOnlyKnockback) && hasCc)
  const initialStage = stripHit1Cc
    ? { ...stage, knockbackPx: undefined, radialKnockbackPx: undefined, staggerSec: undefined }
    : stage
  return { initialStage, initialPowerRatio, initialBreakOverride }
}

export function applyResolvedStageContact(input: {
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly castGroupId: string
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld?: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem
  readonly hitResolver: WorldCombatHitResolver; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly pushAudio?: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly dashOrigin?: WorldPoint
  readonly preCastMpRatio?: number
  readonly onStageContactResolved?: (ev: { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly castGroupId: string }) => void
}): void {
  const { delivery, skill, stage, castGroupId, player, enemies, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq } = input
  if (stage.targetingMode === 'projectile' && stage.projectileSpec) {
    const zonePxPerMeter = input.collisionWorld?.getZonePxPerMeter()
    const homingSpec = stage.projectileSpec.homingSpec
    const homingTargetId = homingSpec ? delivery.primaryTarget?.id : undefined
    const homingFallbackPoint = homingSpec && !homingTargetId
      ? computeHomingFallbackPoint(player.position, delivery.aimAngleRad, homingSpec.fallbackForwardDistPx, resolveZonePxPerMeter(zonePxPerMeter))
      : undefined
    projectiles.spawnFromStage({
      ownerId: player.id, skill, stage, origin: player.position, aimAngleRad: delivery.aimAngleRad, castGroupId,
      zonePxPerMeter, collisionWorld: input.collisionWorld, preCastMpRatio: input.preCastMpRatio, homingTargetId, homingFallbackPoint,
    })
    input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
    return
  }
  if (stage.targetingMode === 'ground_zone' && stage.groundZoneSpec) {
    groundZones.spawnZone({ ownerId: player.id, skill, stage, center: delivery.impactGroundPoint, enemies, collisionWorld: input.collisionWorld })
  }
  if (stage.repeatHitSpec?.suppressInitialStageHit || stage.sectGaugeBarrageSpec || stage.skyConstellationBarrageSpec) {
    input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
    return
  }
  emitStageContactBurstVfx({ skill, stage, delivery, player, nowMs, nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
  const hitGroupId = `hg_${skill.skillId}_${nextSeq()}`
  const { initialStage, initialPowerRatio, initialBreakOverride } = resolveInitialStageHitParams(stage)
  const knockbackOrigin = stage.targetingMode === 'ground_target' ? delivery.impactGroundPoint : undefined
  let emittedOnce = false
  const stageHitTargetCount = delivery.hitTargets.length
  for (const target of delivery.hitTargets) {
    const landed = hitResolver.resolvePlayerHitOnTarget({
      player, target, allEnemies: enemies, skill, stage: initialStage, stagePowerRatio: initialPowerRatio,
      breakDamageOverride: initialBreakOverride, stageHitTargetCount, aimAngleRad: delivery.aimAngleRad, dashOrigin: input.dashOrigin, knockbackOrigin,
      hitGroupId, castGroupId, playerSlice, worldSlice, nowMs,
    })
    if (landed && stage.onHitBurstKind && input.pushVfx && (!emittedOnce || !stage.onHitOncePerCast)) {
      emitStageContactOnHitVfx({ skill, stage, player, target, aimAngleRad: delivery.aimAngleRad, radiusPx: delivery.effectiveAoeRadiusPx, nextSeq, pushVfx: input.pushVfx })
      emittedOnce = true
    }
  }
  input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
}

function resolveDeferredContactContext(
  item: PendingMultiHitStage,
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  selectedTargetId: string | null | undefined,
): {
  readonly caster: PlayerActorState
  readonly effectiveLockedTarget: WorldEnemyActor | null
  readonly liveAimPoint: WorldPoint | null
  readonly anchorImpactLocked: boolean
} {
  const lockId = item.autoCastTargetId ?? selectedTargetId ?? player.facingLockTargetId
  const lockedTarget = lockId ? (enemies.find((e) => e.id === lockId && e.actorState !== 'dead' && e.combatEntity.alive) ?? null) : null
  const anchorImpactLocked =
    (item.stage.vortexPullSpec?.anchorMode === 'impact_point' || Boolean(item.stage.repeatHitSpec?.lockImpactPoint)) && item.aimPoint !== null
  const liveAimPoint = anchorImpactLocked ? item.aimPoint : (lockedTarget ? { x: lockedTarget.position.x, y: lockedTarget.position.y } : item.aimPoint)
  const overridePos = item.dashOrigin ?? (anchorImpactLocked ? item.castOriginPos : undefined)
  const caster = overridePos ? { ...player, position: overridePos, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad } : player
  return { caster, effectiveLockedTarget: anchorImpactLocked ? null : lockedTarget, liveAimPoint, anchorImpactLocked }
}

export function buildDeferredContactStageItem(input: {
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly effectiveAimPoint: WorldPoint | null; readonly castGroupId: string; readonly castOriginPos: WorldPoint
  readonly contactDelaySec: number; readonly isAutoCast?: boolean; readonly preCastMpRatio?: number
  readonly dashOriginPatch: { readonly dashOrigin?: WorldPoint }
}): PendingMultiHitStage {
  const { delivery, skill, stage, effectiveAimPoint, castGroupId, castOriginPos, contactDelaySec, isAutoCast, preCastMpRatio, dashOriginPatch } = input
  const lockImpact = stage.vortexPullSpec?.anchorMode === 'impact_point' || Boolean(stage.repeatHitSpec?.lockImpactPoint)
  const frozenAim = lockImpact ? { ...delivery.impactGroundPoint } : (effectiveAimPoint ? { ...effectiveAimPoint } : null)
  const targetId = isAutoCast ? (delivery.primaryTarget?.id ?? delivery.hitTargets[0]?.id) : undefined
  return {
    skill, stage, aimPoint: frozenAim, castGroupId, remainingDelaySec: contactDelaySec, isContactStrike: true, aimAngleRad: delivery.aimAngleRad,
    ...(preCastMpRatio !== undefined ? { preCastMpRatio } : {}),
    ...(isAutoCast || lockImpact ? { castOriginPos: { ...castOriginPos } } : {}),
    ...(isAutoCast ? { isAutoCast: true, ...(targetId ? { autoCastTargetId: targetId } : {}) } : {}),
    ...dashOriginPatch,
  }
}

export function executeDeferredStageContact(input: {
  readonly item: PendingMultiHitStage; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null; readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem
  readonly hitResolver: WorldCombatHitResolver; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly pushAudio?: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly onStageContactResolved?: (ev: { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly castGroupId: string }) => void
}): void {
  const { item, player, enemies, collisionWorld } = input
  if (!player.combatEntity.alive) return
  const { caster, effectiveLockedTarget, liveAimPoint, anchorImpactLocked } = resolveDeferredContactContext(item, player, enemies, input.selectedTargetId)
  let delivery = resolveSkillStageDelivery({
    skill: item.skill, stage: item.stage, caster, lockedTarget: effectiveLockedTarget, enemies, collisionWorld, aimPoint: liveAimPoint,
    ...(anchorImpactLocked ? { lockImpactPoint: true } : {}),
    ...(item.dashOrigin && item.aimAngleRad !== undefined ? { overrideAimAngleRad: item.aimAngleRad } : {}),
  })
  const canRetryOrigin = item.isAutoCast && Boolean(item.castOriginPos) && !item.dashOrigin && item.stage.targetingMode !== 'projectile' && !anchorImpactLocked && delivery.hitTargets.length === 0
  if (canRetryOrigin && item.castOriginPos) {
    // Spirit-weapon Vampire Survivors strike resolves where the cast VFX swung if the player kited backward during windup.
    const originCaster = { ...player, position: item.castOriginPos, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad }
    const originDelivery = resolveSkillStageDelivery({
      skill: item.skill, stage: item.stage, caster: originCaster, lockedTarget: effectiveLockedTarget, enemies, collisionWorld,
      aimPoint: liveAimPoint,
      ...(item.aimAngleRad !== undefined ? { overrideAimAngleRad: item.aimAngleRad } : {}),
    })
    if (originDelivery.hitTargets.length > 0) delivery = originDelivery
  }
  applyResolvedStageContact({
    ...input, delivery, skill: item.skill, stage: item.stage, castGroupId: item.castGroupId, dashOrigin: item.dashOrigin,
    preCastMpRatio: item.preCastMpRatio,
  })
}

function resolveSecondaryProjectileImpactOffsetPx(stage: SkillStageDeliverySpec): number {
  if (stage.targetingMode === 'ground_zone') return Math.max(40, Math.min(72, stage.forwardGroundOffsetPx || Math.round(stage.defaultAoeRadiusPx * 0.55)))
  if (stage.targetingMode === 'self_aoe' && stage.forwardGroundOffsetPx <= 0 && stage.defaultAoeRadiusPx <= 0) return 0
  if (stage.forwardGroundOffsetPx >= 32) return Math.min(74, stage.forwardGroundOffsetPx)
  if (stage.defaultAoeRadiusPx > 0) return Math.max(44, Math.min(74, Math.round(stage.defaultAoeRadiusPx * 0.72)))
  return Math.max(24, Math.min(72, stage.forwardGroundOffsetPx || 24))
}

export function resolveSecondaryProjectileImpactOrigin(
  baseOrigin: WorldPoint, aimAngleRad: number, stage: SkillStageDeliverySpec, zonePxPerMeter?: number,
): WorldPoint {
  return worldAngleOffsetLogicalPoint(baseOrigin, aimAngleRad, resolveSecondaryProjectileImpactOffsetPx(stage), zonePxPerMeter)
}

export function buildSecondaryProjectileStage(stage: SkillStageDeliverySpec): SkillStageDeliverySpec | null {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return null
  return {
    ...stage,
    stageId: `${stage.stageId}_sec_proj`,
    targetingMode: 'projectile',
    forwardGroundOffsetPx: sec.launchFromImpactPoint ? 0 : stage.forwardGroundOffsetPx,
    stagePowerRatio: sec.powerRatio,
    breakDamage: sec.breakDamage,
    projectileSpec: sec.projectileSpec,
    secondaryProjectileSpec: undefined,
    groundZoneSpec: undefined, repeatHitSpec: undefined, vortexPullSpec: undefined, uninterruptibleAnim: undefined,
    returnToOriginAfterSec: undefined, staggerSec: sec.staggerSec, knockbackPx: sec.knockbackPx, selfBuffSpec: undefined,
    onHitBurstKind: sec.onHitBurstKind, onHitVfx3d: sec.onHitVfx3d, onHitOncePerCast: sec.onHitOncePerCast,
    bonusMaxHpShredStacks: undefined,
    suppressPrimaryMaxHpShred: sec.applyMaxHpShred === false,
    vfx: {
      ...stage.vfx,
      burstKind: sec.burstKind ?? stage.vfx.burstKind,
      ...(sec.vfx3d ? { vfx3d: sec.vfx3d } : {}),
    },
  }
}

function resolveSecondaryOriginPatch(
  stage: SkillStageDeliverySpec, angleRad: number, baseDelaySec: number, castOriginPos?: WorldPoint, zonePxPerMeter?: number,
): { readonly originOverride?: WorldPoint; readonly impactLaunchOffsetPx?: number } {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return {}
  if (sec.launchFromImpactPoint) {
    if ((sec.launchFromCastOrigin || baseDelaySec <= 0) && castOriginPos) {
      return { originOverride: resolveSecondaryProjectileImpactOrigin(castOriginPos, angleRad, stage, zonePxPerMeter) }
    }
    const offPx = resolveSecondaryProjectileImpactOffsetPx(stage)
    return offPx > 0 ? { impactLaunchOffsetPx: offPx } : {}
  }
  return sec.launchFromCastOrigin && castOriginPos ? { originOverride: { ...castOriginPos } } : {}
}

export function buildSecondaryProjectilePending(
  skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
  castGroupId: string, aimAngleRad: number, baseDelaySec = 0, animTimeScale = 1, castOriginPos?: WorldPoint, zonePxPerMeter?: number,
): PendingMultiHitStage[] {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return []
  const projStage = buildSecondaryProjectileStage(stage)
  if (!projStage) return []
  const safeScale = skill.slotId === 'auto' && Number.isFinite(animTimeScale) ? Math.max(0.6, Math.min(2.0, animTimeScale)) : 1
  const scaledSecDelay = sec.delaySec / safeScale
  if (sec.launchPerRepeatPulse && stage.repeatHitSpec) {
    const rSpec = stage.repeatHitSpec
    const count = rSpec.suppressInitialStageHit ? rSpec.hitCount : rSpec.hitCount - 1
    const scaledInterval = Math.max(0.06, rSpec.intervalSec / safeScale)
    const firstDelay = rSpec.firstPulseDelaySec !== undefined ? Math.max(0.04, rSpec.firstPulseDelaySec / safeScale) : scaledInterval
    const items: PendingMultiHitStage[] = []
    for (let k = 0; k < count; k += 1) {
      const deg = rSpec.perPulseAngleOffsetsDeg?.[k] ?? 0
      const pulseAngle = aimAngleRad + (deg * Math.PI) / 180
      items.push({
        skill, stage: projStage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId,
        remainingDelaySec: Math.max(0.016, baseDelaySec + firstDelay + k * scaledInterval + scaledSecDelay),
        isSecondaryProjectile: true, aimAngleRad: pulseAngle, ...resolveSecondaryOriginPatch(stage, pulseAngle, baseDelaySec, castOriginPos, zonePxPerMeter),
      })
    }
    return items
  }
  const totalDelaySec = baseDelaySec + scaledSecDelay
  if (totalDelaySec <= 0) return []
  return [{
    skill, stage: projStage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId,
    remainingDelaySec: totalDelaySec, isSecondaryProjectile: true, aimAngleRad, ...resolveSecondaryOriginPatch(stage, aimAngleRad, baseDelaySec, castOriginPos, zonePxPerMeter),
  }]
}

export function executeSecondaryProjectileLaunch(input: {
  readonly skill: CombatSkillDef; readonly projStage: SkillStageDeliverySpec; readonly castGroupId: string
  readonly aimAngleRad: number; readonly player: PlayerActorState; readonly projectiles: WorldProjectileSystem
  readonly originOverride?: WorldPoint; readonly impactLaunchOffsetPx?: number; readonly zonePxPerMeter?: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { skill, projStage, castGroupId, aimAngleRad, player, projectiles, nextSeq, pushVfx, pushAudio, nowMs } = input
  if (!player.combatEntity.alive || !projStage.projectileSpec) return
  const origin = input.originOverride
    ?? (input.impactLaunchOffsetPx && input.impactLaunchOffsetPx > 0
      ? worldAngleOffsetLogicalPoint(player.position, aimAngleRad, input.impactLaunchOffsetPx, input.zonePxPerMeter)
      : player.position)
  projectiles.spawnFromStage({
    ownerId: player.id, skill, stage: projStage, origin, aimAngleRad,
    castGroupId: `${castGroupId}_${projStage.stageId}`, zonePxPerMeter: input.zonePxPerMeter,
  })
  const seq = nextSeq()
  pushVfx({
    id: `vfx_secproj_${seq}`, seq, kind: 'projectile', burstKind: projStage.vfx.burstKind, vfxPackId: projStage.vfx.vfxPackId,
    x: origin.x, y: origin.y, fromX: origin.x, fromY: origin.y,
    rotationRad: aimAngleRad, radiusPx: projStage.projectileSpec.radiusPx, worldScale: projStage.vfx.worldScale,
    anchorPlane: projStage.vfx.anchorPlane, verticalOffsetPx: projStage.vfx.verticalOffsetPx, element: skill.element,
    delayMs: 0, ttlMs: 420, ...(projStage.vfx.vfx3d ? { vfx3d: projStage.vfx.vfx3d } : {}),
  })
  const audioId = projStage.vfx.audioId ?? skill.audioId
  if (audioId) pushAudio(audioId, 'combat', 'play_sfx', nowMs, origin)
}

function resolveSafeReturnOriginPoint(
  collisionWorld: WorldCollisionWorld, from: WorldPoint, origin: WorldPoint, radiusPx: number,
): WorldPoint {
  if (!collisionWorld.isPointBlocked(origin.x, origin.y, radiusPx)) return { x: origin.x, y: origin.y }
  for (let step = 1; step <= 8; step += 1) {
    const t = step / 8
    const cx = origin.x + (from.x - origin.x) * t; const cy = origin.y + (from.y - origin.y) * t
    if (!collisionWorld.isPointBlocked(cx, cy, radiusPx)) return { x: cx, y: cy }
  }
  return collisionWorld.clampWalkableStep(from, origin, radiusPx)
}

export function stepPlayerReturnToOrigin(input: {
  readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies?: readonly WorldEnemyActor[]; readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const ret = input.player.pendingReturnOrigin
  if (!ret) return
  if (!input.player.combatEntity.alive) { input.player.pendingReturnOrigin = null; return }
  ret.remainingSec -= input.dtSeconds
  if (ret.remainingSec > 0) return

  const fromX = input.player.position.x; const fromY = input.player.position.y
  const safeDest = resolveSafeReturnOriginPoint(input.collisionWorld, input.player.position, { x: ret.x, y: ret.y }, input.player.bodyRadiusPx)
  input.player.position.x = safeDest.x; input.player.position.y = safeDest.y
  input.worldSlice.position = { x: Math.round(safeDest.x), y: Math.round(safeDest.y) }
  const liveFaceTarget = ret.faceTargetId
    ? input.enemies?.find((e) => e.id === ret.faceTargetId && e.actorState !== 'dead' && e.combatEntity.alive)
    : undefined
  const facePt = liveFaceTarget?.position ?? ret.facePoint
  if (facePt && Math.hypot(facePt.x - safeDest.x, facePt.y - safeDest.y) > 1e-3) {
    const aim = Math.atan2(facePt.y - safeDest.y, facePt.x - safeDest.x)
    input.player.aimAngleRad = aim
    input.player.facing = angleToWorldDirection(aim)
    input.worldSlice.facing = input.player.facing
  }
  input.player.pendingReturnOrigin = null; input.player.castOriginAnchor = null

  const seq = input.nextSeq()
  input.pushVfx({
    id: `vfx_return_${seq}`, seq, kind: 'skill_burst', burstKind: ret.burstKind, vfxPackId: 'vfx_qinggong_dash',
    x: safeDest.x, y: safeDest.y, fromX, fromY, rotationRad: input.player.aimAngleRad,
    radiusPx: 64, worldScale: 1.35, anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: ret.element, delayMs: 0, ttlMs: 360,
    vfx3d: {
      presetId: ret.burstKind, meshKind: 'shockwave_ring', textureSlot: 'tex_nm_ember_sparks',
      elementPalette: ret.element, hdrIntensity: 1.9, lightRadiusM: 4.5, lightColorHex: '#ffd568',
      hitstopMs: 0, cameraShakePx: 0, groundConform: true,
    },
  })
}
