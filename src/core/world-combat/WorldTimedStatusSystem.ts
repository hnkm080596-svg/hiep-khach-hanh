// Clock-driven timed combat status system: DoTs (via CombatHitPipeline.applyDotDamage),
// Slow, Heal-Cut, Armor-Shred, Attack-Slow (cam_cong), Knockback, Stagger, Posture-Break Stun,
// and caster temp buffs. Pure deterministic simulation with zero Date.now() or skillId branching.

import {
  isPvpCombatContext, type CombatContext, type CombatEntity, type DebuffVisualKind,
  type SkillDotSpec, type SkillMaxHpShredSpec, type SkillSlotId, type SkillVortexPullSpec,
} from '../contracts/combat'
import type { StatModifier } from '../contracts/stats'
import type { ActorDebuffVisual } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { WorldCasterBuffTracker, type ActiveTransformVisualState, type CasterTempBuffInput } from './WorldCasterBuffTracker'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldVortexPullTracker } from './WorldVortexPullTracker'

export type { ActiveTransformVisualState, CasterTempBuffInput }

const DOT_TICK_INTERVAL_SEC = 0.5
const MAX_SLOW_PVE = 0.4
const MAX_SLOW_PVP = 0.35
const MAX_HEAL_CUT = 0.45
const MAX_ARMOR_SHRED = 0.25
const MAX_ATTACK_SLOW = 0.4
const PVP_KNOCKBACK_DR_SEC = 2.0

interface ActiveDotEntry {
  readonly targetId: string; readonly sourceId: string; readonly effectId: string
  dpsMightRatio: number; sourceMight: number; sourceAilmentPotencyPercent: number; damageMultiplier: number
  remainingSec: number; tickAccumSec: number; stacks: number; readonly maxStacks: number
  healCutFraction: number; unresistable?: boolean
}

interface MaxHpShredEntry {
  readonly debuffId: string; readonly visualKind: DebuffVisualKind
  stacks: number; readonly maxStacks: number; readonly reductionPerStack: number
  effectiveReductionFraction: number; readonly clearsOutOfCombat: boolean; unresistable: boolean
}

interface TargetDebuffEntry {
  slowFraction: number; slowRemainingSec: number
  healCutFraction: number; healCutRemainingSec: number
  armorShredFraction: number; armorShredRemainingSec: number
  attackSlowFraction: number; attackSlowRemainingSec: number
  staggerRemainingSec: number; knockbackDrRemainingSec: number; postureImmunityRemainingSec: number
  maxHpShred?: MaxHpShredEntry
}

function emptyTargetDebuff(): TargetDebuffEntry {
  return {
    slowFraction: 0, slowRemainingSec: 0, healCutFraction: 0, healCutRemainingSec: 0,
    armorShredFraction: 0, armorShredRemainingSec: 0, attackSlowFraction: 0, attackSlowRemainingSec: 0,
    staggerRemainingSec: 0, knockbackDrRemainingSec: 0, postureImmunityRemainingSec: 0,
  }
}

export class WorldTimedStatusSystem {
  private readonly dots = new Map<string, ActiveDotEntry>()
  private readonly debuffs = new Map<string, TargetDebuffEntry>()
  private readonly casterBuffs = new WorldCasterBuffTracker()
  private readonly vortexPulls = new WorldVortexPullTracker()

  reset(): void {
    this.dots.clear(); this.debuffs.clear(); this.casterBuffs.reset(); this.vortexPulls.reset()
  }

  clearTarget(targetId: string): void {
    this.debuffs.delete(targetId); this.vortexPulls.clearTarget(targetId)
    for (const [key, entry] of this.dots.entries()) {
      if (entry.targetId === targetId) this.dots.delete(key)
    }
  }

  startVortexPull(input: { readonly spec: SkillVortexPullSpec; readonly center: WorldPoint; readonly enemies: readonly WorldEnemyActor[] }): void {
    this.vortexPulls.start(input)
  }

