// Declarative Action-3D combat rules helpers: delivery-aware HitResolutionMode,
// Backstab 120-deg rear cone check, Khinh Cong I-frames & stage self-buffs,
// Posture Break (Pha The -> Vo The), and combat callout VFX builders.

import type { CombatEntity, CombatSkillDef, ElementOrPhysical, HitResolutionMode, SkillStageDeliverySpec } from '../contracts/combat'
import { buildUncappedEnemyAssembledStats } from '../combat/assembledCombatAdapter'
import { stepCombatPeriodicTurnEffects } from '../combat/WuxiaDamagePipeline'
import { evaluateXinfaTickRegen } from '../combat/XinfaCombatEffectsV3'
import { hasThienTamMissingHpRegen } from '../combat/XinfaPassiveRuntimeV34'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { SkillVfxEvent, WorldEnemyTier } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { COMBAT_BREAK_TUNING_CONFIG } from './CombatBreakTuningConfig'

export { COMBAT_BREAK_TUNING_CONFIG }

export const DEFAULT_MAX_BATTLE_STAMINA = 80
export const DEFAULT_BATTLE_STAMINA_REGEN_PER_SEC = 10
export const BATTLE_STAMINA_REGEN_PAUSE_SEC = 0.35
export const DEFAULT_AUTO_ATTACK_STAMINA_COST = 6
export const WINDUP_COUNTER_DAMAGE_MULT = 1.15

export interface ActionBuffPlayerTarget {
  readonly id: string
  readonly combatEntity: CombatEntity
  iFrameRemainingSec: number
}

export interface PendingMultiHitStage {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly aimPoint: WorldPoint | null
  readonly castGroupId: string
  remainingDelaySec: number
  readonly isContactStrike?: boolean
  readonly dashOrigin?: WorldPoint
  readonly castOriginPos?: WorldPoint
  readonly isAutoCast?: boolean
  readonly autoCastTargetId?: string
  readonly isPulseTick?: boolean
  readonly pulseIndex?: number
  readonly pulseAllowSeal?: boolean
  readonly pulseAngleOffsetRad?: number
  readonly lockImpactPoint?: boolean
  readonly isSecondaryProjectile?: boolean
  readonly originOverride?: WorldPoint
  readonly impactLaunchOffsetPx?: number
  readonly aimAngleRad?: number
  readonly preCastMpRatio?: number
  readonly isSectGaugeBarrageDrop?: boolean
  readonly barrageDropPoint?: WorldPoint
  readonly barrageRadiusPx?: number
  readonly barragePowerRatio?: number
  readonly barrageBreakDamage?: number
  readonly barrageVfxScale?: number
  readonly barrageIsFinal?: boolean
  readonly barrageImpactBurstKind?: string
  readonly barrageImpactVfx3d?: SkillStageDeliverySpec['vfx']['vfx3d']
  readonly barrageAudioId?: string
  readonly barrageOverlapCounts?: Map<string, number>
  readonly isSkyConstellationSwordImpact?: boolean
  readonly isSkyConstellationFullBonus?: boolean
  readonly skyStarIndex?: number
  readonly skyStarPoints?: readonly WorldPoint[]
}

export function resolveHitResolutionMode(
  targetingMode: SkillStageDeliverySpec['targetingMode'] | undefined,
): HitResolutionMode {
  if (!targetingMode) return 'melee_glancing'
  if (targetingMode === 'projectile' || targetingMode === 'line_pierce') {
    return 'projectile_evadable'
  }
  if (targetingMode === 'self_aoe' || targetingMode === 'ground_target' || targetingMode === 'ground_zone') {
    return 'aoe_guaranteed'
  }
  return 'melee_glancing'
}

