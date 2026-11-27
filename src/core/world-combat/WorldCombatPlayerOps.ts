// Player regeneration, 2.5D locomotion, and auto-combat target/skill selection helpers.

import type {
  CombatCommand, CombatEntity, CombatSkillDef, ElementOrPhysical, SkillChannelSpec,
  SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import { COMBAT_STAMINA_REGEN_PER_SEC, MAX_COMBAT_STAMINA, PARRY_STAMINA_COST } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import {
  advanceSlotChargeTimer,
  computePlayerRealtimeWardRegenDelta,
  type SlotChargeState,
} from './WorldDirectionalVitalTracker'
import {
  computeMeleeEngageArrivalRadiusPx,
  computePlayerAgilityMoveProfile,
  isWithinMeleeCastReach,
  isWithinMeleeEngageStandoff,
  stepActorMoveToward,
  stepActorMoveVector,
} from './WorldNavSteering'

export interface ActivePlayerChannelState {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly spec: SkillChannelSpec
  readonly finisherStage: SkillStageDeliverySpec | null
  readonly castGroupId: string
  readonly aimPoint: WorldPoint | null
  remainingSec: number
  tickAccumSec: number
  tickIndex: number
}

export interface PendingReturnOriginState {
  readonly x: number
  readonly y: number
  remainingSec: number
  readonly element: ElementOrPhysical
  readonly burstKind: string
  readonly faceTargetId?: string
  readonly facePoint?: WorldPoint
}

export interface PlayerActorState extends WorldSpatialActor {
  readonly kind: 'player'
  moveDirX: number; moveDirY: number; moveTargetPoint: WorldPoint | null
  isMoving: boolean; isResting: boolean
  attackPoseRemainingSec: number; uninterruptibleAnimRemainingSec: number
  activeAnimClip: string | null; activeAnimSeq: number; activeAnimStartOffsetSec: number; comboEntryMode: 'chained' | 'from_stance' | null
  activeChannel: ActivePlayerChannelState | null
  castOriginAnchor: WorldPoint | null; pendingReturnOrigin: PendingReturnOriginState | null
  facingLockTargetId: string | null; facingLockPoint: WorldPoint | null; facingLockRemainingSec: number
  wrongWeaponCalloutCooldownSec: number; hurtFlashRemainingMs: number
  parryCooldownRemainingSec: number; parryWindowRemainingSec: number; parryElapsedSec: number
  riposteRemainingSec: number; riposteCritChanceBonus: number; iFrameRemainingSec: number
  combatStamina: number; maxCombatStamina: number; combatStaminaRegenPauseSec: number
  lastParryStaminaCost: number; activeParryWeaponType: WeaponQualificationKey
  passiveWardInitKitId: string | null; passiveWardCeilingApplied?: number
  cooldownBySlot: Map<SkillSlotId, number>
  chargesBySlot: Map<SkillSlotId, SlotChargeState>
}

function stepPlayerRealtimeRegen(
  player: PlayerActorState, vitals: EntityVitalsSystem, dtSeconds: number, passiveWardSpec?: SkillPassiveWardAuraSpec | null,
): void {
  if (!player.combatEntity.alive) return
  const mult = player.isResting ? 3.0 : 1.0
  const wardDelta = computePlayerRealtimeWardRegenDelta(player, dtSeconds, passiveWardSpec)
  vitals.applyRealtimeRegen(
    player.combatEntity,
    {
      hp: player.combatEntity.stats.hpRegenPerSecond * mult * dtSeconds,
      mp: player.combatEntity.stats.mpRegenPerSecond * mult * dtSeconds,
      ...(wardDelta > 0 ? { ward: wardDelta } : {}),
    },
    'player',
  )
}

function stepPlayerLocomotion(
  player: PlayerActorState, worldSlice: WorldSlice, collisionWorld: WorldCollisionWorld, dtSeconds: number,
): void {
  if (!player.combatEntity.alive || player.isResting || player.uninterruptibleAnimRemainingSec > 0.001) {
    player.isMoving = false
    return
  }
  const profile = computePlayerAgilityMoveProfile({
    dexterity: player.combatEntity.stats.dexterity, speedStat: player.combatEntity.stats.speed,
    skillMoveSpeedMultiplier: player.combatEntity.stats.moveSpeedMultiplier,
  })
  if (Math.hypot(player.moveDirX, player.moveDirY) > 0.01) {
    const moved = stepActorMoveVector(player.position, player.moveDirX, player.moveDirY, profile.moveSpeedPxPerSec, dtSeconds, collisionWorld)
    player.isMoving = moved.moved
    if (moved.moved) { player.facing = moved.facing; player.aimAngleRad = moved.aimAngleRad }
  } else if (player.moveTargetPoint) {
    const moved = stepActorMoveToward(player.position, player.moveTargetPoint, profile.moveSpeedPxPerSec, dtSeconds, 6, collisionWorld, 14, player.id)
    player.isMoving = moved.moved; player.facing = moved.facing; player.aimAngleRad = moved.aimAngleRad
    if (moved.arrived || !moved.moved) player.moveTargetPoint = null
  } else {
    player.isMoving = false
  }
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
  worldSlice.facing = player.facing
}

function pickAutoCombatTarget(
  player: PlayerActorState, enemies: readonly WorldEnemyActor[], selectedTargetId: string | null,
): WorldEnemyActor | null {
  const current = enemies.find((e) => e.id === selectedTargetId && e.actorState !== 'dead' && e.combatEntity.alive)
  if (current) return current
  let best: WorldEnemyActor | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.spawnSpec.isImmortalDummy) continue
    const d = Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)
    if (d < bestDist) { bestDist = d; best = enemy }
  }
  return best
}