  applyDot(input: {
    readonly targetId: string; readonly sourceId: string; readonly spec: SkillDotSpec
    readonly sourceMight: number; readonly sourceAilmentPotencyPercent: number
    readonly damageMultiplier?: number; readonly unresistable?: boolean
  }): void {
    const { targetId, sourceId, spec } = input
    const key = `${targetId}|${spec.effectId}`
    const existing = this.dots.get(key)
    const dmgMult = Math.max(0.25, input.damageMultiplier ?? 1)
    if (existing) {
      existing.stacks = Math.min(spec.maxStacks, existing.stacks + 1)
      existing.remainingSec = Math.max(existing.remainingSec, spec.durationSec)
      existing.sourceMight = Math.max(existing.sourceMight, input.sourceMight)
      existing.dpsMightRatio = Math.max(existing.dpsMightRatio, spec.dpsMightRatio)
      existing.sourceAilmentPotencyPercent = Math.max(existing.sourceAilmentPotencyPercent, input.sourceAilmentPotencyPercent)
      existing.damageMultiplier = Math.max(existing.damageMultiplier, dmgMult)
      existing.healCutFraction = Math.max(existing.healCutFraction, spec.healCutFraction ?? 0)
      if (input.unresistable) existing.unresistable = true
    } else {
      this.dots.set(key, {
        targetId, sourceId, effectId: spec.effectId,
        dpsMightRatio: spec.dpsMightRatio,
        sourceMight: Math.max(1, input.sourceMight),
        sourceAilmentPotencyPercent: Math.max(0, input.sourceAilmentPotencyPercent),
        damageMultiplier: dmgMult,
        remainingSec: spec.durationSec,
        tickAccumSec: 0,
        stacks: 1,
        maxStacks: spec.maxStacks,
        healCutFraction: spec.healCutFraction ?? 0,
        unresistable: Boolean(input.unresistable),
      })
    }
    if ((spec.healCutFraction ?? 0) > 0) this.applyHealCut(targetId, spec.healCutFraction!, spec.durationSec)
  }

  applySlow(targetId: string, fraction: number, durationSec: number, combatContext: CombatContext = 'pve'): void {
    if (!Number.isFinite(fraction) || fraction <= 0 || durationSec <= 0) return
    const cap = isPvpCombatContext(combatContext) ? MAX_SLOW_PVP : MAX_SLOW_PVE
    const entry = this.getOrCreateDebuff(targetId)
    entry.slowFraction = Math.max(entry.slowFraction, Math.min(cap, fraction))
    entry.slowRemainingSec = Math.max(entry.slowRemainingSec, durationSec)
  }

  applyHealCut(targetId: string, fraction: number, durationSec: number): void {
    if (!Number.isFinite(fraction) || fraction <= 0 || durationSec <= 0) return
    const entry = this.getOrCreateDebuff(targetId)
    entry.healCutFraction = Math.max(entry.healCutFraction, Math.min(MAX_HEAL_CUT, fraction))
    entry.healCutRemainingSec = Math.max(entry.healCutRemainingSec, durationSec)
  }

  applyArmorShred(targetId: string, fraction: number, durationSec: number): void {
    if (!Number.isFinite(fraction) || fraction <= 0 || durationSec <= 0) return
    const entry = this.getOrCreateDebuff(targetId)
    entry.armorShredFraction = Math.max(entry.armorShredFraction, Math.min(MAX_ARMOR_SHRED, fraction))
    entry.armorShredRemainingSec = Math.max(entry.armorShredRemainingSec, durationSec)
  }

  applyAttackSlow(targetId: string, fraction: number, durationSec: number): void {
    if (!Number.isFinite(fraction) || fraction <= 0 || durationSec <= 0) return
    const entry = this.getOrCreateDebuff(targetId)
    entry.attackSlowFraction = Math.max(entry.attackSlowFraction, Math.min(MAX_ATTACK_SLOW, fraction))
    entry.attackSlowRemainingSec = Math.max(entry.attackSlowRemainingSec, durationSec)
  }