export function applyStageSelfBuffsAndIFrames(input: {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly player: ActionBuffPlayerTarget
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses: WorldTimedStatusSystem
  readonly equippedWeaponType?: WeaponQualificationKey
}): void {
  const { skill, stage, player, vitals, timedStatuses } = input
  const fluteBonus =
    skill.slotId === 'agile' && input.equippedWeaponType === 'hidden_flute'
      ? COMBAT_BREAK_TUNING_CONFIG.hiddenFluteAgileIFrameBonusSec
      : 0
  const totalIFrame = (stage.iFrameDurationSec ?? 0) + fluteBonus
  if (totalIFrame > 0) {
    player.iFrameRemainingSec = Math.max(player.iFrameRemainingSec, totalIFrame)
  }
  const buff = stage.selfBuffSpec
  if (!buff) return
  if ((buff.grantWardFraction ?? 0) > 0) {
    const amt = Math.max(1, Math.round(player.combatEntity.maxHp * buff.grantWardFraction!))
    if (player.combatEntity.stats.wardMax > 0) {
      vitals.grantWard(player.combatEntity, amt, 'ward_grant', skill.skillId)
    } else {
      vitals.grantExternalWard(player.combatEntity, amt, skill.skillId)
    }
  }
  if ((buff.forgeEarthArmorFraction ?? 0) > 0) {
    const wardAmt = Math.max(1, Math.round(player.combatEntity.maxHp * buff.forgeEarthArmorFraction! * 0.35))
    vitals.grantExternalWard(player.combatEntity, wardAmt, skill.skillId)
  }
  if ((buff.moveSpeedBoostFraction ?? 0) > 0) {
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: `skill_spd_${skill.skillId}`,
      durationSec: buff.durationSec ?? 2.5,
      moveSpeedBoostFraction: buff.moveSpeedBoostFraction,
    })
  }
  if ((buff.armorBoostFraction ?? 0) > 0) {
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: `skill_armor_${skill.skillId}`,
      durationSec: buff.durationSec ?? 4.0,
      statModifiers: [
        { id: `skill_def_${skill.skillId}`, sourceId: skill.skillId, sourceType: 'buff', stat: 'defense', percent: buff.armorBoostFraction },
        { id: `skill_arm_${skill.skillId}`, sourceId: skill.skillId, sourceType: 'buff', stat: 'armorRating', percent: buff.armorBoostFraction },
      ],
    })
  }
  const transform = buff.transformBuffSpec
  if (transform) {
    timedStatuses.applyCasterTempBuff({
      casterId: player.id,
      buffId: transform.buffId,
      durationSec: transform.durationSec,
      damageMultiplier: transform.damageMultiplier,
      nonLethalFloorHp: transform.nonLethalFloorHp,
      selfNonLethalFloorHp: transform.selfNonLethalFloorHp,
      unresistableEffects: transform.unresistableEffects,
      weaponAuraKind: transform.weaponAuraKind,
      groundAuraKind: transform.groundAuraKind,
      onHitMaxHpShredSpec: transform.onHitMaxHpShredSpec,
      slotOverrides: transform.slotOverrides,
    })
  }
}

export function resolveStageBreakDamage(
  stage: SkillStageDeliverySpec | undefined,
  isWindupCounter: boolean,
): number {
  if (stage?.breakDamage !== undefined) {
    return isWindupCounter
      ? (stage.windupBreakDamage ?? Math.round(stage.breakDamage * 1.5))
      : stage.breakDamage
  }
  return isWindupCounter
    ? COMBAT_BREAK_TUNING_CONFIG.breakDamageOnWindupCounter
    : COMBAT_BREAK_TUNING_CONFIG.breakDamageOnHit
}

function resolveKnockbackAngle(
  originPos: WorldPoint | undefined,
  targetPos: WorldPoint,
  stage: SkillStageDeliverySpec,
  aimAngleRad: number,
  targetFacingRad?: number,
): number {
  const isRadial = Boolean(stage.radialKnockback || (stage.radialKnockbackPx ?? 0) > 0)
  if (!isRadial || !originPos) return aimAngleRad
  const rdx = targetPos.x - originPos.x
  const rdy = targetPos.y - originPos.y
  if (rdx * rdx + rdy * rdy > 1e-4) return Math.atan2(rdy, rdx)
  // Target is standing on the origin: push it back along its own approach direction
  // (the enemy faces the player) instead of the caster aim angle.
  if (typeof targetFacingRad === 'number' && Number.isFinite(targetFacingRad)) {
    return Math.atan2(-Math.sin(targetFacingRad), -Math.cos(targetFacingRad))
  }
  return aimAngleRad
}

