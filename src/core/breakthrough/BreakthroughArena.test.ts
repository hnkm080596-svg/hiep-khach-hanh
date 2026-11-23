import { describe, expect, it } from 'vitest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  breakthroughArenaSnapshotSchema,
  type BreakthroughPlayerSkillPort,
} from '../contracts/breakthrough'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { getRealmStandardCumulativeInsight } from '../cultivation/CultivationSystem'
import { WORLD_25D_GROUND_Y_RATIO } from '../foundation/spatial25d'
import { clampPointToDais, daisGroundDistance } from './BreakthroughArenaHelpers'
import { BreakthroughArenaRuntime } from './BreakthroughArenaRuntime'
import {
  beginBreakthroughAttempt,
  evaluateBreakthroughQuality,
  evaluatePlayerBreakthroughGate,
  retreatBreakthrough,
  settleBreakthroughSuccess,
  updateBreakthroughCheckpointProgress,
} from './BreakthroughGate'

function createPlayerAndWorld(): {
  player: PlayerSlice
  progression: ProgressionSlice
  world: WorldSlice
} {
  const player: PlayerSlice = {
    realmId: 'postnatal',
    sectId: null,
    baseStats: {
      strength: 12,
      dexterity: 12,
      intelligence: 12,
      attunement: 12,
      vitality: 12,
    },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    insightPerSecondBase: 1,
    staminaCurrent: 240,
    staminaMax: 240,
    staminaLastRefillMs: 1_000,
    spritePackId: 'player_default',
  }
  const progression: ProgressionSlice = {
    equippedHeartMethods: {
      cultivationId: 'vo_mon_thien_dao_tam_phap',
      professionId: null,
    },
    ownedCultivationHeartMethodIds: ['vo_mon_thien_dao_tam_phap'],
    ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
    ownedProfessionHeartMethodIds: [],
    combatTechniqueProgress: {
      vo_mon_basic_kit: { level: 1, nodeLevels: {} },
    },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 4,
      unlockedMeridianIds: ['nham_mach', 'doc_mach', 'xung_mach', 'doi_mach'],
      nineTurnsSteps: 18,
      fiveOrgansProgress: { tam: 2, can: 2, ty: 1, phe: 1, than: 1 },
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 0, successesToday: 0 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: true,
    breakthroughHistory: {},
  }
  const world: WorldSlice = {
    currentZoneId: 'thanh_phong_thon',
    position: { x: 840, y: 520 },
    facing: 'south-east',
    unlockedZoneIds: ['thanh_phong_thon'],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  return { player, progression, world }
}

const realSkillPort: BreakthroughPlayerSkillPort = {
  getEquippedSkills: () => VO_MON_SKILL_BY_SLOT,
  computeSkillDamageMultiplier: (skill) => skill.powerMultiplier,
}

describe('BreakthroughGate & BreakthroughArenaRuntime (Pillar 3)', () => {
  it('enforces pure insight gate and F5-safe overworld anchor + talent roll idempotency', () => {
    const { player, progression, world } = createPlayerAndWorld()
    expect(evaluatePlayerBreakthroughGate(player).eligibleStandard).toBe(false)

    player.totalInsightGained = getRealmStandardCumulativeInsight('postnatal')
    expect(evaluatePlayerBreakthroughGate(player).eligibleStandard).toBe(true)

    const begin = beginBreakthroughAttempt(player, progression, world, {
      equipmentSuppressed: true,
    })
    expect(begin.accepted).toBe(true)
    expect(world.savedOverworldAnchor).toEqual({
      zoneId: 'thanh_phong_thon',
      position: { x: 840, y: 520 },
      facing: 'south-east',
    })
    expect(world.position).toEqual({ x: 840, y: 520 })

    updateBreakthroughCheckpointProgress(progression, 'inner_fire', 5)
    // Simulate F5 re-entry resuming wave 5.
    const resumed = beginBreakthroughAttempt(player, progression, world, {
      equipmentSuppressed: true,
    })
    expect(resumed.waveIndex).toBe(5)
    expect(resumed.phase).toBe('inner_fire')

    const victory = settleBreakthroughSuccess({
      player,
      progression,
      world,
      equipmentSuppressedCleared: true,
      rng: () => 0.1,
    })
    expect(victory.status).toBe('victory')
    expect(victory.nextRealmId).toBe('innate')
    expect(player.realmId).toBe('innate')
    expect(progression.pendingBreakthroughTalentChoices).toHaveLength(3)
    expect(progression.activeBreakthroughCheckpoint).toBeUndefined()
    expect(world.savedOverworldAnchor).toBeUndefined()

    const choicesSnapshot = [...progression.pendingBreakthroughTalentChoices]
    const replay = settleBreakthroughSuccess({
      player,
      progression,
      world,
      equipmentSuppressedCleared: true,
      rng: () => 0.9,
    })
    expect(replay.unlockedTalentRollPending).toBe(true)
    expect(progression.pendingBreakthroughTalentChoices).toEqual(choicesSnapshot)

    const quality = evaluateBreakthroughQuality(progression, true)
    expect(quality.grade).toBe('dia')
  })

  it('runs 3-phase 9-wave arena using real skill port, supports retreat without penalty, and passes snapshot schema', () => {
    const { progression, world } = createPlayerAndWorld()
    const arena = new BreakthroughArenaRuntime({
      targetRealmId: 'innate',
      playerMaxHp: 1_200,
      playerMaxMp: 300,
      playerAttackPower: 220,
      playerMoveSpeedPxPerSec: 260,
      skillPort: realSkillPort,
      equipmentSuppressed: true,
    })

    // Phase I: Mind Demon M1/M2/M3 seals + real skills.
    for (let stepIdx = 0; stepIdx < 450; stepIdx++) {
      const snap = arena.getSnapshot()
      if (snap.phase !== 'mind_demon') break
      if (snap.expectedMindDemonSeal) {
        arena.dispatchCommand({ kind: 'channel_seal', seal: snap.expectedMindDemonSeal })
      }
      arena.dispatchCommand({
        kind: 'move_direction',
        dx: snap.bossPosition.x - snap.playerPosition.x,
        dy: snap.bossPosition.y - snap.playerPosition.y,
      })
      arena.dispatchCommand({ kind: 'cast_skill', slotId: 'special' })
      arena.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
      arena.step(0.1)
    }

    const phase2Snap = arena.getSnapshot()
    expect(phase2Snap.phase).toBe('inner_fire')
    expect(breakthroughArenaSnapshotSchema.safeParse(phase2Snap).success).toBe(true)
    expect(phase2Snap.qiNodes.length).toBeGreaterThan(0)

    // Phase II & III: stand near qiNode in Inner Fire, parry Phantom telegraph in Phase III.
    for (let stepIdx = 0; stepIdx < 700; stepIdx++) {
      const snap = arena.getSnapshot()
      if (snap.outcome.status !== 'ongoing') break
      if (snap.phase === 'inner_fire' && snap.qiNodes[0] && snap.playerWard === 0) {
        arena.dispatchCommand({
          kind: 'move_direction',
          dx: snap.qiNodes[0].x - snap.playerPosition.x,
          dy: snap.qiNodes[0].y - snap.playerPosition.y,
        })
        arena.dispatchCommand({ kind: 'focus_ward_or_parry' })
      } else {
        arena.dispatchCommand({
          kind: 'move_direction',
          dx: snap.bossPosition.x - snap.playerPosition.x,
          dy: snap.bossPosition.y - snap.playerPosition.y,
        })
      }
      if (snap.parryWindowRemainingSec > 0) {
        arena.dispatchCommand({ kind: 'focus_ward_or_parry' })
      }
      arena.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' })
      arena.dispatchCommand({ kind: 'cast_skill', slotId: 'special' })
      arena.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
      arena.step(0.1)
    }

    const finalSnap = arena.getSnapshot()
    expect(finalSnap.outcome.status).toBe('victory')
    expect(finalSnap.outcome.equipmentSuppressedCleared).toBe(true)
    expect(finalSnap.outcome.zeroPenalty).toBe(true)
    expect(
      Math.hypot(
        finalSnap.playerPosition.x - BREAKTHROUGH_ARENA_DIMENSIONS.daisCenter.x,
        finalSnap.playerPosition.y - BREAKTHROUGH_ARENA_DIMENSIONS.daisCenter.y,
      ),
    ).toBeLessThanOrEqual(BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx)

    // Verify retreat clears checkpoint + anchor cleanly with zero penalty.
    const retreatArena = new BreakthroughArenaRuntime({
      targetRealmId: 'innate',
      playerMaxHp: 600,
      playerMaxMp: 150,
      playerAttackPower: 100,
      playerMoveSpeedPxPerSec: 220,
      skillPort: realSkillPort,
      equipmentSuppressed: false,
    })
    retreatArena.dispatchCommand({ kind: 'retreat' })
    expect(retreatArena.getSnapshot().outcome).toEqual({
      status: 'retreated',
      equipmentSuppressedCleared: false,
      unlockedTalentRollPending: false,
      zeroPenalty: true,
    })
    const retreatResult = retreatBreakthrough(progression, world)
    expect(retreatResult.zeroPenalty).toBe(true)
    expect(world.savedOverworldAnchor).toBeUndefined()
  })

  it('enforces 2.5D elliptical dais bounds (WORLD_25D_GROUND_Y_RATIO) and inner_fire ellipse checks', () => {
    const { daisCenter, daisRadiusPx } = BREAKTHROUGH_ARENA_DIMENSIONS
    // Clamping directly south of center must respect compressed 2.5D Y-radius.
    const clampedSouth = clampPointToDais({ x: daisCenter.x, y: daisCenter.y + 500 }, daisRadiusPx)
    expect(clampedSouth.x).toBeCloseTo(daisCenter.x, 4)
    expect(clampedSouth.y).toBeCloseTo(daisCenter.y + daisRadiusPx * WORLD_25D_GROUND_Y_RATIO, 4)
    expect(daisGroundDistance(clampedSouth, daisCenter)).toBeCloseTo(daisRadiusPx, 4)

    // Verify inner_fire ring damages player outside the 2.5D elliptical ring even when |dy| < ringRadiusPx.
    const arena = new BreakthroughArenaRuntime({
      targetRealmId: 'innate',
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerAttackPower: 100,
      playerMoveSpeedPxPerSec: 300,
      skillPort: realSkillPort,
      equipmentSuppressed: false,
      initialWaveIndex: 4,
    })
    const initialSnap = arena.getSnapshot()
    expect(initialSnap.phase).toBe('inner_fire')
    expect(initialSnap.playerPosition).toEqual({ x: daisCenter.x, y: daisCenter.y + 135 })
    expect(initialSnap.bossPosition).toEqual({ x: daisCenter.x, y: daisCenter.y - 95 })

    // Move straight south to the elliptical perimeter (~223px below center -> elliptical dist ~360px > ring ~348px).
    for (let i = 0; i < 6; i++) {
      arena.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 }, 0.1)
    }
    const edgePos = arena.getSnapshot().playerPosition
    expect(edgePos.y - daisCenter.y).toBeLessThan(daisRadiusPx * WORLD_25D_GROUND_Y_RATIO + 0.01)

    const hpBeforeBurn = arena.getSnapshot().playerHp
    const burned = arena.step(0.2)
    expect(burned.playerHp).toBeLessThan(hpBeforeBurn)
  })
})
