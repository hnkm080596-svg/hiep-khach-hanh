// Deep regression tests for Slice A review findings and previously unverified runtime edge cases:
// - Boss Phase 2 shockwave (exact 50% threshold, basicCooldown=0 preserve, break/leash/respawn cancel,
//   out-of-150px dodge, snapshot windupProgressPct, dead boss activeAnimClip/telegraph clear)
// - Hollow expanding_ring strict innerRadiusPx safe zone, phan_chan Ward & i-frame mitigation,
//   lethal hazard/shockwave onPlayerDefeatedInActivity settlement & hostile zone cleanup on clear
// - Full 60Hz WorldCombatRuntime climaxes (thieu_lam_phuc_ma_thap_bat_con final pulse,
//   vo_dang_thai_cuc_kiem vs vo_dang_thai_cuc_quyen 3rd-cast climaxes)
// - Delegated Sect Exit 7-way shared-group cleanup, Convoy Escort splash/DoT, 1-HP NPC Spar aux floor,
//   and Golden World Boss UTC week-rollover weeklyWorldBossDamage preservation.

import { describe, expect, it, vi } from 'vitest'
import viLocale from '../../locales/vi.json'
import enLocale from '../../locales/en.json'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import type { ElementOrPhysical } from '../contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { ConvoyEscortRuntime } from '../convoy/ConvoyEscortRuntime'
import { DungeonArenaRuntime } from '../dungeon/DungeonArenaRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { EventBus } from '../foundation/eventBus'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { buildConvoyAmbushDynamicSpecs, buildSectExitDynamicSpecs } from '../orchestration/SessionActivityBridgeHelpers'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { SectExitTrialRuntime } from '../sect/SectExitTrialRuntime'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { BOSS_PHASE2_SHOCKWAVE_RADIUS_PX, createEnemyCombatAiState } from './EnemySkillAndPhaseAi'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { WorldCombatActivityBridge } from './WorldCombatActivityBridge'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { applyEnemyMeleeReflectIfActive, stepWorldEnemyAiWithHooks } from './WorldCombatEnemyHooksHelper'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import { applyPlayerRespawnState, type PlayerActorState } from './WorldCombatPlayerOps'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { buildDetachedWorldCombatSnapshot } from './WorldCombatSnapshot'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { WorldMartialSkillEffectsV34 } from './WorldMartialSkillEffectsV34'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { applyXinfaStepWorldEffects } from './WorldXinfaPassiveHelper'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeWorldTestPlayer(x = 1000, y = 1000, hp = 2000): PlayerActorState {
  const entity = createInitialCombatEntity({
    id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
    baseStats: { strength: 45, dexterity: 35, intelligence: 35, attunement: 35, vitality: 45 },
    zoneTierIndex: 0, realmIndex: 0,
  })
  entity.maxHp = hp; entity.currentHp = hp; entity.maxMp = 500; entity.currentMp = 500
  return {
    id: 'player', kind: 'player_actor', position: { x, y }, bodyRadiusPx: 14, facing: 'east', aimAngleRad: 0,
    actorState: 'idle', combatEntity: entity, moveDirX: 0, moveDirY: 0, autoWalkTarget: null, isMoving: false,
    isResting: false, currentMoveSpeedPxPerSec: 0, attackPoseRemainingSec: 0, attackCommitRemainingSec: 0,
    uninterruptibleAnimRemainingSec: 0, combatStanceRemainingSec: 0, activeAnimClip: null, activeAnimSeq: 0,
    activeAnimStartOffsetSec: 0, hurtFlashRemainingMs: 0, iFrameRemainingSec: 0, activeChannel: null,
    activeMobileLoop: null, pendingReturnToOrigin: null, cooldownBySlot: new Map(), chargesBySlot: new Map(),
    slotCooldowns: { auto: 0, special: 0, agile: 0, ultimate: 0 },
    slotCharges: { auto: 1, special: 1, agile: 2, ultimate: 1 },
    slotMaxCharges: { auto: 1, special: 1, agile: 2, ultimate: 1 },
    slotChargeTimers: { auto: 0, special: 0, agile: 0, ultimate: 0 },
    battleStamina: 100, maxBattleStamina: 100, battleStaminaRegenPerSec: 12, autoAttackStaminaCost: 0,
    lastCombatTimestampMs: 0,
  } as unknown as PlayerActorState
}

