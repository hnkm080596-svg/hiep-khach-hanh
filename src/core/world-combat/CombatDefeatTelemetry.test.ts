// Headless tests for CombatDefeatTelemetry: RingBuffer(64), bucket cap (32),
// 4 normalized cause categories [0, 100], modern drawer routing, and WorldCombatRuntime wiring.

import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { ROAD_HIEM_DIA_SPAWNS } from '../../data/enemies/wave4WorldSpawns'
import {
  ROAD_HIEM_DIA_GROUND_MANIFEST,
  ROAD_HIEM_DIA_ZONE_DEF,
} from '../../data/maps/roadHiemDiaZoneManifest'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import {
  CombatDefeatTelemetry,
  MAX_TELEMETRY_SKILL_BUCKETS,
  RingBuffer,
  TELEMETRY_RING_BUFFER_CAPACITY,
} from './CombatDefeatTelemetry'
import { WorldCombatRuntime } from './WorldCombatRuntime'

describe('CombatDefeatTelemetry & RingBuffer(64)', () => {
  it('wraps O(1) RingBuffer(64) chronologically and caps skill buckets at 32', () => {
    const ring = new RingBuffer<number>(TELEMETRY_RING_BUFFER_CAPACITY)
    expect(ring.capacity).toBe(64)
    for (let i = 1; i <= 80; i += 1) {
      ring.push(i)
    }
    expect(ring.size).toBe(64)
    const arr = ring.toArray()
    expect(arr).toHaveLength(64)
    expect(arr[0]).toBe(17)
    expect(arr[63]).toBe(80)

    const telemetry = new CombatDefeatTelemetry()
    for (let i = 1; i <= 40; i += 1) {
      telemetry.recordDamageTaken({
        sourceId: `enemy_${i}`,
        sourceSkillId: `skill_bucket_${i}`,
        damageTaken: i * 5,
        isTelegraph: i % 2 === 0,
        dodged: false,
        timestampMs: i * 100,
      })
    }
    expect(telemetry.getSkillBucketCount()).toBeLessThanOrEqual(MAX_TELEMETRY_SKILL_BUCKETS)
    const report = telemetry.buildDefeatReport({
      zoneId: 'road_hiem_dia_tay_nam',
      playerMaxHp: 500,
      defeatedAtMs: 5000,
    })
    expect(report.skillBreakdown.length).toBeLessThanOrEqual(MAX_TELEMETRY_SKILL_BUCKETS)
    expect(report.recentEventsCount).toBe(40)
  })

  it('scores all 4 cause categories in [0, 100] and maps strictly to modern drawers', () => {
    const telegraph = new CombatDefeatTelemetry()
    for (let i = 0; i < 4; i += 1) {
      telegraph.recordDamageTaken({
        sourceId: 'boss',
        sourceSkillId: 'heavy_slam',
        damageTaken: 250,
        isTelegraph: true,
        dodged: false,
        timestampMs: i * 1000,
      })
    }
    const rTelegraph = telegraph.buildDefeatReport({ zoneId: 'road_hiem_dia_tay_nam', playerMaxHp: 800, defeatedAtMs: 5000 })
    expect(rTelegraph.primaryCause).toBe('telegraph_avoidance')
    expect(rTelegraph.recommendedDrawer).toBe('progression')
    expect(rTelegraph.undodgedTelegraphHits).toBe(4)
    expect(rTelegraph.telegraphDamageTaken).toBe(1000)

    const qi = new CombatDefeatTelemetry()
    for (let i = 0; i < 4; i += 1) {
      qi.recordOutOfManaCastFailure({
        skillId: 'ultimate_slash',
        slotId: 'ultimate',
        requiredMp: 40,
        currentMp: 5,
        timestampMs: i * 500,
      })
    }
    qi.recordDamageTaken({
      sourceId: 'mob',
      sourceSkillId: 'basic',
      damageTaken: 100,
      isTelegraph: false,
      dodged: false,
      timestampMs: 2500,
    })
    const rQi = qi.buildDefeatReport({ zoneId: 'road_hiem_dia_tay_nam', playerMaxHp: 1000, defeatedAtMs: 3000 })
    expect(rQi.primaryCause).toBe('qi_management')
    expect(rQi.recommendedDrawer).toBe('heart_methods')
    expect(rQi.outOfManaCastFailures).toBe(4)

    const gear = new CombatDefeatTelemetry()
    gear.recordDamageTaken({
      sourceId: 'mob',
      sourceSkillId: 'basic_strike',
      damageTaken: 900,
      isTelegraph: false,
      dodged: false,
      timestampMs: 1000,
    })
    const rGear = gear.buildDefeatReport({ zoneId: 'road_hiem_dia_tay_nam', playerMaxHp: 600, defeatedAtMs: 1500 })
    expect(rGear.primaryCause).toBe('defensive_gear')
    expect(rGear.recommendedDrawer).toBe('equipment')

    const cc = new CombatDefeatTelemetry()
    cc.recordCrowdControl({ sourceId: 'boss', effectKind: 'stun', durationMs: 3200, timestampMs: 1000 })
    const rCc = cc.buildDefeatReport({ zoneId: 'road_hiem_dia_tay_nam', playerMaxHp: 1000, defeatedAtMs: 4200 })
    expect(rCc.primaryCause).toBe('crowd_control')
    expect(rCc.recommendedDrawer).toBe('heart_methods')
    expect(rCc.totalCcDurationMs).toBe(3200)

    for (const r of [rTelegraph, rQi, rGear, rCc]) {
      for (const score of Object.values(r.scores)) {
        expect(score).toBeGreaterThanOrEqual(0)
        expect(score).toBeLessThanOrEqual(100)
      }
      expect(JSON.stringify(r)).not.toContain('equipment_hall')
    }
  })

  it('tracks out-of-mana cast failures and emits defeat report on HP 0 inside WorldCombatRuntime', () => {
    registerProductionZone(ROAD_HIEM_DIA_ZONE_DEF, ROAD_HIEM_DIA_GROUND_MANIFEST)
    const bossSpawn = ROAD_HIEM_DIA_SPAWNS.find((s) => s.tier === 'boss')!
    expect(bossSpawn).toBeDefined()

    const runtime = new WorldCombatRuntime({
      random: () => 0.5,
      clockSeconds: () => 1,
      catalog: {
        skillsBySlot: VO_MON_SKILL_BY_SLOT,
        reactionDefs: CANONICAL_REACTIONS,
        getSpawnsForZone: () => ROAD_HIEM_DIA_SPAWNS,
        getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
      },
    })

    const playerSlice = {
      realmId: 'postnatal' as const,
      sectId: null,
      baseStats: { ...DEFAULT_FIVE_BASE_STATS },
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
    const worldSlice = {
      currentZoneId: ROAD_HIEM_DIA_ZONE_DEF.id,
      position: { x: bossSpawn.position.x, y: bossSpawn.position.y + 32 },
      facing: 'north' as const,
      unlockedZoneIds: [ROAD_HIEM_DIA_ZONE_DEF.id],
      unlockedRelayStationIds: [],
      storyFlags: {},
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    const combatSlice = {
      equippedCombatKitId: VO_MON_BASIC_KIT_ID,
      skillLevels: { vo_mon_tam_bo_quyen: 1 },
      autoCombatEnabled: false,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 0,
    }

    runtime.resetZoneRuntime(ROAD_HIEM_DIA_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate', aimPoint: { ...bossSpawn.position } },
      playerSlice,
      worldSlice,
      combatSlice,
      1050,
    )
    expect(runtime.defeatTelemetry.getRecentEvents().some((e) => e.kind === 'out_of_mana')).toBe(true)

    let nowMs = 1100
    for (let i = 0; i < 400; i += 1) {
      nowMs += 50
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      const snap = runtime.buildDetachedSnapshot(
        playerSlice,
        worldSlice,
        combatSlice,
        { tickCount: i + 1, elapsedSimSeconds: (i + 1) * 0.05 },
        nowMs,
        false,
      )
      if (!snap.player.alive) break
    }

    const report = runtime.getLastDefeatTelemetryReport()
    expect(report).not.toBeNull()
    expect(report!.outOfManaCastFailures).toBe(1)
    expect(report!.undodgedTelegraphHits).toBeGreaterThanOrEqual(1)
    expect(report!.telegraphDamageTaken).toBeGreaterThan(0)

    runtime.dispatchCommand({ kind: 'respawn_player' }, playerSlice, worldSlice, combatSlice, nowMs + 50)
    expect(runtime.getLastDefeatTelemetryReport()).not.toBeNull()
    runtime.dismissDefeatTelemetryReport()
    expect(runtime.getLastDefeatTelemetryReport()).toBeNull()
  })
})
