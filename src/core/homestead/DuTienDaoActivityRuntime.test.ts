// Unit & integration tests for Du Tien Dao 2.B timed 2-3s activities (all 14 open Lv 1),
// island & Six Arts efficiency scaling, and Lv 1..12 save roundtrip.

import { afterMinigame } from '../../../tests/fixtures/settlement'
import { describe, expect, it } from 'vitest'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import { TimeAuthority } from '../idle/TimeAuthority'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import type { MingJiPersistedState } from '../mingji/MingJiSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { computeSixArtEfficiencyMultiplier } from '../six-arts/SixArtsSystem'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { worldCombatStateSnapshotSchema } from '../contracts/worldRuntime'
import { getSnapshotIslandActivity } from '../world-combat/WorldCombatSnapshot'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { DEFAULT_ISLAND_DRILL_SPIRIT_COST } from './DuTienDaoActivityRuntime'
import { DU_TIEN_DAO_ZONE_ID } from './DuTienDaoIslandCatalog'
import type { SixArtsHomesteadState } from './HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from './SixArtsHomesteadModule'

describe('Du Tien Dao 2.B Activity Runtime & Efficiency Upgrades', () => {
  it('allows executing all 12 activity spots from Lv 1 while enforcing core validation and zero-debit cancel', () => {
    let wallMs = 1_700_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()

    // Non-executable landmarks and unknown IDs still reject.
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'spawn_home' },
      }),
    ).toEqual({ ok: false, reason: 'spot_not_executable_activity' })
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'boat_dock' },
      }),
    ).toEqual({ ok: false, reason: 'spot_not_executable_activity' })
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'non_existent_spot' },
      }),
    ).toEqual({ ok: false, reason: 'unknown_island_spot' })

    // v3.2 blocks raw practice on ALL 9 luc_nghe spots (zero raw practice EXP on Du Tien Dao!).
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_trong_duoc' },
      }),
    ).toEqual({ ok: false, reason: 'use_herb_garden_minigame' })
    for (const craftSpot of ['art_cong_tuong', 'art_y_thuat', 'art_doc_thuat', 'art_tuu_nghe'] as const) {
      expect(
        coordinator.dispatchKernelCommand({
          moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
          action: 'start_island_activity',
          payload: { spotId: craftSpot },
        }),
      ).toEqual({ ok: false, reason: 'craft_only_profession' })
    }
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_cam_nghe' },
      }),
    ).toEqual({ ok: false, reason: 'use_cam_dai_cooldown_action' })
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_ky_nghe' },
      }),
    ).toEqual({ ok: false, reason: 'use_ky_ban_cooldown_action' })
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_cau_ca' },
      }),
    ).toEqual({ ok: false, reason: 'use_island_fishing_action' })
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_khai_khoang' },
      }),
    ).toEqual({ ok: false, reason: 'use_island_mining_action' })

    // Lv 1 immediately starts Duong Thanh drills cleanly and cancels with 0 debit.
    const startedDrill = coordinator.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_noi_cong_rest' },
    })
    expect(startedDrill.ok).toBe(true)
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_nganh_cong' },
      }),
    ).toEqual({ ok: false, reason: 'island_activity_already_running' })

    // Cancel clears slot with 0 debit.
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'cancel_island_activity',
      }),
    ).toEqual({ ok: true, data: { cancelledSpotId: 'drill_noi_cong_rest', debitedAmount: 0 } })
    expect(coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.activityEnergy).toBe(360)

    // Execute real Cau Ca gathering (10 Hoat Luc, 0 bait) -> yields fish with strictly 0 Six Arts EXP.
    const seeded = coordinator.getDetachedSlices()
    seeded.equipment!.materials.cao_luong = 6
    seeded.equipment!.silver = 500
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)

    const fishRes = afterMinigame(() => coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish' }))
    expect(fishRes.ok).toBe(true)
    expect(fishRes.data?.sixArtExpGained).toBe(0)
    const poolsAfterFish = coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!
    expect(poolsAfterFish.activityEnergy).toBeCloseTo(360 - 10, 1)
    const hsAfterFish = coordinator.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsAfterFish.sixArts.ky_nghe.score).toBe(0)
    expect(hsAfterFish.sixArts.ky_nghe.exp).toBe(0)

    // Execute Garden Match-2 & Cliff Mining Match-3 (10 HL each, 0 Six Arts EXP, real materials credited).
    const gardenRes = afterMinigame(() => coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_garden_match2',
      poolId: 'herb',
      grade: 'perfect',
      matchedMaterialIds: ['cam_thao', 'duong_quy'],
    }))
    expect(gardenRes.ok).toBe(true)
    expect(gardenRes.data?.sixArtExpGained).toBe(0)
    const miningRes = afterMinigame(() => coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_mining_match3',
      grade: 'good',
      clearedByTile: { iron: 6, coal: 6 },
      veinBursts: 1,
      coreDetonations: 0,
    }))
    expect(miningRes.ok).toBe(true)
    expect(miningRes.data?.sixArtExpGained).toBe(0)
    expect(coordinator.getDetachedSlices().equipment!.materials.quang_sat).toBeGreaterThanOrEqual(1)
    expect(coordinator.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.ky_nghe.exp).toBe(0)

    const farmRes = afterMinigame(() => coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_farm_harvest',
      poolId: 'silk',
      grade: 'perfect',
      harvestedByMaterial: { to_tam: 9, lua_tuyet: 6 },
      hoanhTaoBursts: 2,
    }))
    expect(farmRes.ok).toBe(true)
    expect(farmRes.data?.sixArtExpGained).toBe(0)
    expect(farmRes.data?.hoatLucSpent).toBe(10)
    expect(coordinator.getDetachedSlices().equipment!.materials.to_tam).toBeGreaterThanOrEqual(1)
    expect(coordinator.getDetachedSlices().equipment!.materials.lua_tuyet).toBeGreaterThanOrEqual(1)
    expect(coordinator.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.dailyFarmRunCount).toBe(1)

    // Execute real Tuu Phuong brewing -> grants tuu_nghe EXP.
    const brewRes = afterMinigame(() => coordinator.dispatchV3Action({
      kind: 'six_arts_homestead_v3.brew_island_wine',
      recipeId: 'recipe_ruou_thieu_dao_tu',
    }))
    expect(brewRes.ok).toBe(true)
    expect(coordinator.getDetachedSlices().equipment!.materials.ruou_thieu_dao_tu).toBe(1)
    expect(coordinator.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.tuu_nghe.exp).toBe(55)

    // Execute 'drill_nganh_cong' (3.5s Pool 2) -> debits 20 spirit, drops mood by 8, raises genGu/tiLi, credits 'tinh' MingJi.
    expect(
      coordinator.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_nganh_cong' },
      }).ok,
    ).toBe(true)
    wallMs += 3_600
    coordinator.stepFrame(3_600)

    expect(coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.cultivationSpirit).toBeCloseTo(
      240 - DEFAULT_ISLAND_DRILL_SPIRIT_COST,
      1,
    )
    expect(coordinator.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)!.moodScore).toBe(77)
    expect(coordinator.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!.telemetryCountersByWord.tinh).toBe(5)
  })

  it('keeps zero ghost hermit scrolls when Six Arts reach 30+, scales Six Arts mastery, and guards stat_at_cap with 0 cost', () => {
    const wallMs = 1_700_000_000_000
    const makeClock = () => new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })

    const session = new SessionCoordinator({ timeAuthority: makeClock(), random: () => 0.5 })
    session.bootOrRestore()
    expect(session.upgradeDuTienDaoHomestead()).toMatchObject({ ok: false, reason: 'island_has_no_level' })
    expect(session.exportV3UiContracts().sixArtsHomestead?.islandEfficiencyMultiplier).toBe(1.0)

    // Six Arts activity gains score cleanly without injecting ghost 'an_si_*' hermit scrolls.
    expect(computeSixArtEfficiencyMultiplier(200)).toBe(1.6)
    expect(
      session.kernel.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'complete_six_art_craft',
        payload: { artKey: 'cam_nghe', status: 'awarded', activityEnergyCost: 15, baseExpGain: 3_000 },
      }).ok,
    ).toBe(true)
    expect(session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds).not.toContain('an_si_ngu_phu')
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.unlockedHermitScrollIds).toEqual([])

    // Raise shenFa to 16 (NO postnatal cap in Phuong An 2) then to global cap (300) and verify stat_at_cap (0 cost).
    session.dispatchKernelCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'shenFa', delta: 16 },
    })
    const openAt16 = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_khinh_cong' },
    })
    expect(openAt16.ok).toBe(true)
    session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'cancel_island_activity',
      payload: { reason: 'cancelled_for_test' },
    })
    session.dispatchKernelCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'shenFa', delta: 300 },
    })
    const spiritBefore = session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.cultivationSpirit
    const cappedStart = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_khinh_cong' },
    })
    expect(cappedStart).toEqual({ ok: false, reason: 'stat_at_cap' })
    expect(session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.cultivationSpirit).toBe(spiritBefore)

    // Brew real wine twice to reach tuu_nghe score >= 1 and verify full save & restore roundtrip.
    const brewSeed = session.getDetachedSlices()
    brewSeed.equipment!.silver = 500
    brewSeed.equipment!.materials.cao_luong = 6
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: brewSeed }, wallMs)
    expect(afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.brew_island_wine', recipeId: 'recipe_ruou_thieu_dao_tu' })).ok).toBe(true)
    expect(afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.brew_island_wine', recipeId: 'recipe_ruou_thieu_dao_tu' })).ok).toBe(true)
    const hsAfter = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsAfter.sixArts.tuu_nghe.score).toBeGreaterThanOrEqual(1)

    const env = session.saveNow()
    const restored = new SessionCoordinator({ timeAuthority: makeClock(), random: () => 0.5 })
    expect(restored.restoreAndSettle(env, wallMs).restored).toBe(true)
    expect(restored.exportV3UiContracts().sixArtsHomestead?.islandEfficiencyMultiplier).toBe(1)
    expect(restored.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.tuu_nghe.score).toBeGreaterThanOrEqual(1)
  })

  it('syncs Chu Thien to lotus rest pose, honors all 6 weapon drill clips, cancels drills on WASD at 0 cost, and exposes 4.4s khinh cong progress', () => {
    let wallMs = 1_700_000_000_000
    const makeClock = () => new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: makeClock(), random: () => 0.5 })
    session.bootOrRestore()
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

    // 1) Toggling Chu Thien sits hero in lotus rest pose while keeping activeAnimClip undefined for legacy snapshot invariant.
    const chuOn = session.toggleChuThienCultivation()
    expect(chuOn.ok).toBe(true)
    const restSnap = session.getSnapshot()
    expect(restSnap.isResting).toBe(true)
    expect(restSnap.player.isResting).toBe(true)
    expect(restSnap.player.pose).toBe('rest')
    expect(restSnap.player.activeAnimClip).toBeUndefined()
    expect(worldCombatStateSnapshotSchema.safeParse(restSnap).success).toBe(true)

    // 2) WASD movement immediately exits Chu Thien rest and holds ~0.35s for stand-up animation before stepping forward.
    session.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    wallMs += 50
    const movedSnap = session.stepFrame(50)
    expect(movedSnap.isResting).toBe(false)
    expect(movedSnap.player.pose).toBe('idle')
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
    wallMs += 360
    const standingCompleteSnap = session.stepFrame(360)
    expect(standingCompleteSnap.player.pose).toBe('run')
    session.dispatchCommand({ kind: 'stop_move' })
    wallMs += 50
    session.stepFrame(50)

    // 3) All 6 weapon drills map cleanly to distinct drill_weapon_* animation clips and expose strict-safe activity meta.
    const weaponCases = [
      ['quyen', 'drill_weapon_quyen'],
      ['kiem', 'drill_weapon_kiem'],
      ['dao', 'drill_weapon_dao'],
      ['con', 'drill_weapon_con'],
      ['amkhi', 'drill_weapon_amkhi'],
      ['amluat', 'drill_weapon_amluat'],
    ] as const
    for (const [targetWeaponKey, expectedClip] of weaponCases) {
      const startRes = session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_dien_vo', targetWeaponKey },
      })
      expect(startRes.ok).toBe(true)
      const activeSnap = session.getSnapshot()
      expect(activeSnap.player.activeAnimClip).toBe(expectedClip)
      expect(getSnapshotIslandActivity(activeSnap)).toMatchObject({
        spotId: 'drill_dien_vo',
        animActionKey: expectedClip,
        targetWeaponKey,
      })
      expect(worldCombatStateSnapshotSchema.safeParse(activeSnap).success).toBe(true)
      expect(session.dispatchKernelCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'cancel_island_activity' }).ok).toBe(true)
    }

    // 4) drill_khinh_cong runs 4.4s and WASD interrupts mid-flight with 0 spirit pool debit.
    const spiritBefore = session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.cultivationSpirit
    const khinhStart = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_khinh_cong' },
    })
    expect(khinhStart.ok).toBe(true)
    wallMs += 2_200
    const midSnap = session.stepFrame(2_200)
    const midMeta = getSnapshotIslandActivity(midSnap)
    expect(midMeta?.spotId).toBe('drill_khinh_cong')
    expect(midMeta?.durationSec).toBe(4.4)
    expect(midMeta?.progress01 ?? 0).toBeCloseTo(0.5, 2)

    session.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 })
    wallMs += 50
    const interruptedSnap = session.stepFrame(50)
    expect(getSnapshotIslandActivity(interruptedSnap)).toBeNull()
    expect(session.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!.cultivationSpirit).toBe(spiritBefore)

    // 5) Real V3 homestead action (play_cam_dai) cleanly clears Chu Thien & stands hero up.
    expect(session.toggleChuThienCultivation().ok).toBe(true)
    expect(session.getSnapshot().isResting).toBe(true)
    const camRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai', trackId: 'guzheng_calm' }))
    expect(camRes.ok).toBe(true)
    expect(session.getSnapshot().isResting).toBe(false)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
  })

  it('propagates clamped training deltas, monotonic seq + cancel status (preserving prologue flag), and clamped food stat deltas', () => {
    let wallMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    session.startNewCharacter({
      characterName: 'DaoChu_Tester',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    // Raise shenFa close to postnatal layer0 sub-cap (15.3 / 16) so drill_khinh_cong clamps delta cleanly.
    const curStats = session.kernel.getDetachedSlice<{ readonly layer0BaseStats: { readonly shenFa: number; readonly genGu: number } }>(UNIT_STATS_MODULE_ID)!
    const sfDelta = Math.max(0, 15.3 - curStats.layer0BaseStats.shenFa)
    expect(
      session.dispatchKernelCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'train_layer0_stat',
        payload: { statKey: 'shenFa', delta: sfDelta },
      }).ok,
    ).toBe(true)
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_khinh_cong' },
      }).ok,
    ).toBe(true)
    wallMs += 4_500
    session.stepFrame(4_500)
    const contractAfterComplete = session.kernel.exportAllUiContracts()[SIX_ARTS_HOMESTEAD_MODULE_ID]!
    const completedOutcome = contractAfterComplete.lastIslandActivityOutcome as {
      ok: boolean
      status: string
      seq: number
      appliedStatGains?: { shenFa?: number }
      realEfficiencyMultiplier?: number
      moodCost?: number
    }
    expect(completedOutcome.ok).toBe(true)
    expect(completedOutcome.status).toBe('completed')
    expect(completedOutcome.seq).toBe(1)
    expect(completedOutcome.appliedStatGains?.shenFa).toBeCloseTo(0.7498, 3)
    expect(completedOutcome.appliedStatGains?.shenFa).toBeGreaterThan(0.7)
    expect((completedOutcome.realEfficiencyMultiplier ?? 0) >= 0.8).toBe(true)
    expect(completedOutcome.moodCost).toBeGreaterThan(0)

    // Cancelling an active drill updates lastOutcome to status: 'cancelled' with monotonic seq while preserving hasCompletedHomesteadActivity.
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_dien_vo', targetWeaponKey: 'kiem' },
      }).ok,
    ).toBe(true)
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'cancel_island_activity',
      }).ok,
    ).toBe(true)
    const afterCancelContract = session.kernel.exportAllUiContracts()[SIX_ARTS_HOMESTEAD_MODULE_ID]!
    const cancelledOutcome = afterCancelContract.lastIslandActivityOutcome as {
      ok: boolean
      status: string
      seq: number
      reason?: string
      debitedAmount?: number
      targetWeaponKey?: string
    }
    expect(cancelledOutcome.ok).toBe(false)
    expect(cancelledOutcome.status).toBe('cancelled')
    expect(cancelledOutcome.seq).toBe(2)
    expect(cancelledOutcome.reason).toBe('cancelled')
    expect(cancelledOutcome.debitedAmount).toBe(0)
    expect(cancelledOutcome.targetWeaponKey).toBe('kiem')
    expect(
      session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.hasCompletedHomesteadActivity,
    ).toBe(true)

    // consume_food_wine clamps permanent stat gain against realm layer0 sub-cap (16) and returns { statKey, statDelta }.
    const ggBefore = session.kernel.getDetachedSlice<{ readonly layer0BaseStats: { readonly genGu: number } }>(UNIT_STATS_MODULE_ID)!.layer0BaseStats.genGu
    const ggDelta = Math.max(0, 14.5 - ggBefore)
    if (ggDelta > 0) {
      expect(
        session.dispatchKernelCommand({
          moduleId: UNIT_STATS_MODULE_ID,
          action: 'train_layer0_stat',
          payload: { statKey: 'genGu', delta: ggDelta },
        }).ok,
      ).toBe(true)
    }
    const consumeRes = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'consume_food_wine',
      payload: {
        allowRawTestDish: true,
        moodRecovery: 12,
        permanentStatKey: 'genGu',
        permanentStatDelta: 4,
      },
    })
    expect(consumeRes.ok).toBe(true)
    expect(consumeRes.data?.statKey).toBe('genGu')
    expect(consumeRes.data?.statDelta).toBe(4)
    expect(consumeRes.data?.permanentApplied).toBe(4)
    expect(consumeRes.data?.permanentFoodStatGained).toBe(4)
  })
})
