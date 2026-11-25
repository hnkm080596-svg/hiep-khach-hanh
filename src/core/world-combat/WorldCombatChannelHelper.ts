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
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import { resolveSkillStageDelivery } from './WorldSkillDeliverySystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

const CHANNEL_SPEED_BUFF_ID = 'active_channel_move_speed'

export function startPlayerChannel(input: {
  readonly player: PlayerActorState
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly finisherStage: SkillStageDeliverySpec | null
  readonly castGroupId: string
  readonly aimPoint: WorldPoint | null
  readonly timedStatuses: WorldTimedStatusSystem
}): ActivePlayerChannelState | null {
  const spec = input.stage.channelSpec
  if (!spec) return null
  const { player, skill, stage, finisherStage, castGroupId, aimPoint, timedStatuses } = input
  const state: ActivePlayerChannelState = {
    skill,
    stage,
    spec,
    finisherStage,
    castGroupId,
    aimPoint: aimPoint ? { ...aimPoint } : null,
    remainingSec: spec.durationSec,
    tickAccumSec: spec.tickIntervalSec,
    tickIndex: 0,
  }
  player.activeChannel = state
  player.attackPoseRemainingSec = spec.durationSec
  player.activeAnimClip = player.isMoving ? spec.moveAnimClip : spec.standAnimClip
  player.activeAnimStartOffsetSec = 0
  player.comboEntryMode = 'from_stance'

  if (spec.moveSpeedMultiplier < 0.999) {
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: CHANNEL_SPEED_BUFF_ID,
      durationSec: spec.durationSec + 0.25,
      moveSpeedMultiplier: spec.moveSpeedMultiplier,
    })
  }
  return state
}

export function cancelPlayerChannel(
  player: PlayerActorState,
  timedStatuses: WorldTimedStatusSystem,
): boolean {
  if (!player.activeChannel) return false
  player.activeChannel = null
  timedStatuses.clearCasterTempBuff(player.id, CHANNEL_SPEED_BUFF_ID)
  player.attackPoseRemainingSec = 0
  player.activeAnimClip = null
  player.activeAnimStartOffsetSec = 0
  player.comboEntryMode = null
  return true
}

export function stepPlayerChannel(input: {
  readonly dtSeconds: number
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem
  readonly timedStatuses: WorldTimedStatusSystem
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (
    id: string,
    category: AudioTriggerEvent['category'],
    action: AudioTriggerEvent['action'],
    timestampMs: number,
    worldPoint?: WorldPoint,
  ) => void
  readonly onChannelCompletedFinisher: (
    skill: CombatSkillDef,
    finisherStage: SkillStageDeliverySpec,
    aimPoint: WorldPoint | null,
    castGroupId: string,
  ) => void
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
      center: player.position,
      radiusPx: spec.reflectRadiusPx ?? spec.aoeRadiusPx,
      newOwnerId: player.id,
      damageMultiplier: spec.reflectDamageMultiplier,
      enemies,
    })
    for (const proj of reflected) {
      input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), { x: proj.x, y: proj.y }, proj.rotationRad))
      input.pushVfx(
        buildCalloutVfxEvent({
          seq: input.nextSeq(),
          burstKind: 'projectile_reflected',
          labelText: 'Phản Đạn!',
          position: player.position,
          element: ch.skill.element,
        }),
      )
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
        player,
        target,
        allEnemies: enemies,
        skill: ch.skill,
        stage: ch.stage,
        hitPowerOverride: ch.skill.powerMultiplier * spec.tickPowerRatio,
        breakDamageOverride: spec.tickBreakDamage,
        allowSealApplication: ch.tickIndex % 2 === 1,
        aimAngleRad: player.aimAngleRad,
        hitGroupId,
        playerSlice,
        worldSlice,
        nowMs,
      })
    }
  }

  if (ch.remainingSec <= 0) {
    const finisher = ch.finisherStage
    const skill = ch.skill
    const aimPoint = ch.aimPoint
    const castGroupId = ch.castGroupId
    player.activeChannel = null
    timedStatuses.clearCasterTempBuff(player.id, CHANNEL_SPEED_BUFF_ID)
    if (finisher) {
      input.onChannelCompletedFinisher(skill, finisher, aimPoint, castGroupId)
    }
  }
}

export function buildRepeatHitPulses(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
  aimPoint: WorldPoint | null,
  castGroupId: string,
  baseDelaySec = 0,
): PendingMultiHitStage[] {
  const spec = stage.repeatHitSpec
  if (!spec || spec.hitCount <= 1) return []
  const pulses: PendingMultiHitStage[] = []
  for (let i = 1; i < spec.hitCount; i += 1) {
    pulses.push({
      skill,
      stage,
      aimPoint: aimPoint ? { ...aimPoint } : null,
      castGroupId,
      remainingDelaySec: baseDelaySec + i * spec.intervalSec,
      isPulseTick: true,
      pulseIndex: i,
    })
  }
  return pulses
}

