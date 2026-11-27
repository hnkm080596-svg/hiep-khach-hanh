// Helper functions keeping WorldCombatRuntime concise (< 380 LOC, cognitive <= 25):
// resolves equipped weapon qualification, schedules multi-hit stage queues, and applies
// post-cast M2 Dual-Seal / sect backlash / debuff outputs cleanly.

import { COMBAT_HEART_METHODS, getCombatHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { deriveSkillStageTiming } from '../combat/CombatTiming'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, HeroStanceVisualMode, SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { recordDaCauQuyenPunchLanded } from '../heart-method/DaCauQuyenMastery'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import type { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import { isWeaponCompatibleWithSkill, resolveArchetypeWeaponQualification } from '../stats/QualificationSystem'
import { resolveCombatStats } from '../stats/StatCalculator'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import { applyStageSelfBuffsAndIFrames, buildCalloutVfxEvent, type PendingMultiHitStage } from './WorldCombatActionRules'
import { getBreakthroughGradeFromProgression } from './WorldCombatDualSealHelper'
import {
  applyResolvedStageContact, buildRepeatHitPulses, buildSecondaryProjectilePending, buildSecondaryProjectileStage,
  executeDeferredStageContact, executeRepeatHitPulse, executeSecondaryProjectileLaunch, stepPlayerChannel, stepPlayerReturnToOrigin,
} from './WorldCombatChannelHelper'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { WorldCombatM2Bridge, WorldCombatM2Context } from './WorldCombatM2Bridge'
import { applyM2BonusOutputToEntities } from './WorldCombatM2Hook'
import { buildSpiritStrikeVfx, stepNatalWeaponCombatTimers } from './WorldCombatM4Helper'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { applyPassiveWardAuraCeilingAndInit } from './WorldDirectionalVitalTracker'
import type { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import {
  angleToWorldDirection,
  applyMeleeContactStandoffAssist,
  findNearestEnemyWithinMeleeGapClose,
} from './WorldNavSteering'
import type { WorldProjectileSystem } from './WorldProjectileSystem'
import { buildSkillVfxEvent, resolveSkillStageDelivery, type ResolvedSkillDelivery } from './WorldSkillDeliverySystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { tryApplyDashBehindTarget } from './WorldVoDangMechanicsHelper'

export function handleDaCauQuyenPunchHit(input: {
  readonly skill: CombatSkillDef
  readonly target: WorldEnemyActor
  readonly playerPos: WorldPoint
  readonly m2Context: WorldCombatM2Context | null
  readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  if (!input.skill.scalesWithDaCauQuyen || !input.m2Context) return
  const res = recordDaCauQuyenPunchLanded({
    progression: input.m2Context.progression,
    targetIsImmortalDummy: Boolean(input.target.spawnSpec.isImmortalDummy),
  })
  if (!res.incremented) return
  if (res.thaiHuyenHookUnlockedNow) {
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'da_cau_thai_huyen_hook', labelText: 'Tàn Trang Dị Động!', position: input.playerPos, element: 'metal' }))
  } else if (res.discoveredNow) {
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'da_cau_khai_ngo', labelText: 'Khai Ngộ: Dã Cầu Quyền!', position: input.playerPos, element: 'physical' }))
  } else if (res.tierUpNow) {
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'da_cau_tier_up', labelText: `Dã Cầu Quyền · Tầng ${res.newTier}!`, position: input.playerPos, element: 'physical' }))
  }
}

export function resolveEquippedWeaponKey(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null, skill?: CombatSkillDef): WeaponQualificationKey {
  if (skill?.weaponQualification) return skill.weaponQualification
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification) : 'fist'
}

export function resolveActiveKitStanceVisualMode(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): HeroStanceVisualMode {
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit?.stanceVisualMode ?? 'standard'
}

export function resolveActiveParryWeapon(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): WeaponQualificationKey {
  if (m2Context && !m2Context.equipmentSuppressed && m2Context.equipment.equipped.weapon) {
    return resolveEquippedWeaponQualification(m2Context.equipment, false)
  }
  return resolveEquippedWeaponKey(combatSlice, m2Context)
}

