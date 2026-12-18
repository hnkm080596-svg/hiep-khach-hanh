// Unit & integration tests for WorldCombatEnemyHooksHelper, WorldCombatRuntime enemy AI wiring,
// Gold/Red telegraph [Q] Parry interaction, phan_chan melee reflect via EntityVitalsSystem,
// doc_vu poison aura pulse, Boss Phase 2 Bao Khi shockwave, and raw material mob drops.

import { describe, expect, it, vi } from 'vitest'
import { STARTER_ZONE_SPAWNS } from '../../data/enemies/wave1Mobs'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { createEnemyCombatAiState } from './EnemySkillAndPhaseAi'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { DEFAULT_MAX_BATTLE_STAMINA } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import {
  applyEnemyMeleeReflectIfActive,
  buildOrphanProjectileActor,
  resolvePlayerSafeRegion,
  rollAndEmitEnemyRawDrops,
  stepWorldEnemyAiWithHooks,
} from './WorldCombatEnemyHooksHelper'
import { CombatDefeatTelemetry } from './CombatDefeatTelemetry'
import { WorldCombatActivityBridge } from './WorldCombatActivityBridge'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { createInitialCombatEntity, syncZoneEncounterSpawns } from './WorldCombatSpawnSync'
import { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeHookTestHarness(options?: {
  readonly isBoss?: boolean
  readonly attackStyle?: 'melee' | 'ranged'
  readonly jx1Auras?: readonly ('phan_chan' | 'doc_vu' | 'cuong_bao')[]
  readonly playerPos?: { readonly x: number; readonly y: number }
  readonly enemyPos?: { readonly x: number; readonly y: number }
}) {
  const bus = new EventBus<CombatPipelineEventMap>()
  const hitPipeline = new CombatHitPipeline(bus, () => 1)
  const timedStatuses = new WorldTimedStatusSystem()
  const projectiles = new WorldProjectileSystem()
  const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
  collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})
  const pPos = options?.playerPos ?? { x: 2620, y: 1107 } // Outside sanctuary on mixed map
  const ePos = options?.enemyPos ?? { x: pPos.x + 50, y: pPos.y }

  const pEnt = createInitialCombatEntity({
    id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 140, dexterity: 80, vitality: 140 },
    zoneTierIndex: 0, realmIndex: 0,
  })
  const tier = options?.isBoss ? 'boss' : options?.jx1Auras?.length ? 'elite' : 'normal'
  const eEnt = createInitialCombatEntity({
    id: 'enemy_hook_1', templateId: 'son_tac_bc003', name: 'Enemy', type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, vitality: 160 },
    zoneTierIndex: 0, realmIndex: 0, tier, isBoss: options?.isBoss, isElite: tier === 'elite',
    jx1Auras: options?.jx1Auras,
  })

  const player: PlayerActorState = {
    id: 'player', kind: 'player', position: { ...pPos }, bodyRadiusPx: 16,
    facing: 'east', aimAngleRad: 0, actorState: 'idle', combatEntity: pEnt,
    moveDirX: 0, moveDirY: 0, autoWalkTarget: null, isMoving: false, isResting: false,
    currentMoveSpeedPxPerSec: 0, combatStanceRemainingSec: 0, attackPoseRemainingSec: 0,
    attackCommitRemainingSec: 0, uninterruptibleAnimRemainingSec: 0, activeAnimClip: null,
    activeAnimSeq: 0, activeAnimStartOffsetSec: 0, comboEntryMode: null, activeChannel: null,
    castOriginAnchor: null, pendingReturnOrigin: null, facingLockTargetId: null, facingLockPoint: null,
    facingLockRemainingSec: 0, wrongWeaponCalloutCooldownSec: 0, hurtFlashRemainingMs: 0,
    iFrameRemainingSec: 0,
    battleStamina: DEFAULT_MAX_BATTLE_STAMINA, maxBattleStamina: DEFAULT_MAX_BATTLE_STAMINA,
    battleStaminaRegenPerSec: 10, battleStaminaRegenPauseSec: 0, autoAttackStaminaCost: 6,
    passiveWardInitKitId: null,
    cooldownBySlot: new Map(), chargesBySlot: new Map(),
  }

  const aiState = createEnemyCombatAiState({
    tier, templateId: options?.isBoss ? 'boss_tam_ma_tong_su' : 'son_tac_bc003',
    attackStyle: options?.attackStyle ?? 'melee', jx1Auras: options?.jx1Auras, element: 'metal',
  })
  const enemy: WorldEnemyActor = {
    id: 'enemy_hook_1', kind: 'enemy_actor', bodyRadiusPx: 16,
    spawnSpec: {
      ...STARTER_ZONE_SPAWNS[0]!, tier, position: { ...ePos },
      attackRangePx: options?.attackStyle === 'ranged' ? 220 : 80, aggroRadiusPx: 260, leashRadiusPx: 450,
    },
    attackStyle: options?.attackStyle ?? 'melee',
    jx1Auras: options?.jx1Auras,
    dropTable: [{ materialId: 'quang_sat', minQty: 2, maxQty: 2, dropChance01: 1.0 }],
    combatEntity: eEnt, position: { ...ePos }, homePosition: { ...ePos },
    patrolWaypoints: [{ ...ePos }], displayName: 'Hook Enemy', facing: 'west', aimAngleRad: Math.PI,
    actorState: 'chase', patrolWaypointIndex: 0, patrolWaitUntilMs: 0, basicCooldownRemainingSec: 0,
    windupElapsedSec: 0, windupDurationSec: 0.35, attackRecoverySec: 0, lastPathProgressAtMs: 0,
    lastProgressDistPx: 50, lastCombatTimestampMs: 0, hitFlashRemainingMs: 0,
    breakGauge: 200, maxBreakGauge: 200, aiState,
  }

  const playerSlice: PlayerSlice = {
    realmId: 'postnatal', sectId: null, baseStats: { ...DEFAULT_FIVE_BASE_STATS },
    insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0,
    chuThienRemainderSeconds: 0, insightPerSecondBase: 1, staminaCurrent: 120,
    staminaMax: 120, staminaLastRefillMs: 0, spritePackId: 'vo_mon_nam',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID, position: { ...pPos }, facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID], unlockedRelayStationIds: [],
    storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
  }
  const vfx: SkillVfxEvent[] = []
  let seq = 0
  return { hitPipeline, timedStatuses, projectiles, collisionWorld, player, enemy, playerSlice, worldSlice, vfx, nextSeq: () => ++seq }
}

