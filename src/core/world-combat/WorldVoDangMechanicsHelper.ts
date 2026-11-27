// Stateless execution helpers for declarative 3D combat mechanics: extended parry counter stances,
// MP-scaled multi-stage finger-sword barrages, uncontrollable 8-station Bagua flurries,
// taunted dummy counter-strikes, and passive DoT rings (< 300 LOC, cognitive <= 25).

import { resolveEffectiveCooldownSec } from '../combat/CombatTiming'
import type { CombatHitPipeline } from '../combat/CombatHitPipeline'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatSkillDef, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { buildDeclarativeBurstVfx, computeFloatingSwordCount, type WorldBaguaAndYinYangTracker } from './WorldBaguaAndYinYangTracker'
import { buildCalloutVfxEvent, buildParryClashVfxEvent } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { MutableActionPlayer, WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { consumePlayerSkillCharge } from './WorldDirectionalVitalTracker'
import { angleToWorldDirection } from './WorldNavSteering'
import { resolveDashBehindTargetPlacement } from './WorldSkillDeliverySystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface VoDangStepContext {
  readonly dtSeconds: number; readonly tracker: WorldBaguaAndYinYangTracker; readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]; readonly selectedTargetId: string | null
  readonly collisionWorld: WorldCollisionWorld; readonly hitPipeline: CombatHitPipeline
  readonly hitResolver: WorldCombatHitResolver; readonly timedStatuses: WorldTimedStatusSystem
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly random?: () => number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly executeChainedStage: (skill: CombatSkillDef, stage: SkillStageDeliverySpec, aimPoint: WorldPoint | null, castGroupId: string, startOffsetSec: number) => void
  readonly onTauntedDummyStrike: (dummy: WorldEnemyActor) => void
}

export function tryApplyDashBehindTarget(input: {
  readonly player: PlayerActorState; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
  readonly lockedTarget: WorldEnemyActor | null; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld; readonly worldSlice: WorldSlice
}): WorldEnemyActor | null {
  const offsetPx = input.stage.dashBehindTargetOffsetPx
  if (offsetPx === undefined) return null
  const { player, skill, lockedTarget, enemies, collisionWorld, worldSlice } = input
  const liveLocked = lockedTarget && lockedTarget.actorState !== 'dead' && lockedTarget.combatEntity.alive ? lockedTarget : null
  const target =
    liveLocked ??
    enemies.find((e) => e.actorState !== 'dead' && e.combatEntity.alive && Math.hypot(e.position.x - player.position.x, e.position.y - player.position.y) <= skill.engageRangePx + e.bodyRadiusPx + player.bodyRadiusPx) ??
    null
  if (!target) return null
  player.castOriginAnchor = { x: player.position.x, y: player.position.y }
  const placed = resolveDashBehindTargetPlacement({ caster: player, target, offsetPx, collisionWorld })
  player.position.x = placed.destination.x; player.position.y = placed.destination.y
  player.aimAngleRad = placed.behindAimAngleRad; player.facing = angleToWorldDirection(placed.behindAimAngleRad)
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }; worldSlice.facing = player.facing
  return target
}

export function handleVoDangLandedSkillHit(input: {
  readonly tracker: WorldBaguaAndYinYangTracker; readonly playerActor: PlayerActorState | null
  readonly player: { readonly id: string; readonly position: WorldPoint; readonly combatEntity: PlayerActorState['combatEntity'] }
  readonly target: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]; readonly skill: CombatSkillDef
  readonly triggersCounterMark: boolean; readonly collisionWorld: WorldCollisionWorld
  readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver; readonly timedStatuses: WorldTimedStatusSystem
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly random?: () => number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const { tracker, playerActor, player, target, allEnemies, skill, collisionWorld, hitPipeline, hitResolver, timedStatuses, playerSlice, worldSlice, nowMs, random, nextSeq, pushVfx } = input
  if (input.triggersCounterMark && target.combatEntity.alive) {
    tracker.applyYinYangCounterMark({
      player, target, hitPipeline, minTargetHp: timedStatuses.getCasterNonLethalFloorHp(player.id),
      random, nextSeq, pushVfx,
      onCheckTargetDefeated: (deadTgt) => hitResolver.settleEnemyDefeatIfDead(player.id, deadTgt, allEnemies, playerSlice, worldSlice, nowMs, skill.element, skill.weaponQualification),
    })
  }
  tracker.advanceTargetBaguaOnHit({
    target, player, enemies: allEnemies, collisionWorld, hitPipeline, nextSeq, pushVfx,
    onGrandSwordHitEnemy: (aoeTarget, passiveSkill, payoffMult, breakDmg, hitGroupId) => {
      if (!playerActor) return
      hitResolver.resolvePlayerHitOnTarget({
        player: playerActor, target: aoeTarget, allEnemies, skill: passiveSkill,
        hitPowerOverride: payoffMult, breakDamageOverride: breakDmg, isPassivePayoffHit: true,
        hitGroupId, playerSlice, worldSlice, nowMs,
      })
    },
  })
}

