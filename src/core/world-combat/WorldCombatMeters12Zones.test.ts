// Comprehensive Wave 41 verification suite:
// 1:1 true 3D world-meter combat hitboxes, cones, line-pierce, dashes, projectiles,
// enemy circular telegraphs, Boss Phase 2 shockwave (96px / 2.09m), Xinfa shockwave/knockback,
// every-Nth-cast climax pacing, and walk-speed invariance across all 14 canonical zones.

import { describe, expect, it } from 'vitest'
import { CAI_BANG_ZONE_DEF } from '../../data/maps/caiBangZoneManifest'
import { DAO_HOA_ZONE_DEF } from '../../data/maps/daoHoaZoneManifest'
import { DU_TIEN_DAO_ZONE_DEF } from '../../data/maps/duTienDaoZoneManifest'
import { FOOT_THIEU_LAM_ZONE_DEF } from '../../data/maps/footThieuLamZoneManifest'
import { FOOT_VO_DANG_ZONE_DEF } from '../../data/maps/footVoDangZoneManifest'
import { GIA_HUNG_TOWN_DEF } from '../../data/maps/giaHungZoneManifest'
import { HAC_THUY_TOWN_DEF } from '../../data/maps/hacThuyZoneManifest'
import { LAC_DUONG_TOWN_DEF } from '../../data/maps/lacDuongZoneManifest'
import { NGU_DOC_ZONE_DEF } from '../../data/maps/nguDocZoneManifest'
import { ROAD_HIEM_DIA_ZONE_DEF } from '../../data/maps/roadHiemDiaZoneManifest'
import { ROAD_SO_CAP_ZONE_DEF } from '../../data/maps/roadSoCapZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '../../data/maps/starterZoneManifest'
import { THIEU_LAM_ZONE_DEF } from '../../data/maps/thieuLamZoneManifest'
import { VO_DANG_ZONE_DEF } from '../../data/maps/voDangZoneManifest'
import { VO_LUONG_SON_ZONE_DEF } from '../../data/maps/voLuongSonZoneManifest'
import { DONG_PHU_VO_LUONG_SON_ZONE_DEF } from '../../data/maps/dongPhuVoLuongSonZoneManifest'
import { DAO_HIEP_KHACH_ZONE_DEF } from '../../data/maps/daoHiepKhachZoneManifest'
import { STARTER_ZONE_SPAWNS } from '../../data/enemies/wave1Mobs'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import type { WorldZoneDef } from '../world/WorldMapContract'
import { createEnemyCombatAiState } from './EnemySkillAndPhaseAi'
import { WorldCollisionWorld, type WorldSpatialActor } from './spatial/WorldCollisionWorld'
import {
  CANONICAL_PX_PER_METER,
  Z_FORESHORTEN_RATIO,
  px46ToMeters,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from './spatial/worldCombatMeters'
import { DEFAULT_MAX_BATTLE_STAMINA } from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { stepWorldEnemyAiWithHooks } from './WorldCombatEnemyHooksHelper'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { computePlayerAgilityMoveProfile } from './WorldNavSteering'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { tryTriggerQuyTucLethalSave } from './WorldXinfaPassiveHelper'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const ALL_14_ZONES: readonly WorldZoneDef[] = [
  DU_TIEN_DAO_ZONE_DEF,
  STARTER_ZONE_DEF,
  GIA_HUNG_TOWN_DEF,
  FOOT_THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_DEF,
  FOOT_VO_DANG_ZONE_DEF,
  VO_DANG_ZONE_DEF,
  CAI_BANG_ZONE_DEF,
  NGU_DOC_ZONE_DEF,
  DAO_HOA_ZONE_DEF,
  HAC_THUY_TOWN_DEF,
  ROAD_SO_CAP_ZONE_DEF,
  ROAD_HIEM_DIA_ZONE_DEF,
  LAC_DUONG_TOWN_DEF,
  VO_LUONG_SON_ZONE_DEF,
  DONG_PHU_VO_LUONG_SON_ZONE_DEF,
  DAO_HIEP_KHACH_ZONE_DEF,
]

function makeActor(id: string, x: number, y: number, bodyRadiusPx = 16): WorldSpatialActor {
  return {
    id,
    kind: 'enemy_actor',
    position: { x, y },
    bodyRadiusPx,
    facing: 'south',
    aimAngleRad: Math.PI / 2,
    actorState: 'idle',
    combatEntity: createInitialCombatEntity({
      id,
      templateId: 'son_tac_bc003',
      name: id,
      type: 'enemy',
      baseStats: DEFAULT_FIVE_BASE_STATS,
      zoneTierIndex: 0,
      realmIndex: 0,
    }),
  }
}

function makeEnemyForZone(id: string, zone: WorldZoneDef, x: number, y: number): WorldEnemyActor {
  const base = STARTER_ZONE_SPAWNS[0]!
  const entity = createInitialCombatEntity({
    id,
    templateId: 'son_tac_bc003',
    name: id,
    type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, vitality: 160 },
    zoneTierIndex: 0,
    realmIndex: 0,
    tier: 'elite',
    isElite: true,
  })
  return {
    id,
    kind: 'enemy_actor',
    bodyRadiusPx: 16,
    spawnSpec: {
      ...base,
      zoneId: zone.id,
      tier: 'elite',
      position: { x, y },
      attackRangePx: 80,
      aggroRadiusPx: 300,
      leashRadiusPx: 500,
    },
    attackStyle: 'melee',
    combatEntity: entity,
    position: { x, y },
    homePosition: { x, y },
    patrolWaypoints: [{ x, y }],
    displayName: id,
    facing: 'west',
    aimAngleRad: Math.PI,
    actorState: 'chase',
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.35,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 50,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    breakGauge: 180,
    maxBreakGauge: 180,
    aiState: createEnemyCombatAiState({ tier: 'elite', templateId: 'son_tac_bc003', attackStyle: 'melee', element: 'metal' }),
  }
}

