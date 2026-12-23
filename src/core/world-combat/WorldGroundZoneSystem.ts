// Persistent clock-driven ground zone manager (Bagua arrays, Poison Miasma, Fire Seas,
// Peach Blossom arrays, Vajra rings). Enforces maxActivePerCaster and delegates all hits
// through CombatHitPipeline while applying DoTs, Slow, Armor Shred, and caster Ward regen.

import type { CombatContext, CombatEntity, CombatSkillDef, SkillGroundZoneSpec, SkillStageDeliverySpec } from '../contracts/combat'
import type { SkillVfxEvent, WorldGroundZoneVisualState } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

const GLOBAL_MAX_GROUND_ZONES = 16
const TRAP_CAPTURE_RADIUS_MULT = 1.05
const TRAP_CLAMP_RADIUS_MULT = 0.88
const TICK_EPSILON_SEC = 1e-6

export interface ActiveWorldGroundZone {
  readonly zoneId: string
  readonly ownerId: string
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly spec: SkillGroundZoneSpec
  readonly center: WorldPoint
  readonly trappedEnemyIds: Set<string>
  remainingSec: number
  tickAccumSec: number
  tickIndex: number
}

export interface GroundZoneHitEvent {
  readonly zone: ActiveWorldGroundZone
  readonly target: WorldEnemyActor
  readonly tickPowerMultiplier: number
  readonly applySeal: boolean
  readonly breakDamageOverride?: number
}

function isLivingZoneEnemy(enemy: WorldEnemyActor): boolean {
  return enemy.actorState !== 'dead' && enemy.combatEntity.alive && enemy.combatEntity.currentHp > 0
}

function captureAndClampZonePrisoners(
  zone: ActiveWorldGroundZone,
  enemies: readonly WorldEnemyActor[],
  collisionWorld?: WorldCollisionWorld,
): void {
  if (!zone.spec.trapEnemiesInside || zone.remainingSec <= TICK_EPSILON_SEC) return
  const captureRadius = zone.spec.radiusPx * TRAP_CAPTURE_RADIUS_MULT
  const clampRadius = zone.spec.radiusPx * TRAP_CLAMP_RADIUS_MULT

  for (const enemy of enemies) {
    if (!isLivingZoneEnemy(enemy)) {
      zone.trappedEnemyIds.delete(enemy.id)
      continue
    }
    const dx = enemy.position.x - zone.center.x
    const dy = enemy.position.y - zone.center.y
    const dist = Math.hypot(dx, dy)
    if (dist <= captureRadius) {
      zone.trappedEnemyIds.add(enemy.id)
    }
    if (!zone.trappedEnemyIds.has(enemy.id) || dist <= clampRadius || dist <= 1e-4) continue

    const desired = {
      x: zone.center.x + (dx / dist) * clampRadius,
      y: zone.center.y + (dy / dist) * clampRadius,
    }
    const clamped =
      collisionWorld && collisionWorld.isPointBlocked(desired.x, desired.y, 12)
        ? collisionWorld.clampWalkableStep(zone.center, desired, 12)
        : desired
    enemy.position.x = clamped.x
    enemy.position.y = clamped.y
  }
}

export class WorldGroundZoneSystem {
  private zones: ActiveWorldGroundZone[] = []
  private nextId = 0

  reset(): void {
    this.zones = []
  }

  getActiveCount(): number {
    return this.zones.length
  }

  clearZonesByOwnerId(ownerId: string): void {
    if (!ownerId || this.zones.length === 0) return
    this.zones = this.zones.filter((z) => z.ownerId !== ownerId)
  }

  clearZonesByOwnerIds(ownerIds: ReadonlySet<string>): void {
    if (ownerIds.size === 0 || this.zones.length === 0) return
    this.zones = this.zones.filter((z) => !ownerIds.has(z.ownerId))
  }