export function interactZoneRelayStation(input: {
  readonly zone: WorldZoneDef | null; readonly player: PlayerActorState; readonly worldSlice: WorldSlice; readonly relayId: string
}): { readonly handled: boolean; readonly unlocked: boolean; readonly position?: WorldPoint } {
  const { zone, player, worldSlice, relayId } = input
  const relay = zone?.relayStations.find((station) => station.id === relayId)
  if (!relay) return { handled: false, unlocked: false }
  const dist = Math.hypot(relay.position.x - player.position.x, relay.position.y - player.position.y)
  if (dist > 180) {
    player.moveTargetPoint = { ...relay.position }; player.moveDirX = 0; player.moveDirY = 0; player.isResting = false
    return { handled: true, unlocked: false, position: relay.position }
  }
  const alreadyUnlocked = worldSlice.unlockedRelayStationIds.includes(relay.id)
  if (!alreadyUnlocked) worldSlice.unlockedRelayStationIds.push(relay.id)
  return { handled: true, unlocked: !alreadyUnlocked, position: relay.position }
}

function advanceAutoCombatApproach(input: {
  readonly player: PlayerActorState; readonly target: WorldEnemyActor
  readonly autoSkill: CombatSkillDef; readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld; readonly dtSeconds: number; readonly pxPerMeter?: number
}): boolean {
  const { player, target, autoSkill, worldSlice, pxPerMeter } = input
  const inAutoStandoff = autoSkill.meleeContactStandoffM !== undefined
    ? isWithinMeleeEngageStandoff(player.position, target.position, autoSkill, pxPerMeter, 0.08)
    : Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y) <= autoSkill.engageRangePx * 0.9
  if (inAutoStandoff || player.isMoving) return !inAutoStandoff
  const profile = computePlayerAgilityMoveProfile({
    dexterity: player.combatEntity.stats.dexterity, speedStat: player.combatEntity.stats.speed,
    skillMoveSpeedMultiplier: player.combatEntity.stats.moveSpeedMultiplier,
  })
  const arrivalRadiusPx = computeMeleeEngageArrivalRadiusPx(autoSkill, pxPerMeter, 0.96)
  const moved = stepActorMoveToward(
    player.position, target.position, profile.moveSpeedPxPerSec, input.dtSeconds, arrivalRadiusPx, input.collisionWorld, 14, player.id,
  )
  player.isMoving = moved.moved; player.facing = moved.facing; player.aimAngleRad = moved.aimAngleRad
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
  worldSlice.facing = player.facing
  return true
}

