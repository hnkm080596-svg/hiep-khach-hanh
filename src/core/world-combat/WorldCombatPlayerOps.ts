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
import { filterRuntimeAutoCombatSlots } from '../combat/wuxiaCombatBridge'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import {
  BATTLE_STAMINA_REGEN_PAUSE_SEC,
  DEFAULT_AUTO_ATTACK_STAMINA_COST,
  DEFAULT_BATTLE_STAMINA_REGEN_PER_SEC,
  DEFAULT_MAX_BATTLE_STAMINA,
} from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { resetPlayerAerialState, type PlayerAerialStepState } from './WorldTheVanAerialHelper'
import {
  advanceSlotChargeTimer,
  computePlayerRealtimeWardRegenDelta,
  hasAvailablePlayerSkillCharge,
  type SlotChargeState,
} from './WorldDirectionalVitalTracker'
import { px46ToMeters, worldGroundDistanceMeters } from './spatial/worldCombatMeters'
import {
  angleToWorldDirection,
  compassDirectionToAngleRad,
  computePlayerAgilityMoveProfile,
  stepActorMoveToward,
  stepActorMoveVector,
} from './WorldNavSteering'
import { computeAutoHuntSteeringVector } from './WorldAutoHuntSteering'

export interface ActivePlayerChannelState {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly spec: SkillChannelSpec
  readonly finisherStage: SkillStageDeliverySpec | null
  readonly castGroupId: string
  readonly aimPoint: WorldPoint | null
  remainingSec: number
  elapsedSec: number
  tickAccumSec: number
  tickIndex: number
}

