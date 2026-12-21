// Declarative repeat-hit pulse scheduling, execution, per-pulse VFX/power/break arrays,
// impact-point anchoring for rising vortex bursts, and final-pulse climax override patching.
// Zero skillId/sectId branches; extracted from WorldCombatChannelHelper to stay well under 700 LOC.

import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { PendingMultiHitStage } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import { resolveSkillStageDelivery, type ResolvedSkillDelivery } from './WorldSkillDeliverySystem'
import { resolveV34RepeatPulseOverride } from './WorldMartialSkillEffectsV34'

export function buildRepeatHitPulses(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
  aimPoint: WorldPoint | null,
  castGroupId: string,
  baseDelaySec = 0,
  stageStartOffsetSec = 0,
  animTimeScale = 1,
  castOriginPos?: WorldPoint,
  castAimAngleRad?: number,
): PendingMultiHitStage[] {
  const spec = stage.repeatHitSpec
  if (!spec) return []
  const suppressed = Boolean(spec.suppressInitialStageHit)
  const count = suppressed ? spec.hitCount : spec.hitCount - 1
  if (count <= 0) return []
  const safeScale = skill.slotId === 'auto' && Number.isFinite(animTimeScale) ? Math.max(0.6, Math.min(2.0, animTimeScale)) : 1
  const safeFps = Math.max(1, stage.animFps) * safeScale
  const effectiveStartFrame = Math.round(stageStartOffsetSec * Math.max(1, stage.animFps))
  const contactDelaySec = Math.max(0, (stage.contactFrame - effectiveStartFrame) / safeFps)
  const scaledInterval = Math.max(0.06, spec.intervalSec / safeScale)
  const firstDelay = spec.firstPulseDelaySec !== undefined ? Math.max(0.04, spec.firstPulseDelaySec / safeScale) : scaledInterval
  const contactOffset = suppressed ? 0 : contactDelaySec
  const lockImpact = (stage.vortexPullSpec?.anchorMode === 'impact_point' || Boolean(spec.lockImpactPoint)) && aimPoint !== null
  const pulses: PendingMultiHitStage[] = []
  for (let k = 0; k < count; k += 1) {
    const angleDeg = spec.perPulseAngleOffsetsDeg?.[k]
    pulses.push({
      skill,
      stage,
      aimPoint: aimPoint ? { ...aimPoint } : null,
      castGroupId,
      remainingDelaySec: baseDelaySec + contactOffset + firstDelay + k * scaledInterval,
      isPulseTick: true,
      pulseIndex: k + 1,
      pulseAllowSeal: suppressed && k === 0 ? true : spec.applySealOnExtraHits,
      ...(lockImpact ? { lockImpactPoint: true } : {}),
      ...((spec.anchorToCastOrigin || lockImpact) && castOriginPos ? { castOriginPos: { ...castOriginPos } } : {}),
      ...(castAimAngleRad !== undefined ? { aimAngleRad: castAimAngleRad } : {}),
      ...(angleDeg !== undefined ? { pulseAngleOffsetRad: (angleDeg * Math.PI) / 180 } : {}),
    })
  }
  return pulses
}

function resolvePulseHitIndex(
  item: PendingMultiHitStage,
  spec: NonNullable<SkillStageDeliverySpec['repeatHitSpec']>,
): number {
  const pulseIdx = item.pulseIndex ?? 1
  return spec.suppressInitialStageHit ? Math.max(0, pulseIdx - 1) : Math.max(0, pulseIdx)
}