export function stepPlayerAutoCombat(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly autoSkill: CombatSkillDef; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly combatSlice: CombatSlice
  readonly collisionWorld: WorldCollisionWorld; readonly dtSeconds: number; readonly pxPerMeter?: number
  readonly setSelectedTargetId: (id: string) => void
  readonly lockedSlots?: ReadonlySet<SkillSlotId>; readonly tryCastSkill: (slotId: SkillSlotId, aimPoint: WorldPoint) => boolean
}): void {
  const { player, enemies, autoSkill, combatSlice } = input
  if (player.uninterruptibleAnimRemainingSec > 0.001) return
  if (autoSkill.extendedParryCounterSpec && player.attackPoseRemainingSec > 0.001 && (player.parryWindowRemainingSec ?? 0) <= 0.001) return
  const target = pickAutoCombatTarget(player, enemies, input.selectedTargetId)
  if (!target) return
  input.setSelectedTargetId(target.id)
  if (advanceAutoCombatApproach({ player, target, autoSkill, worldSlice: input.worldSlice, collisionWorld: input.collisionWorld, dtSeconds: input.dtSeconds, pxPerMeter: input.pxPerMeter })) return

  for (const slotId of ['ultimate', 'special', 'agile', 'auto'] as const) {
    if (!combatSlice.autoCastBySlot[slotId] || input.lockedSlots?.has(slotId)) continue
    if (slotId === 'auto' && autoSkill.extendedParryCounterSpec) {
      if ((player.parryWindowRemainingSec ?? 0) > 0.001) continue
      const enemyReadyToStrike = enemies.some(
        (e) =>
          isLivingEnemyActor(e) &&
          (e.actorState === 'windup' || Math.hypot(e.position.x - player.position.x, e.position.y - player.position.y) <= 125),
      )
      if (!enemyReadyToStrike) continue
    }
    if (input.tryCastSkill(slotId, target.position)) break
  }
}

function clearLocomotionFacingLock(player: PlayerActorState): void {
  player.facingLockRemainingSec = 0; player.facingLockTargetId = null; player.facingLockPoint = null
}

export function applyLocomotionOrRestCommand(player: PlayerActorState, cmd: CombatCommand): boolean {
  const isLocomotionOrRest =
    cmd.kind === 'move_direction' || cmd.kind === 'move_to_point' || cmd.kind === 'stop_move' || cmd.kind === 'toggle_rest'
  if (!isLocomotionOrRest) return false
  if (player.uninterruptibleAnimRemainingSec > 0.001) {
    player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = null; player.isMoving = false
    return true
  }
  if (cmd.kind === 'move_direction') {
    player.moveDirX = cmd.dx; player.moveDirY = cmd.dy
    if (Math.hypot(cmd.dx, cmd.dy) > 0.01) { player.moveTargetPoint = null; player.isResting = false; clearLocomotionFacingLock(player) }
    return true
  }
  if (cmd.kind === 'move_to_point') {
    player.moveTargetPoint = { ...cmd.point }; player.moveDirX = 0; player.moveDirY = 0; player.isResting = false; clearLocomotionFacingLock(player)
    return true
  }
  if (cmd.kind === 'stop_move') { player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = null; return true }
  if (cmd.kind === 'toggle_rest' && player.combatEntity.alive) {
    player.isResting = cmd.active ?? !player.isResting
    if (player.isResting) { player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = null; clearLocomotionFacingLock(player) }
    return true
  }
  return false
}