export interface ActiveMobileLoopState {
  readonly standAnimClip: string
  readonly moveAnimClip: string
  readonly moveSpeedMultiplier: number
  remainingSec: number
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

const COMBAT_STRIDE_SPEED_MULTIPLIER = 0.5

const REST_STAND_UP_HOLD_SEC = 0.35

export interface PlayerActorState extends WorldSpatialActor {
  readonly kind: 'player'
  moveDirX: number; moveDirY: number
  lastMoveStepDx?: number; lastMoveStepDy?: number
  autoWalkTarget: { readonly x: number; readonly y: number; readonly stopRadiusPx: number } | null
  isMoving: boolean; isBackpedaling?: boolean; isResting: boolean
  restStandUpHoldRemainingSec?: number
  currentMoveSpeedPxPerSec: number
  combatStanceRemainingSec: number
  attackPoseRemainingSec: number; attackCommitRemainingSec: number; uninterruptibleAnimRemainingSec: number
  activeAnimClip: string | null; activeAnimSeq: number; activeAnimStartOffsetSec: number; activeAnimTimeScale?: number; comboEntryMode: 'chained' | 'from_stance' | null
  activeChannel: ActivePlayerChannelState | null
  activeMobileLoop?: ActiveMobileLoopState | null
  castOriginAnchor: WorldPoint | null; pendingReturnOrigin: PendingReturnOriginState | null
  facingLockTargetId: string | null; facingLockPoint: WorldPoint | null; facingLockRemainingSec: number
  wrongWeaponCalloutCooldownSec: number; hurtFlashRemainingMs: number
  iFrameRemainingSec: number
  travelDepartureImmunitySec?: number
  spiritButterflyActive?: boolean
  postReformGraceSec?: number
  battleStamina: number; maxBattleStamina: number; battleStaminaRegenPerSec: number; battleStaminaRegenPauseSec: number
  autoAttackStaminaCost: number
  lastEquippedWeaponKey?: WeaponQualificationKey
  passiveWardInitKitId: string | null; passiveWardCeilingApplied?: number
  cooldownBySlot: Map<SkillSlotId, number>
  chargesBySlot: Map<SkillSlotId, SlotChargeState>
  airborneHeightM?: number
  airborneStage?: 0 | 1 | 2
  aerialStepState?: PlayerAerialStepState
  langBaStanceActive?: boolean
  langBaPalaceRadiusM?: number
  langBaBacMinhFusionActive?: boolean
  mountRideEnabled?: boolean
  agileSpeedBoostActive?: boolean
  lastVortexImpactPoint?: WorldPoint | null
}

function stepPlayerRealtimeRegen(
  player: PlayerActorState, vitals: EntityVitalsSystem, dtSeconds: number, passiveWardSpec?: SkillPassiveWardAuraSpec | null,
  oocHpRegenMult = 1, inCombat = false,
): void {
  if (!player.combatEntity.alive) return
  const mult = player.isResting ? 3.0 : 1.0
  const wardDelta = computePlayerRealtimeWardRegenDelta(player, dtSeconds, passiveWardSpec)
  const mpDrainChannelActive = Boolean(
    player.activeChannel?.spec.continuousUntilStopped && (player.activeChannel.spec.mpDrainMaxMpFractionPerSec ?? 0) > 0,
  )
  // Baseline HP/MP regen only ticks out-of-combat; inside combat ONLY Xinfa 2s ticks and consumables/skills heal/restore MP.
  const hpRegenAmount = inCombat ? 0 : player.combatEntity.stats.hpRegenPerSecond * mult * oocHpRegenMult * dtSeconds
  const mpRegenAmount = inCombat || mpDrainChannelActive ? 0 : player.combatEntity.stats.mpRegenPerSecond * mult * dtSeconds
  vitals.applyRealtimeRegen(
    player.combatEntity,
    {
      hp: hpRegenAmount,
      mp: mpRegenAmount,
      ...(wardDelta > 0 ? { ward: wardDelta } : {}),
    },
    'player',
  )
}

function syncPlayerMobileLoopClip(player: PlayerActorState): void {
  if (!player.activeMobileLoop || player.activeMobileLoop.remainingSec <= 0.001) {
    player.activeMobileLoop = null
    return
  }
  if (!player.activeChannel && player.uninterruptibleAnimRemainingSec <= 0.001) {
    player.activeAnimClip = player.isMoving ? player.activeMobileLoop.moveAnimClip : player.activeMobileLoop.standAnimClip
  }
}

export function beginPlayerMobileLoop(
  player: PlayerActorState,
  spec: NonNullable<SkillStageDeliverySpec['continuousMobileLoop']>,
  poseDurationSec: number,
): { readonly nextClip: string; readonly keepSameClip: boolean } {
  const wasInLoop = player.activeAnimClip === spec.standAnimClip || player.activeAnimClip === spec.moveAnimClip
  player.activeMobileLoop = {
    standAnimClip: spec.standAnimClip,
    moveAnimClip: spec.moveAnimClip,
    moveSpeedMultiplier: spec.moveSpeedMultiplier,
    remainingSec: Math.max(poseDurationSec, spec.holdSec),
  }
  return {
    nextClip: player.isMoving ? spec.moveAnimClip : spec.standAnimClip,
    keepSameClip: wasInLoop,
  }
}

function resolvePlayerEffectiveMoveSpeedPx(
  player: PlayerActorState,
  baseSpeedPxPerSec: number,
  outOfCombatMoveSpeedBonus = 0,
  hasActiveCombatEnemies = false,
): number {
  const exemptFromStrideSlow =
    (player.airborneHeightM ?? 0) > 0.01 ||
    (player.aerialStepState?.stage ?? 0) > 0 ||
    player.agileSpeedBoostActive === true
  const inCombatNow =
    hasActiveCombatEnemies ||
    player.combatStanceRemainingSec > 0.001 ||
    player.attackPoseRemainingSec > 0.001 ||
    Boolean(player.activeChannel) ||
    Boolean(player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) ||
    player.hurtFlashRemainingMs > 0
  if (player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) {
    return Math.round(
      baseSpeedPxPerSec * Math.min(player.activeMobileLoop.moveSpeedMultiplier, COMBAT_STRIDE_SPEED_MULTIPLIER),
    )
  }
  if (inCombatNow && !exemptFromStrideSlow) return Math.round(baseSpeedPxPerSec * COMBAT_STRIDE_SPEED_MULTIPLIER)
  const rawOoc = player.mountRideEnabled === false ? 0 : outOfCombatMoveSpeedBonus
  const oocBonus = Math.max(0, Math.min(0.5, Number.isFinite(rawOoc) ? rawOoc : 0))
  return Math.round(baseSpeedPxPerSec * (1 + oocBonus))
}

function stepPlayerAutoWalkTarget(
  player: PlayerActorState,
  collisionWorld: WorldCollisionWorld,
  moveSpeedPx: number,
  dtSeconds: number,
): void {
  const target = player.autoWalkTarget
  if (!target) return
  let stepped = stepActorMoveToward(
    player.position,
    target,
    moveSpeedPx,
    dtSeconds,
    target.stopRadiusPx,
    collisionWorld,
    14,
    player.id,
    player.facing,
  )
  if (!stepped.arrived && !stepped.moved) {
    collisionWorld.invalidateNavigationCache(player.id)
    stepped = stepActorMoveToward(
      player.position,
      target,
      moveSpeedPx,
      dtSeconds,
      target.stopRadiusPx,
      collisionWorld,
      14,
      player.id,
      player.facing,
    )
  }
  player.isMoving = stepped.moved && !stepped.arrived
  player.currentMoveSpeedPxPerSec = player.isMoving ? moveSpeedPx : 0
  if (stepped.moved) { player.facing = stepped.facing; player.aimAngleRad = stepped.aimAngleRad }
  if (stepped.arrived || !stepped.moved) { player.autoWalkTarget = null; player.moveDirX = 0; player.moveDirY = 0 }
}

/** Advance manual WASD or move_to auto-walk locomotion. */
export function stepPlayerManualLocomotion(
  player: PlayerActorState, worldSlice: WorldSlice, collisionWorld: WorldCollisionWorld, dtSeconds: number,
  outOfCombatMoveSpeedBonus = 0, hasActiveCombatEnemies = false,
): void {
  if (!player.combatEntity.alive || player.isResting || (player.restStandUpHoldRemainingSec ?? 0) > 0.001 || player.uninterruptibleAnimRemainingSec > 0.001 || player.attackCommitRemainingSec > 0.001 || !(dtSeconds > 0)) {
    player.isMoving = false; player.currentMoveSpeedPxPerSec = 0; player.lastMoveStepDx = 0; player.lastMoveStepDy = 0; return
  }
  const prevX = player.position.x
  const prevY = player.position.y
  const profile = computePlayerAgilityMoveProfile({
    dexterity: player.combatEntity.stats.dexterity, speedStat: player.combatEntity.stats.speed,
    skillMoveSpeedMultiplier: player.combatEntity.stats.moveSpeedMultiplier,
  })
  const moveSpeedPx = resolvePlayerEffectiveMoveSpeedPx(player, profile.moveSpeedPxPerSec, outOfCombatMoveSpeedBonus, hasActiveCombatEnemies)
  if (player.autoWalkTarget) {
    stepPlayerAutoWalkTarget(player, collisionWorld, moveSpeedPx, dtSeconds)
  } else if (Math.hypot(player.moveDirX, player.moveDirY) > 0.01) {
    const moved = stepActorMoveVector(player.position, player.moveDirX, player.moveDirY, moveSpeedPx, dtSeconds, collisionWorld, 14, player.facing)
    player.isMoving = moved.moved; player.currentMoveSpeedPxPerSec = moved.moved ? moveSpeedPx : 0
    if (moved.moved) { player.facing = moved.facing; player.aimAngleRad = moved.aimAngleRad }
  } else {
    player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
  }
  player.lastMoveStepDx = player.isMoving ? player.position.x - prevX : 0
  player.lastMoveStepDy = player.isMoving ? player.position.y - prevY : 0
  if (player.isMoving && !player.activeChannel && player.uninterruptibleAnimRemainingSec <= 0.001) cancelInterruptibleAttackPoseOnLocomotion(player)
  syncPlayerMobileLoopClip(player)
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
  worldSlice.facing = player.facing
}

function pickSelectedLivingTarget(
  enemies: readonly WorldEnemyActor[], selectedTargetId: string | null,
): WorldEnemyActor | null {
  if (!selectedTargetId) return null
  return enemies.find((e) => e.id === selectedTargetId && isLivingEnemyActor(e)) ?? null
}

function pickAutoHuntMob(player: PlayerActorState, enemies: readonly WorldEnemyActor[]): WorldEnemyActor | null {
  let best: WorldEnemyActor | null = null; let bestDist = Number.POSITIVE_INFINITY
  for (const e of enemies) {
    if (!isLivingEnemyActor(e) || e.spawnSpec.isImmortalDummy) continue
    const d = Math.hypot(e.position.x - player.position.x, e.position.y - player.position.y)
    if (d < bestDist) { bestDist = d; best = e }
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
    return { handled: true, unlocked: false, position: relay.position }
  }
  const alreadyUnlocked = worldSlice.unlockedRelayStationIds.includes(relay.id)
  if (!alreadyUnlocked) worldSlice.unlockedRelayStationIds.push(relay.id)
  return { handled: true, unlocked: !alreadyUnlocked, position: relay.position }
}

function computeAutoHuntMoveSpeedPx(
  player: PlayerActorState,
  hasActiveCombatEnemies: boolean,
): number {
  const profile = computePlayerAgilityMoveProfile({
    dexterity: player.combatEntity.stats.dexterity,
    speedStat: player.combatEntity.stats.speed,
    skillMoveSpeedMultiplier: player.combatEntity.stats.moveSpeedMultiplier,
  })
  return resolvePlayerEffectiveMoveSpeedPx(player, profile.moveSpeedPxPerSec, 0, hasActiveCombatEnemies)
}

function resolveAutoCombatCandidateOrder(
  activeSkillsBySlot?: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  equippedWeapon?: WeaponQualificationKey,
): readonly SkillSlotId[] {
  const rawOrder: readonly SkillSlotId[] = ['ultimate', 'special', 'agile', 'auto']
  if (!activeSkillsBySlot || !equippedWeapon) return rawOrder
  return filterRuntimeAutoCombatSlots(
    rawOrder.map((slotId) => ({
      slotId,
      skill: activeSkillsBySlot[slotId],
      requiredWeapon: activeSkillsBySlot[slotId].weaponQualification ?? equippedWeapon,
    })),
    equippedWeapon,
  )
}

function resolveSkillProximityReachMeters(player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec | undefined, enemy: WorldEnemyActor): number {
  if (!stage) return px46ToMeters(skill.engageRangePx + player.bodyRadiusPx + enemy.bodyRadiusPx)
  if (stage.targetingMode === 'self_aoe') return px46ToMeters(stage.defaultAoeRadiusPx + enemy.bodyRadiusPx)
  if (stage.targetingMode === 'projectile') return px46ToMeters(Math.max(skill.engageRangePx, stage.projectileSpec?.maxRangePx ?? 0) + enemy.bodyRadiusPx)
  if (stage.targetingMode === 'line_pierce') return px46ToMeters(Math.max(skill.engageRangePx, stage.defaultAoeRadiusPx) + enemy.bodyRadiusPx)
  if (stage.targetingMode === 'melee_arc') return px46ToMeters(Math.min(skill.engageRangePx + player.bodyRadiusPx, (stage.forwardGroundOffsetPx ?? 0) + stage.defaultAoeRadiusPx) + enemy.bodyRadiusPx)
  return px46ToMeters(skill.engageRangePx + player.bodyRadiusPx + enemy.bodyRadiusPx)
}

function pickNearestEnemyInSkillRange(
  player: PlayerActorState, enemies: readonly WorldEnemyActor[], selectedTargetId: string | null, selectedAutoAcquired: boolean,
  skill: CombatSkillDef, stage: SkillStageDeliverySpec | undefined, pxPerMeter?: number, excludeImmortalDummy = false,
): WorldEnemyActor | null {
  if (!selectedAutoAcquired) {
    const locked = pickSelectedLivingTarget(enemies, selectedTargetId)
    if (locked && (!excludeImmortalDummy || !locked.spawnSpec.isImmortalDummy) && worldGroundDistanceMeters(player.position, locked.position, pxPerMeter) <= resolveSkillProximityReachMeters(player, skill, stage, locked)) return locked
  }
  let best: WorldEnemyActor | null = null; let bestDistM = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (!isLivingEnemyActor(enemy) || (excludeImmortalDummy && enemy.spawnSpec.isImmortalDummy)) continue
    const dM = worldGroundDistanceMeters(player.position, enemy.position, pxPerMeter)
    if (dM <= resolveSkillProximityReachMeters(player, skill, stage, enemy) && dM < bestDistM) { bestDistM = dM; best = enemy }
  }
  return best
}

