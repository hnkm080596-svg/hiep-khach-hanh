// Comprehensive Wave 2B Giang Ho 5-Skill Upgrade verification suite:
// 1) Ngu Phong Kiem Quyet wind-vortex tempo stacks
// 2) Huyen Am Cam Phap 3-note curving homing (45/140/255px + empty ground anti-U-turn + 1x MP restore cap)
// 3) That Luat Doan Hon Tieu pre-cast MP ratio scaling (1..7 rays before spendMp + diminishing vs multi-target + 1x MP cap)
// 4) Bao Vu Le Hoa Cham Diablo-II Frozen Orb (rings + 12-needle maxRange & wall-hit nova + cap-64 non-emitter eviction + Toai Mach #5 + curve)
// 5) Bich Hai Trieu Sinh Khuc tide + echo delivery

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { px46ToMeters, worldDirToLogicalDeltaPx } from './spatial/worldCombatMeters'
import { MAX_ACTIVE_PROJECTILES, WorldProjectileSystem, type ProjectileHitEvent } from './WorldProjectileSystem'
import { computePreCastMpRatio, resolveProjectileLaunchAnglesDeg } from './WorldProjectileBehaviorHelper'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: overrides.spawnId ?? 'w2b_mob',
    tier: overrides.tier ?? 'normal',
    element: overrides.element ?? 'physical',
    behaviorType: overrides.behaviorType ?? 'passive',
    position: overrides.position ?? { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 260,
    leashRadiusPx: 500,
    attackRangePx: 58,
    isImmortalDummy: overrides.isImmortalDummy ?? true,
  }
}

function createHarness(opts: {
  readonly autoSkillId: string
  readonly weaponTemplateId?: string
  readonly skillLevel?: number
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly maxMp?: number
  readonly startMp?: number
  readonly attackSpeed?: number
  readonly mpCostReductionRate?: number
  readonly yinPianxiang?: number
  readonly playerPos?: { readonly x: number; readonly y: number }
}) {
  const spawns = opts.spawns ?? [makeSpawn()]
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? spawns : []),
      getEnemyTemplate: (templateId) => {
        const base = WAVE1_ENEMY_TEMPLATES[templateId]
        return base ? { ...base, maxHpBonus: base.maxHpBonus + 20_000 } : undefined
      },
    },
    random: () => 0.45,
  })
  const playerSlice: PlayerSlice = {
    realmId: 'innate',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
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
    position: opts.playerPos ? { ...opts.playerPos } : { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: {},
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  const progression = createDefaultProgressionSlice()
  const equipment = createDefaultEquipmentSlice()
  const sectRegistry = createDefaultMartialSectRegistry()
  const sect = createDefaultSectSlice()
  if (opts.weaponTemplateId) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'w2b_wp',
      templateId: opts.weaponTemplateId,
      nameKey: 'items.test_weapon',
      slotId: 'weapon',
      rarity: 'rare',
      tierIndex: 0,
      origin: 'crafted',
    })
  }
  const maxMp = opts.maxMp ?? 400
  const baseAssembled = buildFallbackPlayerAssembledStats({
    realmId: 'innate',
    baseStats: { strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
  })
  const assembled = {
    ...baseAssembled,
    maxHp: 2000,
    maxMp,
    ...(opts.attackSpeed !== undefined ? { attackSpeed: opts.attackSpeed } : {}),
    ...(opts.mpCostReductionRate !== undefined ? { mpCostReductionRate: opts.mpCostReductionRate } : {}),
    ...(opts.yinPianxiang !== undefined
      ? { pianxiang: { ...baseAssembled.pianxiang, yin: opts.yinPianxiang }, mainPianxiang: 'yin' as const }
      : {}),
  }
  runtime.setM2Context({
    progression,
    equipment,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry,
    sect,
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: opts.autoSkillId, slot2: null, slot3: null, slot4: null, slotQ: null },
    xinfaLearnedSkillIds: [opts.autoSkillId],
    xinfaSkillNodeLevels: { [opts.autoSkillId]: opts.skillLevel ?? 1 },
  })

  let nowMs = 10_000
  let ticks = 0
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, nowMs)
  if (opts.startMp !== undefined) {
    const internal = runtime as unknown as {
      playerActor: { combatEntity: { currentMp: number; maxMp: number } }
    }
    internal.playerActor.combatEntity.maxMp = maxMp
    internal.playerActor.combatEntity.currentMp = opts.startMp
  }

  const advanceNow = (ms: number) => {
    nowMs += ms
    return nowMs
  }
  const stepSec = (totalSec: number, dt = 0.025) => {
    const steps = Math.max(1, Math.round(totalSec / dt))
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(dt * 1000)
      ticks += 1
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }
  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    advanceNow,
    stepSec,
    getSnap: (drain = false) =>
      runtime.buildDetachedSnapshot(
        playerSlice, worldSlice, combatSlice,
        { tickCount: ticks, elapsedSimSeconds: (nowMs - 10_000) / 1000 },
        nowMs, drain,
      ),
  }
}

