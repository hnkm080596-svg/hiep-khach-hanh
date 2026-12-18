// Declarative runtime effect tracker for all 33 Wuxia v3.4 active skills
// (6 Origin Basic Cao Cap evolutions, 4 Than Phap combos/wards/dodges, 23 Manual Auto effects).
// Zero skillId branching; sole vitals writer is EntityVitalsSystem.

import {
  V34_MARTIAL_SKILL_SPECS_BY_ID,
  type V34FinalRepeatPulseClimaxSpec,
  type V34SelfStackBuffEffect,
  type V34SkillEffectSpec,
} from '../../data/xinfa/v34MartialSkillSpecs'
import { resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import { buildEntityAssembledStatsFromResolved, resolveWuxiaAuxBonusHit } from '../combat/assembledCombatAdapter'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { StatModifier } from '../contracts/stats'
import type { ActorDebuffVisual, SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type { MartialSkillTier } from '../xinfa/XinfaContracts'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  isPointWithinWorldCirclePx46,
  px46ToMeters,
  worldMeterDistanceAlongLogicalAnglePx,
} from './spatial/worldCombatMeters'
import { buildCalloutVfxEvent, buildParryClashVfxEvent } from './WorldCombatActionRules'
import {
  buildClimaxStagePatch,
  resolveStageGeometryOverride,
  resolveStageProjectileBonus,
} from './WorldCombatClimaxPatchHelper'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

const CAO_CAP_MIN_LEVEL = 5
const DEFAULT_TARGET_STACK_DECAY_SEC = 8.0

interface ActiveSelfStackBuff {
  readonly spec: V34SelfStackBuffEffect
  stacks: number
  remainingSec: number
}
interface ActiveTargetStackState {
  readonly targetId: string
  readonly stackKey: string
  stacks: number
  readonly maxStacks: number
  remainingSec: number
}
interface ActiveProjectileGuard { remainingSec: number; radiusPx: number; arcAngleDeg: number }

export interface V34TargetStackVisual {
  readonly stackKey: string
  readonly stacks: number
  readonly maxStacks: number
  readonly remainingSec: number
}

export interface V34PreHitBonusOutput {
  readonly extraDamageMult: number; readonly extraCritRate: number
  readonly extraArmorPierce: number; readonly breakDamageMult: number
}
export interface V34AgileChainOutcome {
  readonly mpCostMultiplier: number; readonly distanceMultiplier: number; readonly chained: boolean
  readonly castCount: number
}

export interface V34RepeatPulseOverride {
  readonly aoeRadiusPx?: number
  readonly worldScale?: number
  readonly climax?: V34FinalRepeatPulseClimaxSpec
  readonly useStageVfxOnNonFinal: boolean
}

function getEffects(skillId: string): V34SkillEffectSpec | undefined {
  return V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId)?.effects
}

function normalizeCastGroupIdForSkill(skillId: string, castGroupId: string | undefined): string | undefined {
  if (!castGroupId || !castGroupId.endsWith('_sec_proj')) return castGroupId
  const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId)
  if (spec) {
    for (const st of spec.stages) {
      const suffix = `_${st.stageId}_sec_proj`
      if (castGroupId.endsWith(suffix)) return castGroupId.slice(0, -suffix.length)
    }
  }
  return castGroupId.replace(/_sec_proj$/, '')
}

export function resolveV34RepeatPulseOverride(skillId: string, isFinalPulse: boolean): V34RepeatPulseOverride {
  const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId)
  if (!spec) return { useStageVfxOnNonFinal: false }
  const climax = spec.finalRepeatPulseClimax
  const finalRadius = climax?.aoeRadiusPx ?? spec.finalRepeatPulseAoeRadiusPx
  const hasFinalRadius = finalRadius !== undefined
  if (!isFinalPulse) {
    return { useStageVfxOnNonFinal: hasFinalRadius }
  }
  return {
    ...(hasFinalRadius ? { aoeRadiusPx: finalRadius } : {}),
    ...(climax?.worldScale !== undefined
      ? { worldScale: climax.worldScale }
      : spec.finalRepeatPulseWorldScale !== undefined
        ? { worldScale: spec.finalRepeatPulseWorldScale }
        : {}),
    ...(climax ? { climax } : {}),
    useStageVfxOnNonFinal: false,
  }
}