export function executeRepeatHitPulse(input: {
  readonly item: PendingMultiHitStage
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const spec = item.stage.repeatHitSpec
  if (!spec || !player.combatEntity.alive) return
  const delivery = resolveSkillStageDelivery({
    skill: item.skill, stage: item.stage, caster: player, lockedTarget: null, enemies, collisionWorld, aimPoint: item.aimPoint,
  })
  const hitGroupId = `hg_pulse_${item.castGroupId}_${item.pulseIndex ?? 1}`
  for (const target of delivery.hitTargets) {
    hitResolver.resolvePlayerHitOnTarget({
      player, target, allEnemies: enemies, skill: item.skill, stage: item.stage,
      stagePowerRatio: spec.perHitPowerRatio, breakDamageOverride: spec.perHitBreakDamage,
      allowSealApplication: spec.applySealOnExtraHits, aimAngleRad: delivery.aimAngleRad,
      hitGroupId, playerSlice, worldSlice, nowMs,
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
    groundZoneSpec: undefined, repeatHitSpec: undefined, returnToOriginAfterSec: undefined,
    staggerSec: undefined, knockbackPx: undefined, selfBuffSpec: undefined, transformBuffSpec: undefined,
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
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
  aimPoint: WorldPoint | null,
  castGroupId: string,
  aimAngleRad: number,
  baseDelaySec = 0,
): PendingMultiHitStage[] {
  const sec = stage.secondaryProjectileSpec
  if (!sec) return []
  const totalDelaySec = baseDelaySec + sec.delaySec
  if (totalDelaySec <= 0) return []
  const projStage = buildSecondaryProjectileStage(stage)
  if (!projStage) return []
  return [
    {
      skill,
      stage: projStage,
      aimPoint: aimPoint ? { ...aimPoint } : null,
      castGroupId,
      remainingDelaySec: totalDelaySec,
      isSecondaryProjectile: true,
      aimAngleRad,
    },
  ]
}

export function executeSecondaryProjectileLaunch(input: {
  readonly skill: CombatSkillDef
  readonly projStage: SkillStageDeliverySpec
  readonly castGroupId: string
  readonly aimAngleRad: number
  readonly player: PlayerActorState
  readonly projectiles: WorldProjectileSystem
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly nowMs: number
}): void {
  const { skill, projStage, castGroupId, aimAngleRad, player, projectiles, nextSeq, pushVfx, pushAudio, nowMs } = input
  if (!player.combatEntity.alive || !projStage.projectileSpec) return
  projectiles.spawnFromStage({
    ownerId: player.id,
    skill,
    stage: projStage,
    origin: player.position,
    aimAngleRad,
    castGroupId: `${castGroupId}_sec`,
  })
  const seq = nextSeq()
  pushVfx({
    id: `vfx_secproj_${seq}`,
    seq,
    kind: 'projectile',
    burstKind: projStage.vfx.burstKind,
    vfxPackId: projStage.vfx.vfxPackId,
    x: player.position.x,
    y: player.position.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: aimAngleRad,
    radiusPx: projStage.projectileSpec.radiusPx,
    worldScale: projStage.vfx.worldScale,
    anchorPlane: projStage.vfx.anchorPlane,
    verticalOffsetPx: projStage.vfx.verticalOffsetPx,
    element: skill.element,
    delayMs: 0,
    ttlMs: 420,
    ...(projStage.vfx.vfx3d ? { vfx3d: projStage.vfx.vfx3d } : {}),
  })
  const audioId = projStage.vfx.audioId ?? skill.audioId
  if (audioId) pushAudio(audioId, 'combat', 'play_sfx', nowMs, player.position)
}

export function stepPlayerReturnToOrigin(input: {
  readonly dtSeconds: number
  readonly player: PlayerActorState
  readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const ret = input.player.pendingReturnOrigin
  if (!ret) return
  if (!input.player.combatEntity.alive) {
    input.player.pendingReturnOrigin = null
    return
  }
  ret.remainingSec -= input.dtSeconds
  if (ret.remainingSec > 0) return

  const fromX = input.player.position.x
  const fromY = input.player.position.y
  const safeDest = input.collisionWorld.clampWalkableStep(
    input.player.position,
    { x: ret.x, y: ret.y },
    input.player.bodyRadiusPx,
  )
  input.player.position.x = safeDest.x
  input.player.position.y = safeDest.y
  input.worldSlice.position = { x: Math.round(safeDest.x), y: Math.round(safeDest.y) }
  input.player.pendingReturnOrigin = null
  input.player.castOriginAnchor = null

  const seq = input.nextSeq()
  input.pushVfx({
    id: `vfx_return_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind: ret.burstKind,
    vfxPackId: 'vfx_qinggong_dash',
    x: safeDest.x,
    y: safeDest.y,
    fromX,
    fromY,
    rotationRad: input.player.aimAngleRad,
    radiusPx: 64,
    worldScale: 1.35,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: ret.element,
    delayMs: 0,
    ttlMs: 360,
    vfx3d: {
      presetId: ret.burstKind,
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_nm_ember_sparks',
      elementPalette: ret.element,
      hdrIntensity: 1.9,
      lightRadiusM: 4.5,
      lightColorHex: '#ffd568',
      hitstopMs: 0,
      cameraShakePx: 0,
      groundConform: true,
    },
  })
}
