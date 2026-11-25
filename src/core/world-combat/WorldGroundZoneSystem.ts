// Persistent clock-driven ground zone manager (Bagua arrays, Poison Miasma, Fire Seas,
// Peach Blossom arrays, Vajra rings). Enforces maxActivePerCaster and delegates all hits
// through CombatHitPipeline while applying DoTs, Slow, Armor Shred, and caster Ward regen.

import type { CombatContext, CombatEntity, CombatSkillDef, SkillGroundZoneSpec, SkillStageDeliverySpec } from '../contracts/combat'
import type { WorldGroundZoneVisualState } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

const GLOBAL_MAX_GROUND_ZONES = 16

export interface ActiveWorldGroundZone {
  readonly zoneId: string
  readonly ownerId: string
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly spec: SkillGroundZoneSpec
  readonly center: WorldPoint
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

export class WorldGroundZoneSystem {
  private zones: ActiveWorldGroundZone[] = []
  private nextId = 0

  reset(): void {
    this.zones = []
  }

  getActiveCount(): number {
    return this.zones.length
  }

  spawnZone(input: {
    readonly ownerId: string
    readonly skill: CombatSkillDef
    readonly stage: SkillStageDeliverySpec
    readonly center: WorldPoint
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
      remainingSec: spec.durationSec,
      tickAccumSec: 0,
      tickIndex: 0,
    }
    this.zones.push(zone)
    return zone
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
    readonly onZoneHitEnemy: (ev: GroundZoneHitEvent) => void
  }): void {
    const { dtSeconds, collisionWorld, casterPos, casterEntity, enemies, vitals, timedStatuses, onZoneHitEnemy } = input
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || this.zones.length === 0) return

    const survivors: ActiveWorldGroundZone[] = []
    for (const zone of this.zones) {
      zone.remainingSec -= dtSeconds
      zone.tickAccumSec += dtSeconds

      while (zone.tickAccumSec >= zone.spec.tickIntervalSec) {
        zone.tickAccumSec -= zone.spec.tickIntervalSec
        zone.tickIndex += 1
        this.executeZonePulse(
          zone,
          collisionWorld,
          casterPos,
          casterEntity,
          enemies,
          vitals,
          timedStatuses,
          input.combatContext ?? 'pve',
          onZoneHitEnemy,
        )
      }

      if (zone.remainingSec > 0) {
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

  private executeZonePulse(
    zone: ActiveWorldGroundZone,
    collisionWorld: WorldCollisionWorld,
    casterPos: WorldPoint,
    casterEntity: CombatEntity,
    enemies: readonly WorldEnemyActor[],
    vitals: EntityVitalsSystem,
    timedStatuses: WorldTimedStatusSystem,
    combatContext: CombatContext,
    onZoneHitEnemy: (ev: GroundZoneHitEvent) => void,
  ): void {
    const { spec } = zone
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
