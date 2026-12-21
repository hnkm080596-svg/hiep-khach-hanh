// Helper functions keeping WorldCombatRuntime concise (< 380 LOC, cognitive <= 25):
// resolves equipped weapon qualification, schedules multi-hit stage queues, and applies
// post-cast M2 Dual-Seal / sect backlash / debuff outputs cleanly.

import { COMBAT_HEART_METHODS, getCombatHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { buildFallbackPlayerAssembledStats, buildResolvedCombatStatsFromAssembled } from '../combat/assembledCombatAdapter'
import { qualificationToWeaponMasteryKey, skillSlotIdToSlotKey } from '../combat/weaponKeyBridge'
import { evaluateRuntimeSkillCast, shouldCancelActiveCastOnWeaponChange } from '../combat/wuxiaCombatBridge'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import { deriveSkillStageTiming } from '../combat/CombatTiming'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, HeroStanceVisualMode, SkillPassiveWardAuraSpec, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SectCombatGaugeSnapshot } from '../contracts/sect'
import type { StatModifier } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { resolveEquippedWeaponQualification } from '../equipment/EquipmentSystem'
import { resolveArchetypeWeaponQualification } from '../stats/QualificationSystem'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { isPointWithinWorldCirclePx46, worldAngleOffsetLogicalPoint } from './spatial/worldCombatMeters'
import type { WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import { applyStageSelfBuffsAndIFrames, buildCalloutVfxEvent, DEFAULT_AUTO_ATTACK_STAMINA_COST, DEFAULT_BATTLE_STAMINA_REGEN_PER_SEC, DEFAULT_MAX_BATTLE_STAMINA, type PendingMultiHitStage } from './WorldCombatActionRules'
import { getBreakthroughGradeFromProgression } from './WorldCombatDualSealHelper'
import {
  applyResolvedStageContact, buildDeferredContactStageItem, buildRepeatHitPulses, buildSecondaryProjectilePending, buildSecondaryProjectileStage,
  executeDeferredStageContact, executeRepeatHitPulse, executeSecondaryProjectileLaunch, resolveSecondaryProjectileImpactOrigin, stepPlayerChannel, stepPlayerReturnToOrigin,
} from './WorldCombatChannelHelper'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { WorldCombatM2Bridge, WorldCombatM2Context } from './WorldCombatM2Bridge'
import { applyM2BonusOutputToEntities } from './WorldCombatM2Hook'
import { beginPlayerMobileLoop, type PlayerActorState } from './WorldCombatPlayerOps'
import { applyPassiveWardAuraCeilingAndInit } from './WorldDirectionalVitalTracker'
import type { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import { angleToWorldDirection, applyMeleeContactStandoffAssist, findNearestEnemyWithinMeleeGapClose } from './WorldNavSteering'
import type { ActiveWorldProjectile, WorldProjectileSystem } from './WorldProjectileSystem'
import { buildSkillVfxEvent, resolveSkillStageDelivery, type ResolvedSkillDelivery } from './WorldSkillDeliverySystem'
import { launchAerialCloudStep } from './WorldTheVanAerialHelper'
import { buildSectGaugeBarragePending, executeSectGaugeBarrageDrop } from './WorldSectGaugeBarrageHelper'
import { buildSkyConstellationBarragePending, executeSkyConstellationFullBonus, executeSkyConstellationSwordImpact, tryScheduleProjectileOnHitSkyBeam } from './WorldSkySwordBarrageHelper'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { tryApplyDashBehindTarget } from './WorldVoDangMechanicsHelper'

const PURGED_LEGACY_WUXING_SKILLS: ReadonlySet<string> = new Set(['vo_mon_liem_hoa_chuong', 'vo_mon_lac_bo_than_phap', 'vo_mon_cuu_cung_chan_dia'])
function isValidEquippedLoadoutSkillId(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length > 0 && !raw.startsWith('empty_slot_') && !PURGED_LEGACY_WUXING_SKILLS.has(raw)
}

export function resolveEquippedWeaponKey(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null, skill?: CombatSkillDef): WeaponQualificationKey {
  if (skill) {
    const v3Entry = resolveV3MartialSkill(skill.skillId, m2Context?.sectRegistry)
    if (v3Entry && v3Entry.requiredWeaponTypes.length > 0) {
      const heldQual = resolveEquippedWeaponQualification(m2Context?.equipment, m2Context?.equipmentSuppressed)
      const heldMastery = qualificationToWeaponMasteryKey(heldQual)
      if (v3Entry.requiredWeaponTypes.includes('any') || v3Entry.requiredWeaponTypes.includes(heldMastery)) {
        return heldQual
      }
    }
    if (skill.weaponQualification) return skill.weaponQualification
  }
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification) : 'fist'
}

export function resolveActiveKitStanceVisualMode(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): HeroStanceVisualMode {
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId) ?? COMBAT_HEART_METHODS[0]
  return kit?.stanceVisualMode ?? 'standard'
}

export function resolveActiveCombatWeapon(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): WeaponQualificationKey {
  if (m2Context) {
    if (m2Context.equipmentSuppressed) return 'fist'
    if (m2Context.equipment.equipped.weapon) {
      return resolveEquippedWeaponQualification(m2Context.equipment, false)
    }
  }
  return resolveEquippedWeaponKey(combatSlice, m2Context)
}

function collectMissingLoadoutSlots(
  slotIds: readonly SkillSlotId[],
  loadout: WorldCombatM2Context['xinfaLoadout'],
): Set<SkillSlotId> {
  const locked = new Set<SkillSlotId>()
  for (const slotId of slotIds) {
    if (!isValidEquippedLoadoutSkillId(loadout?.[skillSlotIdToSlotKey(slotId)])) {
      locked.add(slotId)
    }
  }
  return locked
}

