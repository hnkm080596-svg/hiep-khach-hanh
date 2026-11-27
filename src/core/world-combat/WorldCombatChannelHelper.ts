// Generic declarative skill channeling helper (e.g. moving whirlwind spin with projectile reflection
// and automatic completion finisher). Zero skillId/sectId branching; clean cancellation by Parry/Agile/Death.

import type { AudioTriggerEvent } from '../contracts/audio'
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
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import { resolveSkillStageDelivery, type ResolvedSkillDelivery } from './WorldSkillDeliverySystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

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
    remainingSec: spec.durationSec, tickAccumSec: spec.tickIntervalSec, tickIndex: 0,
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
  player.activeAnimStartOffsetSec = 0; player.comboEntryMode = null
  return true
}

export function stepPlayerChannel(input: {
  readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld; readonly projectiles: WorldProjectileSystem
  readonly timedStatuses: WorldTimedStatusSystem; readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly onChannelCompletedFinisher: (skill: CombatSkillDef, finisherStage: SkillStageDeliverySpec, aimPoint: WorldPoint | null, castGroupId: string) => void
}): void {
  const { dtSeconds, player, enemies, collisionWorld, projectiles, timedStatuses, hitResolver, playerSlice, worldSlice, nowMs } = input
  const ch = player.activeChannel
  if (!ch) return
  if (!player.combatEntity.alive || player.isResting) {
    cancelPlayerChannel(player, timedStatuses)
    return
  }

  const { spec } = ch
  player.activeAnimClip = player.isMoving ? spec.moveAnimClip : spec.standAnimClip
  player.attackPoseRemainingSec = Math.max(0.1, ch.remainingSec)

  if (spec.reflectProjectiles) {
    const reflected = projectiles.reflectHostileProjectiles({
      center: player.position, radiusPx: spec.reflectRadiusPx ?? spec.aoeRadiusPx,
      newOwnerId: player.id, damageMultiplier: spec.reflectDamageMultiplier, enemies,
    })
    for (const proj of reflected) {
      input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), { x: proj.x, y: proj.y }, proj.rotationRad))
      input.pushVfx(buildCalloutVfxEvent({
        seq: input.nextSeq(), burstKind: 'projectile_reflected', labelText: 'Phản Đạn!',
        position: player.position, element: ch.skill.element,
      }))
      input.pushAudio('q_blade_voice', 'combat', 'play_sfx', nowMs, player.position)
    }
  }

  ch.remainingSec -= dtSeconds
  ch.tickAccumSec += dtSeconds
  while (ch.tickAccumSec >= spec.tickIntervalSec) {
    ch.tickAccumSec -= spec.tickIntervalSec
    ch.tickIndex += 1
    const targets = collisionWorld.queryActorsInCircle(player.position, spec.aoeRadiusPx, enemies)
    const hitGroupId = `hg_ch_${ch.castGroupId}_${ch.tickIndex}`
    for (const target of targets) {
      hitResolver.resolvePlayerHitOnTarget({
        player, target, allEnemies: enemies, skill: ch.skill, stage: ch.stage,
        hitPowerOverride: ch.skill.powerMultiplier * spec.tickPowerRatio, breakDamageOverride: spec.tickBreakDamage,
        allowSealApplication: ch.tickIndex % 2 === 1, aimAngleRad: player.aimAngleRad,
        hitGroupId, playerSlice, worldSlice, nowMs,
      })
    }
  }

  if (ch.remainingSec <= 0) {
    const { finisherStage, skill, aimPoint, castGroupId } = ch
    player.activeChannel = null
    timedStatuses.clearCasterTempBuff(player.id, CHANNEL_SPEED_BUFF_ID)
    if (finisherStage) input.onChannelCompletedFinisher(skill, finisherStage, aimPoint, castGroupId)
  }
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