export function buildRestoredPlayerActorState(input: {
  readonly entity: CombatEntity; readonly combatSlice: CombatSlice; readonly worldSlice: WorldSlice
  readonly zone: WorldZoneDef; readonly vitals: EntityVitalsSystem; readonly isBlocked: (x: number, y: number) => boolean
}): PlayerActorState {
  const { entity, combatSlice, worldSlice, zone, vitals, isBlocked } = input
  const safeHpFrac = combatSlice.lastHpRatio > 0 ? Math.min(1, combatSlice.lastHpRatio) : 1
  const targetHp = Math.max(1, Math.min(entity.maxHp, Math.round(entity.maxHp * safeHpFrac)))
  if (targetHp < entity.maxHp) vitals.applyDirectDamage(entity, entity.maxHp - targetHp, 'damage', 'restore')
  const safeMpFrac = combatSlice.lastMpRatio >= 0 ? Math.min(1, combatSlice.lastMpRatio) : 1
  if (safeMpFrac < 1) vitals.spendMp(entity, Math.round(entity.maxMp * (1 - safeMpFrac)), 'restore')
  const startPos = isBlocked(worldSlice.position.x, worldSlice.position.y) ? { ...zone.safeSpawn } : { ...worldSlice.position }
  worldSlice.position = { ...startPos }
  return {
    id: 'player', kind: 'player', position: { ...startPos }, bodyRadiusPx: 16,
    facing: worldSlice.facing, aimAngleRad: 0, actorState: 'idle', combatEntity: entity,
    moveDirX: 0, moveDirY: 0, moveTargetPoint: null, isMoving: false, isResting: false,
    attackPoseRemainingSec: 0, uninterruptibleAnimRemainingSec: 0,
    activeAnimClip: null, activeAnimSeq: 0, activeAnimStartOffsetSec: 0, comboEntryMode: null, activeChannel: null,
    castOriginAnchor: null, pendingReturnOrigin: null,
    facingLockTargetId: null, facingLockPoint: null, facingLockRemainingSec: 0,
    wrongWeaponCalloutCooldownSec: 0, hurtFlashRemainingMs: 0,
    parryCooldownRemainingSec: 0, parryWindowRemainingSec: 0, parryElapsedSec: 0, riposteRemainingSec: 0, riposteCritChanceBonus: 0, iFrameRemainingSec: 0,
    combatStamina: MAX_COMBAT_STAMINA, maxCombatStamina: MAX_COMBAT_STAMINA, combatStaminaRegenPauseSec: 0, lastParryStaminaCost: PARRY_STAMINA_COST, activeParryWeaponType: 'fist',
    passiveWardInitKitId: null, cooldownBySlot: new Map(), chargesBySlot: new Map(),
  }
}

function isLivingEnemyActor(actor: WorldEnemyActor | null | undefined): actor is WorldEnemyActor {
  return Boolean(actor && actor.actorState !== 'dead' && actor.combatEntity.alive && actor.combatEntity.currentHp > 0)
}

/** Advance player cooldowns, charge timers, pose/flash/action timers, combat stamina, and realtime vitals regen. */
export function tickPlayerTimersAndRegen(
  player: PlayerActorState, vitals: EntityVitalsSystem, dtSeconds: number,
  slotsOrder: readonly SkillSlotId[], passiveWardSpec?: SkillPassiveWardAuraSpec | null,
): void {
  for (const slot of slotsOrder) {
    const rem = player.cooldownBySlot.get(slot) ?? 0
    if (rem > 0) player.cooldownBySlot.set(slot, Math.max(0, rem - dtSeconds))
    const chargeSt = player.chargesBySlot.get(slot)
    if (chargeSt) advanceSlotChargeTimer(chargeSt, dtSeconds)
  }
  player.uninterruptibleAnimRemainingSec = Math.max(0, player.uninterruptibleAnimRemainingSec - dtSeconds)
  player.attackPoseRemainingSec = Math.max(0, player.attackPoseRemainingSec - dtSeconds)
  if (player.attackPoseRemainingSec <= 0 && player.uninterruptibleAnimRemainingSec <= 0) {
    player.activeAnimClip = null; player.activeAnimStartOffsetSec = 0; player.comboEntryMode = null
  }
  player.wrongWeaponCalloutCooldownSec = Math.max(0, player.wrongWeaponCalloutCooldownSec - dtSeconds)
  player.hurtFlashRemainingMs = Math.max(0, player.hurtFlashRemainingMs - dtSeconds * 1000)
  player.parryCooldownRemainingSec = Math.max(0, player.parryCooldownRemainingSec - dtSeconds)
  if (player.parryWindowRemainingSec > 0) {
    player.parryElapsedSec += dtSeconds
    player.parryWindowRemainingSec = Math.max(0, player.parryWindowRemainingSec - dtSeconds)
    if (player.parryWindowRemainingSec <= 0) player.parryElapsedSec = 0
  }
  player.riposteRemainingSec = Math.max(0, player.riposteRemainingSec - dtSeconds)
  if (player.riposteRemainingSec <= 0) player.riposteCritChanceBonus = 0
  player.iFrameRemainingSec = Math.max(0, player.iFrameRemainingSec - dtSeconds)
  player.combatStaminaRegenPauseSec = Math.max(0, player.combatStaminaRegenPauseSec - dtSeconds)
  if (player.combatEntity.alive && player.combatStaminaRegenPauseSec <= 0 && player.combatStamina < player.maxCombatStamina) {
    player.combatStamina = Math.min(player.maxCombatStamina, player.combatStamina + COMBAT_STAMINA_REGEN_PER_SEC * dtSeconds)
  }
  player.combatEntity.secondsSinceLastHitLanded += dtSeconds
  stepPlayerRealtimeRegen(player, vitals, dtSeconds, passiveWardSpec)
}