export function getLockedSlotsForActiveKit(combatSlice: CombatSlice, m2Context: WorldCombatM2Context | null): ReadonlySet<SkillSlotId> {
  const loadout = m2Context?.xinfaLoadout
  // When V3 Xinfa loadout owns [2]/[3]/[4], empty slots always stay locked (even after joining a sect).
  if (loadout && ('slot2' in loadout || 'slot3' in loadout || 'slot4' in loadout)) {
    return collectMissingLoadoutSlots(['special', 'agile', 'ultimate'], loadout)
  }
  const kit = getCombatHeartMethodById(combatSlice.equippedCombatKitId) ?? m2Context?.sectRegistry?.findCombatBox(combatSlice.equippedCombatKitId)
  // Never unlock empty [2]/[3]/[4] slots automatically on sect join; require an explicitly equipped learned skill.
  if (kit?.lockedSlots && kit.lockedSlots.length > 0) {
    return collectMissingLoadoutSlots(kit.lockedSlots, loadout)
  }
  if (kit && loadout && m2Context?.xinfaLearnedSkillIds && m2Context.xinfaLearnedSkillIds.length > 0) {
    const learnedSet = new Set(m2Context.xinfaLearnedSkillIds)
    if (kit.skills.some((s) => learnedSet.has(s.skillId))) {
      return collectMissingLoadoutSlots(['auto', 'special', 'agile', 'ultimate'], loadout)
    }
  }
  return new Set<SkillSlotId>()
}

export function checkSkillSlotUnlockedAndNotify(input: {
  readonly player: PlayerActorState; readonly slotId: SkillSlotId; readonly lockedSlots: ReadonlySet<SkillSlotId>
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  if (!input.lockedSlots.has(input.slotId)) return true
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'slot_locked', labelText: 'Chưa trang bị chiêu thức ở ô này!', position: input.player.position, element: 'physical' }))
  }
  return false
}

export function checkSkillWeaponCompatibilityAndNotify(input: {
  readonly player: PlayerActorState; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null
  readonly skill: CombatSkillDef; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): boolean {
  const equippedWeapon = resolveEquippedWeaponQualification(input.m2Context?.equipment, input.m2Context?.equipmentSuppressed)
  const requiredWeapon = resolveEquippedWeaponKey(input.combatSlice, input.m2Context, input.skill)
  const castCheck = evaluateRuntimeSkillCast({
    slotId: input.skill.slotId,
    skill: input.skill,
    requiredWeapon,
    equippedWeapon,
    isSkillLearned: true,
    activeSectId: input.m2Context?.sect?.activeSectId ?? null,
    currentMp: Number.MAX_SAFE_INTEGER,
    mpCostReductionRate: 0,
    talentMpMultiplier: 1,
    cooldownRemainingSec: 0,
    isSilenced: false,
  })
  if (castCheck.blockReason !== 'wrong_weapon') {
    input.player.lastEquippedWeaponKey = equippedWeapon
    return true
  }
  if (input.player.wrongWeaponCalloutCooldownSec <= 0) {
    input.player.wrongWeaponCalloutCooldownSec = 1.5
    input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: 'wrong_weapon', labelText: 'Binh khí không phù hợp!', position: input.player.position, element: 'physical' }))
  }
  return false
}

export function shouldCancelIncompatibleMidCast(
  player: PlayerActorState,
  combatSlice: CombatSlice,
  m2Context: WorldCombatM2Context | null,
  activeChannelSkill: CombatSkillDef | null,
  pendingMultiHitStages?: readonly PendingMultiHitStage[],
): boolean {
  const equippedWeapon = resolveEquippedWeaponQualification(m2Context?.equipment, m2Context?.equipmentSuppressed)
  if (player.lastEquippedWeaponKey === undefined) {
    player.lastEquippedWeaponKey = equippedWeapon
    return false
  }
  if (player.lastEquippedWeaponKey === equippedWeapon) return false
  player.lastEquippedWeaponKey = equippedWeapon
  const inFlightSkills: CombatSkillDef[] = []
  if (activeChannelSkill) inFlightSkills.push(activeChannelSkill)
  for (const item of pendingMultiHitStages ?? []) {
    if (!inFlightSkills.includes(item.skill)) inFlightSkills.push(item.skill)
  }
  for (const sk of inFlightSkills) {
    const requiredWeapon = resolveEquippedWeaponKey(combatSlice, m2Context, sk)
    if (shouldCancelActiveCastOnWeaponChange(requiredWeapon, equippedWeapon)) return true
  }
  if (player.activeMobileLoop && player.activeMobileLoop.remainingSec > 0.001) {
    return true
  }
  return false
}

function resolveMultiHitChainOffsetSec(stage: SkillStageDeliverySpec): number {
  if (stage.chainStartFrame === undefined || stage.chainStartFrame <= 0 || stage.chainStartFrame >= stage.animFrames) return 0
  return Number((stage.chainStartFrame / Math.max(1, stage.animFps)).toFixed(4))
}

function resolveStageContactDelaySec(stage: SkillStageDeliverySpec, startOffsetSec = 0, animTimeScale = 1): number {
  const safeFps = Math.max(1, stage.animFps)
  const safeScale = Number.isFinite(animTimeScale) && animTimeScale > 0.1 ? animTimeScale : 1
  return Math.max(0, (stage.contactFrame - Math.round(startOffsetSec * safeFps)) / (safeFps * safeScale))
}