/** True iff any living enemy sits within auto-skill proximity reach (used to apply -50% combat stride on tick 1). */
export function hasProximityAutoCombatTarget(
  player: PlayerActorState, enemies: readonly WorldEnemyActor[], selectedTargetId: string | null, selectedAutoAcquired: boolean,
  autoSkill: CombatSkillDef, stage: SkillStageDeliverySpec | undefined, pxPerMeter?: number,
): boolean {
  return pickNearestEnemyInSkillRange(player, enemies, selectedTargetId, selectedAutoAcquired, autoSkill, stage, pxPerMeter) !== null
}

function tryCastReadyAutoCombatSlot(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly selectedTargetAutoAcquired?: boolean; readonly autoSkill: CombatSkillDef; readonly combatSlice: CombatSlice; readonly pxPerMeter?: number
  readonly activeSkillsBySlot?: Readonly<Record<SkillSlotId, CombatSkillDef>>; readonly lockedSlots?: ReadonlySet<SkillSlotId>
  readonly candidateOrder: readonly SkillSlotId[]; readonly fixedTarget: WorldEnemyActor | null; readonly excludeImmortalDummy?: boolean
  readonly resolveNextStage?: (skill: CombatSkillDef) => SkillStageDeliverySpec | undefined
  readonly onAutoCastTargetEngaged?: (targetId: string) => void
  readonly tryCastSkill: (slotId: SkillSlotId, aimPoint: WorldPoint) => boolean
}): boolean {
  const { player, enemies, autoSkill, combatSlice, fixedTarget } = input
  for (const slotId of input.candidateOrder) {
    if (slotId === 'agile' || !combatSlice.autoCastBySlot[slotId] || input.lockedSlots?.has(slotId)) continue
    const skill = input.activeSkillsBySlot?.[slotId] ?? (slotId === 'auto' ? autoSkill : undefined)
    if (!skill || !canStartPlayerSkillCast(player, skill, slotId)) continue
    if (slotId === 'auto' && player.battleStamina < player.autoAttackStaminaCost) continue
    const nextStage = input.resolveNextStage?.(skill) ?? skill.stages[0]
    const target = fixedTarget ?? pickNearestEnemyInSkillRange(player, enemies, input.selectedTargetId, Boolean(input.selectedTargetAutoAcquired), skill, nextStage, input.pxPerMeter, Boolean(input.excludeImmortalDummy))
    if (target && input.tryCastSkill(slotId, target.position)) {
      if (!fixedTarget) input.onAutoCastTargetEngaged?.(target.id)
      return true
    }
  }
  return false
}