export function applyStageOnHitEffects(input: {
  readonly player: { readonly id: string; readonly position?: WorldPoint; readonly combatEntity: CombatEntity }
  readonly target: WorldEnemyActor
  readonly stage: SkillStageDeliverySpec | undefined
  readonly aimAngleRad: number
  readonly knockbackOrigin?: WorldPoint
  readonly vitals: EntityVitalsSystem
  readonly timedStatuses: WorldTimedStatusSystem | undefined
  readonly collisionWorld: WorldCollisionWorld | undefined
  readonly unresistable?: boolean
}): void {
  const { player, target, stage, aimAngleRad, vitals, timedStatuses, collisionWorld } = input
  if (!stage || !timedStatuses) return
  if (stage.dotOnHitSpec) {
    timedStatuses.applyDot({
      targetId: target.id,
      sourceId: player.id,
      spec: stage.dotOnHitSpec,
      sourceMight: player.combatEntity.stats.might,
      sourceAilmentPotencyPercent: player.combatEntity.stats.ailmentPotencyPercent,
      unresistable: input.unresistable,
    })
  }
  const buff = stage.selfBuffSpec
  if (buff) {
    const dur = buff.durationSec ?? 2.5
    if ((buff.targetMpDrainFraction ?? 0) > 0 && target.combatEntity.maxMp > 0) {
      const drain = Math.max(1, Math.round(target.combatEntity.maxMp * buff.targetMpDrainFraction!))
      vitals.spendMp(target.combatEntity, drain, player.id)
    }
    if ((buff.slowOnHitFraction ?? 0) > 0) timedStatuses.applySlow(target.id, buff.slowOnHitFraction!, dur)
    if ((buff.healCutOnHitFraction ?? 0) > 0) timedStatuses.applyHealCut(target.id, buff.healCutOnHitFraction!, dur)
  }
  const kbPx = stage.radialKnockbackPx ?? stage.knockbackPx ?? 0
  if (kbPx > 0 && collisionWorld) {
    const pushAngle = resolveKnockbackAngle(
      input.knockbackOrigin ?? player.position,
      target.position,
      stage,
      aimAngleRad,
      target.aimAngleRad,
    )
    timedStatuses.applyKnockback({ target, aimAngleRad: pushAngle, knockbackPx: kbPx, collisionWorld, meterSpace: stage.radialKnockbackPx !== undefined })
  }
  if ((stage.staggerSec ?? 0) > 0) {
    timedStatuses.applyStagger({ target, staggerSec: stage.staggerSec! })
  }
}

function resolveMaxBreakGaugeForTier(tier: WorldEnemyTier): number {
  if (tier === 'boss') return COMBAT_BREAK_TUNING_CONFIG.maxBreakGaugeByTier.boss
  if (tier === 'elite' || tier === 'leader') return COMBAT_BREAK_TUNING_CONFIG.maxBreakGaugeByTier.elite
  return COMBAT_BREAK_TUNING_CONFIG.maxBreakGaugeByTier.normal
}

export function applyEnemyBreakGaugeDamage(input: {
  readonly target: WorldEnemyActor
  readonly amount: number
  readonly timedStatuses: WorldTimedStatusSystem | undefined
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly nextSeq: () => number
}): { readonly brokeNow: boolean; readonly isBroken: boolean } {
  const { target, amount, timedStatuses, pushVfx, nextSeq } = input
  if (amount <= 0 || target.spawnSpec.isImmortalDummy || !target.combatEntity.alive) {
    return { brokeNow: false, isBroken: (target.brokenRemainingSec ?? 0) > 0 }
  }
  const maxBreak = target.maxBreakGauge ?? resolveMaxBreakGaugeForTier(target.spawnSpec.tier)
  target.maxBreakGauge = maxBreak
  if ((target.brokenRemainingSec ?? 0) > 0) {
    return { brokeNow: false, isBroken: true }
  }
  const current = target.breakGauge ?? maxBreak
  const next = Math.max(0, current - amount)
  target.breakGauge = next
  target.breakRegenDelayRemainingSec = COMBAT_BREAK_TUNING_CONFIG.breakRegenDelaySec
  target.postureBreakStacks = Math.min(3, Math.floor(((maxBreak - next) / Math.max(1, maxBreak)) * 3))
  if (next > 0) return { brokeNow: false, isBroken: false }

  const isBoss = Boolean(target.combatEntity.isBoss || target.spawnSpec.tier === 'boss')
  const stunSec = isBoss ? COMBAT_BREAK_TUNING_CONFIG.bossBreakStunSec : COMBAT_BREAK_TUNING_CONFIG.normalBreakStunSec
  target.brokenRemainingSec = stunSec
  target.postureBreakStacks = 0
  timedStatuses?.applyPostureBreakStun(target, stunSec)
  timedStatuses?.applyArmorShred(
    target.id,
    COMBAT_BREAK_TUNING_CONFIG.breakArmorShred,
    Math.max(stunSec, COMBAT_BREAK_TUNING_CONFIG.postureBreakArmorShredSec),
  )
  pushVfx(
    buildCalloutVfxEvent({
      seq: nextSeq(),
      burstKind: 'posture_broken',
      labelText: 'Vỡ Thế!',
      position: target.position,
      element: 'earth',
    }),
  )
  return { brokeNow: true, isBroken: true }
}