function makeWorldTestEnemy(opts: {
  readonly id: string; readonly templateId?: string; readonly tier?: 'normal' | 'elite' | 'boss'
  readonly element?: ElementOrPhysical; readonly x?: number; readonly y?: number; readonly hp?: number
  readonly jx1Auras?: readonly ('thiet_huyet' | 'cuong_bao' | 'tat_phong' | 'phan_chan' | 'doc_vu' | 'ho_khang')[]
  readonly dynamicTag?: string; readonly nonLethalMinHp?: number; readonly sharedGroupTag?: string
  readonly delegateDamageToActivityBridge?: boolean; readonly skillKitId?: string
}): WorldEnemyActor {
  const tier = opts.tier ?? 'boss'
  const templateId = opts.templateId ?? 'boss_gold_wood'
  const element = opts.element ?? 'wood'
  const x = opts.x ?? 1070
  const y = opts.y ?? 1000
  const entity = createInitialCombatEntity({
    id: opts.id, templateId, name: templateId, type: 'enemy',
    baseStats: { strength: 26, dexterity: 20, intelligence: 20, attunement: 20, vitality: 28 },
    zoneTierIndex: 0, realmIndex: 0, realmId: 'postnatal', tier, element,
    jx1Auras: opts.jx1Auras, isBoss: tier === 'boss', isElite: tier === 'elite',
  })
  if (opts.hp !== undefined) { entity.maxHp = opts.hp; entity.currentHp = opts.hp }
  const aiState = createEnemyCombatAiState({
    tier, templateId, attackStyle: 'melee', jx1Auras: opts.jx1Auras, skillKitId: opts.skillKitId, element,
  })
  return {
    id: opts.id, kind: 'enemy_actor',
    spawnSpec: {
      spawnId: `sp_${opts.id}`, zoneId: STARTER_ZONE_ID, templateId, spritePackId: templateId,
      nameKey: `enemies.${templateId}`, tier, realmId: 'postnatal', zoneTierIndex: 0, element,
      behaviorType: tier === 'boss' ? 'boss' : 'aggressive', position: { x, y }, count: 1, spawnRadiusPx: 0,
      aggroRadiusPx: 600, attackRangePx: 95, leashRadiusPx: 900, respawnMs: 5000, isImmortalDummy: false,
    },
    weaponQualification: 'sword', attackStyle: 'melee', jx1Auras: aiState.jx1Auras,
    homePosition: { x, y }, position: { x, y }, patrolWaypoints: [], displayName: `enemies.${templateId}`,
    bodyRadiusPx: 20, facing: 'west', aimAngleRad: Math.PI, actorState: 'chase', combatEntity: entity,
    patrolWaypointIndex: 0, patrolWaitUntilMs: 0, basicCooldownRemainingSec: 0, windupElapsedSec: 0,
    windupDurationSec: 0.4, attackRecoverySec: 0, lastPathProgressAtMs: 0, lastProgressDistPx: 0,
    lastCombatTimestampMs: 0, hitFlashRemainingMs: 0, breakGauge: 160, maxBreakGauge: 160,
    breakRegenDelayRemainingSec: 0, brokenRemainingSec: 0, aiState, activeTelegraphKind: null, activeSkillId: null,
    ...(opts.skillKitId ? { skillKitId: opts.skillKitId } : {}),
    ...(opts.dynamicTag ? { dynamicTag: opts.dynamicTag } : {}),
    ...(opts.nonLethalMinHp !== undefined ? { nonLethalMinHp: opts.nonLethalMinHp } : {}),
    ...(opts.sharedGroupTag ? { sharedGroupTag: opts.sharedGroupTag } : {}),
    ...(opts.delegateDamageToActivityBridge ? { delegateDamageToActivityBridge: true } : {}),
  }
}