export function applyResolvedStageContact(input: {
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly castGroupId: string
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld?: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem
  readonly hitResolver: WorldCombatHitResolver; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void; readonly dashOrigin?: WorldPoint
  readonly onStageContactResolved?: (ev: { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly castGroupId: string }) => void
}): void {
  const { delivery, skill, stage, castGroupId, player, enemies, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq } = input
  if (stage.targetingMode === 'projectile' && stage.projectileSpec) {
    projectiles.spawnFromStage({ ownerId: player.id, skill, stage, origin: player.position, aimAngleRad: delivery.aimAngleRad, castGroupId })
    input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
    return
  }
  if (stage.targetingMode === 'ground_zone' && stage.groundZoneSpec) {
    groundZones.spawnZone({ ownerId: player.id, skill, stage, center: delivery.impactGroundPoint, enemies, collisionWorld: input.collisionWorld })
  }
  if (stage.repeatHitSpec?.suppressInitialStageHit) {
    input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
    return
  }
  const hitGroupId = `hg_${skill.skillId}_${nextSeq()}`
  const spec = stage.repeatHitSpec
  const keepStageOnHit1 = Boolean(spec?.initialHitUseStageSpec)
  const initialPowerRatio = spec && !keepStageOnHit1 ? spec.perHitPowerRatio : stage.stagePowerRatio
  const initialBreakOverride = spec && !keepStageOnHit1 ? spec.perHitBreakDamage : undefined
  const initialStage =
    spec && !keepStageOnHit1 && spec.hitCount > 1 && (stage.knockbackPx || stage.staggerSec)
      ? { ...stage, knockbackPx: undefined, staggerSec: undefined }
      : stage
  let emittedOnce = false
  for (const target of delivery.hitTargets) {
    const landed = hitResolver.resolvePlayerHitOnTarget({
      player, target, allEnemies: enemies, skill, stage: initialStage, stagePowerRatio: initialPowerRatio,
      breakDamageOverride: initialBreakOverride, aimAngleRad: delivery.aimAngleRad, dashOrigin: input.dashOrigin,
      hitGroupId, castGroupId, playerSlice, worldSlice, nowMs,
    })
    if (landed && stage.onHitBurstKind && input.pushVfx && (!emittedOnce || !stage.onHitOncePerCast)) {
      emitStageContactOnHitVfx({ skill, stage, player, target, aimAngleRad: delivery.aimAngleRad, radiusPx: delivery.effectiveAoeRadiusPx, nextSeq, pushVfx: input.pushVfx })
      emittedOnce = true
    }
  }
  input.onStageContactResolved?.({ skill, stage, delivery, castGroupId })
}

export function executeDeferredStageContact(input: {
  readonly item: PendingMultiHitStage; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null; readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem
  readonly hitResolver: WorldCombatHitResolver; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly onStageContactResolved?: (ev: { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly castGroupId: string }) => void
}): void {
  const { item, player, enemies, collisionWorld } = input
  if (!player.combatEntity.alive) return
  const lockId = input.selectedTargetId ?? player.facingLockTargetId
  const lockedTarget = lockId ? (enemies.find((e) => e.id === lockId) ?? null) : null
  const caster = item.dashOrigin
    ? { ...player, position: item.dashOrigin, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad }
    : player
  const delivery = resolveSkillStageDelivery({
    skill: item.skill, stage: item.stage, caster, lockedTarget, enemies, collisionWorld, aimPoint: item.aimPoint,
    ...(item.dashOrigin && item.aimAngleRad !== undefined ? { overrideAimAngleRad: item.aimAngleRad } : {}),
  })
  applyResolvedStageContact({
    ...input, delivery, skill: item.skill, stage: item.stage, castGroupId: item.castGroupId, dashOrigin: item.dashOrigin,
  })
}

export function buildRepeatHitPulses(
  skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
  castGroupId: string, baseDelaySec = 0, stageStartOffsetSec = 0,
): PendingMultiHitStage[] {
  const spec = stage.repeatHitSpec
  if (!spec) return []
  const suppressed = Boolean(spec.suppressInitialStageHit)
  const count = suppressed ? spec.hitCount : spec.hitCount - 1
  if (count <= 0) return []
  const safeFps = Math.max(1, stage.animFps)
  const effectiveStartFrame = Math.round(stageStartOffsetSec * safeFps)
  const contactDelaySec = Math.max(0, (stage.contactFrame - effectiveStartFrame) / safeFps)
  const firstDelay = spec.firstPulseDelaySec ?? spec.intervalSec
  const contactOffset = suppressed ? 0 : contactDelaySec
  const pulses: PendingMultiHitStage[] = []
  for (let k = 0; k < count; k += 1) {
    pulses.push({
      skill, stage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId,
      remainingDelaySec: baseDelaySec + contactOffset + firstDelay + k * spec.intervalSec,
      isPulseTick: true, pulseIndex: k + 1,
      pulseAllowSeal: suppressed && k === 0 ? true : spec.applySealOnExtraHits,
    })
  }
  return pulses
}

