// Declarative Action-3D combat rules helpers: delivery-aware HitResolutionMode,
// Backstab 120-deg rear cone check, Khinh Cong I-frames & stage self-buffs,
// Melee Parry (Cach Do), Posture Break (Pha The -> Vo The), and combat callout VFX builders.

import type {
  CombatEntity,
  CombatSkillDef,
  ElementOrPhysical,
  HitResolutionMode,
  SkillStageDeliverySpec,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { SkillVfxEvent, WorldEnemyTier } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { PARRY_TUNING_CONFIG } from './ParryTuningConfig'

export { PARRY_TUNING_CONFIG }

export const PARRY_STAMINA_COST = PARRY_TUNING_CONFIG.staminaCostBase
export const PARRY_SUCCESS_REFUND_RATIO = PARRY_TUNING_CONFIG.perfectStaminaRefundRatio
export const MAX_COMBAT_STAMINA = 100
export const COMBAT_STAMINA_REGEN_PER_SEC = 20
export const COMBAT_STAMINA_REGEN_PAUSE_SEC = 0.45
export const RIPOSTE_DAMAGE_BONUS_MULT = 1 + PARRY_TUNING_CONFIG.riposteBuffBonus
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
  readonly isPulseTick?: boolean
  readonly pulseIndex?: number
  readonly pulseAllowSeal?: boolean
  readonly isSecondaryProjectile?: boolean
  readonly aimAngleRad?: number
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

// Returns true when attacker stands within the rear 120-degree cone of target (dot < -0.5).
export function isBackstabAttack(
  attackerPos: WorldPoint,
  targetPos: WorldPoint,
  targetAimAngleRad: number,
): boolean {
  const dx = attackerPos.x - targetPos.x
  const dy = attackerPos.y - targetPos.y
  const dist = Math.hypot(dx, dy)
  if (dist <= 1e-4) return false
  const dot = (dx / dist) * Math.cos(targetAimAngleRad) + (dy / dist) * Math.sin(targetAimAngleRad)
  return dot < -0.5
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
      ? PARRY_TUNING_CONFIG.hiddenFluteAgileIFrameBonusSec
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
    if (player.combatEntity.maxEarthArmor > 0) {
      const amt = Math.max(1, Math.round(player.combatEntity.maxEarthArmor * buff.forgeEarthArmorFraction!))
      vitals.forgeEarthArmor(player.combatEntity, amt, 'ward_grant', skill.skillId)
    } else {
      const fallbackAmt = Math.max(1, Math.round(player.combatEntity.maxHp * buff.forgeEarthArmorFraction! * 0.35))
      vitals.grantExternalWard(player.combatEntity, fallbackAmt, skill.skillId)
    }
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
    ? PARRY_TUNING_CONFIG.breakDamageOnWindupCounter
    : PARRY_TUNING_CONFIG.breakDamageOnHit
}

function resolveKnockbackAngle(
  playerPos: WorldPoint | undefined,
  targetPos: WorldPoint,
  stage: SkillStageDeliverySpec,
  aimAngleRad: number,
): number {
  if (!stage.radialKnockback || !playerPos) return aimAngleRad
  const rdx = targetPos.x - playerPos.x
  const rdy = targetPos.y - playerPos.y
  return rdx * rdx + rdy * rdy > 1e-4 ? Math.atan2(rdy, rdx) : aimAngleRad
}

export function applyStageOnHitEffects(input: {
  readonly player: { readonly id: string; readonly position?: WorldPoint; readonly combatEntity: CombatEntity }
  readonly target: WorldEnemyActor
  readonly stage: SkillStageDeliverySpec | undefined
  readonly aimAngleRad: number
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
  if ((stage.knockbackPx ?? 0) > 0 && collisionWorld) {
    const pushAngle = resolveKnockbackAngle(player.position, target.position, stage, aimAngleRad)
    timedStatuses.applyKnockback({ target, aimAngleRad: pushAngle, knockbackPx: stage.knockbackPx!, collisionWorld })
  }
  if ((stage.staggerSec ?? 0) > 0) {
    timedStatuses.applyStagger({ target, staggerSec: stage.staggerSec! })
  }
}

export function resolveMaxBreakGaugeForTier(tier: WorldEnemyTier): number {
  if (tier === 'boss') return PARRY_TUNING_CONFIG.maxBreakGaugeByTier.boss
  if (tier === 'elite' || tier === 'leader') return PARRY_TUNING_CONFIG.maxBreakGaugeByTier.elite
  return PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal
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
  target.breakRegenDelayRemainingSec = PARRY_TUNING_CONFIG.breakRegenDelaySec
  target.postureBreakStacks = Math.min(3, Math.floor(((maxBreak - next) / Math.max(1, maxBreak)) * 3))
  if (next > 0) return { brokeNow: false, isBroken: false }

  const isBoss = Boolean(target.combatEntity.isBoss || target.spawnSpec.tier === 'boss')
  const stunSec = isBoss ? PARRY_TUNING_CONFIG.bossBreakStunSec : PARRY_TUNING_CONFIG.normalBreakStunSec
  target.brokenRemainingSec = stunSec
  target.postureBreakStacks = 0
  timedStatuses?.applyPostureBreakStun(target, stunSec)
  timedStatuses?.applyArmorShred(
    target.id,
    PARRY_TUNING_CONFIG.breakArmorShred,
    Math.max(stunSec, PARRY_TUNING_CONFIG.postureBreakArmorShredSec),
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
    | 'parry'
    | 'perfect_parry'
    | 'perfect_riposte'
    | 'posture_broken'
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
