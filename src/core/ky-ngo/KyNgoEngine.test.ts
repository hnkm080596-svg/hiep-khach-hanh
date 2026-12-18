// Comprehensive Wave 6A test suite covering all 4 Ky Ngo global laws, async per-player seeding,
// permanent Wu Xing gates, non-Wu-Xing Fu Yuan progression, WorldClock moon helpers,
// unlockStoryFlag travel enforcement, scripted defeat bypassing Quy Tuc Phuc Sinh, and Save v3 compatibility.

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { evaluateServerWideEncounterSchedule } from '../quest/ServerWideEncounterScheduler'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { shouldSkipKyNgoPoll } from '../orchestration/SessionCoordinatorKyNgoHelper'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { getLunarDay, isMoonlitNight } from '../world/WorldClock'
import type { WorldZoneDef } from '../world/WorldMapContract'
import {
  validateFastTravelToRelay,
  validateTeleportToZone,
  validateTeleportViaBoat,
  validateTraversePortal,
} from '../world/WorldTravelSystem'
import { findZoneRoute, listSyntheticBoatPortals } from '../world/WorldZoneGraph'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { NPC_ARCHETYPE_PACK_IDS } from '../../data/npcs/npcVisualPackMap'
import { WORLD_INCENSE_SHRINES } from '../../data/world/incenseShrineCatalog'
import { getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import { isPositionInSafeRegion } from '../../data/world/safeZoneBounds'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { wuxiaContentSliceValidator } from '../../services/save/slices/wuxiaContentSlice'
import { computeSavePayloadHash } from '../../services/supabase/SupabaseCloudSaveService'
import { SupabaseKyNgoService } from '../../services/supabase/SupabaseKyNgoService'
import {
  consumeKyNgoSpawnOnAbort,
  createDefaultKyNgoPlayerSlice,
  evaluateManualWuXingGate,
  fnv1a32,
  forceSpawnStepForTesting,
  getKyNgoStepDef,
  KY_NGO_CHAIN_IDS,
  KY_NGO_EXCLUSIVE_SCROLL_IDS,
  KY_NGO_MANUAL_WUXING_RULES,
  KY_NGO_MAX_ROLL_INTERVAL_MS,
  KY_NGO_MIN_ROLL_INTERVAL_MS,
  KY_NGO_SPAWN_TTL_MS,
  KY_NGO_STEP_IDS,
  KY_NGO_STEPS,
  listKyNgoStepsForChain,
  performDailyKarmaPractice,
  resolveKyNgoAttempt,
  rollOrFetchLocalKyNgoSpawn,
} from './index'

function makeLockedZone(id: string, unlockStoryFlag: string): WorldZoneDef {
  return {
    id,
    name: id,
    subtitle: id,
    description: id,
    isSafeZone: false,
    zoneTierIndex: 3,
    mapCoordinates: { x: 400, y: 120 },
    width: 3000,
    height: 2000,
    pxPerMeter: 46,
    safeSpawn: { x: 1000, y: 1000 },
    defaultUnlocked: false,
    unlockStoryFlag,
    colliders: [],
    portals: [],
    relayStations: [{ id: `relay_${id}`, label: id, position: { x: 1000, y: 1000 } }],
  }
}

describe('Wave 6A: Per-Player Async Ky Ngo Engine & Foundations', () => {
  it('declares all 9 chains, 19 steps, 9 exclusive manuals, valid NPC packs, and ascending permanent Wu Xing gates', () => {
    expect(KY_NGO_CHAIN_IDS).toHaveLength(9)
    expect(KY_NGO_STEP_IDS).toHaveLength(19)
    expect(KY_NGO_STEPS).toHaveLength(19)
    expect(KY_NGO_EXCLUSIVE_SCROLL_IDS.size).toBe(9)
    expect(listKyNgoStepsForChain('kn_09_thai_huyen').map((s) => s.stepId)).toEqual([
      'kn_09a',
      'kn_09b',
      'kn_09c',
      'kn_09d',
    ])
    expect(fnv1a32('player_alpha:0')).not.toBe(fnv1a32('player_beta:0'))

    const packSet = new Set(NPC_ARCHETYPE_PACK_IDS)
    for (const step of KY_NGO_STEPS) {
      expect(packSet.has(step.npcPackId), `Unknown npcPackId ${step.npcPackId} on ${step.stepId}`).toBe(true)
    }

    const expectedAscending: readonly [string, number][] = [
      ['giang_ho_van_doc_chan_kinh', 10],
      ['giang_ho_man_thien_hoa_vu', 15],
      ['giang_ho_that_luat_doan_hon_tieu', 20],
      ['giang_ho_than_chieu_cong', 35],
      ['giang_ho_bao_vu_le_hoa_cham', 55],
      ['giang_ho_bich_hai_trieu_sinh_khuc', 60],
      ['giang_ho_lang_ba_vi_bo', 70],
      ['giang_ho_bac_minh_than_cong', 80],
    ]
    for (const [scrollId, minWx] of expectedAscending) {
      expect(evaluateManualWuXingGate(scrollId, minWx - 1).ok).toBe(false)
      expect(evaluateManualWuXingGate(scrollId, minWx).ok).toBe(true)
    }

    // #9 Thai Huyen Kinh paradox: wuXing < 10 AND fuYuan >= 40.
    expect(KY_NGO_MANUAL_WUXING_RULES.giang_ho_thai_huyen_than_cong.maxWuXingExclusive).toBe(10)
    expect(KY_NGO_MANUAL_WUXING_RULES.giang_ho_thai_huyen_than_cong.minFuYuan).toBe(40)
    expect(evaluateManualWuXingGate('giang_ho_thai_huyen_than_cong', 9, 40).ok).toBe(true)
    expect(evaluateManualWuXingGate('giang_ho_thai_huyen_than_cong', 10, 80)).toMatchObject({
      ok: false,
      reason: 'wu_xing_too_high_for_thai_huyen',
    })
    expect(evaluateManualWuXingGate('giang_ho_thai_huyen_than_cong', 5, 39)).toMatchObject({
      ok: false,
      reason: 'fu_yuan_below_min',
    })
  })

  it('enforces Law 1 (1-interaction-per-spawn on success, fail, abort, minigame fail, combat fail, death) and Law 2 (A -> B chained fallback)', () => {
    const nowMs = 1_750_000_000_000
    const slice = createDefaultKyNgoPlayerSlice(nowMs)

    // Law 2: Encountering kn_04b BEFORE kn_04a returns normal fallback + clue without manual or step completion, and consumes spawn.
    forceSpawnStepForTesting(slice, 'kn_04b', { nowMs })
    const fallbackRes = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_04b_defend_prisoner',
      nowMs: nowMs + 1000,
      permanentWuXing: 50,
      permanentFuYuan: 20,
      combatWon: true,
    })
    expect(fallbackRes.ok).toBe(true)
    expect(fallbackRes.status).toBe('normal_fallback')
    expect(fallbackRes.consumedSpawn).toBe(true)
    expect(fallbackRes.awardedScrollId).toBeUndefined()
    expect(fallbackRes.clueKey).toBe('kyNgo.steps.kn_04b.clue')
    expect(slice.activeSpawn).toBeNull()
    expect(slice.completedStepIds).not.toContain('kn_04b')
    expect(slice.nextRollEligibleAtMs).toBeGreaterThanOrEqual(nowMs + 1000 + KY_NGO_MIN_ROLL_INTERVAL_MS)
    expect(slice.nextRollEligibleAtMs).toBeLessThanOrEqual(nowMs + 1000 + KY_NGO_MAX_ROLL_INTERVAL_MS)

    // Complete step A (kn_04a) then step B (kn_04b) with Wu Xing >= 35 -> unlocks Than Chieu Cong!
    forceSpawnStepForTesting(slice, 'kn_04a', { nowMs: nowMs + 5000 })
    const resA = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_04a_give_medicine_or_wine',
      nowMs: nowMs + 6000,
      permanentWuXing: 35,
      permanentFuYuan: 20,
      inventoryMaterials: { ruou_thieu_dao_tu: 1 },
    })
    expect(resA.status).toBe('secret_success')
    expect(resA.triggerHeroClip).toBe('drink_wine')
    expect(resA.consumedItemId).toBe('ruou_thieu_dao_tu')
    expect(slice.completedStepIds).toContain('kn_04a')

    forceSpawnStepForTesting(slice, 'kn_04b', { nowMs: nowMs + 10_000 })
    const resB = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_04b_defend_prisoner',
      nowMs: nowMs + 11_000,
      permanentWuXing: 35,
      permanentFuYuan: 20,
      combatWon: true,
    })
    expect(resB.status).toBe('secret_success')
    expect(resB.awardedScrollId).toBe('giang_ho_than_chieu_cong')
    expect(slice.claimedManualScrollIds).toContain('giang_ho_than_chieu_cong')
    expect(slice.activeSpawn).toBeNull()

    // Law 1: Modal dismiss / abort, minigame fail, combat fail, wrong choice all consume spawn immediately.
    forceSpawnStepForTesting(slice, 'kn_02', { nowMs: nowMs + 20_000 })
    const aborted = consumeKyNgoSpawnOnAbort(slice, nowMs + 21_000, 10, 'modal_dismissed')
    expect(aborted.status).toBe('aborted')
    expect(aborted.consumedSpawn).toBe(true)
    expect(slice.activeSpawn).toBeNull()

    forceSpawnStepForTesting(slice, 'kn_03', { nowMs: nowMs + 30_000 })
    const mgFail = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_03_duet_guqin',
      nowMs: nowMs + 31_000,
      permanentWuXing: 25,
      permanentFuYuan: 10,
      minigamePassed: false,
    })
    expect(mgFail.status).toBe('minigame_failed')
    expect(mgFail.consumedSpawn).toBe(true)
    expect(slice.activeSpawn).toBeNull()

    forceSpawnStepForTesting(slice, 'kn_02', { nowMs: nowMs + 40_000 })
    const combatFail = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_02_box_left',
      nowMs: nowMs + 41_000,
      permanentWuXing: 25,
      permanentFuYuan: 10,
      weaponMasteries: { amkhi: 40 },
      combatWon: false,
    })
    expect(combatFail.status).toBe('combat_failed')
    expect(combatFail.consumedSpawn).toBe(true)
    expect(slice.activeSpawn).toBeNull()
  })

  it('rolls per-player async spawns deterministically, prevents reroll fishing, expires after 18m, and skips unbuilt/locked zones', () => {
    const nowMs = 1_750_000_000_000
    const sliceA = createDefaultKyNgoPlayerSlice(nowMs)
    const sliceB = createDefaultKyNgoPlayerSlice(nowMs)
    const liveZones = ['town_gia_hung', 'road_so_cap_giang_nam', 'town_lac_duong', 'sect_vo_dang']
    const dayClock = { worldTimeOfDay01: 0.25, worldDayCount: 15 }

    const firstA = rollOrFetchLocalKyNgoSpawn({
      slice: sliceA,
      userId: 'player_alpha',
      nowMs,
      currentZoneId: 'town_gia_hung',
      availableZoneIds: liveZones,
      clockState: dayClock,
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(firstA.spawnedNow).toBe(true)
    expect(firstA.activeSpawn).not.toBeNull()
    // Must never pick Wave 6E/6G zones not in liveZones or #9 steps (fuYuan < 40).
    expect(liveZones).toContain(firstA.activeSpawn!.zoneId)
    expect(firstA.activeSpawn!.chainId).not.toBe('kn_09_thai_huyen')

    // Anti-reroll-fishing: polling again before 18m TTL returns identical spawn without rerolling.
    const refetched = rollOrFetchLocalKyNgoSpawn({
      slice: sliceA,
      userId: 'player_alpha',
      nowMs: nowMs + 60_000,
      currentZoneId: 'town_lac_duong',
      availableZoneIds: liveZones,
      clockState: dayClock,
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
    })
    expect(refetched.spawnedNow).toBe(false)
    expect(refetched.activeSpawn?.spawnId).toBe(firstA.activeSpawn?.spawnId)

    // After 18m TTL, spawn expires and enforces cooldown window before next roll.
    const expired = rollOrFetchLocalKyNgoSpawn({
      slice: sliceA,
      userId: 'player_alpha',
      nowMs: nowMs + KY_NGO_SPAWN_TTL_MS + 1000,
      currentZoneId: 'town_gia_hung',
      availableZoneIds: liveZones,
      clockState: dayClock,
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
    })
    expect(expired.expiredPrevious).toBe(true)
    expect(expired.activeSpawn).toBeNull()

    // Independent uncompleted B step (kn_04b) CAN roll even when kn_04a is not completed.
    sliceB.completedStepIds.push('kn_01', 'kn_05a')
    const bOnlyRoll = rollOrFetchLocalKyNgoSpawn({
      slice: sliceB,
      userId: 'player_beta',
      nowMs,
      currentZoneId: 'road_hiem_dia_tay_nam',
      availableZoneIds: ['road_hiem_dia_tay_nam'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 15 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(bOnlyRoll.activeSpawn?.stepId).toBe('kn_04b')
  })

  it('computes WorldClock lunar days (1..30) and moonlit night windows cleanly', () => {
    expect(getLunarDay(1)).toBe(1)
    expect(getLunarDay(15)).toBe(15)
    expect(getLunarDay(30)).toBe(30)
    expect(getLunarDay(31)).toBe(1)
    expect(isMoonlitNight({ worldTimeOfDay01: 0.75, worldDayCount: 15 }, 'clear')).toBe(true)
    expect(isMoonlitNight({ worldTimeOfDay01: 0.25, worldDayCount: 15 }, 'clear')).toBe(false)
    expect(isMoonlitNight({ worldTimeOfDay01: 0.75, worldDayCount: 3 }, 'clear')).toBe(false)
    expect(isMoonlitNight({ worldTimeOfDay01: 0.75, worldDayCount: 15 }, 'rain')).toBe(false)
    expect(isMoonlitNight({ worldTimeOfDay01: 0.75, worldDayCount: 15 }, 'mist')).toBe(false)
  })

  it('raises permanent Fu Yuan (+2/day, 0 Wu Xing) via daily Dang Huong karma so low-Wu-Xing builds reach Fu Yuan >= 40', () => {
    const day0 = 1_750_000_000_000
    const slice = createDefaultKyNgoPlayerSlice(day0)
    const r1 = performDailyKarmaPractice(slice, 10, day0)
    expect(r1).toMatchObject({ ok: true, fuYuanDelta: 2, wuXingDelta: 0, remainingToday: 0 })
    const rDup = performDailyKarmaPractice(slice, 12, day0 + 3600_000)
    expect(rDup).toMatchObject({ ok: false, reason: 'daily_cap_reached', fuYuanDelta: 0, wuXingDelta: 0 })
    const rNextDay = performDailyKarmaPractice(slice, 12, day0 + 86_400_000)
    expect(rNextDay).toMatchObject({ ok: true, fuYuanDelta: 2, wuXingDelta: 0 })

    // Verify end-to-end through SessionCoordinator: Wu Xing stays strictly unchanged while Fu Yuan increments by +2!
    const wall = day0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wall, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'Thach Pha Thien',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const before = session.getKyNgoSnapshot()
    expect(before.permanentWuXing).toBeLessThan(10)
    const karma = session.performDailyDangHuongKarma()
    expect(karma.ok).toBe(true)
    const after = session.getKyNgoSnapshot()
    expect(after.permanentFuYuan).toBe(before.permanentFuYuan + 2)
    expect(after.permanentWuXing).toBe(before.permanentWuXing)
  })

  it('enforces permanent layer0BaseStats.wuXing inside XinfaModule and blocks scripted defeat revival from Quy Tuc Phuc Sinh', () => {
    const nowMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'Test Hero',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 8,
      fuYuan: 2,
    })

    // Permanent wuXing is 8 (< 80), so acquiring via Ky Ngo OR comprehending Bac Minh nodes MUST be blocked!
    const blockedAcquire = session.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'acquire_scroll',
      payload: { scrollId: 'giang_ho_bac_minh_than_cong', viaKyNgo: true },
    })
    expect(blockedAcquire.ok).toBe(false)
    expect(blockedAcquire.reason).toBe('wu_xing_below_min')

    // Even if owned in inventory, comprehending Bac Minh root node is strictly blocked by permanent wuXing < 80!
    session.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'acquire_scroll',
      payload: { scrollId: 'giang_ho_bac_minh_than_cong' },
    })
    const blockedLearn = session.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: 'giang_ho_bac_minh_than_cong', nodeId: 'ghbm_root' },
    })
    expect(blockedLearn.ok).toBe(false)
    expect(blockedLearn.reason).toBe('wu_xing_below_min')

    // Equip Than Chieu Cong with Quy Tuc Phuc Sinh lethal save passive active, then trigger lethal Ky Ngo trap (#1)!
    const slices = session.getDetachedSlices()
    const stats = slices.unitStatsV3 as UnitStatsLayer0State
    stats.layer0BaseStats.wuXing = 40
    slices.xinfaV3!.ownedScrollIds.push('giang_ho_than_chieu_cong')
    slices.xinfaV3!.scrollGraphsById.giang_ho_than_chieu_cong = {
      nodeLevels: { ghtc_root: 1, ghtc_psv_quy_tuc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    slices.xinfaV3!.unlockedPassiveIds.push('passive_gh_than_chieu_quy_tuc')
    slices.xinfaV3!.xinfaDeck.mainScrollId = 'giang_ho_than_chieu_cong'
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    expect(session.getSnapshot().player.alive).toBe(true)
    const spawned = session.forceSpawnKyNgoStepForTesting('kn_01')
    expect(spawned?.stepId).toBe('kn_01')
    const kn01Step = getKyNgoStepDef('kn_01')!
    const channelChoice = kn01Step.choices.find((c) => c.choiceId === 'kn_01_channel_qi')!
    const res = session.resolveKyNgoChoice(channelChoice.choiceId)

    expect(res.outcome.status).toBe('scripted_defeat')
    expect(res.scriptedDefeated).toBe(true)
    const deadSnap = session.getSnapshot()
    // Explicitly bypassed Quy Tuc Phuc Sinh!
    expect(deadSnap.player.alive).toBe(false)
    expect(deadSnap.player.hp).toBe(0)
    expect(deadSnap.scriptedDefeatReasonKey).toBe('world.kyNgo.defeat.kn01VenomBacklash')
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('enforces WorldZoneDef.unlockStoryFlag across portal, relay, boat, teleport, and BFS routing', () => {
    const lockedIsland = makeLockedZone('dao_hiep_khach', 'unlocked_dao_hiep_khach')
    const townZone = makeLockedZone('town_gia_hung', '')
    const zones: WorldZoneDef[] = [
      {
        ...townZone,
        unlockStoryFlag: undefined,
        portals: [
          {
            id: 'p_to_locked',
            zoneId: 'town_gia_hung',
            x: 1000,
            y: 1000,
            radius: 120,
            label: 'to_locked',
            targetZoneId: 'dao_hiep_khach',
            targetSpawn: { x: 1000, y: 1000 },
            arrowDirection: 'east',
          },
        ],
      },
      lockedIsland,
    ]
    const lockedWorld = {
      currentZoneId: 'town_gia_hung',
      position: { x: 1000, y: 1000 },
      facing: 'south' as const,
      unlockedZoneIds: ['town_gia_hung', 'dao_hiep_khach'],
      unlockedRelayStationIds: ['relay_dao_hiep_khach'],
      storyFlags: {} as Record<string, boolean>,
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    const ctx = { satKhi: 0 }

    expect(validateTraversePortal(lockedWorld, zones[0]!.portals[0]!, ctx, lockedIsland)).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(validateFastTravelToRelay(lockedWorld, 'relay_dao_hiep_khach', zones, ctx)).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(validateTeleportViaBoat(lockedWorld, 'dao_hiep_khach', zones, ctx)).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(validateTeleportToZone(lockedWorld, 'dao_hiep_khach', zones, ctx)).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    const zoneById = new Map(zones.map((z) => [z.id, z]))
    expect(listSyntheticBoatPortals(zones[0]!, 'dao_hiep_khach', zoneById, true, {})).toHaveLength(0)
    expect(
      findZoneRoute({ fromZoneId: 'town_gia_hung', targetZoneId: 'dao_hiep_khach', zones, storyFlags: {} }).found,
    ).toBe(false)

    // Unlock story flag -> boat, portal, teleport, and route all open cleanly!
    const unlockedWorld = { ...lockedWorld, storyFlags: { unlocked_dao_hiep_khach: true } }
    expect(validateTraversePortal(unlockedWorld, zones[0]!.portals[0]!, ctx, lockedIsland).ok).toBe(true)
    expect(validateTeleportViaBoat(unlockedWorld, 'dao_hiep_khach', zones, ctx).ok).toBe(true)
    expect(validateTeleportToZone(unlockedWorld, 'dao_hiep_khach', zones, ctx).ok).toBe(true)
    expect(
      listSyntheticBoatPortals(zones[0]!, 'dao_hiep_khach', zoneById, true, unlockedWorld.storyFlags),
    ).toHaveLength(1)
    expect(
      findZoneRoute({
        fromZoneId: 'town_gia_hung',
        targetZoneId: 'dao_hiep_khach',
        zones,
        storyFlags: unlockedWorld.storyFlags,
      }).found,
    ).toBe(true)
  })

  it('remains 100% backward-compatible with pre-Wave-6A Save v3 wuxiaContent payloads lacking kyNgoV1 and routes solo service cleanly', async () => {
    const legacy = createDefaultWuxiaContentSlice(0)
    const withoutKyNgo = { ...legacy }
    delete (withoutKyNgo as { kyNgoV1?: unknown }).kyNgoV1
    const validated = wuxiaContentSliceValidator.validate(withoutKyNgo)
    expect(validated.ok).toBe(true)
    expect(validated.value?.kyNgoV1).toBeDefined()
    expect(validated.value?.kyNgoV1?.completedStepIds).toEqual([])
    expect(validated.value?.kyNgoV1?.activeSpawn).toBeNull()

    expect(computeSavePayloadHash({ a: 1 })).toBe(computeSavePayloadHash({ a: 1 }))
    expect(computeSavePayloadHash({ a: 1 })).not.toBe(computeSavePayloadHash({ a: 2 }))

    const svc = new SupabaseKyNgoService({ config: null })
    const soloBaseNow = 1_750_000_000_000
    const soloSlice = createDefaultKyNgoPlayerSlice(soloBaseNow)
    expect(soloSlice.nextRollEligibleAtMs).toBeGreaterThanOrEqual(soloBaseNow + 2 * 60 * 60_000)

    // At brand-new timestamp [00:00], initial 2h..2.5h grace strictly prevents immediate roll!
    const graceBlocked = await svc.rollOrFetchSpawn({
      worldMode: 'solo',
      slice: soloSlice,
      userId: 'solo_user',
      nowMs: soloBaseNow,
      currentZoneId: 'town_gia_hung',
      availableZoneIds: ['town_gia_hung'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 15 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
    })
    expect(graceBlocked.activeSpawn).toBeNull()
    expect(graceBlocked.spawnedNow).toBe(false)

    // Advance past initial grace and poll across miss backoffs until 20% RNG spawns cleanly in solo mode.
    let probeMs = soloSlice.nextRollEligibleAtMs + 1000
    let rolled = graceBlocked
    for (let attempt = 0; attempt < 40; attempt += 1) {
      rolled = await svc.rollOrFetchSpawn({
        worldMode: 'solo',
        slice: soloSlice,
        userId: 'solo_user',
        nowMs: probeMs,
        currentZoneId: 'town_gia_hung',
        availableZoneIds: ['town_gia_hung'],
        clockState: { worldTimeOfDay01: 0.25, worldDayCount: 15 },
        playerRealmId: 'postnatal',
        permanentFuYuan: 10,
      })
      if (rolled.activeSpawn) break
      probeMs = Math.max(probeMs + 25 * 60_000, soloSlice.nextRollEligibleAtMs + 1000)
    }
    expect(rolled.activeSpawn).not.toBeNull()
    const aborted = await svc.consumeOnAbort({
      worldMode: 'solo',
      slice: soloSlice,
      nowMs: probeMs + 1_000,
      permanentFuYuan: 10,
      reason: 'test_abort',
    })
    expect(aborted.consumedSpawn).toBe(true)
    expect(soloSlice.activeSpawn).toBeNull()
  })

  it('places all live-zone Ky Ngo spawn points in-bounds and unblocked in WorldMovementSystem', () => {
    const movement = new WorldMovementSystem(getWorldZoneOrM3Catalog)
    const bad: string[] = []
    for (const step of KY_NGO_STEPS) {
      for (const zoneId of step.spawnZones) {
        const pt = step.spawnPointsByZone[zoneId]
        expect(pt, `Missing spawnPointsByZone[${zoneId}] for ${step.stepId}`).toBeDefined()
        const zone = getWorldZoneOrM3Catalog(zoneId)
        if (!zone || !pt) continue
        const oob = pt.x < 0 || pt.y < 0 || pt.x > zone.width || pt.y > zone.height
        const npcBlocked = movement.isPointBlocked(zoneId, pt.x, pt.y, 14)
        const propBlocked = movement.isPointBlocked(zoneId, pt.x + 36, pt.y + 8, 14)
        if (oob || npcBlocked || propBlocked) {
          bad.push(
            `${step.stepId}@${zoneId}(${pt.x},${pt.y}) oob=${oob} npcBlk=${npcBlocked} propBlk=${propBlocked} safe=(${zone.safeSpawn.x},${zone.safeSpawn.y})`,
          )
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('rejects expired active spawns inside resolveKyNgoAttempt, enforces NaN Fu Yuan/Wu Xing gates, and honors requiredStoryFlags/minSixArt in LocalKyNgoDirectorStub', () => {
    const nowMs = 1_750_000_000_000
    const slice = createDefaultKyNgoPlayerSlice(nowMs)
    const spawn = forceSpawnStepForTesting(slice, 'kn_01', { nowMs })!
    const expiredRes = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_01_secret_harvest_venom',
      nowMs: spawn.expiresAtMs,
      permanentWuXing: 80,
      permanentFuYuan: 40,
      inventoryMaterials: { mat_doc_thao: 5 },
    })
    expect(expiredRes.ok).toBe(false)
    expect(expiredRes.status).toBe('aborted')
    expect(expiredRes.reason).toBe('spawn_expired')
    expect(expiredRes.consumedSpawn).toBe(true)
    expect(expiredRes.awardedScrollId).toBeUndefined()
    expect(expiredRes.nextRollEligibleAtMs).toBeGreaterThan(spawn.expiresAtMs)
    expect(slice.activeSpawn).toBeNull()
    expect(slice.claimedManualScrollIds).toEqual([])

    expect(evaluateManualWuXingGate('giang_ho_thai_huyen_than_cong', 5, Number.NaN)).toMatchObject({
      ok: false,
      reason: 'fu_yuan_below_min',
    })
    expect(evaluateManualWuXingGate('giang_ho_van_doc_chan_kinh', Number.NaN)).toMatchObject({
      ok: false,
      reason: 'wu_xing_below_min',
    })

    // kn_06b requires minRealm: 'innate' and moonlit_night (with kn_06a completed, postnatal or rainy night must not roll it).
    const lowRealmSlice = createDefaultKyNgoPlayerSlice(nowMs)
    lowRealmSlice.completedStepIds.push('kn_06a')
    const lowRealmRoll = rollOrFetchLocalKyNgoSpawn({
      slice: lowRealmSlice,
      userId: 'realm_tester',
      nowMs,
      currentZoneId: 'tieu_vien_gia_vien',
      availableZoneIds: ['tieu_vien_gia_vien'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 15 },
      weather: 'clear',
      playerRealmId: 'postnatal',
      permanentFuYuan: 20,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(lowRealmRoll.activeSpawn).toBeNull()

    const rainySlice = createDefaultKyNgoPlayerSlice(nowMs)
    rainySlice.completedStepIds.push('kn_06a')
    const rainyRoll = rollOrFetchLocalKyNgoSpawn({
      slice: rainySlice,
      userId: 'realm_tester',
      nowMs,
      currentZoneId: 'tieu_vien_gia_vien',
      availableZoneIds: ['tieu_vien_gia_vien'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 15 },
      weather: 'rain',
      playerRealmId: 'innate',
      permanentFuYuan: 20,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(rainyRoll.activeSpawn).toBeNull()

    const eligibleSlice = createDefaultKyNgoPlayerSlice(nowMs)
    eligibleSlice.completedStepIds.push('kn_06a')
    const eligibleRoll = rollOrFetchLocalKyNgoSpawn({
      slice: eligibleSlice,
      userId: 'realm_tester',
      nowMs,
      currentZoneId: 'tieu_vien_gia_vien',
      availableZoneIds: ['tieu_vien_gia_vien'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 15 },
      weather: 'clear',
      playerRealmId: 'innate',
      sixArtScores: { cam_nghe: 20 },
      permanentFuYuan: 20,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(eligibleRoll.activeSpawn?.stepId).toBe('kn_06b')
  })

  it('enforces >= 2h roll cooldowns, legacy zero-save lazy grace seeding, 20% RNG miss backoff, and solo unlockedZoneIds + global lock', () => {
    const t0 = 1_760_000_000_000
    // Legacy save with nextRollEligibleAtMs === 0 && rollNonce === 0 lazy-seeds >= 2h grace without spawning at [00:00].
    const legacyZeroSlice = createDefaultKyNgoPlayerSlice(0)
    expect(legacyZeroSlice.nextRollEligibleAtMs).toBe(0)
    const lazyRes = rollOrFetchLocalKyNgoSpawn({
      slice: legacyZeroSlice,
      userId: 'legacy_hero',
      nowMs: t0,
      currentZoneId: 'zone_starter_courtyard',
      availableZoneIds: ['zone_starter_courtyard'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 5 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 100,
    })
    expect(lazyRes.spawnedNow).toBe(false)
    expect(lazyRes.activeSpawn).toBeNull()
    expect(legacyZeroSlice.nextRollEligibleAtMs).toBeGreaterThanOrEqual(t0 + 2 * 60 * 60_000)
    expect(legacyZeroSlice.nextRollEligibleAtMs).toBeLessThanOrEqual(t0 + 150 * 60_000 + 1)

    // Verify 20% RNG trigger distribution and 20-30m miss backoff + rollNonce progression.
    let hits = 0
    let misses = 0
    for (let idx = 0; idx < 120; idx += 1) {
      const s = createDefaultKyNgoPlayerSlice(0)
      s.nextRollEligibleAtMs = t0 - 1
      s.rollNonce = 1
      const beforeNonce = s.rollNonce
      const r = rollOrFetchLocalKyNgoSpawn({
        slice: s,
        userId: `rng_tester_${idx}`,
        nowMs: t0,
        currentZoneId: 'zone_starter_courtyard',
        availableZoneIds: ['zone_starter_courtyard'],
        clockState: { worldTimeOfDay01: 0.75, worldDayCount: 5 },
        playerRealmId: 'postnatal',
        permanentFuYuan: 10,
      })
      if (r.spawnedNow) {
        hits += 1
        expect(s.nextRollEligibleAtMs).toBeGreaterThanOrEqual(t0 + KY_NGO_SPAWN_TTL_MS + 2 * 60 * 60_000)
      } else {
        misses += 1
        expect(s.rollNonce).toBe(beforeNonce + 1)
        expect(s.nextRollEligibleAtMs).toBeGreaterThanOrEqual(t0 + 20 * 60_000)
        expect(s.nextRollEligibleAtMs).toBeLessThanOrEqual(t0 + 30 * 60_000)
      }
    }
    expect(hits).toBeGreaterThan(8)
    expect(misses).toBeGreaterThan(60)

    // Conflicting active world encounter strictly blocks local Ky Ngo roll.
    const conflictSlice = createDefaultKyNgoPlayerSlice(0)
    conflictSlice.nextRollEligibleAtMs = t0 - 1
    conflictSlice.rollNonce = 1
    const blocked = rollOrFetchLocalKyNgoSpawn({
      slice: conflictSlice,
      userId: 'conflict_hero',
      nowMs: t0,
      currentZoneId: 'zone_starter_courtyard',
      availableZoneIds: ['zone_starter_courtyard'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 5 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 20,
      hasConflictingActiveEncounter: true,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(blocked.activeSpawn).toBeNull()
    expect(blocked.spawnedNow).toBe(false)
  })

  it('enforces WorldMovementSystem.isZoneUnlocked story flag lock and blocks exclusive scroll leaks via NPC impart / kernel events', () => {
    const lockedZone = makeLockedZone('dao_hiep_khach', 'ky_ngo_09_hiep_khach_island_unlocked')
    const movement = new WorldMovementSystem((id) => (id === lockedZone.id ? lockedZone : undefined))
    const worldWithId = {
      currentZoneId: 'town_gia_hung',
      position: { x: 1000, y: 1000 },
      facing: 'south' as const,
      unlockedZoneIds: ['town_gia_hung', 'dao_hiep_khach'],
      unlockedRelayStationIds: [],
      storyFlags: {} as Record<string, boolean>,
      defeatedSpawns: {},
      spawnKillCounts: {},
    }
    expect(movement.isZoneUnlocked(worldWithId, 'dao_hiep_khach')).toBe(false)
    expect(
      movement.isZoneUnlocked(
        { ...worldWithId, storyFlags: { ky_ngo_09_hiep_khach_island_unlocked: true } },
        'dao_hiep_khach',
      ),
    ).toBe(true)

    const nowMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'Anti Leak Hero',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 9,
      fuYuan: 1,
    })
    const impartBlocked = session.impartHeartMethodScroll('giang_ho_van_doc_chan_kinh')
    expect(impartBlocked).toMatchObject({ ok: false, reason: 'ky_ngo_exclusive_scroll' })

    const remoteSync = session.applyRemoteKyNgoOutcome(
      {
        ok: true,
        consumedSpawn: true,
        status: 'aborted',
        narrativeKey: 'kyNgo.outcomes.abortedQuietly',
        nextRollEligibleAtMs: nowMs + 1_900_000,
      },
      null,
    )
    expect(remoteSync.scriptedDefeated).toBe(false)
    expect(session.getKyNgoSnapshot().slice.nextRollEligibleAtMs).toBe(nowMs + 1_900_000)

    // Verify all 3 diegetic Incense Shrines sit in canonical safe zones + Online Chu Thien starts cleanly outside Du Tien Dao!
    expect(WORLD_INCENSE_SHRINES).toHaveLength(3)
    for (const shrine of WORLD_INCENSE_SHRINES) {
      const zone = getWorldZoneOrM3Catalog(shrine.zoneId)!
      expect(zone).toBeDefined()
      expect(shrine.position.x).toBeGreaterThan(0)
      expect(shrine.position.y).toBeGreaterThan(0)
      expect(shrine.position.x).toBeLessThan(zone.width)
      expect(shrine.position.y).toBeLessThan(zone.height)
      expect(isPositionInSafeRegion(shrine.zoneId, shrine.position)).toBe(true)
    }

    const townSlices = session.getDetachedSlices()
    townSlices.world.currentZoneId = 'town_gia_hung'
    townSlices.world.position = { x: 1000, y: 1000 }
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs + 1_900_000, slices: townSlices }, nowMs + 1_900_000)
    expect(session.toggleChuThienCultivation().ok).toBe(true)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(true)
    expect(session.toggleChuThienCultivation().ok).toBe(true)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
    const wildSlices = session.getDetachedSlices()
    wildSlices.world.currentZoneId = 'road_hiem_dia_tay_nam'
    wildSlices.world.position = { x: 1000, y: 1000 }
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs + 1_905_000, slices: wildSlices }, nowMs + 1_905_000)
    expect(session.toggleChuThienCultivation()).toMatchObject({ ok: false, reason: 'must_be_in_safe_zone' })

    // Empty-candidate daytime roll applies 5m backoff so client polling never spams 15s checks.
    const dayEmptySlice = createDefaultKyNgoPlayerSlice(0)
    dayEmptySlice.rollNonce = 1
    dayEmptySlice.nextRollEligibleAtMs = nowMs - 1_000
    const emptyRes = rollOrFetchLocalKyNgoSpawn({
      slice: dayEmptySlice,
      userId: 'empty_day_tester',
      currentZoneId: 'zone_starter_courtyard',
      availableZoneIds: ['zone_starter_courtyard'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 1 },
      weather: 'clear',
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
      nowMs,
    })
    expect(emptyRes.spawnedNow).toBe(false)
    expect(dayEmptySlice.nextRollEligibleAtMs).toBeGreaterThanOrEqual(nowMs + 5 * 60_000)

    // shouldSkipKyNgoPoll skips when a live unlocked server-wide encounter conflicts.
    const conflictSlices = session.getDetachedSlices()
    conflictSlices.world.unlockedZoneIds = ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam', 'sect_tung_son_thieu_lam', 'sect_vo_dang', 'town_lac_duong', 'road_hiem_dia_tay_nam', 'town_hac_thuy']
    conflictSlices.wuxiaContent!.kyNgoV1 = createDefaultKyNgoPlayerSlice(0)
    conflictSlices.wuxiaContent!.kyNgoV1.rollNonce = 1
    conflictSlices.wuxiaContent!.kyNgoV1.nextRollEligibleAtMs = nowMs - 1_000
    let probeSwMs = nowMs
    for (let step = 0; step < 30; step += 1) {
      const sw = evaluateServerWideEncounterSchedule(probeSwMs, [], {})
      if (sw.phase === 'active' || sw.phase === 'rumor') {
        expect(shouldSkipKyNgoPoll(conflictSlices, probeSwMs)).toBe(true)
        break
      }
      probeSwMs += 15 * 60_000
    }

    // Fresh character within >= 2h initial grace stays quiet even if global server slot is active in town_gia_hung.
    let activeSlotNow = nowMs
    for (let step = 0; step < 30; step += 1) {
      const sw = evaluateServerWideEncounterSchedule(activeSlotNow, [], {})
      if (sw.phase === 'active' && sw.targetZoneId === 'town_gia_hung') {
        break
      }
      activeSlotNow += 10 * 60_000
    }
    const freshGraceSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => activeSlotNow, monotonicNow: () => activeSlotNow }),
      random: () => 0.01,
    })
    freshGraceSession.startNewCharacter({
      characterName: 'Hiep Khach',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'thuong_gia',
      wuXing: 5,
      fuYuan: 5,
    }, activeSlotNow)
    activeSlotNow += 36_000
    freshGraceSession.timeAuthority.rebase(activeSlotNow)
    expect(freshGraceSession.teleportViaBoat('town_gia_hung').ok).toBe(true)
    expect(freshGraceSession.getActiveEncounterRenderInput().serverWide.phase).toBe('idle')
    expect(freshGraceSession.getActiveEncounterRenderInput().activeRandom).toBeNull()
    expect(freshGraceSession.getM5Snapshot().serverWideEncounter.phase).toBe('idle')
  })
})