export function resolveEffectiveV34CastStage(
  skill: CombatSkillDef, stage: SkillStageDeliverySpec, skillLevel: number, dashDistanceMult = 1, castCount?: number,
): SkillStageDeliverySpec {
  const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(skill.skillId)
  const caoCap = skillLevel >= CAO_CAP_MIN_LEVEL ? spec?.effects?.caoCap : undefined
  const tierBonus = resolveV34SkillTierBonus(skill.skillId, skillLevel)
  const climaxSpec = spec?.everyNthCastClimax
  const activeClimax = climaxSpec && climaxSpec.everyN > 0 && (castCount ?? 0) > 0 && (castCount ?? 0) % climaxSpec.everyN === 0 ? climaxSpec : undefined
  const totalDashMult = dashDistanceMult * (1 + (tierBonus?.dashDistanceBonusFraction ?? 0))
  const needDashScale = totalDashMult !== 1 && stage.dashDistancePx !== undefined
  if (!caoCap && !tierBonus && !needDashScale && !activeClimax) return stage

  const nextProj = resolveStageProjectileBonus(stage, caoCap, activeClimax, tierBonus)
  const { nextRadiusPx, nextArcAngle } = resolveStageGeometryOverride(stage, caoCap, activeClimax, tierBonus)
  const nextIFrameSec = tierBonus?.iFrameBonusSec && stage.iFrameDurationSec !== undefined
    ? Number((stage.iFrameDurationSec + tierBonus.iFrameBonusSec).toFixed(3))
    : undefined
  return {
    ...stage,
    ...(nextArcAngle !== undefined ? { arcAngleDeg: nextArcAngle } : {}),
    ...(nextRadiusPx !== undefined ? { defaultAoeRadiusPx: nextRadiusPx } : {}),
    ...(nextProj ? { projectileSpec: nextProj } : {}),
    ...(needDashScale ? { dashDistancePx: Math.round(stage.dashDistancePx! * totalDashMult) } : {}),
    ...(nextIFrameSec !== undefined ? { iFrameDurationSec: nextIFrameSec } : {}),
    ...buildClimaxStagePatch(stage, activeClimax),
  }
}

export function applyV34TierBonusesToTrailingStages<T extends { readonly stage: SkillStageDeliverySpec }>(
  pending: readonly T[],
  skill: CombatSkillDef,
  skillLevel: number,
  alreadyScaledStageId: string,
): T[] {
  if (pending.length === 0) return [...pending]
  const secStageId = `${alreadyScaledStageId}_sec_proj`
  return pending.map((item) => {
    if (item.stage.stageId === alreadyScaledStageId || item.stage.stageId === secStageId) return item
    const scaled = resolveEffectiveV34CastStage(skill, item.stage, skillLevel)
    return scaled === item.stage ? item : { ...item, stage: scaled }
  })
}

export class WorldMartialSkillEffectsV34 {
  private readonly selfStacks = new Map<string, ActiveSelfStackBuff>()
  private readonly targetStacks = new Map<string, ActiveTargetStackState>()
  private readonly targetCastStackCounts = new Map<string, number>()
  private readonly castHitCounts = new Map<string, number>()
  private readonly skillCastCounts = new Map<string, number>()
  private readonly castWardGranted = new Set<string>()
  private readonly castMpRestoredGroups = new Set<string>()
  private readonly agileChainTimers = new Map<string, number>()
  private externalWardExpirySec = 0
  private v34ExternalWardAmount = 0
  private lastObservedTotalExternalWard = 0
  private projectileGuard: ActiveProjectileGuard | null = null

  reset(): void {
    this.selfStacks.clear(); this.targetStacks.clear(); this.targetCastStackCounts.clear(); this.castHitCounts.clear(); this.skillCastCounts.clear()
    this.castWardGranted.clear(); this.castMpRestoredGroups.clear(); this.agileChainTimers.clear()
    this.externalWardExpirySec = 0; this.v34ExternalWardAmount = 0
    this.lastObservedTotalExternalWard = 0; this.projectileGuard = null
  }

  private syncObservedExternalWard(player: PlayerActorState): number {
    const curTotal = Math.max(0, player.combatEntity.externalWard?.amount ?? 0)
    if (this.v34ExternalWardAmount > 0 && curTotal < this.lastObservedTotalExternalWard) {
      const absorbed = this.lastObservedTotalExternalWard - curTotal
      this.v34ExternalWardAmount = Math.max(0, this.v34ExternalWardAmount - absorbed)
    }
    this.v34ExternalWardAmount = Math.min(this.v34ExternalWardAmount, curTotal)
    this.lastObservedTotalExternalWard = curTotal
    return curTotal
  }

  private grantTrackedExternalWard(
    player: PlayerActorState, vitals: EntityVitalsSystem, amount: number, durationSec: number, sourceId: string,
  ): void {
    this.syncObservedExternalWard(player)
    if (amount <= 0) return
    const before = player.combatEntity.externalWard?.amount ?? 0
    vitals.grantExternalWard(player.combatEntity, amount, sourceId)
    const after = player.combatEntity.externalWard?.amount ?? 0
    const actualGain = Math.max(0, after - before)
    this.lastObservedTotalExternalWard = after
    if (actualGain > 0) {
      this.v34ExternalWardAmount += actualGain
      this.externalWardExpirySec = Math.max(this.externalWardExpirySec, durationSec)
    } else if (this.v34ExternalWardAmount > 0) {
      this.externalWardExpirySec = Math.max(this.externalWardExpirySec, durationSec)
    }
  }

  clearTarget(targetId: string): void {
    const prefix = `${targetId}|`
    for (const key of this.targetStacks.keys()) if (key.startsWith(prefix)) this.targetStacks.delete(key)
    const castMarker = `|${targetId}|`
    for (const key of this.targetCastStackCounts.keys()) if (key.includes(castMarker)) this.targetCastStackCounts.delete(key)
  }

  getSkillCastCount(skillId: string): number {
    return this.skillCastCounts.get(skillId) ?? 0
  }