  spawnZone(input: {
    readonly ownerId: string
    readonly skill: CombatSkillDef
    readonly stage: SkillStageDeliverySpec
    readonly center: WorldPoint
    readonly enemies?: readonly WorldEnemyActor[]
    readonly collisionWorld?: WorldCollisionWorld
  }): ActiveWorldGroundZone | null {
    const spec = input.stage.groundZoneSpec
    if (!spec) return null

    const matching = this.zones.filter(
      (z) => z.ownerId === input.ownerId && z.spec.zoneVisualId === spec.zoneVisualId,
    )
    if (matching.length >= spec.maxActivePerCaster) {
      const oldest = matching[0]!
      this.zones = this.zones.filter((z) => z.zoneId !== oldest.zoneId)
    }
    if (this.zones.length >= GLOBAL_MAX_GROUND_ZONES) {
      this.zones.shift()
    }

    const zone: ActiveWorldGroundZone = {
      zoneId: `gz_${++this.nextId}`,
      ownerId: input.ownerId,
      skill: input.skill,
      stage: input.stage,
      spec,
      center: { x: input.center.x, y: input.center.y },
      trappedEnemyIds: new Set(),
      remainingSec: spec.durationSec,
      tickAccumSec: 0,
      tickIndex: 0,
    }
    if (input.enemies) {
      captureAndClampZonePrisoners(zone, input.enemies, input.collisionWorld)
    }
    this.zones.push(zone)
    return zone
  }

  enforceTrappedEnemies(enemies: readonly WorldEnemyActor[], collisionWorld: WorldCollisionWorld): void {
    if (this.zones.length === 0 || enemies.length === 0) return
    for (const zone of this.zones) {
      captureAndClampZonePrisoners(zone, enemies, collisionWorld)
    }
  }

  tick(input: {
    readonly dtSeconds: number
    readonly collisionWorld: WorldCollisionWorld
    readonly casterPos: WorldPoint
    readonly casterEntity: CombatEntity
    readonly enemies: readonly WorldEnemyActor[]
    readonly vitals: EntityVitalsSystem
    readonly timedStatuses: WorldTimedStatusSystem
    readonly combatContext?: CombatContext
    readonly nextSeq?: () => number
    readonly pushVfx?: (ev: SkillVfxEvent) => void
    readonly onZoneHitEnemy: (ev: GroundZoneHitEvent) => void
  }): void {
    const { dtSeconds, collisionWorld, casterPos, casterEntity, enemies, vitals, timedStatuses, onZoneHitEnemy } = input
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || this.zones.length === 0) return