export function buildCalloutVfxEvent(input: {
  readonly seq: number
  readonly burstKind:
    | 'glancing'
    | 'backstab'
    | 'posture_broken'
    | 'activity_callout'
    | 'climax_callout'
    | 'iframe'
    | 'wrong_weapon'
    | 'slot_locked'
    | 'projectile_reflected'
    | 'da_cau_khai_ngo'
    | 'da_cau_tier_up'
    | 'da_cau_thai_huyen_hook'
  readonly labelText: string
  readonly position: WorldPoint
  readonly element: ElementOrPhysical
}): SkillVfxEvent {
  return {
    id: `callout_${input.burstKind}_${input.seq}`,
    seq: input.seq,
    kind: 'floating_text',
    burstKind: input.burstKind,
    vfxPackId: null,
    x: input.position.x,
    y: input.position.y - 42,
    rotationRad: 0,
    radiusPx: 0,
    worldScale: 1,
    anchorPlane: 'body_25d',
    verticalOffsetPx: -42,
    element: input.element,
    labelText: input.labelText,
    delayMs: 0,
    ttlMs: 750,
  }
}

export function buildParryClashVfxEvent(
  seq: number,
  position: WorldPoint,
  aimAngleRad: number,
): SkillVfxEvent {
  return {
    id: `vfx_parry_${seq}`,
    seq,
    kind: 'parry_clash',
    burstKind: 'parry_clash',
    vfxPackId: null,
    x: position.x,
    y: position.y,
    rotationRad: aimAngleRad,
    radiusPx: 64,
    worldScale: 1.25,
    anchorPlane: 'body_25d',
    verticalOffsetPx: -16,
    element: 'metal',
    delayMs: 0,
    ttlMs: 360,
    vfx3d: {
      presetId: 'parry_clash_gold',
      meshKind: 'shield_dome',
      textureSlot: 'tex_hit_spark_cross',
      elementPalette: 'metal',
      hdrIntensity: 2.6,
      lightRadiusM: 4.0,
      lightColorHex: '#ffd766',
      hitstopMs: 40,
      cameraShakePx: 4.5,
      groundConform: false,
    },
  }
}

function isEnemyInPoisonAuraRange(enemy: WorldEnemyActor, playerPos: WorldPoint): boolean {
  if (enemy.actorState === 'dead' || !enemy.combatEntity.alive) return false
  if (enemy.actorState === 'chase' || enemy.actorState === 'windup' || enemy.actorState === 'attack') return true
  return Math.hypot(enemy.position.x - playerPos.x, enemy.position.y - playerPos.y) <= 200
}