export function buildTrailingMultiHitStages(
  skill: CombatSkillDef, firstStage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
  castGroupId: string, startIndex = 1, castAimAngleRad = 0, firstStageStartOffsetSec = 0, animTimeScale = 1,
  castOriginPos?: WorldPoint,
  barrageCtx?: { readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly lockedTarget: WorldEnemyActor | null; readonly gauge: SectCombatGaugeSnapshot | null; readonly preCastMpRatio?: number; readonly zonePxPerMeter?: number; readonly random?: () => number; readonly nextSeq?: () => number; readonly pushVfx?: (ev: SkillVfxEvent) => void },
  zonePxPerMeter?: number,
): PendingMultiHitStage[] {
  if (firstStage.channelSpec) return []
  const effScale = skill.slotId === 'auto' ? animTimeScale : 1
  const effZonePx = zonePxPerMeter ?? barrageCtx?.zonePxPerMeter
  const queued: PendingMultiHitStage[] = [
    ...buildRepeatHitPulses(skill, firstStage, aimPoint, castGroupId, 0, firstStageStartOffsetSec, effScale, castOriginPos, castAimAngleRad),
    ...buildSecondaryProjectilePending(skill, firstStage, aimPoint, castGroupId, castAimAngleRad, 0, effScale, castOriginPos, effZonePx),
    ...(firstStage.sectGaugeBarrageSpec && barrageCtx ? buildSectGaugeBarragePending({ skill, stage: firstStage, aimPoint, aimAngleRad: castAimAngleRad, castGroupId, animTimeScale: effScale, ...barrageCtx }) : []),
    ...(firstStage.skyConstellationBarrageSpec && barrageCtx?.nextSeq && barrageCtx.pushVfx ? buildSkyConstellationBarragePending({ skill, stage: firstStage, player: barrageCtx.player, lockedTarget: barrageCtx.lockedTarget, aimPoint, aimAngleRad: castAimAngleRad, castGroupId, preCastMpRatio: barrageCtx.preCastMpRatio, animTimeScale: effScale, zonePxPerMeter: barrageCtx.zonePxPerMeter, random: barrageCtx.random, nextSeq: barrageCtx.nextSeq, pushVfx: barrageCtx.pushVfx }) : []),
  ]
  if (skill.comboExecutionMode !== 'multi_hit_sequence' || skill.stages.length <= startIndex) return queued
  let delayAccumSec = Math.max(0.12, deriveSkillStageTiming(firstStage, effScale).animDurationMs / 1000 - firstStageStartOffsetSec / effScale)
  for (let i = startIndex; i < skill.stages.length; i += 1) {
    const nextStage = skill.stages[i]!
    const chainOffsetSec = resolveMultiHitChainOffsetSec(nextStage)
    queued.push({ skill, stage: nextStage, aimPoint: aimPoint ? { ...aimPoint } : null, castGroupId, remainingDelaySec: delayAccumSec })
    queued.push(...buildRepeatHitPulses(skill, nextStage, aimPoint, castGroupId, delayAccumSec, chainOffsetSec, effScale, castOriginPos, castAimAngleRad))
    queued.push(...buildSecondaryProjectilePending(skill, nextStage, aimPoint, castGroupId, castAimAngleRad, delayAccumSec, effScale, castOriginPos, effZonePx))
    delayAccumSec += Math.max(0.12, deriveSkillStageTiming(nextStage, effScale).animDurationMs / 1000 - chainOffsetSec / effScale)
  }
  return queued
}