    const survivors: ActiveWorldGroundZone[] = []
    for (const zone of this.zones) {
      captureAndClampZonePrisoners(zone, enemies, collisionWorld)
      zone.remainingSec -= dtSeconds
      zone.tickAccumSec += dtSeconds

      while (zone.tickAccumSec + TICK_EPSILON_SEC >= zone.spec.tickIntervalSec) {
        zone.tickAccumSec = Math.max(0, zone.tickAccumSec - zone.spec.tickIntervalSec)
        zone.tickIndex += 1
        this.executeZonePulse({
          zone,
          collisionWorld,
          casterPos,
          casterEntity,
          enemies,
          vitals,
          timedStatuses,
          combatContext: input.combatContext ?? 'pve',
          nextSeq: input.nextSeq,
          pushVfx: input.pushVfx,
          onZoneHitEnemy,
        })
      }

      if (zone.remainingSec > TICK_EPSILON_SEC) {
        survivors.push(zone)
      }
    }
    this.zones = survivors
  }

  getVisualStates(): WorldGroundZoneVisualState[] {
    return this.zones.map((z) => ({
      zoneId: z.zoneId,
      ownerId: z.ownerId,
      skillId: z.skill.skillId,
      zoneVisualId: z.spec.zoneVisualId,
      x: Math.round(z.center.x * 100) / 100,
      y: Math.round(z.center.y * 100) / 100,
      radiusPx: z.spec.radiusPx,
      remainingSec: Math.max(0, Math.round(z.remainingSec * 100) / 100),
      durationSec: z.spec.durationSec,
      element: z.skill.element,
      ...(z.stage.vfx.vfx3d ? { vfx3d: z.stage.vfx.vfx3d } : {}),
    }))
  }

  private emitZoneTickBurstVfx(
    zone: ActiveWorldGroundZone,
    casterPos: WorldPoint,
    nextSeq?: () => number,
    pushVfx?: (ev: SkillVfxEvent) => void,
  ): void {
    const burstKind = zone.spec.tickBurstKind
    if (!burstKind || !pushVfx || !nextSeq) return
    const seq = nextSeq()
    pushVfx({
      id: `vfx_gz_tick_${seq}`,
      seq,
      kind: 'skill_burst',
      burstKind,
      vfxPackId: zone.stage.vfx.vfxPackId ?? 'vfx_wuxing_burst',
      x: zone.center.x,
      y: zone.center.y,
      fromX: casterPos.x,
      fromY: casterPos.y,
      rotationRad: 0,
      radiusPx: zone.spec.radiusPx,
      worldScale: zone.stage.vfx.worldScale,
      anchorPlane: 'ground_25d',
      verticalOffsetPx: 0,
      element: zone.skill.element,
      amount: zone.tickIndex,
      delayMs: 0,
      ttlMs: 560,
      ...(zone.stage.vfx.vfx3d ? { vfx3d: { ...zone.stage.vfx.vfx3d, presetId: burstKind } } : {}),
    })
  }

  private executeZonePulse(input: {
    readonly zone: ActiveWorldGroundZone
    readonly collisionWorld: WorldCollisionWorld
    readonly casterPos: WorldPoint
    readonly casterEntity: CombatEntity
    readonly enemies: readonly WorldEnemyActor[]
    readonly vitals: EntityVitalsSystem
    readonly timedStatuses: WorldTimedStatusSystem
    readonly combatContext: CombatContext
    readonly nextSeq?: () => number
    readonly pushVfx?: (ev: SkillVfxEvent) => void
    readonly onZoneHitEnemy: (ev: GroundZoneHitEvent) => void
  }): void {
    const { zone, collisionWorld, casterPos, casterEntity, enemies, vitals, timedStatuses, combatContext, onZoneHitEnemy } = input
    const { spec } = zone

    // Hostile visual ground rings are driven against the player by WorldCombatActivityBridge.hostileZones.
    if (spec.zoneVisualId === 'enemy_poison_zone' || zone.ownerId !== casterEntity.id) return

    this.emitZoneTickBurstVfx(zone, casterPos, input.nextSeq, input.pushVfx)

    const applySeal = zone.tickIndex % spec.applySealEveryNTicks === 0
    const targets = collisionWorld.queryActorsInCircle(zone.center, spec.radiusPx, enemies)
    const debuffDuration = spec.tickIntervalSec + 0.35

    for (const target of targets) {
      onZoneHitEnemy({
        zone,
        target,
        tickPowerMultiplier: spec.tickPowerMultiplier,
        applySeal,
        breakDamageOverride: spec.breakDamagePerTick,
      })
      if (!target.combatEntity.alive) continue
      if (spec.dotSpec) {
        timedStatuses.applyDot({
          targetId: target.id,
          sourceId: zone.ownerId,
          spec: spec.dotSpec,
          sourceMight: casterEntity.stats.might,
          sourceAilmentPotencyPercent: casterEntity.stats.ailmentPotencyPercent,
          unresistable: timedStatuses.hasCasterUnresistableEffects(zone.ownerId),
        })
      }
      if ((spec.slowFraction ?? 0) > 0) {
        timedStatuses.applySlow(target.id, spec.slowFraction!, debuffDuration, combatContext)
      }
      if ((spec.armorShredFraction ?? 0) > 0) {
        timedStatuses.applyArmorShred(target.id, spec.armorShredFraction!, debuffDuration)
      }
    }

    if ((spec.wardRegenFraction ?? 0) > 0 && casterEntity.alive) {
      const distToCaster = Math.hypot(casterPos.x - zone.center.x, casterPos.y - zone.center.y)
      if (distToCaster <= spec.radiusPx + 16) {
        const wardAmt = Math.max(1, Math.round(casterEntity.maxHp * spec.wardRegenFraction!))
        if (casterEntity.stats.wardMax > 0) {
          vitals.grantWard(casterEntity, wardAmt, 'ward_grant', zone.skill.skillId)
        } else {
          vitals.grantExternalWard(casterEntity, wardAmt, zone.skill.skillId)
        }
      }
    }
  }
}