  applyKnockback(input: {
    readonly target: WorldEnemyActor
    readonly aimAngleRad: number
    readonly knockbackPx: number
    readonly collisionWorld: WorldCollisionWorld
    readonly combatContext?: CombatContext
  }): boolean {
    const { target, aimAngleRad, knockbackPx, collisionWorld } = input
    if (!Number.isFinite(knockbackPx) || knockbackPx <= 0) return false
    if (target.combatEntity.isBoss || target.spawnSpec.isImmortalDummy || !target.combatEntity.alive) return false
    const isPvp = isPvpCombatContext(input.combatContext)
    const debuff = this.getOrCreateDebuff(target.id)
    if (isPvp && debuff.knockbackDrRemainingSec > 0) return false

    const scale = target.combatEntity.isElite || isPvp ? 0.5 : 1.0
    const dist = Math.min(90, knockbackPx) * scale
    const desired = { x: target.position.x + Math.cos(aimAngleRad) * dist, y: target.position.y + Math.sin(aimAngleRad) * dist }
    const clamped = collisionWorld.clampWalkableStep(target.position, desired, 14)
    target.position.x = clamped.x
    target.position.y = clamped.y
    if (isPvp) debuff.knockbackDrRemainingSec = PVP_KNOCKBACK_DR_SEC
    return true
  }

  applyStagger(input: { readonly target: WorldEnemyActor; readonly staggerSec: number }): boolean {
    const { target, staggerSec } = input
    if (!Number.isFinite(staggerSec) || staggerSec <= 0) return false
    if (target.combatEntity.isBoss || target.spawnSpec.isImmortalDummy || !target.combatEntity.alive) return false
    return this.interruptAndStagger(target, Math.min(0.75, staggerSec))
  }

  // Posture Break (Vo The) stun: interrupts windup and stuns even Elites & Bosses for durationSec.
  applyPostureBreakStun(target: WorldEnemyActor, durationSec = 1.8): boolean {
    if (!Number.isFinite(durationSec) || durationSec <= 0) return false
    if (target.spawnSpec.isImmortalDummy || !target.combatEntity.alive) return false
    return this.interruptAndStagger(target, Math.min(5.0, durationSec))
  }

  applyPostureImmunity(targetId: string, durationSec: number): void {
    if (!Number.isFinite(durationSec) || durationSec <= 0) return
    const entry = this.getOrCreateDebuff(targetId)
    entry.postureImmunityRemainingSec = Math.max(entry.postureImmunityRemainingSec, durationSec)
  }

  isPostureImmune(targetId: string): boolean {
    return (this.debuffs.get(targetId)?.postureImmunityRemainingSec ?? 0) > 0
  }

  applyCasterTempBuff(input: CasterTempBuffInput): void { this.casterBuffs.apply(input) }
  clearCasterTempBuff(casterId: string, buffId: string): void { this.casterBuffs.clear(casterId, buffId) }
  getCasterDamageMultiplier(casterId: string): number { return this.casterBuffs.getCasterDamageMultiplier(casterId) }
  getCasterNonLethalFloorHp(casterId: string): number { return this.casterBuffs.getCasterNonLethalFloorHp(casterId) }
  getCasterSelfNonLethalFloorHp(casterId: string): number { return this.casterBuffs.getCasterSelfNonLethalFloorHp(casterId) }
  hasCasterUnresistableEffects(casterId: string): boolean { return this.casterBuffs.hasCasterUnresistableEffects(casterId) }
  getCasterOnHitMaxHpShredSpec(casterId: string): SkillMaxHpShredSpec | null { return this.casterBuffs.getCasterOnHitMaxHpShredSpec(casterId) }
  getActiveSlotOverrideSkillId(casterId: string, slotId: SkillSlotId): string | null { return this.casterBuffs.getActiveSlotOverrideSkillId(casterId, slotId) }
  getActiveSlotOverrides(casterId: string): Partial<Readonly<Record<SkillSlotId, string>>> | undefined { return this.casterBuffs.getActiveSlotOverrides(casterId) }
  getActiveTransformVisual(casterId: string): ActiveTransformVisualState | null { return this.casterBuffs.getActiveTransformVisual(casterId) }