function executeBaguaStationStrike(input: {
  readonly tracker: WorldBaguaAndYinYangTracker; readonly stationIndex: number; readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld
  readonly hitResolver: WorldCombatHitResolver
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
}): void {
  const barrage = input.tracker.activeBaguaBarrage
  if (!barrage || !input.player.combatEntity.alive) return
  const { spec, skill } = barrage
  const findLiveTarget = (): WorldEnemyActor | null =>
    input.enemies.find((e) => e.id === barrage.targetId && e.actorState !== 'dead' && e.combatEntity.alive) ??
    input.enemies.find((e) => e.actorState !== 'dead' && e.combatEntity.alive && Math.hypot(e.position.x - barrage.lastTargetPos.x, e.position.y - barrage.lastTargetPos.y) <= spec.orbitRadiusPx * 2.4) ?? null
  const primary = findLiveTarget()
  if (primary) { barrage.targetId = primary.id; barrage.lastTargetPos = { ...primary.position } }
  const theta = input.stationIndex * (Math.PI / 4)
  const desired = { x: barrage.lastTargetPos.x + Math.cos(theta) * spec.orbitRadiusPx, y: barrage.lastTargetPos.y + Math.sin(theta) * spec.orbitRadiusPx }
  const dest = !input.collisionWorld.isPointBlocked(desired.x, desired.y, input.player.bodyRadiusPx)
    ? desired : input.collisionWorld.clampWalkableStep(barrage.lastTargetPos, desired, input.player.bodyRadiusPx)
  input.player.position.x = dest.x; input.player.position.y = dest.y; input.worldSlice.position = { x: Math.round(dest.x), y: Math.round(dest.y) }
  const inwardAim = Math.atan2(barrage.lastTargetPos.y - dest.y, barrage.lastTargetPos.x - dest.x)
  input.player.aimAngleRad = inwardAim; input.player.facing = angleToWorldDirection(inwardAim); input.worldSlice.facing = input.player.facing
  input.player.activeAnimClip = spec.stationAnimClip; input.player.activeAnimSeq += 1; input.player.activeAnimStartOffsetSec = 0; input.player.comboEntryMode = 'from_stance'
  input.pushVfx(buildDeclarativeBurstVfx({ seq: input.nextSeq(), burstKind: spec.stationBlinkBurstKind, x: barrage.lastTargetPos.x, y: barrage.lastTargetPos.y, fromX: dest.x, fromY: dest.y, rotationRad: inwardAim, radiusPx: spec.orbitRadiusPx, element: skill.element, textureSlot: 'tex_tho_bagua_array' }))

  const rawExtra = Math.floor((input.player.combatEntity.maxHp + input.player.combatEntity.maxMp) / Math.max(1, spec.vitalPoolPerExtraHit))
  const hits = Math.max(spec.minHitsPerStation, Math.min(spec.maxHitsPerStation, spec.minHitsPerStation + rawExtra))
  const flatBonus = Math.round(input.player.combatEntity.maxHp * spec.perHitMaxHpBonusRatio + input.player.combatEntity.maxMp * spec.perHitMaxMpBonusRatio)
  const stationSkill: CombatSkillDef = { ...skill, flatBonusDamage: (skill.flatBonusDamage ?? 0) + flatBonus }
  for (let h = 0; h < hits; h += 1) {
    const tgt = findLiveTarget()
    if (!tgt) break
    input.hitResolver.resolvePlayerHitOnTarget({
      player: input.player, target: tgt, allEnemies: input.enemies, skill: stationSkill, stage: skill.stages[0],
      hitPowerOverride: spec.perHitPowerRatio, allowSealApplication: h === 0, triggersCounterMark: spec.triggersCounterMarkPassive, aimAngleRad: inwardAim,
      hitGroupId: `hg_bagua_${input.stationIndex}_${h}_${input.nextSeq()}`, playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs: input.nowMs,
    })
  }
}