/** Vampire Survivors proximity auto-attack (never hijacks movement) + explicit [G] auto-hunt approach. Returns true iff auto-hunt moved the player. */
export function stepPlayerAutoCombat(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly selectedTargetAutoAcquired?: boolean; readonly autoSkill: CombatSkillDef; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly combatSlice: CombatSlice
  readonly collisionWorld: WorldCollisionWorld; readonly dtSeconds: number; readonly pxPerMeter?: number; readonly hasActiveCombatEnemies?: boolean
  readonly hasManualMoveInput?: boolean; readonly autoHuntWalkEnabled?: boolean; readonly setSelectedTargetId?: (id: string) => void
  readonly onAutoCastTargetEngaged?: (targetId: string) => void; readonly resolveNextStage?: (skill: CombatSkillDef) => SkillStageDeliverySpec | undefined
  readonly activeSkillsBySlot?: Readonly<Record<SkillSlotId, CombatSkillDef>>; readonly equippedWeapon?: WeaponQualificationKey
  readonly lockedSlots?: ReadonlySet<SkillSlotId>; readonly tryCastSkill: (slotId: SkillSlotId, aimPoint: WorldPoint) => boolean
}): boolean {
  const { player, enemies, autoSkill } = input
  if (player.uninterruptibleAnimRemainingSec > 0.001 || player.activeChannel) return false
  const candidateOrder = resolveAutoCombatCandidateOrder(input.activeSkillsBySlot, input.equippedWeapon)
  const allowAutoHunt = Boolean(input.autoHuntWalkEnabled && !input.hasManualMoveInput && !player.autoWalkTarget)
  if (!allowAutoHunt) {
    tryCastReadyAutoCombatSlot({ ...input, candidateOrder, fixedTarget: null })
    return false
  }
  const huntTarget = (!input.selectedTargetAutoAcquired ? pickSelectedLivingTarget(enemies, input.selectedTargetId) : null) ?? pickAutoHuntMob(player, enemies)
  if (huntTarget) {
    if (!input.selectedTargetId || input.selectedTargetAutoAcquired) input.setSelectedTargetId?.(huntTarget.id)
    const moveSpeedPx = computeAutoHuntMoveSpeedPx(player, Boolean(input.hasActiveCombatEnemies))
    const steeringMoved = computeAutoHuntSteeringVector({
      player, target: huntTarget, enemies, autoSkill, worldSlice: input.worldSlice, collisionWorld: input.collisionWorld,
      moveSpeedPx, dtSeconds: input.dtSeconds, pxPerMeter: input.pxPerMeter,
    })
    tryCastReadyAutoCombatSlot({ ...input, candidateOrder, fixedTarget: steeringMoved ? null : huntTarget, excludeImmortalDummy: !huntTarget.spawnSpec.isImmortalDummy })
    return steeringMoved
  }
  tryCastReadyAutoCombatSlot({ ...input, candidateOrder, fixedTarget: null })
  return false
}