function makeDummyEnemyActor(id: string, x: number, y: number): WorldEnemyActor {
  return {
    id,
    spawnSpec: makeSpawn({ spawnId: id, position: { x, y } }),
    actorState: 'idle',
    position: { x, y },
    homePosition: { x, y },
    bodyRadiusPx: 20,
    facing: 'w',
    aimAngleRad: Math.PI,
    combatEntity: {
      id,
      alive: true,
      currentHp: 50_000,
      maxHp: 50_000,
      currentMp: 100,
      maxMp: 100,
      currentWard: 0,
      stats: {
        maxHp: 50_000, maxMp: 100, wardMax: 0, might: 20,
        armorMitigationPercent: 0, critChance: 0, critMultiplier: 1.5,
        cooldownReductionPercent: 0, ailmentPotencyPercent: 0, ailmentResistPercent: 0,
        moveSpeedMultiplier: 1,
      },
    },
  } as unknown as WorldEnemyActor
}

describe('Wave 2B — 5 Giang Ho Skill Upgrades', () => {
  it('Huyen Am Cam Phap: 3 curving homing notes hit 3/3 at 45px, 140px, and 255px, never U-turn on empty ground, and cap Lv5 MP restore to 1x per cast', () => {
    for (const distPx of [45, 140, 255]) {
      const h = createHarness({
        autoSkillId: 'skill_gh_huyen_am_tieu_phap',
        weaponTemplateId: 'wp_flute_tier1_bamboo',
        skillLevel: 1,
        spawns: [makeSpawn({ spawnId: `ha_${distPx}`, position: { x: STARTER_ZONE_DEF.safeSpawn.x + distPx, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      const mobId = h.getSnap().enemies[0]!.id
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: mobId }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(1.1, 0.025)
      const snap = h.getSnap(true)
      const hitBursts = snap.vfxEvents.filter((e) => e.burstKind === 'gh_huyen_am_wave_hit')
      expect(hitBursts.length, `Huyen Am expected 3/3 hits at ${distPx}px`).toBe(3)
    }

    // Empty ground cast: notes fan at [-42, 0, 42], curve forward toward fallback point, and NEVER U-turn backward (vx > 0 throughout flight).
    const hEmpty = createHarness({
      autoSkillId: 'skill_gh_huyen_am_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_bamboo',
      spawns: [],
    })
    const startX = STARTER_ZONE_DEF.safeSpawn.x
    const startY = STARTER_ZONE_DEF.safeSpawn.y
    hEmpty.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'auto', aimPoint: { x: startX + 260, y: startY } },
      hEmpty.playerSlice, hEmpty.worldSlice, hEmpty.combatSlice, hEmpty.advanceNow(10),
    )
    let sawAllThreeInFlight = false
    let maxObservedX = startX
    for (let i = 0; i < 40; i += 1) {
      hEmpty.stepSec(0.025, 0.025)
      const projs = (hEmpty.getSnap().activeProjectiles ?? []).filter((p) => p.skillId === 'skill_gh_huyen_am_tieu_phap')
      if (projs.length === 3) sawAllThreeInFlight = true
      for (const p of projs) {
        expect(p.vx, 'Huyen Am empty-ground note U-turned backward').toBeGreaterThan(0)
        maxObservedX = Math.max(maxObservedX, p.x)
      }
    }
    expect(sawAllThreeInFlight).toBe(true)
    expect(maxObservedX - startX).toBeGreaterThan(240)

    // Lv5 restoreMpOnHitFlat (+2 MP) is strictly capped to 1x per castGroupId despite 3/3 landed notes!
    const runHuyenAmMpGain = (skillLevel: number) => {
      const h = createHarness({
        autoSkillId: 'skill_gh_huyen_am_tieu_phap',
        weaponTemplateId: 'wp_flute_tier1_bamboo',
        skillLevel,
        maxMp: 400,
        startMp: 200,
        spawns: [makeSpawn({ spawnId: `ha_mp_${skillLevel}`, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      const mpMobId = h.getSnap().enemies[0]!.id
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: mpMobId }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      const mpBeforeCast = h.getSnap().player.mp
      const mpCost = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_huyen_am_tieu_phap')!.mpCost
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      const mpRightAfterCast = h.getSnap().player.mp
      expect(mpBeforeCast - mpRightAfterCast).toBe(mpCost)
      h.stepSec(0.9, 0.025)
      const snapAfter = h.getSnap(true)
      expect(snapAfter.vfxEvents.filter((e) => e.burstKind === 'gh_huyen_am_wave_hit').length).toBe(3)
      return snapAfter.player.mp - mpRightAfterCast
    }
    const haDeltaLv5VsLv1 = runHuyenAmMpGain(5) - runHuyenAmMpGain(1)
    expect(haDeltaLv5VsLv1).toBeCloseTo(2, 2) // Strictly 1x (+2 MP), NEVER 3x (+6 MP)!

    // All 4 cardinal directions (E/W/N/S) with standard bodyRadiusPx=16 mobs hit 3/3 cleanly.
    const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: -1 }, { dx: 0, dy: 1 }] as const
    for (const d of dirs) {
      const delta = worldDirToLogicalDeltaPx(d.dx, d.dy, px46ToMeters(140), STARTER_ZONE_DEF.pxPerMeter)
      const hDir = createHarness({
        autoSkillId: 'skill_gh_huyen_am_tieu_phap',
        weaponTemplateId: 'wp_flute_tier1_bamboo',
        spawns: [makeSpawn({ spawnId: `ha_dir_${d.dx}_${d.dy}`, position: { x: startX + delta.dxPx, y: startY + delta.dyPx } })],
      })
      const internal = hDir.runtime as unknown as { enemies: Array<{ bodyRadiusPx: number }> }
      internal.enemies[0]!.bodyRadiusPx = 16
      hDir.runtime.dispatchCommand({ kind: 'select_target', actorId: hDir.getSnap().enemies[0]!.id }, hDir.playerSlice, hDir.worldSlice, hDir.combatSlice, hDir.advanceNow(10))
      hDir.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hDir.playerSlice, hDir.worldSlice, hDir.combatSlice, hDir.advanceNow(10))
      hDir.stepSec(1.1, 0.025)
      expect(hDir.getSnap(true).vfxEvents.filter((e) => e.burstKind === 'gh_huyen_am_wave_hit').length).toBe(3)
    }

    // Bystander splash damage stays balanced (~40-60% of primary damage, NEVER exceeding primary target damage!).
    const hSplash = createHarness({
      autoSkillId: 'skill_gh_huyen_am_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_bamboo',
      yinPianxiang: 80,
      spawns: [
        makeSpawn({ spawnId: 'ha_prim', position: { x: startX + 140, y: startY } }),
        makeSpawn({ spawnId: 'ha_byst', position: { x: startX + 165, y: startY } }),
      ],
    })
    const [prim0, byst0] = hSplash.getSnap().enemies
    hSplash.runtime.dispatchCommand({ kind: 'select_target', actorId: prim0!.id }, hSplash.playerSlice, hSplash.worldSlice, hSplash.combatSlice, hSplash.advanceNow(10))
    hSplash.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hSplash.playerSlice, hSplash.worldSlice, hSplash.combatSlice, hSplash.advanceNow(10))
    hSplash.stepSec(1.1, 0.025)
    const [prim1, byst1] = hSplash.getSnap().enemies
    const primDmg = prim0!.hp - prim1!.hp
    const bystDmg = byst0!.hp - byst1!.hp
    expect(bystDmg).toBeGreaterThan(0)
    expect(bystDmg).toBeLessThan(primDmg * 0.7)
  })

  it('That Luat Doan Hon Tieu: captures preCastMpRatio BEFORE spendMp (10%->1, 50%->4, 100%->7), guards NaN/boundaries, applies diminishing same-target curve vs 100% distinct targets, and caps Lv5 MP restore 1x', () => {
    const thatLuatDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_that_luat_doan_hon_tieu')!.combatSkillDef!
    const spec = thatLuatDef.stages[0]!.projectileSpec!
    expect(resolveProjectileLaunchAnglesDeg(spec, Number.NaN)).toEqual([0])
    expect(computePreCastMpRatio({ currentMp: Number.NaN, maxMp: 100 })).toBe(0)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0)).toHaveLength(1)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0.10)).toHaveLength(1)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0.1428)).toHaveLength(1)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0.1429)).toHaveLength(2)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0.2857)).toHaveLength(2)
    expect(resolveProjectileLaunchAnglesDeg(spec, 0.50)).toHaveLength(4)
    expect(resolveProjectileLaunchAnglesDeg(spec, 1.0)).toHaveLength(7)

    // Runtime pre-cast MP ratio test: maxMp = 100, startMp = 50 (50% BEFORE spending 11 MP -> 39% AFTER spending!).
    // Must spawn 4 rays (ceil(0.50 * 7) = 4), NOT 3 rays (ceil(0.39 * 7) = 3), with or without MP discount!
    const runRayCountAtMp = (startMp: number, maxMp: number, mpCostReductionRate = 0): number => {
      const h = createHarness({
        autoSkillId: 'skill_gh_that_luat_doan_hon_tieu',
        weaponTemplateId: 'wp_flute_tier1_bamboo',
        maxMp,
        startMp,
        mpCostReductionRate,
        spawns: [],
      })
      h.runtime.dispatchCommand(
        { kind: 'cast_skill', slotId: 'auto', aimPoint: { x: STARTER_ZONE_DEF.safeSpawn.x + 220, y: STARTER_ZONE_DEF.safeSpawn.y } },
        h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10),
      )
      let peakRays = 0
      for (let i = 0; i < 20; i += 1) {
        h.stepSec(0.025, 0.025)
        peakRays = Math.max(peakRays, (h.getSnap().activeProjectiles ?? []).filter((p) => p.skillId === 'skill_gh_that_luat_doan_hon_tieu').length)
      }
      return peakRays
    }
    expect(runRayCountAtMp(14, 140)).toBe(1) // 10% -> 1 ray
    expect(runRayCountAtMp(50, 100)).toBe(4) // 50% BEFORE spendMp -> 4 rays (post-spend 39% would have been 3!)
    expect(runRayCountAtMp(50, 100, 0.35)).toBe(4) // MP-cost reduction heart methods preserve exact preCastMpRatio!
    expect(runRayCountAtMp(100, 100)).toBe(7) // 100% -> 7 rays

    // Full WorldCombatRuntime -> WuxiaDamagePipeline diminishing curve check on point-blank Boss (actual HP numbers step down!).
    const hTlCurve = createHarness({
      autoSkillId: 'skill_gh_that_luat_doan_hon_tieu',
      weaponTemplateId: 'wp_flute_tier1_bamboo',
      spawns: [makeSpawn({ spawnId: 'tl_pb_boss', tier: 'boss', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 24, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hTlCurve.runtime.dispatchCommand({ kind: 'select_target', actorId: hTlCurve.getSnap().enemies[0]!.id }, hTlCurve.playerSlice, hTlCurve.worldSlice, hTlCurve.combatSlice, hTlCurve.advanceNow(10))
    hTlCurve.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTlCurve.playerSlice, hTlCurve.worldSlice, hTlCurve.combatSlice, hTlCurve.advanceNow(10))
    hTlCurve.stepSec(0.5, 0.025)
    const rayDamages = hTlCurve.getSnap(true).vfxEvents
      .filter((e) => (e.burstKind === 'damage' || e.burstKind === 'crit') && typeof e.amount === 'number')
      .map((e) => e.amount!)
    expect(rayDamages.length).toBe(7)
    for (let i = 1; i < rayDamages.length; i += 1) {
      expect(rayDamages[i]!).toBeLessThan(rayDamages[i - 1]!)
    }
    expect(rayDamages[1]! / rayDamages[0]!).toBeCloseTo(0.65, 1)
    expect(rayDamages[6]! / rayDamages[0]!).toBeCloseTo(0.18, 1)

    // Same-target diminishing falloff [1.0, 0.65, 0.45, 0.35, 0.28, 0.22, 0.18] vs 100% across 7 distinct enemies.
    const collisionWorld = new WorldCollisionWorld({ isPointBlocked: () => false })
    const projSys = new WorldProjectileSystem()
    const origin = { x: STARTER_ZONE_DEF.safeSpawn.x, y: STARTER_ZONE_DEF.safeSpawn.y }
    const stage = thatLuatDef.stages[0]!
    const singleBoss = makeDummyEnemyActor('boss_close', origin.x + 36, origin.y)
    projSys.spawnFromStage({
      ownerId: 'player', skill: thatLuatDef, stage, origin, aimAngleRad: 0, castGroupId: 'cg_tl_boss', preCastMpRatio: 1.0,
    })
    const bossScales: number[] = []
    for (let i = 0; i < 12; i += 1) {
      projSys.tick({
        dtSeconds: 0.02, collisionWorld, enemies: [singleBoss],
        onHitTarget: (ev) => bossScales.push(Number(ev.shotgunDamageScale.toFixed(2))),
      })
    }
    expect(bossScales.length).toBeGreaterThanOrEqual(5)
    expect(bossScales.slice(0, 5)).toEqual([1.0, 0.65, 0.45, 0.35, 0.28])

    // 7 distinct enemies placed along each 10-deg world-meter ray at 165px -> ALL 7 take full 1.0 (100%) scale!
    projSys.reset()
    const distinctEnemies = [-30, -20, -10, 0, 10, 20, 30].map((deg, idx) => {
      const rad = (deg * Math.PI) / 180
      const delta = worldDirToLogicalDeltaPx(Math.cos(rad), Math.sin(rad), px46ToMeters(165), collisionWorld.getZonePxPerMeter())
      return makeDummyEnemyActor(`fan_${idx}`, origin.x + delta.dxPx, origin.y + delta.dyPx)
    })
    projSys.spawnFromStage({
      ownerId: 'player', skill: thatLuatDef, stage, origin, aimAngleRad: 0, castGroupId: 'cg_tl_fan', preCastMpRatio: 1.0,
    })
    const firstScaleByEnemy = new Map<string, number>()
    for (let i = 0; i < 20; i += 1) {
      projSys.tick({
        dtSeconds: 0.025, collisionWorld, enemies: distinctEnemies,
        onHitTarget: (ev) => {
          if (!firstScaleByEnemy.has(ev.target.id)) firstScaleByEnemy.set(ev.target.id, ev.shotgunDamageScale)
        },
      })
    }
    expect(firstScaleByEnemy.size).toBe(7)
    for (const scale of firstScaleByEnemy.values()) expect(scale).toBe(1.0)

    // Lv5 restoreMpOnHitFlat (+3 MP) capped to 1x per castGroupId when hitting multiple targets!
    const runThatLuatMpGain = (skillLevel: number) => {
      const h = createHarness({
        autoSkillId: 'skill_gh_that_luat_doan_hon_tieu',
        weaponTemplateId: 'wp_flute_tier1_bamboo',
        skillLevel,
        maxMp: 400,
        startMp: 350,
        spawns: [
          makeSpawn({ spawnId: `tl_m1_${skillLevel}`, position: { x: origin.x + 80, y: origin.y } }),
          makeSpawn({ spawnId: `tl_m2_${skillLevel}`, position: { x: origin.x + 150, y: origin.y } }),
          makeSpawn({ spawnId: `tl_m3_${skillLevel}`, position: { x: origin.x + 210, y: origin.y } }),
        ],
      })
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: h.getSnap().enemies[0]!.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      const mpPostSpend = h.getSnap().player.mp
      h.stepSec(0.7, 0.025)
      const tlSnap = h.getSnap(true)
      expect(tlSnap.vfxEvents.filter((e) => e.burstKind === 'gh_that_luat_crescent_hit').length).toBeGreaterThanOrEqual(3)
      return tlSnap.player.mp - mpPostSpend
    }
    expect(runThatLuatMpGain(5) - runThatLuatMpGain(1)).toBeCloseTo(3, 2) // Strictly 1x (+3 MP), NEVER 3x (+9 MP)!
  })

  it('Bao Vu Le Hoa Cham Frozen Orb: emits 6-needle rings + 12-needle final nova on maxRange AND wall hit, protects orb from cap-64 eviction, follows diminishing curve, and triggers Toai Mach on hit #5', () => {
    const baoVuDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')!.combatSkillDef!
    const bvStage = baoVuDef.stages[0]!
    const collisionWorld = new WorldCollisionWorld({ isPointBlocked: () => false })
    const origin = { x: STARTER_ZONE_DEF.safeSpawn.x, y: STARTER_ZONE_DEF.safeSpawn.y }

    // 1) Pure WorldProjectileSystem verification: maxRange flight emits 6-needle rings + final 12-needle nova, inheriting castGroupId.
    const projSys = new WorldProjectileSystem()
    const [orb] = projSys.spawnFromStage({
      ownerId: 'player', skill: baoVuDef, stage: bvStage, origin, aimAngleRad: 0, castGroupId: 'cg_bv_orb',
    })
    expect(orb).toBeDefined()
    expect(orb!.radialEmitter).toBeDefined()

    const seenChildIds = new Set<string>()
    let orbAliveTicks = 0
    let sawFirstRingCount = 0
    let novaSpikeCount = 0
    for (let i = 0; i < 100; i += 1) {
      const prevIds = new Set(projSys.getVisualStates().map((p) => p.projectileId))
      const hadOrbBefore = prevIds.has(orb!.projectileId)
      projSys.tick({ dtSeconds: 0.02, collisionWorld, enemies: [], onHitTarget: () => undefined })
      const nowVisuals = projSys.getVisualStates()
      const hasOrbAfter = nowVisuals.some((p) => p.projectileId === orb!.projectileId)
      if (hasOrbAfter) orbAliveTicks += 1
      const newlySpawned = nowVisuals.filter((p) => !prevIds.has(p.projectileId) && p.projectileId !== orb!.projectileId)
      for (const n of newlySpawned) seenChildIds.add(n.projectileId)
      if (sawFirstRingCount === 0 && newlySpawned.length > 0) sawFirstRingCount = newlySpawned.length
      if (hadOrbBefore && !hasOrbAfter) novaSpikeCount = newlySpawned.length
    }
    expect(orbAliveTicks).toBeGreaterThanOrEqual(50) // ~1.186s flight at 0.02s/tick
    expect(sawFirstRingCount).toBe(6)
    expect(novaSpikeCount).toBe(12)
    expect(seenChildIds.size).toBeGreaterThanOrEqual(48) // 7 rings * 6 + 12 nova = 54 needles

    // 2) Wall/obstacle hit triggers 12-needle final nova cleanly without burying children inside obstacle!
    const wallSys = new WorldProjectileSystem()
    const wallCollision = {
      getZonePxPerMeter: () => 46,
      isPointBlocked: (x: number) => x >= origin.x + 115,
    } as unknown as WorldCollisionWorld
    const [wallOrb] = wallSys.spawnFromStage({
      ownerId: 'player', skill: baoVuDef, stage: bvStage, origin, aimAngleRad: 0, castGroupId: 'cg_bv_wall',
    })
    let wallNovaCount = 0
    for (let i = 0; i < 40; i += 1) {
      const before = new Set(wallSys.getVisualStates().map((p) => p.projectileId))
      const hadOrb = before.has(wallOrb!.projectileId)
      wallSys.tick({ dtSeconds: 0.02, collisionWorld: wallCollision, enemies: [], onHitTarget: () => undefined })
      const after = wallSys.getVisualStates()
      if (hadOrb && !after.some((p) => p.projectileId === wallOrb!.projectileId)) {
        wallNovaCount = after.filter((p) => !before.has(p.projectileId)).length
        break
      }
    }
    expect(wallNovaCount).toBe(12)

    // 2B) Wall-adjacent (8px from wall) AND concave-corner casts clamp orb spawn cleanly so open-side nova needles survive!
    for (const isBlocked of [
      (x: number, _y: number, pad = 0) => x + pad >= origin.x + 8,
      (x: number, y: number, pad = 0) => x + pad >= origin.x + 8 || y + pad >= origin.y + 8,
    ]) {
      const nearSys = new WorldProjectileSystem()
      const nearCol = { getZonePxPerMeter: () => 46, isPointBlocked: isBlocked } as unknown as WorldCollisionWorld
      nearSys.spawnFromStage({
        ownerId: 'player', skill: baoVuDef, stage: bvStage, origin, aimAngleRad: 0, castGroupId: 'cg_bv_corner', collisionWorld: nearCol,
      })
      nearSys.tick({ dtSeconds: 0.02, collisionWorld: nearCol, enemies: [], onHitTarget: () => undefined })
      expect(nearSys.getVisualStates().length).toBe(12)
      nearSys.tick({ dtSeconds: 0.05, collisionWorld: nearCol, enemies: [], onHitTarget: () => undefined })
      expect(nearSys.getVisualStates().length).toBeGreaterThanOrEqual(3)
    }

    // 3) Non-emitter-first eviction at MAX_ACTIVE_PROJECTILES = 64: flooding 70 projectiles NEVER evicts the living orb!
    expect(MAX_ACTIVE_PROJECTILES).toBe(64)
    const capSys = new WorldProjectileSystem()
    const [protectedOrb] = capSys.spawnFromStage({
      ownerId: 'player', skill: baoVuDef, stage: bvStage, origin, aimAngleRad: 0, castGroupId: 'cg_bv_cap',
    })
    for (let i = 0; i < 70; i += 1) {
      capSys.spawnHostileProjectile({
        ownerId: 'mob_spam', origin: { x: origin.x + 300, y: origin.y + 100 }, aimAngleRad: 0, speedPxPerSec: 300, baseDamage: 10,
      })
    }
    expect(capSys.getActiveCount()).toBe(64)
    expect(capSys.getVisualStates().some((p) => p.projectileId === protectedOrb!.projectileId)).toBe(true)

    // 4) Same-target diminishing curve [1.0, 0.70, 0.50, 0.35, 0.25, 0.16, 0.10, 0.06] holds across child rings AND final nova!
    const curveSys = new WorldProjectileSystem()
    const boss = makeDummyEnemyActor('bv_curve_boss', origin.x + 120, origin.y)
    curveSys.spawnFromStage({
      ownerId: 'player', skill: baoVuDef, stage: bvStage, origin, aimAngleRad: 0, castGroupId: 'cg_bv_curve',
    })
    const hitEvents: ProjectileHitEvent[] = []
    for (let i = 0; i < 80; i += 1) {
      curveSys.tick({ dtSeconds: 0.02, collisionWorld, enemies: [boss], onHitTarget: (ev) => hitEvents.push(ev) })
    }
    expect(hitEvents.length).toBeGreaterThanOrEqual(6)
    const expectedCurve = [1.0, 0.70, 0.50, 0.35, 0.25, 0.16, 0.10, 0.06]
    for (let i = 0; i < Math.min(hitEvents.length, expectedCurve.length); i += 1) {
      expect(hitEvents[i]!.shotgunDamageScale).toBeCloseTo(expectedCurve[i]!, 4)
    }

    // 5) Full runtime Toai Mach! climax callout triggers cleanly on hit #5!
    const hBv = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      spawns: [makeSpawn({ spawnId: 'bv_toai', position: { x: origin.x + 140, y: origin.y } })],
    })
    hBv.runtime.dispatchCommand({ kind: 'select_target', actorId: hBv.getSnap().enemies[0]!.id }, hBv.playerSlice, hBv.worldSlice, hBv.combatSlice, hBv.advanceNow(10))
    hBv.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBv.playerSlice, hBv.worldSlice, hBv.combatSlice, hBv.advanceNow(10))
    hBv.stepSec(0.95, 0.025)
    const bvSnap = hBv.getSnap(true)
    expect(bvSnap.vfxEvents.some((e) => e.burstKind === 'climax_callout' && e.labelText === 'Toái Mạch!')).toBe(true)
    expect(bvSnap.vfxEvents.some((e) => e.burstKind === 'gh_toai_mach_burst')).toBe(true)

    // 6) 200% Attack Speed rapid multi-orb cast keeps multiple Frozen Orbs alive cleanly in a multi-mob pack!
    const hBvFast = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      skillLevel: 5,
      attackSpeed: 2.0,
      spawns: [0, 1, 2, 3].map((i) => makeSpawn({ spawnId: `bv_fast_${i}`, position: { x: origin.x + 85 + i * 42, y: origin.y } })),
    })
    let peakOrbs = 0
    for (let c = 0; c < 3; c += 1) {
      hBvFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: origin.x + 220, y: origin.y } }, hBvFast.playerSlice, hBvFast.worldSlice, hBvFast.combatSlice, hBvFast.advanceNow(10))
      for (let s = 0; s < 22; s += 1) {
        hBvFast.stepSec(0.025, 0.025)
        const orbs = (hBvFast.getSnap().activeProjectiles ?? []).filter((p) => p.vfx3d?.presetId === 'gh_bao_vu_orb')
        peakOrbs = Math.max(peakOrbs, orbs.length)
      }
    }
    expect(peakOrbs).toBeGreaterThanOrEqual(2)
    for (const enemy of hBvFast.getSnap().enemies) expect(enemy.hp).toBeLessThan(enemy.maxHp)
  })

  it('Ngu Phong Kiem Quyet retains ngu_phong_tempo self-stack buff and Bich Hai Trieu Sinh Khuc delivers tide + echo cleanly', () => {
    const origin = { x: STARTER_ZONE_DEF.safeSpawn.x, y: STARTER_ZONE_DEF.safeSpawn.y }
    const hNp = createHarness({
      autoSkillId: 'skill_gh_ngu_phong_kiem_quyet',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ spawnId: 'np_mob', position: { x: origin.x + 70, y: origin.y } })],
    })
    const mob0 = hNp.getSnap().enemies[0]!
    expect(hNp.runtime.v34Effects.getSelfStackCount('ngu_phong_tempo')).toBe(0)
    hNp.runtime.dispatchCommand({ kind: 'select_target', actorId: mob0.id }, hNp.playerSlice, hNp.worldSlice, hNp.combatSlice, hNp.advanceNow(10))
    hNp.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hNp.playerSlice, hNp.worldSlice, hNp.combatSlice, hNp.advanceNow(10))
    hNp.stepSec(0.6, 0.025)
    const npAfter = hNp.getSnap(true)
    expect(npAfter.enemies[0]!.hp).toBeLessThan(mob0.hp)
    expect(npAfter.vfxEvents.some((e) => e.burstKind === 'gh_ngu_phong_slash')).toBe(true)
    expect(hNp.runtime.v34Effects.getSelfStackCount('ngu_phong_tempo')).toBe(1)
    const npMods = hNp.runtime.v34Effects.getActiveLiveStatModifiers()
    expect(npMods.some((m) => m.stat === 'speed' && m.percent === 0.03)).toBe(true)
    expect(npMods.some((m) => m.stat === 'moveSpeedMultiplier' && m.percent === 0.03)).toBe(true)

    const hBh = createHarness({
      autoSkillId: 'skill_gh_bich_hai_trieu_sinh_khuc',
      weaponTemplateId: 'wp_flute_tier1_bamboo',
      spawns: [makeSpawn({ spawnId: 'bh_mob', position: { x: origin.x + 120, y: origin.y } })],
    })
    const bhMob = hBh.getSnap().enemies[0]!
    hBh.runtime.dispatchCommand({ kind: 'select_target', actorId: bhMob.id }, hBh.playerSlice, hBh.worldSlice, hBh.combatSlice, hBh.advanceNow(10))
    hBh.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBh.playerSlice, hBh.worldSlice, hBh.combatSlice, hBh.advanceNow(10))
    hBh.stepSec(0.85, 0.025)
    const bhAfter = hBh.getSnap(true)
    expect(bhAfter.enemies[0]!.hp).toBeLessThan(bhMob.hp)
    expect(bhAfter.vfxEvents.some((e) => e.burstKind === 'gh_bich_hai_wave_proj')).toBe(true)
    expect(bhAfter.vfxEvents.some((e) => e.burstKind === 'gh_bich_hai_wave_explode')).toBe(true)
  })
})