export function getLockedSlotsForActiveKit(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): ReadonlySet<SkillSlotId> {
  if (m2Context?.sect?.activeSectId) return new Set()
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId)
  return kit?.lockedSlots && kit.lockedSlots.length > 0 ? new Set(kit.lockedSlots) : new Set()
}

export function checkSkillSlotUnlockedAndNotify(input: {
  readonly player: PlayerActorState; readonly slotId: SkillSlotId; readonly lockedSlots: ReadonlySet<SkillSlotId>
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  if (!input.lockedSlots.has(input.slotId)) return true
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'slot_locked', labelText: 'Nhập môn phái để lĩnh ngộ!', position: input.player.position, element: 'physical' }))
  }
  return false
}

export function checkSkillWeaponCompatibilityAndNotify(input: {
  readonly player: PlayerActorState; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null
  readonly skill: CombatSkillDef; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  const equippedWeapon = resolveEquippedWeaponQualification(input.m2Context?.equipment, input.m2Context?.equipmentSuppressed)
  const requiredWeapon = resolveEquippedWeaponKey(input.combatSlice, input.m2Context, input.skill)
  if (isWeaponCompatibleWithSkill(equippedWeapon, requiredWeapon)) return true
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'wrong_weapon', labelText: 'Binh khí không phù hợp!', position: input.player.position, element: 'physical' }))
  }
  return false
}

function resolveMultiHitChainOffsetSec(stage: SkillStageDeliverySpec): number {
  if (stage.chainStartFrame === undefined || stage.chainStartFrame <= 0 || stage.chainStartFrame >= stage.animFrames) return 0
  return Number((stage.chainStartFrame / Math.max(1, stage.animFps)).toFixed(4))
}

function resolveStageContactDelaySec(stage: SkillStageDeliverySpec, startOffsetSec = 0): number {
  const safeFps = Math.max(1, stage.animFps)
  return Math.max(0, (stage.contactFrame - Math.round(startOffsetSec * safeFps)) / safeFps)
}

export function buildTrailingMultiHitStages(
  skill: CombatSkillDef, firstStage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
  castGroupId: string, startIndex = 1, castAimAngleRad = 0, firstStageStartOffsetSec = 0,
): PendingMultiHitStage[] {
  if (firstStage.channelSpec) return []
  const queued: PendingMultiHitStage[] = [
    ...buildRepeatHitPulses(skill, firstStage, aimPoint, castGroupId, 0, firstStageStartOffsetSec),
    ...buildSecondaryProjectilePending(skill, firstStage, aimPoint, castGroupId, castAimAngleRad, 0),
  ]
  if (skill.comboExecutionMode !== 'multi_hit_sequence' || skill.stages.length <= startIndex) return queued
  let delayAccumSec = Math.max(0.12, deriveSkillStageTiming(firstStage).animDurationMs / 1000 - firstStageStartOffsetSec)
  for (let i = startIndex; i < skill.stages.length; i += 1) {
    const nextStage = skill.stages[i]!
    const chainOffsetSec = resolveMultiHitChainOffsetSec(nextStage)
    queued.push({ skill, stage: nextStage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId, remainingDelaySec: delayAccumSec })
    queued.push(...buildRepeatHitPulses(skill, nextStage, aimPoint, castGroupId, delayAccumSec, chainOffsetSec))
    queued.push(...buildSecondaryProjectilePending(skill, nextStage, aimPoint, castGroupId, castAimAngleRad, delayAccumSec))
    delayAccumSec += Math.max(0.12, deriveSkillStageTiming(nextStage).animDurationMs / 1000 - chainOffsetSec)
  }
  return queued
}