  peekAgileChainCombo(skillId: string): V34AgileChainOutcome {
    const castCount = this.skillCastCounts.get(skillId) ?? 0
    const chain = getEffects(skillId)?.agileChainCombo
    if (!chain || (this.agileChainTimers.get(skillId) ?? 0) <= 0.001) {
      return { mpCostMultiplier: 1, distanceMultiplier: 1, chained: false, castCount }
    }
    return { mpCostMultiplier: chain.mpCostMultiplier, distanceMultiplier: 1 + chain.distanceBonusFraction, chained: true, castCount }
  }

  onCastStarted(input: {
    readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
    readonly player: PlayerActorState; readonly vitals: EntityVitalsSystem; readonly skillLevel?: number
  }): V34AgileChainOutcome {
    const { skill, stage, player, vitals } = input
    if (skill.slotId !== 'auto' && skill.slotId !== 'agile') {
      return { mpCostMultiplier: 1, distanceMultiplier: 1, chained: false, castCount: this.skillCastCounts.get(skill.skillId) ?? 0 }
    }
    const nextCastCount = (this.skillCastCounts.get(skill.skillId) ?? 0) + 1
    this.skillCastCounts.set(skill.skillId, nextCastCount)
    const eff = getEffects(skill.skillId)
    const tierBonus = resolveV34SkillTierBonus(skill.skillId, input.skillLevel ?? 1)
    let chainOut: V34AgileChainOutcome = { mpCostMultiplier: 1, distanceMultiplier: 1, chained: false, castCount: nextCastCount }
    if (eff?.agileChainCombo) {
      if ((this.agileChainTimers.get(skill.skillId) ?? 0) > 0.001) {
        chainOut = { mpCostMultiplier: eff.agileChainCombo.mpCostMultiplier, distanceMultiplier: 1 + eff.agileChainCombo.distanceBonusFraction, chained: true, castCount: nextCastCount }
        this.agileChainTimers.delete(skill.skillId)
      } else {
        this.agileChainTimers.set(skill.skillId, eff.agileChainCombo.windowSec)
      }
    }
    const baseCastMp = eff?.restoreMaxMpFractionOnCast && player.combatEntity.maxMp > 0
      ? Math.max(1, Math.round(player.combatEntity.maxMp * eff.restoreMaxMpFractionOnCast))
      : 0
    const tierCastMp = tierBonus?.restoreMpOnCastFlat ?? 0
    if (baseCastMp + tierCastMp > 0) {
      vitals.applyRealtimeRegen(player.combatEntity, { mp: baseCastMp + tierCastMp }, skill.skillId)
    }
    const wardFrac = (eff?.externalWardOnCast?.maxHpFraction ?? 0) + (tierBonus?.externalWardMaxHpBonusFraction ?? 0)
    if (wardFrac > 0 && player.combatEntity.maxHp > 0) {
      const amt = Math.max(1, Math.round(player.combatEntity.maxHp * wardFrac))
      this.grantTrackedExternalWard(player, vitals, amt, eff?.externalWardOnCast?.durationSec ?? 3.0, skill.skillId)
    }
    if (eff?.selfStackBuffOnCast) this.addSelfStack(eff.selfStackBuffOnCast)
    if (stage.deflectHostileProjectilesWindowSec && stage.deflectHostileProjectilesWindowSec > 0) {
      this.projectileGuard = { remainingSec: stage.deflectHostileProjectilesWindowSec, radiusPx: Math.max(120, stage.defaultAoeRadiusPx + 18), arcAngleDeg: 160 }
    }
    return chainOut
  }

  evaluatePreHit(input: {
    readonly skillId: string; readonly skillSlotId?: string; readonly skillLevel: number; readonly skillTier?: MartialSkillTier
    readonly stage?: SkillStageDeliverySpec
    readonly player: PlayerActorState; readonly target: WorldEnemyActor; readonly stageHitTargetCount?: number
  }): V34PreHitBonusOutput {
    if (input.skillSlotId && input.skillSlotId !== 'auto' && input.skillSlotId !== 'agile') {
      return { extraDamageMult: 1, extraCritRate: 0, extraArmorPierce: 0, breakDamageMult: 1 }
    }
    const eff = getEffects(input.skillId)
    const caoCap = input.skillLevel >= CAO_CAP_MIN_LEVEL ? eff?.caoCap : undefined
    const tierBonus = resolveV34SkillTierBonus(input.skillId, input.skillLevel)
    let extraDamageMult = 1 + (tierBonus?.extraDamagePct ?? 0)
    const extraCritRate = Math.max(0, Math.min(0.5, (eff?.bonusCritRate ?? 0) + (caoCap?.critRateBonus ?? 0) + (tierBonus?.extraCritRate ?? 0)))
    const extraArmorPierce = (caoCap?.armorPierceBonus ?? 0) + (tierBonus?.extraArmorPierce ?? 0)
    const tierBreakBonus = input.skillTier === 'than' ? 0.45 : input.skillTier === 'tran' ? 0.35 : input.skillTier === 'tuyet' ? 0.2 : 0
    const breakDamageMult = 1 + (eff?.breakDamageBonusFraction ?? 0) + (caoCap?.breakDamageBonusFraction ?? 0) + (tierBonus?.breakDamageBonusFraction ?? 0) + tierBreakBonus
    if (input.stage?.singleTargetBonusDamageFraction && input.stageHitTargetCount === 1) {
      extraDamageMult *= 1 + input.stage.singleTargetBonusDamageFraction
    }
    if (eff?.bonusDamageVsHeavyOrGang && (input.target.combatEntity.isElite || input.target.combatEntity.isBoss || input.target.spawnSpec.element === 'metal')) {
      extraDamageMult *= 1 + eff.bonusDamageVsHeavyOrGang
    }
    if (eff?.bonusDamageScaledByPlayerHpRatio) {
      const hpRatio = Math.max(0, Math.min(1, input.player.combatEntity.currentHp / Math.max(1, input.player.combatEntity.maxHp)))
      extraDamageMult *= 1 + eff.bonusDamageScaledByPlayerHpRatio * hpRatio
    }
    if (eff?.radialDistanceFalloff) {
      const { fullDamageRadiusRatio, minDamageRatio } = eff.radialDistanceFalloff
      const maxRadiusPx = Math.max(1, caoCap?.radiusPx ?? input.stage?.defaultAoeRadiusPx ?? 180)
      const distPx = Math.hypot(input.target.position.x - input.player.position.x, input.target.position.y - input.player.position.y)
      const norm = Math.max(0, Math.min(1, distPx / maxRadiusPx))
      const falloffT = norm <= fullDamageRadiusRatio ? 0 : (norm - fullDamageRadiusRatio) / Math.max(1e-6, 1 - fullDamageRadiusRatio)
      extraDamageMult *= 1 - (1 - minDamageRatio) * falloffT
    }
    return { extraDamageMult, extraCritRate, extraArmorPierce, breakDamageMult }
  }