function clearLocomotionFacingLock(player: PlayerActorState): void {
  player.facingLockRemainingSec = 0; player.facingLockTargetId = null; player.facingLockPoint = null
}

/** Cancel non-channeled, interruptible attack recovery animations the instant manual locomotion takes over. */
function cancelInterruptibleAttackPoseOnLocomotion(player: PlayerActorState): boolean {
  if (
    player.activeChannel ||
    (player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) ||
    player.uninterruptibleAnimRemainingSec > 0.001 ||
    player.attackCommitRemainingSec > 0.001 ||
    (player.airborneHeightM ?? 0) > 0.01
  ) {
    return false
  }
  const hadAttackPose = player.attackPoseRemainingSec > 0.001 || player.activeAnimClip !== null
  if (hadAttackPose) {
    player.attackPoseRemainingSec = 0
    player.activeAnimClip = null
    player.activeAnimStartOffsetSec = 0
    player.activeAnimTimeScale = 1
    player.comboEntryMode = null
  }
  clearLocomotionFacingLock(player)
  return hadAttackPose
}

function applyToggleRestCommand(player: PlayerActorState, requestedActive: boolean | undefined, isSafeZone: boolean): boolean {
  if (!player.combatEntity.alive) return false
  const wasResting = player.isResting
  const nextActive = requestedActive ?? !player.isResting
  if (nextActive && !isSafeZone) {
    player.isResting = false
    if (wasResting) player.restStandUpHoldRemainingSec = REST_STAND_UP_HOLD_SEC
    return true
  }
  player.isResting = nextActive
  if (wasResting && !player.isResting) player.restStandUpHoldRemainingSec = REST_STAND_UP_HOLD_SEC
  else if (player.isResting) player.restStandUpHoldRemainingSec = 0
  if (player.isResting) {
    player.autoWalkTarget = null
    player.moveDirX = 0
    player.moveDirY = 0
    player.combatStanceRemainingSec = 0
    player.attackCommitRemainingSec = 0
    player.activeMobileLoop = null
    resetPlayerAerialState(player)
    cancelInterruptibleAttackPoseOnLocomotion(player)
  }
  return true
}

