// Declarative sky-constellation falling sword barrage scheduler and executor.
// Pure core helper: zero sectId or skillId branching, driven strictly by
// SkillSkyConstellationBarrageSpec and true meter-space constellation offsets.

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatSkillDef,
  SkillSkyConstellationBarrageSpec,
  SkillStageDeliverySpec,
} from '../contracts/combat'
import type { SkillProjectileOnHitSkyBeamSpec } from '../contracts/combatVfx3d'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  Z_FORESHORTEN_RATIO,
  isPointWithinWorldCirclePx46,
  logicalAngleToWorldDir,
  px46ToMeters,
  resolveZonePxPerMeter,
  worldAngleOffsetLogicalPoint,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
} from './spatial/worldCombatMeters'
import type { PendingMultiHitStage } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'

export function resolveSkySwordCount(
  spec: SkillSkyConstellationBarrageSpec,
  preCastMpRatio: number | undefined,
): number {
  const minSwords = Math.max(1, Math.min(spec.maxSwords, spec.minSwords))
  if (preCastMpRatio === undefined || !Number.isFinite(preCastMpRatio) || preCastMpRatio <= 0) {
    return minSwords
  }
  const clamped = Math.max(0, Math.min(1, preCastMpRatio))
  const scaled = Math.ceil(clamped * spec.maxSwords)
  return Math.max(minSwords, Math.min(spec.maxSwords, scaled))
}

export function resolveRandomScatterStarPoints(
  center: WorldPoint,
  swordCount: number,
  scatterRadiusM: number,
  random: () => number = Math.random,
  zonePxPerMeter?: number,
): WorldPoint[] {
  const safePx = resolveZonePxPerMeter(zonePxPerMeter)
  const count = Math.max(1, Math.floor(swordCount))
  const safeScatterM = Math.max(0, scatterRadiusM)
  const centerTightCapM = Math.min(0.22, safeScatterM * 0.32)
  const points: WorldPoint[] = []
  for (let i = 0; i < count; i += 1) {
    const u = Math.max(0, Math.min(1, random()))
    const r = i === 0 ? u * centerTightCapM : Math.sqrt(u) * safeScatterM
    const theta = random() * Math.PI * 2
    const dxM = Math.cos(theta) * r
    const dzM = Math.sin(theta) * r
    points.push({
      x: center.x + dxM * safePx,
      y: center.y + dzM * safePx * Z_FORESHORTEN_RATIO,
    })
  }
  return points
}

export function resolveConstellationStarWorldPoints(
  center: WorldPoint,
  starOffsetsM: readonly (readonly [number, number])[],
  swordCount: number,
  zonePxPerMeter?: number,
): WorldPoint[] {
  const safePx = resolveZonePxPerMeter(zonePxPerMeter)
  const count = Math.max(1, Math.min(swordCount, starOffsetsM.length))
  const points: WorldPoint[] = []
  for (let i = 0; i < count; i += 1) {
    const [dxM, dzM] = starOffsetsM[i] ?? [0, 0]
    points.push({
      x: center.x + dxM * safePx,
      y: center.y + dzM * safePx * Z_FORESHORTEN_RATIO,
    })
  }
  return points
}

export function computeSkySwordDiminishingMultiplier(
  spec: SkillSkyConstellationBarrageSpec,
  priorHitsOnSameTarget: number,
): number {
  const k = Math.max(0, Math.floor(priorHitsOnSameTarget))
  if (k === 0) return 1
  return Math.max(spec.sameTargetDecayFloor, Math.pow(spec.sameTargetDecayBase, k))
}