export function tryExecuteDeclarativeSpecialCast(input: {
  readonly tracker: WorldBaguaAndYinYangTracker; readonly slotId: SkillSlotId; readonly skill: CombatSkillDef
  readonly effectiveMpCost: number; readonly primaryTarget: WorldEnemyActor | null; readonly aimPoint: WorldPoint | null
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld
  readonly hitPipeline: CombatHitPipeline; readonly hitResolver: WorldCombatHitResolver; readonly timedStatuses: WorldTimedStatusSystem
  readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number; readonly random?: () => number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly executeStage: (stage: SkillStageDeliverySpec, castGroupId: string, startOffsetSec: number, entryMode: 'chained' | 'from_stance', poseDurSec: number) => WorldEnemyActor | null
}): { readonly handled: boolean; readonly started: boolean; readonly castGroupId?: string; readonly hitTarget?: WorldEnemyActor | null } {
  const { tracker, slotId, skill, player } = input
  const cdr = player.combatEntity.stats.cooldownReductionPercent
  if (skill.extendedParryCounterSpec) {
    tracker.clearBarrageIfIdle()
    const spec = skill.extendedParryCounterSpec
    player.isResting = false; consumePlayerSkillCharge(player, slotId); input.hitPipeline.vitals.spendMp(player.combatEntity, input.effectiveMpCost, player.id)
    const refPt = input.primaryTarget?.position ?? input.aimPoint
    if (refPt) { player.aimAngleRad = Math.atan2(refPt.y - player.position.y, refPt.x - player.position.x); player.facing = angleToWorldDirection(player.aimAngleRad); input.worldSlice.facing = player.facing }
    player.parryWindowRemainingSec = spec.totalWindowSec; player.parryElapsedSec = 0
    player.activeAnimClip = spec.parryAnimClip; player.activeAnimSeq += 1; player.activeAnimStartOffsetSec = 0; player.comboEntryMode = 'from_stance'; player.attackPoseRemainingSec = spec.totalWindowSec
    player.cooldownBySlot.set(slotId, resolveEffectiveCooldownSec(skill.cooldownSec > 0 ? skill.cooldownSec : 1.35, cdr))
    tracker.activeExtendedParry = { skill, spec }
    input.pushVfx(buildDeclarativeBurstVfx({ seq: input.nextSeq(), burstKind: 'vd_quyen_parry_stance', x: player.position.x, y: player.position.y, fromX: player.position.x, fromY: player.position.y, rotationRad: player.aimAngleRad, radiusPx: 72, element: skill.element }))
    if (skill.audioId) input.pushAudio(skill.audioId, 'combat', 'play_sfx', input.nowMs, player.position)
    return { handled: true, started: true, castGroupId: `cg_${skill.skillId}_${input.nextSeq()}`, hitTarget: input.primaryTarget }
  }
  if (skill.uncontrollableBaguaBarrageSpec) {
    if (!input.primaryTarget) return { handled: true, started: false }
    tracker.clearBarrageIfIdle()
    const spec = skill.uncontrollableBaguaBarrageSpec
    player.isResting = false; consumePlayerSkillCharge(player, slotId); input.hitPipeline.vitals.spendMp(player.combatEntity, input.effectiveMpCost, player.id)
    player.cooldownBySlot.set(slotId, resolveEffectiveCooldownSec(skill.cooldownSec, cdr))
    const totalDur = spec.stationCount * spec.stationIntervalSec + 0.25
    player.uninterruptibleAnimRemainingSec = totalDur; player.attackPoseRemainingSec = totalDur; player.iFrameRemainingSec = Math.max(player.iFrameRemainingSec, totalDur)
    player.moveDirX = 0; player.moveDirY = 0; player.moveTargetPoint = null; player.isMoving = false
    tracker.activeBaguaBarrage = { skill, spec, targetId: input.primaryTarget.id, lastTargetPos: { ...input.primaryTarget.position }, returnAnchor: { ...player.position }, nextStationIndex: 1, stepTimerSec: spec.stationIntervalSec }
    input.pushVfx(buildDeclarativeBurstVfx({ seq: input.nextSeq(), burstKind: spec.baguaOpenBurstKind, x: input.primaryTarget.position.x, y: input.primaryTarget.position.y, fromX: player.position.x, fromY: player.position.y, rotationRad: player.aimAngleRad, radiusPx: spec.orbitRadiusPx + 36, element: skill.element, textureSlot: 'tex_tho_bagua_array', worldScale: 1.75 }))
    executeBaguaStationStrike({ ...input, stationIndex: 0 })
    return { handled: true, started: true, castGroupId: `cg_${skill.skillId}_${input.nextSeq()}`, hitTarget: input.primaryTarget }
  }
  if (skill.mpScaledMultiStageSpec) {
    const mSpec = skill.mpScaledMultiStageSpec
    player.isResting = false; consumePlayerSkillCharge(player, slotId); input.hitPipeline.vitals.spendMp(player.combatEntity, input.effectiveMpCost, player.id)
    const count = Math.min(skill.stages.length, computeFloatingSwordCount(player.combatEntity.currentMp, mSpec))
    const st0 = skill.stages[0]!; const fps0 = Math.max(1, st0.animFps)
    let delayAccum = (st0.chainFollowThroughFrame ?? st0.animFrames) / fps0
    const castGroupId = `cg_${skill.skillId}_${input.nextSeq()}`
    tracker.startBarrageSwordOverride(count, castGroupId)
    for (let k = 1; k < count; k += 1) {
      const stk = skill.stages[k]!; const fpsK = Math.max(1, stk.animFps)
      tracker.pendingMpScaledStages.push({ remainingSec: delayAccum, skill, stage: stk, aimPoint: input.aimPoint ? { ...input.aimPoint } : null, castGroupId, mpCost: mSpec.mpCostPerExtraStage })
      delayAccum += Math.max(0.12, ((stk.chainFollowThroughFrame ?? stk.animFrames) - (stk.chainStartFrame ?? 0)) / fpsK)
    }
    const lastSt = skill.stages[count - 1]!
    const lastRem = (lastSt.animFrames - (count > 1 ? (lastSt.chainStartFrame ?? 0) : 0)) / Math.max(1, lastSt.animFps)
    const totalCd = (count === 1 ? st0.animFrames / fps0 : delayAccum + Math.max(0.1, lastRem - 0.12)) + (skill.comboCycleCooldownSec ?? 0)
    player.cooldownBySlot.set(slotId, Number(totalCd.toFixed(4)))
    return { handled: true, started: true, castGroupId, hitTarget: input.executeStage(st0, castGroupId, 0, 'from_stance', st0.animFrames / fps0) }
  }
  return { handled: false, started: false }
}

