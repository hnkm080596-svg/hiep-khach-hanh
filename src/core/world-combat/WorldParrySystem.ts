// Combo B + C Melee Parry resolver: 5-weapon unique deflect payoffs (data-driven by
// WeaponQualificationKey, zero sectId branches) + Perfect-Only automatic Riposte Finisher
// (Xu Quyet) with PvP 35% MaxHP damage cap and anti stun-lock posture immunity.

import type { AudioTriggerEvent } from '../contracts/audio'
import { isPvpCombatContext, type CombatContext, type CombatTelemetryEvent } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  MAX_COMBAT_STAMINA,
  PARRY_TUNING_CONFIG,
  applyEnemyBreakGaugeDamage,
  buildCalloutVfxEvent,
  buildParryClashVfxEvent,
  resolveMaxBreakGaugeForTier,
} from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerVisualSource } from './WorldCombatSnapshot'
import { angleToWorldDirection } from './WorldNavSteering'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface MutableParryPlayer extends PlayerVisualSource {
  hurtFlashRemainingMs: number
  parryWindowRemainingSec?: number
  parryElapsedSec?: number
  riposteRemainingSec?: number
  riposteCritChanceBonus?: number
  iFrameRemainingSec?: number
  combatStamina?: number
  maxCombatStamina?: number
  lastParryStaminaCost?: number
  activeParryWeaponType?: WeaponQualificationKey
}

export interface ParryDeflectResult {
  readonly parried: boolean
  readonly isPerfect: boolean
  readonly fullyNegated: boolean
  readonly damageMultiplier: number
  readonly postureBroken: boolean
  readonly autoRiposteDamage: number
}

function buildParryRiposteFinisherVfxEvent(
  seq: number,
  position: WorldPoint,
  aimAngleRad: number,
): SkillVfxEvent {
  return {
    id: `vfx_riposte_finisher_${seq}`,
    seq,
    kind: 'parry_clash',
    burstKind: 'parry_riposte_finisher',
    vfxPackId: 'vfx_wuxing_burst',
    x: position.x,
    y: position.y,
    rotationRad: aimAngleRad,
    radiusPx: 92,
    worldScale: 1.5,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'metal',
    delayMs: 0,
    ttlMs: 480,
    vfx3d: {
      presetId: 'parry_riposte_finisher',
      meshKind: 'shockwave_ring',
      textureSlot: 'tex_hit_spark_cross',
      elementPalette: 'metal',
      hdrIntensity: 3.2,
      lightRadiusM: 5.5,
      lightColorHex: '#ff5263',
      hitstopMs: 60,
      cameraShakePx: 6,
      groundConform: true,
    },
  }
}

function applyWeaponUniqueParryPayoff(input: {
  readonly weapon: WeaponQualificationKey
  readonly player: MutableParryPlayer
  readonly enemy: WorldEnemyActor
  readonly worldSlice: WorldSlice
  readonly hitPipeline: CombatHitPipeline
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly collisionWorld?: WorldCollisionWorld
  readonly combatContext?: CombatContext
}): void {
  const { weapon, player, enemy, worldSlice, hitPipeline, timedStatuses, collisionWorld, combatContext } = input
  if (weapon === 'fist') {
    const wardAmt = Math.max(1, Math.round(player.combatEntity.maxHp * PARRY_TUNING_CONFIG.fistParryWardMaxHpRatio))
    if (player.combatEntity.stats.wardMax > 0) {
      hitPipeline.vitals.grantWard(player.combatEntity, wardAmt, 'ward_grant', 'parry_fist_ward')
    } else {
      hitPipeline.vitals.grantExternalWard(player.combatEntity, wardAmt, 'parry_fist_ward')
    }
    return
  }
  if (weapon === 'saber') {
    timedStatuses?.applyArmorShred(enemy.id, PARRY_TUNING_CONFIG.saberParryArmorShred, PARRY_TUNING_CONFIG.saberParryArmorShredSec)
    return
  }
  if (weapon === 'spear_staff') {
    if (timedStatuses && collisionWorld) {
      const pushAngle = Math.atan2(enemy.position.y - player.position.y, enemy.position.x - player.position.x)
      timedStatuses.applyKnockback({
        target: enemy, aimAngleRad: pushAngle, knockbackPx: PARRY_TUNING_CONFIG.spearStaffParryKnockbackPx,
        collisionWorld, combatContext,
      })
      timedStatuses.applyStagger({ target: enemy, staggerSec: PARRY_TUNING_CONFIG.spearStaffParryStaggerSec })
    }
    return
  }
  if (weapon === 'dual_dagger' && collisionWorld) {
    const offset = PARRY_TUNING_CONFIG.dualDaggerBackstabOffsetPx
    const desired = {
      x: enemy.position.x - Math.cos(enemy.aimAngleRad) * offset,
      y: enemy.position.y - Math.sin(enemy.aimAngleRad) * offset,
    }
    const clamped = collisionWorld.clampWalkableStep(player.position, desired, player.bodyRadiusPx)
    player.position.x = clamped.x
    player.position.y = clamped.y
    worldSlice.position = { x: Math.round(clamped.x), y: Math.round(clamped.y) }
    player.aimAngleRad = Math.atan2(enemy.position.y - clamped.y, enemy.position.x - clamped.x)
    player.facing = angleToWorldDirection(player.aimAngleRad)
  }
}

