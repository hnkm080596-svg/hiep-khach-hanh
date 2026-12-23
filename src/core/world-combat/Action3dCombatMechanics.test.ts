// Comprehensive unit and runtime integration tests for 3D Action Combat mechanics,
// Wuxia v3.2 9-Step Damage Pipeline, projectile/ground-zone physics, 0-CD stamina parry,
// Posture Break, Backstab, force-cancel + I-frames, and bare-handed weapon locks.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import {
  basicAttackIntervalSeconds,
  FIXED_WEAPON_AUTO_CADENCE_SEC,
  MIN_BASIC_ATTACK_INTERVAL_SEC,
  resolvePlayerAutoCadenceSec,
} from '../combat/CombatTiming'
import { resolveWuxiaDamageHit } from '../combat/WuxiaDamagePipeline'
import type { CombatEntity, CombatSkillDef, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import { resolveQualificationProfile } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import {
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  equipItemFromBag,
  resolveEquippedWeaponQualification,
  unequipSlotToBag,
  washEquipmentSubAffixes,
} from '../equipment/EquipmentSystem'
import { UNARMED_MOVE_SPEED_BONUS } from '../equipment/UnarmedMastery'
import { EventBus } from '../foundation/eventBus'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { getMaxPassiveQiBudget } from '../nodes/NodeSystem'
import { createDefaultProfessionEconomySlice, executeManualProfessionCraft } from '../profession/WuXingProfessionSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { daoHoaModule } from '../sect/modules/dao_hoa_dao/daoHoaModule'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '../combat/assembledCombatAdapter'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { DEFAULT_MAX_BATTLE_STAMINA } from './WorldCombatActionRules'
import { WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC } from './WorldNavSteering'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import {
  MAX_ACTIVE_PROJECTILES,
  SHOTGUN_SUBSEQUENT_DAMAGE_SCALE,
  WorldProjectileSystem,
} from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const BASE_STAGE_VFX: SkillStageDeliverySpec['vfx'] = {
  burstKind: 'sword_slash',
  vfxPackId: 'vfx_slash_basic',
  vfxFps: 24,
  vfxStartFrame: 0,
  vfxEndFrame: 8,
  vfxPeakFrame: 3,
  anchorPlane: 'body_25d',
  verticalOffsetPx: -14,
  worldScale: 1,
  audioId: 'q_punch',
}

function makeSlices() {
  const playerSlice: PlayerSlice = {
    realmId: 'postnatal',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 45, dexterity: 35, intelligence: 35, attunement: 35, vitality: 65 },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    insightPerSecondBase: 1,
    staminaCurrent: 480,
    staminaMax: 480,
    staminaLastRefillMs: 0,
    spritePackId: 'vo_mon_nam_ba026',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'south',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: { skill_starter_thai_to_truong_quyen: 1 },
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  return { playerSlice, worldSlice, combatSlice }
}

function makeCustomSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: 'spawn_test_duel',
    position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 180,
    attackRangePx: 90,
    leashRadiusPx: 300,
    ...overrides,
  }
}

function makeEntityWithWard(
  id: string,
  type: 'player' | 'enemy',
  baseStats = DEFAULT_FIVE_BASE_STATS,
  wardMax = 0,
): CombatEntity {
  const entity = createInitialCombatEntity({ id, templateId: id, name: id, type, baseStats, zoneTierIndex: 0, realmIndex: 0 })
  if (wardMax > 0) {
    entity.stats = { ...entity.stats, wardMax }
    entity.baseStats = entity.stats
  }
  return entity
}

function makeRuntime(opts?: {
  readonly skillsBySlot?: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly random?: () => number
  readonly enemyHpBonus?: number
}): WorldCombatRuntime {
  let simClock = 1
  return new WorldCombatRuntime({
    random: opts?.random ?? (() => 0.5),
    clockSeconds: () => simClock++,
    catalog: {
      skillsBySlot: opts?.skillsBySlot ?? VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? (opts?.spawns ?? [makeCustomSpawn()]) : []),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        if (!base) return undefined
        return opts?.enemyHpBonus ? { ...base, maxHpBonus: base.maxHpBonus + opts.enemyHpBonus } : base
      },
    },
  })
}

function makeDummyEnemyActor(id: string, x: number, y: number, tier: 'normal' | 'elite' | 'boss' = 'normal'): WorldEnemyActor {
  const spawnSpec = makeCustomSpawn({ spawnId: `sp_${id}`, tier, position: { x, y } })
  const combatEntity = createInitialCombatEntity({
    id, templateId: 'son_tac_bc003', name: 'Test Mob', type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 180, strength: 30 },
    zoneTierIndex: 0, realmIndex: 0, isElite: tier === 'elite', isBoss: tier === 'boss',
  })
  return {
    id,
    kind: 'enemy_actor',
    bodyRadiusPx: 16,
    spawnSpec,
    combatEntity,
    position: { x, y },
    homePosition: { x, y },
    patrolWaypoints: [{ x, y }],
    displayName: 'Test Mob',
    facing: 'west',
    aimAngleRad: Math.PI,
    actorState: 'idle',
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.45,
    telegraphEmitted: false,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    postureBreakStacks: 0,
  }
}