function resolveSkyBarrageAnchorPoint(
  player: PlayerActorState,
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
  aimPoint: WorldPoint | null,
  lockedTarget: WorldEnemyActor | null,
  aimAngleRad: number,
  zonePxPerMeter?: number,
): WorldPoint {
  const safePx = resolveZonePxPerMeter(zonePxPerMeter)
  if (lockedTarget && lockedTarget.actorState !== 'dead' && lockedTarget.combatEntity.alive) {
    const reachPx46 = skill.engageRangePx + player.bodyRadiusPx + lockedTarget.bodyRadiusPx
    if (isPointWithinWorldCirclePx46(player.position, lockedTarget.position, reachPx46, safePx)) {
      return { x: lockedTarget.position.x, y: lockedTarget.position.y }
    }
  }
  if (aimPoint) {
    const delta = worldGroundDeltaMeters(aimPoint.x - player.position.x, aimPoint.y - player.position.y, safePx)
    const maxDistM = px46ToMeters(skill.engageRangePx)
    const clampedM = Math.min(maxDistM, delta.distM)
    if (delta.distM > 1e-4) {
      const off = worldDirToLogicalDeltaPx(delta.dwx / delta.distM, delta.dwz / delta.distM, clampedM, safePx)
      return { x: player.position.x + off.dxPx, y: player.position.y + off.dyPx }
    }
    const fallbackDir = logicalAngleToWorldDir(aimAngleRad)
    const off = worldDirToLogicalDeltaPx(fallbackDir.dirWx, fallbackDir.dirWz, clampedM, safePx)
    return { x: player.position.x + off.dxPx, y: player.position.y + off.dyPx }
  }
  const offset = Math.min(skill.engageRangePx, Math.max(48, stage.forwardGroundOffsetPx || 96))
  return worldAngleOffsetLogicalPoint(player.position, aimAngleRad, offset, safePx)
}

export function buildSkyConstellationBarragePending(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly player: PlayerActorState
  readonly lockedTarget: WorldEnemyActor | null
  readonly aimPoint: WorldPoint | null
  readonly aimAngleRad: number
  readonly castGroupId: string
  readonly preCastMpRatio: number | undefined
  readonly animTimeScale?: number
  readonly zonePxPerMeter?: number
  readonly random?: () => number
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}): PendingMultiHitStage[] {
  const spec = input.stage.skyConstellationBarrageSpec
  if (!spec) return []
  const safeScale =
    input.skill.slotId === 'auto' && Number.isFinite(input.animTimeScale)
      ? Math.max(0.6, Math.min(2.0, input.animTimeScale!))
      : 1
  const swordCount = resolveSkySwordCount(spec, input.preCastMpRatio)
  const anchor = resolveSkyBarrageAnchorPoint(
    input.player, input.skill, input.stage, input.aimPoint, input.lockedTarget, input.aimAngleRad, input.zonePxPerMeter,
  )
  const starPoints =
    spec.randomScatterRadiusM !== undefined
      ? resolveRandomScatterStarPoints(anchor, swordCount, spec.randomScatterRadiusM, input.random ?? Math.random, input.zonePxPerMeter)
      : resolveConstellationStarWorldPoints(anchor, spec.starOffsetsM ?? [[0, 0]], swordCount, input.zonePxPerMeter)
  const flightSec = (spec.swordGatherSec + spec.swordPlungeSec) / safeScale
  const flightMs = Math.max(40, Math.round(flightSec * 1000))
  const overlapCounts = new Map<string, number>()
  const pending: PendingMultiHitStage[] = []
  const maxBonus = spec.maxSwordBonus
  const applyMaxBonus = Boolean(maxBonus && swordCount >= maxBonus.requiredSwords)
  let lastImpactSec = flightSec

  for (let i = 0; i < starPoints.length; i += 1) {
    const pt = starPoints[i]!
    const spawnDelaySec = (i * spec.staggerIntervalSec) / safeScale
    const impactDelaySec = spawnDelaySec + flightSec
    lastImpactSec = impactDelaySec
    const isFinalBonus = applyMaxBonus && i === starPoints.length - 1
    const seq = input.nextSeq()
    input.pushVfx({
      id: `vfx_skysword_drop_${seq}`,
      seq,
      kind: 'skill_burst',
      burstKind: spec.swordBurstKind,
      vfxPackId: input.stage.vfx.vfxPackId,
      x: pt.x,
      y: pt.y,
      fromX: anchor.x,
      fromY: anchor.y,
      rotationRad: input.aimAngleRad,
      radiusPx: spec.swordAoeRadiusPx,
      worldScale: isFinalBonus && maxBonus ? maxBonus.impactWorldScale : 1.0,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      element: input.skill.element,
      amount: i,
      delayMs: Math.round(spawnDelaySec * 1000),
      ttlMs: Math.round((flightSec + 0.32 / safeScale) * 1000),
      contactDelayMs: flightMs,
      attackSpeedScale: safeScale,
      vfx3d: spec.swordVfx3d,
    })

    pending.push({
      skill: input.skill,
      stage: input.stage,
      aimPoint: { ...pt },
      castGroupId: input.castGroupId,
      remainingDelaySec: Math.max(0.016, impactDelaySec),
      aimAngleRad: input.aimAngleRad,
      isSkyConstellationSwordImpact: true,
      barrageDropPoint: { ...pt },
      barrageRadiusPx: spec.swordAoeRadiusPx,
      barragePowerRatio: spec.perSwordPowerRatio + (isFinalBonus && maxBonus ? maxBonus.bonusPowerRatio : 0),
      barrageBreakDamage: spec.perSwordBreakDamage + (isFinalBonus && maxBonus ? maxBonus.bonusBreakDamage : 0),
      ...(isFinalBonus && maxBonus ? { barrageVfxScale: maxBonus.impactWorldScale, barrageIsFinal: true } : {}),
      barrageOverlapCounts: overlapCounts,
      skyStarIndex: i,
      skyStarPoints: starPoints,
    })
  }

  const legacyBonus = !maxBonus ? spec.fullConstellationBonus : undefined
  if (legacyBonus && swordCount >= legacyBonus.requiredSwords) {
    pending.push({
      skill: input.skill,
      stage: input.stage,
      aimPoint: { ...anchor },
      castGroupId: input.castGroupId,
      remainingDelaySec: Math.max(0.032, lastImpactSec + legacyBonus.delayAfterLastImpactSec / safeScale),
      aimAngleRad: input.aimAngleRad,
      isSkyConstellationFullBonus: true,
      barrageDropPoint: { ...anchor },
      barrageRadiusPx: legacyBonus.aoeRadiusPx,
      barragePowerRatio: legacyBonus.bonusPowerRatio,
      barrageBreakDamage: legacyBonus.bonusBreakDamage,
      skyStarPoints: starPoints,
    })
  }
  return pending
}