export function executeRepeatHitPulse(input: {
  readonly item: PendingMultiHitStage; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null; readonly collisionWorld: WorldCollisionWorld; readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly nextSeq?: () => number; readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const spec = item.stage.repeatHitSpec
  if (!spec || !player.combatEntity.alive) return
  const lockId = input.selectedTargetId ?? player.facingLockTargetId
  const lockedTarget = lockId ? (enemies.find((e) => e.id === lockId) ?? null) : null
  const delivery = resolveSkillStageDelivery({
    skill: item.skill, stage: item.stage, caster: player, lockedTarget, enemies, collisionWorld, aimPoint: item.aimPoint,
  })
  const totalPulses = spec.suppressInitialStageHit ? spec.hitCount : spec.hitCount - 1
  const isFinalPulse = (item.pulseIndex ?? 1) >= totalPulses
  const pulseStage =
    !isFinalPulse && (item.stage.knockbackPx || item.stage.staggerSec)
      ? { ...item.stage, knockbackPx: undefined, staggerSec: undefined }
      : item.stage
  const hitGroupId = `hg_pulse_${item.castGroupId}_${item.pulseIndex ?? 1}`
  for (const target of delivery.hitTargets) {
    hitResolver.resolvePlayerHitOnTarget({
      player, target, allEnemies: enemies, skill: item.skill, stage: pulseStage,
      stagePowerRatio: spec.perHitPowerRatio, breakDamageOverride: spec.perHitBreakDamage,
      flatBonusDamageScaleOverride: spec.perHitFlatBonusScale,
      knockbackPxOverride: spec.perHitKnockbackPx,
      staggerSecOverride: spec.perHitStaggerSec,
      targetHurtClipOverride: spec.perHitTargetHurtAnimClip,
      targetHeavyHurtClipOverride: spec.perHitTargetHeavyHurtAnimClip,
      allowSealApplication: item.pulseAllowSeal ?? spec.applySealOnExtraHits, aimAngleRad: delivery.aimAngleRad,
      hitGroupId, castGroupId: item.castGroupId, playerSlice, worldSlice, nowMs,
    })
  }
  if ((spec.perHitBurstKind || spec.perHitVfx3d) && input.pushVfx && input.nextSeq) {
    const vSeq = input.nextSeq()
    const hitPt = delivery.hitTargets[0]?.position ?? delivery.impactGroundPoint
    input.pushVfx({
      id: `vfx_pulse_${vSeq}`, seq: vSeq, kind: 'skill_burst',
      burstKind: spec.perHitBurstKind ?? item.stage.vfx.burstKind,
      vfxPackId: item.stage.vfx.vfxPackId, x: hitPt.x, y: hitPt.y,
      fromX: player.position.x, fromY: player.position.y, rotationRad: delivery.aimAngleRad,
      radiusPx: delivery.effectiveAoeRadiusPx, worldScale: item.stage.vfx.worldScale,
      anchorPlane: spec.perHitVfx3d?.groundConform ? 'ground_25d' : item.stage.vfx.anchorPlane,
      verticalOffsetPx: item.stage.vfx.verticalOffsetPx, element: item.skill.element, delayMs: 0, ttlMs: 420,
      ...(spec.perHitVfx3d ? { vfx3d: spec.perHitVfx3d } : {}),
    })
  }
  const audioId = item.stage.vfx.audioId ?? item.skill.audioId
  if (audioId && delivery.hitTargets.length > 0) input.pushAudio(audioId, 'combat', 'play_sfx', nowMs, player.position)
}

export function buildSecondaryProjectileStage(stage: SkillStageDeliverySpec): SkillStageDeliverySpec | null {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return null
  return {
    ...stage,
    stageId: `${stage.stageId}_sec_proj`,
    targetingMode: 'projectile',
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

export function buildSecondaryProjectilePending(
  skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
  castGroupId: string, aimAngleRad: number, baseDelaySec = 0,
): PendingMultiHitStage[] {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return []
  const totalDelaySec = baseDelaySec + sec.delaySec
  if (totalDelaySec <= 0) return []
  const projStage = buildSecondaryProjectileStage(stage)
  if (!projStage) return []
  return [{
    skill, stage: projStage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId,
    remainingDelaySec: totalDelaySec, isSecondaryProjectile: true, aimAngleRad,
  }]
}

export function executeSecondaryProjectileLaunch(input: {
  readonly skill: CombatSkillDef; readonly projStage: SkillStageDeliverySpec; readonly castGroupId: string
  readonly aimAngleRad: number; readonly player: PlayerActorState; readonly projectiles: WorldProjectileSystem
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { skill, projStage, castGroupId, aimAngleRad, player, projectiles, nextSeq, pushVfx, pushAudio, nowMs } = input
  if (!player.combatEntity.alive || !projStage.projectileSpec) return
  projectiles.spawnFromStage({
    ownerId: player.id, skill, stage: projStage, origin: player.position, aimAngleRad,
    castGroupId: `${castGroupId}_${projStage.stageId}`,
  })
  const seq = nextSeq()
  pushVfx({
    id: `vfx_secproj_${seq}`, seq, kind: 'projectile', burstKind: projStage.vfx.burstKind, vfxPackId: projStage.vfx.vfxPackId,
    x: player.position.x, y: player.position.y, fromX: player.position.x, fromY: player.position.y,
    rotationRad: aimAngleRad, radiusPx: projStage.projectileSpec.radiusPx, worldScale: projStage.vfx.worldScale,
    anchorPlane: projStage.vfx.anchorPlane, verticalOffsetPx: projStage.vfx.verticalOffsetPx, element: skill.element,
    delayMs: 0, ttlMs: 420, ...(projStage.vfx.vfx3d ? { vfx3d: projStage.vfx.vfx3d } : {}),
  })
  const audioId = projStage.vfx.audioId ?? skill.audioId
  if (audioId) pushAudio(audioId, 'combat', 'play_sfx', nowMs, player.position)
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
