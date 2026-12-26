// Wave 2 regression tests covering the [G] vs [1] vs [Space] combat autonomy split,
// unified [Z] meditation, toggle_auto_attack, OOC mount speed, respawn_player intercept,
// Boss Phase 2 damage multiplier, dungeon re-entry guard, and un-aliased 5-Port NPCs.

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { DungeonArenaRuntime } from '@/core/dungeon/DungeonArenaRuntime'
import { asCombatEntityId } from '@/core/foundation/ids'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { STARTER_ZONE_DEF, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { resolveNpcDialogueProfile } from '@/data/npcs/npcDialogueRegistry'
import { createEnemyCombatAiState, evaluateLiveEnemyAuraModifiers } from './EnemySkillAndPhaseAi'
import { buildFallbackPlayerAssembledStats, buildResolvedCombatStatsFromAssembled } from '@/core/combat/assembledCombatAdapter'
import { XINFA_SCROLL_CATALOG_V3 } from '@/data/xinfa/xinfaCatalogV3'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '@/data/martial-arts/voMonBasicKit'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { createInitialSessionSlices } from '@/core/orchestration/SessionRestoreHelper'

function makeCoordinator(nowMs = 1_760_100_000_000): SessionCoordinator {
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
  })
  coord.startNewCharacter({
    characterName: 'Wave2Tester',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 0,
    fuYuan: 10,
  })
  return coord
}

