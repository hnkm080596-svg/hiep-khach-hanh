// Combat enemy hook helpers keeping WorldCombatRuntime & WorldCombatHitResolver strictly < 700 LOC:
// - Mixed-map safe region evaluation via safeZoneBounds (with graceful isSafeZone fallback)
// - Full Enemy AI hook delegation (hostile projectiles, Gold/Red telegraphs, skills, Boss Phase 2, doc_vu aura)
// - Gold/Red telegraph [Q] Parry interaction, phan_chan melee reflect via EntityVitalsSystem, and raw material drops.

import { isPositionInSafeRegion, ZONE_SAFE_REGION_SPECS } from '../../data/world/safeZoneBounds'
import type { CombatHitRequest } from '../combat/CombatHitPipeline'
import { resolveMeterSpaceFacingRelation, type AttackFacingRelation } from '../combat/assembledCombatAdapter'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { rollEnemyRawMaterialDrops } from '../combat/EnemyStatsV3'
import { UNARMED_NATURAL_ARMOR_PIERCE_BONUS } from '../equipment/UnarmedMastery'
import type { AudioTriggerEvent } from '../contracts/audio'
import type { CombatHitOutcome, CombatSkillDef, ElementOrPhysical, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { ZoneId } from '../foundation/ids'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldZoneDef } from '../world/WorldMapContract'
import type { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import {
  BOSS_PHASE2_SHOCKWAVE_RADIUS_PX, createEnemyCombatAiState, evaluateLiveEnemyAuraModifiers,
  type BossPhase2ShockwaveEvent, type BossPhaseTransitionEvent, type EnemyAuraPulseEvent,
  type EnemyCombatAiState, type EnemyFireProjectileEvent, type EnemySkillHitEvent,
  type EnemyTelegraphEmitEvent, type EnemyTelegraphKind,
} from './EnemySkillAndPhaseAi'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  isPointWithinWorldCirclePx46, isPointWithinWorldConePx46, isPointWithinWorldCorridorPx46,
  resolveThrustLineHalfWidthM, worldGroundDistancePx46,
} from './spatial/worldCombatMeters'
import type { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import { buildCalloutVfxEvent, COMBAT_BREAK_TUNING_CONFIG, resolveHitResolutionMode, WINDUP_COUNTER_DAMAGE_MULT } from './WorldCombatActionRules'
import { applyHazardDamageWithXinfaResists, mapElementToPianxiangV34, triggerXinfaPlayerDamagedWorldEffects } from './WorldXinfaPassiveHelper'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import type { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import type { MutableActionPlayer } from './WorldCombatSnapshot'
import { buildThreatFromEnemySkillEvent, type IncomingThreatGeometry } from './WorldLangBaCuuCungSolver'
import { isPlayerImmuneToGroundHazard } from './WorldTheVanAerialHelper'
import type { ActiveWorldProjectile, WorldProjectileSystem } from './WorldProjectileSystem'
import type { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

export interface HostileGroundZoneSpawnEvent {
  readonly enemyId: string; readonly templateId: string; readonly skillId: string
  readonly origin: WorldPoint; readonly radiusPx: number; readonly durationSec: number
  readonly tickIntervalSec: number; readonly tickRawDamage: number; readonly element: ElementOrPhysical
}

export interface EnemyStrikeTriggerInput {
  readonly enemy: WorldEnemyActor; readonly allEnemies: readonly WorldEnemyActor[]
  readonly player: PlayerActorState; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice; readonly nowMs: number
  readonly telegraphKindOverride?: EnemyTelegraphKind | null; readonly parryBreakBonusOverride?: number
  readonly powerMultiplierOverride?: number; readonly sourceSkillIdOverride?: string; readonly elementOverride?: ElementOrPhysical
  readonly incomingThreatOverride?: IncomingThreatGeometry; readonly isGroundHazard?: boolean
}

export function resolvePlayerSafeRegion(zone: WorldZoneDef | null, playerPos: WorldPoint | null | undefined): boolean {
  if (!zone) return false
  if (Object.prototype.hasOwnProperty.call(ZONE_SAFE_REGION_SPECS, zone.id)) {
    const pos =
      playerPos && Number.isFinite(playerPos.x) && Number.isFinite(playerPos.y)
        ? playerPos
        : zone.safeSpawn
    return isPositionInSafeRegion(zone.id, pos)
  }
  return Boolean(zone.isSafeZone)
}

export function mergeMaterialDrops(target: Record<string, number>, incoming: Readonly<Record<string, number>>): void {
  for (const [matId, qty] of Object.entries(incoming)) {
    if (qty > 0) target[matId] = (target[matId] ?? 0) + qty
  }
}

function readOrBuildEnemyAiState(target: WorldEnemyActor): EnemyCombatAiState | null {
  if (target.aiState) return target.aiState
  if (!target.jx1Auras || target.jx1Auras.length === 0) return null
  return createEnemyCombatAiState({
    tier: target.spawnSpec.tier, templateId: target.spawnSpec.templateId,
    attackStyle: target.attackStyle ?? 'melee', jx1Auras: target.jx1Auras, element: target.spawnSpec.element,
  })
}

export function settlePlayerLethalTransition(input: {
  readonly wasAliveBefore: boolean
  readonly player: MutableActionPlayer
  readonly zoneId: ZoneId
  readonly nowMs: number
  readonly defeatTelemetry?: CombatDefeatTelemetry
  readonly tryTriggerLethalGuard?: (player: MutableActionPlayer) => boolean
  readonly pushAudio?: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly onPlayerDefeated?: () => void
}): boolean {
  const { wasAliveBefore, player, zoneId, nowMs } = input
  if (!wasAliveBefore || (player.combatEntity.alive && player.combatEntity.currentHp > 0)) return false
  input.tryTriggerLethalGuard?.(player)
  if (player.combatEntity.alive && player.combatEntity.currentHp > 0) return false
  input.pushAudio?.('collapse', 'combat', 'play_sfx', nowMs, player.position)
  input.defeatTelemetry?.buildDefeatReport({
    zoneId,
    playerMaxHp: player.combatEntity.maxHp,
    defeatedAtMs: nowMs,
  })
  input.onPlayerDefeated?.()
  return true
}

export function applyEnemyMeleeReflectIfActive(input: {
  readonly player: MutableActionPlayer; readonly target: WorldEnemyActor; readonly hpDamage: number
  readonly isMelee: boolean; readonly vitals: EntityVitalsSystem; readonly minPlayerHp: number
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio?: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly worldSlice?: WorldSlice; readonly defeatTelemetry?: CombatDefeatTelemetry
  readonly tryTriggerLethalGuard?: (player: MutableActionPlayer) => boolean
  readonly onPlayerDefeated?: (attacker: WorldEnemyActor) => void; readonly nowMs?: number
}): number {
  const { player, target, hpDamage, isMelee, vitals, minPlayerHp, nextSeq, pushVfx } = input
  if (!isMelee || hpDamage <= 0 || !player.combatEntity.alive || (player.iFrameRemainingSec ?? 0) > 0) return 0
  const aiState = readOrBuildEnemyAiState(target)
  if (!aiState) return 0
  const auraMods = evaluateLiveEnemyAuraModifiers(aiState, target.combatEntity.currentHp, target.combatEntity.maxHp)
  if (auraMods.meleeReflectPct <= 0) return 0
  const rawReflect = Math.max(1, Math.round(hpDamage * auraMods.meleeReflectPct))
  const effectiveFloor = Math.max(minPlayerHp, target.nonLethalMinHp === 1 ? 1 : 0)
  const absorbed = vitals.resolveLandedHitAbsorbAndDamage(player.combatEntity, {
    incomingDamage: rawReflect,
    manaShieldFraction: 0,
    reason: 'reflection',
    sourceId: target.id,
    minTargetHp: effectiveFloor,
  })
  const applied = absorbed.hpDamage
  const totalHit = absorbed.hpDamage + absorbed.wardAbsorbed + absorbed.externalWardAbsorbed + absorbed.earthArmorAbsorbed
  if (totalHit > 0) {
    player.hurtFlashRemainingMs = Math.max(player.hurtFlashRemainingMs, 110)
    const seq = nextSeq()
    pushVfx({
      id: `txt_reflect_${seq}`, seq, kind: 'floating_text', burstKind: 'damage', vfxPackId: null,
      x: player.position.x, y: player.position.y - 34, rotationRad: 0, radiusPx: 0, worldScale: 1,
      anchorPlane: 'body_25d', verticalOffsetPx: -34, element: 'metal', amount: totalHit,
      labelText: `Phản Chấn -${totalHit}`, delayMs: 0, ttlMs: 650,
    })
    const ts = input.nowMs ?? 0
    input.defeatTelemetry?.recordDamageTaken({
      sourceId: target.id, sourceSkillId: `${target.spawnSpec.templateId}:aura_phan_chan`,
      damageTaken: totalHit, isTelegraph: false, dodged: false, timestampMs: ts,
    })
    settlePlayerLethalTransition({
      wasAliveBefore: true, player, zoneId: input.worldSlice?.currentZoneId ?? 'unknown', nowMs: ts,
      defeatTelemetry: input.defeatTelemetry, tryTriggerLethalGuard: input.tryTriggerLethalGuard, pushAudio: input.pushAudio,
      onPlayerDefeated: () => input.onPlayerDefeated?.(target),
    })
  }
  return applied
}

export function rollAndEmitEnemyRawDrops(input: {
  readonly target: WorldEnemyActor; readonly fortuneYieldBonusRate: number
  readonly rng?: () => number; readonly onMaterialsDropped?: (drops: Readonly<Record<string, number>>) => void
}): Record<string, number> {
  if (input.target.spawnSpec.isImmortalDummy || !input.target.dropTable || input.target.dropTable.length === 0) return {}
  const drops = rollEnemyRawMaterialDrops({
    dropTable: input.target.dropTable, fortuneYieldBonusRate: input.fortuneYieldBonusRate, rng: input.rng,
  })
  if (Object.keys(drops).length > 0) input.onMaterialsDropped?.(drops)
  return drops
}

function isPlayerWithinEnemySkillHitbox(
  ev: EnemySkillHitEvent,
  playerPos: WorldPoint,
  playerBodyRadiusPx: number,
  zonePxPerMeter?: number,
): boolean {
  if (ev.shape === 'expanding_ring') {
    const dist = worldGroundDistancePx46(ev.origin, playerPos, zonePxPerMeter)
    const innerSafePx = Math.max(0, ev.innerRadiusPx ?? 0)
    return dist <= ev.radiusPx + playerBodyRadiusPx && dist >= innerSafePx
  }
  if (ev.shape === 'circle_aoe' || ev.shape === 'poison_ground_zone') {
    return isPointWithinWorldCirclePx46(ev.origin, playerPos, ev.radiusPx + playerBodyRadiusPx, zonePxPerMeter)
  }
  if (ev.shape === 'thrust_line') {
    return isPointWithinWorldCorridorPx46({
      origin: ev.origin,
      target: playerPos,
      aimAngleRad: ev.aimAngleRad,
      lengthPx46: ev.radiusPx,
      halfWidthM: resolveThrustLineHalfWidthM(ev.radiusPx, ev.arcAngleDeg ?? 42),
      bodyRadiusPx46: playerBodyRadiusPx,
      zonePxPerMeter,
    })
  }
  return isPointWithinWorldConePx46({
    origin: ev.origin,
    target: playerPos,
    aimAngleRad: ev.aimAngleRad,
    radiusPx46: ev.radiusPx,
    arcAngleDeg: ev.arcAngleDeg ?? 90,
    bodyRadiusPx46: playerBodyRadiusPx,
    fixedArcToleranceRad: 0.12,
    closeBodyRadiusPx46: Math.max(24, playerBodyRadiusPx + 10),
    zonePxPerMeter,
  }).hit
}

function buildGroundVfxEvent(input: {
  readonly prefix: string; readonly seq: number; readonly kind: 'telegraph' | 'skill_burst'; readonly burstKind: string
  readonly origin: WorldPoint; readonly rotationRad: number; readonly radiusPx: number
  readonly element: ElementOrPhysical; readonly ttlMs: number; readonly worldScale?: number
  readonly activeTelegraphKind?: EnemyTelegraphKind; readonly telegraphShape?: EnemyTelegraphEmitEvent['shape']
  readonly telegraphArcAngleDeg?: number; readonly telegraphInnerRadiusPx?: number; readonly telegraphDurationMs?: number
}): SkillVfxEvent {
  return {
    id: `${input.prefix}_${input.seq}`, seq: input.seq, kind: input.kind, burstKind: input.burstKind, vfxPackId: null,
    x: input.origin.x, y: input.origin.y, rotationRad: input.rotationRad, radiusPx: Math.max(16, input.radiusPx),
    worldScale: input.worldScale ?? 1, anchorPlane: 'ground_25d', verticalOffsetPx: 0,
    element: input.element, delayMs: 0, ttlMs: Math.max(160, input.ttlMs),
    ...(input.activeTelegraphKind ? { activeTelegraphKind: input.activeTelegraphKind } : {}),
    ...(input.telegraphShape ? { telegraphShape: input.telegraphShape } : {}),
    ...(input.telegraphArcAngleDeg !== undefined ? { telegraphArcAngleDeg: input.telegraphArcAngleDeg } : {}),
    ...(input.telegraphInnerRadiusPx !== undefined ? { telegraphInnerRadiusPx: input.telegraphInnerRadiusPx } : {}),
    ...(input.telegraphDurationMs !== undefined ? { telegraphDurationMs: input.telegraphDurationMs } : {}),
  }
}

export function applyEnemyHazardVitalsDamage(input: {
  readonly sourceId: string; readonly isTelegraph?: boolean; readonly player: PlayerActorState; readonly allEnemies?: readonly WorldEnemyActor[]; readonly worldSlice: WorldSlice
  readonly rawDamage: number; readonly reason: 'dot' | 'damage'; readonly sourceSkillId: string
  readonly element?: ElementOrPhysical; readonly isPoisonHazard?: boolean; readonly isPoisonImmune?: boolean
  readonly xinfaRuntime?: XinfaPassiveRuntimeV34; readonly activePassiveIds?: readonly string[]
  readonly vitals: EntityVitalsSystem; readonly timedStatuses: WorldTimedStatusSystem
  readonly defeatTelemetry?: CombatDefeatTelemetry; readonly tryTriggerLethalGuard?: (player: MutableActionPlayer) => boolean
  readonly nextSeq?: () => number; readonly pushVfx?: (ev: SkillVfxEvent) => void; readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onPlayerDefeated?: (attacker?: WorldEnemyActor) => void
  readonly pushAudio?: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly pxPerMeter?: number; readonly isGroundHazard?: boolean; readonly hazardThreat?: IncomingThreatGeometry
  readonly onTryAvoidIncomingThreat?: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
  readonly nowMs: number
}): number {
  const { sourceId, player, rawDamage, reason, sourceSkillId, vitals, timedStatuses, defeatTelemetry, nowMs } = input
  if (!player.combatEntity.alive || (player.iFrameRemainingSec ?? 0) > 0 || rawDamage <= 0) return 0
  if (input.isGroundHazard && isPlayerImmuneToGroundHazard(player)) return 0
  if (input.hazardThreat && input.onTryAvoidIncomingThreat?.(input.hazardThreat, Boolean(input.isGroundHazard))) return 0
  const minFloorHp = timedStatuses.getCasterSelfNonLethalFloorHp(player.id)
  const isPoison = Boolean(input.isPoisonHazard || sourceSkillId.includes('doc_vu') || sourceSkillId.includes('poison') || sourceSkillId.includes('venom') || input.element === 'wood')
  let applied = 0
  let totalHit = 0
  let manaShieldAbsorbed = 0
  let wardBrokeNow = false
  if (input.xinfaRuntime) {
    const haz = applyHazardDamageWithXinfaResists({
      runtime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds, playerEntity: player.combatEntity,
      rawDamage, isPoisonHazard: isPoison, isPoisonImmune: input.isPoisonImmune,
      incomingPianxiang: isPoison ? 'du' : mapElementToPianxiangV34(input.element ?? 'physical'),
      reason, sourceId, minFloorHp, vitals,
    })
    applied = haz.applied; totalHit = haz.totalAbsorbedAndDamage; manaShieldAbsorbed = haz.manaShieldAbsorbed; wardBrokeNow = haz.wardBrokeNow
  } else {
    if (isPoison && input.isPoisonImmune) return 0
    const ce = player.combatEntity
    const drMult = Math.max(0.25, 1 - Math.max(-0.5, Math.min(0.75, ce.stats.finalDamageReductionPercent ?? 0)))
    const neiDefMult = Math.max(0.25, 1 - Math.max(0, Math.min(0.75, ce.stats.armorMitigationPercent ?? 0)))
    const mitigated = Math.max(1, Math.round(rawDamage * drMult * neiDefMult))
    const wardBefore = ce.currentWard + (ce.externalWard?.amount ?? 0)
    const absorbed = vitals.resolveLandedHitAbsorbAndDamage(ce, {
      incomingDamage: mitigated,
      manaShieldFraction: 0,
      reason,
      sourceId,
      minTargetHp: minFloorHp,
    })
    const wardAfter = ce.currentWard + (ce.externalWard?.amount ?? 0)
    wardBrokeNow = wardBefore > 0 && wardAfter <= 0
    applied = absorbed.hpDamage
    totalHit = absorbed.hpDamage + absorbed.wardAbsorbed + absorbed.externalWardAbsorbed + absorbed.earthArmorAbsorbed
  }
  if (totalHit <= 0 && manaShieldAbsorbed <= 0) return 0
  player.isResting = false
  player.hurtFlashRemainingMs = Math.max(player.hurtFlashRemainingMs, 140)
  if (input.xinfaRuntime && player.combatEntity.alive) {
    triggerXinfaPlayerDamagedWorldEffects({
      runtime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds, player, allEnemies: input.allEnemies ?? [],
      pxPerMeter: input.pxPerMeter, wardBrokeNow, wasParry: false, playerGenGu: Math.max(10, Math.round((player.combatEntity.stats.vitality ?? 50) / 5)),
      damageTaken: totalHit, isHeavyHit: Boolean(input.isTelegraph), manaShieldAbsorbed,
      vitals, timedStatuses, minTargetHp: timedStatuses.getCasterNonLethalFloorHp(player.id),
      nextSeq: input.nextSeq, pushVfx: input.pushVfx, applyDamageToEnemy: input.applyDamageToEnemy, onEnemyDamaged: input.onEnemyDamaged,
    })
  }
  defeatTelemetry?.recordDamageTaken({
    sourceId, sourceSkillId, damageTaken: totalHit,
    isTelegraph: Boolean(input.isTelegraph), dodged: false, timestampMs: nowMs,
  })
  const sourceEnemy = input.allEnemies?.find((e) => e.id === sourceId)
  settlePlayerLethalTransition({
    wasAliveBefore: true, player, zoneId: input.worldSlice.currentZoneId, nowMs,
    defeatTelemetry, tryTriggerLethalGuard: input.tryTriggerLethalGuard, pushAudio: input.pushAudio,
    onPlayerDefeated: () => input.onPlayerDefeated?.(sourceEnemy),
  })
  return applied
}

function buildHostilePoisonGroundZonePayload(ev: EnemySkillHitEvent): { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec } {
  const dur = Math.max(1, ev.groundZoneDurationSec ?? 4.5)
  const stage: SkillStageDeliverySpec = {
    stageId: `${ev.skillId}_zone`, animKey: 'attack', animFrames: 8, animFps: 24, contactFrame: 4, stagePowerRatio: 1,
    targetingMode: 'ground_zone', forwardGroundOffsetPx: 0, defaultAoeRadiusPx: ev.radiusPx,
    groundZoneSpec: {
      zoneVisualId: 'enemy_poison_zone', radiusPx: ev.radiusPx, durationSec: dur, tickIntervalSec: 1.0,
      tickPowerMultiplier: 0.4, applySealEveryNTicks: 99, maxActivePerCaster: 2,
    },
    vfx: {
      burstKind: 'enemy_poison_zone', vfxPackId: 'vfx_wuxing_burst', vfxFps: 24, vfxStartFrame: 0, vfxPeakFrame: 3, vfxEndFrame: 8,
      anchorPlane: 'ground_25d', verticalOffsetPx: 0, worldScale: 1,
    },
  }
  const skill: CombatSkillDef = {
    skillId: ev.skillId, slotId: 'special', nameKey: ev.nameKey, descriptionKey: ev.nameKey,
    element: ev.element, damageType: ev.element === 'physical' ? 'physical' : 'elemental',
    damageComponents: ev.element === 'physical' ? [{ kind: 'physical', ratio: 1 }] : [{ kind: 'element', element: ev.element, ratio: 1 }],
    powerMultiplier: 1, mpCost: 0, cooldownSec: 0, engageRangePx: ev.radiusPx, canTriggerReactions: false,
    comboExecutionMode: 'per_cast_cycle', stages: [stage],
  }
  return { skill, stage }
}

export function buildOrphanProjectileActor(
  proj: ActiveWorldProjectile, facing: MutableActionPlayer['facing'], zoneId: ZoneId, zoneTier: number, nowMs: number,
): WorldEnemyActor {
  const baseDmg = Math.max(10, proj.hostileBaseDamage ?? 20)
  const fallbackEntity = createInitialCombatEntity({
    id: proj.originOwnerId, templateId: 'hostile_projectile', name: 'Hostile Projectile', type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: baseDmg, attunement: baseDmg }, zoneTierIndex: zoneTier, realmIndex: zoneTier,
  })
  return {
    id: proj.originOwnerId, kind: 'enemy_actor', bodyRadiusPx: 14, displayName: 'Hostile Projectile',
    homePosition: { x: proj.x, y: proj.y }, position: { x: proj.x, y: proj.y }, facing, aimAngleRad: proj.rotationRad,
    actorState: 'attack', patrolWaypoints: [{ x: proj.x, y: proj.y }], patrolWaypointIndex: 0, patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0, windupElapsedSec: 0, windupDurationSec: 0, attackRecoverySec: 0,
    lastPathProgressAtMs: nowMs, lastProgressDistPx: 0, lastCombatTimestampMs: nowMs, hitFlashRemainingMs: 0,
    combatEntity: fallbackEntity,
    spawnSpec: {
      spawnId: 'synthetic_proj', zoneId, templateId: 'hostile_projectile', spritePackId: 'mob_son_tac_bc003',
      nameKey: 'enemies.hostile_projectile.name', tier: 'normal', realmId: 'postnatal', zoneTierIndex: zoneTier,
      element: proj.skill.element, behaviorType: 'aggressive', position: { x: proj.x, y: proj.y }, count: 1,
      spawnRadiusPx: 0, aggroRadiusPx: 200, attackRangePx: 100, leashRadiusPx: 400, respawnMs: 1000,
    },
  }
}

function resolveBossPhase2ShockwaveDetonateHook(
  ev: BossPhase2ShockwaveEvent,
  boss: WorldEnemyActor,
  zonePxPerMeter: number,
  input: Parameters<typeof stepWorldEnemyAiWithHooks>[0],
): void {
  const shockwaveRadiusPx = ev.radiusPx || BOSS_PHASE2_SHOCKWAVE_RADIUS_PX
  input.pushVfx(buildGroundVfxEvent({
    prefix: 'vfx_bphase', seq: input.nextSeq(), kind: 'skill_burst', burstKind: 'boss_phase2_shockwave',
    origin: ev.origin, rotationRad: 0, radiusPx: shockwaveRadiusPx, element: ev.element, ttlMs: 560, worldScale: 1.0,
  }))
  input.pushAudio('sfx_boss_heavy_impact', 'combat', 'play_sfx', input.nowMs, ev.origin)
  if (!isPointWithinWorldCirclePx46(ev.origin, input.player.position, shockwaveRadiusPx + input.player.bodyRadiusPx, zonePxPerMeter)) return
  applyEnemyHazardVitalsDamage({
    sourceId: boss.id, isTelegraph: true, player: input.player, allEnemies: input.enemies, worldSlice: input.worldSlice,
    rawDamage: Math.max(1, Math.round(boss.combatEntity.stats.might * ev.damageMultiplier)),
    reason: 'damage', sourceSkillId: `${ev.templateId}:phase2_shockwave`,
    element: ev.element, isPoisonImmune: input.isPoisonImmune, xinfaRuntime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds,
    vitals: input.vitals, timedStatuses: input.timedStatuses, defeatTelemetry: input.defeatTelemetry,
    tryTriggerLethalGuard: input.tryTriggerLethalGuard, nextSeq: input.nextSeq, pushVfx: input.pushVfx,
    applyDamageToEnemy: input.applyDamageToEnemy, onEnemyDamaged: input.onEnemyDamaged,
    onPlayerDefeated: () => input.onPlayerDefeated?.(boss), pushAudio: input.pushAudio, pxPerMeter: zonePxPerMeter,
    isGroundHazard: true, hazardThreat: { kind: 'circle', origin: ev.origin, radiusPx: shockwaveRadiusPx },
    onTryAvoidIncomingThreat: input.onTryAvoidIncomingThreat, nowMs: input.nowMs,
  })
}

function resolveEnemySkillHitHook(
  ev: EnemySkillHitEvent,
  enemy: WorldEnemyActor,
  zonePxPerMeter: number,
  input: Parameters<typeof stepWorldEnemyAiWithHooks>[0],
): void {
  input.pushVfx(buildGroundVfxEvent({
    prefix: 'vfx_esk', seq: input.nextSeq(), kind: 'skill_burst',
    burstKind: ev.shape === 'poison_ground_zone' ? 'enemy_poison_zone' : `enemy_skill_${ev.telegraphKind}`,
    origin: ev.origin, rotationRad: ev.aimAngleRad, radiusPx: Math.max(20, ev.radiusPx), element: ev.element, ttlMs: 420,
    activeTelegraphKind: ev.telegraphKind, telegraphShape: ev.shape,
    telegraphArcAngleDeg: ev.arcAngleDeg, telegraphInnerRadiusPx: ev.innerRadiusPx,
  }))
  if (enemy.spawnSpec.tier === 'boss') {
    input.pushAudio('sfx_boss_heavy_impact', 'combat', 'play_sfx', input.nowMs, ev.origin)
  }
  if (ev.shape === 'poison_ground_zone' && (ev.groundZoneDurationSec ?? 0) > 0) {
    if (input.groundZones) {
      const payload = buildHostilePoisonGroundZonePayload(ev)
      input.groundZones.spawnZone({ ownerId: enemy.id, skill: payload.skill, stage: payload.stage, center: ev.origin })
    }
    input.onSpawnHostileGroundZone?.({
      enemyId: enemy.id, templateId: enemy.spawnSpec.templateId, skillId: ev.skillId, origin: { ...ev.origin },
      radiusPx: ev.radiusPx, durationSec: ev.groundZoneDurationSec!, tickIntervalSec: 1.0,
      tickRawDamage: Math.max(1, Math.round(enemy.combatEntity.stats.might * 0.45)), element: ev.element,
    })
  }
  if (!isPlayerWithinEnemySkillHitbox(ev, input.player.position, input.player.bodyRadiusPx, zonePxPerMeter)) return
  const { threat, isGroundHazard } = buildThreatFromEnemySkillEvent(ev)
  input.onResolveEnemyStrike({
    enemy, allEnemies: input.enemies, player: input.player, playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs: input.nowMs,
    telegraphKindOverride: ev.telegraphKind, parryBreakBonusOverride: ev.parryBreakBonus,
    powerMultiplierOverride: ev.powerMultiplier, sourceSkillIdOverride: ev.skillId, elementOverride: ev.element,
    incomingThreatOverride: threat, isGroundHazard,
  })
}

export function stepWorldEnemyAiWithHooks(input: {
  readonly dtSeconds: number; readonly nowMs: number; readonly zone: WorldZoneDef | null
  readonly player: PlayerActorState; readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld; readonly projectiles: WorldProjectileSystem
  readonly groundZones?: WorldGroundZoneSystem
  readonly timedStatuses: WorldTimedStatusSystem; readonly vitals: EntityVitalsSystem
  readonly defeatTelemetry?: CombatDefeatTelemetry; readonly playerSlice: PlayerSlice; readonly worldSlice: WorldSlice
  readonly nextSeq: () => number; readonly pushVfx: (ev: SkillVfxEvent) => void
  readonly pushAudio: (id: string, cat: AudioTriggerEvent['category'], act: AudioTriggerEvent['action'], ts: number, pt?: WorldPoint) => void
  readonly onClearEnemyCombatState: (enemy: WorldEnemyActor) => void
  readonly onResolveEnemyStrike: (ev: EnemyStrikeTriggerInput) => void
  readonly onSpawnHostileGroundZone?: (ev: HostileGroundZoneSpawnEvent) => void
  readonly tryTriggerLethalGuard?: (player: MutableActionPlayer) => boolean
  readonly xinfaRuntime?: XinfaPassiveRuntimeV34
  readonly activePassiveIds?: readonly string[]
  readonly isPoisonImmune?: boolean
  readonly applyDamageToEnemy?: (enemy: WorldEnemyActor, damage: number, floorHp: number) => void
  readonly onEnemyDamaged?: (enemy: WorldEnemyActor) => void; readonly onPlayerDefeated?: (attacker?: WorldEnemyActor) => void
  readonly onTryAvoidIncomingThreat?: (threat: IncomingThreatGeometry, isGroundHazard: boolean) => boolean
}): void {
  const { dtSeconds, nowMs, zone, player, enemies, collisionWorld, projectiles, timedStatuses, vitals } = input
  const zonePxPerMeter = collisionWorld.getZonePxPerMeter()
  const findEnemy = (id: string) => enemies.find((e) => e.id === id && e.actorState !== 'dead' && e.combatEntity.alive)

  tickEnemyActorsAi({
    dtSeconds, nowMs, playerActor: player, enemies, collisionWorld,
    getSlowFraction: (id) => timedStatuses.getSlowFraction(id),
    getAttackSlowFraction: (id) => timedStatuses.getAttackSlowFraction(id),
    isStaggered: (id) => timedStatuses.isStaggered(id),
    isPlayerInSafeRegion: (actor) => {
      if (actor?.dynamicTag) return false
      return resolvePlayerSafeRegion(zone, player.position) && (!actor || !resolvePlayerSafeRegion(zone, actor.homePosition))
    },
    onEnemyStrikePlayer: (enemy) =>
      input.onResolveEnemyStrike({ enemy, allEnemies: enemies, player, playerSlice: input.playerSlice, worldSlice: input.worldSlice, nowMs }),
    onRefillDummy: (dummy) => { vitals.restoreFullHp(dummy.combatEntity, 'regen', dummy.id) },
    onEnemyLeaveCombat: input.onClearEnemyCombatState,
    onEmitWindupTelegraph: (enemy, aimRad) => {
      if (enemy.telegraphEmitted) return
      enemy.telegraphEmitted = true
      input.pushVfx(buildGroundVfxEvent({
        prefix: `tele_${enemy.id}`, seq: input.nextSeq(), kind: 'telegraph', burstKind: 'enemy_telegraph',
        origin: enemy.position, rotationRad: aimRad, radiusPx: enemy.spawnSpec.attackRangePx, element: enemy.spawnSpec.element, ttlMs: 320,
      }))
    },
    onEmitSkillTelegraph: (ev: EnemyTelegraphEmitEvent) => {
      const enemy = findEnemy(ev.enemyId)
      if (!enemy || enemy.telegraphEmitted) return
      enemy.telegraphEmitted = true
      const durationMs = Math.max(160, Math.round(ev.windupDurationSec * 1000))
      input.pushVfx(buildGroundVfxEvent({
        prefix: `tele_sk_${ev.enemyId}`, seq: input.nextSeq(), kind: 'telegraph',
        burstKind: ev.telegraphKind === 'crimson_heavy' ? 'enemy_telegraph_crimson' : 'enemy_telegraph_amber',
        origin: ev.origin, rotationRad: ev.aimAngleRad, radiusPx: ev.radiusPx, element: ev.element, ttlMs: durationMs,
        activeTelegraphKind: ev.telegraphKind, telegraphShape: ev.shape, telegraphArcAngleDeg: ev.arcAngleDeg,
        telegraphInnerRadiusPx: ev.innerRadiusPx, telegraphDurationMs: durationMs,
      }))
      if (enemy.spawnSpec.tier === 'boss' || ev.telegraphKind === 'crimson_heavy') {
        const sfxId = ev.telegraphKind === 'crimson_heavy' ? 'sfx_boss_telegraph_crimson' : 'sfx_boss_telegraph_amber'
        input.pushAudio(sfxId, 'combat', 'play_sfx', nowMs, ev.origin)
      }
    },
    onEnemyFireProjectile: (ev: EnemyFireProjectileEvent) => {
      projectiles.spawnHostileProjectile({
        ownerId: ev.enemyId, origin: ev.origin, aimAngleRad: ev.aimAngleRad, speedPxPerSec: ev.speedPxPerSec,
        radiusPx: ev.radiusPx, maxRangePx: ev.maxRangePx, element: ev.element, baseDamage: ev.baseDamage, skillId: ev.skillId,
        zonePxPerMeter,
      })
    },
    onEnemySkillHit: (ev: EnemySkillHitEvent) => {
      const enemy = findEnemy(ev.enemyId)
      if (enemy) resolveEnemySkillHitHook(ev, enemy, zonePxPerMeter, input)
    },
    onBossPhaseTransition: (ev: BossPhaseTransitionEvent) => {
      const boss = findEnemy(ev.enemyId)
      if (!boss) return
      const shockwaveRadiusPx = ev.shockwaveRadiusPx || BOSS_PHASE2_SHOCKWAVE_RADIUS_PX
      const windupMs = Math.max(200, Math.round(ev.windupSec * 1000))
      input.pushVfx(buildGroundVfxEvent({
        prefix: `tele_bphase_${ev.enemyId}`, seq: input.nextSeq(), kind: 'telegraph', burstKind: 'enemy_telegraph_crimson',
        origin: boss.position, rotationRad: 0, radiusPx: shockwaveRadiusPx, element: ev.element, ttlMs: windupMs,
        activeTelegraphKind: 'crimson_heavy', telegraphShape: 'circle_aoe', telegraphDurationMs: windupMs,
      }))
      input.pushVfx(buildCalloutVfxEvent({
        seq: input.nextSeq(), burstKind: 'posture_broken',
        labelText: boss.phase2TelegraphKey ?? 'Bạo Khí · Nhị Giai!', position: boss.position, element: ev.element,
      }))
      input.pushAudio('sfx_boss_phase2_baokhi', 'combat', 'play_sfx', nowMs, boss.position)
    },
    onBossPhase2ShockwaveDetonate: (ev: BossPhase2ShockwaveEvent) => {
      const boss = findEnemy(ev.enemyId)
      if (boss) resolveBossPhase2ShockwaveDetonateHook(ev, boss, zonePxPerMeter, input)
    },
    onEnemyAuraPulse: (ev: EnemyAuraPulseEvent) => {
      const enemy = findEnemy(ev.enemyId)
      if (!enemy) return
      input.pushVfx(buildGroundVfxEvent({
        prefix: 'vfx_aura', seq: input.nextSeq(), kind: 'skill_burst', burstKind: `enemy_aura_${ev.auraId}`,
        origin: ev.origin, rotationRad: 0, radiusPx: ev.radiusPx, element: ev.element, ttlMs: 420,
      }))
      if (isPointWithinWorldCirclePx46(ev.origin, player.position, ev.radiusPx + player.bodyRadiusPx, zonePxPerMeter)) {
        applyEnemyHazardVitalsDamage({
          sourceId: enemy.id, isTelegraph: enemy.spawnSpec.tier === 'boss' || enemy.spawnSpec.tier === 'elite',
          player, allEnemies: enemies, worldSlice: input.worldSlice,
          element: ev.element, isPoisonHazard: ev.auraId === 'doc_vu', isPoisonImmune: input.isPoisonImmune,
          xinfaRuntime: input.xinfaRuntime, activePassiveIds: input.activePassiveIds,
          rawDamage: Math.max(1, Math.round(enemy.combatEntity.stats.might * ev.damageMultiplier)),
          reason: 'dot', sourceSkillId: `${enemy.spawnSpec.templateId}:aura_${ev.auraId}`,
          vitals, timedStatuses, defeatTelemetry: input.defeatTelemetry, tryTriggerLethalGuard: input.tryTriggerLethalGuard,
          nextSeq: input.nextSeq, pushVfx: input.pushVfx, applyDamageToEnemy: input.applyDamageToEnemy,
          onEnemyDamaged: input.onEnemyDamaged, onPlayerDefeated: () => input.onPlayerDefeated?.(enemy), pushAudio: input.pushAudio,
          pxPerMeter: zonePxPerMeter, isGroundHazard: true, hazardThreat: { kind: 'circle', origin: ev.origin, radiusPx: ev.radiusPx },
          onTryAvoidIncomingThreat: input.onTryAvoidIncomingThreat, nowMs,
        })
      }
    },
  })
}

function resolveDirectionalFallbackHurtClip(target: WorldEnemyActor, aimAngleRad: number, isBackstab: boolean): string {
  if (isBackstab) return 'hurt_colong_d1'
  let delta = aimAngleRad + Math.PI - target.aimAngleRad
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  if (delta > 0.38) return 'hurt_colong_l1'
  if (delta < -0.38) return 'hurt_colong_r1'
  return (target.hurtAnimSeq ?? 0) % 2 === 0 ? 'hurt_colong_t1' : 'hurt_colong_l1'
}

export function applyEnemyTargetHurtReaction(input: {
  readonly target: WorldEnemyActor
  readonly outcome: CombatHitOutcome
  readonly stage?: SkillStageDeliverySpec
  readonly aimAngleRad: number
  readonly postureBroken: boolean
  readonly targetHurtClipOverride?: string
  readonly targetHeavyHurtClipOverride?: string
}): void {
  const { target, outcome, stage, postureBroken } = input
  if (!target.combatEntity.alive || target.combatEntity.currentHp <= 0) {
    target.activeHurtClip = 'hurt_colong_die'
    target.hurtAnimRemainingSec = 2.25
    target.hurtAnimSeq = (target.hurtAnimSeq ?? 0) + 1
    return
  }
  const hasUnbrokenSuperArmor =
    (target.combatEntity.isBoss || target.spawnSpec.tier === 'boss' || target.combatEntity.isElite || target.spawnSpec.tier === 'elite') &&
    (target.brokenRemainingSec ?? 0) <= 0 &&
    (target.actorState === 'windup' || target.actorState === 'attack' || target.aiState?.pendingPhase2Shockwave != null)
  if (hasUnbrokenSuperArmor) return

  const heavyCrit = outcome.critical && (stage?.breakDamage ?? 0) >= 24
  if (postureBroken || heavyCrit) {
    target.activeHurtClip =
      input.targetHeavyHurtClipOverride ?? stage?.targetHeavyHurtAnimClip ?? 'hurt_colong_bighurt'
    target.hurtAnimRemainingSec = target.spawnSpec.isImmortalDummy ? 0.95 : 1.15
  } else if (outcome.glancing) {
    target.activeHurtClip =
      input.targetHurtClipOverride ?? stage?.targetHurtAnimClip ?? 'hurt_colong_b1'
    target.hurtAnimRemainingSec = 0.52
  } else {
    target.activeHurtClip =
      input.targetHurtClipOverride ??
      stage?.targetHurtAnimClip ??
      resolveDirectionalFallbackHurtClip(target, input.aimAngleRad, Boolean(outcome.backstab))
    target.hurtAnimRemainingSec = 0.75
  }
  target.hurtAnimSeq = (target.hurtAnimSeq ?? 0) + 1
}

function resolveScaledFlatBonus(
  skill: CombatSkillDef,
  stage?: SkillStageDeliverySpec,
  flatBonusScaleOverride?: number,
): number | undefined {
  return skill.flatBonusDamage === undefined
    ? undefined
    : skill.flatBonusDamage * (flatBonusScaleOverride ?? stage?.flatBonusDamageScale ?? 1)
}

export function resolveIncomingPlayerFloorHp(
  timedStatuses: WorldTimedStatusSystem | undefined,
  playerId: string,
  parried: boolean,
  attacker: WorldEnemyActor | undefined,
): number {
  const selfFloor = timedStatuses?.getCasterSelfNonLethalFloorHp(playerId) ?? 0
  const sparFloor = attacker?.nonLethalMinHp === 1 ? 1 : 0
  return Math.max(sparFloor, parried ? Math.max(1, selfFloor) : selfFloor)
}

function resolveCombinedArmorPierce(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec | undefined,
  preHitArmorPierceBonus: number | undefined,
): number {
  const preHitVal =
    preHitArmorPierceBonus !== undefined
      ? preHitArmorPierceBonus
      : skill.weaponQualification === 'fist'
        ? UNARMED_NATURAL_ARMOR_PIERCE_BONUS
        : 0
  return Math.min(0.95, (stage?.armorPierceFraction ?? 0) + (skill.armorPierceFraction ?? 0) + preHitVal)
}

function resolveEffectiveStageOverride(
  stage: SkillStageDeliverySpec | undefined,
  knockbackPxOverride: number | undefined,
  staggerSecOverride: number | undefined,
): SkillStageDeliverySpec | undefined {
  if (!stage || (knockbackPxOverride === undefined && staggerSecOverride === undefined)) return stage
  return {
    ...stage,
    ...(knockbackPxOverride !== undefined ? { knockbackPx: knockbackPxOverride } : {}),
    ...(staggerSecOverride !== undefined ? { staggerSec: staggerSecOverride } : {}),
  }
}

export interface PreparedPlayerHitContext {
  readonly isWindupCounter: boolean
  readonly facing: AttackFacingRelation
  readonly minTargetHp: number
  readonly attackerElementQualification: number | undefined
  readonly effectiveStage: SkillStageDeliverySpec | undefined
  readonly hitRequest: CombatHitRequest
}

export function buildPlayerHitContext(input: {
  readonly player: MutableActionPlayer
  readonly target: WorldEnemyActor
  readonly skill: CombatSkillDef
  readonly stage?: SkillStageDeliverySpec
  readonly stagePowerRatio?: number
  readonly hitPowerOverride?: number
  readonly flatBonusDamageScaleOverride?: number
  readonly knockbackPxOverride?: number
  readonly staggerSecOverride?: number
  readonly hitGroupId: string
  readonly pxPerMeter?: number
  readonly preHit?: {
    readonly armorPierceBonus: number
    readonly scopedCritChanceBonus: number
    readonly scopedCritDamageBonus: number
    readonly attackerWeaponKey?: WeaponQualificationKey
    readonly attackerWeaponQualification?: number
    readonly attackerElementQualification?: number
  }
  readonly timedStatuses?: WorldTimedStatusSystem
}): PreparedPlayerHitContext {
  const { player, target, skill, preHit } = input
  const defenderSameStyleQual =
    preHit?.attackerWeaponKey && target.weaponQualification === preHit.attackerWeaponKey
      ? (target.weaponQualificationValue ?? 0)
      : 0
  const isWindupCounter = target.actorState === 'windup'
  const facing = resolveMeterSpaceFacingRelation(player.position, target.position, target.aimAngleRad, input.pxPerMeter)
  const isBrokenBoss = (target.combatEntity.isBoss || target.spawnSpec.tier === 'boss') && (target.brokenRemainingSec ?? 0) > 0
  const bossBrokenMult = isBrokenBoss ? 1 + COMBAT_BREAK_TUNING_CONFIG.bossBreakVulnerabilityBonus : 1
  const casterTransformMult = input.timedStatuses?.getCasterDamageMultiplier(player.id) ?? 1
  const minTargetHp = input.timedStatuses?.getCasterNonLethalFloorHp(player.id) ?? 0
  const extraDamageMultiplier =
    (isWindupCounter ? WINDUP_COUNTER_DAMAGE_MULT : 1) *
    bossBrokenMult *
    casterTransformMult

  return {
    isWindupCounter,
    facing,
    minTargetHp,
    attackerElementQualification: preHit?.attackerElementQualification,
    effectiveStage: resolveEffectiveStageOverride(input.stage, input.knockbackPxOverride, input.staggerSecOverride),
    hitRequest: {
      hitGroupId: input.hitGroupId,
      damageType: skill.damageType,
      components: skill.damageComponents,
      powerMultiplier: input.hitPowerOverride ?? skill.powerMultiplier * (input.stagePowerRatio ?? 1),
      flatBonusDamage: resolveScaledFlatBonus(skill, input.stage, input.flatBonusDamageScaleOverride),
      armorPierceFraction: resolveCombinedArmorPierce(skill, input.stage, preHit?.armorPierceBonus),
      armorShredFraction: input.timedStatuses?.getArmorShredFraction(target.id) ?? 0,
      scopedCritChanceBonus: preHit?.scopedCritChanceBonus ?? 0,
      scopedCritDamageBonus: preHit?.scopedCritDamageBonus,
      attackerWeaponQualification: preHit?.attackerWeaponQualification,
      attackerElementQualification: preHit?.attackerElementQualification,
      defenderWeaponQualification: defenderSameStyleQual,
      hitResolutionMode: resolveHitResolutionMode(input.stage?.targetingMode),
      isBackstab: facing === 'back',
      extraDamageMultiplier,
      spatialHitConfirmed: true,
      minTargetHp,
    },
  }
}
