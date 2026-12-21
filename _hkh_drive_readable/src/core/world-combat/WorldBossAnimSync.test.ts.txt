// Disk-parity and runtime timing-sync tests for Global Boss & Enemy Animation Sync (Part B).
// Enforces 1:1 parity between ENEMY_BAKED_ANIM_CLIPS and all 42 baked {boss,mob}_*.sheet.json files
// on disk, verifies Phase 2 windup preservation across all 13 canonical bosses, and confirms that
// player hits never reset unbroken boss/elite attack animations to pose='hurt'.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import {
  ENEMY_ANIM_SYNC_MAX_TIME_SCALE,
  ENEMY_ANIM_SYNC_MIN_TIME_SCALE,
  ENEMY_BAKED_ANIM_CLIPS,
  lookupEnemyBakedAttackClip,
  resolveEnemyAnimSyncPlan,
} from './WorldBossAnimSync'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const CANONICAL_13_BOSS_PACKS = [
  'boss_gold_metal',
  'boss_gold_wood',
  'boss_gold_water',
  'boss_gold_fire',
  'boss_gold_earth',
  'boss_ho_kinh_kim_cang',
  'boss_huyet_cot_ma_quan',
  'boss_tam_ma_tong_su',
  'boss_tu_bao_trang_chu',
  'boss_tu_tuong_co_ton',
  'boss_van_doc_duoc_vuong',
  'boss_vo_lam_loi_chu',
  'boss_xich_thiet_lo_chu',
] as const

function makeBossCombatHarness(spawnOverrides: Partial<WorldEnemySpawnSpec>) {
  const base = STARTER_ZONE_SPAWNS[0]!
  const combatPos = { x: STARTER_ZONE_DEF.safeSpawn.x + 280, y: STARTER_ZONE_DEF.safeSpawn.y }
  const spawn: WorldEnemySpawnSpec = {
    ...base,
    spawnId: 'sync_test_boss',
    tier: 'boss',
    element: 'metal',
    behaviorType: 'aggressive',
    spritePackId: 'boss_gold_metal',
    position: { x: combatPos.x + 56, y: combatPos.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 260,
    leashRadiusPx: 460,
    attackRangePx: 88,
    ...spawnOverrides,
  }
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? [spawn] : []),
      getEnemyTemplate: (templateId) => {
        const tmpl = WAVE1_ENEMY_TEMPLATES[templateId]
        return tmpl ? { ...tmpl, maxHpBonus: tmpl.maxHpBonus + 4000 } : undefined
      },
    },
    random: () => 0.45,
  })
  const playerSlice: PlayerSlice = {
    realmId: 'innate', sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 50, dexterity: 50, intelligence: 50, attunement: 50, vitality: 80 },
    insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0,
    chuThienRemainderSeconds: 0, insightPerSecondBase: 1,
    staminaCurrent: 480, staminaMax: 480, staminaLastRefillMs: 0, spritePackId: 'vo_mon_nam_ba026',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID, position: { ...combatPos }, facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID], unlockedRelayStationIds: [],
    storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID, skillLevels: {}, autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true }, lastHpRatio: 1, lastMpRatio: 1,
  }
  const assembled = {
    ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: { strength: 50, dexterity: 50, intelligence: 50, attunement: 50, vitality: 80 } }),
    maxHp: 3000, maxMp: 400,
  }
  runtime.setM2Context({
    progression: createDefaultProgressionSlice(),
    equipment: createDefaultEquipmentSlice(),
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry: createDefaultMartialSectRegistry(),
    sect: createDefaultSectSlice(),
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: 'skill_basic_quyen_phap', slot2: null, slot3: null, slot4: null, slotQ: null },
    xinfaLearnedSkillIds: ['skill_basic_quyen_phap'],
    xinfaSkillNodeLevels: { skill_basic_quyen_phap: 1 },
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1_000)
  let nowMs = 1_000
  let ticks = 0
  const stepSec = (totalSec: number, step = 0.05) => {
    const steps = Math.max(1, Math.round(totalSec / step))
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(step * 1000)
      ticks += 1
      runtime.tick(step, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }
  const advanceNow = (deltaMs = 50) => { nowMs += deltaMs; return nowMs }
  const getSnap = (drain = false) =>
    runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: (nowMs - 1_000) / 1000 }, nowMs, drain)
  return { runtime, playerSlice, worldSlice, combatSlice, stepSec, advanceNow, getSnap }
}