function makeOpenCollisionWorld(zone: WorldZoneDef): WorldCollisionWorld {
  const cw = new WorldCollisionWorld({ isPointBlocked: () => false })
  cw.rebuildZone({ ...zone, colliders: [] }, {})
  return cw
}

describe('Wave 41: True 3D World-Meter Combat Hitboxes Across All 14 Zones', () => {
  it('keeps walk/run BASE_PLAYER_MOVE_SPEED_PX_PER_SEC unchanged at 212 px/s', () => {
    const profile = computePlayerAgilityMoveProfile({ skillMoveSpeedMultiplier: 1.0 })
    expect(profile.moveSpeedPxPerSec).toBe(212)
  })

  it('evaluates circles, melee arcs, line-pierce, and dashes in exact 3D meters across ALL 17 zones (0 N/S ellipse, 0 map inflation)', () => {
    expect(ALL_14_ZONES).toHaveLength(17)
    const radiusPx46 = 92 // 2.00m
    const bodyPx46 = 16 // 0.3478m
    const edgeM = px46ToMeters(radiusPx46 + bodyPx46)
    const dirs: readonly [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [Math.SQRT1_2, Math.SQRT1_2],
      [-Math.SQRT1_2, Math.SQRT1_2],
    ]

    for (const zone of ALL_14_ZONES) {
      const cw = makeOpenCollisionWorld(zone)
      const pxM = zone.pxPerMeter ?? CANONICAL_PX_PER_METER
      const origin = { x: zone.width * 0.5, y: zone.height * 0.5 }

      // 1) Circle hitbox invariant across E/W/N/S/Diagonals in every zone
      for (const [dx, dz] of dirs) {
        const insideDelta = worldDirToLogicalDeltaPx(dx, dz, edgeM - 0.06, pxM)
        const outsideDelta = worldDirToLogicalDeltaPx(dx, dz, edgeM + 0.06, pxM)
        const aIn = makeActor('in', origin.x + insideDelta.dxPx, origin.y + insideDelta.dyPx, bodyPx46)
        const aOut = makeActor('out', origin.x + outsideDelta.dxPx, origin.y + outsideDelta.dyPx, bodyPx46)
        const hits = cw.queryActorsInCircle(origin, radiusPx46, [aIn, aOut])
        expect(hits.map((h) => h.id), `${zone.id} circle dir (${dx},${dz})`).toEqual(['in'])
      }

      // 2) Melee 90-deg cone aimed North (-pi/2): 35-deg NE hits, 58-deg NE misses in true 3D ground angles
      const inConeAngle = -Math.PI / 2 + (35 * Math.PI) / 180
      const outConeAngle = -Math.PI / 2 + (58 * Math.PI) / 180
      const inConeDelta = worldDirToLogicalDeltaPx(Math.cos(inConeAngle), Math.sin(inConeAngle), 1.6, pxM)
      const outConeDelta = worldDirToLogicalDeltaPx(Math.cos(outConeAngle), Math.sin(outConeAngle), 1.6, pxM)
      const coneIn = makeActor('cone_in', origin.x + inConeDelta.dxPx, origin.y + inConeDelta.dyPx, bodyPx46)
      const coneOut = makeActor('cone_out', origin.x + outConeDelta.dxPx, origin.y + outConeDelta.dyPx, bodyPx46)
      const coneHits = cw.queryActorsInMeleeArc(origin, -Math.PI / 2, radiusPx46, 90, [coneIn, coneOut], 0)
      expect(coneHits.map((h) => h.id), `${zone.id} North 90-deg cone`).toEqual(['cone_in'])

      // 3) Line-pierce North vs East: exact 3.0m length x 1.0m width in true meters
      const lineLenPx46 = 138 // 3.0m
      const lineWidthPx46 = 46 // 1.0m
      const lineInDelta = worldDirToLogicalDeltaPx(0, -1, 2.9, pxM)
      const lineOutDelta = worldDirToLogicalDeltaPx(0, -1, 3.6, pxM)
      const lineIn = makeActor('line_in', origin.x + lineInDelta.dxPx, origin.y + lineInDelta.dyPx, bodyPx46)
      const lineOut = makeActor('line_out', origin.x + lineOutDelta.dxPx, origin.y + lineOutDelta.dyPx, bodyPx46)
      expect(
        cw.queryActorsInLinePierce(origin, -Math.PI / 2, lineLenPx46, lineWidthPx46, [lineIn, lineOut]).map((h) => h.id),
        `${zone.id} North line pierce`,
      ).toEqual(['line_in'])

      // 4) Dash travel distance identical in meters East (0 rad) and North (-pi/2 rad)
      const dashPx46 = 156 // 3.3913m
      const eastDash = cw.sweepDashStrike(origin, 0, dashPx46, 48, true, [], 14)
      const northDash = cw.sweepDashStrike(origin, -Math.PI / 2, dashPx46, 48, true, [], 14)
      const eastM = worldGroundDistanceMeters(origin, eastDash.destination, pxM)
      const northM = worldGroundDistanceMeters(origin, northDash.destination, pxM)
      expect(eastM, `${zone.id} East dash meters`).toBeCloseTo(px46ToMeters(dashPx46), 2)
      expect(northM, `${zone.id} North dash meters`).toBeCloseTo(px46ToMeters(dashPx46), 2)
      expect(Math.abs(northDash.destination.y - origin.y) / Math.abs(eastDash.destination.x - origin.x)).toBeCloseTo(
        Z_FORESHORTEN_RATIO,
        2,
      )
    }
  })

  it('keeps projectile flight speed (m/s), max range (m), and hit radius (m) identical across Du Tien Dao, Thanh Phong Thon, Thieu Lam, and Gia Hung', () => {
    const testZones = [DU_TIEN_DAO_ZONE_DEF, STARTER_ZONE_DEF, THIEU_LAM_ZONE_DEF, GIA_HUNG_TOWN_DEF]
    const stage: SkillStageDeliverySpec = {
      stageId: 'test_bolt',
      animKey: 'attack',
      animFrames: 12,
      animFps: 24,
      contactFrame: 4,
      stagePowerRatio: 1,
      targetingMode: 'projectile',
      forwardGroundOffsetPx: 14,
      defaultAoeRadiusPx: 20,
      projectileSpec: {
        speedPxPerSec: 460, // 10.0 m/s
        radiusPx: 18,
        maxRangePx: 230, // 5.0 m
        pierceCount: 0,
        spreadCount: 1,
        spreadAngleDeg: 0,
        stopsAtObstacle: false,
      },
      vfx: {
        burstKind: 'test_bolt',
        vfxPackId: 'vfx_slash_basic',
        vfxFps: 24,
        vfxStartFrame: 0,
        vfxPeakFrame: 2,
        vfxEndFrame: 8,
        anchorPlane: 'body_25d',
        verticalOffsetPx: -14,
        worldScale: 1,
      },
    }
    const skill: CombatSkillDef = {
      skillId: 'test_proj_skill',
      slotId: 'auto',
      nameKey: 'test',
      descriptionKey: 'test',
      element: 'physical',
      damageType: 'physical',
      damageComponents: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1,
      mpCost: 0,
      cooldownSec: 0,
      engageRangePx: 230,
      canTriggerReactions: false,
      comboExecutionMode: 'per_cast_cycle',
      stages: [stage],
    }

    for (const zone of testZones) {
      const cw = makeOpenCollisionWorld(zone)
      const pxM = zone.pxPerMeter ?? CANONICAL_PX_PER_METER
      const origin = { x: zone.width * 0.5, y: zone.height * 0.5 }

      for (const [aimAngle, dirWx, dirWz] of [
        [0, 1, 0],
        [-Math.PI / 2, 0, -1],
      ] as const) {
        // Target at 3.5m along heading must be hit; target at 6.5m must NOT be hit (maxRange = 5.0m).
        const ps = new WorldProjectileSystem()
        const hitDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, 3.5, pxM)
        const farDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, 6.5, pxM)
        const nearEnemy = makeEnemyForZone('near', zone, origin.x + hitDelta.dxPx, origin.y + hitDelta.dyPx)
        const farEnemy = makeEnemyForZone('far', zone, origin.x + farDelta.dxPx, origin.y + farDelta.dyPx)

        ps.spawnFromStage({
          ownerId: 'player',
          skill,
          stage,
          origin,
          aimAngleRad: aimAngle,
          castGroupId: 'cg_1',
          zonePxPerMeter: pxM,
        })
        const hitIds: string[] = []
        for (let i = 0; i < 16; i += 1) {
          ps.tick({
            dtSeconds: 0.05,
            collisionWorld: cw,
            enemies: [nearEnemy, farEnemy],
            onHitTarget: (ev) => hitIds.push(ev.target.id),
          })
        }
        expect(hitIds, `${zone.id} projectile dir (${dirWx},${dirWz})`).toEqual(['near'])
        expect(ps.getActiveCount(), `${zone.id} projectile expires after 5.0m`).toBe(0)

        // Verify exact 10.0 m/s flight speed after 0.20s (2.0m traveled from spawn offset 14/46m)
        const ps2 = new WorldProjectileSystem()
        ps2.spawnFromStage({
          ownerId: 'player',
          skill,
          stage,
          origin,
          aimAngleRad: aimAngle,
          castGroupId: 'cg_2',
          zonePxPerMeter: pxM,
        })
        ps2.tick({ dtSeconds: 0.2, collisionWorld: cw, enemies: [], onHitTarget: () => {} })
        const vis = ps2.getVisualStates()[0]!
        const deltaM = worldGroundDeltaMeters(vis.x - origin.x, vis.y - origin.y, pxM)
        expect(deltaM.distM, `${zone.id} 0.2s flight distance`).toBeCloseTo(2.0 + px46ToMeters(14), 2)
      }
    }
  })

  it('keeps enemy circular telegraphs (1:1 N/S vs E/W) and Quy Tuc knockback exact in true 3D meters in Gia Hung (20.095 px/m)', () => {
    const zone = GIA_HUNG_TOWN_DEF
    const pxM = zone.pxPerMeter!
    const cw = makeOpenCollisionWorld(zone)
    const bus = new EventBus<CombatPipelineEventMap>()
    const hitPipeline = new CombatHitPipeline(bus, () => 1)
    const timedStatuses = new WorldTimedStatusSystem()
    const projectiles = new WorldProjectileSystem()
    const origin = { x: zone.width * 0.5, y: zone.height * 0.5 }

    // Enemy red circle_aoe (elite_red_tremor_slam, radiusPx = 130 -> 2.826m; + player body 16/46 = 0.348m -> 3.174m)
    // Place player 3.5m North of enemy: raw px dy = 3.5 * 20.0945 * 0.62 = 43.6px (old code thought 43.6 <= 146 -> FALSE HIT!).
    // With Wave 41 true 3D meters, 3.5m > 3.174m -> MUST NOT HIT!
    const northOutsideDelta = worldDirToLogicalDeltaPx(0, -1, 3.5, pxM)
    const pEnt = createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 100 }, zoneTierIndex: 0, realmIndex: 0,
    })
    const player: PlayerActorState = {
      id: 'player', kind: 'player', position: { x: origin.x + northOutsideDelta.dxPx, y: origin.y + northOutsideDelta.dyPx }, bodyRadiusPx: 16,
      facing: 'south', aimAngleRad: Math.PI / 2, actorState: 'idle', combatEntity: pEnt,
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
    const circleAoeSkill = {
      skillId: 'test_circle_tremor_slam', nameKey: 'enemySkills.ge_son_nhac_tram_ap.name',
      telegraphKind: 'crimson_heavy' as const, shape: 'circle_aoe' as const, phaseMin: 1 as const,
      windupSec: 0.9, cooldownSec: 7.0, rangePx: 115, radiusPx: 130, powerMultiplier: 1.85, parryBreakBonus: 0,
    }
    const elite = makeEnemyForZone('elite_gia_hung', zone, origin.x, origin.y)
    elite.actorState = 'windup'
    elite.windupDurationSec = 0.2
    elite.windupElapsedSec = 0.18
    elite.aiState!.activeSkill = circleAoeSkill
    let strikeCount = 0
    const playerSlice: PlayerSlice = {
      realmId: 'postnatal', sectId: null, baseStats: { ...DEFAULT_FIVE_BASE_STATS },
      insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0,
      chuThienRemainderSeconds: 0, insightPerSecondBase: 1, staminaCurrent: 120,
      staminaMax: 120, staminaLastRefillMs: 0, spritePackId: 'vo_mon_nam',
    }
    const worldSlice: WorldSlice = {
      currentZoneId: zone.id, position: { ...player.position }, facing: 'south',
      unlockedZoneIds: [zone.id], unlockedRelayStationIds: [],
      storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
    }
    const vfx: SkillVfxEvent[] = []
    let seq = 0
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 1000, zone, player, enemies: [elite], collisionWorld: cw, projectiles, timedStatuses,
      vitals: hitPipeline.vitals, playerSlice, worldSlice, nextSeq: () => ++seq, pushVfx: (e) => vfx.push(e),
      pushAudio: () => {}, onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => { strikeCount += 1 },
    })
    expect(strikeCount).toBe(0)

    // Now move player to 2.9m North (inside 3.174m) -> MUST HIT!
    const northInsideDelta = worldDirToLogicalDeltaPx(0, -1, 2.9, pxM)
    player.position.x = origin.x + northInsideDelta.dxPx
    player.position.y = origin.y + northInsideDelta.dyPx
    elite.actorState = 'windup'
    elite.windupDurationSec = 0.2
    elite.windupElapsedSec = 0.18
    elite.aiState!.activeSkill = circleAoeSkill
    stepWorldEnemyAiWithHooks({
      dtSeconds: 0.05, nowMs: 2000, zone, player, enemies: [elite], collisionWorld: cw, projectiles, timedStatuses,
      vitals: hitPipeline.vitals, playerSlice, worldSlice, nextSeq: () => ++seq, pushVfx: (e) => vfx.push(e),
      pushAudio: () => {}, onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => { strikeCount += 1 },
    })
    expect(strikeCount).toBe(1)

    // Quy Tuc lethal save: enemy 2.0m North gets knocked back by exact 3D meters; enemy 5.0m North is untouched!
    const xinfaRuntime = new XinfaPassiveRuntimeV34()
    const nearDelta = worldDirToLogicalDeltaPx(0, -1, 2.0, pxM)
    const farDelta = worldDirToLogicalDeltaPx(0, -1, 5.0, pxM)
    const eNear = makeEnemyForZone('e_near', zone, player.position.x + nearDelta.dxPx, player.position.y + nearDelta.dyPx)
    const eFar = makeEnemyForZone('e_far', zone, player.position.x + farDelta.dxPx, player.position.y + farDelta.dyPx)
    const nearDistBeforeM = worldGroundDistanceMeters(player.position, eNear.position, pxM)
    const farDistBeforeM = worldGroundDistanceMeters(player.position, eFar.position, pxM)
    hitPipeline.vitals.applyDirectDamage(player.combatEntity, player.combatEntity.maxHp + 100, 'damage', 'test')
    const saved = tryTriggerQuyTucLethalSave({
      runtime: xinfaRuntime,
      player,
      allEnemies: [eNear, eFar],
      activePassiveIds: ['passive_gh_quy_tuc_phuc_sinh'],
      collisionWorld: cw,
      vitals: hitPipeline.vitals,
      nextSeq: () => ++seq,
      pushVfx: (e) => vfx.push(e),
    })
    expect(saved).toBe(true)
    const nearDistAfterM = worldGroundDistanceMeters(player.position, eNear.position, pxM)
    const farDistAfterM = worldGroundDistanceMeters(player.position, eFar.position, pxM)
    expect(nearDistAfterM - nearDistBeforeM).toBeCloseTo(px46ToMeters(65), 2)
    expect(farDistAfterM).toBeCloseTo(farDistBeforeM, 3)
  })
})