export function applyLocomotionOrRestCommand(
  player: PlayerActorState,
  cmd: CombatCommand,
  isSafeZone = true,
): boolean {
  const isLocomotionOrRest = cmd.kind === 'move_direction' || cmd.kind === 'move_to' || cmd.kind === 'stop_move' || cmd.kind === 'toggle_rest'
  if (!isLocomotionOrRest) return false
  if (player.uninterruptibleAnimRemainingSec > 0.001) {
    player.autoWalkTarget = null; player.moveDirX = 0; player.moveDirY = 0; player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
    return true
  }
  if (cmd.kind === 'move_direction') {
    if (Math.hypot(cmd.dx, cmd.dy) > 0.01) {
      player.autoWalkTarget = null
      if (player.isResting) {
        player.isResting = false
        player.restStandUpHoldRemainingSec = REST_STAND_UP_HOLD_SEC
      }
      player.moveDirX = cmd.dx; player.moveDirY = cmd.dy
      if (player.attackCommitRemainingSec <= 0.001) {
        cancelInterruptibleAttackPoseOnLocomotion(player)
        const moveAngle = Math.atan2(cmd.dy, cmd.dx)
        player.aimAngleRad = moveAngle
        player.facing = angleToWorldDirection(moveAngle)
      }
    } else if (!player.autoWalkTarget) {
      player.moveDirX = 0; player.moveDirY = 0; player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
    }
    return true
  }
  if (cmd.kind === 'move_to') {
    const stopRadiusPx = typeof cmd.stopRadiusPx === 'number' && cmd.stopRadiusPx > 0 ? cmd.stopRadiusPx : 18
    player.autoWalkTarget = { x: cmd.target.x, y: cmd.target.y, stopRadiusPx }
    if (player.isResting) {
      player.isResting = false
      player.restStandUpHoldRemainingSec = REST_STAND_UP_HOLD_SEC
    }
    if (player.attackCommitRemainingSec <= 0.001) cancelInterruptibleAttackPoseOnLocomotion(player)
    return true
  }
  if (cmd.kind === 'stop_move') {
    player.autoWalkTarget = null; player.moveDirX = 0; player.moveDirY = 0; player.isMoving = false; player.currentMoveSpeedPxPerSec = 0
    return true
  }
  return applyToggleRestCommand(player, cmd.active, isSafeZone)
}

export function buildRestoredPlayerActorState(input: {
  readonly entity: CombatEntity; readonly combatSlice: CombatSlice; readonly worldSlice: WorldSlice
  readonly zone: WorldZoneDef; readonly vitals: EntityVitalsSystem; readonly isBlocked: (x: number, y: number) => boolean
}): PlayerActorState {
  const { entity, combatSlice, worldSlice, zone, vitals, isBlocked } = input
  const safeHpFrac = combatSlice.lastHpRatio > 0 ? Math.min(1, combatSlice.lastHpRatio) : 1
  const targetHp = combatSlice.lastHpRatio === 0 ? 0 : Math.max(1, Math.min(entity.maxHp, Math.round(entity.maxHp * safeHpFrac)))
  if (targetHp < entity.maxHp) vitals.applyDirectDamage(entity, entity.maxHp - targetHp, 'damage', 'restore')
  const safeMpFrac = combatSlice.lastMpRatio >= 0 ? Math.min(1, combatSlice.lastMpRatio) : 1
  if (safeMpFrac < 1) vitals.spendMp(entity, Math.round(entity.maxMp * (1 - safeMpFrac)), 'restore')
  const startPos = isBlocked(worldSlice.position.x, worldSlice.position.y) ? { ...zone.safeSpawn } : { ...worldSlice.position }
  worldSlice.position = { ...startPos }
  return {
    id: 'player', kind: 'player', position: { ...startPos }, bodyRadiusPx: 16,
    facing: worldSlice.facing, aimAngleRad: compassDirectionToAngleRad(worldSlice.facing), actorState: 'idle', combatEntity: entity,
    moveDirX: 0, moveDirY: 0, lastMoveStepDx: 0, lastMoveStepDy: 0, autoWalkTarget: null, isMoving: false, isBackpedaling: false, isResting: false,
    restStandUpHoldRemainingSec: 0,
    currentMoveSpeedPxPerSec: 0,
    combatStanceRemainingSec: 0,
    attackPoseRemainingSec: 0, attackCommitRemainingSec: 0, uninterruptibleAnimRemainingSec: 0,
    activeAnimClip: null, activeAnimSeq: 0, activeAnimStartOffsetSec: 0, comboEntryMode: null, activeChannel: null, activeMobileLoop: null,
    castOriginAnchor: null, pendingReturnOrigin: null,
    facingLockTargetId: null, facingLockPoint: null, facingLockRemainingSec: 0,
    wrongWeaponCalloutCooldownSec: 0, hurtFlashRemainingMs: 0,
    iFrameRemainingSec: 0,
    travelDepartureImmunitySec: 0,
    battleStamina: DEFAULT_MAX_BATTLE_STAMINA, maxBattleStamina: DEFAULT_MAX_BATTLE_STAMINA, battleStaminaRegenPerSec: DEFAULT_BATTLE_STAMINA_REGEN_PER_SEC,
    battleStaminaRegenPauseSec: 0, autoAttackStaminaCost: DEFAULT_AUTO_ATTACK_STAMINA_COST,
    passiveWardInitKitId: null, mountRideEnabled: true, agileSpeedBoostActive: false, cooldownBySlot: new Map(), chargesBySlot: new Map(),
  }
}