export function resolveExtendedParryStrike(input: {
  readonly tracker: WorldBaguaAndYinYangTracker; readonly enemy: WorldEnemyActor
  readonly player: MutableActionPlayer; readonly worldSlice: WorldSlice
  readonly nowMs: number; readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly executeCounterStage: (counterSkill: CombatSkillDef, counterStage: SkillStageDeliverySpec, target: WorldEnemyActor) => void
}): { readonly parried: boolean; readonly isPerfect: boolean; readonly fullyNegated: boolean; readonly damageMultiplier: number; readonly executeCounter: () => void } | null {
  const active = input.tracker.activeExtendedParry
  if (!active || (input.player.parryWindowRemainingSec ?? 0) <= 0) return null
  const { skill, spec } = active
  const isPerfect = (input.player.parryElapsedSec ?? 0) <= spec.perfectWindowSec + 1e-6
  input.player.parryWindowRemainingSec = 0; input.player.parryElapsedSec = 0; input.tracker.activeExtendedParry = null
  const counterAim = Math.atan2(input.enemy.position.y - input.player.position.y, input.enemy.position.x - input.player.position.x)
  const mutPlayer = input.player as PlayerActorState
  mutPlayer.aimAngleRad = counterAim; mutPlayer.facing = angleToWorldDirection(counterAim); input.worldSlice.facing = mutPlayer.facing
  input.pushVfx(buildParryClashVfxEvent(input.nextSeq(), input.player.position, counterAim))
  input.pushVfx(buildCalloutVfxEvent({ seq: input.nextSeq(), burstKind: isPerfect ? 'perfect_parry' : 'parry', labelText: isPerfect ? 'Tuyệt Hóa Kình!' : 'Hóa Kình!', position: input.player.position, element: 'earth' }))
  input.pushAudio('q_blade_voice', 'combat', 'play_sfx', input.nowMs, input.player.position)

  const executeCounter = (): void => {
    if (!input.player.combatEntity.alive) return
    const counterStage = isPerfect ? spec.perfectCounterStage : spec.normalCounterStage
    const bonusRatio = isPerfect ? spec.perfectCurrentHpBonusRatio : spec.normalCurrentHpBonusRatio
    const counterSkill: CombatSkillDef = { ...skill, flatBonusDamage: (skill.flatBonusDamage ?? 0) + Math.round(input.player.combatEntity.currentHp * bonusRatio) }
    input.executeCounterStage(counterSkill, counterStage, input.enemy)
  }
  return { parried: true, isPerfect, fullyNegated: isPerfect, damageMultiplier: isPerfect ? 0 : 0.2, executeCounter }
}