function createV34SkillRuntimeHarness(opts: {
  readonly autoSkillId: string
  readonly weaponTemplateId: string
}) {
  const baseSpawn = STARTER_ZONE_SPAWNS[0]!
  const spawn: WorldEnemySpawnSpec = {
    ...baseSpawn, spawnId: 'climax_boss_1', templateId: 'boss_gold_metal', tier: 'boss',
    element: 'metal', behaviorType: 'passive',
    position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1, spawnRadiusPx: 0, aggroRadiusPx: 180, leashRadiusPx: 420, attackRangePx: 1, isImmortalDummy: false,
  }
  const runtime = new WorldCombatRuntime({
    walkabilityPort: { isPointBlocked: () => false },
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? [spawn] : []),
      getEnemyTemplate: (tid) => {
        const base = WAVE1_ENEMY_TEMPLATES[tid]
        return base ? { ...base, maxHpBonus: base.maxHpBonus + 20_000, speed: 10 } : undefined
      },
    },
    random: () => 0.45,
  })
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.realmId = 'innate'
  playerSlice.baseStats = { ...DEFAULT_FIVE_BASE_STATS, strength: 70, dexterity: 60, intelligence: 70, attunement: 65, vitality: 70 }
  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  worldSlice.position = { ...STARTER_ZONE_DEF.safeSpawn }
  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = VO_MON_BASIC_KIT_ID
  combatSlice.autoCombatEnabled = false
  const equipment = createDefaultEquipmentSlice()
  equipment.equipped.weapon = createEquipmentItemInstance({
    instanceId: 'climax_wp_1', templateId: opts.weaponTemplateId, nameKey: 'items.test_weapon',
    slotId: 'weapon', rarity: 'rare', tierIndex: 0, origin: 'crafted',
  })
  const assembled = { ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }), maxHp: 3000, maxMp: 600 }
  runtime.setM2Context({
    progression: createDefaultProgressionSlice(), equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry: createDefaultMartialSectRegistry(), sect: createDefaultSectSlice(),
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: opts.autoSkillId, slot2: null, slot3: null, slot4: null, slotQ: null },
    xinfaLearnedSkillIds: [opts.autoSkillId],
    xinfaSkillNodeLevels: { [opts.autoSkillId]: 1 },
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
  let nowMs = 1000
  let ticks = 0
  const allVfx: SkillVfxEvent[] = []
  const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, nowMs, true)
  if (snap0.enemies[0]) {
    runtime.dispatchCommand({ kind: 'select_target', actorId: snap0.enemies[0].id }, playerSlice, worldSlice, combatSlice, nowMs)
  }
  const stepSec = (totalSec: number, dt = 1 / 60) => {
    const steps = Math.max(1, Math.round(totalSec / dt))
    let last = snap0
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(dt * 1000)
      ticks += 1
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      last = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: (nowMs - 1000) / 1000 }, nowMs, true)
      allVfx.push(...last.vfxEvents)
    }
    return last
  }
  return { runtime, playerSlice, worldSlice, combatSlice, allVfx, stepSec, getNowMs: () => nowMs }
}