describe('Wave 2 Combat Autonomy & Cross-System Audit Fixes', () => {
  it('defaults [G] auto-hunt OFF, keeps [1] auto-attack ON & toggleable via toggle_auto_attack, and syncs set_mount_ride', () => {
    const coord = makeCoordinator()
    const bootSnap = coord.getSnapshot()
    expect(bootSnap.autoCombatEnabled).toBe(false)
    expect(bootSnap.autoAttackEnabled).toBe(true)

    expect(coord.dispatchCommand({ kind: 'toggle_auto_attack', enabled: false }).ok).toBe(true)
    expect(coord.getSnapshot().autoAttackEnabled).toBe(false)
    expect(coord.dispatchCommand({ kind: 'toggle_auto_attack', enabled: true }).ok).toBe(true)
    expect(coord.getSnapshot().autoAttackEnabled).toBe(true)

    expect(coord.dispatchCommand({ kind: 'set_mount_ride', enabled: false }).ok).toBe(true)
    expect(coord.dispatchCommand({ kind: 'set_mount_ride', enabled: true }).ok).toBe(true)
  })

  it('kites when too close with ranged weapon during [G] auto-hunt and never auto-casts [Space]', () => {
    const rangedSkill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_am_khi')!.combatSkillDef!
    const runtime = new WorldCombatRuntime({
      random: () => 0.5,
      clockSeconds: () => 1,
      catalog: {
        skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, auto: rangedSkill },
        getSpawnsForZone: () => STARTER_ZONE_SPAWNS,
        getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
      },
    })
    const slices = createInitialSessionSlices(1_760_100_000_000, STARTER_ZONE_DEF)
    const dummySpawn = STARTER_ZONE_SPAWNS.find((s) => s.templateId === 'moc_nhan_za001')!
    slices.world.position = { x: dummySpawn.position.x - 45, y: dummySpawn.position.y }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, slices.player, slices.world, slices.combat, 1000)
    const dummy = runtime.buildDetachedSnapshot(slices.player, slices.world, slices.combat, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false).enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, slices.player, slices.world, slices.combat, 1005)
    runtime.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true }, slices.player, slices.world, slices.combat, 1010)
    const startX = runtime.buildDetachedSnapshot(slices.player, slices.world, slices.combat, { tickCount: 0, elapsedSimSeconds: 0 }, 1010, false).player.x
    for (let i = 1; i <= 12; i += 1) {
      runtime.tick(0.05, slices.player, slices.world, slices.combat, 1010 + i * 50)
    }
    const afterKite = runtime.buildDetachedSnapshot(slices.player, slices.world, slices.combat, { tickCount: 12, elapsedSimSeconds: 0.6 }, 1610, false)
    const telemetry = runtime.consumeTelemetryEvents()
    expect(afterKite.player.x).toBeLessThan(startX)
    expect(telemetry.some((e) => e.type === 'skill_cast' && e.slotId === 'agile')).toBe(false)
  })

  it('unifies [Z] Toa Thien with Chu Thien cultivation and intercepts respawn_player to Van Te Dao home island', () => {
    const coord = makeCoordinator()
    const slicesBefore = coord.getDetachedSlices()
    const coBan = XINFA_SCROLL_CATALOG_V3.find((s) => s.scrollId === 'co_ban_noi_cong')
    expect(coBan).toBeDefined()

    const restOn = coord.dispatchCommand({ kind: 'toggle_rest', active: true })
    expect(restOn.ok).toBe(true)
    expect(coord.getSnapshot().isResting).toBe(true)
    expect(coord.getDetachedSlices().player.isCultivatingChuThien).toBe(true)

    const restOff = coord.dispatchCommand({ kind: 'toggle_rest', active: false })
    expect(restOff.ok).toBe(true)
    expect(coord.getSnapshot().isResting).toBe(false)
    expect(coord.getDetachedSlices().player.isCultivatingChuThien).toBe(false)

    expect(slicesBefore.world.currentZoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    // Island departure requires boat travel to a harbor zone first.
    expect(coord.teleportViaBoat('town_gia_hung').ok).toBe(true)
    const teleportRes = coord.teleportToZone(STARTER_ZONE_ID)
    expect(teleportRes.ok).toBe(true)
    expect(coord.getDetachedSlices().world.currentZoneId).toBe(STARTER_ZONE_ID)
    // Respawn is not a free travel action for a living character.
    expect(coord.dispatchCommand({ kind: 'respawn_player' }).ok).toBe(true)
    expect(coord.getDetachedSlices().world.currentZoneId).toBe(STARTER_ZONE_ID)
    coord.combatRuntime.getPlayerCombatEntity()!.currentHp = 0
    coord.combatRuntime.getPlayerCombatEntity()!.alive = false
    expect(coord.dispatchCommand({ kind: 'respawn_player' }).ok).toBe(true)
    expect(coord.getDetachedSlices().world.currentZoneId).toBe(DU_TIEN_DAO_ZONE_ID)
  })

  it('wires Boss Phase 2 damage multiplier, guards DungeonArenaRuntime re-entry, un-aliases 5-Port NPCs, and fixes zone links', () => {
    const ai = createEnemyCombatAiState({
      tier: 'boss',
      templateId: 'boss_tu_tuong_co_ton',
      phase2DamageMultiplier: 1.6,
      jx1Auras: [],
    })
    const p1Mods = evaluateLiveEnemyAuraModifiers(ai, 1000, 1000)
    ai.bossPhase = 2
    const p2Mods = evaluateLiveEnemyAuraModifiers(ai, 400, 1000)
    expect(p1Mods.damageMultiplier).toBeCloseTo(1.0, 3)
    expect(p2Mods.damageMultiplier).toBeCloseTo(1.6, 3)

    const arena = new DungeonArenaRuntime()
    const playerStats = buildFallbackPlayerAssembledStats({ realmId: 'great_grandmaster', baseStats: DEFAULT_FIVE_BASE_STATS })
    const resolvedStats = buildResolvedCombatStatsFromAssembled({ assembled: playerStats, zoneTierIndex: 2 })
    const pEntity = {
      id: asCombatEntityId('player'),
      templateId: VO_MON_BASIC_KIT_ID,
      name: 'Tester',
      type: 'player' as const,
      baseStats: resolvedStats,
      stats: resolvedStats,
      currentHp: 5000,
      maxHp: 5000,
      currentMp: 500,
      maxMp: 500,
      currentWard: 0,
      currentEarthArmor: 0,
      maxEarthArmor: 0,
      secondsSinceLastHitLanded: 99,
      realmIndex: 3,
      zoneTierIndex: 0,
      alive: true,
    }
    expect(
      arena.enterArena({
        dungeonId: 'dungeon_tang_kinh_cac',
        playerEntity: pEntity,
        playerRealmId: 'great_grandmaster',
        previousZoneId: STARTER_ZONE_ID,
        nowMs: 1000,
      }).ok,
    ).toBe(true)
    const reentry = arena.enterArena({
      dungeonId: 'dungeon_huyet_tri_luyen_cot',
      playerEntity: pEntity,
      playerRealmId: 'great_grandmaster',
      previousZoneId: STARTER_ZONE_ID,
      nowMs: 2000,
    })
    expect(reentry.ok).toBe(false)
    expect(reentry.reason).toBe('dungeon_already_active')

    expect(Boolean(resolveNpcDialogueProfile('npc_truong_thon').isFallback)).toBe(false)
    expect(Boolean(resolveNpcDialogueProfile('npc_road_hiem_dia_garrison_warden').isFallback)).toBe(false)
    const huyenTu = resolveNpcDialogueProfile('npc_thieu_lam_huyen_tu')
    expect(huyenTu.npcId).toBe('npc_thieu_lam_huyen_tu')
    expect(huyenTu.impartOffers.every((o) => o.condition?.requiredSectId === 'thieu_lam')).toBe(true)
    const truongMon = resolveNpcDialogueProfile('npc_vo_dang_truong_mon')
    expect(truongMon.npcId).toBe('npc_vo_dang_truong_mon')
    expect(truongMon.impartOffers.every((o) => o.condition?.requiredSectId === 'vo_dang')).toBe(true)

    const coord = makeCoordinator()
    const footVd = coord.getResolvedWorldZone('foot_vo_dang')
    const footTl = coord.getResolvedWorldZone('foot_thieu_lam')
    const vls = coord.getResolvedWorldZone('vo_luong_son')
    const cavern = coord.getResolvedWorldZone('dong_phu_vo_luong_son')
    expect(footVd?.portals.find((p) => p.id === 'portal_foot_vo_dang_to_road_so_cap')?.targetSpawn).toEqual({ x: 1380, y: 390 })
    expect(footTl?.portals.find((p) => p.id === 'portal_foot_thieu_lam_to_road_so_cap')?.targetSpawn).toEqual({ x: 3220, y: 390 })
    expect(vls?.portals.find((p) => p.targetZoneId === 'dong_phu_vo_luong_son')?.requiredStoryFlag).toBe('ky_ngo_7b_opened_cavern')
    expect(cavern?.unlockStoryFlag).toBe('ky_ngo_7b_opened_cavern')
    expect(STARTER_ZONE_DEF.id).toBe(STARTER_ZONE_ID)
  })
})