describe('WorldCombatEnemyHooksHelper & HitResolver enemy hooks', () => {
  it('resolves mixed-map safe regions and leashes chasing enemies when player enters sanctuary', () => {
    expect(resolvePlayerSafeRegion(STARTER_ZONE_DEF, { x: 2162, y: 1358 })).toBe(true)
    expect(resolvePlayerSafeRegion(STARTER_ZONE_DEF, { x: 3294, y: 1275 })).toBe(false)

    const fx = makeHookTestHarness({ playerPos: { x: 2162, y: 1358 }, enemyPos: { x: 3250, y: 1275 } })
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 1000, zone: STARTER_ZONE_DEF, player: fx.player, enemies: [fx.enemy],
      collisionWorld: fx.collisionWorld, projectiles: fx.projectiles, timedStatuses: fx.timedStatuses,
      vitals: fx.hitPipeline.vitals, playerSlice: fx.playerSlice, worldSlice: fx.worldSlice,
      nextSeq: fx.nextSeq, pushVfx: (e) => fx.vfx.push(e), pushAudio: () => {},
      onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
    })
    expect(fx.enemy.actorState).toBe('leash')
  })

  it('spawns hostile projectiles on ranged windup, pulses doc_vu poison via EntityVitalsSystem, and fires Boss Phase 2 shockwave', () => {
    // 1) Ranged enemy spawns hostile projectile via onEnemyFireProjectile
    const rangedFx = makeHookTestHarness({ attackStyle: 'ranged', playerPos: { x: 3294, y: 1275 }, enemyPos: { x: 3450, y: 1275 } })
    rangedFx.enemy.basicCooldownRemainingSec = 0
    for (let i = 0; i < 12; i += 1) {
      stepWorldEnemyAiWithHooks({
        dtSeconds: 0.05, nowMs: 1000 + i * 50, zone: STARTER_ZONE_DEF, player: rangedFx.player, enemies: [rangedFx.enemy],
        collisionWorld: rangedFx.collisionWorld, projectiles: rangedFx.projectiles, timedStatuses: rangedFx.timedStatuses,
        vitals: rangedFx.hitPipeline.vitals, playerSlice: rangedFx.playerSlice, worldSlice: rangedFx.worldSlice,
        nextSeq: rangedFx.nextSeq, pushVfx: (e) => rangedFx.vfx.push(e), pushAudio: () => {},
        onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
      })
      if (rangedFx.projectiles.getActiveCount() > 0) break
    }
    expect(rangedFx.projectiles.getActiveCount()).toBeGreaterThan(0)

    // 2) doc_vu poison aura damages player strictly through EntityVitalsSystem
    const docFx = makeHookTestHarness({ jx1Auras: ['doc_vu'] })
    const hpBeforePoison = docFx.player.combatEntity.currentHp
    docFx.enemy.aiState!.auraPulseCooldownSec = 0.02
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 2000, zone: STARTER_ZONE_DEF, player: docFx.player, enemies: [docFx.enemy],
      collisionWorld: docFx.collisionWorld, projectiles: docFx.projectiles, timedStatuses: docFx.timedStatuses,
      vitals: docFx.hitPipeline.vitals, playerSlice: docFx.playerSlice, worldSlice: docFx.worldSlice,
      nextSeq: docFx.nextSeq, pushVfx: (e) => docFx.vfx.push(e), pushAudio: () => {},
      onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
    })
    expect(docFx.player.combatEntity.currentHp).toBeLessThan(hpBeforePoison)
    expect(docFx.vfx.some((e) => e.burstKind === 'enemy_aura_doc_vu')).toBe(true)

    // 3) Boss <50% HP telegraphs a 0.85s 150px Phase 2 Bao Khi shockwave (0 instant damage), then detonates after 0.85s!
    const bossFx = makeHookTestHarness({ isBoss: true })
    bossFx.hitPipeline.vitals.applyDirectDamage(bossFx.enemy.combatEntity, Math.round(bossFx.enemy.combatEntity.maxHp * 0.6), 'damage', 'player')
    const hpBeforeShockwave = bossFx.player.combatEntity.currentHp
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 3000, zone: STARTER_ZONE_DEF, player: bossFx.player, enemies: [bossFx.enemy],
      collisionWorld: bossFx.collisionWorld, projectiles: bossFx.projectiles, timedStatuses: bossFx.timedStatuses,
      vitals: bossFx.hitPipeline.vitals, playerSlice: bossFx.playerSlice, worldSlice: bossFx.worldSlice,
      nextSeq: bossFx.nextSeq, pushVfx: (e) => bossFx.vfx.push(e), pushAudio: () => {},
      onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
    })
    expect(bossFx.enemy.aiState?.bossPhase).toBe(2)
    expect(bossFx.player.combatEntity.currentHp).toBe(hpBeforeShockwave) // Zero instant 0s damage!
    const teleEv = bossFx.vfx.find((e) => e.kind === 'telegraph' && e.burstKind === 'enemy_telegraph_crimson')
    expect(teleEv).toBeDefined()
    expect(teleEv!.radiusPx).toBe(150)
    expect(teleEv!.telegraphDurationMs).toBe(850)
    for (let k = 1; k <= 18; k += 1) {
      stepWorldEnemyAiWithHooks({
        dtSeconds: 0.05, nowMs: 3000 + k * 50, zone: STARTER_ZONE_DEF, player: bossFx.player, enemies: [bossFx.enemy],
        collisionWorld: bossFx.collisionWorld, projectiles: bossFx.projectiles, timedStatuses: bossFx.timedStatuses,
        vitals: bossFx.hitPipeline.vitals, playerSlice: bossFx.playerSlice, worldSlice: bossFx.worldSlice,
        nextSeq: bossFx.nextSeq, pushVfx: (e) => bossFx.vfx.push(e), pushAudio: () => {},
        onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
      })
    }
    expect(bossFx.player.combatEntity.currentHp).toBeLessThan(hpBeforeShockwave)
    const shockwaveEv = bossFx.vfx.find((e) => e.burstKind === 'boss_phase2_shockwave')
    expect(shockwaveEv).toBeDefined()
    expect(shockwaveEv!.radiusPx).toBe(150)
    expect(shockwaveEv!.worldScale).toBe(1.0)
  })

  it('wires Red telegraph hit damage, phan_chan reflect, and raw material drops on kill', () => {
    // 1) Red telegraph strike deals full incoming damage cleanly (no active parry bypass needed after [Q] retirement)
    const redFx = makeHookTestHarness({ isBoss: true })
    const hpBeforeRed = redFx.player.combatEntity.currentHp
    const redResolver = new WorldCombatHitResolver({
      hitPipeline: redFx.hitPipeline, settlement: new WorldCombatSettlement(redFx.hitPipeline.vitals),
      timedStatuses: redFx.timedStatuses, collisionWorld: redFx.collisionWorld, getEnemyTemplate: () => undefined,
      nextSeq: redFx.nextSeq, random: () => 0.1, pushVfx: (e) => redFx.vfx.push(e), pushAudio: () => {}, pushTelemetry: () => {},
    })
    redResolver.resolveEnemyStrike({
      enemy: redFx.enemy, allEnemies: [redFx.enemy], player: redFx.player,
      playerSlice: redFx.playerSlice, worldSlice: redFx.worldSlice, nowMs: 4500,
    })
    expect(redFx.player.combatEntity.currentHp).toBeLessThan(hpBeforeRed)

    // 3) phan_chan melee reflect damages player via EntityVitalsSystem on melee hit (0 on ranged)
    const refFx = makeHookTestHarness({ jx1Auras: ['phan_chan'] })
    const hpBeforeReflect = refFx.player.combatEntity.currentHp
    const rangedApplied = applyEnemyMeleeReflectIfActive({
      player: refFx.player, target: refFx.enemy, hpDamage: 200, isMelee: false,
      vitals: refFx.hitPipeline.vitals, minPlayerHp: 0, nextSeq: refFx.nextSeq, pushVfx: (e) => refFx.vfx.push(e),
    })
    expect(rangedApplied).toBe(0)
    const meleeApplied = applyEnemyMeleeReflectIfActive({
      player: refFx.player, target: refFx.enemy, hpDamage: 200, isMelee: true,
      vitals: refFx.hitPipeline.vitals, minPlayerHp: 0, nextSeq: refFx.nextSeq, pushVfx: (e) => refFx.vfx.push(e),
    })
    expect(meleeApplied).toBe(24) // 12% of 200
    expect(refFx.player.combatEntity.currentHp).toBe(hpBeforeReflect - 24)

    // 4) Raw material drops roll & emit on enemy defeat (0 finished gear drops)
    const dropFx = makeHookTestHarness()
    const onMaterialsDropped = vi.fn()
    const dropResolver = new WorldCombatHitResolver({
      hitPipeline: dropFx.hitPipeline, settlement: new WorldCombatSettlement(dropFx.hitPipeline.vitals),
      timedStatuses: dropFx.timedStatuses, collisionWorld: dropFx.collisionWorld, getEnemyTemplate: () => undefined,
      onMaterialsDropped, nextSeq: dropFx.nextSeq, random: () => 0.1,
      pushVfx: () => {}, pushAudio: () => {}, pushTelemetry: () => {},
    })
    dropFx.hitPipeline.vitals.applyDirectDamage(dropFx.enemy.combatEntity, dropFx.enemy.combatEntity.maxHp + 100, 'damage', 'player')
    dropResolver.settleEnemyDefeatIfDead('player', dropFx.enemy, [dropFx.enemy], dropFx.playerSlice, dropFx.worldSlice, 5000, VO_MON_SKILL_BY_SLOT.auto.element)
    expect(onMaterialsDropped).toHaveBeenCalledWith({ quang_sat: 2 })
    expect(rollAndEmitEnemyRawDrops({ target: dropFx.enemy, fortuneYieldBonusRate: 0, rng: () => 0.1 })).toEqual({ quang_sat: 2 })
  })

  it('fixes P1-6 venom ground zone anchoring & ranged boss ranges, P1-9 realm EXP, P2-2 lethal reflect, P2-3 projectile parry, P2-7 orphan pack', () => {
    // P1-6a: Ranged poison elite_red_venom_burst anchors at player.position and spawns persistent ground zone + ticks DoT!
    const venomFx = makeHookTestHarness({ attackStyle: 'ranged', jx1Auras: ['doc_vu'], playerPos: { x: 2620, y: 1107 }, enemyPos: { x: 2770, y: 1107 } })
    venomFx.enemy.aiState = createEnemyCombatAiState({ tier: 'elite', templateId: 'tinh_anh_doc_vu', attackStyle: 'ranged', jx1Auras: ['doc_vu'], element: 'wood' })
    const groundZones = new WorldGroundZoneSystem()
    const bridge = new WorldCombatActivityBridge()
    venomFx.enemy.aiState.skillCooldowns.elite_red_venom_burst = 0
    for (let i = 0; i < 30; i += 1) {
      stepWorldEnemyAiWithHooks({
        dtSeconds: 0.05, nowMs: 10_000 + i * 50, zone: STARTER_ZONE_DEF, player: venomFx.player, enemies: [venomFx.enemy],
        collisionWorld: venomFx.collisionWorld, projectiles: venomFx.projectiles, groundZones, timedStatuses: venomFx.timedStatuses,
        vitals: venomFx.hitPipeline.vitals, playerSlice: venomFx.playerSlice, worldSlice: venomFx.worldSlice,
        nextSeq: venomFx.nextSeq, pushVfx: (e) => venomFx.vfx.push(e), pushAudio: () => {},
        onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
        onSpawnHostileGroundZone: (ev) => bridge.registerHostileGroundZone(ev),
      })
      if (groundZones.getActiveCount() > 0) break
    }
    expect(groundZones.getActiveCount()).toBe(1)
    const spawnedZone = groundZones.getVisualStates()[0]!
    expect(spawnedZone.x).toBe(2620)
    expect(spawnedZone.y).toBe(1107)
    expect(spawnedZone.durationSec).toBeCloseTo(4.2, 1)
    const hpBeforeDot = venomFx.player.combatEntity.currentHp
    bridge.tickHostileGroundZones({
      dtSeconds: 1.05, player: venomFx.player, worldSlice: venomFx.worldSlice, vitals: venomFx.hitPipeline.vitals,
      timedStatuses: venomFx.timedStatuses, nextSeq: venomFx.nextSeq, pushVfx: (e) => venomFx.vfx.push(e), nowMs: 12_000,
    })
    expect(venomFx.player.combatEntity.currentHp).toBeLessThan(hpBeforeDot)

    // P1-6b: Ranged boss P1 skills have rangePx >= 225 so ranged bosses trigger skills from 215px!
    const rangedBossAi = createEnemyCombatAiState({ tier: 'boss', templateId: 'boss_gold_wood', attackStyle: 'ranged', element: 'wood' })
    for (const sk of rangedBossAi.skills.filter((s) => s.phaseMin === 1)) {
      expect(sk.rangePx).toBeGreaterThanOrEqual(225)
    }

    // P1-9: WorldCombatSpawnSync & HitResolver award Realm-scaled v3Profile.combatExpReward (GGM normal = 320, not static 72)
    const ggmSpec = { ...STARTER_ZONE_SPAWNS[0]!, spawnId: 'sp_ggm_exp', templateId: 'dao_khach_giang_ho', realmId: 'great_grandmaster' as const, zoneTierIndex: 3, count: 1 }
    const ggmActors = syncZoneEncounterSpawns({
      zone: STARTER_ZONE_DEF, specs: [ggmSpec], enemies: [], worldSlice: venomFx.worldSlice,
      collisionWorld: venomFx.collisionWorld, getEnemyTemplate: () => ({ templateId: 'dao_khach_giang_ho', displayName: 'GGM', baseStats: DEFAULT_FIVE_BASE_STATS, maxHpBonus: 0, speed: 98, combatExpReward: 72, isImmortalDummy: false }),
      clearSpawnSettlement: () => {}, nowMs: 1_000,
    })
    expect(ggmActors[0]!.combatExpReward).toBe(320)

    // P2-2: Lethal phan_chan reflect routes through tryTriggerLethalGuard & defeatTelemetry!
    const lethalFx = makeHookTestHarness({ jx1Auras: ['phan_chan'] })
    const defeatTelemetry = new CombatDefeatTelemetry()
    const guardSpy = vi.fn(() => false)
    applyEnemyMeleeReflectIfActive({
      player: lethalFx.player, target: lethalFx.enemy, hpDamage: lethalFx.player.combatEntity.maxHp * 20, isMelee: true,
      vitals: lethalFx.hitPipeline.vitals, minPlayerHp: 0, nextSeq: lethalFx.nextSeq, pushVfx: () => {},
      worldSlice: lethalFx.worldSlice, defeatTelemetry, tryTriggerLethalGuard: guardSpy, nowMs: 15_000,
    })
    expect(guardSpy).toHaveBeenCalledTimes(1)
    expect(defeatTelemetry.getLastDefeatReport()).not.toBeNull()

    // P2-7: Orphan projectile actor uses valid mob_son_tac_bc003 sprite pack
    const proj = venomFx.projectiles.spawnHostileProjectile({
      ownerId: 'dead_shooter', origin: { x: 2600, y: 1100 }, aimAngleRad: 0, speedPxPerSec: 360, baseDamage: 25,
    })
    const orphan = buildOrphanProjectileActor(proj, 'east', STARTER_ZONE_ID, 0, 16_000)
    expect(orphan.spawnSpec.spritePackId).toBe('mob_son_tac_bc003')
  })
})