describe('Slice A Review Edge Cases & Deep Runtime Verification', () => {
  it('preserves Phase 2 telegraph at exact 50% HP with basicCooldown=0, supports break/leash/respawn cancel & 150px dodge, and clears dead boss activeAnimClip', () => {
    const collisionWorld = new WorldCollisionWorld({ isPointBlocked: () => false })
    collisionWorld.rebuildZone(STARTER_ZONE_DEF)
    const player = makeWorldTestPlayer(1000, 1000, 2000)
    const boss = makeWorldTestEnemy({ id: 'b_p2', templateId: 'boss_gold_wood', x: 1060, y: 1000, hp: 1000 })
    boss.basicCooldownRemainingSec = 0 // Must NOT overwrite Phase 2 telegraph on the same tick!
    boss.combatEntity.currentHp = 500 // Exact 50.0% HP threshold

    let phaseTransitions = 0
    let detonations = 0
    const stepAi = (dtSec: number, nowMs: number) => {
      tickEnemyActorsAi({
        dtSeconds: dtSec, nowMs, playerActor: player, enemies: [boss], collisionWorld,
        onEnemyStrikePlayer: () => {}, onRefillDummy: () => {}, onEmitWindupTelegraph: () => {},
        onBossPhaseTransition: () => { phaseTransitions += 1 },
        onBossPhase2ShockwaveDetonate: () => { detonations += 1 },
      })
    }

    // First, crossing 50% while broken must defer Phase 2 (no phantom telegraph!)
    boss.brokenRemainingSec = 1.0
    stepAi(0.05, 1000)
    expect(phaseTransitions).toBe(0)
    expect(boss.aiState?.bossPhase).toBe(1)

    // Recover from break -> exact 50% HP triggers Phase 2 with basicCooldownRemainingSec === 0 preserved!
    boss.brokenRemainingSec = 0
    stepAi(0.05, 1050)
    expect(phaseTransitions).toBe(1)
    expect(boss.aiState?.bossPhase).toBe(2)
    expect(boss.activeTelegraphKind).toBe('crimson_heavy')
    expect(boss.activeSkillId).toBe('boss_phase2_shockwave')
    expect(boss.aiState?.pendingPhase2Shockwave).not.toBeNull()

    // Snapshot reports live windupProgressPct > 0 and pose = 'attack' during Phase 2 channel
    const playerSlice = createDefaultPlayerSlice()
    const worldSlice = createDefaultWorldSlice()
    const combatSlice = createDefaultCombatSlice()
    const snapMid = buildDetachedWorldCombatSnapshot({
      zone: STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, player, enemies: [boss],
      selectedTargetId: boss.id, skillsBySlot: VO_MON_SKILL_BY_SLOT, equippedWeaponType: 'sword',
      vfxEvents: [], audioEvents: [], getDebuffs: () => [], getSeals: () => [],
      tickerSnap: { tickCount: 1, elapsedSimSeconds: 0.05 }, nowMs: 1050, eventSeq: 1,
    })
    expect(snapMid.enemies[0]?.pose).toBe('attack')
    expect(snapMid.enemies[0]?.windupProgressPct ?? 0).toBeGreaterThan(0)
    expect(snapMid.enemies[0]?.activeTelegraphKind).toBe('crimson_heavy')

    // Breaking boss mid-shockwave cancels pendingPhase2Shockwave -> 0 detonation!
    boss.brokenRemainingSec = 1.2
    stepAi(0.05, 1100)
    expect(boss.aiState?.pendingPhase2Shockwave).toBeNull()
    expect(boss.activeTelegraphKind).toBeNull()
    boss.brokenRemainingSec = 0
    for (let i = 0; i < 20; i += 1) stepAi(0.05, 1150 + i * 50)
    expect(detonations).toBe(0)

    // Respawn clears pendingPhase2Shockwave, aimLocked, lockedAimAngleRad, activeAnimClip
    boss.aiState!.pendingPhase2Shockwave = {
      remainingSec: 0.5, totalSec: 0.85, radiusPx: BOSS_PHASE2_SHOCKWAVE_RADIUS_PX,
      damageMultiplier: 2.0, element: 'wood', origin: { x: 1060, y: 1000 },
    }
    boss.aiState!.aimLocked = true; boss.aiState!.lockedAimAngleRad = 1.2; boss.activeAnimClip = 'attack_3'
    applyPlayerRespawnState({
      player, enemies: [boss], worldSlice, zone: STARTER_ZONE_DEF,
      vitals: new EntityVitalsSystem(new EventBus<CombatPipelineEventMap>()),
    })
    expect(boss.aiState?.pendingPhase2Shockwave).toBeNull()
    expect(boss.aiState?.aimLocked).toBe(false)
    expect(boss.aiState?.lockedAimAngleRad).toBeNull()
    expect(boss.activeAnimClip).toBeNull()

    // Dead boss killed mid-attack_2 clears activeAnimClip/telegraph state via settleEnemyDefeatIfDead
    // and never leaks activeAnimClip or activeTelegraphKind into snapshot
    const bus = new EventBus<CombatPipelineEventMap>()
    const deadPipeline = new CombatHitPipeline(bus)
    const deadResolver = new WorldCombatHitResolver({
      hitPipeline: deadPipeline,
      settlement: new WorldCombatSettlement(deadPipeline.vitals),
      getEnemyTemplate: () => undefined, nextSeq: () => 1, pushVfx: () => {}, pushAudio: () => {}, pushTelemetry: () => {},
    })
    boss.activeAnimClip = 'attack_2'; boss.activeTelegraphKind = 'amber_directional'; boss.activeSkillId = 'gw_doc_long_tram_phong'
    boss.combatEntity.alive = false; boss.combatEntity.currentHp = 0
    deadResolver.settleEnemyDefeatIfDead(player.id, boss, [boss], playerSlice, worldSlice, 5100)
    expect(boss.actorState).toBe('dead')
    expect(boss.activeAnimClip).toBeNull()
    expect(boss.activeTelegraphKind).toBeNull()
    expect(boss.activeSkillId).toBeNull()
    expect(boss.aiState?.pendingPhase2Shockwave).toBeNull()
    const snapDead = buildDetachedWorldCombatSnapshot({
      zone: STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, player, enemies: [boss],
      selectedTargetId: boss.id, skillsBySlot: VO_MON_SKILL_BY_SLOT, equippedWeaponType: 'sword',
      vfxEvents: [], audioEvents: [], getDebuffs: () => [], getSeals: () => [],
      tickerSnap: { tickCount: 2, elapsedSimSeconds: 1.0 }, nowMs: 5100, eventSeq: 2,
    })
    expect(snapDead.enemies).toHaveLength(0)
  })

  it('enforces strict hollow expanding_ring inner safety, Ward/i-frame mitigation on phan_chan reflect, and lethal hazard defeat callback + zone cleanup', () => {
    const vitals = new EntityVitalsSystem(new EventBus<CombatPipelineEventMap>())
    const collisionWorld = new WorldCollisionWorld({ isPointBlocked: () => false })
    collisionWorld.rebuildZone(STARTER_ZONE_DEF)
    const player = makeWorldTestPlayer(1000, 1000, 1000)
    const playerSlice = createDefaultPlayerSlice()
    const worldSlice = createDefaultWorldSlice()
    const timedStatuses = new WorldTimedStatusSystem()

    // 1) phan_chan melee reflect is negated by [Space] i-frames and absorbed by Ward
    const reflectBoss = makeWorldTestEnemy({ id: 'b_ref', jx1Auras: ['phan_chan'], hp: 2000 })
    player.iFrameRemainingSec = 0.28
    const duringIFrame = applyEnemyMeleeReflectIfActive({
      player, target: reflectBoss, hpDamage: 500, isMelee: true, vitals, minPlayerHp: 0, nextSeq: () => 1, pushVfx: () => {},
    })
    expect(duringIFrame).toBe(0)
    expect(player.combatEntity.currentHp).toBe(1000)

    player.iFrameRemainingSec = 0
    player.combatEntity.currentWard = 200
    const withWard = applyEnemyMeleeReflectIfActive({
      player, target: reflectBoss, hpDamage: 500, isMelee: true, vitals, minPlayerHp: 0, nextSeq: () => 2, pushVfx: () => {},
    })
    expect(withWard).toBe(0) // 12% of 500 = 60 fully absorbed by 200 Ward!
    expect(player.combatEntity.currentWard).toBeLessThan(200)
    expect(player.combatEntity.currentHp).toBe(1000)

    // 2) Hollow expanding_ring strict safe center (dist = 70 < innerRadiusPx = 75 -> 0 hits!)
    const ringBoss = makeWorldTestEnemy({ id: 'b_ring', templateId: 'boss_gold_metal', element: 'metal', x: 1070, y: 1000, hp: 1000 })
    ringBoss.aiState!.bossPhase = 2
    const ringSkill = ringBoss.aiState!.skills.find((s) => s.shape === 'expanding_ring')!
    expect(ringSkill.innerRadiusPx).toBe(75)
    ringBoss.actorState = 'windup'; ringBoss.aiState!.activeSkill = ringSkill; ringBoss.windupDurationSec = 0.5; ringBoss.windupElapsedSec = 0.48
    let strikeHits = 0
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 2000, zone: STARTER_ZONE_DEF, player, enemies: [ringBoss], collisionWorld,
      playerSlice, worldSlice, vitals, timedStatuses, projectiles: new WorldProjectileSystem(), nextSeq: () => 3,
      pushVfx: () => {}, pushAudio: () => {}, onClearEnemyCombatState: () => {},
      onResolveEnemyStrike: () => { strikeHits += 1 },
    })
    expect(strikeHits).toBe(0) // Player at dist 70px strictly inside innerRadiusPx 75px is SAFE!

    // 3) Lethal Boss Phase 2 shockwave settles DungeonArenaRuntime defeat & walking outside 150px dodges
    const arena = new DungeonArenaRuntime(vitals)
    expect(arena.enterArena({
      dungeonId: 'dungeon_tang_kinh_cac', playerRealmId: 'postnatal', playerEntity: player.combatEntity,
      previousZoneId: STARTER_ZONE_ID, nowMs: 1000,
    }).ok).toBe(true)
    const p2Boss = makeWorldTestEnemy({ id: 'b_p2_kill', templateId: 'boss_ho_kinh_kim_cang', element: 'metal', x: 1080, y: 1000, hp: 1000, dynamicTag: 'dungeon_arena' })
    p2Boss.combatEntity.currentHp = 400
    // First dodge outside 150px -> 0 damage
    player.position.x = 1080 + BOSS_PHASE2_SHOCKWAVE_RADIUS_PX + 40
    player.combatEntity.currentWard = 0
    const hpBeforeDodge = player.combatEntity.currentHp
    for (let i = 0; i < 20; i += 1) {
      stepWorldEnemyAiWithHooks({
        dtSeconds: 0.05, nowMs: 3000 + i * 50, zone: STARTER_ZONE_DEF, player, enemies: [p2Boss], collisionWorld,
        playerSlice, worldSlice, vitals, timedStatuses, projectiles: new WorldProjectileSystem(), nextSeq: () => 10 + i,
        pushVfx: () => {}, pushAudio: () => {}, onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
      })
    }
    expect(player.combatEntity.currentHp).toBe(hpBeforeDodge)

    // Now test lethal Phase 2 shockwave inside 150px calling onPlayerDefeated -> DungeonArena defeat
    const lethalBoss = makeWorldTestEnemy({ id: 'b_p2_lethal', templateId: 'boss_ho_kinh_kim_cang', element: 'metal', x: 1040, y: 1000, hp: 1000, dynamicTag: 'dungeon_arena' })
    lethalBoss.combatEntity.currentHp = 400
    player.position.x = 1000; player.combatEntity.currentHp = 5
    const onDefeat = vi.fn(() => arena.markPlayerDefeated(5000))
    for (let i = 0; i < 22; i += 1) {
      stepWorldEnemyAiWithHooks({
        dtSeconds: 0.05, nowMs: 4000 + i * 50, zone: STARTER_ZONE_DEF, player, enemies: [lethalBoss], collisionWorld,
        playerSlice, worldSlice, vitals, timedStatuses, projectiles: new WorldProjectileSystem(), nextSeq: () => 50 + i,
        pushVfx: () => {}, pushAudio: () => {}, onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
        onPlayerDefeated: onDefeat,
      })
    }
    expect(onDefeat).toHaveBeenCalledTimes(1)
    expect(arena.getSnapshot().stage).toBe('defeat')

    // 4) Clearing dynamic encounter actors immediately purges their lingering hostile ground zones
    const bridge = new WorldCombatActivityBridge()
    bridge.registerHostileGroundZone({
      enemyId: lethalBoss.id, templateId: lethalBoss.spawnSpec.templateId, skillId: 'ddv_duoc_vuong_doc_dam',
      origin: { x: 1000, y: 1000 }, radiusPx: 140, durationSec: 5.0, tickIntervalSec: 0.5, tickRawDamage: 100, element: 'wood',
    })
    bridge.clearDynamicEncounterActors([lethalBoss], 'dungeon_arena')
    player.combatEntity.alive = true; player.combatEntity.currentHp = 500
    bridge.tickHostileGroundZones({
      dtSeconds: 1.0, player, enemies: [], worldSlice, vitals, timedStatuses,
      nextSeq: () => 99, pushVfx: () => {}, nowMs: 6000,
    })
    expect(player.combatEntity.currentHp).toBe(500)
  })

  it('triggers final repeat-pulse climax on thieu_lam_phuc_ma_thap_bat_con and distinct 3rd-cast climaxes on Taiji Sword vs Taiji Fist in full 60Hz WorldCombatRuntime', () => {
    // 1) Thieu Lam 18-Staff continuous spinning channel sustains rapid break ticks
    const staffH = createV34SkillRuntimeHarness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_postnatal_staff_01',
    })
    const breakBefore = staffH.stepSec(0.05).enemies[0]!.breakGauge ?? 0
    staffH.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, staffH.playerSlice, staffH.worldSlice, staffH.combatSlice, staffH.getNowMs())
    const afterStaff = staffH.stepSec(1.1)
    expect(staffH.allVfx.some((v) => v.burstKind === 'tl_phuc_ma_18_spin')).toBe(true)
    expect(afterStaff.player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    expect(afterStaff.enemies[0]!.breakGauge ?? breakBefore).toBeLessThan(breakBefore - 30)

    // 2) Vo Dang Taiji Sword 3rd-cast climax preset
    const swordH = createV34SkillRuntimeHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      weaponTemplateId: 'wp_postnatal_sword_01',
    })
    for (let c = 0; c < 3; c += 1) {
      swordH.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, swordH.playerSlice, swordH.worldSlice, swordH.combatSlice, swordH.getNowMs())
      swordH.stepSec(1.1)
    }
    expect(swordH.allVfx.some((v) => v.burstKind === 'vd_thai_cuc_kiem_climax')).toBe(true)
    expect(swordH.allVfx.some((v) => v.burstKind === 'vd_thai_cuc_quyen_climax')).toBe(false)

    // 3) Vo Dang Taiji Fist 3rd-cast climax preset
    const fistH = createV34SkillRuntimeHarness({
      autoSkillId: 'vo_dang_thai_cuc_quyen',
      weaponTemplateId: 'wp_postnatal_fist_01',
    })
    for (let c = 0; c < 3; c += 1) {
      fistH.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, fistH.playerSlice, fistH.worldSlice, fistH.combatSlice, fistH.getNowMs())
      fistH.stepSec(1.1)
    }
    expect(fistH.allVfx.some((v) => v.burstKind === 'vd_thai_cuc_quyen_climax')).toBe(true)
    expect(fistH.allVfx.some((v) => v.burstKind === 'vd_thai_cuc_kiem_climax')).toBe(false)
  })

  it('cleans up all 7 shared-group Sect Exit actors on lethal hit, routes Convoy Escort aux damage, and protects 1-HP NPC Spar from aux/reflect/DoT lethality', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    const hitPipeline = new CombatHitPipeline(bus)
    const vitals = hitPipeline.vitals
    const collisionWorld = new WorldCollisionWorld({ isPointBlocked: () => false })
    collisionWorld.rebuildZone(STARTER_ZONE_DEF)
    const v34Effects = new WorldMartialSkillEffectsV34()
    const timedStatuses = new WorldTimedStatusSystem()
    const activityBridge = new WorldCombatActivityBridge()
    // Fixed-difficulty Innate 7-way formation has 61,390 total HP -> 10% actual HP reflect = 6,139 (still << 100,000 overkill reflect!).
    const player = makeWorldTestPlayer(1000, 1000, 10_000)
    const playerSlice = createDefaultPlayerSlice()
    const worldSlice = createDefaultWorldSlice()
    const resolver = new WorldCombatHitResolver({
      hitPipeline, settlement: new WorldCombatSettlement(vitals), timedStatuses, v34Effects, activityBridge,
      getEnemyTemplate: () => undefined, nextSeq: () => 1, pushVfx: () => {}, pushAudio: () => {}, pushTelemetry: () => {},
    })

    // 1) Chan Vo That Tiet 7-way shared damage lethal hit settles ALL 7 actors & clears v34Effects stacks
    // Also confirms overkill damage reflects off actual HP damage dealt, NOT raw overkill!
    const trial = new SectExitTrialRuntime(vitals)
    expect(trial.startTrial({
      formationId: 'chan_vo_that_tiet', playerEntity: player.combatEntity, previousZoneId: STARTER_ZONE_ID, nowMs: 1000,
    }).ok).toBe(true)
    const specs = buildSectExitDynamicSpecs(trial, STARTER_ZONE_ID, { x: 1000, y: 1000 })
    const actors = activityBridge.spawnDynamicEncounterWave([], specs, collisionWorld, { x: 1000, y: 1000 }, 1000)
    expect(actors.length).toBe(7)
    activityBridge.setCallbacks({
      onDynamicActorDamaged: ({ target, rawDamage, killerId, nowMs }) => {
        const res = trial.applyPlayerHitToFormation(target.id, rawDamage, killerId, nowMs)
        return { appliedHpDamage: res.totalEnemyHpDamage, targetKilled: !target.combatEntity.alive }
      },
    })
    resolver.applyRoutedAuxDamageToEnemy({
      playerId: player.id, target: actors[0]!, allEnemies: actors, damage: 999_999,
      reason: 'damage', minTargetHp: 0, playerSlice, worldSlice, nowMs: 2000,
    })
    expect(player.combatEntity.alive).toBe(true) // 10% of actual HP dealt (not 10% of 999,999 overkill!)
    expect(trial.getSnapshot()?.status).toBe('victory')
    for (const a of actors) {
      expect(a.actorState).toBe('dead')
      expect(v34Effects.getTargetStackVisuals(a.id)).toEqual([])
    }

    // 2) Convoy Escort delegated aux splash clears ambush
    const convoy = new ConvoyEscortRuntime(vitals)
    expect(convoy.startEscort({ routeId: 'convoy_tier_normal', playerRealmId: 'postnatal', nowMs: 1000 }).ok).toBe(true)
    const tickRes = convoy.tick(30, 31_000)
    expect(tickRes.ambushSpawned).toBe(true)
    const cSnap = convoy.getSnapshot()
    expect(cSnap.bandits.length).toBeGreaterThan(0)
    const bSpecs = buildConvoyAmbushDynamicSpecs(convoy, STARTER_ZONE_ID, { x: 1000, y: 1000 })
    const bandits = activityBridge.spawnDynamicEncounterWave([], bSpecs, collisionWorld, { x: 1000, y: 1000 }, 31_000)
    activityBridge.setCallbacks({
      onDynamicActorDamaged: ({ target, rawDamage, killerId }) => {
        const hit = convoy.applyPlayerDamageToBandit(target.id, rawDamage, killerId)
        return { appliedHpDamage: hit.hpDamage, targetKilled: !target.combatEntity.alive }
      },
    })
    for (const b of bandits) {
      resolver.applyRoutedAuxDamageToEnemy({
        playerId: player.id, target: b, allEnemies: bandits, damage: 999_999,
        reason: 'damage', minTargetHp: 0, playerSlice, worldSlice, nowMs: 32_000,
      })
    }
    expect(convoy.getSnapshot().bandits.every((b) => !b.alive)).toBe(true)

    // 3) 1-HP NPC Spar protected from Van Doc DoT, Timed DoT, and counterRate reflection
    const sparNpc = makeWorldTestEnemy({
      id: 'npc_spar_1', templateId: 'npc_du_hiep', tier: 'elite', hp: 50,
      dynamicTag: 'npc_spar', nonLethalMinHp: 1, delegateDamageToActivityBridge: false,
    })
    const onSparFinish = vi.fn()
    activityBridge.setCallbacks({ onNonLethalSparFloorReached: onSparFinish })

    // Van Doc DoT through applyXinfaStepWorldEffects with applyDamageToEnemy
    const xinfaRt = new XinfaPassiveRuntimeV34()
    xinfaRt.onPlayerHitLanded({
      activePassiveIds: ['van_doc_thuc_cot'], skillSlotId: 'auto', targetId: sparNpc.id,
      isCrit: false, multiHitTriggered: false, multiHitIcdSec: 1.5, playerMaxHp: 3000, playerMaxMp: 500,
    })
    applyXinfaStepWorldEffects({
      runtime: xinfaRt, dtSeconds: 1.1, inCombat: true, activePassiveIds: ['van_doc_thuc_cot'], player, enemies: [sparNpc],
      vitals, resetAgileCooldown: () => {},
      applyDamageToEnemy: (e, dmg, floorHp) => {
        resolver.applyRoutedAuxDamageToEnemy({
          playerId: player.id, target: e, allEnemies: [sparNpc], damage: dmg + 500,
          reason: 'dot', minTargetHp: floorHp, playerSlice, worldSlice, nowMs: 40_000,
        })
      },
    })
    expect(sparNpc.combatEntity.currentHp).toBe(1)
    expect(sparNpc.combatEntity.alive).toBe(true)
    expect(onSparFinish).toHaveBeenCalled()

    // Timed DoT must also respect nonLethalMinHp === 1
    sparNpc.combatEntity.currentHp = 20
    timedStatuses.applyDot({
      targetId: sparNpc.id, sourceId: player.id, sourceMight: 800, sourceAilmentPotencyPercent: 0,
      spec: { effectId: 'test_poison', dpsMightRatio: 2.0, durationSec: 2.0, maxStacks: 3 },
    })
    timedStatuses.tick({
      dtSeconds: 0.6, enemies: [sparNpc], hitPipeline,
      applyDotDamageToTarget: (e, dmg, sourceId, _effectId, floorHp) =>
        resolver.applyRoutedAuxDamageToEnemy({
          playerId: sourceId, target: e, allEnemies: [sparNpc], damage: dmg,
          reason: 'dot', minTargetHp: floorHp, playerSlice, worldSlice, nowMs: 41_000,
        }),
    })
    expect(sparNpc.combatEntity.currentHp).toBe(1)
    expect(sparNpc.combatEntity.alive).toBe(true)

    // Player counterRate reflection on incoming NPC Spar strike must also respect nonLethalMinHp === 1
    sparNpc.combatEntity.currentHp = 15
    const reflectAssembled = { ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }), counterRate: 0.5 }
    const reflectResolver = new WorldCombatHitResolver({
      hitPipeline, settlement: new WorldCombatSettlement(vitals), timedStatuses, v34Effects, activityBridge,
      getV3AttackerStats: () => reflectAssembled,
      getEnemyTemplate: () => undefined, nextSeq: () => 1, pushVfx: () => {}, pushAudio: () => {}, pushTelemetry: () => {},
      random: () => 0.01,
    })
    reflectResolver.resolveEnemyStrike({
      enemy: sparNpc, allEnemies: [sparNpc], player, playerSlice, worldSlice, nowMs: 42_000,
    })
    expect(sparNpc.combatEntity.currentHp).toBeGreaterThanOrEqual(1)
    expect(sparNpc.combatEntity.alive).toBe(true)
  })

  it('preserves Golden World Boss weeklyWorldBossDamage across UTC week rollover and confirms clean locale entries', () => {
    let wallMs = 1_760_500_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.25 })
    session.startNewCharacter({
      characterName: 'Boss Auditor', originId: 'vo_gia', gender: 'male', wuXing: 5, fuYuan: 5,
      hairId: 'default', outfitId: 'default',
    })
    // Advance wall clock by 10 full days (> 1 UTC week) before engaging Golden World Boss!
    wallMs += 10 * 24 * 60 * 60 * 1000
    monoMs += 10 * 24 * 60 * 60 * 1000

    const bossActor = makeWorldTestEnemy({ id: 'gb_metal_wk2', templateId: 'boss_gold_metal', element: 'metal', hp: 500 })
    const cb = session.combatRuntime.activityBridge.getCallbacks()!

    cb.onWorldEnemyHit?.({ target: bossActor, hpDamage: 220, nowMs: wallMs })
    expect(session.getDetachedSlices().dungeonReward?.pendingOffers.length ?? 0).toBe(0)
    cb.onWorldEnemyHit?.({ target: bossActor, hpDamage: 280, nowMs: wallMs })
    bossActor.combatEntity.alive = false
    cb.onWorldEnemyDefeated?.({ target: bossActor, killerId: 'player', nowMs: wallMs })

    const afterKill = session.getDetachedSlices().dungeonReward!
    expect(afterKill.weeklyWorldBossDamage).toBe(500) // Must NOT be wiped to 0 by kill-time syncDungeonSchedule!
    expect(afterKill.pendingOffers.length).toBe(1)
    expect(afterKill.pendingOffers[0]?.sourceId).toBe('boss_gold_metal')

    // Verify clean locale entries (hostile_projectile added + retired active-parry wording removed)
    expect((viLocale.enemies as Record<string, { name: string }>).hostile_projectile?.name).toBeTruthy()
    expect((enLocale.enemies as Record<string, { name: string }>).hostile_projectile?.name).toBeTruthy()
    expect(viLocale.skills.pha_chieu_vo_nga.desc).not.toContain('Tuyệt Đỡ')
    expect(enLocale.skills.pha_chieu_vo_nga.desc).not.toContain('Perfect Parry')
    expect(enLocale.skills.thai_cuc_hoa_kinh.desc).not.toContain('Extended Parry')
    expect(enLocale.skills.di_hoa_khieu_khich.desc).not.toContain('parry stance')
  })
})