function emitRepeatHitPulseVfx(input: {
  readonly item: PendingMultiHitStage
  readonly player: PlayerActorState
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>
  readonly pulseOverride: ReturnType<typeof resolveV34RepeatPulseOverride>
  readonly hitArrayIdx: number
  readonly isFinalPulse: boolean
  readonly nextSeq?: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
}): void {
  const { item, player, delivery, pulseOverride, hitArrayIdx, isFinalPulse, nextSeq, pushVfx } = input
  const spec = item.stage.repeatHitSpec
  if (!spec || !pushVfx || !nextSeq) return
  const climax = pulseOverride.climax
  const emitStageFallback = pulseOverride.useStageVfxOnNonFinal
  const indexedBurst = spec.perHitBurstKinds?.[hitArrayIdx]
  const indexedVfx3d = spec.perHitVfx3ds?.[hitArrayIdx]
  if (!climax && !emitStageFallback && !indexedBurst && !indexedVfx3d && !spec.perHitBurstKind && !spec.perHitVfx3d) return
  const vSeq = nextSeq()
  const hitPt = item.lockImpactPoint ? delivery.impactGroundPoint : (delivery.hitTargets[0]?.position ?? delivery.impactGroundPoint)
  const pulseVfx3d = climax?.vfx3d ?? indexedVfx3d ?? (emitStageFallback ? item.stage.vfx.vfx3d : spec.perHitVfx3d)
  const burstKind = climax?.presetId ?? indexedBurst ?? (emitStageFallback ? item.stage.vfx.burstKind : (spec.perHitBurstKind ?? item.stage.vfx.burstKind))
  const ground = Boolean(pulseVfx3d?.groundConform)
  const originPt = spec.anchorToCastOrigin && item.castOriginPos ? item.castOriginPos : player.position
  const isClimaxFinal = Boolean(climax || (isFinalPulse && spec.finalPulseIsClimax))
  const worldScale = isFinalPulse
    ? (pulseOverride.worldScale ?? spec.finalPulseWorldScale ?? item.stage.contactWorldScale ?? item.stage.vfx.worldScale)
    : (item.stage.contactWorldScale ?? item.stage.vfx.worldScale)
  pushVfx({
    id: isClimaxFinal ? `vfx_v34_fpc_${vSeq}` : `vfx_pulse_${vSeq}`,
    seq: vSeq,
    kind: 'skill_burst',
    burstKind,
    vfxPackId: item.stage.vfx.vfxPackId,
    x: hitPt.x,
    y: hitPt.y,
    fromX: originPt.x,
    fromY: originPt.y,
    rotationRad: delivery.aimAngleRad,
    radiusPx: delivery.effectiveAoeRadiusPx,
    worldScale,
    anchorPlane: ground ? 'ground_25d' : item.stage.vfx.anchorPlane,
    verticalOffsetPx: ground ? 0 : item.stage.vfx.verticalOffsetPx,
    element: item.skill.element,
    delayMs: 0,
    ttlMs: isClimaxFinal ? 620 : 480,
    ...(item.pulseIndex !== undefined ? { amount: item.pulseIndex } : {}),
    ...(pulseVfx3d ? { vfx3d: pulseVfx3d } : {}),
  })
}

function resolveRepeatPulseAudioId(item: PendingMultiHitStage): string | undefined {
  const stageAudio = item.stage.vfx.audioId
  const nonClimaxStageAudio = stageAudio && !stageAudio.startsWith('sfx_climax_') ? stageAudio : undefined
  return nonClimaxStageAudio ?? item.skill.audioId
}

function buildRepeatPulseProjectileStage(
  pulseStage: SkillStageDeliverySpec,
  spec: NonNullable<SkillStageDeliverySpec['repeatHitSpec']>,
  hitArrayIdx: number,
): SkillStageDeliverySpec {
  const powerRatio = spec.perHitPowerRatios?.[hitArrayIdx] ?? spec.perHitPowerRatio
  const breakDamage = spec.perHitBreakDamages?.[hitArrayIdx] ?? spec.perHitBreakDamage
  const burstKind = spec.perHitBurstKinds?.[hitArrayIdx] ?? spec.perHitBurstKind ?? pulseStage.vfx.burstKind
  const vfx3d = spec.perHitVfx3ds?.[hitArrayIdx] ?? spec.perHitVfx3d
  return {
    ...pulseStage,
    stagePowerRatio: powerRatio,
    breakDamage,
    vfx: {
      ...pulseStage.vfx,
      burstKind,
      ...(vfx3d ? { vfx3d } : {}),
    },
  }
}

function resolveRepeatPulseDelivery(
  item: PendingMultiHitStage,
  deliveryStage: SkillStageDeliverySpec,
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  selectedTargetId: string | null | undefined,
  collisionWorld: WorldCollisionWorld,
): ResolvedSkillDelivery<WorldEnemyActor> {
  const spec = item.stage.repeatHitSpec!
  if (item.lockImpactPoint && item.aimPoint) {
    const pulseCaster = item.castOriginPos
      ? { ...player, position: item.castOriginPos, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad }
      : player
    return resolveSkillStageDelivery({
      skill: item.skill,
      stage: deliveryStage,
      caster: pulseCaster,
      lockedTarget: null,
      enemies,
      collisionWorld,
      aimPoint: item.aimPoint,
      lockImpactPoint: true,
    })
  }
  const anchoredPos = spec.anchorToCastOrigin && item.castOriginPos ? item.castOriginPos : null
  const baseAim = item.aimAngleRad ?? player.aimAngleRad
  const pulseAimAngle =
    item.pulseAngleOffsetRad !== undefined ? baseAim + item.pulseAngleOffsetRad : anchoredPos ? item.aimAngleRad : undefined
  const lockId = selectedTargetId ?? player.facingLockTargetId
  const lockedTarget =
    !anchoredPos && lockId
      ? (enemies.find((e) => e.id === lockId && e.actorState !== 'dead' && e.combatEntity.alive) ?? null)
      : null
  const pulseCaster = anchoredPos ? { ...player, position: anchoredPos, aimAngleRad: pulseAimAngle ?? player.aimAngleRad } : player
  return resolveSkillStageDelivery({
    skill: item.skill,
    stage: deliveryStage,
    caster: pulseCaster,
    lockedTarget,
    enemies,
    collisionWorld,
    aimPoint: anchoredPos ? null : item.aimPoint,
    ...(pulseAimAngle !== undefined ? { overrideAimAngleRad: pulseAimAngle } : {}),
  })
}

