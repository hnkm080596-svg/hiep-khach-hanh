import { enrollReturningSectMemberForTest } from '../orchestration/sectEnrollmentTestFixture'
// Comprehensive v3.2 unit & integration tests covering #C2, #C3, #C4, #C5.3, #C10.1-C10.2, #C12, and #C14:
// - Chu Thien 8h offline anywhere + Ngo Tinh (+0.5%/pt) + timed wine % buff + safe-zone online meditation
// - 6 fixed farm plots (plot_1..plot_6) with legacy 2-plot expansion, zero island level, zero ghost hermit scrolls
// - Cam Dai & Ky Ban 8h CD spending 15 Hoat Luc & granting +60 cam_nghe / ky_nghe EXP
// - 6 Danh Tuu 60s CD, 30m timed % Chu Thien buff, WorldCombatM4Helper critRating/speed mapping & live expiry
// - Shaolin Xuat Gia fish meat precept (blocks eat before HP/Mood heal, allows selling fish) & combat pill lock
// - Purged legacy Wu Xing/orphaned drops in dungeons, world nodes, quests & pure silent 13 Ming Ji telemetry

import { afterMinigame } from '../../../tests/fixtures/settlement'
import { describe, expect, it } from 'vitest'
import { GOLDEN_WORLD_BOSSES, WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { MOUNT_TIER_CATALOG } from '../../data/equipment/mountCatalog'
import {
  ISLAND_FISH_CATALOG,
  rollIslandFishCatch,
  WUXIA_WINE_COOLDOWN_SEC,
  WUXIA_WINE_DURATION_SEC,
  WUXIA_WINE_RECIPES,
} from '../../data/professions/wineFishSilkCatalog'
import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import { WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { TimeAuthority } from '../idle/TimeAuthority'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { MING_JI_WORD_IDS } from '../mingji/MingJiCatalog'
import {
  buildMingJiLayer6Contribution,
  resolveMingJiUtilityBonuses,
  type MingJiPersistedState,
} from '../mingji/MingJiSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import {
  execInterceptedKernelCommand,
  execToggleChuThienCultivation,
  resolveOfflineChuThienConfig,
  stepChuThienMeditation1Hz,
} from '../orchestration/SessionHomesteadActions'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { buildM4CombatStatModifiers } from '../world-combat/WorldCombatM4Helper'
import { computeDuTienDaoEfficiencyMultiplier } from './DuTienDaoIslandCatalog'
import type { SixArtsHomesteadState } from './HomesteadSystem'
import {
  MUSIC_CHESS_ACTIVITY_ENERGY_COST,
  MUSIC_CHESS_SIX_ART_EXP_GAIN,
  SIX_ARTS_HOMESTEAD_MODULE_ID,
} from './SixArtsHomesteadModule'

describe('Wuxia v3.2 Homestead, Wine/Fish, Chu Thien, Drops & Silent Ming Ji (#C2-#C14)', () => {
  it('[#C10] runs offline 8h Chu Thien anywhere with Ngo Tinh + wine % (zero MingJi), and allows online meditation in any Safe Zone', () => {
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.startNewCharacter({
      characterName: 'Thu Sinh Tester',
      originId: 'thu_sinh',
      gender: 'male',
      wuXing: 10,
      fuYuan: 0,
      hairId: 'default',
      outfitId: 'default',
    })
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'co_ban_noi_cong' }).ok,
    ).toBe(true)

    // Move to wilderness (non-safe zone): online meditation rejected, but offline Chu Thien STILL runs anywhere!
    const roadSlices = session.getDetachedSlices()
    roadSlices.world.currentZoneId = 'road_so_cap_giang_nam'
    roadSlices.player.isCultivatingChuThien = false
    roadSlices.equipment!.materials.ruou_do_khang = 2
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: roadSlices }, wallMs).restored).toBe(true)

    const wildToggle = session.toggleChuThienCultivation()
    expect(wildToggle).toEqual({ ok: false, reason: 'must_be_in_safe_zone' })

    // Drink ruou_do_khang (+20% Chu Thien over 30m) and verify offline config anywhere with Ngo Tinh (10 -> +5%) + thu_sinh (+8%) + wine (+20%) = 1.33x.
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: 'ruou_do_khang' }).ok,
    ).toBe(true)
    const cfgAtLogout = resolveOfflineChuThienConfig({
      slices: session.getDetachedSlices(),
      kernel: session.kernel,
      mingJiOfflineInsightRate: 0.5, // Must be ignored (0 MingJi offline bonus).
      nowMs: wallMs,
    })
    expect(cfgAtLogout.cultivationActive).toBe(true)
    expect(cfgAtLogout.combinedOfflineInsightMult).toBeCloseTo(1 + 0.005 * 10 + 0.08 + 0.2, 5)

    // Offline 15 minutes in wilderness while idle (isCultivatingChuThien === false) credits full 1.33x Chu Thien!
    const savedWild = session.saveNow()
    wallMs += 900_000
    const resumedWild = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    const restoredWild = resumedWild.restoreAndSettle(savedWild, wallMs)
    expect(restoredWild.restored).toBe(true)
    // co_ban_noi_cong rootLv 1 base rate = 0.07/s * 900s * 1.33 = 83.79
    expect(restoredWild.offlineReport?.insightGained).toBeCloseTo(900 * 0.07 * 1.33 / 3, 2)

    // Move to a Safe Zone (town_gia_hung): online meditation succeeds and uses assembled insightGainMultiplier + active wine!
    const townSlices = resumedWild.getDetachedSlices()
    townSlices.world.currentZoneId = 'town_gia_hung'
    expect(resumedWild.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: townSlices }, wallMs).restored).toBe(true)
    expect(resumedWild.toggleChuThienCultivation().ok).toBe(true)

    const beforeOnlineInsight = resumedWild.getDetachedSlices().player.insightCurrent
    monoMs += 1_000
    wallMs += 1_000
    resumedWild.stepFrame(1_000)
    const afterOnlineInsight = resumedWild.getDetachedSlices().player.insightCurrent
    // Active wine still has 15m left -> 0.07 * 1.33 = 0.0931/s.
    expect(afterOnlineInsight - beforeOnlineInsight).toBeCloseTo(0.07 * 1.33, 3)

    // Direct in-combat toggle check rejects cleanly with locked_in_combat.
    const liveSlices = resumedWild.getDetachedSlices()
    liveSlices.player.isCultivatingChuThien = false
    expect(
      execToggleChuThienCultivation({
        kernel: resumedWild.kernel,
        slices: liveSlices,
        inCombat: true,
      }),
    ).toEqual({ ok: false, reason: 'locked_in_combat' })

    // Step helper stops online meditation if player enters wilderness or combat or dies.
    liveSlices.player.isCultivatingChuThien = true
    liveSlices.world.currentZoneId = 'road_so_cap_giang_nam'
    const stopWild = stepChuThienMeditation1Hz({
      slices: liveSlices,
      kernel: resumedWild.kernel,
      sectRegistry: resumedWild.sectRegistry,
      combatSnapshot: { ...resumedWild.getSnapshot(), isInCombat: false },
    })
    expect(stopWild).toEqual({ insightCredited: false, cleared: true })
    expect(liveSlices.player.isCultivatingChuThien).toBe(false)
  })

  it('[#C4] clears legacy farm plot arrays cleanly, strips ghost an_si_* scrolls, and removes island-level fish/efficiency scaling', () => {
    const wallMs = 1_760_100_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.bootOrRestore()

    const initialHs = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(initialHs.plots).toEqual([])

    // Simulate legacy 2-plot save with homesteadLevel 9, legacy crop ID, and ghost hermit scrolls.
    const legacy = session.getDetachedSlices()
    legacy.sixArtsHomestead!.homesteadLevel = 9
    legacy.sixArtsHomestead!.unlockedHermitScrollIds = ['an_si_ngu_phu', 'an_si_tieu_phu']
    legacy.sixArtsHomestead!.plots = [
      { plotId: 'plot_1', cropId: 'linh_chi_thao', plantedAtMs: wallMs - 10_000, completesAtMs: wallMs + 50_000, harvestActivityCost: 12 },
      { plotId: 'plot_2', cropId: 'cam_thao', plantedAtMs: wallMs - 5_000, completesAtMs: wallMs + 25_000, harvestActivityCost: 4 },
    ]
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: legacy }, wallMs).restored).toBe(true)

    const normalizedHs = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(normalizedHs.homesteadLevel).toBe(1)
    expect(normalizedHs.unlockedHermitScrollIds).toEqual([])
    expect(normalizedHs.plots).toEqual([])

    // Zero island-level scaling on efficiency and fishing luck.
    expect(computeDuTienDaoEfficiencyMultiplier(1)).toBe(1.0)
    expect(computeDuTienDaoEfficiencyMultiplier(12)).toBe(1.0)
    const lv1Roll = rollIslandFishCatch({ homesteadLevel: 1, fuYuan: 20, rng: () => 0.72 })
    const lv12Roll = rollIslandFishCatch({ homesteadLevel: 12, fuYuan: 20, rng: () => 0.72 })
    expect(lv1Roll).toEqual(lv12Roll)
  })

  it('[#C2] deducts 15 Hoat Luc and grants +60 cam_nghe / ky_nghe EXP on 8h Cam Dai & Ky Ban plays', () => {
    const wallMs = 1_760_200_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.9 })
    session.bootOrRestore()

    const poolsBefore = session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!
    expect(poolsBefore.activityEnergy).toBe(360)

    const camRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai' }))
    expect(camRes.ok).toBe(true)
    expect(camRes.data?.hoatLucSpent).toBe(MUSIC_CHESS_ACTIVITY_ENERGY_COST)
    expect(camRes.data?.sixArtKey).toBe('cam_nghe')
    expect(camRes.data?.sixArtExpGained).toBe(MUSIC_CHESS_SIX_ART_EXP_GAIN)

    const kyRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_ky_ban' }))
    expect(kyRes.ok).toBe(true)
    expect(kyRes.data?.hoatLucSpent).toBe(MUSIC_CHESS_ACTIVITY_ENERGY_COST)
    expect(kyRes.data?.sixArtKey).toBe('ky_nghe')
    expect(kyRes.data?.sixArtExpGained).toBe(MUSIC_CHESS_SIX_ART_EXP_GAIN)

    const poolsAfter = session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!
    expect(poolsAfter.activityEnergy).toBeCloseTo(360 - 30, 3)

    const hsAfter = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsAfter.sixArts.cam_nghe.exp).toBe(60)
    expect(hsAfter.sixArts.ky_nghe.exp).toBe(60)

    // Insufficient Hoat Luc rejects without triggering cooldown or awarding EXP.
    const lowEnergySession = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    lowEnergySession.bootOrRestore()
    const drained = lowEnergySession.getDetachedSlices()
    drained.resourcePools!.activityEnergy = 10
    expect(lowEnergySession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: drained }, wallMs).restored).toBe(true)
    expect(afterMinigame(() => lowEnergySession.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai' }))).toEqual({
      ok: false,
      reason: 'insufficient_activity_energy',
    })
    expect(afterMinigame(() => lowEnergySession.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_ky_ban' }))).toEqual({
      ok: false,
      reason: 'insufficient_activity_energy',
    })
    const lowHs = lowEnergySession.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(lowHs.sixArts.cam_nghe.exp).toBe(0)
    expect(lowHs.sixArts.ky_nghe.exp).toBe(0)
    expect(lowHs.musicChessPavilion.camDaiNextAvailableAtMs).toBe(0)
    expect(lowHs.musicChessPavilion.kyBanNextAvailableAtMs).toBe(0)
  })

  it('[#C3 + #C5.3] enforces 60s wine CD, timed 30m % Chu Thien buff, critRating/speed combat mapping, Shaolin fish meat precept, and combat pill lock', () => {
    let wallMs = 1_760_300_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.bootOrRestore()

    // All 6 Danh Tuu have 0 flat insightGain, 30m duration, 60s CD, and 0.08..0.32 chuThienInsightGainPct.
    expect(WUXIA_WINE_RECIPES).toHaveLength(6)
    expect(WUXIA_WINE_RECIPES.map((w) => w.chuThienInsightGainPct)).toEqual([0.08, 0.12, 0.15, 0.2, 0.25, 0.32])
    for (const wine of WUXIA_WINE_RECIPES) {
      expect(wine.insightGain).toBe(0)
      expect(wine.durationSeconds).toBe(WUXIA_WINE_DURATION_SEC)
      expect(wine.cooldownSec).toBe(WUXIA_WINE_COOLDOWN_SEC)
    }

    const seeded = session.getDetachedSlices()
    seeded.equipment!.materials.ruou_hau_nhi = 3
    seeded.equipment!.materials.ruou_tuy_sinh_mong_tu = 2
    seeded.equipment!.materials.bound_cuu_hoa_ngoc_lo_hoan = 2
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)

    const insightBefore = session.getDetachedSlices().player.insightCurrent
    const drink1 = session.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: 'ruou_hau_nhi' })
    expect(drink1.ok).toBe(true)
    expect(session.getDetachedSlices().player.insightCurrent).toBe(insightBefore)

    // Spamming a second wine within 60s rejects with consumable_on_cooldown without consuming the item.
    const drinkSpam = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'ruou_tuy_sinh_mong_tu',
    })
    expect(drinkSpam).toMatchObject({ ok: false, reason: 'consumable_on_cooldown' })
    expect(session.getDetachedSlices().equipment!.materials.ruou_tuy_sinh_mong_tu).toBe(2)

    // WorldCombatM4Helper maps critRating -> criticalRate (90 * 0.0005 = 0.045) and speed -> attackSpeed (+10% via speed percent, NOT moveSpeedMultiplier), filtering by live nowMs.
    const econ = session.getM4Snapshot().professionEconomy
    const liveMods = buildM4CombatStatModifiers({ professionEconomy: econ, nowMs: wallMs + 5_000 })
    expect(liveMods.find((m) => m.stat === 'criticalRate')?.flat).toBeCloseTo(0.045, 5)
    expect(liveMods.find((m) => m.stat === 'speed')?.percent).toBeCloseTo(0.1, 5)
    expect(liveMods.some((m) => m.stat === 'moveSpeedMultiplier')).toBe(false)
    expect(liveMods.some((m) => m.stat === 'critRating')).toBe(false)
    expect(buildM4CombatStatModifiers({ professionEconomy: econ, nowMs: wallMs + WUXIA_WINE_DURATION_SEC * 1_000 })).toEqual([])

    // After 60s cooldown, drinking a different wine succeeds and replaces the prior alcohol buff.
    wallMs += 60_000
    const drink2 = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'ruou_tuy_sinh_mong_tu',
    })
    expect(drink2.ok).toBe(true)
    const activeAlcoholBuffs = session.getM4Snapshot().professionEconomy.activeConsumableBuffs.filter((b) => b.isAlcohol)
    expect(activeAlcoholBuffs).toHaveLength(1)
    expect(activeAlcoholBuffs[0]?.consumableId).toBe('ruou_tuy_sinh_mong_tu')

    // P5-A: sect pills (bound_cuu_hoa_ngoc_lo_hoan) are usableInCombat, so consuming one in combat is allowed.
    const slicesForLock = session.getDetachedSlices()
    const lockedRes = execInterceptedKernelCommand({
      kernel: session.kernel,
      slices: slicesForLock,
      sectRegistry: session.sectRegistry,
      command: {
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'consume_food_wine',
        payload: { itemId: 'bound_cuu_hoa_ngoc_lo_hoan' },
      },
      nowMs: wallMs,
      inCombat: true,
    })
    expect(lockedRes.ok).toBe(true)
    expect(slicesForLock.equipment!.materials.bound_cuu_hoa_ngoc_lo_hoan).toBe(1)

    // Shaolin Xuat Gia fish meat precept: all 5 fish are meat; blocked BEFORE HP/Mood heal; selling still allowed!
    expect(ISLAND_FISH_CATALOG).toHaveLength(5)
    for (const fish of ISLAND_FISH_CATALOG) {
      expect(fish.isMeat).toBe(true)
    }
    const monkSession = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    monkSession.bootOrRestore()
    const monkSlices = monkSession.getDetachedSlices()
    monkSlices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    monkSlices.combat.lastHpRatio = 0.5
    monkSlices.equipment!.materials.ca_chep_thanh_giang = 3
    expect(monkSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: monkSlices }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(monkSession, 'thieu_lam', 'xuat_gia').ok).toBe(true)

    const monkHpBefore = monkSession.getSnapshot().player.hp
    const monkMoodBefore = monkSession.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)!.moodScore
    const eatRes = monkSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'ca_chep_thanh_giang',
    })
    expect(eatRes).toEqual({ ok: false, reason: 'sect_precept_blocks_meat' })
    expect(monkSession.getSnapshot().player.hp).toBe(monkHpBefore)
    expect(monkSession.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)!.moodScore).toBe(monkMoodBefore)
    expect(monkSession.getDetachedSlices().equipment!.materials.ca_chep_thanh_giang).toBe(3)

    // Selling fish for Silver still succeeds for Xuat Gia monks.
    const sellRes = monkSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.sell_island_fish',
      fishId: 'ca_chep_thanh_giang',
      qty: 1,
    })
    expect(sellRes.ok).toBe(true)
    expect(monkSession.getDetachedSlices().equipment!.materials.ca_chep_thanh_giang).toBe(2)
  })

  it('[#C12 + #C14] purges legacy Wu Xing/orphaned drops across dungeons, world nodes, quests, and keeps 13 Ming Ji 100% silent telemetry', () => {
    const purgedDungeonIds = new Set([
      'ngu_hanh_tinh_hoa',
      'tuy_co_ngoc_gian',
      'giay_vo_kinh',
      'huyet_tinh_thach',
      'tinh_hoa_bao_the',
    ])
    for (const d of WUXIA_DUNGEONS_CATALOG) {
      for (const matId of Object.keys(d.rewards.materials)) {
        expect(purgedDungeonIds.has(matId), `${d.dungeonId} dropped legacy ${matId}`).toBe(false)
      }
    }
    for (const b of GOLDEN_WORLD_BOSSES) {
      for (const matId of Object.keys(b.rewards.materials)) {
        expect(purgedDungeonIds.has(matId), `${b.bossId} dropped legacy ${matId}`).toBe(false)
      }
    }

    const purgedWorldNodeIds = new Set(['hat_giong_luong', 'nong_san_luong', 'luong_kho_chien_tieu'])
    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      expect(node.professionExpGain, `${node.nodeId} professionExpGain`).toBe(0)
      for (const matId of Object.keys(node.rewardMaterials)) {
        expect(purgedWorldNodeIds.has(matId), `${node.nodeId} dropped legacy ${matId}`).toBe(false)
      }
    }

    for (const quest of WUXIA_QUEST_CATALOG) {
      for (const matId of Object.keys(quest.rewards.materials ?? {})) {
        expect(matId).not.toBe('my_tuu_ngo_dao')
        expect(matId).not.toBe('luong_kho_chien_tieu')
        expect(matId).not.toBe('thanh_tam_tra')
      }
    }

    // [#3] Mount Tiers 1..10 contain zero purged huyet_tinh_thach; Tiers 7-8 use live v3.2 materials.
    for (const mount of MOUNT_TIER_CATALOG) {
      for (const matId of Object.keys(mount.materialCosts)) {
        expect(purgedDungeonIds.has(matId), `Mount tier ${mount.tier} (${mount.mountId}) required purged ${matId}`).toBe(false)
      }
    }
    const tier7Mount = MOUNT_TIER_CATALOG.find((m) => m.mountId === 'han_huyet_bao_ma')!
    const tier8Mount = MOUNT_TIER_CATALOG.find((m) => m.mountId === 'da_chieu_ngoc_su_tu')!
    expect(tier7Mount.materialCosts).toEqual({ huyen_thiet_tinh: 18, nhan_sam: 6, doan_bao_thach: 4 })
    expect(tier8Mount.materialCosts).toEqual({ thien_tinh_thiet: 10, lua_tuyet: 6, doan_bao_thach: 6 })

    // World node harvest grants pure specialized herbs/ores (zero go_tho on world nodes) with strictly 0 legacy metal..earth profession EXP.
    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      expect(node.rewardMaterials.go_tho, `${node.nodeId} must not drop go_tho`).toBeUndefined()
      expect(node.rewardMaterials.go_than, `${node.nodeId} must not drop go_than`).toBeUndefined()
    }
    const wallMs = 1_760_400_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.bootOrRestore()
    const bambooNode = SHARED_WORLD_RESOURCE_NODES.find((n) => n.nodeId === 'node_starter_bamboo_unlimited')!
    const nearBamboo = session.getDetachedSlices()
    nearBamboo.world.currentZoneId = 'zone_starter_courtyard'
    nearBamboo.world.position = { ...bambooNode.position }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: nearBamboo }, wallMs).restored).toBe(true)
    const harvestRes = session.performM4Action({ kind: 'world_harvest_node', nodeId: bambooNode.nodeId })
    expect(harvestRes.ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.cam_thao).toBeGreaterThanOrEqual(3)
    expect(session.getDetachedSlices().equipment!.materials.go_tho).toBeUndefined()
    expect(session.getM4Snapshot().professionEconomy.professionExpByElement).toEqual({
      metal: 0,
      wood: 0,
      water: 0,
      fire: 0,
      earth: 0,
    })

    // 13 Ming Ji: unlocking and inscribing words yields strictly zero utility/combat/craft/escort/offline bonuses.
    for (const wordId of MING_JI_WORD_IDS) {
      session.dispatchKernelCommand({
        moduleId: MING_JI_MODULE_ID,
        action: 'record_telemetry',
        payload: { wordId, delta: 120 },
      })
    }
    session.dispatchKernelCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_realm',
      payload: { realmId: 'great_grandmaster' },
    })
    const mjState = session.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    const util = resolveMingJiUtilityBonuses(mjState, 'great_grandmaster')
    expect(Object.values(util).every((v) => v === 0)).toBe(true)
    const layer6 = buildMingJiLayer6Contribution(mjState, 'great_grandmaster')
    expect(layer6.flatStats).toEqual({})
    expect(layer6.pctStats).toEqual({})

    // PvE convoy silver payout gets 0% hidden MingJi Tieu bonus (exact 100 silver, not 108).
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_pve_convoy',
        payload: { convoyId: 'silent_test', routeId: 'route_1', activityCostOnComplete: 10, rewardSilver: 100 },
      }).ok,
    ).toBe(true)
    const convoyDone = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_pve_convoy',
    })
    expect(convoyDone.ok).toBe(true)
    expect(convoyDone.data?.rawRewardSilver).toBe(100)
  })

  it('expires active Cam Dai song buff on step1Hz and bumps stateEpoch even when pools are full', () => {
    let wallMs = 1_760_600_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.bootOrRestore()

    const camRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai' }))
    expect(camRes.ok).toBe(true)
    const hsMid = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsMid.musicChessPavilion.activeSongBuffId).toBeTruthy()
    const expiresAtMs = hsMid.musicChessPavilion.activeSongExpiresAtMs

    // Refill pools completely so ResourcePoolsModule.onTick1Hz returns false during idle ticks.
    const full = session.getDetachedSlices()
    full.resourcePools!.activityEnergy = 360
    full.resourcePools!.cultivationSpirit = 240
    full.resourcePools!.combatStamina = 480
    full.resourcePools!.lastRefillAtMs = wallMs
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: full }, wallMs).restored).toBe(true)

    const statsBeforeExpiry = session.getAssembledV3Stats()
    expect(statsBeforeExpiry.allDamageBonusPct).toBeGreaterThanOrEqual(0.05)
    const epochBefore = session.kernel.getStateEpoch()

    // While active, 1Hz tick does not clear the song buff.
    wallMs += 10_000
    session.kernel.step1Hz(wallMs)
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.musicChessPavilion.activeSongBuffId).toBeTruthy()

    // Once wallMs crosses activeSongExpiresAtMs, step1Hz clears activeSongBuffId and bumps stateEpoch.
    wallMs = expiresAtMs + 1_000
    session.kernel.step1Hz(wallMs)
    expect(session.kernel.getStateEpoch()).toBeGreaterThan(epochBefore)
    const hsExpired = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsExpired.musicChessPavilion.activeSongBuffId).toBeNull()
    const statsAfterExpiry = session.getAssembledV3Stats()
    expect(statsBeforeExpiry.allDamageBonusPct - statsAfterExpiry.allDamageBonusPct).toBeCloseTo(0.05, 5)
  })
})