function isLivingEnemyActor(actor: WorldEnemyActor | null | undefined): actor is WorldEnemyActor {
  return Boolean(actor && actor.actorState !== 'dead' && actor.combatEntity.alive && actor.combatEntity.currentHp > 0)
}

/** Advance player cooldowns, charge timers, pose/flash/action timers, combat stamina, and realtime vitals regen. */
export function tickPlayerTimersAndRegen(
  player: PlayerActorState, vitals: EntityVitalsSystem, dtSeconds: number,
  slotsOrder: readonly SkillSlotId[], passiveWardSpec?: SkillPassiveWardAuraSpec | null,
  keepActiveClipThisTick = false, oocHpRegenMult = 1, inCombat = false,
): void {
  for (const slot of slotsOrder) {
    const rem = player.cooldownBySlot.get(slot) ?? 0
    if (rem > 0) player.cooldownBySlot.set(slot, Math.max(0, rem - dtSeconds))
    const chargeSt = player.chargesBySlot.get(slot)
    if (chargeSt) advanceSlotChargeTimer(chargeSt, dtSeconds)
  }
  player.restStandUpHoldRemainingSec = Math.max(0, (player.restStandUpHoldRemainingSec ?? 0) - dtSeconds)
  player.uninterruptibleAnimRemainingSec = Math.max(0, player.uninterruptibleAnimRemainingSec - dtSeconds)
  player.attackCommitRemainingSec = Math.max(0, player.attackCommitRemainingSec - dtSeconds)
  player.attackPoseRemainingSec = Math.max(0, player.attackPoseRemainingSec - dtSeconds)
  player.combatStanceRemainingSec = Math.max(0, player.combatStanceRemainingSec - dtSeconds)
  if (player.activeMobileLoop) {
    player.activeMobileLoop.remainingSec = Math.max(0, player.activeMobileLoop.remainingSec - dtSeconds)
    if (player.activeMobileLoop.remainingSec <= 0) player.activeMobileLoop = null
  }
  syncPlayerMobileLoopClip(player)
  if (player.attackPoseRemainingSec <= 0 && player.uninterruptibleAnimRemainingSec <= 0 && !keepActiveClipThisTick && !player.activeMobileLoop) {
    player.activeAnimClip = null; player.activeAnimStartOffsetSec = 0; player.activeAnimTimeScale = 1; player.comboEntryMode = null
  }
  player.wrongWeaponCalloutCooldownSec = Math.max(0, player.wrongWeaponCalloutCooldownSec - dtSeconds)
  player.hurtFlashRemainingMs = Math.max(0, player.hurtFlashRemainingMs - dtSeconds * 1000)
  player.iFrameRemainingSec = Math.max(0, player.iFrameRemainingSec - dtSeconds)
  if ((player.travelDepartureImmunitySec ?? 0) > 0) {
    player.travelDepartureImmunitySec = Math.max(0, (player.travelDepartureImmunitySec ?? 0) - dtSeconds)
  }
  player.battleStaminaRegenPauseSec = Math.max(0, player.battleStaminaRegenPauseSec - dtSeconds)
  if (player.combatEntity.alive && player.battleStaminaRegenPauseSec <= 0 && player.battleStamina < player.maxBattleStamina) {
    player.battleStamina = Math.min(player.maxBattleStamina, player.battleStamina + player.battleStaminaRegenPerSec * dtSeconds)
  }
  player.combatEntity.secondsSinceLastHitLanded += dtSeconds
  stepPlayerRealtimeRegen(player, vitals, dtSeconds, passiveWardSpec, oocHpRegenMult, inCombat)
}

