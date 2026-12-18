// Declarative sect-gauge falling barrage scheduler & executor (Rule A13 pure:
// matches gaugeNameKey declaratively with ZERO sectId or skillId branching).

import type { AudioTriggerEvent } from '../contracts/audio'
import type {
  CombatSkillDef,
  SkillSectGaugeBarrageSpec,
  SkillStageDeliverySpec,
} from '../contracts/combat'
import type { SkillSectGaugeBarrageTier } from '../contracts/combatVfx3d'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SectCombatGaugeSnapshot } from '../contracts/sect'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { isPointWithinWorldCirclePx46, worldAngleOffsetLogicalPoint } from './spatial/worldCombatMeters'
import type { PendingMultiHitStage } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'

export function resolveSectGaugeBarrageCount(
  spec: SkillSectGaugeBarrageSpec,
  gauge: SectCombatGaugeSnapshot | null | undefined,
): number {
  if (!gauge || gauge.gaugeNameKey !== spec.requiredGaugeNameKey) {
    return Math.max(1, Math.min(spec.maxCount, spec.baseCount))
  }
  const extra = Math.floor(Math.max(0, gauge.primaryValue) / Math.max(1, spec.pointsPerExtra))
  return Math.max(spec.baseCount, Math.min(spec.maxCount, spec.baseCount + extra))
}

function pickBarrageTier(
  tiers: readonly SkillSectGaugeBarrageTier[],
  index: number,
  total: number,
  random: () => number,
): SkillSectGaugeBarrageTier {
  const largeTier = tiers.find((t) => t.id === 'large') ?? tiers[tiers.length - 1]!
  if (index >= total - 1) return largeTier
  const r = random()
  const idx = Math.min(tiers.length - 1, Math.floor(r * tiers.length))
  return tiers[idx] ?? largeTier
}

function resolveBarrageAnchorPoint(
  player: PlayerActorState,
  stage: SkillStageDeliverySpec,
  aimPoint: WorldPoint | null,
  lockedTarget: WorldEnemyActor | null,
  aimAngleRad: number,
  zonePxPerMeter?: number,
): WorldPoint {
  if (lockedTarget && lockedTarget.actorState !== 'dead' && lockedTarget.combatEntity.alive) {
    return { x: lockedTarget.position.x, y: lockedTarget.position.y }
  }
  if (aimPoint) return { x: aimPoint.x, y: aimPoint.y }
  const offset = Math.max(48, stage.forwardGroundOffsetPx || 84)
  return worldAngleOffsetLogicalPoint(player.position, aimAngleRad, offset, zonePxPerMeter)
}

export function buildSectGaugeBarragePending(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly lockedTarget: WorldEnemyActor | null
  readonly aimPoint: WorldPoint | null
  readonly aimAngleRad: number
  readonly castGroupId: string
  readonly gauge: SectCombatGaugeSnapshot | null
  readonly animTimeScale?: number
  readonly zonePxPerMeter?: number
  readonly random?: () => number
}): PendingMultiHitStage[] {
  const spec = input.stage.sectGaugeBarrageSpec
  if (!spec) return []
  const rng = input.random ?? Math.random
  const palmCount = resolveSectGaugeBarrageCount(spec, input.gauge)
  const safeScale =
    input.skill.slotId === 'auto' && Number.isFinite(input.animTimeScale)
      ? Math.max(0.6, Math.min(2.0, input.animTimeScale!))
      : 1
  const anchor = resolveBarrageAnchorPoint(
    input.player, input.stage, input.aimPoint, input.lockedTarget, input.aimAngleRad, input.zonePxPerMeter,
  )
  const nearbyEnemies = input.enemies.filter(
    (e) =>
      e.actorState !== 'dead' &&
      e.combatEntity.alive &&
      isPointWithinWorldCirclePx46(anchor, e.position, spec.nearbyTargetSearchRadiusPx, input.zonePxPerMeter),
  )
  const overlapCounts = new Map<string, number>()
  const firstDelay = spec.firstDropDelaySec / safeScale
  const spanSec = Math.max(0, (spec.totalDurationSec - spec.firstDropDelaySec) / safeScale)
  const drops: PendingMultiHitStage[] = []

  for (let i = 0; i < palmCount; i += 1) {
    const isFinal = i === palmCount - 1
    const tier = pickBarrageTier(spec.sizeTiers, i, palmCount, rng)
    const frac = palmCount > 1 ? i / (palmCount - 1) : 0
    const delaySec = firstDelay + spanSec * frac
    const targetActor =
      isFinal && input.lockedTarget && input.lockedTarget.actorState !== 'dead' && input.lockedTarget.combatEntity.alive
        ? input.lockedTarget
        : nearbyEnemies.length > 0
          ? nearbyEnemies[i % nearbyEnemies.length]!
          : null
    const basePt = targetActor ? targetActor.position : anchor
    const maxScatter = isFinal ? Math.min(18, spec.scatterRadiusPx * 0.25) : spec.scatterRadiusPx
    const ang = rng() * Math.PI * 2
    const dist = maxScatter > 0 ? Math.sqrt(rng()) * maxScatter : 0
    const dropPoint =
      dist > 0.5
        ? worldAngleOffsetLogicalPoint(basePt, ang, dist, input.zonePxPerMeter)
        : { x: basePt.x, y: basePt.y }

    drops.push({
      skill: input.skill,
      stage: input.stage,
      aimPoint: { ...dropPoint },
      castGroupId: input.castGroupId,
      remainingDelaySec: Math.max(0.016, delaySec),
      aimAngleRad: input.aimAngleRad,
      isSectGaugeBarrageDrop: true,
      barrageDropPoint: dropPoint,
      barrageRadiusPx: tier.aoeRadiusPx,
      barragePowerRatio: tier.powerRatio,
      barrageBreakDamage: tier.breakDamage,
      barrageVfxScale: tier.vfxScale,
      barrageIsFinal: isFinal,
      barrageOverlapCounts: overlapCounts,
    })
  }
  return drops
}