/** Walk player directly toward a world point and cancel resting or manual vector steering. */
export function walkPlayerTowardPoint(player: PlayerActorState, point: WorldPoint): void {
  player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = { ...point }; player.isResting = false
}

/** Return true when a non-dash skill has a living lockedTarget and no living enemy inside reach. */
export function shouldWalkInsteadOfNonDashCast(input: {
  readonly player: PlayerActorState; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly lockedTarget: WorldEnemyActor | null; readonly enemies: readonly WorldEnemyActor[]; readonly pxPerMeter?: number
}): boolean {
  if (input.skill.extendedParryCounterSpec || input.stage.freeDirectionalDash || (input.stage.dashDistancePx && input.stage.dashDistancePx > 0)) return false
  if (!isLivingEnemyActor(input.lockedTarget)) return false
  for (const enemy of input.enemies) {
    if (!isLivingEnemyActor(enemy)) continue
    if (isWithinMeleeCastReach(input.player.position, enemy, input.skill, input.pxPerMeter)) return false
  }
  return true
}

/** Initiate click-to-engage: cast auto immediately if in reach, else walk toward the target. */
export function beginEngageTarget(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly pxPerMeter?: number
  readonly targetId: string; readonly autoSkill: CombatSkillDef; readonly tryCastAuto: (aimPoint: WorldPoint) => boolean
}): string | null {
  if (!input.player.combatEntity.alive || input.player.uninterruptibleAnimRemainingSec > 0.001) return null
  const target = input.enemies.find((e) => e.id === input.targetId && isLivingEnemyActor(e)) ?? null
  if (!target) return null
  if (isWithinMeleeEngageStandoff(input.player.position, target.position, input.autoSkill, input.pxPerMeter)) {
    input.player.moveDirX = 0; input.player.moveDirY = 0; input.player.moveTargetPoint = null
    input.player.isMoving = false; input.player.isResting = false
    return input.tryCastAuto(target.position) ? null : target.id
  }
  walkPlayerTowardPoint(input.player, target.position)
  return target.id
}

/** Step player locomotion and active click-to-engage chase, striking with auto once in reach. */
export function stepPlayerLocomotionAndEngage(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly pendingEngageTargetId: string | null; readonly selectedTargetId: string | null
  readonly autoSkill: CombatSkillDef; readonly autoCombatEnabled: boolean; readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld; readonly dtSeconds: number; readonly pxPerMeter?: number
  readonly tryCastAuto: (aimPoint: WorldPoint) => boolean
}): string | null {
  const { player, autoSkill } = input
  let activeId =
    input.pendingEngageTargetId &&
    !input.autoCombatEnabled &&
    !player.isResting &&
    player.uninterruptibleAnimRemainingSec <= 0.001 &&
    player.combatEntity.alive &&
    input.selectedTargetId === input.pendingEngageTargetId
      ? input.pendingEngageTargetId
      : null
  let target = activeId ? (input.enemies.find((e) => e.id === activeId && isLivingEnemyActor(e)) ?? null) : null
  if (!target) activeId = null

  let chased = false
  if (target) {
    if (!isWithinMeleeEngageStandoff(player.position, target.position, autoSkill, input.pxPerMeter)) {
      walkPlayerTowardPoint(player, target.position)
      chased = true
    } else {
      player.moveTargetPoint = null
      player.isMoving = false
    }
  }

  stepPlayerLocomotion(player, input.worldSlice, input.collisionWorld, input.dtSeconds)

  if (!activeId || !target) return null
  target = input.enemies.find((e) => e.id === activeId && isLivingEnemyActor(e)) ?? null
  if (!target) return null
  if (isWithinMeleeEngageStandoff(player.position, target.position, autoSkill, input.pxPerMeter)) {
    player.moveTargetPoint = null
    player.isMoving = false
    return input.tryCastAuto(target.position) ? null : target.id
  }
  return chased && !player.isMoving ? null : target.id
}