  applyMaxHpShred(
    target: WorldEnemyActor,
    spec: SkillMaxHpShredSpec,
    vitals: EntityVitalsSystem,
    addStacks = 1,
    unresistable = false,
  ): number {
    if (!target.combatEntity.alive || addStacks <= 0) return 0
    const entry = this.getOrCreateDebuff(target.id)
    const prev = entry.maxHpShred
    if (prev && prev.debuffId === spec.debuffId) {
      prev.stacks = Math.min(spec.maxStacks, prev.stacks + addStacks)
      if (unresistable) prev.unresistable = true
    } else {
      entry.maxHpShred = {
        debuffId: spec.debuffId,
        visualKind: spec.visualKind,
        stacks: Math.min(spec.maxStacks, addStacks),
        maxStacks: spec.maxStacks,
        reductionPerStack: spec.reductionPerStack,
        effectiveReductionFraction: 0,
        clearsOutOfCombat: spec.clearsOutOfCombat,
        unresistable,
      }
    }
    const curr = entry.maxHpShred!
    const resistScale = curr.unresistable ? 1 : Math.max(0.25, 1 - target.combatEntity.stats.ailmentResistPercent)
    curr.effectiveReductionFraction = Math.min(0.75, curr.stacks * curr.reductionPerStack * resistScale)
    vitals.setEffectiveMaxHpReduction(target.combatEntity, curr.effectiveReductionFraction, curr.debuffId)
    return curr.stacks
  }

  clearOutOfCombatDebuffs(target: WorldEnemyActor, vitals: EntityVitalsSystem): void {
    const d = this.debuffs.get(target.id)
    if (d?.maxHpShred?.clearsOutOfCombat) d.maxHpShred = undefined
    if ((target.combatEntity.effectiveMaxHpReductionFraction ?? 0) > 0) {
      vitals.setEffectiveMaxHpReduction(target.combatEntity, 0, 'out_of_combat')
    }
  }

  getTargetDebuffVisuals(targetId: string): ActorDebuffVisual[] {
    const shred = this.debuffs.get(targetId)?.maxHpShred
    if (!shred || shred.stacks <= 0) return []
    return [
      {
        debuffId: shred.debuffId,
        visualKind: shred.visualKind,
        stacks: shred.stacks,
        maxStacks: shred.maxStacks,
        completed: shred.stacks >= shred.maxStacks,
        maxHpReductionPercent: Math.round(shred.effectiveReductionFraction * 100),
      },
    ]
  }

  getArmorShredFraction(targetId: string): number {
    const d = this.debuffs.get(targetId)
    return d && d.armorShredRemainingSec > 0 ? Math.min(MAX_ARMOR_SHRED, d.armorShredFraction) : 0
  }

  getSlowFraction(targetId: string, combatContext: CombatContext = 'pve'): number {
    const d = this.debuffs.get(targetId)
    return d && d.slowRemainingSec > 0 ? Math.min(isPvpCombatContext(combatContext) ? MAX_SLOW_PVP : MAX_SLOW_PVE, d.slowFraction) : 0
  }

  getHealCutFraction(targetId: string): number {
    const d = this.debuffs.get(targetId)
    return d && d.healCutRemainingSec > 0 ? Math.min(MAX_HEAL_CUT, d.healCutFraction) : 0
  }

  getAttackSlowFraction(targetId: string): number {
    const d = this.debuffs.get(targetId)
    return d && d.attackSlowRemainingSec > 0 ? Math.min(MAX_ATTACK_SLOW, d.attackSlowFraction) : 0
  }

  isStaggered(targetId: string): boolean {
    return Boolean(this.debuffs.get(targetId)?.staggerRemainingSec) || this.vortexPulls.isBeingPulled(targetId)
  }

  getActiveDotStacks(targetId: string, effectId?: string): number {
    let total = 0
    for (const entry of this.dots.values()) {
      if (entry.targetId === targetId && (!effectId || entry.effectId === effectId)) total += entry.stacks
    }
    return total
  }

  getPeriodicDamageMultiplier(casterId: string, effectId: string): number {
    return this.casterBuffs.getPeriodicDamageMultiplier(casterId, effectId)
  }

  getActiveCasterStatModifiers(casterId: string): StatModifier[] {
    return this.casterBuffs.getActiveCasterStatModifiers(casterId)
  }