function executeAutomaticRiposteFinisher(input: {
  readonly player: MutableParryPlayer
  readonly enemy: WorldEnemyActor
  readonly hitPipeline: CombatHitPipeline
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly combatContext?: CombatContext
  readonly nowMs: number
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void
}): number {
  const { player, enemy, hitPipeline, timedStatuses, combatContext, nowMs, nextSeq, pushVfx, pushTelemetry } = input
  const outcome = hitPipeline.resolveActionHit(player.combatEntity, enemy.combatEntity, {
    hitGroupId: `hg_riposte_${nextSeq()}`,
    damageType: 'physical',
    components: [{ kind: 'physical', ratio: 1 }],
    powerMultiplier: PARRY_TUNING_CONFIG.autoRiposteMultiplier,
    minTargetHp: timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0,
    armorPierceFraction: PARRY_TUNING_CONFIG.autoRiposteArmorPierce,
    armorShredFraction: timedStatuses?.getArmorShredFraction(enemy.id) ?? 0,
    hitResolutionMode: 'aoe_guaranteed',
    combatContext,
    spatialHitConfirmed: true,
  })
  if (isPvpCombatContext(combatContext)) {
    timedStatuses?.applyPostureImmunity(enemy.id, PARRY_TUNING_CONFIG.pvpPostureImmunitySec)
  }
  pushVfx(buildParryRiposteFinisherVfxEvent(nextSeq(), enemy.position, player.aimAngleRad))
  pushVfx(buildCalloutVfxEvent({ seq: nextSeq(), burstKind: 'perfect_riposte', labelText: 'Tuyệt Đở · Xử Quyết!', position: enemy.position, element: 'metal' }))
  if (outcome.hpDamage > 0) {
    const dmgSeq = nextSeq()
    pushVfx({
      id: `txt_riposte_${dmgSeq}`, seq: dmgSeq, kind: 'floating_text', burstKind: 'crit', vfxPackId: null,
      x: enemy.position.x, y: enemy.position.y - 28, rotationRad: 0, radiusPx: 0, worldScale: 1.2,
      anchorPlane: 'body_25d', verticalOffsetPx: -28, element: 'metal', isCrit: true, amount: outcome.hpDamage,
      labelText: `${outcome.hpDamage}`, delayMs: 0, ttlMs: 700,
    })
  }
  pushTelemetry({ type: 'hit_resolved', timestampMs: nowMs, outcome: { ...outcome, postureBroken: true } })
  return outcome.hpDamage
}