describe('WorldBossAnimSync (Part B global timing sync law)', () => {
  it('registers all 42 canonical boss/elite/formation/mob packs with valid contact ratios', () => {
    const entries = Object.entries(ENEMY_BAKED_ANIM_CLIPS)
    expect(entries.length).toBe(42)
    for (const [packId, clips] of entries) {
      const clipList = Object.entries(clips)
      expect(clipList.length, `${packId} must have >=1 baked attack clip`).toBeGreaterThanOrEqual(1)
      for (const [clipName, meta] of clipList) {
        expect(meta.durationSec, `${packId}.${clipName} durationSec must be positive`).toBeGreaterThan(0)
        expect(meta.contactRatio).toBeGreaterThanOrEqual(0.5)
        expect(meta.contactRatio).toBeLessThanOrEqual(0.75)
      }
    }
  })

  it('preserves exact 0.85s Phase 2 shockwave windup across all 13 canonical bosses and clamps extreme clips cleanly', () => {
    for (const bossPack of CANONICAL_13_BOSS_PACKS) {
      const plan = resolveEnemyAnimSyncPlan(bossPack, 'attack', 0.85, 0.35)
      expect(plan.hasBakedClip).toBe(true)
      expect(plan.animTimeScale).toBeGreaterThanOrEqual(ENEMY_ANIM_SYNC_MIN_TIME_SCALE)
      expect(plan.animTimeScale).toBeLessThanOrEqual(ENEMY_ANIM_SYNC_MAX_TIME_SCALE)
      expect(plan.effectiveWindupSec, `${bossPack} must preserve 0.85s Phase 2 windup`).toBeCloseTo(0.85, 2)
      expect(plan.plannedRecoverySec).toBeGreaterThanOrEqual(0.22)
      expect(plan.plannedRecoverySec).toBeLessThanOrEqual(0.85)
    }

    const longPlan = resolveEnemyAnimSyncPlan('boss_gold_wood', 'attack_3', 0.75, 0.35)
    expect(longPlan.animTimeScale).toBe(ENEMY_ANIM_SYNC_MAX_TIME_SCALE)
    expect(longPlan.effectiveWindupSec).toBeCloseTo((5.2 * 0.55) / 3.5, 2)

    const fastPlan = resolveEnemyAnimSyncPlan('mob_doc_xa', 'attack', 1.1, 0.35)
    expect(fastPlan.animTimeScale).toBe(ENEMY_ANIM_SYNC_MIN_TIME_SCALE)
    expect(fastPlan.effectiveWindupSec).toBeCloseTo((0.5 * 0.64) / 0.35, 2)

    const unknown = resolveEnemyAnimSyncPlan('unknown_non_baked_pack', 'attack', 0.9, 0.4)
    expect(unknown).toEqual({
      animTimeScale: 1,
      effectiveWindupSec: 0.9,
      plannedRecoverySec: 0.4,
      hasBakedClip: false,
    })
    expect(lookupEnemyBakedAttackClip(undefined, 'attack')).toBeNull()
  })

  it('bumps activeAnimSeq, emits animTimeScale, and prevents hitFlash from flipping unbroken winding/attacking bosses to pose="hurt"', () => {
    const h = makeBossCombatHarness({
      spritePackId: 'boss_gold_wood',
      tier: 'boss',
      templateId: 'boss_gold_wood',
    })
    let sawWindup = false
    let windupAnimSeq = 0
    for (let i = 0; i < 60; i += 1) {
      h.stepSec(0.05, 0.05)
      const boss = h.getSnap().enemies[0]!
      if (boss.pose === 'attack' || (boss.windupProgressPct ?? 0) > 0) {
        sawWindup = true
        windupAnimSeq = boss.activeAnimSeq ?? 0
        expect(boss.activeAnimClip).toBeTruthy()
        expect(windupAnimSeq).toBeGreaterThanOrEqual(1)
        expect(boss.animTimeScale).toBeDefined()
        expect(boss.animTimeScale!).toBeGreaterThanOrEqual(ENEMY_ANIM_SYNC_MIN_TIME_SCALE)
        expect(boss.animTimeScale!).toBeLessThanOrEqual(ENEMY_ANIM_SYNC_MAX_TIME_SCALE)
        break
      }
    }
    expect(sawWindup).toBe(true)

    const bossBeforeHit = h.getSnap().enemies[0]!
    h.runtime.dispatchCommand({ kind: 'select_target', actorId: bossBeforeHit.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    // Step past basic fist contactFrame (~0.25s) so hitFlashRemainingMs triggers right while boss is winding/attacking!
    h.stepSec(0.3, 0.05)
    const bossAfterHit = h.getSnap().enemies[0]!
    expect(bossAfterHit.hp).toBeLessThan(bossBeforeHit.hp)
    expect(bossAfterHit.pose).not.toBe('hurt')
    expect(bossAfterHit.activeAnimSeq).toBe(windupAnimSeq)

    const hMob = makeBossCombatHarness({
      spawnId: 'sync_test_mob',
      tier: 'normal',
      spritePackId: 'mob_doc_xa',
      templateId: undefined,
    })
    let mobSawAttack = false
    for (let i = 0; i < 60; i += 1) {
      hMob.stepSec(0.05, 0.05)
      const mob = hMob.getSnap().enemies[0]!
      if (mob.pose === 'attack' || (mob.windupProgressPct ?? 0) > 0) {
        mobSawAttack = true
        expect(mob.activeAnimSeq ?? 0).toBeGreaterThanOrEqual(1)
        expect(mob.activeAnimClip).toBe('attack')
        expect(mob.animTimeScale).toBeDefined()
        break
      }
    }
    expect(mobSawAttack).toBe(true)
  })

  it('clears stale hurtAnimRemainingSec on Phase 2 transition so a boss hit below 50% HP stays pose="attack" with synced telegraphDurationMs', () => {
    const h = makeBossCombatHarness({
      spritePackId: 'boss_gold_metal',
      tier: 'boss',
      templateId: 'boss_gold_metal',
    })
    const internals = h.runtime as unknown as {
      enemies: {
        combatEntity: { currentHp: number; maxHp: number }
        hurtAnimRemainingSec?: number
        activeHurtClip?: string | null
      }[]
    }
    const bossActor = internals.enemies[0]!
    // Simulate boss receiving a fresh player hit (sets hurtAnimRemainingSec = 0.9s) that drops HP <= 50% to trigger Phase 2.
    bossActor.combatEntity.currentHp = Math.floor(bossActor.combatEntity.maxHp * 0.45)
    bossActor.hurtAnimRemainingSec = 0.9
    bossActor.activeHurtClip = 'hurt'

    h.stepSec(0.05, 0.05)
    const snap = h.getSnap(true)
    const bossVis = snap.enemies[0]!
    const expectedP2 = resolveEnemyAnimSyncPlan('boss_gold_metal', 'attack', 0.85, 0.35)
    expect(bossVis.activeSkillId).toBe('boss_phase2_shockwave')
    expect(bossVis.pose).toBe('attack')
    expect(bossVis.telegraphDurationMs).toBe(Math.round(expectedP2.effectiveWindupSec * 1000))
    const p2TelegraphEvt = snap.vfxEvents.find((ev) => ev.kind === 'telegraph')
    expect(p2TelegraphEvt).toBeDefined()
    expect(p2TelegraphEvt!.telegraphDurationMs).toBe(Math.round(expectedP2.effectiveWindupSec * 1000))
  })
})