function stepPendingQueuesAndBarrage(ctx: VoDangStepContext): void {
  const { dtSeconds, tracker, player, enemies, collisionWorld, hitPipeline, worldSlice } = ctx
  if (tracker.pendingPreContactVisuals.length > 0) {
    tracker.pendingPreContactVisuals = tracker.pendingPreContactVisuals.filter((vis) => {
      vis.remainingSec -= dtSeconds
      if (vis.remainingSec > 1e-6) return true
      const pt = (vis.targetId ? enemies.find((e) => e.id === vis.targetId && e.actorState !== 'dead' && e.combatEntity.alive)?.position : null) ?? vis.fallbackPos
      ctx.pushVfx(buildDeclarativeBurstVfx({ seq: ctx.nextSeq(), burstKind: vis.presetId, x: pt.x, y: pt.y, fromX: player.position.x, fromY: player.position.y, rotationRad: vis.aimAngleRad, radiusPx: vis.radiusPx, element: vis.element, worldScale: vis.worldScale }))
      return false
    })
  }
  if (tracker.pendingMpScaledStages.length > 0) {
    tracker.pendingMpScaledStages = tracker.pendingMpScaledStages.filter((item) => {
      item.remainingSec -= dtSeconds
      if (item.remainingSec > 1e-6) return true
      if (item.mpCost > 0 && player.combatEntity.currentMp < item.mpCost) return false
      if (item.mpCost > 0) hitPipeline.vitals.spendMp(player.combatEntity, item.mpCost, player.id)
      ctx.executeChainedStage(item.skill, item.stage, item.aimPoint, item.castGroupId, Number(((item.stage.chainStartFrame ?? 0) / Math.max(1, item.stage.animFps)).toFixed(4)))
      return false
    })
  }
  const barrage = tracker.activeBaguaBarrage
  if (!barrage) return
  barrage.stepTimerSec -= dtSeconds
  while (tracker.activeBaguaBarrage && barrage.stepTimerSec <= 1e-6) {
    if (barrage.nextStationIndex < barrage.spec.stationCount) {
      const stIdx = barrage.nextStationIndex; barrage.nextStationIndex += 1; barrage.stepTimerSec += barrage.spec.stationIntervalSec
      executeBaguaStationStrike({ ...ctx, stationIndex: stIdx })
      continue
    }
    const safeRet = !collisionWorld.isPointBlocked(barrage.returnAnchor.x, barrage.returnAnchor.y, player.bodyRadiusPx) ? barrage.returnAnchor : collisionWorld.clampWalkableStep(player.position, barrage.returnAnchor, player.bodyRadiusPx)
    player.position.x = safeRet.x; player.position.y = safeRet.y; worldSlice.position = { x: Math.round(safeRet.x), y: Math.round(safeRet.y) }
    const endAim = Math.atan2(barrage.lastTargetPos.y - safeRet.y, barrage.lastTargetPos.x - safeRet.x)
    player.aimAngleRad = endAim; player.facing = angleToWorldDirection(endAim); worldSlice.facing = player.facing
    player.uninterruptibleAnimRemainingSec = 0; player.attackPoseRemainingSec = 0.18; player.iFrameRemainingSec = 0
    ctx.pushVfx(buildDeclarativeBurstVfx({ seq: ctx.nextSeq(), burstKind: barrage.spec.finisherBurstKind, x: barrage.lastTargetPos.x, y: barrage.lastTargetPos.y, fromX: safeRet.x, fromY: safeRet.y, rotationRad: endAim, radiusPx: barrage.spec.orbitRadiusPx + 54, element: barrage.skill.element, textureSlot: 'tex_tho_bagua_array', worldScale: 2.0 }))
    tracker.activeBaguaBarrage = null
  }
}