  onPlayerHitLanded(input: {
    readonly skill: CombatSkillDef; readonly skillLevel: number; readonly skillPianxiang?: PianxiangId; readonly castGroupId?: string
    readonly player: PlayerActorState; readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
    readonly isCrit: boolean; readonly aimAngleRad: number; readonly attackerStats?: AssembledUnitStats | null
    readonly vitals: EntityVitalsSystem; readonly timedStatuses?: WorldTimedStatusSystem; readonly collisionWorld?: WorldCollisionWorld
    readonly minTargetHp: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
    readonly pushAudio?: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
    readonly nowMs?: number
    readonly applyDelegatedAuxDamage?: (enemy: WorldEnemyActor, damage: number) => void
    readonly onBonusBreakDamage?: (enemy: WorldEnemyActor, amount: number) => void
    readonly onExtraEnemyDamaged: (enemy: WorldEnemyActor) => void
  }): void {
    if (input.skill.slotId !== 'auto' && input.skill.slotId !== 'agile') return
    const tierBonus = resolveV34SkillTierBonus(input.skill.skillId, input.skillLevel)
    if (tierBonus?.restoreMpOnHitFlat && tierBonus.restoreMpOnHitFlat > 0 && this.tryClaimCastMpRestore(input.skill.skillId, input.castGroupId)) {
      input.vitals.applyRealtimeRegen(input.player.combatEntity, { mp: tierBonus.restoreMpOnHitFlat }, input.skill.skillId)
    }
    const eff = getEffects(input.skill.skillId)
    if (!eff) return
    const caoCap = input.skillLevel >= CAO_CAP_MIN_LEVEL ? eff.caoCap : undefined
    this.applyHitVitalsAndWard(eff, caoCap, input.skill, input.player, input.isCrit, input.vitals, input.castGroupId)
    if (input.timedStatuses && input.target.combatEntity.alive) {
      this.applyHitTargetDebuffs(eff, caoCap, input.player, input.target, input.aimAngleRad, input.timedStatuses, input.collisionWorld)
    }
    if (eff.selfStackBuffOnHit) this.addSelfStack(eff.selfStackBuffOnHit)
    const splashSpec = eff.onHitSplash ?? (caoCap?.onHitSplashRadiusPx ? { radiusPx: caoCap.onHitSplashRadiusPx, powerRatio: caoCap.onHitSplashPowerRatio ?? 0.45 } : undefined)
    if (splashSpec) {
      this.applyAuxAoeBurst({
        centerTarget: input.target, radiusPx: splashSpec.radiusPx, powerRatio: 1.0, postScaleDamageMultiplier: splashSpec.powerRatio, includeCenter: false,
        skill: input.skill, skillPianxiang: input.skillPianxiang, player: input.player, allEnemies: input.allEnemies, attackerStats: input.attackerStats,
        collisionWorld: input.collisionWorld, vitals: input.vitals, minTargetHp: input.minTargetHp,
        nextSeq: input.nextSeq, applyDelegatedAuxDamage: input.applyDelegatedAuxDamage, onExtraEnemyDamaged: input.onExtraEnemyDamaged,
      })
    }
    this.handleTargetStackDetonation(eff, input)
    this.handleCastHitCompletion(eff, input)
  }