describe('Action 3D Combat Mechanics & Wuxia v3.2 9-Step Runtime Wiring', () => {
  it('mitigates external hits via Can Cot neiDefenceMultiplier and increases damage with extraArmorPenRate', () => {
    const attacker = buildFallbackPlayerAssembledStats({
      realmId: 'innate',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 90, dexterity: 60, vitality: 60 },
    })
    const lowDef = buildFallbackPlayerAssembledStats({
      realmId: 'postnatal',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 10 },
    })
    const highDef = buildFallbackPlayerAssembledStats({
      realmId: 'innate',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 120 },
    })
    const rolls = { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 }
    const baseSkill = {
      skillId: 'test_ext',
      damageType: 'external' as const,
      pianxiang: 'gang' as const,
      baseValue: 10_000,
    }
    const dmgLow = resolveWuxiaDamageHit({ attacker, defender: lowDef, skill: baseSkill, rolls })
    const dmgHigh = resolveWuxiaDamageHit({ attacker, defender: highDef, skill: baseSkill, rolls })
    const dmgPierce = resolveWuxiaDamageHit({
      attacker,
      defender: highDef,
      skill: { ...baseSkill, extraArmorPenRate: 0.3 },
      rolls,
    })

    expect(dmgHigh.hpDamage).toBeLessThan(dmgLow.hpDamage)
    expect(dmgPierce.hpDamage).toBeGreaterThan(dmgHigh.hpDamage)
  })

  it('skips on-hit DoT/slow when melee hit is dodged/evaded in WorldCombatRuntime', () => {
    const poisonMeleeSkill: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.special,
      skillId: 'test_evaded_melee',
      slotId: 'special',
      element: 'wood',
      damageType: 'elemental',
      damageComponents: [{ kind: 'element', element: 'wood', ratio: 1 }],
      mpCost: 0,
      cooldownSec: 1,
      stages: [{
        ...VO_MON_SKILL_BY_SLOT.special.stages[0]!,
        targetingMode: 'melee_arc',
        dotOnHitSpec: { effectId: 'test_poison', dpsMightRatio: 0.25, durationSec: 4, maxStacks: 3 },
        selfBuffSpec: { slowOnHitFraction: 0.3, durationSec: 3 },
      }],
    }
    const runtime = makeRuntime({
      random: () => 0.99,
      enemyHpBonus: 2000,
      skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, special: poisonMeleeSkill },
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    const snapBefore = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snapBefore.enemies[0]!.id
    const breakBefore = snapBefore.enemies[0]!.breakGauge ?? 100
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, playerSlice, worldSlice, combatSlice, 1020)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1020, false).enemies[0]!.hp).toBe(snapBefore.enemies[0]!.hp)

    runtime.tick(0.25, playerSlice, worldSlice, combatSlice, 1270)
    const snapAfter = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.25 }, 1270, true)
    expect(snapAfter.enemies[0]!.hp).toBe(snapBefore.enemies[0]!.hp)
    expect(snapAfter.enemies[0]!.breakGauge).toBe(breakBefore)
    expect(runtime.timedStatuses.getSlowFraction(targetId)).toBe(0)
    const hpRightAfterEvade = snapAfter.enemies[0]!.hp
    runtime.tick(1.0, playerSlice, worldSlice, combatSlice, 2270)
    const hpAfterTick = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 1.25 }, 2270, false).enemies[0]!.hp
    expect(hpAfterTick).toBe(hpRightAfterEvade)
  })

  it('uses fixed weapon auto cadence (unaffected by speed) and never tier-scales speed on equipment wash', () => {
    expect(basicAttackIntervalSeconds(9999)).toBeGreaterThanOrEqual(MIN_BASIC_ATTACK_INTERVAL_SEC)
    const noFixedOverride: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.auto, fixedCadenceSec: undefined }
    expect(resolvePlayerAutoCadenceSec(noFixedOverride, 'sword')).toBe(FIXED_WEAPON_AUTO_CADENCE_SEC.sword)
    expect(resolvePlayerAutoCadenceSec(noFixedOverride, 'saber')).toBe(FIXED_WEAPON_AUTO_CADENCE_SEC.saber)
    expect(resolvePlayerAutoCadenceSec(VO_MON_SKILL_BY_SLOT.auto, 'fist')).toBe(1.17)

    const customFixedSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.auto, fixedCadenceSec: 0.68 }
    expect(resolvePlayerAutoCadenceSec(customFixedSkill, 'fist')).toBe(0.68)

    const eq = createDefaultEquipmentSlice()
    eq.silver = 100_000
    const tier3Armor = createEquipmentItemInstance({
      instanceId: 'eq_t3_armor',
      templateId: 'tpl_t3_armor',
      nameKey: 'items.test',
      slotId: 'armor',
      rarity: 'epic',
      tierIndex: 3,
      origin: 'crafted',
    })
    const tier3Weapon = createEquipmentItemInstance({
      instanceId: 'eq_t3_sword',
      templateId: 'tpl_t3_sword',
      nameKey: 'items.test',
      slotId: 'weapon',
      rarity: 'epic',
      tierIndex: 3,
      origin: 'crafted',
    })
    eq.bag.push(tier3Armor, tier3Weapon)
    const washedArmor = washEquipmentSubAffixes(eq, 'eq_t3_armor', () => 0.4)
    expect(washedArmor.ok).toBe(true)
    for (const sub of tier3Armor.subAffixes) {
      expect(sub.stat).not.toBe('speed')
    }
    const washedWeapon = washEquipmentSubAffixes(eq, 'eq_t3_sword', () => 0.4)
    expect(washedWeapon.ok).toBe(true)
    for (const sub of tier3Weapon.subAffixes) {
      if (sub.stat === 'speed') {
        // Weapon-only attackSpeedPct maps to bounded fractional speed without 10^tierIndex explosion.
        expect(sub.flat ?? 0).toBeLessThanOrEqual(0.25)
        expect(sub.percent ?? 0).toBeLessThanOrEqual(0.25)
      }
    }
  })

  it('supports force-cancel via [3] agile, per-skill Khinh Cong i-frames, and rear-cone Backstab (x1.2)', () => {
    const multiHitSpecial: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.special,
      skillId: 'test_3hit',
      mpCost: 0,
      cooldownSec: 2,
      comboExecutionMode: 'multi_hit_sequence',
      stages: [
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h1', stagePowerRatio: 0.3, animFrames: 12, animFps: 24 },
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h2', stagePowerRatio: 0.3, animFrames: 12, animFps: 24 },
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h3', stagePowerRatio: 0.4, animFrames: 12, animFps: 24 },
      ],
    }
    const iframeAgile: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.agile,
      mpCost: 0,
      cooldownSec: 2,
      stages: [{ ...VO_MON_SKILL_BY_SLOT.agile.stages[0]!, iFrameDurationSec: 0.35 }],
    }
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 3000,
      skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, special: multiHitSpecial, agile: iframeAgile },
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snap0.enemies[0]!.id
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, playerSlice, worldSlice, combatSlice, 1020)

    // Force-cancel queued stages 1..3 of special with [3] agile.
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, playerSlice, worldSlice, combatSlice, 1030)
    const snapAgileCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.03 }, 1030, false)
    expect(snapAgileCast.player.iFrameRemainingSec).toBeGreaterThan(0.2)
    expect(snapAgileCast.enemies[0]!.hp).toBe(snap0.enemies[0]!.hp)

    runtime.tick(0.2, playerSlice, worldSlice, combatSlice, 1230)
    const hpAfterAgileContact = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.23 }, 1230, false).enemies[0]!.hp
    expect(hpAfterAgileContact).toBeLessThan(snap0.enemies[0]!.hp)

    runtime.tick(1.2, playerSlice, worldSlice, combatSlice, 2430)
    const hpAfterCancel = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 1.43 }, 2430, false).enemies[0]!.hp
    expect(hpAfterCancel).toBe(hpAfterAgileContact)

    // Backstab check in 9-step WuxiaDamagePipeline (back x1.2 vs front x1.0).
    const src = buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 100 } })
    const dst = buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 100 } })
    const rolls = { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 }
    const spec = { skillId: 'back_test', damageType: 'external' as const, pianxiang: 'gang' as const, baseValue: 10_000 }
    const front = resolveWuxiaDamageHit({ attacker: src, defender: dst, skill: spec, facing: 'front', rolls })
    const back = resolveWuxiaDamageHit({ attacker: src, defender: dst, skill: spec, facing: 'back', rolls })
    expect(back.hpDamage).toBeGreaterThan(front.hpDamage)
  })

  it('retires active [Q] Parry cleanly while keeping Boss breakGauge intact under normal combat', () => {
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 3000,
      spawns: [makeCustomSpawn({ tier: 'boss', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      xinfaLoadout: { slot1: 'vo_dang_thai_cuc_quyen', slotQ: null },
      xinfaLearnedSkillIds: ['vo_dang_thai_cuc_quyen'],
    })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const initialStaminaPool = playerSlice.staminaCurrent
    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    expect(snap0.player.battleStamina).toBe(DEFAULT_MAX_BATTLE_STAMINA)
    expect('parryAvailable' in snap0.player).toBe(false)
    expect(playerSlice.staminaCurrent).toBe(initialStaminaPool)
  })

  it('simulates WorldProjectileSystem flight, obstacle stop, cap 32, and 100%/35% shotgun falloff', () => {
    const projectiles = new WorldProjectileSystem()
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})

    const spreadStage: SkillStageDeliverySpec = {
      stageId: 'proj_fan',
      animKey: 'attack',
      animFrames: 8,
      animFps: 24,
      contactFrame: 3,
      targetingMode: 'projectile',
      forwardGroundOffsetPx: 20,
      defaultAoeRadiusPx: 30,
      stagePowerRatio: 1,
      projectileSpec: {
        speedPxPerSec: 600,
        radiusPx: 22,
        maxRangePx: 300,
        pierceCount: 0,
        spreadCount: 3,
        spreadAngleDeg: 0,
        stopsAtObstacle: true,
      },
      vfx: BASE_STAGE_VFX,
    }
    const projSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.special, stages: [spreadStage] }
    const origin = { ...STARTER_ZONE_DEF.safeSpawn }
    const mob = makeDummyEnemyActor('m1', origin.x + 60, origin.y)

    projectiles.spawnFromStage({
      ownerId: 'player', skill: projSkill, stage: spreadStage,
      origin, aimAngleRad: 0, castGroupId: 'cg_fan_1',
    })
    expect(projectiles.getActiveCount()).toBe(3)

    const hitEvents: Array<{ scale: number; allowSeal: boolean }> = []
    projectiles.tick({
      dtSeconds: 0.15, collisionWorld, enemies: [mob],
      onHitTarget: (ev) => hitEvents.push({ scale: ev.shotgunDamageScale, allowSeal: ev.allowSealApplication }),
    })
    expect(hitEvents.length).toBe(3)
    expect(hitEvents[0]).toEqual({ scale: 1, allowSeal: true })
    expect(hitEvents[1]).toEqual({ scale: SHOTGUN_SUBSEQUENT_DAMAGE_SCALE, allowSeal: false })
    expect(hitEvents[2]).toEqual({ scale: SHOTGUN_SUBSEQUENT_DAMAGE_SCALE, allowSeal: false })

    for (let i = 0; i < 15; i += 1) {
      projectiles.spawnFromStage({
        ownerId: 'player', skill: projSkill, stage: spreadStage,
        origin, aimAngleRad: 0, castGroupId: `cg_cap_${i}`,
      })
    }
    expect(projectiles.getActiveCount()).toBeLessThanOrEqual(MAX_ACTIVE_PROJECTILES)
  })

  it('simulates WorldGroundZoneSystem maxActivePerCaster, clock ticks, DoT, slow/shred caps, and caster Ward regen', () => {
    const zones = new WorldGroundZoneSystem()
    const timed = new WorldTimedStatusSystem()
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipe = new CombatHitPipeline(bus, () => 1)
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})

    const caster = makeEntityWithWard('player', 'player', { ...DEFAULT_FIVE_BASE_STATS, vitality: 120, strength: 100 }, 200)
    caster.currentWard = 50
    const center = { ...STARTER_ZONE_DEF.safeSpawn }
    const mob = makeDummyEnemyActor('m_gz', center.x + 20, center.y)
    const gzStage: SkillStageDeliverySpec = {
      stageId: 'gz_1',
      animKey: 'attack',
      animFrames: 8,
      animFps: 24,
      contactFrame: 3,
      targetingMode: 'ground_zone',
      forwardGroundOffsetPx: 0,
      defaultAoeRadiusPx: 120,
      stagePowerRatio: 1,
      groundZoneSpec: {
        zoneVisualId: 'bagua_test',
        radiusPx: 120,
        durationSec: 4,
        tickIntervalSec: 0.5,
        tickPowerMultiplier: 0.25,
        applySealEveryNTicks: 2,
        dotSpec: { effectId: 'gz_burn', dpsMightRatio: 0.2, durationSec: 3, maxStacks: 2 },
        slowFraction: 0.4,
        armorShredFraction: 0.25,
        wardRegenFraction: 0.05,
        maxActivePerCaster: 1,
      },
      vfx: BASE_STAGE_VFX,
    }
    const gzSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.ultimate, element: 'fire', stages: [gzStage] }

    zones.spawnZone({ ownerId: 'player', skill: gzSkill, stage: gzStage, center })
    zones.spawnZone({ ownerId: 'player', skill: gzSkill, stage: gzStage, center })
    expect(zones.getActiveCount()).toBe(1)

    let ticksFired = 0
    zones.tick({
      dtSeconds: 0.5, collisionWorld, casterPos: center, casterEntity: caster,
      enemies: [mob], vitals: pipe.vitals, timedStatuses: timed, combatContext: 'pvp_duel',
      onZoneHitEnemy: () => { ticksFired += 1 },
    })
    expect(ticksFired).toBe(1)
    expect(caster.currentWard).toBeGreaterThan(50)
    expect(timed.getSlowFraction(mob.id)).toBe(0.35)
    expect(timed.getArmorShredFraction(mob.id)).toBe(0.25)

    const hpBeforeDot = mob.combatEntity.currentHp
    timed.tick({ dtSeconds: 1.0, enemies: [mob], playerEntity: caster, hitPipeline: pipe })
    expect(mob.combatEntity.currentHp).toBeLessThan(hpBeforeDot)
  })

  it('wires 4-tier stats: Dao Hoa elementChannelHook, liet_tam, craft elementDeltas, and Wuxia nature counter', () => {
    const runtime = makeRuntime()
    const { playerSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    const sect = createDefaultSectSlice()

    // 1) Dao Hoa elementChannelHook via MartialSectRegistry port reverses water -> earth when masteredProfessionCount >= 1.
    sect.activeSectId = 'dao_hoa_dao'
    sect.sectStateById.dao_hoa_dao = { ...daoHoaModule.createDefaultState(), masteredProfessionCount: 1 }
    combatSlice.equippedCombatKitId = 'daohoa_bich_hai_trieu_sinh'
    const skills = runtime.m2Bridge.resolveEquippedSkills(combatSlice, progression, equipment, false, sectRegistry, sect)
    expect(skills.special.element).toBe('earth')

    // 2) liet_tam applies cleanly without exploding critRate.
    progression.selectedTalentIds = ['liet_tam']
    const withLietTam = runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0, playerSlice, combatSlice,
      context: { progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry },
    })
    const baseline = buildResolvedCombatStatsFromAssembled({
      assembled: buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: playerSlice.baseStats }),
      zoneTierIndex: 0,
    })
    expect(withLietTam.criticalRate - baseline.criticalRate).toBeLessThan(0.15)

    // 3) Blueprint passive & Precious Mineral bonuses apply cleanly through resolvePlayerStats without gem ICD.
    const mwWeapon = createEquipmentItemInstance({
      instanceId: 'w_mw',
      templateId: 'mw_khong_tuoc_tram_t2',
      nameKey: 'equipment.items.mw_khong_tuoc_tram.name',
      slotId: 'weapon',
      weaponType: 'hidden_flute',
      tierIndex: 2,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
      blueprintId: 'bp_mw_khong_tuoc_tram',
      blueprintPassiveId: 'tat_anh_doat_menh',
      infusedMineralId: 'van_thiet_sa',
    })
    equipment.equipped.weapon = mwWeapon
    const withMineralAndPassive = runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context: { progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry },
    })
    expect(withMineralAndPassive.criticalRate).toBeGreaterThan(withLietTam.criticalRate)
    expect(withMineralAndPassive.attackSpeed ?? 1).toBeGreaterThan(withLietTam.attackSpeed ?? 1)

    // 4) Profession craft grants elementDeltas on progression.qualifications.
    const profEcon = createDefaultProfessionEconomySlice()
    progression.equippedHeartMethods.professionId = 'profession_kim_thiet_tuong'
    equipment.materials.quang_sat = 20
    equipment.materials.than_cui = 20
    const beforeMetal = resolveQualificationProfile(progression.qualifications).elements.metal
    const craftRes = executeManualProfessionCraft({
      recipeId: 'metal_smelt_iron_ingot',
      minigameScore01: 0.9,
      instanceIdPrefix: 'test_craft',
      nowMs: 5000,
      playerSlice,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: profEcon,
    })
    expect(craftRes.ok).toBe(true)
    expect(resolveQualificationProfile(progression.qualifications).elements.metal).toBeGreaterThan(beforeMetal)

    // 5) Wuxia one-way counter (Rou > Gang and Yang > Yin in 1.0..1.45).
    const rouAttacker = {
      ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }),
      pianxiang: { yin: 0, rou: 120, yang: 0, gang: 0, du: 0 },
    }
    const gangDefender = {
      ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }),
      mainPianxiang: 'gang' as const,
      pianxiang: { yin: 0, rou: 0, yang: 0, gang: 120, du: 0 },
    }
    const counterHit = resolveWuxiaDamageHit({
      attacker: rouAttacker,
      defender: gangDefender,
      skill: { skillId: 'rou_palm', damageType: 'internal', pianxiang: 'rou', baseValue: 10_000 },
      rolls: { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
    })
    expect(counterHit.oneWayCounterMultiplier).toBeGreaterThan(1)
    expect(counterHit.oneWayCounterMultiplier).toBeLessThanOrEqual(1.45)
  })

  it('enforces bare-handed Vo Khi Quyen Y and strict weapon gate on fist skills', () => {
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 20_000,
      spawns: [
        makeCustomSpawn({
          behaviorType: 'passive',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
        }),
      ],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    equipment.silver = 5000
    equipment.slotEnhanceLevels.weapon = 5
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snap0.enemies[0]!.id
    expect(snap0.player.equippedWeaponType).toBe('fist')
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)

    const bareStats = runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0, playerSlice, combatSlice,
      context: { progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry },
    })
    const rawBaseline = buildResolvedCombatStatsFromAssembled({
      assembled: buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: playerSlice.baseStats }),
      zoneTierIndex: 0,
    })
    const expectedUnarmedMight = Math.round(45 * 1.5) + Math.round(0.2 * (playerSlice.baseStats.strength + playerSlice.baseStats.vitality))
    expect(bareStats.might).toBeGreaterThanOrEqual(rawBaseline.might + expectedUnarmedMight)
    expect(bareStats.moveSpeedMultiplier - rawBaseline.moveSpeedMultiplier).toBeCloseTo(UNARMED_MOVE_SPEED_BONUS, 3)

    expect(getMaxPassiveQiBudget('postnatal', 'pham', true)).toBe(getMaxPassiveQiBudget('postnatal', 'pham', false) + 1)

    const nonWeaponSlots = ['helmet', 'armor', 'boots', 'ring', 'necklace'] as const
    for (const s of nonWeaponSlots) {
      equipment.equipped[s] = createEquipmentItemInstance({
        instanceId: `arm_${s}`,
        templateId: `tpl_${s}`,
        nameKey: 'n',
        slotId: s,
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
      })
    }

    // Equip starter saber -> blocks fist skills without spending MP/CD.
    const buyDao = buyFromStarterMerchant({
      slice: equipment, entryId: 'shop_postnatal_weapon_iron_blade', playerRealmId: 'postnatal', instanceId: 'dao_1',
    })
    expect(buyDao.ok).toBe(true)
    expect(buyDao.item?.weaponType).toBe('saber')
    expect(equipItemFromBag(equipment, 'dao_1').ok).toBe(true)
    expect(resolveEquippedWeaponQualification(equipment, false)).toBe('saber')
    expect(resolveEquippedWeaponQualification(equipment, true)).toBe('fist')

    const mpBeforeBlocked = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1015, false).player.mp
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1020)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1050)
    const snapBlocked = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.05 }, 1050, true)
    expect(snapBlocked.player.equippedWeaponType).toBe('saber')
    expect(snapBlocked.player.mp).toBe(mpBeforeBlocked)
    expect(snapBlocked.skillSlots.find((s) => s.slotId === 'special')!.locked).toBe(true)
    expect(snapBlocked.vfxEvents.filter((ev) => ev.burstKind === 'wrong_weapon')).toHaveLength(1)

    // Unequip saber back to bare-handed -> fist skills cast cleanly and damage enemy!
    expect(unequipSlotToBag(equipment, 'weapon').ok).toBe(true)
    expect(resolveEquippedWeaponQualification(equipment, false)).toBe('fist')
    const hpBeforeBare = snapBlocked.enemies[0]!.hp
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 2000)
    runtime.tick(0.6, playerSlice, worldSlice, combatSlice, 2600)
    const hpAfterBare = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 1.6 }, 2600, false).enemies[0]!.hp
    expect(hpAfterBare).toBeLessThan(hpBeforeBare)
  })

  it('preserves unbroken Boss windup super-armor when hit before Posture Break and emits telegraph even on slow frames', () => {
    const runtime = makeRuntime({
      random: () => 0.99,
      enemyHpBonus: 50_000,
      spawns: [
        makeCustomSpawn({
          tier: 'boss',
          behaviorType: 'boss',
          templateId: 'boss_tam_ma_tong_su',
          spritePackId: 'boss_tam_ma_tong_su',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
        }),
      ],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    // Step at slow 0.05s ticks (50ms > 17.5ms) -> per-windup skill telegraphEmitted MUST still fire once skill cooldown is ready!
    let windupTimeMs = 1000
    let sawTelegraph = false
    for (let t = 1; t <= 70; t += 1) {
      windupTimeMs += 50
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, windupTimeMs)
      const snapTick = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: t, elapsedSimSeconds: t * 0.05 }, windupTimeMs, true)
      if (snapTick.vfxEvents.some((ev) => ev.kind === 'telegraph')) {
        sawTelegraph = true
        expect(snapTick.enemies[0]!.windupProgressPct ?? 0).toBeGreaterThan(0)
        break
      }
    }
    expect(sawTelegraph).toBe(true)
    const boss = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 61, elapsedSimSeconds: 1.0 }, windupTimeMs, false).enemies[0]!
    expect(boss.tier).toBe('boss')
    expect(boss.pose).toBe('attack')

    runtime.dispatchCommand({ kind: 'select_target', actorId: boss.id }, playerSlice, worldSlice, combatSlice, windupTimeMs + 5)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, windupTimeMs + 10)
    for (let k = 1; k <= 4; k += 1) runtime.tick(0.1, playerSlice, worldSlice, combatSlice, windupTimeMs + 10 + k * 100)
    const midWindup = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 65, elapsedSimSeconds: 1.4 }, windupTimeMs + 410, false).enemies[0]!
    expect(midWindup.isBroken).toBe(false)
    expect(midWindup.activeHurtClip).toBeUndefined()
  })

  it('determines walk vs run strictly by movement speed thresholds and cancels empty-air attack pose/stance immediately on movement', () => {
    const runtime = makeRuntime({
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 280, y: STARTER_ZONE_DEF.safeSpawn.y }, aggroRadiusPx: 0, attackRangePx: 1 })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const boot = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.1 }, 1000, false)
    expect(boot.player.inCombat).toBe(false)
    expect(boot.player.battleStanceId).toBe('fist_brawler')

    runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, playerSlice, worldSlice, combatSlice, 1070)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1120)
    const oocRunSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.2 }, 1120, false)
    expect(oocRunSnap.player.pose).toBe('run')
    expect(oocRunSnap.player.currentMoveSpeedPxPerSec).toBeGreaterThanOrEqual(WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC)

    runtime.timedStatuses.applyCasterTempBuff({
      casterId: 'player',
      buffId: 'test_slow_trail',
      durationSec: 3,
      moveSpeedMultiplier: 0.55,
    })
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1170)
    const oocDebuffedSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 0.25 }, 1170, false)
    expect(oocDebuffedSnap.player.inCombat).toBe(false)
    expect(oocDebuffedSnap.player.pose).toBe('walk')
    expect(oocDebuffedSnap.player.currentMoveSpeedPxPerSec).toBeLessThan(WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC)

    runtime.timedStatuses.clearCasterTempBuff('player', 'test_slow_trail')
    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, 1190)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } }, playerSlice, worldSlice, combatSlice, 1200)
    const castSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 5, elapsedSimSeconds: 0.3 }, 1200, false)
    expect(castSnap.player.pose).toBe('attack')
    runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, playerSlice, worldSlice, combatSlice, 1240)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1290)
    const afterOocMove = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 6, elapsedSimSeconds: 0.35 }, 1290, false)
    expect(afterOocMove.player.inCombat).toBe(false)
    expect(afterOocMove.player.pose).toBe('run')
    expect(afterOocMove.player.activeAnimClip).toBeUndefined()
    expect(afterOocMove.player.facing).toBe('west')

    const enemyId = boot.enemies[0]!.id
    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, 1300)
    runtime.tick(1.2, playerSlice, worldSlice, combatSlice, 2500)
    runtime.dispatchCommand({ kind: 'select_target', actorId: enemyId }, playerSlice, worldSlice, combatSlice, 2510)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: boot.enemies[0]!.x, y: boot.enemies[0]!.y } }, playerSlice, worldSlice, combatSlice, 2520)
    runtime.tick(0.8, playerSlice, worldSlice, combatSlice, 3320)
    runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, playerSlice, worldSlice, combatSlice, 3330)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3380)
    const inCombatFast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 7, elapsedSimSeconds: 2.4 }, 3380, false)
    const oocRunSpeed = afterOocMove.player.currentMoveSpeedPxPerSec ?? 0
    expect(inCombatFast.player.inCombat).toBe(true)
    expect(oocRunSpeed).toBeGreaterThan(0)
    expect(inCombatFast.player.currentMoveSpeedPxPerSec).toBeLessThan(oocRunSpeed * 0.56)
    expect(inCombatFast.player.currentMoveSpeedPxPerSec).toBeGreaterThan(oocRunSpeed * 0.44)
    expect(inCombatFast.player.pose).toBe('walk')

    const internalPlayer = (runtime as unknown as { playerActor: { hurtFlashRemainingMs: number } }).playerActor
    internalPlayer.hurtFlashRemainingMs = 200
    runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, playerSlice, worldSlice, combatSlice, 3390)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3440)
    const hurtMovingSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 8, elapsedSimSeconds: 2.45 }, 3440, false)
    expect(hurtMovingSnap.player.pose).toBe('walk')
    expect(hurtMovingSnap.player.facing).toBe('east')
    expect(hurtMovingSnap.player.isBackpedaling).toBe(true)
    internalPlayer.hurtFlashRemainingMs = 0

    runtime.timedStatuses.applyCasterTempBuff({
      casterId: 'player',
      buffId: 'test_combat_slow',
      durationSec: 4,
      moveSpeedMultiplier: 0.55,
    })
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3490)
    const inCombatSlow = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 9, elapsedSimSeconds: 2.5 }, 3490, false)
    expect(inCombatSlow.player.inCombat).toBe(true)
    expect(inCombatSlow.player.currentMoveSpeedPxPerSec).toBeLessThan(WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC)
    expect(inCombatSlow.player.pose).toBe('walk')
    expect(inCombatSlow.player.facing).toBe('east')
    expect(inCombatSlow.player.isBackpedaling).toBe(true)

    runtime.timedStatuses.clearCasterTempBuff('player', 'test_combat_slow')
    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, 3500)
    runtime.tick(0.2, playerSlice, worldSlice, combatSlice, 3710)
    runtime.dispatchCommand({ kind: 'select_target', actorId: null }, playerSlice, worldSlice, combatSlice, 3720)
    runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, playerSlice, worldSlice, combatSlice, 3730)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3780)
    const exitedCombat = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 12, elapsedSimSeconds: 2.8 }, 3780, false)
    expect(exitedCombat.player.inCombat).toBe(false)
    expect(exitedCombat.player.pose).toBe('run')
    expect(exitedCombat.player.facing).toBe('west')
    expect(exitedCombat.player.isBackpedaling).toBeFalsy()
  })

  it('locks player facing onto combat target and flags isBackpedaling when walking away vs forward or perpendicular', () => {
    const runtime = makeRuntime({
      enemyHpBonus: 1_500,
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y }, aggroRadiusPx: 0, attackRangePx: 1 })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const enemyId = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false).enemies[0]!.id
    runtime.dispatchCommand({ kind: 'select_target', actorId: enemyId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y } }, playerSlice, worldSlice, combatSlice, 1020)
    runtime.tick(0.7, playerSlice, worldSlice, combatSlice, 1720)

    // Backpedal west while east enemy is locked and combat stance active.
    runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, playerSlice, worldSlice, combatSlice, 1730)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1780)
    const backSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.75 }, 1780, false)
    expect(backSnap.player.isMoving).toBe(true)
    expect(backSnap.player.facing).toBe('east')
    expect(backSnap.player.isBackpedaling).toBe(true)

    // Perpendicular strafe north keeps east facing without backpedal flag.
    runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: -1 }, playerSlice, worldSlice, combatSlice, 1800)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1850)
    const strafeSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.8 }, 1850, false)
    expect(strafeSnap.player.isMoving).toBe(true)
    expect(strafeSnap.player.facing).toBe('east')
    expect(strafeSnap.player.isBackpedaling).toBeFalsy()

    // Advancing east toward enemy keeps east facing and clears isBackpedaling.
    runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, playerSlice, worldSlice, combatSlice, 1870)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1920)
    const fwdSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.85 }, 1920, false)
    expect(fwdSnap.player.isMoving).toBe(true)
    expect(['east', 'south-east']).toContain(fwdSnap.player.facing)
    expect(fwdSnap.player.isBackpedaling).toBeFalsy()
  })

  it('enforces xinfaStaminaSpec maxBattleStamina, auto-attack stamina debit/gating, and stamina regen recovery', () => {
    const runtime = makeRuntime({
      enemyHpBonus: 1_500,
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y }, attackRangePx: 1 })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      xinfaStaminaSpec: {
        maxBattleStamina: 60,
        regenPerSec: 10,
        autoAttackCost: 45,
      },
    })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const boot = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    expect(boot.player.maxBattleStamina).toBe(60)
    expect(boot.player.battleStamina).toBe(60)
    expect(boot.player.battleStaminaRegenPerSec).toBe(10)
    const targetId = boot.enemies[0]!.id
    const startEnemyHp = boot.enemies[0]!.hp

    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1020)
    const afterFirstAuto = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.02 }, 1020, false)
    expect(afterFirstAuto.player.battleStamina).toBe(15)
    runtime.tick(1.25, playerSlice, worldSlice, combatSlice, 2270)
    const hpAfterFirstHit = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 1.27 }, 2270, false).enemies[0]!.hp
    expect(hpAfterFirstHit).toBeLessThan(startEnemyHp)

    // Cooldown is 0 but stamina is still below 45: second auto-attack must be gated by stamina without consuming cooldown or hitting.
    const lowStamSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 1.27 }, 2270, false)
    expect(lowStamSnap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBe(0)
    expect(lowStamSnap.player.battleStamina).toBeLessThan(45)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 2280)
    runtime.tick(0.35, playerSlice, worldSlice, combatSlice, 2630)
    const skippedSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 1.62 }, 2630, false)
    expect(skippedSnap.enemies[0]!.hp).toBe(hpAfterFirstHit)
    expect(skippedSnap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBe(0)

    // After stamina regenerates >= 45, auto-attack fires cleanly and lands damage.
    runtime.tick(3.0, playerSlice, worldSlice, combatSlice, 5630)
    const regenSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 5, elapsedSimSeconds: 4.62 }, 5630, false)
    expect(regenSnap.player.battleStamina).toBeGreaterThanOrEqual(45)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 5640)
    runtime.tick(0.6, playerSlice, worldSlice, combatSlice, 6240)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 6, elapsedSimSeconds: 5.22 }, 6240, false).enemies[0]!.hp).toBeLessThan(hpAfterFirstHit)
  })

  it('routes orphan hostile projectiles and 2.0s periodic turn effects via WuxiaDamagePipeline, and activates data-driven NPC slotQ parry counters', () => {
    const runtime = makeRuntime({
      random: () => 0.25,
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y }, attackRangePx: 80 })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    const baseAssembled = buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: playerSlice.baseStats })
    const customAssembled = {
      ...baseAssembled,
      pianxiangResonance: {
        ...baseAssembled.pianxiangResonance,
        regenHpPerTurn: 18,
        regenMpPerTurn: 7,
        poisonAuraDamagePerTurn: 15,
      },
    }
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      getV3AssembledStats: () => customAssembled,
      xinfaAutoActivePassiveIds: ['psv_co_ban', 'psv_boi_nguyen'],
      xinfaLoadout: { slot1: 'vo_dang_thai_cuc_quyen', slotQ: 'vo_dang_thai_cuc_quyen' },
      xinfaLearnedSkillIds: ['vo_dang_thai_cuc_quyen'],
    })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const playerInternal = (runtime as unknown as {
      playerActor: { combatEntity: { currentHp: number; maxHp: number; currentMp: number; maxMp: number }; position: { x: number; y: number } }
    }).playerActor
    const pEnt = playerInternal.combatEntity
    runtime.hitPipeline.vitals.applyDirectDamage(pEnt as never, 40, 'damage', 'test_setup')
    runtime.hitPipeline.vitals.spendMp(pEnt as never, 20, 'test_setup')
    const hpBeforeTurn = pEnt.currentHp
    const mpBeforeTurn = pEnt.currentMp
    const enemyHpBeforeTurn = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false).enemies[0]!.hp

    runtime.tick(2.0, playerSlice, worldSlice, combatSlice, 3000)
    // Resonance (18 HP / 7 MP) + psv_co_ban (+10 HP + 1% MaxHP) & psv_boi_nguyen (+6 MP + 1.5% MaxMP) restore vitals cleanly on combat tick!
    expect(pEnt.currentHp).toBeGreaterThanOrEqual(hpBeforeTurn + 28)
    expect(pEnt.currentMp).toBeGreaterThanOrEqual(mpBeforeTurn + 13)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 2.0 }, 3000, false).enemies[0]!.hp).toBeLessThan(enemyHpBeforeTurn)

    const hpBeforeProj = pEnt.currentHp
    const mpBeforeProj = pEnt.currentMp
    runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_shooter_99',
      element: 'fire',
      origin: { x: playerInternal.position.x + 26, y: playerInternal.position.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 220,
      radiusPx: 14,
      maxRangePx: 200,
      baseDamage: 45,
    })
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3050)
    expect(pEnt.currentHp).toBeLessThan(hpBeforeProj)
    expect(pEnt.currentMp).toBeGreaterThanOrEqual(mpBeforeProj)

    // Direct damage reflection (Phan Sat Thuong) via passive_vd_tinh_cong_hu_thuc damages attacker on hit taken without active [Q] parry.
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      getV3AssembledStats: () => customAssembled,
      xinfaAutoActivePassiveIds: ['psv_co_ban', 'psv_boi_nguyen', 'passive_vd_tinh_cong_hu_thuc'],
      xinfaLoadout: { slot1: 'vo_dang_thai_cuc_quyen', slotQ: null },
      xinfaLearnedSkillIds: ['vo_dang_thai_cuc_quyen'],
    })
    const enemiesInternal = (runtime as unknown as { enemies: Array<{ actorState: string; windupDurationSec: number; windupElapsedSec: number }> }).enemies
    const enemyHpBeforeReflect = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 2.05 }, 3050, false).enemies[0]!.hp
    enemiesInternal[0]!.actorState = 'windup'
    enemiesInternal[0]!.windupDurationSec = 0.1
    enemiesInternal[0]!.windupElapsedSec = 0.08
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3110)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 2.1 }, 3110, false).enemies[0]!.hp).toBeLessThan(enemyHpBeforeReflect)
  })

  it('commits pre-contact melee hits while holding WASD or click-to-move, resumes running right on contact, and cancels OOC empty-air swings & parry stance immediately', () => {
    const runtime = makeRuntime({
      random: () => 0.4,
      enemyHpBonus: 1500,
      spawns: [
        makeCustomSpawn({
          behaviorType: 'passive',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + 48, y: STARTER_ZONE_DEF.safeSpawn.y },
        }),
      ],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      xinfaLoadout: { slotQ: 'vo_dang_thai_cuc_quyen' },
      xinfaLearnedSkillIds: ['vo_dang_thai_cuc_quyen'],
    })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const enemy = snap0.enemies[0]!
    const hpStart = enemy.hp

    runtime.dispatchCommand({ kind: 'select_target', actorId: enemy.id }, playerSlice, worldSlice, combatSlice, 1005)
    runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: -1 }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.tick(0.016, playerSlice, worldSlice, combatSlice, 1026)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: enemy.x, y: enemy.y } }, playerSlice, worldSlice, combatSlice, 1030)

    let tMs = 1030
    for (let f = 1; f <= 30; f += 1) {
      tMs += 16
      runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: -1 }, playerSlice, worldSlice, combatSlice, tMs)
      runtime.tick(0.016, playerSlice, worldSlice, combatSlice, tMs)
    }
    const snapAfterHoldAttack = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 31, elapsedSimSeconds: 0.5 }, tMs, false)
    expect(snapAfterHoldAttack.enemies[0]!.hp).toBeLessThan(hpStart)
    expect(snapAfterHoldAttack.player.pose).toBe('walk')
    expect(snapAfterHoldAttack.player.isMoving).toBe(true)
    expect(snapAfterHoldAttack.player.activeAnimClip).toBeUndefined()

    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, tMs + 10)
    runtime.tick(1.3, playerSlice, worldSlice, combatSlice, tMs + 1310)
    tMs += 1310
    const hpBeforeMoveToCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 32, elapsedSimSeconds: 1.8 }, tMs, false).enemies[0]!.hp
    runtime.dispatchCommand({ kind: 'move_to', target: { x: enemy.x - 10, y: enemy.y + 40 }, stopRadiusPx: 12 }, playerSlice, worldSlice, combatSlice, tMs + 5)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: enemy.x, y: enemy.y } }, playerSlice, worldSlice, combatSlice, tMs + 10)
    for (let f = 1; f <= 30; f += 1) {
      tMs += 16
      runtime.tick(0.016, playerSlice, worldSlice, combatSlice, tMs)
    }
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 62, elapsedSimSeconds: 2.3 }, tMs, false).enemies[0]!.hp).toBeLessThan(hpBeforeMoveToCast)

    const oocRuntime = makeRuntime({ random: () => 0.4, spawns: [] })
    const oocSlices = makeSlices()
    oocRuntime.setM2Context({
      progression: createDefaultProgressionSlice(),
      equipment: createDefaultEquipmentSlice(),
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      sectRegistry,
      xinfaLoadout: { slotQ: 'vo_dang_thai_cuc_quyen' },
      xinfaLearnedSkillIds: ['vo_dang_thai_cuc_quyen'],
    })
    oocRuntime.resetZoneRuntime(STARTER_ZONE_DEF, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1000)
    oocRuntime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1010)
    oocRuntime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1020)
    oocRuntime.tick(0.016, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1036)
    const oocRunSnap = oocRuntime.buildDetachedSnapshot(oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, { tickCount: 1, elapsedSimSeconds: 0.016 }, 1036, false)
    expect(oocRunSnap.player.pose).toBe('run')
    expect(oocRunSnap.player.inCombat).toBe(false)
    expect(oocRunSnap.player.activeAnimClip).toBeUndefined()

    oocRuntime.dispatchCommand({ kind: 'stop_move' }, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1050)
    oocRuntime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 }, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1070)
    oocRuntime.tick(0.016, oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, 1086)
    const oocMoveSnap = oocRuntime.buildDetachedSnapshot(oocSlices.playerSlice, oocSlices.worldSlice, oocSlices.combatSlice, { tickCount: 2, elapsedSimSeconds: 0.032 }, 1086, false)
    expect(oocMoveSnap.player.pose).toBe('run')
    expect(oocMoveSnap.player.inCombat).toBe(false)

    const spawnSlices = makeSlices()
    spawnSlices.worldSlice.facing = 'south'
    oocRuntime.resetZoneRuntime(STARTER_ZONE_DEF, spawnSlices.playerSlice, spawnSlices.worldSlice, spawnSlices.combatSlice, 2000)
    const spawnSnap = oocRuntime.buildDetachedSnapshot(spawnSlices.playerSlice, spawnSlices.worldSlice, spawnSlices.combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 2000, false)
    expect(spawnSnap.player.aimAngleRad).toBeCloseTo(Math.PI * 0.5, 4)
  })
})