export function applyPostCastM2Effects(input: {
  readonly slotId: SkillSlotId; readonly player: PlayerActorState; readonly sealTarget: WorldEnemyActor | null
  readonly m2Bridge: WorldCombatM2Bridge; readonly m2Context: WorldCombatM2Context; readonly vitals: EntityVitalsSystem
  readonly timedStatuses: WorldTimedStatusSystem
  readonly reduceSlotCooldown: (slotId: SkillSlotId, sec: number) => void
  readonly applyDelegatedBonusDamage?: (target: WorldEnemyActor, damage: number) => void
}): void {
  const { slotId, player, sealTarget, m2Bridge, m2Context, vitals, timedStatuses, reduceSlotCooldown, applyDelegatedBonusDamage } = input
  const drainFrac = m2Bridge.getSkillHpDrainFraction(slotId, m2Context)
  if (drainFrac > 0 && player.combatEntity.currentHp > 1) {
    const drain = Math.min(player.combatEntity.currentHp - 1, Math.round(player.combatEntity.currentHp * drainFrac))
    if (drain > 0) vitals.applyDirectDamage(player.combatEntity, drain, 'sacrifice', 'sect_backlash')
  }
  const castRes = m2Bridge.onSkillCast(slotId, player.combatEntity.stats, m2Context.progression, m2Context.equipmentSuppressed, {})
  applyM2BonusOutputToEntities({
    output: castRes, vitals, playerEntity: player.combatEntity, targetEntity: sealTarget?.combatEntity, reduceSlotCooldownFn: reduceSlotCooldown,
    ...(sealTarget && sealTarget.delegateDamageToActivityBridge && sealTarget.dynamicTag && applyDelegatedBonusDamage
      ? { applyDelegatedBonusDamage: (dmg) => applyDelegatedBonusDamage(sealTarget, dmg) }
      : {}),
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
  const v3d = ev.projectile.stage.onHitVfx3d
  const isGround = v3d ? Boolean(v3d.groundConform) : true
  const seq = nextSeq()
  pushVfx({
    id: `vfx_proj_hit_${seq}`, seq, kind: 'skill_burst', burstKind, vfxPackId: 'vfx_wuxing_burst',
    x: ev.target.position.x, y: ev.target.position.y, fromX: player.position.x, fromY: player.position.y,
    rotationRad: ev.projectile.rotationRad,
    radiusPx: isGround ? 120 : Math.max(42, ev.projectile.stage.defaultAoeRadiusPx || 48),
    worldScale: isGround ? 1.75 : (ev.projectile.stage.vfx.worldScale ?? 0.95),
    anchorPlane: isGround ? 'ground_25d' : 'body_25d',
    verticalOffsetPx: isGround ? 0 : -14,
    element: ev.projectile.skill.element, delayMs: 0, ttlMs: isGround ? 480 : 340,
    ...(v3d ? { vfx3d: v3d } : {}),
  })
}

function dispatchReadyPendingStage(
  item: PendingMultiHitStage,
  remaining: PendingMultiHitStage[],
  input: Parameters<typeof stepActiveWorldCombatEffects>[0],
): void {
  const { player, enemies, projectiles, groundZones, baguaTracker, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs } = input
  if (item.isContactStrike) {
    executeDeferredStageContact({ item, player, enemies, selectedTargetId: input.selectedTargetId, collisionWorld, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio, onStageContactResolved: (ev) => handleStageContactDeclarativeHooks({ baguaTracker, stage: ev.stage, castGroupId: ev.castGroupId, player, enemies, nowMs }) })
    player.attackCommitRemainingSec = 0
  } else if (item.isSectGaugeBarrageDrop) {
    executeSectGaugeBarrageDrop({ item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
  } else if (item.isSkyConstellationSwordImpact) {
    executeSkyConstellationSwordImpact({ item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
  } else if (item.isSkyConstellationFullBonus) {
    executeSkyConstellationFullBonus({ item, player, enemies, collisionWorld, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
  } else if (item.isPulseTick) {
    executeRepeatHitPulse({ item, player, enemies, selectedTargetId: input.selectedTargetId, collisionWorld, projectiles, hitResolver, playerSlice, worldSlice, nowMs, nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio })
  } else if (item.isSecondaryProjectile) {
    executeSecondaryProjectileLaunch({ skill: item.skill, projStage: item.stage, castGroupId: item.castGroupId, aimAngleRad: item.aimAngleRad ?? player.aimAngleRad, originOverride: item.originOverride, impactLaunchOffsetPx: item.impactLaunchOffsetPx, player, projectiles, zonePxPerMeter: collisionWorld.getZonePxPerMeter(), nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio, nowMs })
  } else {
    input.executeStage(player, item.skill, item.stage, item.aimPoint, item.castGroupId, playerSlice, worldSlice, nowMs, (sp) => remaining.push(sp))
  }
}

export function stepActiveWorldCombatEffects(input: {
  readonly dtSeconds: number; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId?: string | null; readonly pendingMultiHitStages: PendingMultiHitStage[]; readonly projectiles: WorldProjectileSystem
  readonly groundZones: WorldGroundZoneSystem; readonly timedStatuses: WorldTimedStatusSystem; readonly baguaTracker?: WorldBaguaAndYinYangTracker
  readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver
  readonly hasActiveCombatEnemies?: boolean; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number; readonly nextSeq: () => number
  readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly executeStage: (
    player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null,
    castGroupId: string, playerSlice: PlayerSlice, worldSlice: WorldSlice, nowMs: number, pushPendingStage: (item: PendingMultiHitStage) => void,
  ) => void
  readonly onSpecialHostileProjectileHit?: (proj: ActiveWorldProjectile) => 'consumed' | 'passed_through' | null
  readonly hasLearnedSkill?: (skillId: string) => boolean; readonly resolveSkillDef?: (skillId: string) => CombatSkillDef | null
  readonly onContinuousChannelCastCycle?: (skill: CombatSkillDef) => void
}): PendingMultiHitStage[] {
  const { dtSeconds, player, enemies, projectiles, groundZones, timedStatuses, collisionWorld, hitPipeline, hitResolver, playerSlice, worldSlice, nowMs } = input
  let nextPending = input.pendingMultiHitStages
  if (nextPending.length > 0 && player.combatEntity.alive) {
    const remaining: PendingMultiHitStage[] = []
    for (const item of nextPending) {
      item.remainingDelaySec -= dtSeconds
      if (item.remainingDelaySec > 0) { remaining.push(item); continue }
      dispatchReadyPendingStage(item, remaining, input)
    }
    nextPending = remaining
  }
  stepPlayerReturnToOrigin({ dtSeconds, player, enemies, worldSlice, collisionWorld, nextSeq: input.nextSeq, pushVfx: input.pushVfx })
  stepPlayerChannel({
    dtSeconds, player, enemies, collisionWorld, projectiles, timedStatuses, hitResolver, vitals: hitPipeline.vitals, hasActiveCombatEnemies: input.hasActiveCombatEnemies, playerSlice, worldSlice, nowMs,
    nextSeq: input.nextSeq, pushVfx: input.pushVfx, pushAudio: input.pushAudio,
    onChannelCompletedFinisher: (sk, finStage, aim, cg) => {
      input.executeStage(player, sk, finStage, aim, cg, playerSlice, worldSlice, nowMs, (sp) => nextPending.push(sp))
      nextPending.push(...buildTrailingMultiHitStages(sk, finStage, aim, cg, 2, player.aimAngleRad, player.activeAnimStartOffsetSec, 1, player.position, undefined, collisionWorld.getZonePxPerMeter()))
    },
    onContinuousChannelCastCycle: input.onContinuousChannelCastCycle,
  })
  projectiles.tick({
    dtSeconds, collisionWorld, enemies,
    playerActor: { id: player.id, position: player.position, bodyRadiusPx: player.bodyRadiusPx, alive: player.combatEntity.alive, iFrameRemainingSec: player.iFrameRemainingSec },
    onHitTarget: (ev) => {
      const projApproachOrigin = worldAngleOffsetLogicalPoint(ev.projectile, ev.projectile.rotationRad + Math.PI, 28, collisionWorld.getZonePxPerMeter())
      hitResolver.resolvePlayerHitOnTarget({
        player, target: ev.target, allEnemies: enemies, skill: ev.projectile.skill, stage: ev.projectile.stage,
        stagePowerRatio: ev.projectile.stage.stagePowerRatio,
        postScaleDamageMultiplier: ev.shotgunDamageScale,
        allowSealApplication: ev.allowSealApplication, aimAngleRad: ev.projectile.rotationRad, dashOrigin: projApproachOrigin,
        hitGroupId: `${ev.projectile.castGroupId}_${ev.projectile.projectileId}`, castGroupId: ev.projectile.castGroupId,
        playerSlice, worldSlice, nowMs,
      })
      emitProjectileOnHitVfxIfConfigured(ev, player, projectiles, input.nextSeq, input.pushVfx)
      tryScheduleProjectileOnHitSkyBeam({ ev, player, nextPending, nextSeq: input.nextSeq, pushVfx: input.pushVfx, hasLearnedSkill: input.hasLearnedSkill, resolveSkillDef: input.resolveSkillDef })
    },
    onHostileHitPlayer: (proj) =>
      input.onSpecialHostileProjectileHit?.(proj) ??
      hitResolver.resolveHostileProjectileHit({ proj, enemies, player, playerSlice, worldSlice, nowMs }),
  })
  groundZones.tick({
    dtSeconds, collisionWorld, casterPos: player.position, casterEntity: player.combatEntity, enemies, vitals: hitPipeline.vitals, timedStatuses,
    nextSeq: input.nextSeq, pushVfx: input.pushVfx,
    onZoneHitEnemy: (ev) => {
      if (ev.zone.ownerId !== player.id) return
      hitResolver.resolvePlayerHitOnTarget({ player, target: ev.target, allEnemies: enemies, skill: ev.zone.skill, stage: ev.zone.stage, hitPowerOverride: ev.tickPowerMultiplier, breakDamageOverride: ev.breakDamageOverride, allowSealApplication: ev.applySeal, hitGroupId: `hg_gz_${ev.zone.zoneId}_${ev.zone.tickIndex}`, playerSlice, worldSlice, nowMs })
    },
  })
  timedStatuses.tick({
    dtSeconds, enemies, playerEntity: player.combatEntity, playerPosition: player.position, collisionWorld, hitPipeline,
    applyDotDamageToTarget: (target, rawDamage, sourceId, effectId, minTargetHp) => {
      if (target.delegateDamageToActivityBridge && target.dynamicTag) {
        return hitResolver.applyRoutedAuxDamageToEnemy({
          playerId: sourceId, target, allEnemies: enemies, damage: Math.max(1, Math.round(rawDamage)), reason: 'dot',
          minTargetHp, playerSlice, worldSlice, nowMs,
        })
      }
      const hpLost = hitPipeline.applyDotDamage(target.combatEntity, rawDamage, sourceId, effectId, minTargetHp)
      if (hpLost > 0) {
        const cb = hitResolver.getActivityBridgeCallbacks()
        if (target.dynamicTag) {
          cb?.onDynamicActorDamaged?.({ tag: target.dynamicTag, target, rawDamage: hpLost, hpDamage: hpLost, killerId: sourceId, nowMs })
          if (target.nonLethalMinHp === 1 && target.combatEntity.currentHp <= 1) {
            cb?.onNonLethalSparFloorReached?.({ winner: 'player', sparActor: target, nowMs })
          }
        } else {
          cb?.onWorldEnemyHit?.({ target, hpDamage: hpLost, nowMs })
        }
      }
      return hpLost
    },
    onDotTickApplied: (target) => hitResolver.settleEnemyDefeatIfDead(player.id, target, enemies, playerSlice, worldSlice, nowMs),
  })
  return nextPending
}

export function buildRespawnBeamVfx(seq: number, pos: WorldPoint): SkillVfxEvent {
  return { id: `vfx_respawn_${seq}`, seq, kind: 'respawn_beam', burstKind: 'respawn_beam', vfxPackId: null, x: pos.x, y: pos.y, rotationRad: 0, radiusPx: 48, worldScale: 1, anchorPlane: 'ground_25d', verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 500 }
}

export function syncPlayerXinfaStaminaSpec(
  player: PlayerActorState,
  m2Context: WorldCombatM2Context | null,
  resetToMax = false,
): void {
  const explicitSpec = m2Context?.xinfaStaminaSpec
  const assembled = m2Context?.getV3AssembledStats?.()
  const nextMaxStamina = Math.max(
    20,
    assembled?.maxBattleStamina ?? explicitSpec?.maxBattleStamina ?? DEFAULT_MAX_BATTLE_STAMINA,
  )
  const prevMaxStamina = player.maxBattleStamina
  player.maxBattleStamina = nextMaxStamina
  if (resetToMax) {
    player.battleStamina = nextMaxStamina
  } else if (nextMaxStamina > prevMaxStamina) {
    player.battleStamina = Math.min(nextMaxStamina, player.battleStamina + (nextMaxStamina - prevMaxStamina))
  } else if (player.battleStamina > nextMaxStamina) {
    player.battleStamina = nextMaxStamina
  }
  player.battleStaminaRegenPerSec = Math.max(
    1,
    assembled?.battleStaminaRegenPerSec ?? explicitSpec?.regenPerSec ?? DEFAULT_BATTLE_STAMINA_REGEN_PER_SEC,
  )
  player.autoAttackStaminaCost = Math.max(
    0,
    assembled?.autoAttackStaminaCost ?? explicitSpec?.autoAttackCost ?? DEFAULT_AUTO_ATTACK_STAMINA_COST,
  )
}

export function syncInitialBootPlayerStats(input: {
  readonly entity: PlayerActorState['combatEntity']
  readonly zoneTierIndex: number
  readonly playerSlice: PlayerSlice
  readonly combatSlice: CombatSlice
  readonly m2Context: WorldCombatM2Context | null
  readonly m2Bridge: WorldCombatM2Bridge
  readonly hitPipeline: CombatHitPipeline
  readonly nowMs: number
}): void {
  const { entity, zoneTierIndex, playerSlice, combatSlice, m2Context, m2Bridge, hitPipeline, nowMs } = input
  if (!m2Context) return
  entity.breakthroughGrade = getBreakthroughGradeFromProgression(m2Context.progression)
  const bootStats = m2Bridge.resolvePlayerStats({
    zoneTierIndex, playerSlice, combatSlice, context: { ...m2Context, runtimeNowMs: nowMs }, playerHpFraction: 1,
  })
  entity.stats = bootStats; entity.baseStats = bootStats
  hitPipeline.vitals.syncStatCeilings(entity)
  hitPipeline.vitals.respawnAtFraction(entity, 1, 'restore')
}

export function syncPlayerStatsAndTickM2(input: {
  readonly dtSeconds: number; readonly zone: WorldZoneDef; readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly combatSlice: CombatSlice; readonly m2Context: WorldCombatM2Context | null; readonly m2Bridge: WorldCombatM2Bridge
  readonly timedStatuses: WorldTimedStatusSystem; readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver
  readonly passiveWardSpec?: SkillPassiveWardAuraSpec | null; readonly extraLiveModifiers?: readonly StatModifier[]; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void; readonly nowMs: number
}): void {
  const { dtSeconds, zone, player, enemies, selectedTargetId, playerSlice, worldSlice, combatSlice, m2Context, m2Bridge, timedStatuses, hitPipeline, hitResolver, nowMs } = input
  const playerHpFrac = player.combatEntity.currentHp / Math.max(1, player.combatEntity.maxHp)
  const tickCtx = m2Context ? { ...m2Context, runtimeNowMs: nowMs } : null
  const baseMods = timedStatuses.getActiveCasterStatModifiers(player.id)
  const timedMods = input.extraLiveModifiers?.length ? [...baseMods, ...input.extraLiveModifiers] : baseMods
  const nextStats = tickCtx
    ? m2Bridge.resolvePlayerStats({ zoneTierIndex: zone.zoneTierIndex, playerSlice, combatSlice, context: tickCtx, playerHpFraction: playerHpFrac, extraTimedModifiers: timedMods })
    : buildResolvedCombatStatsFromAssembled({
        assembled: buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: playerSlice.baseStats }),
        zoneTierIndex: zone.zoneTierIndex,
        timedModifiers: timedMods,
      })
  player.combatEntity.stats = nextStats; player.combatEntity.baseStats = nextStats
  if (tickCtx) player.combatEntity.breakthroughGrade = getBreakthroughGradeFromProgression(tickCtx.progression)
  hitPipeline.vitals.syncStatCeilings(player.combatEntity)
  applyPassiveWardAuraCeilingAndInit(player, hitPipeline.vitals, input.passiveWardSpec ?? null, combatSlice.equippedCombatKitId)
  syncPlayerXinfaStaminaSpec(player, tickCtx, false)
  if (!tickCtx) return
  const m2Tick = m2Bridge.tick(dtSeconds, player.combatEntity.stats, tickCtx.equipmentSuppressed)
  const target = enemies.find((e) => e.id === selectedTargetId && e.combatEntity.alive)
  const minTargetHp = timedStatuses.getCasterNonLethalFloorHp(player.id)
  applyM2BonusOutputToEntities({ output: m2Tick, vitals: hitPipeline.vitals, playerEntity: player.combatEntity, targetEntity: target?.combatEntity, minTargetHp })
  if (target) hitResolver.settleEnemyDefeatIfDead(player.id, target, enemies, playerSlice, worldSlice, nowMs)
}

function armStageReturnAndImmediateSecondary(input: {
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly castGroupId: string; readonly aimAngleRad: number; readonly player: PlayerActorState; readonly projectiles: WorldProjectileSystem
  readonly zonePxPerMeter?: number; readonly returnFaceTargetId?: string; readonly returnFacePoint?: WorldPoint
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
  if (stage.secondaryProjectileSpec && stage.secondaryProjectileSpec.delaySec <= 0 && !stage.secondaryProjectileSpec.launchPerRepeatPulse) {
    const projStage = buildSecondaryProjectileStage(stage)
    const originOverride = stage.secondaryProjectileSpec.launchFromImpactPoint ? resolveSecondaryProjectileImpactOrigin(player.position, input.aimAngleRad, stage, input.zonePxPerMeter) : undefined
    if (projStage) executeSecondaryProjectileLaunch({ ...input, projStage, ...(originOverride ? { originOverride } : {}) })
  }
}

function applyStagePoseAndAnimState(input: {
  readonly player: PlayerActorState; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly animDurationMs: number; readonly aimAngleRad: number; readonly animTimeScale?: number
  readonly comboAnimStartOffsetSec?: number; readonly comboEntryMode?: 'chained' | 'from_stance'; readonly attackPoseDurationOverrideSec?: number
}): number {
  const { player, skill, stage, animDurationMs } = input
  const effScale = stage.animTimeScaleOverride ?? (skill.slotId === 'auto' && input.animTimeScale && input.animTimeScale > 0.1 ? input.animTimeScale : 1)
  const autoChainOffset =
    input.comboAnimStartOffsetSec === undefined && skill.comboExecutionMode === 'multi_hit_sequence' && stage !== skill.stages[0]
      ? resolveMultiHitChainOffsetSec(stage) : 0
  const startOffset = input.comboAnimStartOffsetSec ?? autoChainOffset
  const poseDurationSec = input.attackPoseDurationOverrideSec ?? Math.max(0.22, animDurationMs / 1000 - startOffset / effScale)
  player.aimAngleRad = input.aimAngleRad
  player.activeAnimTimeScale = effScale
  if (stage.uninterruptibleAnim) {
    player.uninterruptibleAnimRemainingSec = poseDurationSec
    player.moveDirX = 0; player.moveDirY = 0; player.isMoving = false
  }
  const ml = stage.continuousMobileLoop
  const loopRes = ml ? beginPlayerMobileLoop(player, ml, poseDurationSec) : null
  if (!ml) player.activeMobileLoop = null
  player.attackPoseRemainingSec = ml ? Math.max(poseDurationSec, ml.holdSec) : poseDurationSec
  const keepSameClip = loopRes ? loopRes.keepSameClip : Boolean(stage.preserveActiveAnimClip && stage.animClipOverride && player.activeAnimClip === stage.animClipOverride)
  player.activeAnimClip = loopRes ? loopRes.nextClip : (stage.animClipOverride ?? null)
  if (!keepSameClip) player.activeAnimSeq += 1
  player.activeAnimStartOffsetSec = keepSameClip ? 0 : startOffset
  player.comboEntryMode = stage.animClipOverride ? (input.comboEntryMode ?? (keepSameClip || autoChainOffset > 0 ? 'chained' : 'from_stance')) : null
  return startOffset
}

function applyStageDashAndVortex(
  player: PlayerActorState, stage: SkillStageDeliverySpec, delivery: ResolvedSkillDelivery<WorldEnemyActor>,
  worldSlice: WorldSlice, timedStatuses: WorldTimedStatusSystem, enemies: readonly WorldEnemyActor[], zonePxPerMeter?: number, timingScale = 1,
): void {
  if (delivery.dashDestination) {
    player.position.x = delivery.dashDestination.x; player.position.y = delivery.dashDestination.y
    player.facing = angleToWorldDirection(delivery.aimAngleRad)
    worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }; worldSlice.facing = player.facing
  }
  if (stage.vortexPullSpec) {
    const sc = Math.max(0.6, Math.min(2.0, Number.isFinite(timingScale) ? timingScale : 1))
    const raw = stage.vortexPullSpec
    const scaledSpec = sc === 1
      ? raw
      : { ...raw, durationSec: raw.durationSec / sc, ...(raw.pullSpeedPxPerSec !== undefined ? { pullSpeedPxPerSec: raw.pullSpeedPxPerSec * sc } : {}) }
    const center = raw.anchorMode === 'impact_point' ? delivery.impactGroundPoint : player.position
    if (raw.anchorMode === 'impact_point') player.lastVortexImpactPoint = { x: center.x, y: center.y }
    timedStatuses.startVortexPull({ spec: scaledSpec, center, enemies, zonePxPerMeter })
  }
  if (stage.repeatHitSpec?.lockImpactPoint && stage.vortexPullSpec?.anchorMode !== 'impact_point') {
    player.lastVortexImpactPoint = { x: delivery.impactGroundPoint.x, y: delivery.impactGroundPoint.y }
  }
}

function shouldCommitPreContactStrike(
  player: PlayerActorState, skill: CombatSkillDef, stage: SkillStageDeliverySpec,
  delivery: ResolvedSkillDelivery<WorldEnemyActor>, hasActiveCombatEnemies: boolean, zonePxPerMeter?: number,
): boolean {
  if (stage.uninterruptibleAnim) return false
  if (delivery.hitTargets.length > 0 || stage.targetingMode === 'projectile' || stage.targetingMode === 'ground_zone' || stage.targetingMode === 'dash_strike') return true
  const primary = delivery.primaryTarget
  if (!primary || primary.actorState === 'dead' || !primary.combatEntity.alive) return hasActiveCombatEnemies
  const reachPx46 = Math.max(skill.engageRangePx, delivery.effectiveAoeRadiusPx) + primary.bodyRadiusPx + player.bodyRadiusPx + 24
  return isPointWithinWorldCirclePx46(player.position, primary.position, reachPx46, zonePxPerMeter) || hasActiveCombatEnemies
}

function dispatchStageContactOrDefer(input: {
  readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly effectiveAimPoint: WorldPoint | null; readonly castGroupId: string; readonly startOffset: number; readonly castOriginPos: WorldPoint
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem; readonly hitResolver: WorldCombatHitResolver
  readonly baguaTracker?: WorldBaguaAndYinYangTracker; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio?: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly hasActiveCombatEnemies?: boolean; readonly animTimeScale?: number; readonly isAutoCast?: boolean
  readonly preCastMpRatio?: number
  readonly pushPendingStage?: (item: PendingMultiHitStage) => void
}): void {
  const { delivery, skill, stage, effectiveAimPoint, castGroupId, startOffset, castOriginPos, player, enemies, collisionWorld, projectiles, groundZones, hitResolver, baguaTracker, playerSlice, worldSlice, nowMs, nextSeq, pushVfx, pushAudio } = input
  const dashOriginPatch = delivery.dashDestination && !stage.dashStopBeforeTarget ? { dashOrigin: castOriginPos } : {}
  const contactDelaySec = resolveStageContactDelaySec(stage, startOffset, skill.slotId === 'auto' ? (input.animTimeScale ?? 1) : 1)
  if (contactDelaySec > 1e-4 && input.pushPendingStage) {
    const canCommit = !input.isAutoCast && !player.isMoving && !stage.continuousMobileLoop
    if (canCommit && shouldCommitPreContactStrike(player, skill, stage, delivery, Boolean(input.hasActiveCombatEnemies), collisionWorld.getZonePxPerMeter())) {
      player.attackCommitRemainingSec = Math.max(player.attackCommitRemainingSec, Math.min(0.48, contactDelaySec + 0.016))
    }
    input.pushPendingStage(buildDeferredContactStageItem({
      delivery, skill, stage, effectiveAimPoint, castGroupId, castOriginPos, contactDelaySec,
      isAutoCast: input.isAutoCast, preCastMpRatio: input.preCastMpRatio, dashOriginPatch,
    }))
    return
  }
  applyResolvedStageContact({
    delivery, skill, stage, castGroupId, player, enemies, collisionWorld, projectiles, groundZones, hitResolver, playerSlice, worldSlice, nowMs, nextSeq, pushVfx, pushAudio,
    preCastMpRatio: input.preCastMpRatio,
    ...dashOriginPatch,
    onStageContactResolved: (ev) => handleStageContactDeclarativeHooks({ baguaTracker, stage: ev.stage, castGroupId: ev.castGroupId, player, enemies, nowMs }),
  })
}

function maybeApplyStageMeleeStandoff(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly lockedTarget: WorldEnemyActor | null; readonly skill: CombatSkillDef; readonly comboEntryMode?: 'chained' | 'from_stance'
  readonly collisionWorld: WorldCollisionWorld; readonly worldSlice: WorldSlice; readonly zonePxPerMeter: number
}): void {
  const lt = input.lockedTarget
  const standoffTarget =
    lt && lt.actorState !== 'dead' && lt.combatEntity.alive
      ? lt
      : findNearestEnemyWithinMeleeGapClose(input.player.position, input.enemies, input.skill, input.zonePxPerMeter)
  applyMeleeContactStandoffAssist({
    player: input.player, target: standoffTarget, skill: input.skill, comboEntryMode: input.comboEntryMode,
    collisionWorld: input.collisionWorld, worldSlice: input.worldSlice, pxPerMeter: input.zonePxPerMeter,
  })
}

function emitStageWindupAndPrimaryVfx(input: {
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly delivery: ResolvedSkillDelivery<WorldEnemyActor>
  readonly castOriginPos: WorldPoint; readonly startOffset: number; readonly effScale: number
  readonly aerialPadHeightM: number | null; readonly nowMs: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
}): void {
  const { skill, stage, delivery, castOriginPos, startOffset, effScale, nextSeq, pushVfx, pushAudio, nowMs } = input
  if (stage.windupVfx3d) {
    const wSeq = nextSeq()
    const contactDelayMs = Math.max(220, Math.round(resolveStageContactDelaySec(stage, startOffset, effScale) * 1000))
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
  const baseSkillVfx = buildSkillVfxEvent({ id: `vfx_skill_${vfxSeq}`, seq: vfxSeq, skill, delivery, casterPos: castOriginPos })
  pushVfx(input.aerialPadHeightM !== null ? { ...baseSkillVfx, amount: Number(input.aerialPadHeightM.toFixed(3)) } : baseSkillVfx)
  const audioId = stage.vfx.audioId ?? skill.audioId
  if (audioId) pushAudio(audioId, 'combat', 'play_sfx', nowMs, delivery.impactGroundPoint)
}

export function executeWorldSkillStage(input: {
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly overrideLockedTarget?: WorldEnemyActor | null
  readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec; readonly aimPoint: WorldPoint | null; readonly castGroupId: string
  readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver
  readonly projectiles: WorldProjectileSystem; readonly groundZones: WorldGroundZoneSystem; readonly timedStatuses: WorldTimedStatusSystem
  readonly baguaTracker?: WorldBaguaAndYinYangTracker; readonly pxPerMeter?: number; readonly hasActiveCombatEnemies?: boolean; readonly isAutoCast?: boolean
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly equippedWeaponType?: WeaponQualificationKey
  readonly comboAnimStartOffsetSec?: number; readonly comboEntryMode?: 'chained' | 'from_stance'; readonly attackPoseDurationOverrideSec?: number; readonly animTimeScale?: number; readonly preCastMpRatio?: number
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, category: AudioTriggerEvent['category'], action: AudioTriggerEvent['action'], timestampMs: number, worldPoint?: WorldPoint) => void
  readonly pushPendingStage?: (item: PendingMultiHitStage) => void
}): WorldEnemyActor | null {
  const { player, enemies, selectedTargetId, skill, stage, aimPoint, castGroupId, collisionWorld, hitPipeline, projectiles, timedStatuses, baguaTracker, worldSlice, nowMs, nextSeq, pushVfx, pushAudio } = input
  if (!input.isAutoCast && !stage.channelSpec && !stage.continuousMobileLoop) player.autoWalkTarget = null
  applyStageSelfBuffsAndIFrames({ skill, stage, player, vitals: hitPipeline.vitals, timedStatuses, equippedWeaponType: input.equippedWeaponType })
  baguaTracker?.applyStageMpWardAndTaunt(stage, player.position, enemies, nowMs, false)
  const zonePxPerMeter = input.pxPerMeter ?? collisionWorld.getZonePxPerMeter()
  const lockedTarget = input.overrideLockedTarget ?? enemies.find((e) => e.id === selectedTargetId) ?? null
  if (!input.isAutoCast && !player.isMoving) {
    maybeApplyStageMeleeStandoff({ player, enemies, lockedTarget, skill, comboEntryMode: input.comboEntryMode, collisionWorld, worldSlice, zonePxPerMeter })
  }
  const castOriginPos = { x: player.position.x, y: player.position.y }
  const behindTarget = tryApplyDashBehindTarget({ player, skill, stage, lockedTarget, enemies, collisionWorld, worldSlice })
  const effectiveAimPoint = behindTarget ? { x: behindTarget.position.x, y: behindTarget.position.y } : aimPoint
  const timingScale = skill.slotId === 'auto' ? (input.animTimeScale ?? 1) : 1
  const effScale = stage.animTimeScaleOverride ?? timingScale
  const delivery = resolveSkillStageDelivery({ skill, stage, caster: player, lockedTarget: behindTarget ?? lockedTarget, enemies, collisionWorld, aimPoint: effectiveAimPoint, animTimeScale: timingScale })
  applyStageDashAndVortex(player, stage, delivery, worldSlice, timedStatuses, enemies, zonePxPerMeter, timingScale)
  const startOffset = applyStagePoseAndAnimState({
    player, skill, stage, animDurationMs: delivery.timing.animDurationMs, aimAngleRad: delivery.aimAngleRad, animTimeScale: effScale,
    comboAnimStartOffsetSec: input.comboAnimStartOffsetSec, comboEntryMode: input.comboEntryMode, attackPoseDurationOverrideSec: input.attackPoseDurationOverrideSec,
  })
  const aerialLaunch = skill.aerialStepSpec ? launchAerialCloudStep({ player, spec: skill.aerialStepSpec }) : null
  baguaTracker?.schedulePreContactVisual(skill, stage, startOffset, delivery.primaryTarget?.id ?? null, delivery.impactGroundPoint, delivery.aimAngleRad, delivery.effectiveAoeRadiusPx)
  emitStageWindupAndPrimaryVfx({ skill, stage, delivery, castOriginPos, startOffset, effScale, aerialPadHeightM: aerialLaunch ? aerialLaunch.padHeightM : null, nowMs, nextSeq, pushVfx, pushAudio })

  const faceTarget = behindTarget ?? delivery.primaryTarget
  const returnPt = faceTarget ? { x: faceTarget.position.x, y: faceTarget.position.y } : { ...delivery.impactGroundPoint }
  armStageReturnAndImmediateSecondary({ skill, stage, castGroupId, aimAngleRad: delivery.aimAngleRad, player, projectiles, zonePxPerMeter: collisionWorld.getZonePxPerMeter(), returnFaceTargetId: faceTarget?.id, returnFacePoint: returnPt, nextSeq, pushVfx, pushAudio, nowMs })
  if (!stage.channelSpec) dispatchStageContactOrDefer({ ...input, delivery, effectiveAimPoint, startOffset, castOriginPos })
  return delivery.hitTargets[0] ?? delivery.primaryTarget
}