  step(input: {
    readonly dtSeconds: number; readonly player: PlayerActorState; readonly projectiles: WorldProjectileSystem
    readonly vitals: EntityVitalsSystem; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
    readonly zonePxPerMeter?: number
  }): void {
    const dt = input.dtSeconds
    if (dt <= 0) return
    for (const [key, buff] of this.selfStacks.entries()) {
      buff.remainingSec -= dt
      if (buff.remainingSec <= 0) this.selfStacks.delete(key)
    }
    for (const [key, st] of this.targetStacks.entries()) {
      st.remainingSec -= dt
      if (st.remainingSec <= 0) this.targetStacks.delete(key)
    }
    for (const [key, rem] of this.agileChainTimers.entries()) {
      if (rem - dt <= 0) this.agileChainTimers.delete(key)
      else this.agileChainTimers.set(key, rem - dt)
    }
    const curTotalWard = this.syncObservedExternalWard(input.player)
    if (this.externalWardExpirySec > 0) {
      this.externalWardExpirySec = Math.max(0, this.externalWardExpirySec - dt)
      if (this.externalWardExpirySec <= 0) {
        const toExpire = Math.min(this.v34ExternalWardAmount, curTotalWard)
        this.v34ExternalWardAmount = 0
        if (toExpire > 0) {
          input.vitals.expireExternalWardAmount(input.player.combatEntity, toExpire, 'v34_ward_expire')
          this.lastObservedTotalExternalWard = Math.max(0, input.player.combatEntity.externalWard?.amount ?? 0)
        }
      }
    }
    if (this.projectileGuard) {
      this.projectileGuard.remainingSec -= dt
      const destroyed = input.projectiles.destroyHostileProjectilesInFrontArc({
        center: input.player.position, aimAngleRad: input.player.aimAngleRad,
        radiusPx: this.projectileGuard.radiusPx, arcAngleDeg: this.projectileGuard.arcAngleDeg,
        playerId: input.player.id, zonePxPerMeter: input.zonePxPerMeter,
      })
      for (const proj of destroyed) {
        input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), { x: proj.x, y: proj.y }, proj.rotationRad))
        input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'projectile_reflected', labelText: 'Phá Đạn!', position: input.player.position, element: 'metal' }))
      }
      if (this.projectileGuard.remainingSec <= 0) this.projectileGuard = null
    }
  }

  getActiveLiveStatModifiers(): StatModifier[] {
    const mods: StatModifier[] = []
    for (const [key, buff] of this.selfStacks.entries()) {
      const s = buff.spec
      if (s.attackSpeedPerStack) mods.push({ id: `v34_as_${key}`, sourceId: key, sourceType: 'buff', stat: 'speed', percent: s.attackSpeedPerStack * buff.stacks })
      if (s.moveSpeedPerStack) mods.push({ id: `v34_ms_${key}`, sourceId: key, sourceType: 'buff', stat: 'moveSpeedMultiplier', percent: s.moveSpeedPerStack * buff.stacks })
      if (s.multiHitRatePerStack) mods.push({ id: `v34_mh_${key}`, sourceId: key, sourceType: 'buff', stat: 'multiHitRate', percent: s.multiHitRatePerStack * buff.stacks })
      if (s.externalDamagePerStack) mods.push({ id: `v34_ext_${key}`, sourceId: key, sourceType: 'buff', stat: 'externalDamageFlat', percent: s.externalDamagePerStack * buff.stacks })
      if (s.dodgeRatePerStack) mods.push({ id: `v34_dg_${key}`, sourceId: key, sourceType: 'buff', stat: 'evasionRating', percent: s.dodgeRatePerStack * buff.stacks })
    }
    return mods
  }

  getSelfStackCount(buffKey: string): number { return this.selfStacks.get(buffKey)?.stacks ?? 0 }
  getExternalWardRemainingSec(): number {
    return this.v34ExternalWardAmount > 0 && this.externalWardExpirySec > 0 ? this.externalWardExpirySec : 0
  }
  getAgileChainRemainingSec(skillId: string): number {
    const rem = this.agileChainTimers.get(skillId) ?? 0
    return rem > 0 ? rem : 0
  }
  getTargetStackCount(targetId: string, stackKey: string): number { return this.targetStacks.get(`${targetId}|${stackKey}`)?.stacks ?? 0 }

  getTargetStackVisuals(actorId: string): V34TargetStackVisual[] {
    const prefix = `${actorId}|`
    const out: V34TargetStackVisual[] = []
    for (const [key, st] of this.targetStacks.entries()) {
      if (!key.startsWith(prefix) || st.stacks <= 0 || st.remainingSec <= 0) continue
      out.push({ stackKey: st.stackKey, stacks: st.stacks, maxStacks: st.maxStacks, remainingSec: Number(st.remainingSec.toFixed(2)) })
    }
    return out
  }

  getTargetStackDebuffVisuals(actorId: string): ActorDebuffVisual[] {
    return this.getTargetStackVisuals(actorId).map((st) => ({
      debuffId: st.stackKey, visualKind: 'v34_target_stack' as const, stacks: st.stacks, maxStacks: st.maxStacks, remainingSec: st.remainingSec,
    }))
  }

  private addSelfStack(spec: V34SelfStackBuffEffect): void {
    const prev = this.selfStacks.get(spec.buffKey)
    if (prev) { prev.stacks = Math.min(spec.maxStacks, prev.stacks + 1); prev.remainingSec = spec.durationSec }
    else this.selfStacks.set(spec.buffKey, { spec, stacks: 1, remainingSec: spec.durationSec })
  }

  private applyHitVitalsAndWard(
    eff: V34SkillEffectSpec, caoCap: V34SkillEffectSpec['caoCap'], skill: CombatSkillDef,
    player: PlayerActorState, isCrit: boolean, vitals: EntityVitalsSystem, castGroupId?: string,
  ): void {
    if (caoCap?.restoreFlatMpOnCrit && isCrit) vitals.applyRealtimeRegen(player.combatEntity, { mp: caoCap.restoreFlatMpOnCrit }, skill.skillId)
    if (eff.restoreMaxMpFractionOnHit && player.combatEntity.maxMp > 0) {
      vitals.applyRealtimeRegen(player.combatEntity, { mp: Math.max(1, Math.round(player.combatEntity.maxMp * eff.restoreMaxMpFractionOnHit)) }, skill.skillId)
    }
    if (!eff.wardPerLandedCast || !castGroupId || this.castWardGranted.has(castGroupId)) return
    this.castWardGranted.add(castGroupId)
    if (this.castWardGranted.size > 64) {
      const oldest = this.castWardGranted.values().next().value
      if (oldest) this.castWardGranted.delete(oldest)
    }
    this.syncObservedExternalWard(player)
    const cap = Math.max(1, Math.round(player.combatEntity.maxHp * eff.wardPerLandedCast.maxCapFraction))
    const gain = Math.min(Math.max(0, cap - this.v34ExternalWardAmount), Math.max(1, Math.round(player.combatEntity.maxHp * eff.wardPerLandedCast.maxHpFraction)))
    if (gain > 0) {
      this.grantTrackedExternalWard(player, vitals, gain, eff.wardPerLandedCast.durationSec, skill.skillId)
    } else if (this.v34ExternalWardAmount > 0) {
      this.externalWardExpirySec = Math.max(this.externalWardExpirySec, eff.wardPerLandedCast.durationSec)
    }
  }

  private applyHitTargetDebuffs(
    eff: V34SkillEffectSpec, caoCap: V34SkillEffectSpec['caoCap'], player: PlayerActorState,
    target: WorldEnemyActor, aimAngleRad: number, timedStatuses: WorldTimedStatusSystem, collisionWorld?: WorldCollisionWorld,
  ): void {
    if (eff.onHitHealCut) timedStatuses.applyHealCut(target.id, eff.onHitHealCut.fraction, eff.onHitHealCut.durationSec)
    if (eff.onHitAttackSlow) timedStatuses.applyAttackSlow(target.id, eff.onHitAttackSlow.fraction, eff.onHitAttackSlow.durationSec)
    if (eff.onHitSlow) timedStatuses.applySlow(target.id, eff.onHitSlow.fraction, eff.onHitSlow.durationSec)
    if (caoCap?.onHitSlowFraction) timedStatuses.applySlow(target.id, caoCap.onHitSlowFraction, caoCap.onHitSlowDurationSec ?? 1.5)
    if (eff.onHitOutgoingDamageCut) timedStatuses.applyOutgoingDamageCut(target.id, eff.onHitOutgoingDamageCut.fraction, eff.onHitOutgoingDamageCut.durationSec)
    if (eff.onHitArmorShredStack) {
      timedStatuses.applyStackableArmorShred(target.id, eff.onHitArmorShredStack.fractionPerStack, eff.onHitArmorShredStack.maxStacks, eff.onHitArmorShredStack.durationSec)
    }
    const dotSpec = eff.onHitDotSpec ?? caoCap?.onHitDotSpec
    if (dotSpec) {
      timedStatuses.applyDot({ targetId: target.id, sourceId: player.id, spec: dotSpec, sourceMight: player.combatEntity.stats.might, sourceAilmentPotencyPercent: player.combatEntity.stats.ailmentPotencyPercent })
    }
    const kbPx = eff.onHitNormalMobKnockbackPx ?? caoCap?.normalMobKnockbackPx ?? 0
    if (kbPx > 0 && collisionWorld && !target.combatEntity.isElite && !target.combatEntity.isBoss) {
      const rdx = target.position.x - player.position.x; const rdy = target.position.y - player.position.y
      const angle = rdx * rdx + rdy * rdy > 1e-4 ? Math.atan2(rdy, rdx) : aimAngleRad
      const logicalKbPx = worldMeterDistanceAlongLogicalAnglePx(angle, px46ToMeters(kbPx), collisionWorld.getZonePxPerMeter())
      timedStatuses.applyKnockback({ target, aimAngleRad: angle, knockbackPx: logicalKbPx, collisionWorld })
    }
  }

  private tryClaimCastMpRestore(skillId: string, castGroupId: string | undefined): boolean {
    const baseGroup = normalizeCastGroupIdForSkill(skillId, castGroupId)
    if (!baseGroup) return true
    if (this.castMpRestoredGroups.has(baseGroup)) return false
    this.castMpRestoredGroups.add(baseGroup)
    if (this.castMpRestoredGroups.size > 64) {
      const oldest = this.castMpRestoredGroups.values().next().value
      if (oldest) this.castMpRestoredGroups.delete(oldest)
    }
    return true
  }

  private tryConsumeCastStackQuota(
    skillId: string,
    targetId: string,
    stackKey: string,
    maxStacksPerCast: number | undefined,
    castGroupId: string | undefined,
  ): boolean {
    if (!maxStacksPerCast || maxStacksPerCast <= 0) return true
    const baseCastGroup = normalizeCastGroupIdForSkill(skillId, castGroupId)
    if (!baseCastGroup) return true
    const castKey = `${baseCastGroup}|${targetId}|${stackKey}`
    const castStacks = this.targetCastStackCounts.get(castKey) ?? 0
    if (castStacks >= maxStacksPerCast) return false
    this.targetCastStackCounts.set(castKey, castStacks + 1)
    if (this.targetCastStackCounts.size > 96) {
      const oldest = this.targetCastStackCounts.keys().next().value
      if (oldest) this.targetCastStackCounts.delete(oldest)
    }
    return true
  }

  private emitTargetStackDetonationVfx(
    det: NonNullable<V34SkillEffectSpec['targetStackDetonation']>,
    input: Parameters<WorldMartialSkillEffectsV34['onPlayerHitLanded']>[0],
  ): void {
    const seq = input.nextSeq()
    const ground = Boolean(det.vfx3d?.groundConform)
    input.pushVfx({
      id: `vfx_v34_det_${seq}`, seq, kind: 'skill_burst', burstKind: det.vfxBurstKind, vfxPackId: 'vfx_wuxing_burst',
      x: input.target.position.x, y: input.target.position.y, fromX: input.player.position.x, fromY: input.player.position.y,
      rotationRad: input.aimAngleRad, radiusPx: det.aoeRadiusPx, worldScale: det.worldScale ?? 1.0,
      anchorPlane: ground ? 'ground_25d' : 'body_25d', verticalOffsetPx: ground ? 0 : -14,
      element: input.skill.element, delayMs: 0, ttlMs: 520, ...(det.vfx3d ? { vfx3d: det.vfx3d } : {}),
    })
    if (det.audioId && input.pushAudio) {
      input.pushAudio(det.audioId, 'combat', 'play_sfx', input.nowMs ?? 0, input.target.position)
    }
  }

  private handleTargetStackDetonation(
    eff: V34SkillEffectSpec, input: Parameters<WorldMartialSkillEffectsV34['onPlayerHitLanded']>[0],
  ): void {
    const det = eff.targetStackDetonation
    if (!det) return
    if (!this.tryConsumeCastStackQuota(input.skill.skillId, input.target.id, det.stackKey, det.maxStacksPerCast, input.castGroupId)) return
    const key = `${input.target.id}|${det.stackKey}`
    const decaySec = det.stackDecaySec ?? DEFAULT_TARGET_STACK_DECAY_SEC
    const nextCount = (this.targetStacks.get(key)?.stacks ?? 0) + 1
    if (nextCount < det.triggerEvery) {
      this.targetStacks.set(key, {
        targetId: input.target.id, stackKey: det.stackKey, stacks: nextCount, maxStacks: det.triggerEvery, remainingSec: decaySec,
      })
      if (det.perStackVfx3d) {
        const seq = input.nextSeq()
        const ground = Boolean(det.perStackVfx3d.groundConform)
        input.pushVfx({
          id: `vfx_v34_stk_${seq}`, seq, kind: 'skill_burst', burstKind: det.perStackVfx3d.presetId, vfxPackId: 'vfx_wuxing_burst',
          x: input.target.position.x, y: input.target.position.y, fromX: input.player.position.x, fromY: input.player.position.y,
          rotationRad: input.aimAngleRad, radiusPx: Math.round(44 + nextCount * 8), worldScale: det.perStackWorldScale ?? (0.85 + nextCount * 0.06),
          anchorPlane: ground ? 'ground_25d' : 'body_25d', verticalOffsetPx: ground ? 0 : -14,
          element: input.skill.element, delayMs: 0, ttlMs: 360, vfx3d: det.perStackVfx3d,
        })
      }
      return
    }
    this.targetStacks.delete(key)
    if (det.healMaxHpFraction && det.healMaxHpFraction > 0) {
      input.vitals.applyHealing(input.player.combatEntity, Math.max(1, Math.round(input.player.combatEntity.maxHp * det.healMaxHpFraction)), 'healing', input.skill.skillId)
    }
    if (det.dispelEnemyBuffCount && det.dispelEnemyBuffCount > 0 && input.timedStatuses) {
      input.timedStatuses.dispelEnemyPositiveBuff(input.target, input.vitals)
    }
    input.onBonusBreakDamage?.(input.target, det.bonusBreakDamage ?? 24)
    this.applyAuxAoeBurst({
      centerTarget: input.target, radiusPx: det.aoeRadiusPx, powerRatio: det.bonusPowerRatio, includeCenter: true,
      skill: input.skill, skillPianxiang: input.skillPianxiang, player: input.player, allEnemies: input.allEnemies, attackerStats: input.attackerStats,
      collisionWorld: input.collisionWorld, vitals: input.vitals, minTargetHp: input.minTargetHp,
      nextSeq: input.nextSeq, applyDelegatedAuxDamage: input.applyDelegatedAuxDamage, onExtraEnemyDamaged: input.onExtraEnemyDamaged,
    })
    this.emitTargetStackDetonationVfx(det, input)
  }

  private handleCastHitCompletion(
    eff: V34SkillEffectSpec, input: Parameters<WorldMartialSkillEffectsV34['onPlayerHitLanded']>[0],
  ): void {
    const comp = eff.castHitCompletion
    if (!comp || !input.castGroupId) return
    const key = `${input.castGroupId}|${input.target.id}`
    const nextCount = (this.castHitCounts.get(key) ?? 0) + 1
    this.castHitCounts.set(key, nextCount)
    if (this.castHitCounts.size > 64) {
      const oldest = this.castHitCounts.keys().next().value
      if (oldest) this.castHitCounts.delete(oldest)
    }
    if (nextCount !== comp.requiredHitsInCast) return
    if (comp.attackSlowFraction && input.timedStatuses) {
      input.timedStatuses.applyAttackSlow(input.target.id, comp.attackSlowFraction, comp.attackSlowDurationSec ?? 3.0)
    }
    input.onBonusBreakDamage?.(input.target, comp.bonusBreakDamage ?? 20)
    const compRadiusPx = comp.aoeRadiusPx ?? 54
    this.applyAuxAoeBurst({
      centerTarget: input.target, radiusPx: compRadiusPx, powerRatio: comp.bonusPowerRatio, includeCenter: true,
      armorPierceFraction: 0.25,
      skill: input.skill, skillPianxiang: input.skillPianxiang, player: input.player, allEnemies: input.allEnemies, attackerStats: input.attackerStats,
      collisionWorld: input.collisionWorld, vitals: input.vitals, minTargetHp: input.minTargetHp,
      nextSeq: input.nextSeq, applyDelegatedAuxDamage: input.applyDelegatedAuxDamage, onExtraEnemyDamaged: input.onExtraEnemyDamaged,
    })
    if (comp.vfx3d) {
      const seq = input.nextSeq()
      input.pushVfx({
        id: `vfx_v34_cmp_${seq}`, seq, kind: 'skill_burst', burstKind: comp.vfxBurstKind, vfxPackId: 'vfx_wuxing_burst',
        x: input.target.position.x, y: input.target.position.y, fromX: input.player.position.x, fromY: input.player.position.y,
        rotationRad: input.aimAngleRad, radiusPx: compRadiusPx, worldScale: comp.worldScale ?? 1.0,
        anchorPlane: comp.vfx3d.groundConform ? 'ground_25d' : 'body_25d', verticalOffsetPx: comp.vfx3d.groundConform ? 0 : -14,
        element: input.skill.element, delayMs: 0, ttlMs: 420, vfx3d: comp.vfx3d,
      })
    }
    if (comp.audioId && input.pushAudio) {
      input.pushAudio(comp.audioId, 'combat', 'play_sfx', input.nowMs ?? 0, input.target.position)
    }
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'climax_callout', labelText: 'Toái Mạch!', position: input.target.position, element: input.skill.element }))
  }

  private applyAuxAoeBurst(input: {
    readonly centerTarget: WorldEnemyActor; readonly radiusPx: number; readonly powerRatio: number; readonly includeCenter: boolean
    readonly postScaleDamageMultiplier?: number
    readonly armorPierceFraction?: number; readonly collisionWorld?: WorldCollisionWorld
    readonly skill: CombatSkillDef; readonly skillPianxiang?: PianxiangId; readonly player: PlayerActorState; readonly allEnemies: readonly WorldEnemyActor[]
    readonly attackerStats?: AssembledUnitStats | null; readonly vitals: EntityVitalsSystem; readonly minTargetHp: number
    readonly nextSeq: () => number; readonly applyDelegatedAuxDamage?: (enemy: WorldEnemyActor, damage: number) => void
    readonly onExtraEnemyDamaged: (enemy: WorldEnemyActor) => void
  }): void {
    const attacker = input.attackerStats ?? buildEntityAssembledStatsFromResolved(input.player.combatEntity, input.skill.element)
    const dmgTypeOverride = input.skill.damageType === 'physical' ? 'external' : 'internal'
    const zonePxPerMeter = input.collisionWorld?.getZonePxPerMeter()
    for (const enemy of input.allEnemies) {
      if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) continue
      if (!input.includeCenter && enemy.id === input.centerTarget.id) continue
      if (!isPointWithinWorldCirclePx46(input.centerTarget.position, enemy.position, input.radiusPx + enemy.bodyRadiusPx, zonePxPerMeter)) continue
      const useDelegate = Boolean(enemy.delegateDamageToActivityBridge && input.applyDelegatedAuxDamage)
      const outcome = resolveWuxiaAuxBonusHit({
        attacker, attackerEntity: input.player.combatEntity, targetEntity: enemy.combatEntity,
        targetElement: enemy.spawnSpec.element, hitGroupId: `hg_v34_aux_${input.nextSeq()}`,
        element: input.skill.element, pianxiangOverride: input.skillPianxiang, skipVitalsApply: useDelegate,
        damageTypeOverride: dmgTypeOverride,
        ...(input.armorPierceFraction ? { armorPierceFraction: input.armorPierceFraction } : {}),
        skillId: input.skill.skillId, powerMultiplier: Math.max(0.1, input.skill.powerMultiplier * input.powerRatio),
        ...(input.postScaleDamageMultiplier !== undefined ? { postScaleDamageMultiplier: input.postScaleDamageMultiplier } : {}),
        minTargetHp: Math.max(enemy.spawnSpec.isImmortalDummy ? 1 : 0, enemy.nonLethalMinHp ?? 0, input.minTargetHp), vitals: input.vitals,
      })
      if (useDelegate && outcome.finalDamage > 0) {
        input.applyDelegatedAuxDamage!(enemy, outcome.finalDamage)
      }
      input.onExtraEnemyDamaged(enemy)
    }
  }
}