export function applyPostCastM2Effects(input: {
  readonly slotId: SkillSlotId; readonly player: PlayerActorState; readonly sealTarget: WorldEnemyActor | null
  readonly m2Bridge: WorldCombatM2Bridge; readonly m2Context: WorldCombatM2Context; readonly vitals: EntityVitalsSystem
  readonly reactionAdapter: RealtimeReactionAdapter; readonly timedStatuses: WorldTimedStatusSystem
  readonly reduceSlotCooldown: (slotId: SkillSlotId, sec: number) => void
}): void {
  const { slotId, player, sealTarget, m2Bridge, m2Context, vitals, reactionAdapter, timedStatuses, reduceSlotCooldown } = input
  const drainFrac = m2Bridge.getSkillHpDrainFraction(slotId, m2Context)
  if (drainFrac > 0 && player.combatEntity.currentHp > 1) {
    const drain = Math.min(player.combatEntity.currentHp - 1, Math.round(player.combatEntity.currentHp * drainFrac))
    if (drain > 0) vitals.applyDirectDamage(player.combatEntity, drain, 'sacrifice', 'sect_backlash')
  }
  const targetSealStacks = sealTarget ? Object.fromEntries(reactionAdapter.getActiveSealBadges(sealTarget.id).map((b) => [b.element, b.stacks])) : {}
  const castRes = m2Bridge.onSkillCast(slotId, player.combatEntity.stats, m2Context.progression, m2Context.equipmentSuppressed, targetSealStacks)
  applyM2BonusOutputToEntities({
    output: castRes, vitals, playerEntity: player.combatEntity, targetEntity: sealTarget?.combatEntity, reduceSlotCooldownFn: reduceSlotCooldown,
    minTargetHp: timedStatuses.getCasterNonLethalFloorHp(player.id),
    applyTargetDebuffsFn: (tid, d) => {
      if ((d.healCutFraction ?? 0) > 0) timedStatuses.applyHealCut(tid, d.healCutFraction!, 4.0)
      if ((d.slowFraction ?? 0) > 0) timedStatuses.applySlow(tid, d.slowFraction!, 3.0)
    },
  })
}

function handleStageContactDeclarativeHooks(input: {
  readonly baguaTracker?: WorldBaguaAndYinYangTracker; readonly stage: SkillStageDeliverySpec
  readonly castGroupId: string; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly nowMs: number
}): void {
  const { baguaTracker, stage, castGroupId, player, enemies, nowMs } = input
  if (!baguaTracker) return
  baguaTracker.applyStageMpWardAndTaunt(stage, player.position, enemies, nowMs, true)
  if (stage.targetingMode === 'projectile' && stage.projectileSpec) {
    baguaTracker.notifyBarrageSwordLaunched(castGroupId)
  }
}

function emitProjectileOnHitVfxIfConfigured(
  ev: { readonly projectile: { readonly castGroupId: string; readonly rotationRad: number; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec }; readonly target: WorldEnemyActor },
  player: PlayerActorState, projectiles: WorldProjectileSystem, nextSeq: () => number, pushVfx: (ev: SkillVfxEvent) => void,
): void {
  const burstKind = ev.projectile.stage.onHitBurstKind
  if (!burstKind || (ev.projectile.stage.onHitOncePerCast && !projectiles.tryClaimCastOnHitVfx(ev.projectile.castGroupId))) return
  const seq = nextSeq()
  pushVfx({
    id: `vfx_proj_hit_${seq}`, seq, kind: 'skill_burst', burstKind, vfxPackId: 'vfx_wuxing_burst',
    x: ev.target.position.x, y: ev.target.position.y, fromX: player.position.x, fromY: player.position.y,
    rotationRad: ev.projectile.rotationRad, radiusPx: 120, worldScale: 1.75, anchorPlane: 'ground_25d',
    verticalOffsetPx: 0, element: ev.projectile.skill.element, delayMs: 0, ttlMs: 480,
    ...(ev.projectile.stage.onHitVfx3d ? { vfx3d: ev.projectile.stage.onHitVfx3d } : {}),
  })
}