/** Restore player vitals, stamina, charges, safeSpawn position, and clear active enemy aggro on respawn. */
export function applyPlayerRespawnState(input: {
  readonly player: PlayerActorState
  readonly zone: WorldZoneDef
  readonly enemies: readonly WorldEnemyActor[]
  readonly worldSlice: WorldSlice
  readonly combatSlice?: CombatSlice
  readonly vitals: EntityVitalsSystem
  readonly onClearEnemyCombatState?: (enemy: WorldEnemyActor) => void
}): void {
  const { player, zone, enemies, worldSlice, combatSlice, vitals, onClearEnemyCombatState } = input
  vitals.respawnAtFraction(player.combatEntity, 0.3, 'respawn', 0.3)
  player.battleStamina = player.maxBattleStamina
  player.battleStaminaRegenPauseSec = 0
  player.passiveWardInitKitId = null
  player.passiveWardCeilingApplied = 0
  player.combatStanceRemainingSec = 0
  player.currentMoveSpeedPxPerSec = 0
  player.autoWalkTarget = null
  player.moveDirX = 0
  player.moveDirY = 0
  player.isMoving = false
  player.isResting = false; player.restStandUpHoldRemainingSec = 0
  player.hurtFlashRemainingMs = 0
  for (const st of player.chargesBySlot.values()) {
    st.charges = st.maxCharges
    st.rechargeRemainingSec = 0
  }
  player.iFrameRemainingSec = 0
  player.position.x = zone.safeSpawn.x
  player.position.y = zone.safeSpawn.y
  worldSlice.position = { x: zone.safeSpawn.x, y: zone.safeSpawn.y }
  if (combatSlice) {
    combatSlice.lastHpRatio = 0.3
    combatSlice.lastMpRatio = 0.3
  }
  for (const enemy of enemies) {
    if (enemy.actorState === 'dead' || !enemy.combatEntity.alive) continue
    if (enemy.actorState === 'chase' || enemy.actorState === 'windup' || enemy.actorState === 'attack') {
      enemy.actorState = 'leash'
      enemy.windupElapsedSec = 0
      enemy.attackRecoverySec = 0
      enemy.telegraphEmitted = false
      enemy.activeTelegraphKind = null
      enemy.activeSkillId = null
      enemy.activeAnimClip = null
      if (enemy.aiState) {
        enemy.aiState.activeSkill = null
        enemy.aiState.activeSkillTargetOrigin = null
        enemy.aiState.lockedAimAngleRad = null
        enemy.aiState.aimLocked = false
        enemy.aiState.pendingPhase2Shockwave = null
      }
      onClearEnemyCombatState?.(enemy)
    }
  }
}

export function spendAutoStaminaIfNeeded(player: PlayerActorState, slotId: SkillSlotId): void {
  if (slotId !== 'auto' || player.autoAttackStaminaCost <= 0) return
  player.battleStamina = Math.max(0, player.battleStamina - player.autoAttackStaminaCost)
  player.battleStaminaRegenPauseSec = BATTLE_STAMINA_REGEN_PAUSE_SEC
}

export function canStartPlayerSkillCast(
  player: PlayerActorState | null,
  skill: CombatSkillDef | undefined,
  slotId: SkillSlotId,
): player is PlayerActorState {
  if (!player || !player.combatEntity.alive || !skill || skill.isPassiveSlot) return false
  if (slotId !== 'agile' && player.uninterruptibleAnimRemainingSec > 0.001) return false
  if ((player.cooldownBySlot.get(slotId) ?? 0) > 0.001 || !hasAvailablePlayerSkillCharge(player, slotId)) return false
  return !player.activeChannel || slotId === 'agile'
}

export function resolvePrimaryCastTarget(
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  locked: WorldEnemyActor | null,
  skill: CombatSkillDef,
  pxPerMeter: number,
): WorldEnemyActor | null {
  if (locked && locked.actorState !== 'dead' && locked.combatEntity.alive) return locked
  const maxRangePx =
    skill.meleeGapCloseRangeM !== undefined
      ? Math.max(skill.engageRangePx, skill.meleeGapCloseRangeM * pxPerMeter)
      : skill.engageRangePx
  return (
    enemies.find(
      (e) =>
        e.actorState !== 'dead' &&
        e.combatEntity.alive &&
        Math.hypot(e.position.x - player.position.x, e.position.y - player.position.y) <=
          maxRangePx + e.bodyRadiusPx + player.bodyRadiusPx,
    ) ?? null
  )
}
