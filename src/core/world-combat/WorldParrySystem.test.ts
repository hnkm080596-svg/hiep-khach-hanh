// Unit tests for Combo B + C Melee Parry: PARRY_TUNING_CONFIG, all 5 melee weapon unique
// deflect payoffs + hidden_flute agile I-frame bonus, Normal Parry posture break (no auto-riposte),
// Perfect Parry automatic Xu Quyet finisher, PvP 35% MaxHP cap, and 4s posture immunity.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS } from '../../data/enemies/wave1Mobs'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import type { CombatTelemetryEvent, SkillSlotId } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  applyStageSelfBuffsAndIFrames,
  isBackstabAttack,
  MAX_COMBAT_STAMINA,
  PARRY_TUNING_CONFIG,
} from './WorldCombatActionRules'
import { getLockedSlotsForActiveKit } from './WorldCombatCastHelper'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { resolveParryDeflectComboBC, type MutableParryPlayer } from './WorldParrySystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeFixture(weapon: WeaponQualificationKey, parryElapsedSec: number, isBoss = false) {
  const bus = new EventBus<CombatPipelineEventMap>()
  const hitPipeline = new CombatHitPipeline(bus, () => 1)
  hitPipeline.setRandomSource(() => 0.99)
  const timedStatuses = new WorldTimedStatusSystem()
  const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
  collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})
  const origin = { ...STARTER_ZONE_DEF.safeSpawn }

  const pEnt = createInitialCombatEntity({
    id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 120, vitality: 100 },
    zoneTierIndex: 0, realmIndex: 0,
  })
  const eEnt = createInitialCombatEntity({
    id: 'enemy_1', templateId: 'son_tac_bc003', name: 'Enemy', type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 50, vitality: 240 },
    zoneTierIndex: 0, realmIndex: 0, maxHpBonus: 3000, isBoss,
  })

  const player: MutableParryPlayer = {
    id: 'player',
    kind: 'player',
    bodyRadiusPx: 16,
    actorState: 'idle',
    combatEntity: pEnt,
    position: { ...origin },
    facing: 'east',
    aimAngleRad: 0,
    isMoving: false,
    isResting: false,
    attackPoseRemainingSec: 0,
    hurtFlashRemainingMs: 0,
    parryWindowRemainingSec: Math.max(0.05, PARRY_TUNING_CONFIG.normalWindowSec - parryElapsedSec),
    parryElapsedSec,
    riposteRemainingSec: 0,
    riposteCritChanceBonus: 0,
    iFrameRemainingSec: 0,
    combatStamina: 60,
    maxCombatStamina: MAX_COMBAT_STAMINA,
    lastParryStaminaCost: weapon === 'fist' ? PARRY_TUNING_CONFIG.staminaCostBase * 0.75 : PARRY_TUNING_CONFIG.staminaCostBase,
    activeParryWeaponType: weapon,
    cooldownBySlot: new Map<SkillSlotId, number>(),
  }

  const enemy: WorldEnemyActor = {
    id: 'enemy_1',
    kind: 'enemy_actor',
    bodyRadiusPx: 16,
    spawnSpec: { ...STARTER_ZONE_SPAWNS[0]!, tier: isBoss ? 'boss' : 'normal', position: { x: origin.x + 48, y: origin.y } },
    combatEntity: eEnt,
    position: { x: origin.x + 48, y: origin.y },
    homePosition: { x: origin.x + 48, y: origin.y },
    patrolWaypoints: [{ x: origin.x + 48, y: origin.y }],
    displayName: 'Enemy',
    facing: 'west',
    aimAngleRad: Math.PI, // Facing player (west).
    actorState: 'attack',
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.45,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    postureBreakStacks: 0,
  }

  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...origin },
    facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }

  const vfx: SkillVfxEvent[] = []
  const telemetry: CombatTelemetryEvent[] = []
  let seq = 0
  return {
    hitPipeline,
    timedStatuses,
    collisionWorld,
    player,
    enemy,
    worldSlice,
    vfx,
    telemetry,
    nextSeq: () => ++seq,
  }
}