export function stepActiveWorldCombatEffects(input: {
  readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null; readonly pendingMultiHitStages: PendingMultiHitStage[]; readonly projectiles: WorldProjectileSystem
  readonly groundZones: WorldGroundZoneSystem; readonly timedStatuses: WorldTimedStatusSystem; readonly baguaTracker?: WorldBaguaAndYinYangTracker
  readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number; readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly executeStage: (
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
    castGroupId: string, playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number, pushPendingStage: (item: PendingMultiHitStage) => void,
  ) => void
}): PendingMultiHitStage[] {
  const { dtSeconds, player, enemies, projectiles, groundZones, timedStatuses, baguaTracker, collisionWorld, hitPipeline, hitResolver, playerSlice, worldSlice, nowMs } = input
  let nextPending = input.pendingMultiHitStages
  if (nextPending.length > 0 && player.combatEntity.alive) {
    const remaining: PendingMultiHitStage[] = []
    for (const item of nextPending) {
      item.remainingDelaySec -= dtSeconds
      if (item.remainingDelaySec > 0) { remaining.push(item); continue }
      if (item.isContactStrike) executeDeferredStageContact({ item, player, enemies, selectedTargetId: input.selectedTargetId, collisionWorld, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, onStageContactResolved: (ev) => handleStageContactDeclarativeHooks({ baguaTracker, stage: ev.stage, castGroupId: ev.castGroupId, player, enemies, nowMs }) })
      else if (item.isPulseTick) executeRepeatHitPulse({ item, player, enemies, selectedTargetId: input.selectedTargetId, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
      else if (item.isSecondaryProjectile) executeSecondaryProjectileLaunch({ skill: item.skill, projStage: item.stage, castGroupId: item.castGroupId, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad, player, projectiles, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio, nowMs })
      else input.executeStage(player, item.skill, item.stage, item.aimPoint, item.castGroupId, playerSlice, worldSlice, nowMs, (sp) => remaining.push(sp))
    }
    nextPending = remaining
  }
  stepPlayerReturnToOrigin({ dtSeconds, player, enemies, worldSlice, collisionWorld, nextSeq: input.nextSeq, pushVfx: input.pushVfx })
  stepPlayerChannel({
    dtSeconds, player, enemies, collisionWorld, projectiles, timedStatuses, hitResolver, playerSlice, worldSlice, nowMs,
    nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio,
    onChannelCompletedFinisher: (sk, finStage, aim, cg) => {
      input.executeStage(player, sk, finStage, aim, cg, playerSlice, worldSlice, nowMs, (sp) => nextPending.push(sp))
      nextPending.push(...buildTrailingMultiHitStages(sk, finStage, aim, cg, 2, player.aimAngleRad, player.activeAnimStartOffsetSec))
    },
  })
  projectiles.tick({
    dtSeconds, collisionWorld, enemies,
    playerActor: { id: player.id, position: player.position, bodyRadiusPx: player.bodyRadiusPx, alive: player.combatEntity.alive, iFrameRemainingSec: player.iFrameRemainingSec },
    onHitTarget: (ev) => {
      const projApproachOrigin = { x: ev.projectile.x - Math.cos(ev.projectile.rotationRad) * 28, y: ev.projectile.y - Math.sin(ev.projectile.rotationRad) * 28 }
      hitResolver.resolvePlayerHitOnTarget({
        player, target: ev.target, allEnemies: enemies, skill: ev.projectile.skill, stage: ev.projectile.stage,
        stagePowerRatio: ev.projectile.stage.stagePowerRatio * ev.shotgunDamageScale,
        allowSealApplication: ev.allowSealApplication, aimAngleRad: ev.projectile.rotationRad, dashOrigin: projApproachOrigin,
        hitGroupId: `${ev.projectile.castGroupId}_${ev.projectile.projectileId}`, playerSlice, worldSlice, nowMs,
      })
      emitProjectileOnHitVfxIfConfigured(ev, player, projectiles, input.nextSeq, input.pushVfx)
    },
    onHostileHitPlayer: (proj) => {
      const mpDrMult = baguaTracker?.getIncomingMpDrMultiplier(player) ?? 1
      hitPipeline.vitals.resolveLandedHitAbsorbAndDamage(player.combatEntity, {
        incomingDamage: (proj.hostileBaseDamage ?? 20) * mpDrMult, manaShieldFraction: player.combatEntity.stats.manaShieldPercent,
        reason: 'damage', sourceId: proj.originOwnerId, minTargetHp: timedStatuses.getCasterSelfNonLethalFloorHp(player.id),
      })
      player.hurtFlashRemainingMs = 160
    },
  })
  groundZones.tick({
    dtSeconds, collisionWorld, casterPos: player.position, casterEntity: player.combatEntity, enemies, vitals: hitPipeline.vitals, timedStatuses,
    nextSeq: input.nextSeq, pushVfx: input.pushVfx,
    onZoneHitEnemy: (ev) => hitResolver.resolvePlayerHitOnTarget({ player, target: ev.target, allEnemies: enemies, skill: ev.zone.skill, stage: ev.zone.stage, hitPowerOverride: ev.tickPowerMultiplier, breakDamageOverride: ev.breakDamageOverride, allowSealApplication: ev.applySeal, hitGroupId: `hg_gz_${ev.zone.zoneId}_${ev.zone.tickIndex}`, playerSlice, worldSlice, nowMs }),
  })
  timedStatuses.tick({
    dtSeconds, enemies, playerEntity: player.combatEntity, playerPosition: player.position, collisionWorld, hitPipeline,
    onDotTickApplied: (target) => hitResolver.settleEnemyDefeatIfDead(player.id, target, enemies, playerSlice, worldSlice, nowMs),
  })
  return nextPending
}

export function buildEnemyTelegraphVfx(enemy: WorldEnemyActor, aimRad: number, nowMs: number): SkillVfxEvent {
  return { id: `tele_${enemy.id}_${nowMs}`, kind: 'telegraph', burstKind: 'enemy_telegraph', vfxPackId: null, x: enemy.position.x, y: enemy.position.y, rotationRad: aimRad, radiusPx: enemy.spawnSpec.attackRangePx, worldScale: 1, anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: enemy.spawnSpec.element, delayMs: 0, ttlMs: 320 }
}

export function buildRespawnBeamVfx(seq: number, pos: WorldPoint): SkillVfxEvent {
  return { id: `vfx_respawn_${seq}`, seq, kind: 'respawn_beam', burstKind: 'respawn_beam', vfxPackId: null, x: pos.x, y: pos.y, rotationRad: 0, radiusPx: 48, worldScale: 1, anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 500 }
}

export function syncPlayerStatsAndTickM2(input: {
  readonly dtSeconds: number; readonly zone: WorldZoneDef; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null; readonly m2Bridge: WorldCombatM2Bridge
  readonly timedStatuses: WorldTimedStatusSystem; readonly hitPipeline: CombatHitPipeline; readonly reactionAdapter: RealtimeReactionAdapter; readonly hitResolver: WorldCombatHitResolver
  readonly passiveWardSpec?: SkillPassiveWardAuraSpec | null; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
}): void {
  const { dtSeconds, zone, player, enemies, selectedTargetId, playerSlice, worldSlice, combatSlice, m2Context, m2Bridge, timedStatuses, hitPipeline, reactionAdapter, hitResolver, nextSeq, pushVfx, nowMs } = input
  const playerHpFrac = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
  const tickCtx = m2Context ? { ...m2Context, runtimeNowMs: nowMs } : null
  const timedMods = timedStatuses.getActiveCasterStatModifiers(player.id)
  const nextStats = tickCtx
    ? m2Bridge.resolvePlayerStats({ zoneTierIndex: zone.zoneTierIndex, playerSlice, combatSlice, context: tickCtx, playerHpFraction: playerHpFrac, extraTimedModifiers: timedMods })
    : resolveCombatStats(playerSlice.baseStats, timedMods, { zoneTierIndex: zone.zoneTierIndex })
  player.combatEntity.stats = nextStats; player.combatEntity.baseStats = nextStats
  if (tickCtx) player.combatEntity.breakthroughGrade = getBreakthroughGradeFromProgression(tickCtx.progression)
  hitPipeline.vitals.syncStatCeilings(player.combatEntity)
  applyPassiveWardAuraCeilingAndInit(player, hitPipeline.vitals, input.passiveWardSpec ?? null, combatSlice.equippedCombatKitId)
  if (!tickCtx) return
  const m2Tick = m2Bridge.tick(dtSeconds, player.combatEntity.stats, tickCtx.equipmentSuppressed)
  const target = enemies.find((e) => e.id === selectedTargetId && e.combatEntity.alive)
  const minTargetHp = timedStatuses.getCasterNonLethalFloorHp(player.id)
  applyM2BonusOutputToEntities({ output: m2Tick, vitals: hitPipeline.vitals, playerEntity: player.combatEntity, targetEntity: target?.combatEntity, minTargetHp })
  const strike = stepNatalWeaponCombatTimers({ timers: m2Bridge.m4Timers, dtSeconds, natalWeapon: tickCtx.natalWeapon, progression: tickCtx.progression, equipmentSuppressed: tickCtx.equipmentSuppressed, player, target, vitals: hitPipeline.vitals, hitPipeline, reactionAdapter, nowMs, minTargetHp })
  if (strike.spiritStrikeDamage > 0 && target) pushVfx(buildSpiritStrikeVfx(nextSeq(), target, strike.spiritStrikeDamage))
  if (target) hitResolver.settleEnemyDefeatIfDead(player.id, target, enemies, playerSlice, worldSlice, nowMs, strike.strikeElement)
}

function armStageReturnAndImmediateSecondary(input: {
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly castGroupId: string; readonly aimAngleRad: number; readonly player: PlayerActorState; readonly projectiles: WorldProjectileSystem
  readonly returnFaceTargetId?: string; readonly returnFacePoint?: WorldPoint
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { skill, stage, player } = input
  if (stage.returnToOriginAfterSec && player.castOriginAnchor) {
    player.pendingReturnOrigin = {
      x: player.castOriginAnchor.x, y: player.castOriginAnchor.y, remainingSec: stage.returnToOriginAfterSec,
      element: skill.element, burstKind: stage.returnBurstKind ?? 'skill_return_origin',
      ...(input.returnFaceTargetId ? { faceTargetId: input.returnFaceTargetId } : {}),
      ...(input.returnFacePoint ? { facePoint: input.returnFacePoint } : {}),
    }
  }
  if (stage.secondaryProjectileSpec && stage.secondaryProjectileSpec.delaySec <= 0) {
    const projStage = buildSecondaryProjectileStage(stage)
    if (projStage) executeSecondaryProjectileLaunch({ ...input, projStage })
  }
}

function applyStagePoseAndAnimState(input: {
  readonly player: PlayerActorState; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly animDurationMs: number; readonly aimAngleRad: number
  readonly comboAnimStartOffsetSec?: number; readonly comboEntryMode?: 'chained' | 'from_stance'; readonly attackPoseDurationOverrideSec?: number
}): number {
  const { player, skill, stage, animDurationMs } = input
  const autoChainOffset =
    input.comboAnimStartOffsetSec === undefined && skill.comboExecutionMode === 'multi_hit_sequence' && stage !== skill.stages[0]
      ? resolveMultiHitChainOffsetSec(stage) : 0
  const startOffset = input.comboAnimStartOffsetSec ?? autoChainOffset
  const poseDurationSec = input.attackPoseDurationOverrideSec ?? Math.max(0.25, animDurationMs / 1000 - startOffset)
  player.aimAngleRad = input.aimAngleRad
  player.attackPoseRemainingSec = poseDurationSec
  if (stage.uninterruptibleAnim) {
    player.uninterruptibleAnimRemainingSec = poseDurationSec
    player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = null; player.isMoving = false
  }
  player.activeAnimClip = stage.animClipOverride ?? null
  player.activeAnimSeq += 1
  player.activeAnimStartOffsetSec = startOffset
  player.comboEntryMode = stage.animClipOverride ? (input.comboEntryMode ?? (autoChainOffset > 0 ? 'chained' : 'from_stance')) : null
  return startOffset
}

function applyStageDashAndVortex(
  player: PlayerActorState, stage: SkillStageDeliverySpec, delivery: ResolvedSkillDelivery<WorldEnemyActor>,
  worldSlice: WorldSlice, timedStatuses: WorldTimedStatusSystem, enemies: readonly WorldEnemyActor[],
): void {
  if (delivery.dashDestination) {
    player.position.x = delivery.dashDestination.x; player.position.y = delivery.dashDestination.y
    player.facing = angleToWorldDirection(delivery.aimAngleRad)
    worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }; worldSlice.facing = player.facing
    if (stage.freeDirectionalDash) player.moveTargetPoint = null
  }
  if (stage.vortexPullSpec) timedStatuses.startVortexPull({ spec: stage.vortexPullSpec, center: player.position, enemies })
}

function dispatchStageContactOrDefer(input: {
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly effectiveAimPoint: WorldPoint | null; readonly castGroupId: string; readonly startOffset: number; readonly castOriginPos: WorldPoint
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem; readonly hitResolver: WorldCombatHitResolver
  readonly baguaTracker?: WorldBaguaAndYinYangTracker; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushPendingStage?: (item: PendingMultiHitStage) => void
}): void {
  const { delivery, skill, stage, effectiveAimPoint, castGroupId, startOffset, castOriginPos, player, enemies, collisionWorld, projectiles, groundZones, hitResolver, baguaTracker, playerSlice, worldSlice, nowMs, nextSeq, pushVfx } = input
  const dashOriginPatch = delivery.dashDestination && !stage.dashStopBeforeTarget ? { dashOrigin: castOriginPos } : {}
  const contactDelaySec = resolveStageContactDelaySec(stage, startOffset)
  if (contactDelaySec > 1e-4 && input.pushPendingStage) {
    input.pushPendingStage({
      skill, stage, aimPoint: effectiveAimPoint ? { ...effectiveAimPoint } : null, castGroupId,
      remainingDelaySec: contactDelaySec, isContactStrike: true, aimAngleRad: delivery.aimAngleRad, ...dashOriginPatch,
    })
    return
  }
  applyResolvedStageContact({
    delivery, skill, stage, castGroupId, player, enemies, collisionWorld, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq, pushVfx,
    ...dashOriginPatch,
    onStageContactResolved: (ev) => handleStageContactDeclarativeHooks({ baguaTracker, stage: ev.stage, castGroupId: ev.castGroupId, player, enemies, nowMs }),
  })
}

export function executeWorldSkillStage(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly overrideLockedTarget?: WorldEnemyActor | null
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly aimPoint: WorldPoint | null; readonly castGroupId: string
  readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem; readonly timedStatuses: WorldTimedStatusSystem
  readonly baguaTracker?: WorldBaguaAndYinYangTracker; readonly pxPerMeter?: number
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly equippedWeaponType?: WeaponQualificationKey
  readonly comboAnimStartOffsetSec?: number; readonly comboEntryMode?: 'chained' | 'from_stance'; readonly attackPoseDurationOverrideSec?: number
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly pushPendingStage?: (item: PendingMultiHitStage) => void
}): WorldEnemyActor | null {
  const { player, enemies, selectedTargetId, skill, stage, aimPoint, castGroupId, collisionWorld, hitPipeline, projectiles, timedStatuses, baguaTracker, worldSlice, nowMs, nextSeq, pushVfx, pushAudio } = input
  applyStageSelfBuffsAndIFrames({ skill, stage, player, vitals: hitPipeline.vitals, timedStatuses, equippedWeaponType: input.equippedWeaponType })
  baguaTracker?.applyStageMpWardAndTaunt(stage, player.position, enemies, nowMs, false)
  const lockedTarget = input.overrideLockedTarget ?? enemies.find((e) => e.id === selectedTargetId) ?? null
  const standoffTarget =
    lockedTarget && lockedTarget.actorState !== 'dead' && lockedTarget.combatEntity.alive
      ? lockedTarget
      : findNearestEnemyWithinMeleeGapClose(player.position, enemies, skill, input.pxPerMeter)
  applyMeleeContactStandoffAssist({
    player,
    target: standoffTarget,
    skill,
    comboEntryMode: input.comboEntryMode,
    collisionWorld,
    worldSlice,
    pxPerMeter: input.pxPerMeter,
  })
  const castOriginPos = { x: player.position.x, y: player.position.y }
  const behindTarget = tryApplyDashBehindTarget({ player, skill, stage, lockedTarget, enemies, collisionWorld, worldSlice })
  const effectiveAimPoint = behindTarget ? { x: behindTarget.position.x, y: behindTarget.position.y } : aimPoint
  const delivery = resolveSkillStageDelivery({ skill, stage, caster: player, lockedTarget: behindTarget ?? lockedTarget, enemies, collisionWorld, aimPoint: effectiveAimPoint })
  applyStageDashAndVortex(player, stage, delivery, worldSlice, timedStatuses, enemies)
  const startOffset = applyStagePoseAndAnimState({
    player, skill, stage, animDurationMs: delivery.timing.animDurationMs, aimAngleRad: delivery.aimAngleRad,
    comboAnimStartOffsetSec: input.comboAnimStartOffsetSec, comboEntryMode: input.comboEntryMode, attackPoseDurationOverrideSec: input.attackPoseDurationOverrideSec,
  })
  baguaTracker?.schedulePreContactVisual(skill, stage, startOffset, delivery.primaryTarget?.id ?? null, delivery.impactGroundPoint, delivery.aimAngleRad, delivery.effectiveAoeRadiusPx)
  if (stage.windupVfx3d) {
    const wSeq = nextSeq()
    const contactDelayMs = Math.max(220, Math.round(resolveStageContactDelaySec(stage, startOffset) * 1000))
    pushVfx({
      id: `vfx_windup_${wSeq}`, seq: wSeq, kind: 'skill_burst', burstKind: stage.windupVfx3d.presetId,
      vfxPackId: stage.vfx.vfxPackId, x: castOriginPos.x, y: castOriginPos.y,
      fromX: castOriginPos.x, fromY: castOriginPos.y, rotationRad: delivery.aimAngleRad,
      radiusPx: Math.max(56, delivery.effectiveAoeRadiusPx * 0.85), worldScale: stage.vfx.worldScale,
      anchorPlane: stage.windupVfx3d.groundConform ? 'ground_25d' : 'body_25d',
      verticalOffsetPx: stage.windupVfx3d.groundConform ? 0 : -16,
      element: skill.element, delayMs: 0, ttlMs: contactDelayMs, vfx3d: stage.windupVfx3d,
    })
  }
  const vfxSeq = nextSeq()
  pushVfx(buildSkillVfxEvent({ id: `vfx_skill_${vfxSeq}`, seq: vfxSeq, skill, delivery, casterPos: castOriginPos }))
  const audioId = stage.vfx.audioId ?? skill.audioId
  if (audioId) pushAudio(audioId, 'combat', 'play_sfx', nowMs, delivery.impactGroundPoint)

  const faceTarget = behindTarget ?? delivery.primaryTarget
  const returnPt = faceTarget ? { x: faceTarget.position.x, y: faceTarget.position.y } : { ...delivery.impactGroundPoint }
  armStageReturnAndImmediateSecondary({ skill, stage, castGroupId, aimAngleRad: delivery.aimAngleRad, player, projectiles, returnFaceTargetId: faceTarget?.id, returnFacePoint: returnPt, nextSeq, pushVfx, pushAudio, nowMs })
  if (!stage.channelSpec) dispatchStageContactOrDefer({ ...input, delivery, effectiveAimPoint, startOffset, castOriginPos })
  return delivery.hitTargets[0] ?? delivery.primaryTarget
}