export function resolveParryDeflectComboBC(input: {
  readonly player: MutableParryPlayer
  readonly enemy: WorldEnemyActor
  readonly worldSlice: WorldSlice
  readonly hitPipeline: CombatHitPipeline
  readonly timedStatuses?: WorldTimedStatusSystem
  readonly collisionWorld?: WorldCollisionWorld
  readonly combatContext?: CombatContext
  readonly nowMs: number
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly pushTelemetry: (ev: CombatTelemetryEvent) => void
}): ParryDeflectResult {
  const { player, enemy, worldSlice, hitPipeline, timedStatuses, collisionWorld, combatContext, nowMs, nextSeq, pushVfx, pushAudio, pushTelemetry } = input
  if ((player.parryWindowRemainingSec ?? 0) <= 0) {
    return { parried: false, isPerfect: false, fullyNegated: false, damageMultiplier: 1, postureBroken: false, autoRiposteDamage: 0 }
  }

  const isPerfect = (player.parryElapsedSec ?? 0) <= PARRY_TUNING_CONFIG.perfectWindowSec + 1e-6
  const weapon = player.activeParryWeaponType ?? 'fist'
  player.parryWindowRemainingSec = 0
  player.parryElapsedSec = 0
  player.riposteRemainingSec = PARRY_TUNING_CONFIG.riposteBuffSec
  player.riposteCritChanceBonus = weapon === 'sword' ? PARRY_TUNING_CONFIG.swordRiposteCritBonus : 0

  if (player.combatStamina !== undefined) {
    const paidCost = player.lastParryStaminaCost ?? PARRY_TUNING_CONFIG.staminaCostBase
    const refundRatio = isPerfect ? PARRY_TUNING_CONFIG.perfectStaminaRefundRatio : PARRY_TUNING_CONFIG.normalStaminaRefundRatio
    player.combatStamina = Math.min(player.maxCombatStamina ?? MAX_COMBAT_STAMINA, player.combatStamina + paidCost * refundRatio)
  }

  pushVfx(buildParryClashVfxEvent(nextSeq(), player.position, player.aimAngleRad))
  pushVfx(buildCalloutVfxEvent({
    seq: nextSeq(),
    burstKind: isPerfect ? 'perfect_parry' : 'parry',
    labelText: isPerfect ? 'Tuyệt Đở!' : 'Cách Đở!',
    position: player.position,
    element: 'metal',
  }))
  pushAudio('q_blade_voice', 'combat', 'play_sfx', nowMs, player.position)

  applyWeaponUniqueParryPayoff({ weapon, player, enemy, worldSlice, hitPipeline, timedStatuses, collisionWorld, combatContext })

  const postureImmune = timedStatuses?.isPostureImmune(enemy.id) ?? false
  const breakDamage = isPerfect
    ? PARRY_TUNING_CONFIG.breakDamageOnPerfectParry
    : PARRY_TUNING_CONFIG.breakDamageOnNormalParry
  const breakRes = postureImmune
    ? { brokeNow: false, isBroken: false }
    : applyEnemyBreakGaugeDamage({ target: enemy, amount: breakDamage, timedStatuses, pushVfx, nextSeq })

  let autoRiposteDamage = 0
  const isBoss = Boolean(enemy.combatEntity.isBoss || enemy.spawnSpec.tier === 'boss')
  const distToEnemy = Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)
  const canAutoExecute =
    isPerfect &&
    !isBoss &&
    !postureImmune &&
    (breakRes.brokeNow || breakRes.isBroken) &&
    enemy.combatEntity.alive &&
    distToEnemy <= PARRY_TUNING_CONFIG.autoRiposteReachPx
  if (canAutoExecute) {
    autoRiposteDamage = executeAutomaticRiposteFinisher({
      player, enemy, hitPipeline, timedStatuses, combatContext, nowMs, nextSeq, pushVfx, pushTelemetry,
    })
    const fullBreak = enemy.maxBreakGauge ?? resolveMaxBreakGaugeForTier(enemy.spawnSpec.tier)
    enemy.breakGauge = fullBreak
    enemy.brokenRemainingSec = 0
    enemy.breakRegenDelayRemainingSec = 0
    enemy.postureBreakStacks = 0
  }

  const negateRatio = isPerfect || weapon === 'saber' ? PARRY_TUNING_CONFIG.perfectDamageNegateRatio : PARRY_TUNING_CONFIG.normalDamageNegateRatio
  return {
    parried: true,
    isPerfect,
    fullyNegated: negateRatio >= 1,
    damageMultiplier: Math.max(0, 1 - negateRatio),
    postureBroken: breakRes.brokeNow,
    autoRiposteDamage,
  }
}