  tick(input: {
    readonly dtSeconds: number
    readonly enemies: readonly WorldEnemyActor[]
    readonly playerEntity?: CombatEntity
    readonly playerPosition?: WorldPoint
    readonly collisionWorld?: WorldCollisionWorld
    readonly hitPipeline: CombatHitPipeline
    readonly onDotTickApplied?: (target: WorldEnemyActor, effectId: string, hpLost: number) => void
  }): void {
    const { dtSeconds, enemies, hitPipeline, onDotTickApplied } = input
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return

    this.stepDebuffTimers(dtSeconds)
    this.casterBuffs.stepTimers(dtSeconds)
    this.vortexPulls.step({ dtSeconds, enemies, liveCenter: input.playerPosition, collisionWorld: input.collisionWorld })

    const enemyById = new Map(enemies.map((e) => [e.id, e]))
    for (const [key, dot] of this.dots.entries()) {
      const targetActor = enemyById.get(dot.targetId)
      if (!targetActor || !targetActor.combatEntity.alive || targetActor.actorState === 'dead') {
        this.dots.delete(key); continue
      }
      dot.remainingSec -= dtSeconds
      dot.tickAccumSec += dtSeconds
      while (dot.tickAccumSec >= DOT_TICK_INTERVAL_SEC && targetActor.combatEntity.alive) {
        dot.tickAccumSec -= DOT_TICK_INTERVAL_SEC
        const periodicMult = this.getPeriodicDamageMultiplier(dot.sourceId, dot.effectId)
        const casterDmgMult = this.getCasterDamageMultiplier(dot.sourceId)
        const minTargetHp = this.getCasterNonLethalFloorHp(dot.sourceId)
        const resistMult = dot.unresistable ? 1 : Math.max(0.25, 1 - targetActor.combatEntity.stats.ailmentResistPercent)
        const rawTick =
          dot.sourceMight * dot.dpsMightRatio * dot.stacks * DOT_TICK_INTERVAL_SEC *
          dot.damageMultiplier * periodicMult * casterDmgMult * (1 + dot.sourceAilmentPotencyPercent) * resistMult
        const hpLost = hitPipeline.applyDotDamage(targetActor.combatEntity, rawTick, dot.sourceId, dot.effectId, minTargetHp)
        onDotTickApplied?.(targetActor, dot.effectId, hpLost)
      }
      if (dot.remainingSec <= 0) this.dots.delete(key)
    }
  }

  private interruptAndStagger(target: WorldEnemyActor, sec: number): boolean {
    const entry = this.getOrCreateDebuff(target.id)
    entry.staggerRemainingSec = Math.max(entry.staggerRemainingSec, sec)
    if (target.actorState === 'windup') { target.actorState = 'chase'; target.windupElapsedSec = 0 }
    target.basicCooldownRemainingSec = Math.max(target.basicCooldownRemainingSec, sec)
    return true
  }

  private getOrCreateDebuff(targetId: string): TargetDebuffEntry {
    const existing = this.debuffs.get(targetId)
    if (existing) return existing
    const fresh = emptyTargetDebuff(); this.debuffs.set(targetId, fresh); return fresh
  }

  private stepDebuffTimers(dtSeconds: number): void {
    for (const [id, d] of this.debuffs.entries()) {
      d.slowRemainingSec = Math.max(0, d.slowRemainingSec - dtSeconds)
      d.healCutRemainingSec = Math.max(0, d.healCutRemainingSec - dtSeconds)
      d.armorShredRemainingSec = Math.max(0, d.armorShredRemainingSec - dtSeconds)
      d.attackSlowRemainingSec = Math.max(0, d.attackSlowRemainingSec - dtSeconds)
      d.staggerRemainingSec = Math.max(0, d.staggerRemainingSec - dtSeconds)
      d.knockbackDrRemainingSec = Math.max(0, d.knockbackDrRemainingSec - dtSeconds)
      d.postureImmunityRemainingSec = Math.max(0, d.postureImmunityRemainingSec - dtSeconds)
      if (d.slowRemainingSec === 0) d.slowFraction = 0
      if (d.healCutRemainingSec === 0) d.healCutFraction = 0
      if (d.armorShredRemainingSec === 0) d.armorShredFraction = 0
      if (d.attackSlowRemainingSec === 0) d.attackSlowFraction = 0
      const totalRem = d.slowRemainingSec + d.healCutRemainingSec + d.armorShredRemainingSec + d.attackSlowRemainingSec + d.staggerRemainingSec + d.knockbackDrRemainingSec + d.postureImmunityRemainingSec
      if (!d.maxHpShred && totalRem === 0) this.debuffs.delete(id)
    }
  }
}