function stepTauntedDummyStrikes(ctx: VoDangStepContext): void {
  const { dtSeconds, tracker, enemies } = ctx
  for (const [enemyId, taunt] of tracker.tauntedEnemies.entries()) {
    taunt.remainingSec -= dtSeconds
    if (taunt.remainingSec <= 0) { tracker.tauntedEnemies.delete(enemyId); continue }
    const dummy = enemies.find((e) => e.id === enemyId && e.spawnSpec.isImmortalDummy && e.combatEntity.alive)
    if (!dummy) continue
    dummy.dummyOutOfCombatSec = 0
    if (taunt.dummyWindupElapsedSec > 0) {
      dummy.actorState = 'windup'; taunt.dummyWindupElapsedSec += dtSeconds
      if (taunt.dummyWindupElapsedSec >= 0.28) { taunt.dummyWindupElapsedSec = 0; taunt.dummyStrikeCooldownSec = 1.35; dummy.actorState = 'attack'; ctx.onTauntedDummyStrike(dummy) }
      continue
    }
    taunt.dummyStrikeCooldownSec -= dtSeconds
    if (taunt.dummyStrikeCooldownSec <= 0) { taunt.dummyWindupElapsedSec = 0.01; dummy.actorState = 'windup' }
  }
}

function isEnemyEligibleForDotRing(enemy: WorldEnemyActor, selectedTargetId: string | null, tracker: WorldBaguaAndYinYangTracker): boolean {
  if (enemy.actorState === 'chase' || enemy.actorState === 'windup' || enemy.actorState === 'attack') return true
  if (enemy.id === selectedTargetId || tracker.tauntedEnemies.has(enemy.id)) return true
  return Boolean(enemy.spawnSpec.isImmortalDummy && (enemy.dummyOutOfCombatSec ?? 99) < 3.5)
}

function stepPassiveDotRing(ctx: VoDangStepContext): void {
  const { dtSeconds, tracker, player, enemies, collisionWorld, hitPipeline, hitResolver, timedStatuses, playerSlice, worldSlice, nowMs } = ctx
  if (!tracker.activeDotAura || player.isResting) { tracker.dotAuraAccumSec = 0; return }
  const { skill: dotSkill, spec: dotSpec } = tracker.activeDotAura
  tracker.dotAuraAccumSec += dtSeconds
  while (tracker.dotAuraAccumSec >= dotSpec.tickIntervalSec) {
    tracker.dotAuraAccumSec -= dotSpec.tickIntervalSec
    const minHp = timedStatuses.getCasterNonLethalFloorHp(player.id); const hitGroupId = `hg_dot_ring_${ctx.nextSeq()}`
    for (const enemy of collisionWorld.queryActorsInCircle(player.position, dotSpec.radiusPx, enemies)) {
      if (!isEnemyEligibleForDotRing(enemy, ctx.selectedTargetId, tracker)) continue
      const out = hitPipeline.resolveActionHit(player.combatEntity, enemy.combatEntity, { hitGroupId, damageType: 'elemental', components: [{ kind: 'element', element: 'earth', ratio: 1 }], powerMultiplier: dotSpec.dpsMightRatio * dotSpec.tickIntervalSec, hitResolutionMode: 'aoe_guaranteed', spatialHitConfirmed: true, minTargetHp: minHp })
      enemy.dummyOutOfCombatSec = 0
      if (out.hpDamage > 0) { const seq = ctx.nextSeq(); ctx.pushVfx({ id: `txt_ring_${seq}`, seq, kind: 'floating_text', burstKind: 'damage', vfxPackId: null, x: enemy.position.x, y: enemy.position.y - 24, rotationRad: 0, radiusPx: 0, worldScale: 0.9, anchorPlane: 'body_25d', verticalOffsetPx: -24, element: 'earth', amount: out.hpDamage, labelText: `${out.hpDamage}`, delayMs: 0, ttlMs: 520 }) }
      hitResolver.settleEnemyDefeatIfDead(player.id, enemy, enemies, playerSlice, worldSlice, nowMs, dotSkill.element, dotSkill.weaponQualification)
    }
  }
}

export function stepVoDangRuntimeMechanics(ctx: VoDangStepContext): void {
  ctx.tracker.syncExtendedParryWindow(ctx.player.parryWindowRemainingSec)
  if (ctx.tracker.activeMpDrBuff) {
    ctx.tracker.activeMpDrBuff.remainingSec -= ctx.dtSeconds
    if (ctx.tracker.activeMpDrBuff.remainingSec <= 0) ctx.tracker.activeMpDrBuff = null
  }
  if (!ctx.player.combatEntity.alive) { ctx.tracker.cancelActiveMotion(ctx.player); return }
  stepPendingQueuesAndBarrage(ctx)
  stepTauntedDummyStrikes(ctx)
  stepPassiveDotRing(ctx)
}