describe('Combo B + C Melee Parry (5 Weapons + Perfect-Only Auto-Riposte Finisher)', () => {
  it('applies unique Mẫu B deflect payoffs across all 5 melee weapons + hidden_flute agile I-frame bonus', () => {
    // 1) Fist: grants +6% MaxHP Ward shield on deflect.
    const fistFx = makeFixture('fist', 0.2)
    const fistRes = resolveParryDeflectComboBC({
      player: fistFx.player, enemy: fistFx.enemy, worldSlice: fistFx.worldSlice,
      hitPipeline: fistFx.hitPipeline, timedStatuses: fistFx.timedStatuses, collisionWorld: fistFx.collisionWorld,
      nowMs: 1000, nextSeq: fistFx.nextSeq, pushVfx: (e) => fistFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => fistFx.telemetry.push(e),
    })
    expect(fistRes.parried).toBe(true)
    expect(fistRes.isPerfect).toBe(false)
    expect(fistFx.player.combatEntity.currentWard + (fistFx.player.combatEntity.externalWard?.amount ?? 0)).toBeGreaterThanOrEqual(
      Math.round(fistFx.player.combatEntity.maxHp * PARRY_TUNING_CONFIG.fistParryWardMaxHpRatio),
    )

    // 2) Sword: widens window (+0.05s = 0.35s) & grants +15% Crit chance on Riposte buff.
    const swordFx = makeFixture('sword', 0.22)
    resolveParryDeflectComboBC({
      player: swordFx.player, enemy: swordFx.enemy, worldSlice: swordFx.worldSlice,
      hitPipeline: swordFx.hitPipeline, timedStatuses: swordFx.timedStatuses, collisionWorld: swordFx.collisionWorld,
      nowMs: 1000, nextSeq: swordFx.nextSeq, pushVfx: (e) => swordFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => swordFx.telemetry.push(e),
    })
    expect(swordFx.player.riposteRemainingSec).toBe(PARRY_TUNING_CONFIG.riposteBuffSec)
    expect(swordFx.player.riposteCritChanceBonus).toBe(PARRY_TUNING_CONFIG.swordRiposteCritBonus)

    // 3) Saber: negates 100% physical damage even on Normal Parry + applies -15% Armor Shred (3.0s).
    const saberFx = makeFixture('saber', 0.22)
    const saberRes = resolveParryDeflectComboBC({
      player: saberFx.player, enemy: saberFx.enemy, worldSlice: saberFx.worldSlice,
      hitPipeline: saberFx.hitPipeline, timedStatuses: saberFx.timedStatuses, collisionWorld: saberFx.collisionWorld,
      nowMs: 1000, nextSeq: saberFx.nextSeq, pushVfx: (e) => saberFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => saberFx.telemetry.push(e),
    })
    expect(saberRes.isPerfect).toBe(false)
    expect(saberRes.fullyNegated).toBe(true)
    expect(saberFx.timedStatuses.getArmorShredFraction(saberFx.enemy.id)).toBeCloseTo(PARRY_TUNING_CONFIG.saberParryArmorShred, 3)

    // 4) Spear/Staff: knocks back parried attacker 45px + applies stagger.
    const spearFx = makeFixture('spear_staff', 0.22)
    const enemyXBefore = spearFx.enemy.position.x
    resolveParryDeflectComboBC({
      player: spearFx.player, enemy: spearFx.enemy, worldSlice: spearFx.worldSlice,
      hitPipeline: spearFx.hitPipeline, timedStatuses: spearFx.timedStatuses, collisionWorld: spearFx.collisionWorld,
      nowMs: 1000, nextSeq: spearFx.nextSeq, pushVfx: (e) => spearFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => spearFx.telemetry.push(e),
    })
    expect(spearFx.enemy.position.x).toBeGreaterThan(enemyXBefore + 20)
    expect(spearFx.timedStatuses.isStaggered(spearFx.enemy.id)).toBe(true)

    // 5) Dual Dagger: slips player behind the attacker back for guaranteed Backstab (+15%).
    const daggerFx = makeFixture('dual_dagger', 0.22)
    resolveParryDeflectComboBC({
      player: daggerFx.player, enemy: daggerFx.enemy, worldSlice: daggerFx.worldSlice,
      hitPipeline: daggerFx.hitPipeline, timedStatuses: daggerFx.timedStatuses, collisionWorld: daggerFx.collisionWorld,
      nowMs: 1000, nextSeq: daggerFx.nextSeq, pushVfx: (e) => daggerFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => daggerFx.telemetry.push(e),
    })
    expect(daggerFx.player.position.x).toBeGreaterThan(daggerFx.enemy.position.x)
    expect(isBackstabAttack(daggerFx.player.position, daggerFx.enemy.position, daggerFx.enemy.aimAngleRad)).toBe(true)

    // 6) Hidden Flute: receives +0.06s Khinh Cong I-frame bonus on agile cast.
    const fluteFx = makeFixture('hidden_flute', 0)
    const agileSkill = VO_MON_SKILL_BY_SLOT.agile
    const agileStage = agileSkill.stages[0]!
    applyStageSelfBuffsAndIFrames({
      skill: agileSkill, stage: agileStage,
      player: { id: 'player', combatEntity: fluteFx.player.combatEntity, iFrameRemainingSec: 0 },
      vitals: fluteFx.hitPipeline.vitals, timedStatuses: fluteFx.timedStatuses,
      equippedWeaponType: 'hidden_flute',
    })
    const flutePlayerTarget = { id: 'player', combatEntity: fluteFx.player.combatEntity, iFrameRemainingSec: 0 }
    applyStageSelfBuffsAndIFrames({
      skill: agileSkill, stage: agileStage, player: flutePlayerTarget,
      vitals: fluteFx.hitPipeline.vitals, timedStatuses: fluteFx.timedStatuses,
      equippedWeaponType: 'hidden_flute',
    })
    expect(flutePlayerTarget.iFrameRemainingSec).toBeCloseTo(
      (agileStage.iFrameDurationSec ?? 0) + PARRY_TUNING_CONFIG.hiddenFluteAgileIFrameBonusSec,
      4,
    )
  })

  it('runs WWM Break Bar drain/regen, Normal Parry Break (NO execute), Perfect Parry mob auto-execute + PvP 35% cap, and Boss execute immunity (+35% vuln 3.5s)', () => {
    // 1) Normal Parry draining remaining Break Gauge (30 -> 0) triggers Vo The (1.8s stun, -25% armor), NO auto-riposte, 50% stamina refund.
    const normFx = makeFixture('sword', 0.22)
    normFx.enemy.maxBreakGauge = PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal
    normFx.enemy.breakGauge = 30
    const normStaminaBefore = normFx.player.combatStamina!
    const normRes = resolveParryDeflectComboBC({
      player: normFx.player, enemy: normFx.enemy, worldSlice: normFx.worldSlice,
      hitPipeline: normFx.hitPipeline, timedStatuses: normFx.timedStatuses, collisionWorld: normFx.collisionWorld,
      nowMs: 1000, nextSeq: normFx.nextSeq, pushVfx: (e) => normFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => normFx.telemetry.push(e),
    })
    expect(normRes.isPerfect).toBe(false)
    expect(normRes.postureBroken).toBe(true)
    expect(normRes.autoRiposteDamage).toBe(0)
    expect(normRes.damageMultiplier).toBeCloseTo(1 - PARRY_TUNING_CONFIG.normalDamageNegateRatio, 3)
    expect(normFx.enemy.breakGauge).toBe(0)
    expect(normFx.enemy.brokenRemainingSec).toBeCloseTo(PARRY_TUNING_CONFIG.normalBreakStunSec, 2)
    expect(normFx.timedStatuses.isStaggered(normFx.enemy.id)).toBe(true)
    expect(normFx.timedStatuses.getArmorShredFraction(normFx.enemy.id)).toBeCloseTo(PARRY_TUNING_CONFIG.breakArmorShred, 3)
    expect(normFx.player.combatStamina! - normStaminaBefore).toBeCloseTo(
      PARRY_TUNING_CONFIG.staminaCostBase * PARRY_TUNING_CONFIG.normalStaminaRefundRatio,
      2,
    )
    expect(normFx.vfx.some((e) => e.burstKind === 'parry_riposte_finisher')).toBe(false)

    // 2) Perfect Parry (elapsed = 0.08s <= 0.15s) breaking non-boss mob in PvP duel triggers AUTO Xu Quyet capped <= 35% MaxHP + 4s immunity + resets Break Bar.
    const perfFx = makeFixture('sword', 0.08)
    perfFx.enemy.maxBreakGauge = PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal
    perfFx.enemy.breakGauge = 50
    perfFx.player.combatEntity.stats = { ...perfFx.player.combatEntity.stats, might: 50_000 }
    const perfStaminaBefore = perfFx.player.combatStamina!
    const perfRes = resolveParryDeflectComboBC({
      player: perfFx.player, enemy: perfFx.enemy, worldSlice: perfFx.worldSlice,
      hitPipeline: perfFx.hitPipeline, timedStatuses: perfFx.timedStatuses, collisionWorld: perfFx.collisionWorld,
      combatContext: 'pvp_duel',
      nowMs: 2000, nextSeq: perfFx.nextSeq, pushVfx: (e) => perfFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => perfFx.telemetry.push(e),
    })
    expect(perfRes.isPerfect).toBe(true)
    expect(perfRes.fullyNegated).toBe(true)
    expect(perfRes.postureBroken).toBe(true)
    expect(perfRes.autoRiposteDamage).toBeGreaterThan(0)
    expect(perfRes.autoRiposteDamage).toBeLessThanOrEqual(Math.ceil(perfFx.enemy.combatEntity.maxHp * 0.35) + 1)
    expect(perfFx.enemy.breakGauge).toBe(PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal)
    expect(perfFx.player.combatStamina! - perfStaminaBefore).toBeCloseTo(
      PARRY_TUNING_CONFIG.staminaCostBase * PARRY_TUNING_CONFIG.perfectStaminaRefundRatio,
      2,
    )
    expect(perfFx.vfx.some((e) => e.burstKind === 'perfect_parry')).toBe(true)
    expect(perfFx.vfx.some((e) => e.burstKind === 'parry_riposte_finisher' && e.vfx3d?.hitstopMs === 60)).toBe(true)
    expect(perfFx.vfx.some((e) => e.burstKind === 'perfect_riposte')).toBe(true)
    expect(perfFx.timedStatuses.isPostureImmune(perfFx.enemy.id)).toBe(true)

    // During 4.0s PvP posture immunity, another Perfect Parry must NOT re-trigger Break or Auto-Riposte.
    perfFx.enemy.breakGauge = 10
    perfFx.player.parryWindowRemainingSec = 0.25
    perfFx.player.parryElapsedSec = 0.05
    const blockedRes = resolveParryDeflectComboBC({
      player: perfFx.player, enemy: perfFx.enemy, worldSlice: perfFx.worldSlice,
      hitPipeline: perfFx.hitPipeline, timedStatuses: perfFx.timedStatuses, collisionWorld: perfFx.collisionWorld,
      combatContext: 'pvp_duel',
      nowMs: 2500, nextSeq: perfFx.nextSeq, pushVfx: (e) => perfFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => perfFx.telemetry.push(e),
    })
    expect(blockedRes.parried).toBe(true)
    expect(blockedRes.postureBroken).toBe(false)
    expect(blockedRes.autoRiposteDamage).toBe(0)

    perfFx.timedStatuses.tick({ dtSeconds: 4.1, enemies: [perfFx.enemy], hitPipeline: perfFx.hitPipeline })
    expect(perfFx.timedStatuses.isPostureImmune(perfFx.enemy.id)).toBe(false)

    // 3) Boss Execute Immunity: Perfect Parry breaking Boss (40 -> 0) NEVER executes; enters 3.5s Break Stun + -25% armor!
    const bossFx = makeFixture('sword', 0.05, true)
    bossFx.enemy.maxBreakGauge = PARRY_TUNING_CONFIG.maxBreakGaugeByTier.boss
    bossFx.enemy.breakGauge = 40
    const bossRes = resolveParryDeflectComboBC({
      player: bossFx.player, enemy: bossFx.enemy, worldSlice: bossFx.worldSlice,
      hitPipeline: bossFx.hitPipeline, timedStatuses: bossFx.timedStatuses, collisionWorld: bossFx.collisionWorld,
      nowMs: 3000, nextSeq: bossFx.nextSeq, pushVfx: (e) => bossFx.vfx.push(e),
      pushAudio: () => {}, pushTelemetry: (e) => bossFx.telemetry.push(e),
    })
    expect(bossRes.isPerfect).toBe(true)
    expect(bossRes.postureBroken).toBe(true)
    expect(bossRes.autoRiposteDamage).toBe(0)
    expect(bossFx.vfx.some((e) => e.burstKind === 'parry_riposte_finisher')).toBe(false)
    expect(bossFx.enemy.brokenRemainingSec).toBeCloseTo(PARRY_TUNING_CONFIG.bossBreakStunSec, 2)
    expect(bossFx.timedStatuses.isStaggered(bossFx.enemy.id)).toBe(true)
    expect(bossFx.timedStatuses.getArmorShredFraction(bossFx.enemy.id)).toBeCloseTo(PARRY_TUNING_CONFIG.breakArmorShred, 3)
  })

  it('recovers WWM Break Gauge after 3.0s delay at +12/s, deals +35% damage to a Broken Boss, and unlocks all 4 starter slots on sect join', () => {
    // 1) WWM Break Gauge regen delay (3.0s) and recovery rate (+12/s).
    const regenFx = makeFixture('fist', 0)
    regenFx.enemy.maxBreakGauge = PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal
    regenFx.enemy.breakGauge = 65
    regenFx.enemy.breakRegenDelayRemainingSec = PARRY_TUNING_CONFIG.breakRegenDelaySec
    regenFx.enemy.actorState = 'idle'
    regenFx.enemy.position.x = regenFx.player.position.x + 600
    regenFx.enemy.position.y = regenFx.player.position.y

    const stepAi = (dtSeconds: number) =>
      tickEnemyActorsAi({
        dtSeconds,
        nowMs: 5000,
        playerActor: regenFx.player,
        enemies: [regenFx.enemy],
        collisionWorld: regenFx.collisionWorld,
        onEnemyStrikePlayer: () => {},
        onRefillDummy: () => {},
        onEmitWindupTelegraph: () => {},
      })

    // Under 3.0s delay: Break Gauge stays flat at 65.
    stepAi(2.5)
    expect(regenFx.enemy.breakGauge).toBe(65)
    // Finish remaining 0.5s delay, then step 1.5s -> +18 recovery (65 + 18 = 83).
    stepAi(0.5)
    expect(regenFx.enemy.breakGauge).toBe(65)
    stepAi(1.5)
    expect(regenFx.enemy.breakGauge).toBeCloseTo(65 + PARRY_TUNING_CONFIG.breakRegenPerSec * 1.5, 2)

    // Broken timer expiry restores full Break Gauge.
    regenFx.enemy.breakGauge = 0
    regenFx.enemy.brokenRemainingSec = 1.0
    stepAi(1.1)
    expect(regenFx.enemy.brokenRemainingSec).toBe(0)
    expect(regenFx.enemy.breakGauge).toBe(PARRY_TUNING_CONFIG.maxBreakGaugeByTier.normal)

    // 2) Boss +35% Break Vulnerability damage bonus while brokenRemainingSec > 0.
    const normalBossFx = makeFixture('fist', 0, true)
    const brokenBossFx = makeFixture('fist', 0, true)
    brokenBossFx.enemy.brokenRemainingSec = PARRY_TUNING_CONFIG.bossBreakStunSec
    brokenBossFx.enemy.breakGauge = 0
    const skill = { ...VO_MON_SKILL_BY_SLOT.auto, powerMultiplier: 1 }
    const stage = skill.stages[0]!
    const playerSlice: PlayerSlice = {
      realmId: 'postnatal',
      sectId: null,
      baseStats: { ...DEFAULT_FIVE_BASE_STATS },
      insightCurrent: 0,
      totalInsightGained: 0,
      combatExp: 0,
      professionExp: 0,
      chuThienRemainderSeconds: 0,
      insightPerSecondBase: 1,
      staminaCurrent: 120,
      staminaMax: 120,
      staminaLastRefillMs: 0,
      spritePackId: 'vo_mon_nam',
    }

    const resolveOneHit = (fx: ReturnType<typeof makeFixture>) => {
      const resolver = new WorldCombatHitResolver({
        hitPipeline: fx.hitPipeline,
        reactionAdapter: new RealtimeReactionAdapter({ reactions: [] }),
        settlement: new WorldCombatSettlement(fx.hitPipeline.vitals),
        timedStatuses: fx.timedStatuses,
        collisionWorld: fx.collisionWorld,
        getEnemyTemplate: () => undefined,
        nextSeq: fx.nextSeq,
        pushVfx: (e) => fx.vfx.push(e),
        pushAudio: () => {},
        pushTelemetry: (e) => fx.telemetry.push(e),
      })
      const hpBefore = fx.enemy.combatEntity.currentHp
      resolver.resolvePlayerHitOnTarget({
        player: fx.player,
        target: fx.enemy,
        allEnemies: [fx.enemy],
        skill,
        stage,
        stagePowerRatio: stage.stagePowerRatio,
        hitGroupId: 'boss_vuln_check',
        playerSlice,
        worldSlice: fx.worldSlice,
        nowMs: 6000,
      })
      return hpBefore - fx.enemy.combatEntity.currentHp
    }

    const normalBossDamage = resolveOneHit(normalBossFx)
    const brokenBossDamage = resolveOneHit(brokenBossFx)
    expect(normalBossDamage).toBeGreaterThan(0)
    expect(brokenBossDamage / normalBossDamage).toBeCloseTo(1 + PARRY_TUNING_CONFIG.bossBreakVulnerabilityBonus, 1)

    // 3) Starter Trang Giay Rach Ruoi locks [2]/[3]/[4] when unaligned, and unlocks all 4 slots on sect join or full kit equip.
    const starterCombat: CombatSlice = {
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      skillLevels: {},
      autoCombatEnabled: false,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 1,
    }
    const lockedUnaligned = getLockedSlotsForActiveKit(starterCombat, null)
    expect([...lockedUnaligned].sort()).toEqual(['agile', 'special', 'ultimate'])

    const sectJoinedContext = {
      sect: { activeSectId: 'thieu_lam' },
    } as Parameters<typeof getLockedSlotsForActiveKit>[1]
    expect(getLockedSlotsForActiveKit(starterCombat, sectJoinedContext).size).toBe(0)

    const fullKitCombat: CombatSlice = { ...starterCombat, equippedCombatKitId: 'kim_cang_ban_thach_cong' }
    expect(getLockedSlotsForActiveKit(fullKitCombat, null).size).toBe(0)
  })
})