export function executeSkyConstellationSwordImpact(input: {
  readonly item: PendingMultiHitStage
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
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
}): void {
  const { item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const spec = item.stage.skyConstellationBarrageSpec
  if (!player.combatEntity.alive) return
  if (!spec && item.barrageImpactBurstKind === undefined && item.barragePowerRatio === undefined) return
  const dropPt = item.barrageDropPoint ?? item.aimPoint ?? player.position
  const radiusPx = item.barrageRadiusPx ?? spec?.swordAoeRadiusPx ?? 50
  const powerRatio = item.barragePowerRatio ?? spec?.perSwordPowerRatio ?? 0.34
  const breakDamage = item.barrageBreakDamage ?? spec?.perSwordBreakDamage ?? 5
  const impactBurstKind = item.barrageImpactBurstKind ?? spec?.swordImpactBurstKind ?? item.stage.vfx.burstKind
  const impactVfx3d = item.barrageImpactVfx3d ?? spec?.swordImpactVfx3d ?? item.stage.vfx.vfx3d
  const targets = collisionWorld.queryActorsInCircle(dropPt, radiusPx, enemies)
  const hitGroupId = `hg_skysword_${item.castGroupId}_${item.skyStarIndex ?? 0}_${input.nextSeq()}`
  const overlapCounts = item.barrageOverlapCounts

  for (const target of targets) {
    const prevHits = overlapCounts?.get(target.id) ?? 0
    const mult = spec ? computeSkySwordDiminishingMultiplier(spec, prevHits) : 1
    overlapCounts?.set(target.id, prevHits + 1)
    hitResolver.resolvePlayerHitOnTarget({
      player,
      target,
      allEnemies: enemies,
      skill: item.skill,
      stage: item.stage,
      stagePowerRatio: powerRatio,
      breakDamageOverride: breakDamage,
      stageHitTargetCount: targets.length,
      postScaleDamageMultiplier: mult,
      aimAngleRad: item.aimAngleRad ?? player.aimAngleRad,
      hitGroupId,
      castGroupId: item.castGroupId,
      playerSlice,
      worldSlice,
      nowMs,
    })
  }

  const seq = input.nextSeq()
  input.pushVfx({
    id: `vfx_skysword_hit_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind: impactBurstKind,
    vfxPackId: item.stage.vfx.vfxPackId,
    x: dropPt.x,
    y: dropPt.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: item.aimAngleRad ?? player.aimAngleRad,
    radiusPx,
    worldScale: item.barrageVfxScale ?? 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: item.skill.element,
    amount: item.skyStarIndex ?? 0,
    delayMs: 0,
    ttlMs: 420,
    vfx3d: impactVfx3d,
  })
  const baseAudioId = item.barrageAudioId ?? item.stage.vfx.audioId ?? item.skill.audioId
  const finalAudioId = item.barrageIsFinal && spec?.maxSwordBonus?.audioId ? spec.maxSwordBonus.audioId : baseAudioId
  if (finalAudioId && (item.barrageIsFinal || item.skyStarIndex === 0 || targets.length > 0)) {
    input.pushAudio(finalAudioId, 'combat', 'play_sfx', nowMs, dropPt)
  }
}

const MAX_ON_HIT_SKY_BEAMS_PER_CAST = 3
const onHitSkyBeamCastTrackers = new Map<
  string,
  { count: number; readonly overlapCounts: Map<string, number> }
>()

export function tryScheduleProjectileOnHitSkyBeam(input: {
  readonly ev: {
    readonly projectile: {
      readonly castGroupId: string
      readonly rotationRad: number
      readonly skill: CombatSkillDef
      readonly stage: SkillStageDeliverySpec
    }
    readonly target: WorldEnemyActor
  }
  readonly player: PlayerActorState
  readonly nextPending: PendingMultiHitStage[]
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly hasLearnedSkill?: (skillId: string) => boolean
  readonly resolveSkillDef?: (skillId: string) => CombatSkillDef | null
}): void {
  const { ev, player, nextPending } = input
  const spec: SkillProjectileOnHitSkyBeamSpec | undefined = ev.projectile.stage.onHitSkyBeamSpec
  if (!spec || !player.combatEntity.alive) return
  if (!input.hasLearnedSkill?.(spec.requiredLearnedSkillId)) return

  let castTracker = onHitSkyBeamCastTrackers.get(ev.projectile.castGroupId)
  if (!castTracker) {
    if (onHitSkyBeamCastTrackers.size >= 64) {
      const oldest = onHitSkyBeamCastTrackers.keys().next().value
      if (oldest !== undefined) onHitSkyBeamCastTrackers.delete(oldest)
    }
    castTracker = { count: 0, overlapCounts: new Map<string, number>() }
    onHitSkyBeamCastTrackers.set(ev.projectile.castGroupId, castTracker)
  }
  if (castTracker.count >= MAX_ON_HIT_SKY_BEAMS_PER_CAST) return
  const beamIndex = castTracker.count
  castTracker.count += 1

  const chanVoSkill = input.resolveSkillDef?.(spec.requiredLearnedSkillId) ?? null
  const chanVoStage = chanVoSkill?.stages[0]
  const chanVoSpec = chanVoStage?.skyConstellationBarrageSpec
  const effSkill = chanVoSkill ?? ev.projectile.skill
  const effStage = chanVoStage ?? ev.projectile.stage

  const rawScale = ev.projectile.skill.slotId === 'auto' ? player.activeAnimTimeScale : 1
  const safeScale = typeof rawScale === 'number' && Number.isFinite(rawScale) ? Math.max(0.6, Math.min(2.0, rawScale)) : 1
  const staggerSec = (beamIndex * 0.06) / safeScale
  const flightSec = (spec.gatherSec + spec.plungeSec) / safeScale
  const flightMs = Math.max(40, Math.round(flightSec * 1000))
  const dropPt: WorldPoint = { x: ev.target.position.x, y: ev.target.position.y }
  const radiusPx = chanVoSpec?.swordAoeRadiusPx ?? spec.aoeRadiusPx
  const powerRatio = chanVoSpec?.perSwordPowerRatio ?? spec.fallbackPowerRatio
  const breakDamage = chanVoSpec?.perSwordBreakDamage ?? spec.fallbackBreakDamage

  const seq = input.nextSeq()
  input.pushVfx({
    id: `vfx_skysword_drop_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind: spec.beamBurstKind,
    vfxPackId: effStage.vfx.vfxPackId,
    x: dropPt.x,
    y: dropPt.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: ev.projectile.rotationRad,
    radiusPx,
    worldScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: effSkill.element,
    amount: beamIndex,
    delayMs: Math.round(staggerSec * 1000),
    ttlMs: Math.round((flightSec + 0.32 / safeScale) * 1000),
    contactDelayMs: flightMs,
    attackSpeedScale: safeScale,
    vfx3d: spec.beamVfx3d,
  })

  nextPending.push({
    skill: effSkill,
    stage: effStage,
    aimPoint: dropPt,
    castGroupId: ev.projectile.castGroupId,
    remainingDelaySec: Math.max(0.016, staggerSec + flightSec),
    aimAngleRad: ev.projectile.rotationRad,
    isSkyConstellationSwordImpact: true,
    barrageDropPoint: dropPt,
    barrageRadiusPx: radiusPx,
    barragePowerRatio: powerRatio,
    barrageBreakDamage: breakDamage,
    barrageVfxScale: 1.0,
    barrageImpactBurstKind: spec.impactBurstKind,
    barrageImpactVfx3d: spec.impactVfx3d,
    barrageAudioId: spec.audioId,
    barrageOverlapCounts: castTracker.overlapCounts,
    skyStarIndex: beamIndex,
  })
}

export function executeSkyConstellationFullBonus(input: {
  readonly item: PendingMultiHitStage
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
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
}): void {
  const { item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  const spec = item.stage.skyConstellationBarrageSpec
  const bonus = spec?.fullConstellationBonus
  if (!spec || !bonus || !player.combatEntity.alive) return
  const starPoints = item.skyStarPoints ?? [item.barrageDropPoint ?? player.position]
  const anchor = starPoints[0] ?? item.barrageDropPoint ?? player.position
  const hitMap = new Map<string, WorldEnemyActor>()
  for (const pt of starPoints) {
    for (const target of collisionWorld.queryActorsInCircle(pt, bonus.aoeRadiusPx, enemies)) {
      hitMap.set(target.id, target)
    }
  }
  const uniqueTargets = [...hitMap.values()]
  const hitGroupId = `hg_skybonus_${item.castGroupId}_${input.nextSeq()}`
  for (const target of uniqueTargets) {
    hitResolver.resolvePlayerHitOnTarget({
      player,
      target,
      allEnemies: enemies,
      skill: item.skill,
      stage: item.stage,
      stagePowerRatio: bonus.bonusPowerRatio,
      breakDamageOverride: bonus.bonusBreakDamage,
      stageHitTargetCount: uniqueTargets.length,
      aimAngleRad: item.aimAngleRad ?? player.aimAngleRad,
      hitGroupId,
      castGroupId: item.castGroupId,
      playerSlice,
      worldSlice,
      nowMs,
    })
  }
  const seq = input.nextSeq()
  input.pushVfx({
    id: `vfx_skybonus_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind: bonus.burstKind,
    vfxPackId: item.stage.vfx.vfxPackId,
    x: anchor.x,
    y: anchor.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: item.aimAngleRad ?? player.aimAngleRad,
    radiusPx: bonus.aoeRadiusPx,
    worldScale: 1.25,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: item.skill.element,
    amount: starPoints.length,
    delayMs: 0,
    ttlMs: 720,
    vfx3d: bonus.vfx3d,
  })
  if (bonus.audioId) {
    input.pushAudio(bonus.audioId, 'combat', 'play_sfx', nowMs, anchor)
  }
}