export function executeRepeatHitPulse(input: {
  readonly item: PendingMultiHitStage
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null
  readonly collisionWorld: WorldCollisionWorld
  readonly projectiles?: WorldProjectileSystem
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly nowMs: number
  readonly nextSeq?: () => number
  readonly pushVfx?: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const spec = item.stage.repeatHitSpec
  if (!spec || !player.combatEntity.alive) return
  const totalPulses = spec.suppressInitialStageHit ? spec.hitCount : spec.hitCount - 1
  const isFinalPulse = (item.pulseIndex ?? 1) >= totalPulses
  const hitArrayIdx = resolvePulseHitIndex(item, spec)
  const pulseOverride = resolveV34RepeatPulseOverride(item.skill.skillId, isFinalPulse)
  const deliveryStage = pulseOverride.aoeRadiusPx !== undefined ? { ...item.stage, defaultAoeRadiusPx: pulseOverride.aoeRadiusPx } : item.stage
  const delivery = resolveRepeatPulseDelivery(item, deliveryStage, player, enemies, input.selectedTargetId, collisionWorld)
  const stripCc = !isFinalPulse && Boolean(spec.finalPulseOnlyKnockback || !spec.initialHitUseStageSpec) && Boolean(deliveryStage.knockbackPx || deliveryStage.radialKnockbackPx || deliveryStage.staggerSec)
  const pulseStage = stripCc ? { ...deliveryStage, knockbackPx: undefined, radialKnockbackPx: undefined, staggerSec: undefined } : deliveryStage
  const climaxAudio = pulseOverride.climax?.audioId ?? (isFinalPulse ? spec.finalPulseAudioId : undefined)
  const audioId = climaxAudio ?? resolveRepeatPulseAudioId(item)
  const pulsePowerRatio = spec.perHitPowerRatios?.[hitArrayIdx] ?? spec.perHitPowerRatio
  const pulseBreakDmg = (spec.perHitBreakDamages?.[hitArrayIdx] ?? spec.perHitBreakDamage) + (pulseOverride.climax?.bonusBreakDamage ?? 0)
  if (deliveryStage.targetingMode === 'projectile' && deliveryStage.projectileSpec && input.projectiles) {
    input.projectiles.spawnFromStage({
      ownerId: player.id,
      skill: item.skill,
      stage: buildRepeatPulseProjectileStage(pulseStage, spec, hitArrayIdx),
      origin: player.position,
      aimAngleRad: delivery.aimAngleRad,
      castGroupId: item.castGroupId,
      zonePxPerMeter: collisionWorld.getZonePxPerMeter(),
    })
    if (audioId) input.pushAudio(audioId, 'combat', 'play_sfx', nowMs, player.position)
    return
  }
  const knockbackOrigin = deliveryStage.targetingMode === 'ground_target' ? delivery.impactGroundPoint : undefined
  const hitGroupId = `hg_pulse_${item.castGroupId}_${item.pulseIndex ?? 1}`
  for (const target of delivery.hitTargets) {
    hitResolver.resolvePlayerHitOnTarget({
      player,
      target,
      allEnemies: enemies,
      skill: item.skill,
      stage: pulseStage,
      stagePowerRatio: pulsePowerRatio,
      breakDamageOverride: pulseBreakDmg,
      flatBonusDamageScaleOverride: spec.perHitFlatBonusScale,
      knockbackPxOverride: spec.perHitKnockbackPx,
      staggerSecOverride: spec.perHitStaggerSec,
      targetHurtClipOverride: spec.perHitTargetHurtAnimClip,
      targetHeavyHurtClipOverride: spec.perHitTargetHeavyHurtAnimClip,
      allowSealApplication: item.pulseAllowSeal ?? spec.applySealOnExtraHits,
      aimAngleRad: delivery.aimAngleRad,
      knockbackOrigin,
      hitGroupId,
      castGroupId: item.castGroupId,
      playerSlice,
      worldSlice,
      nowMs,
    })
  }
  emitRepeatHitPulseVfx({ item, player, delivery, pulseOverride, hitArrayIdx, isFinalPulse, nextSeq: input.nextSeq, pushVfx: input.pushVfx })
  if (audioId && (delivery.hitTargets.length > 0 || Boolean(climaxAudio))) {
    input.pushAudio(audioId, 'combat', 'play_sfx', nowMs, delivery.impactGroundPoint)
  }
}