function applyPoisonAuraTurnDamage(input: {
  readonly phaseAccumSec: number
  readonly dtSeconds: number
  readonly playerId: string
  readonly playerPos: WorldPoint
  readonly playerAssembled: AssembledUnitStats
  readonly enemies: readonly WorldEnemyActor[]
  readonly zoneTierIndex: number
  readonly vitals: EntityVitalsSystem
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyPoisonDamaged?: (enemy: WorldEnemyActor) => void
}): void {
  if (input.playerAssembled.pianxiangResonance.poisonAuraDamagePerTurn <= 0) return
  for (const enemy of input.enemies) {
    if (!isEnemyInPoisonAuraRange(enemy, input.playerPos)) continue
    const enemyStats = buildUncappedEnemyAssembledStats(enemy, input.zoneTierIndex)
    const auraRes = stepCombatPeriodicTurnEffects({
      phaseAccumSec: input.phaseAccumSec,
      dtSeconds: input.dtSeconds,
      actor: enemyStats,
      attackerForPoisonAura: input.playerAssembled,
    })
    if (auraRes.poisonAuraDamage <= 0) continue
    const floorHp = Math.max(enemy.spawnSpec.isImmortalDummy ? 1 : 0, enemy.nonLethalMinHp ?? 0)
    if (input.applyDamageToEnemy) {
      input.applyDamageToEnemy(enemy, auraRes.poisonAuraDamage, floorHp)
    } else {
      input.vitals.resolveLandedHitAbsorbAndDamage(enemy.combatEntity, {
        incomingDamage: auraRes.poisonAuraDamage,
        manaShieldFraction: 0,
        reason: 'dot',
        sourceId: input.playerId,
        minTargetHp: floorHp,
      })
      input.onEnemyPoisonDamaged?.(enemy)
    }
  }
}

export function stepWorldPeriodicTurnEffects(input: {
  readonly phaseAccumSec: number
  readonly dtSeconds: number
  readonly playerActor: ActionBuffPlayerTarget & { readonly position: WorldPoint }
  readonly playerAssembled: AssembledUnitStats | null
  readonly activePassiveIds?: readonly string[]
  readonly inCombat?: boolean
  readonly enemies: readonly WorldEnemyActor[]
  readonly zoneTierIndex: number
  readonly vitals: EntityVitalsSystem
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyPoisonDamaged?: (enemy: WorldEnemyActor) => void
}): number {
  if (!input.playerAssembled || input.dtSeconds <= 0) return input.phaseAccumSec
  const xinfaRegen = evaluateXinfaTickRegen({ activePassiveIds: input.activePassiveIds })
  const missingHp = Math.max(0, input.playerActor.combatEntity.maxHp - input.playerActor.combatEntity.currentHp)
  const thienTamMissingHeal = hasThienTamMissingHpRegen(input.activePassiveIds) ? Math.round(missingHp * 0.015) : 0
  const fallbackFlatHp = (input.playerAssembled.flatHpRegenPerTick ?? 0) <= 0 ? xinfaRegen.flatHpRegenPerTick : 0
  const fallbackFlatMp = (input.playerAssembled.flatMpRegenPerTick ?? 0) <= 0 ? xinfaRegen.flatMpRegenPerTick : 0
  const extraFlatHpRegenPerTick = fallbackFlatHp + thienTamMissingHeal
  const extraFlatMpRegenPerTick = fallbackFlatMp
  const playerStep = stepCombatPeriodicTurnEffects({
    phaseAccumSec: input.phaseAccumSec,
    dtSeconds: input.dtSeconds,
    actor: input.playerAssembled,
    extraFlatHpRegenPerTick,
    extraFlatMpRegenPerTick,
  })
  if (playerStep.turnsTriggered <= 0) return playerStep.nextPhaseAccumSec
  if (input.playerActor.combatEntity.alive) {
    if (playerStep.hpHealed > 0) {
      input.vitals.applyHealing(input.playerActor.combatEntity, playerStep.hpHealed, 'regen', input.playerActor.id)
    }
    if (playerStep.mpRestored > 0) {
      input.vitals.applyRealtimeRegen(input.playerActor.combatEntity, { mp: playerStep.mpRestored }, input.playerActor.id)
    }
    if (input.inCombat !== false) {
      applyPoisonAuraTurnDamage({
        phaseAccumSec: input.phaseAccumSec,
        dtSeconds: input.dtSeconds,
        playerId: input.playerActor.id,
        playerPos: input.playerActor.position,
        playerAssembled: input.playerAssembled,
        enemies: input.enemies,
        zoneTierIndex: input.zoneTierIndex,
        vitals: input.vitals,
        applyDamageToEnemy: input.applyDamageToEnemy,
        onEnemyPoisonDamaged: input.onEnemyPoisonDamaged,
      })
    }
  }
  return playerStep.nextPhaseAccumSec
}