export function executeSectGaugeBarrageDrop(input: {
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
  const spec = item.stage.sectGaugeBarrageSpec
  if (!spec || !player.combatEntity.alive) return
  const dropPt = item.barrageDropPoint ?? item.aimPoint ?? player.position
  const radiusPx = item.barrageRadiusPx ?? item.stage.defaultAoeRadiusPx
  const powerRatio = item.barragePowerRatio ?? item.stage.stagePowerRatio
  const breakDamage = item.barrageBreakDamage ?? item.stage.breakDamage ?? 6
  const isFinal = Boolean(item.barrageIsFinal)
  const targets = collisionWorld.queryActorsInCircle(dropPt, radiusPx, enemies)
  const hitGroupId = `hg_barrage_${item.castGroupId}_${input.nextSeq()}`
  const overlapCounts = item.barrageOverlapCounts

  for (const target of targets) {
    const prevHits = overlapCounts?.get(target.id) ?? 0
    const curveIdx = Math.min(spec.overlapDamageCurve.length - 1, prevHits)
    const overlapMult = spec.overlapDamageCurve[curveIdx] ?? 1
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
      postScaleDamageMultiplier: overlapMult,
      aimAngleRad: item.aimAngleRad ?? player.aimAngleRad,
      hitGroupId,
      castGroupId: item.castGroupId,
      playerSlice,
      worldSlice,
      nowMs,
    })
  }

  const seq = input.nextSeq()
  const vfx3d = isFinal ? spec.finalPalmVfx3d : spec.palmVfx3d
  const burstKind = isFinal ? spec.finalPalmBurstKind : spec.palmBurstKind
  input.pushVfx({
    id: `vfx_barrage_${seq}`,
    seq,
    kind: 'skill_burst',
    burstKind,
    vfxPackId: item.stage.vfx.vfxPackId,
    x: dropPt.x,
    y: dropPt.y,
    fromX: player.position.x,
    fromY: player.position.y,
    rotationRad: item.aimAngleRad ?? player.aimAngleRad,
    radiusPx,
    worldScale: item.barrageVfxScale ?? 1.0,
    anchorPlane: vfx3d.groundConform ? 'ground_25d' : 'body_25d',
    verticalOffsetPx: 0,
    element: item.skill.element,
    delayMs: 0,
    ttlMs: isFinal ? 680 : 540,
    vfx3d,
  })
  const audioId = isFinal && spec.finalPalmAudioId ? spec.finalPalmAudioId : (item.stage.vfx.audioId ?? item.skill.audioId)
  if (audioId) input.pushAudio(audioId, 'combat', 'play_sfx', nowMs, dropPt)
}
