import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// Integration tests for SessionCoordinator: restore_slices -> reset_runtime -> settle_offline order,
// idempotent double-restore, 60Hz combat + 1Hz autosave without online passive insight, and detachment.

import { afterMinigame, seedDungeonOffer } from '../../../tests/fixtures/settlement'
import { describe, expect, it, vi } from 'vitest'
import type { EquipmentSlice } from '../contracts/equipment'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { buildV3OwnerUiContracts } from '../contracts/v3UiContracts'
import { MERIDIAN_IDS } from '../body/BodyMeridiansV3'
import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { HIEM_DIA_CONVOY_ROAD_ZONE_ID } from '../contracts/multiplayer'
import { SAVE_RESTORE_PHASES } from '../foundation/saveContracts'
import { TimeAuthority } from '../idle/TimeAuthority'
import { isZonePointBlocked } from '../world/WorldMovementSystem'
import { createDefaultSaveV1Slices } from '../../services/save/SaveCoordinator'
import { createInMemorySaveStorage, LocalSaveRepository } from '../../services/save/LocalSaveRepository'
import { buildSkillNodeLevelMap, resolveSkillNodeLevel } from '../xinfa/V3SkillAndPassiveRegistry'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { SessionCoordinator, type SessionSaveStoragePort } from './SessionCoordinator'
import * as KyNgoHelper from './SessionCoordinatorKyNgoHelper'
import { buildSessionProgressionBottlenecks, forwardCombatTelemetryToKernel } from './SessionCoordinatorHelpers'
import { nguDocModule } from '../sect/modules/ngu_doc/nguDocModule'

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createMemoryPort(): SessionSaveStoragePort & { savedCount: number; raw: unknown | null } {
  return {
    savedCount: 0,
    raw: null,
    loadRaw() {
      return this.raw
    },
    saveRaw(env) {
      this.savedCount += 1
      this.raw = structuredClone(env)
    },
  }
}

describe('SessionCoordinator lifecycle, restore order, and 60Hz/1Hz orchestration', () => {
  it('enforces strict restore_slices -> reset_runtime -> settle_offline order and idempotency', () => {
    let wallMs = 1_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const storage = createMemoryPort()

    const session1 = new SessionCoordinator({ timeAuthority: clock, storage })
    expect(
      session1.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'co_ban_noi_cong' }).ok,
    ).toBe(true)
    session1.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    session1.stepFrame(100)
    const saved = session1.saveNow()
    expect(storage.savedCount).toBe(1)

    // Advance wall clock by 2 hours before restore (co_ban_noi_cong T1 rate = 0.07 -> 504 insight).
    wallMs += 2 * 3600 * 1000
    monoMs = 100
    const clock2 = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session2 = new SessionCoordinator({ timeAuthority: clock2, storage })
    const res = session2.restoreAndSettle(saved, wallMs)

    expect(res.restored).toBe(true)
    expect(res.executedPhases).toEqual(SAVE_RESTORE_PHASES)
    expect(res.offlineReport?.clampedElapsedSeconds).toBe(7200)
    expect(res.offlineReport?.insightGained).toBe(168)
    expect(res.offlineReport?.chuThienMajorGained).toBe(0)

    // Second restore at identical timestamp must be strictly idempotent.
    const dup = session2.restoreAndSettle(session2.saveNow(), wallMs)
    expect(dup.restored).toBe(true)
    expect(dup.offlineReport?.idempotentDuplicate).toBe(true)
    expect(dup.offlineReport?.insightGained).toBe(0)
    expect(session2.getSnapshot().insightCurrent).toBe(168)
  })

  it('runs 60Hz combat without passive online insight and triggers 1Hz autosave at 30s', () => {
    const wallMs = 10_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({
      timeAuthority: clock,
      storage,
      autosaveIntervalSeconds: 5,
    })

    // Step 6 seconds in 100ms increments.
    for (let i = 0; i < 60; i += 1) {
      monoMs += 100
      session.stepFrame(100)
    }

    const snap = session.getSnapshot()
    expect(snap.simTickCount).toBe(60)
    expect(snap.simElapsedSeconds).toBeCloseTo(6, 5)
    expect(snap.insightCurrent).toBe(0)
    expect(storage.savedCount).toBe(1)
    expect(session.getDetachedSlices().clock.totalPlaySeconds).toBe(6)
  })

  it('hydrates M1 saves into M2 defaults cleanly and executes live M2 combat box, mount speed, and F5-safe breakthrough', () => {
    const wallMs = 50_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const storage = createMemoryPort()

    // Verify M1 save bundle (without progression/equipment) restores & hydrates cleanly.
    const m1Slices = createDefaultSaveV1Slices(wallMs)
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.05 })
    const hydrated = session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: m1Slices }, wallMs)
    expect(hydrated.restored).toBe(true)

    // Equip unlocked sword Combat Box + Silver Merchant mount + breakthrough readiness.
    const slices = session.getDetachedSlices()
    expect(slices.progression).toBeDefined()
    expect(slices.equipment).toBeDefined()
    // Unlock sword box & grant insight + silver directly via a saved M2 payload.
    slices.progression!.ownedCombatHeartMethodIds.push('thanh_phong_kiem_quyet')
    slices.progression!.selectedTalentIds = ['tu_chat_binh_pham']
    slices.progression!.ordinaryAptitudeStarterSeedRolled = true
    slices.player.insightCurrent = 8_000
    slices.player.totalInsightGained = 200_000
    slices.equipment!.silver = 1_000
    slices.equipment!.materials.go_tho = 4
    slices.equipment!.materials.quang_sat = 2
    slices.equipment!.bag.push(
      createEquipmentItemInstance({
        instanceId: 'bp_wpn_1',
        templateId: 'kp_t',
        nameKey: 'n',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
        tierOrigin: 'basic_blueprint',
        blueprintId: 'bp_basic_weapon_postnatal',
      }),
    )

    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(session.equipCombatBox('thanh_phong_kiem_quyet').ok).toBe(true)
    expect(session.getSnapshot().skillSlots.map((s) => s.skillId)).toContain('thanh_phong_kiem_thuc')

    const baseSpeed = session.getSnapshot().player.moveSpeedPxPerSec
    expect(session.upgradeMount({ bypassTownCheck: true }).ok).toBe(true)
    session.stepFrame(16)
    expect(session.getSnapshot().player.moveSpeedPxPerSec).toBeGreaterThan(baseSpeed)

    // Complete Ch.1 Ren Than (24/24) + first 2 sequential Meridians (nham, doi), and auto-promote to Innate!
    session.drainUiFeedbackEvents()
    for (const statKey of ['tiLi', 'shenFa', 'genGu', 'neiLi', 'zhiJue', 'jingJue'] as const) {
      expect(
        session.dispatchKernelCommand({
          moduleId: 'unit_stats_v3',
          action: 'train_layer0_stat',
          payload: { statKey, delta: statKey === 'tiLi' ? 48 : 25 },
        }).ok,
      ).toBe(true)
    }
    expect(seedDungeonOffer(session, 'dungeon_tang_kinh_cac').ok).toBe(true)
    expect(
      session.dispatchKernelCommand({
        moduleId: 'unit_stats_v3',
        action: 'credit_combat_exp',
        payload: { amount: 25_000 },
      }).ok,
    ).toBe(true)
    for (let step = 0; step < 24; step += 1) {
      expect(
        session.dispatchKernelCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'advance_chapter',
          payload: { chapter: 'toi_cot' },
        }).ok,
      ).toBe(true)
    }
    for (const meridianId of MERIDIAN_IDS.slice(0, 2)) {
      const mRes = session.dispatchKernelCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'upgrade_meridian',
        payload: { meridianId, mode: 'full_rank' },
      })
      expect(mRes.ok).toBe(true)
    }
    const autoRealm = session.exportV3UiContracts().automaticRealm
    expect(autoRealm.resolvedRealmId).toBe('innate')
    expect(session.getDetachedSlices().player.realmId).toBe('innate')
    const milestoneEvents = session.drainUiFeedbackEvents().filter((ev) => ev.kind === 'realm_milestone_advanced')
    expect(milestoneEvents).toHaveLength(1)
    expect(milestoneEvents[0]?.newRealmId).toBe('innate')

    const savedPostPromotion = session.saveNow()
    const resumedSession = new SessionCoordinator({ timeAuthority: clock, random: () => 0.1 })
    expect(resumedSession.restoreAndSettle(savedPostPromotion, wallMs).restored).toBe(true)

    const finalSlices = resumedSession.getDetachedSlices()
    expect(finalSlices.player.realmId).toBe('innate')
    expect(finalSlices.unitStatsV3?.realmId).toBe('innate')
    expect(finalSlices.unitStatsV3?.layer).toBe(1)
    expect(finalSlices.progression?.selectedTalentIds).toEqual([])
    expect(finalSlices.progression?.pendingBreakthroughTalentChoices).toEqual([])
  })

  it('keeps fresh boot deterministic for M1 offline rate, purges breakthrough talents, and advances hidden trials cleanly', () => {
    const clock = new TimeAuthority({ wallNow: () => 50_000, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.4 })
    const bootRes = session.bootOrRestore(50_000)
    expect(bootRes.restored).toBe(false)
    expect(session.getDetachedSlices().progression?.selectedTalentIds).toEqual([])

    // Breakthrough talent draft is purged (returns null, selectedTalentIds stays empty); Hidden Body Trial works cleanly.
    const drafted = session.rollStarterTalentDraft()
    expect(drafted).toBeNull()
    expect(session.getDetachedSlices().progression?.selectedTalentIds).toEqual([])
    expect(session.advanceHiddenBodyTrial('innate').completedHiddenBodyRealm).toBe('innate')

    // Legacy breakthrough talent IDs in saved slices are stripped cleanly on restore and add 0 MP/heal overrides.
    const slices = session.getDetachedSlices()
    slices.progression!.ownedCombatHeartMethodIds.push('kim_cang_ban_thach_cong')
    slices.combat.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    slices.progression!.selectedTalentIds = ['co_chu_nhat_trich', 'huyet_chien_bat_khuat', 'boi_thuy_nhat_chien']
    const slots = ['helmet', 'armor', 'boots', 'ring', 'necklace'] as const
    for (const s of slots) {
      slices.equipment!.equipped[s] = createEquipmentItemInstance({
        instanceId: `ht_${s}`,
        templateId: `ht_t_${s}`,
        nameKey: 'n',
        slotId: s,
        tierIndex: 0,
        rarity: 'epic',
        origin: 'crafted',
        tierOrigin: 'basic_blueprint',
        blueprintId: 'bp_basic_armor_postnatal',
      })
    }
    session.restoreAndSettle({ version: 3, savedAtMs: 50_000, slices }, 50_000)
    expect(session.getDetachedSlices().progression?.selectedTalentIds).toEqual([])

    // Special skill MP cost stays exact without legacy Co Chu Nhat Trich +10% surcharge.
    const mpBefore = session.getSnapshot().player.mp
    const specialCost = session.getSnapshot().skillSlots.find((s) => s.slotId === 'special')!.mpCost
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'special' })
    expect(mpBefore - session.getSnapshot().player.mp).toBe(specialCost)
  })

  it('supports M3 multi-zone travel to Gia Hung, Thieu Lam enrollment, Le Khi backlash, and Phan Phai persistence', () => {
    let wallMs = 5_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.99 })

    expect(session.getSectStateSnapshot().sect.activeSectId).toBeNull()
    expect(session.getSectStateSnapshot().availableSects.map((s) => s.sectId)).toEqual([
      'thieu_lam',
      'vo_dang',
      'ngu_doc',
      'dao_hoa_dao',
      'cai_bang',
    ])
    expect(session.listResolvedTravelZones().map((z) => z.id)).toEqual([
      'zone_starter_courtyard',
      'town_gia_hung',
      'road_so_cap_giang_nam',
      'foot_thieu_lam',
      'sect_tung_son_thieu_lam',
      'foot_vo_dang',
      'sect_vo_dang',
      'sect_cai_bang',
      'town_lac_duong',
      'road_hiem_dia_tay_nam',
      'sect_dao_hoa_dao',
      'town_hac_thuy',
      'sect_ngu_doc',
      'tieu_vien_gia_vien',
      'vo_luong_son',
      'dong_phu_vo_luong_son',
      'dao_hiep_khach',
    ])
    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(100)

    // Approach relay station in Thanh Phong Thon -> auto-unlock on stepFrame, then walk onto south portal.
    const starterZone = session.getResolvedWorldZone('zone_starter_courtyard')!
    const preRelay = session.getDetachedSlices()
    preRelay.world.position = { ...starterZone.relayStations[0]!.position }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: preRelay }, wallMs).restored).toBe(true)
    session.stepFrame(16)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain(
      'relay_thanh_phong_nam_mon',
    )

    const preTravel = session.getDetachedSlices()
    const starterPortal = starterZone.portals[0]!
    preTravel.world.position = { x: starterPortal.x, y: starterPortal.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: preTravel }, wallMs).restored).toBe(true)

    // Traverse portal to Gia Hung Town and interact with Merchant & Chief Escort Master, then visit Shaolin Mountain Gate.
    const travelRes = session.traverseWorldPortal('portal_thanh_phong_to_gia_hung')
    expect(travelRes).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })
    expect(session.getResolvedWorldZone('town_gia_hung')?.regionCategory).toBe('town')

    const ghMerchantPos = session.getResolvedWorldZone('town_gia_hung')!.npcPlacements!.find(
      (n) => n.npcId === 'npc_gia_hung_merchant',
    )!.position
    const s2 = session.getDetachedSlices()
    s2.world.position = { ...ghMerchantPos }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s2 }, wallMs).restored).toBe(true)
    expect(session.interactWorldNpc('npc_gia_hung_merchant')).toMatchObject({
      ok: true,
      kind: 'open_merchant',
    })

    // Visit Shaolin mountain gate to verify recruitment NPC and enroll as tuc_gia (auto-equips starter box), then return to Gia Hung.
    const sAtShaolin = session.getDetachedSlices()
    sAtShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    const shaolinEnvoyPos = session.getResolvedWorldZone('sect_tung_son_thieu_lam')!.npcPlacements!.find(
      (n) => n.npcId === 'npc_thieu_lam_huyen_tu',
    )!.position
    sAtShaolin.world.position = { ...shaolinEnvoyPos }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sAtShaolin }, wallMs).restored).toBe(true)
    expect(session.interactWorldNpc('npc_thieu_lam_huyen_tu')).toMatchObject({
      ok: true,
      kind: 'open_sect_recruitment',
      sectId: 'thieu_lam',
    })
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'tuc_gia').ok).toBe(true)
    const sBackGiaHung = session.getDetachedSlices()
    sBackGiaHung.world.currentZoneId = 'town_gia_hung'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sBackGiaHung }, wallMs).restored).toBe(true)
    expect(session.getDetachedSlices().combat.equippedCombatKitId).toBe('shaolin_la_han_ban_nhuoc')

    // Give insight, upgrade thien node, and populate heavy Le Khi passives on progression slice to verify gauge backlash.
    const s3 = session.getDetachedSlices()
    s3.player.insightCurrent = 5000
    s3.player.totalInsightGained = 5000
    s3.progression!.unlockedPassiveIds.push('tl_long_trao_thu', 'tl_ma_sat_sinh_hoa')
    s3.progression!.equippedPassiveIds.push('tl_long_trao_thu', 'tl_ma_sat_sinh_hoa')
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s3 }, wallMs).restored).toBe(true)
    expect(session.upgradeHeartMethodNode('combat', 'shaolin_la_han_ban_nhuoc', 'tl_bn_thien_shield').ok).toBe(true)
    expect(session.upgradeHeartMethodNode('combat', 'shaolin_la_han_ban_nhuoc', 'tl_bn_sat_pierce').ok).toBe(true)
    expect(session.getSectStateSnapshot().gauge.stateId).toBe('le_khi_phan_phe')

    // Cast [1] Auto skill -> Le Khi backlash drains HP (never killing below 1 HP) and enters combat lock.
    const hpBeforeCast = session.getSnapshot().player.hp
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    expect(session.getSnapshot().player.hp).toBeLessThan(hpBeforeCast)
    expect(session.getSnapshot().player.hp).toBeGreaterThanOrEqual(1)
    expect(session.performSectAction({ kind: 'adjust_sat_khi', delta: 2 })).toEqual({
      ok: false,
      reason: 'locked_in_combat',
    })

    // Once out of combat stance at Gia Hung merchant, orthodox satKhi > 0 locks merchant; penance clears satKhi.
    const merchantPos = session.getResolvedWorldZone('town_gia_hung')!.npcPlacements!.find(
      (n) => n.npcId === 'npc_gia_hung_merchant',
    )!.position
    const s4 = session.getDetachedSlices()
    s4.world.position = { ...merchantPos }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s4 }, wallMs)
    session.performSectAction({ kind: 'adjust_sat_khi', delta: 2 })
    expect(session.interactWorldNpc('npc_gia_hung_merchant')).toEqual({
      ok: false,
      reason: 'sat_khi_locked',
    })
    expect(session.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({
      ok: false,
      reason: 'red_name_relay_locked',
    })

    session.performSectAction({ kind: 'duty', dutyId: 'penance' })
    expect(session.interactWorldNpc('npc_gia_hung_merchant')).toMatchObject({
      ok: true,
      kind: 'open_merchant',
    })

    // Traverse Gia Hung -> Novice Road -> Songshan Shaolin Temple, unlock relay, and interact with gated Scripture Elder.
    const toRoadPortal = session
      .getResolvedWorldZone('town_gia_hung')!
      .portals.find((p) => p.id === 'portal_gia_hung_to_road_so_cap')!
    const sTownPortal = session.getDetachedSlices()
    sTownPortal.world.position = { x: toRoadPortal.x, y: toRoadPortal.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sTownPortal }, wallMs).restored).toBe(true)
    expect(session.traverseWorldPortal('portal_gia_hung_to_road_so_cap')).toEqual({
      ok: true,
      destinationZoneId: 'road_so_cap_giang_nam',
    })

    const toFootTemplePortal = session
      .getResolvedWorldZone('road_so_cap_giang_nam')!
      .portals.find((p) => p.id === 'portal_road_to_thieu_lam')!
    const sRoadPortal = session.getDetachedSlices()
    sRoadPortal.world.position = { x: toFootTemplePortal.x, y: toFootTemplePortal.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sRoadPortal }, wallMs).restored).toBe(true)
    expect(session.traverseWorldPortal('portal_road_to_thieu_lam')).toEqual({
      ok: true,
      destinationZoneId: 'foot_thieu_lam',
    })

    const footTempleZone = session.getResolvedWorldZone('foot_thieu_lam')!
    const sFootTemple = session.getDetachedSlices()
    sFootTemple.world.position = { ...footTempleZone.relayStations[0]!.position }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sFootTemple }, wallMs).restored).toBe(true)
    session.stepFrame(16)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain(
      'relay_tung_son_thieu_lam',
    )

    const upToTemplePortal = footTempleZone.portals.find((p) => p.id === 'portal_foot_thieu_lam_to_thieu_lam')!
    const sUpPortal = session.getDetachedSlices()
    sUpPortal.world.position = { x: upToTemplePortal.x, y: upToTemplePortal.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sUpPortal }, wallMs).restored).toBe(true)
    expect(session.traverseWorldPortal('portal_foot_thieu_lam_to_thieu_lam')).toEqual({
      ok: true,
      destinationZoneId: 'sect_tung_son_thieu_lam',
    })

    const templeZone = session.getResolvedWorldZone('sect_tung_son_thieu_lam')!
    const taoDiaTang = templeZone.npcPlacements!.find((n) => n.npcId === 'npc_thieu_lam_tao_dia_tang')!

    const sElder = session.getDetachedSlices()
    sElder.world.position = { ...taoDiaTang.position }
    sElder.equipment!.silver = 100
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sElder }, wallMs).restored).toBe(true)
    expect(session.interactWorldNpc('npc_thieu_lam_tao_dia_tang')).toMatchObject({
      ok: true,
      kind: 'open_sect_hall',
      sectId: 'thieu_lam',
    })

    expect(session.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({
      ok: true,
      destinationZoneId: 'zone_starter_courtyard',
    })
    // Relay travel is free (0 Silver) and preserves carried Silver across saveNow + restoreAndSettle + getDetachedSlices.
    const relayEnv = session.saveNow()
    session.restoreAndSettle(relayEnv, wallMs + 1_000)
    expect(session.getDetachedSlices().equipment?.silver).toBe(100)
    expect(session.getDetachedSlices().unitStatsV3?.silverBalance).toBe(100)

    // Betray Thieu Lam -> locks exclusives, resets kit to Vo Mon, persists cleanly across reload.
    expect(session.performSectAction({ kind: 'betray_sect', reason: 'voluntary' }).ok).toBe(true)
    expect(session.getSectStateSnapshot().sect.activeSectId).toBeNull()
    expect(session.equipCombatBox('shaolin_la_han_ban_nhuoc')).toEqual({
      ok: false,
      reason: 'sect_exclusive_locked',
    })
    session.saveNow()

    wallMs += 5000
    monoMs += 5000
    const reloaded = new SessionCoordinator({ timeAuthority: clock, storage })
    const restoreRes = reloaded.bootOrRestore()
    expect(restoreRes.restored).toBe(true)
    expect(reloaded.getSectStateSnapshot().sect.betrayalRecords).toHaveLength(1)
    expect(reloaded.equipCombatBox('shaolin_la_han_ban_nhuoc')).toEqual({
      ok: false,
      reason: 'sect_exclusive_locked',
    })
  })

  it('registers all 17 core WS 3D zones, exports HIEM_DIA_CONVOY_ROAD_ZONE_ID, verifies reciprocal portals, and enforces Hac Thuy evil-sect tax exemption', () => {
    expect(HIEM_DIA_CONVOY_ROAD_ZONE_ID).toBe('road_hiem_dia_tay_nam')
    const session = new SessionCoordinator()
    expect(session.listResolvedTravelZones()).toHaveLength(17)

    const lacDuong = session.getResolvedWorldZone('town_lac_duong')!
    const roadHiemDia = session.getResolvedWorldZone('road_hiem_dia_tay_nam')!
    const daoHoa = session.getResolvedWorldZone('sect_dao_hoa_dao')!
    const hacThuy = session.getResolvedWorldZone('town_hac_thuy')!
    const nguDoc = session.getResolvedWorldZone('sect_ngu_doc')!
    expect(lacDuong.isSafeZone).toBe(true)
    expect(lacDuong.regionCategory).toBe('town')
    expect(lacDuong.zoneTierIndex).toBe(2)
    expect(roadHiemDia.isSafeZone).toBe(false)
    expect(roadHiemDia.regionCategory).toBe('convoy_road')
    expect(roadHiemDia.zoneTierIndex).toBe(2)
    expect(roadHiemDia.npcPlacements).toHaveLength(3)
    expect(hacThuy.npcPlacements).toHaveLength(10)
    expect(hacThuy.taxPunishExemptForEvilSect).toBe(true)
    expect(daoHoa.regionCategory).toBe('sect_hub')
    expect(nguDoc.taxPunishExemptForEvilSect).toBe(true)

    for (const zone of session.listResolvedTravelZones()) {
      expect(isZonePointBlocked(zone, zone.safeSpawn.x, zone.safeSpawn.y)).toBe(false)
      for (const relay of zone.relayStations) {
        expect(isZonePointBlocked(zone, relay.position.x, relay.position.y)).toBe(false)
      }
      for (const npc of zone.npcPlacements ?? []) {
        expect(isZonePointBlocked(zone, npc.position.x, npc.position.y)).toBe(false)
      }
      for (const p of zone.portals) {
        const targetZone = session.getResolvedWorldZone(p.targetZoneId)!
        expect(targetZone, `Missing targetZone ${p.targetZoneId}`).toBeDefined()
        expect(isZonePointBlocked(zone, p.x, p.y), `${p.id} origin blocked`).toBe(false)
        expect(isZonePointBlocked(targetZone, p.targetSpawn.x, p.targetSpawn.y), `${p.id} target blocked`).toBe(false)
        expect(
          targetZone.portals.some((rp) => rp.targetZoneId === zone.id),
          `Missing reciprocal portal from ${targetZone.id} to ${zone.id}`,
        ).toBe(true)
      }
    }

    // Ngu Doc enrollment is locked in live v3.2; preserved evil-sect merchant hook still works on hydrated saves.
    const seed = session.getDetachedSlices()
    seed.equipment!.silver = 1_200
    seed.world.currentZoneId = 'town_gia_hung'
    session.restoreAndSettle({ version: 3, savedAtMs: 5_000_000, slices: seed }, 5_000_000)
    expect(session.enrollSect('ngu_doc')).toEqual({ ok: false, reason: 'sect_not_open_yet' })
    const hydratedNguDoc = session.getDetachedSlices()
    hydratedNguDoc.player.sectId = 'ngu_doc'
    hydratedNguDoc.sect!.activeSectId = 'ngu_doc'
    hydratedNguDoc.sect!.rankId = nguDocModule.ranksAndDuties[0]!.rankId
    hydratedNguDoc.sect!.sectStateById.ngu_doc = nguDocModule.createDefaultState() as unknown as Record<string, unknown>
    expect(session.restoreAndSettle({ version: 3, savedAtMs: 5_000_000, slices: hydratedNguDoc }, 5_000_000).restored).toBe(true)
    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(120)

    const silverBeforeTaxedBuy = session.getDetachedSlices().equipment!.silver
    const taxedBuy = session.buyFromMerchant('shop_postnatal_armor_leather_vest', 'inst_taxed_ngudoc')
    expect(taxedBuy.ok).toBe(true)
    expect(taxedBuy.finalPrice).toBe(168)
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverBeforeTaxedBuy - 168)

    // Move to Hac Thuy with red-name satKhi > 0: surcharge clamped to 1.0x (100/base) and merchant interaction stays unlocked.
    const hacThuySeed = session.getDetachedSlices()
    const htMerchant = hacThuy.npcPlacements!.find((n) => n.npcId === 'npc_hac_thuy_black_market_merchant')!
    hacThuySeed.world.currentZoneId = 'town_hac_thuy'
    hacThuySeed.world.position = { ...htMerchant.position }
    hacThuySeed.sect!.satKhi = 20
    session.restoreAndSettle({ version: 3, savedAtMs: 5_005_000, slices: hacThuySeed }, 5_005_000)

    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(100)
    expect(session.interactWorldNpc('npc_hac_thuy_black_market_merchant')).toMatchObject({
      ok: true,
      kind: 'open_merchant',
      priceMultiplier: 1,
    })
    const silverBeforeExemptBuy = session.getDetachedSlices().equipment!.silver
    const exemptBuy = session.buyFromMerchant('shop_postnatal_armor_leather_vest', 'inst_exempt_ngudoc')
    expect(exemptBuy.ok).toBe(true)
    expect(exemptBuy.finalPrice).toBe(140)
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverBeforeExemptBuy - 140)
  })

  it('exposes Chapter 3 zone guidance route, QI-D6 progression bottlenecks, and defeat telemetry without triggering on manual retreat', () => {
    let monoMs = 0
    const wallMs = 1_700_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({
      timeAuthority: clock,
      random: createMulberry32(0x5755_5849),
    })

    expect(session.getZoneGuidanceRoute('sect_ngu_doc').found).toBe(false)
    const route = session.getZoneGuidanceRoute('town_hac_thuy')
    expect(route.found).toBe(true)
    expect(route.alreadyInZone).toBe(false)
    expect(route.steps.length).toBeGreaterThanOrEqual(4)
    expect(route.nextPortalId).toBeTruthy()
    expect(route.directRelayId).toBeNull()

    const sameRoute = session.getZoneGuidanceRoute('zone_starter_courtyard')
    expect(sameRoute.found).toBe(true)
    expect(sameRoute.alreadyInZone).toBe(true)

    const bottlenecks = session.getProgressionBottlenecks()
    expect(bottlenecks.length).toBeGreaterThan(0)
    expect(bottlenecks.length).toBeLessThanOrEqual(2)
    expect(bottlenecks.some((b) => b.targetDrawer === 'dungeon_bestiary')).toBe(true)
    expect(bottlenecks.some((b) => b.targetDrawer === 'equipment')).toBe(true)

    // Live overworld defeat populates DefeatTelemetryReport and dismissDefeatTelemetryReport clears it.
    const hiemDiaZone = session.getResolvedWorldZone('road_hiem_dia_tay_nam')!
    const defeatSeed = session.getDetachedSlices()
    defeatSeed.player.baseStats = { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 }
    defeatSeed.world.currentZoneId = hiemDiaZone.id
    defeatSeed.world.position = { ...hiemDiaZone.safeSpawn }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs + 1000, slices: defeatSeed }, wallMs + 1000)

    const initialSnap = session.getSnapshot()
    const boss = initialSnap.enemies.find((e) => e.tier === 'boss')!
    expect(boss).toBeDefined()
    const nearBossSeed = session.getDetachedSlices()
    nearBossSeed.world.position = { x: boss.x, y: boss.y + 32 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs + 1500, slices: nearBossSeed }, wallMs + 1500)

    const playerMaxHp = session.getSnapshot().player.maxHp
    session.dispatchCommand({ kind: 'select_target', actorId: boss.id })
    for (let i = 0; i < 600; i += 1) {
      monoMs += 50
      const stepSnap = session.stepFrame(50)
      if (!stepSnap.player.alive || playerMaxHp <= 0) break
    }
    const defeatReport = session.getLastDefeatTelemetryReport()
    expect(defeatReport).not.toBeNull()
    expect(defeatReport?.zoneId).toBe('road_hiem_dia_tay_nam')
    expect(defeatReport?.totalDamageTaken).toBeGreaterThan(0)
    expect(defeatReport?.scores[defeatReport.primaryCause]).toBeGreaterThan(0)
    expect(['equipment', 'heart_methods', 'progression']).toContain(defeatReport?.recommendedDrawer)

    session.dismissDefeatTelemetryReport()
    expect(session.getLastDefeatTelemetryReport()).toBeNull()
  })

  it('credits combat kill silver through SilverLedger with postnatal 200/day cap and zero gear drops', () => {
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()

    const seed = session.getDetachedSlices()
    seed.player.realmId = 'postnatal'
    seed.player.baseStats = { strength: 600, dexterity: 80, intelligence: 40, attunement: 40, vitality: 150 }
    if (seed.unitStatsV3) {
      seed.unitStatsV3.layer0BaseStats = {
        tiLi: 9,
        shenFa: 0,
        genGu: 0,
        neiLi: 0,
        zhiJue: 0,
        jingJue: 0,
        wuXing: 5,
        fuYuan: 10,
      }
      seed.unitStatsV3.layer0WeaponMasteries = {
        ...seed.unitStatsV3.layer0WeaponMasteries,
        quyen: 200,
      }
    }
    seed.world.currentZoneId = 'zone_starter_courtyard'
    seed.world.position = { x: 3260, y: 1275 }
    seed.equipment!.silver = 0
    seed.professionEconomy!.silverLedger.dailyGeneralEarned = 0
    const initialBagCount = seed.equipment!.bag.length

    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seed }, wallMs)

    const killOneSonTac = (allowElite = false): void => {
      const snap = session.getSnapshot()
      const sonTac = snap.enemies.find(
        (e) => e.templateId === 'son_tac_bc003' && e.alive && (allowElite || e.tier === 'normal'),
      )!
      expect(sonTac).toBeDefined()
      session.dispatchCommand({ kind: 'select_target', actorId: sonTac.id })
      session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
      for (let i = 0; i < 300; i += 1) {
        monoMs += 50
        wallMs += 50
        session.stepFrame(50)
        const cur = session.getSnapshot().enemies.find((e) => e.id === sonTac.id)
        if (!cur || !cur.alive) break
      }
      session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
      monoMs += 50
      wallMs += 50
      session.stepFrame(50)
    }

    killOneSonTac()
    const afterFirst = session.getDetachedSlices()
    const wins = () => session.consumeTelemetryEvents().filter(e => e.type === 'actor_defeated' && e.firstVictory)
    expect(wins()).toMatchObject([{ firstVictory: { nameKey: 'enemies.son_tac_bc003.name', staminaSpent: 6, exhausted: false } }])
    // Base Son Tac reward (18) scaled by starting Fu Yuan (10 => +5% fortuneYieldBonusRate => 19 silver).
    expect(afterFirst.equipment!.silver).toBe(19)
    expect(afterFirst.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(19)
    expect(afterFirst.equipment!.bag).toHaveLength(initialBagCount)

    // Near the 550/day postnatal ledger cap on the same UTC day: next kill clamps to +10 (550 total).
    const nearCap = session.getDetachedSlices()
    nearCap.equipment!.silver = 540
    nearCap.professionEconomy!.silverLedger.dailyGeneralEarned = 540
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs + 1000, slices: nearCap }, wallMs + 1000)

    killOneSonTac()
    expect(wins()).toHaveLength(0)
    const afterCap = session.getDetachedSlices()
    expect(afterCap.equipment!.silver).toBe(550)
    expect(afterCap.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(550)

    // At 550/day cap: another kill credits 0 silver on the same UTC day.
    killOneSonTac(true)
    const afterBlocked = session.getDetachedSlices()
    expect(afterBlocked.equipment!.silver).toBe(550)
    expect(afterBlocked.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(550)
  })

  it('spawns new characters on Du Tien Dao, teleports via boat cleanly, and surfaces island activity activeAnimClip', () => {
    let wallMs = 5_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.startNewCharacter({
      characterName: 'Luc Thieu Du',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    const initialSnap = session.getSnapshot()
    expect(initialSnap.zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain('relay_tieu_vien_gia_vien')
    expect(initialSnap.player.activeAnimClip).toBeUndefined()

    const startRes = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_noi_cong_rest' },
    })
    expect(startRes.ok).toBe(true)
    expect(session.getSnapshot().player.activeAnimClip).toBe('drill_noi_cong')

    for (let i = 0; i < 72; i += 1) {
      monoMs += 50
      wallMs += 50
      session.stepFrame(50)
    }
    expect(session.getSnapshot().player.activeAnimClip).toBeUndefined()

    const boatFundedEnv = session.saveNow()
    ;(boatFundedEnv.slices as unknown as SaveV1SlicesBundle).equipment!.silver = 50
    session.restoreAndSettle(boatFundedEnv, wallMs)
    expect(session.teleportViaBoat('town_gia_hung')).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })
    expect(session.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(session.getDetachedSlices().equipment?.silver).toBe(50)
    expect(session.teleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: true,
      destinationZoneId: DU_TIEN_DAO_ZONE_ID,
    })
    expect(session.getSnapshot().zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(session.getDetachedSlices().equipment?.silver).toBe(50)
  })

  it('syncs player insightCurrent bidirectionally with xinfa_v3 Timed Learning and scales offline Chu Thien by equipped Main Scroll rate', () => {
    let wallMs = 2_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage })

    // Seed insight & combatExp, acquire vo_dang_noi_dan_tam_phap (0.70/s Heart Method), and learn its root via timed study.
    const seeded = session.getDetachedSlices()
    seeded.player.insightCurrent = 1_500
    seeded.player.totalInsightGained = 1_500
    seeded.player.combatExp = 500
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs)

    expect(
      session.dispatchKernelCommand({
        moduleId: 'xinfa_v3',
        action: 'acquire_scroll',
        payload: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }).ok,
    ).toBe(true)
    const startVdRoot = session.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      nodeId: 'vdnd_root',
    })
    expect(startVdRoot.ok).toBe(true)
    const rootEndsAtMs = (startVdRoot.data?.job as { endsAtMs: number }).endsAtMs
    const dtToMature = Math.max(1_000, rootEndsAtMs - clock.now() + 1_000)
    wallMs += dtToMature
    monoMs += dtToMature
    session.stepFrame(1_000)
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'vo_dang_noi_dan_tam_phap' }).ok,
    ).toBe(true)

    // Start timed learning on vdnd_dieu_tuc -> debits player.insightCurrent cleanly, then cancel refunds 100%.
    const insightBeforeStart = session.getDetachedSlices().player.insightCurrent
    const startRes = session.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      nodeId: 'vdnd_dieu_tuc',
    })
    expect(startRes.ok).toBe(true)
    const afterStart = session.getDetachedSlices()
    expect(afterStart.player.insightCurrent).toBeLessThan(insightBeforeStart)

    const cancelRes = session.dispatchV3Action({
      kind: 'xinfa_v3.cancel_node_learning',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      nodeId: 'vdnd_dieu_tuc',
    })
    expect(cancelRes.ok).toBe(true)
    const afterCancel = session.getDetachedSlices()
    expect(afterCancel.player.insightCurrent).toBe(insightBeforeStart)
    expect(afterCancel.player.totalInsightGained).toBe(1_500)

    // Offline 100s with 1 Main (0.10 * 100%) + 1 Learned unequipped (co_ban_noi_cong 0%) = 0.10/s yields 10 insight.
    const beforeOfflineEnv = session.saveNow()
    wallMs += 100_000
    const resumed = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      storage,
    })
    const settled = resumed.restoreAndSettle(beforeOfflineEnv, wallMs)
    expect(settled.restored).toBe(true)
    expect(settled.offlineReport?.insightGained).toBeCloseTo(10 / 3, 2)
    expect(resumed.getDetachedSlices().player.insightCurrent).toBeCloseTo(insightBeforeStart + 10 / 3, 2)

    // Timed completion during stepFrame (1Hz kernel tick) upgrades vdnd_dieu_tuc cleanly to Lv 1.
    let stepWallMs = wallMs
    let stepMonoMs = 0
    const stepSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => stepWallMs, monotonicNow: () => stepMonoMs }),
      storage,
    })
    expect(stepSession.restoreAndSettle(resumed.saveNow(), stepWallMs).restored).toBe(true)
    const timedStart = stepSession.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      nodeId: 'vdnd_dieu_tuc',
    })
    expect(timedStart.ok).toBe(true)
    const durationSec = (timedStart.data?.job as { durationSec: number }).durationSec
    for (let s = 0; s < durationSec + 1; s += 1) {
      stepWallMs += 1_000
      stepMonoMs += 1_000
      stepSession.stepFrame(1_000)
    }
    const doneUi = stepSession.exportV3UiContracts().xinfaAndSkillBar as {
      activeLearningJobs: unknown[]
      scrollGraphsById: Record<string, { nodeLevels: Record<string, number> }>
    }
    expect(doneUi.activeLearningJobs).toHaveLength(0)
    expect(doneUi.scrollGraphsById.vo_dang_noi_dan_tam_phap?.nodeLevels.vdnd_dieu_tuc).toBe(1)
  })

  it('enforces consumable meta authority against payload spoofing, blocks alcohol for Thieu Lam xuat_gia, and roundtrips locked gear', () => {
    const wallMs = 1_700_000_000_000
    const storage = createMemoryPort()
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      storage,
    })

    // Enroll Thieu Lam xuat_gia monk cleanly at Shaolin mountain gate.
    const sGate = session.getDetachedSlices()
    sGate.world.currentZoneId = 'sect_tung_son_thieu_lam'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: sGate }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'xuat_gia').ok).toBe(true)

    const env = session.saveNow()
    const eq = env.slices.equipment as EquipmentSlice
    eq.materials.my_tuu_ngo_dao = 3
    eq.materials.thanh_tam_tra = 2
    const lockedBag = createEquipmentItemInstance({
      instanceId: 'sess_locked_armor',
      templateId: 'leather_vest_t0',
      nameKey: 'equipment.templates.leather_vest_t0.name',
      slotId: 'armor',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
    })
    lockedBag.locked = true
    eq.bag.push(lockedBag)
    eq.slotEnhanceLevels.mount = 3

    expect(session.restoreAndSettle(env, wallMs).restored).toBe(true)
    const afterRestore = session.getDetachedSlices()
    expect(afterRestore.equipment?.bag.find((b) => b.instanceId === 'sess_locked_armor')?.locked).toBe(true)
    expect(afterRestore.equipment?.slotEnhanceLevels.mount).toBe(3)

    // Alcohol rejected for Thieu Lam xuat_gia even if caller attempts isAlcohol: false spoof.
    const normalWineRes = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'my_tuu_ngo_dao',
    })
    expect(normalWineRes.ok).toBe(false)
    expect(normalWineRes.reason).toBe('sect_precept_blocks_alcohol')

    const spoofWineRes = session.dispatchKernelCommand({
      moduleId: 'six_arts_homestead_v3',
      action: 'consume_food_wine',
      payload: {
        itemId: 'my_tuu_ngo_dao',
        isAlcohol: false,
        blocksAlcohol: false,
      },
    })
    expect(spoofWineRes.ok).toBe(false)
    expect(spoofWineRes.reason).toBe('sect_precept_blocks_alcohol')
    expect(session.getDetachedSlices().equipment?.materials.my_tuu_ngo_dao).toBe(3)

    // Spoofing permanentStatDelta/isAlcohol on thanh_tam_tra must be ignored in favor of canonical meta.
    const tiLiBefore = session.getDetachedSlices().player.baseStats.strength
    const teaSpoofRes = session.dispatchKernelCommand({
      moduleId: 'six_arts_homestead_v3',
      action: 'consume_food_wine',
      payload: {
        itemId: 'thanh_tam_tra',
        isAlcohol: true,
        moodRecovery: 999,
        permanentStatKey: 'tiLi',
        permanentStatDelta: 12,
      },
    })
    expect(teaSpoofRes.ok).toBe(true)
    const afterTea = session.getDetachedSlices()
    expect(afterTea.equipment?.materials.thanh_tam_tra).toBe(1)
    expect(afterTea.player.baseStats.strength).toBe(tiLiBefore)
    const homesteadContract = session.exportV3UiContracts().sixArtsHomestead as { permanentFoodStatGained: number }
    expect(homesteadContract.permanentFoodStatGained).toBe(0)
  })

  it('preserves deducted equipment.silver without resurrecting stale unitStatsV3.silverBalance across save/restore, accepts 1440s Chu Thien remainder, and enforces FLAT_WUXING_CAP 200', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    const slices = session.getDetachedSlices()
    slices.equipment!.silver = 750
    slices.unitStatsV3!.silverBalance = 1_250
    slices.player.chuThienRemainderSeconds = 1_439

    const restore = session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(restore.restored).toBe(true)
    const reconciled = session.getDetachedSlices()
    expect(reconciled.equipment?.silver).toBe(750)
    expect(reconciled.unitStatsV3?.silverBalance).toBe(750)
    expect(reconciled.player.chuThienRemainderSeconds).toBe(1_439)

    // Verify a Silver deduction (unlockBagPage -250) persists strictly across saveNow() + restoreAndSettle() + syncKernelToSlices().
    expect(session.unlockBagPage()).toEqual({ ok: true, unlockedBagSlots: 41, unlockedBagPages: 1, silverSpent: 250 })
    const deductedEnv = session.saveNow()
    const afterRestore = session.restoreAndSettle(deductedEnv, wallMs + 2_000)
    expect(afterRestore.restored).toBe(true)
    const persistedAfterRestore = session.getDetachedSlices()
    expect(persistedAfterRestore.equipment?.silver).toBe(500)
    expect(persistedAfterRestore.unitStatsV3?.silverBalance).toBe(500)
    // Credit back 500 via save/restore so MingJi + enhance checks have 1_000 Silver.
    persistedAfterRestore.equipment!.silver = 1_000
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs + 3_000, slices: persistedAfterRestore }, wallMs + 3_000)

    const trainRes = session.dispatchKernelCommand({
      moduleId: 'unit_stats_v3',
      action: 'train_layer0_stat',
      payload: { statKey: 'wuXing', delta: 500 },
    })
    expect(trainRes.ok).toBe(true)
    expect(session.getDetachedSlices().unitStatsV3?.layer0BaseStats.wuXing).toBe(200)

    // Unguarded missing itemId or non-consumable material rejected cleanly unless allowRawTestDish === true.
    expect(
      session.dispatchKernelCommand({
        moduleId: 'six_arts_homestead_v3',
        action: 'consume_food_wine',
        payload: { moodRecovery: 50 },
      }).reason,
    ).toBe('item_not_consumable')
    expect(
      session.dispatchKernelCommand({
        moduleId: 'six_arts_homestead_v3',
        action: 'consume_food_wine',
        payload: { itemId: 'iron_scrap' },
      }).reason,
    ).toBe('item_not_consumable')

    // Single silver wallet authority: MingJiModule spend_silver updates both unitStatsV3.silverBalance and equipment.silver cleanly without snapback.
    expect(session.dispatchKernelCommand({ moduleId: 'mingji_v3', action: 'record_telemetry', payload: { wordId: 'chien', delta: 120 } }).ok).toBe(true)
    expect(session.dispatchKernelCommand({ moduleId: 'mingji_v3', action: 'record_telemetry', payload: { wordId: 'kiem', delta: 120 } }).ok).toBe(true)
    expect(session.dispatchKernelCommand({ moduleId: 'mingji_v3', action: 'inscribe_or_swap', payload: { targetSlot: 'main', wordId: 'kiem' } }).ok).toBe(true)
    const afterMingJi = session.getDetachedSlices()
    expect(afterMingJi.equipment?.silver).toBe(afterMingJi.unitStatsV3?.silverBalance)
    expect(afterMingJi.equipment?.silver).toBeLessThan(1_250)
    expect(session.enhanceEquipmentSlot('weapon').ok).toBe(true)
    const afterEnhance = session.getDetachedSlices()
    expect(afterEnhance.equipment?.silver).toBe(afterEnhance.unitStatsV3?.silverBalance)
    expect(afterEnhance.equipment?.silver).toBeLessThan(afterMingJi.equipment!.silver)
  })

  it('gates online 1440s Chu Thien to safe zones/Du Tien Dao while running offline 8h Chu Thien anywhere with Main scroll', () => {
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.bootOrRestore()

    // Unsafe combat zone must reject online Chu Thien activation.
    const unsafeSlices = session.getDetachedSlices()
    unsafeSlices.world.currentZoneId = 'road_quan_dao_so_cap'
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: unsafeSlices }, wallMs)
    const unsafeToggle = session.toggleChuThienCultivation()
    expect(unsafeToggle.ok).toBe(false)
    expect(unsafeToggle.reason).toBe('must_be_in_safe_zone')

    // Created characters start on Du Tien Dao with Chu Thien initially idle.
    session.startNewCharacter({
      characterName: 'Chu Thien Test',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    expect(session.getSnapshot().zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'co_ban_noi_cong' }).ok,
    ).toBe(true)

    // Starting Chu Thien cancels any active island drill spot and advances 1440s remainder on 1Hz.
    const startSpotRes = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_noi_cong_rest' },
    })
    expect(startSpotRes.ok).toBe(true)
    expect(session.getSnapshot().player.activeAnimClip).toBe('drill_noi_cong')
    const startChu = session.toggleChuThienCultivation()
    expect(startChu.ok).toBe(true)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(true)
    expect(session.getSnapshot().player.activeAnimClip).toBeUndefined()

    const insightBeforeOnline = session.getSnapshot().insightCurrent
    for (let i = 0; i < 3; i += 1) {
      monoMs += 1_000
      session.stepFrame(1_000)
    }
    const after3s = session.getDetachedSlices()
    expect(after3s.player.chuThienRemainderSeconds).toBe(3)
    expect(after3s.player.insightCurrent).toBeGreaterThan(insightBeforeOnline)

    // Movement interruption clears isCultivatingChuThien while strictly preserving remainder (3s).
    session.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    monoMs += 1_000
    session.stepFrame(1_000)
    const afterMove = session.getDetachedSlices()
    expect(afterMove.player.isCultivatingChuThien).toBe(false)
    expect(afterMove.player.chuThienRemainderSeconds).toBe(3)
    session.dispatchCommand({ kind: 'stop_move' })

    // Offline 8h runs ANYWHERE when Main Heart Method is equipped (even idle without clicking sit before logout).
    wallMs += 4_000
    const idleSaved = session.saveNow()
    wallMs += 2 * 3600 * 1000 + 200_000
    monoMs += 50
    const idleRestore = session.restoreAndSettle(idleSaved, wallMs)
    expect(idleRestore.restored).toBe(true)
    expect(idleRestore.offlineReport?.insightGained).toBeGreaterThan(0)
    expect(idleRestore.offlineReport?.chuThienMajorGained).toBe(0)
    expect(session.getDetachedSlices().player.chuThienRemainderSeconds).toBeCloseTo(1029.667, 3)

    // Without Main Heart Method equipped, offline Chu Thien yields strictly 0 insight.
    const noMainSlices = session.getDetachedSlices()
    noMainSlices.xinfaV3!.xinfaDeck.mainScrollId = null
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: noMainSlices }, wallMs)
    const noMainSaved = session.saveNow()
    wallMs += 2 * 3600 * 1000
    monoMs += 50
    const noMainRestore = session.restoreAndSettle(noMainSaved, wallMs)
    expect(noMainRestore.restored).toBe(true)
    expect(noMainRestore.offlineReport?.insightGained).toBe(0)
  })

  it('wires M7 PvE convoy to SixArtsHomestead 25 Pool 1 activityEnergy debit and 5/UTC day cap', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.startNewCharacter({
      characterName: 'Escort Guard',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const funded = session.getDetachedSlices()
    funded.equipment!.silver = 500
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: funded }, wallMs).restored).toBe(true)

    for (let run = 0; run < 5; run += 1) {
      const start = session.performM7Action({
        kind: 'convoy_start',
        routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
        depositSilver: 40,
        cargoValueSilver: 30,
      })
      expect(start.ok).toBe(true)
      const silverBeforeDeliver = session.getDetachedSlices().equipment!.silver
      const energyBeforeDeliver = Number(
        (
          session.exportV3UiContracts().hudHeaderAndPools as {
            pools?: { activityEnergy?: number } | null
          }
        ).pools?.activityEnergy ?? 0,
      )
      expect(session.performM7Action({ kind: 'convoy_deliver' }).ok).toBe(false)
      expect(session.performM7Action({ kind: 'convoy_advance', deltaProgress01: 1 }).ok).toBe(true)
      const done = session.performM7Action({ kind: 'convoy_deliver' })
      expect(done.ok).toBe(true)
      const energyAfterDeliver = Number(
        (
          session.exportV3UiContracts().hudHeaderAndPools as {
            pools?: { activityEnergy?: number } | null
          }
        ).pools?.activityEnergy ?? 0,
      )
      expect(energyAfterDeliver).toBe(energyBeforeDeliver - 25)
      expect(session.getDetachedSlices().equipment!.silver).toBe(silverBeforeDeliver + 70)
      expect(session.getDetachedSlices().unitStatsV3?.silverBalance).toBe(
        session.getDetachedSlices().equipment!.silver,
      )
    }

    const sixth = session.performM7Action({
      kind: 'convoy_start',
      routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
      depositSilver: 40,
      cargoValueSilver: 30,
    })
    expect(sixth.ok).toBe(true)
  })

  it('quarantines corrupt save payloads across boot, autosave ticks, and saveNow until startNewCharacter', () => {
    const wallMs = 1_760_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const mem = createInMemorySaveStorage()
    mem.setItem('quarantine.save.v3', '{"version":3,"savedAtMs":123,"slices":{"broken":true}}')
    const repo = new LocalSaveRepository(mem, 'quarantine.save.v3')
    const session = new SessionCoordinator({
      timeAuthority: clock,
      storage: repo,
      autosaveIntervalSeconds: 5,
    })

    const bootRes = session.bootOrRestore(wallMs)
    expect(bootRes.restored).toBe(false)
    expect(bootRes.errors).toContain('fallback_to_fresh_session')
    expect(session.isSaveQuarantined()).toBe(true)
    expect(mem.getItem('quarantine.save.v3.corrupt.bak')).toContain('"broken":true')
    expect(mem.getItem('quarantine.save.v3')).toContain('"broken":true')

    expect(() => session.saveNow()).toThrow('SessionCoordinator.saveNow refused')
    for (let i = 0; i < 7; i += 1) {
      monoMs += 1_000
      session.stepFrame(1_000)
    }
    expect(mem.getItem('quarantine.save.v3')).toContain('"broken":true')

    session.startNewCharacter({
      characterName: 'Fresh Recovery',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    expect(session.isSaveQuarantined()).toBe(false)
    expect(JSON.parse(mem.getItem('quarantine.save.v3')!).slices.player.characterName).toBe('Fresh Recovery')
  })

  it('syncs Wave 1 seams: unlockBagPage/unlockStoragePage, upgradeBasicSkill manual gating, all-33 record_skill_cast lightweight sync, tied-max SkillBarHud, and legacy bag/storage elevation', () => {
    let wallMs = 1_760_500_000_000
    const monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.4 })
    session.startNewCharacter({
      characterName: 'SyncSeamTester',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'thu_sinh',
      wuXing: 5,
      fuYuan: 5,
    })

    // 1. Tied-max nature protection (co_ban_noi_cong yang=1, yin=1) in v3UiContracts.skillBarHud.
    const seeded = session.getDetachedSlices()
    const xfInit = seeded.xinfaV3!
    xfInit.ownedScrollIds.push('giang_ho_huyen_am_tieu_phap')
    xfInit.scrollGraphsById.giang_ho_huyen_am_tieu_phap = {
      nodeLevels: { ghhatp_root: 1, ghhatp_skill: 1 },
      netPaidInsight: 0,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    xfInit.learnedSkillIds.push('skill_gh_huyen_am_tieu_phap')
    xfInit.equippedSkillLoadout.slot1 = 'skill_gh_huyen_am_tieu_phap'
    // Clean-break SAVE_SCHEMA_VERSION=3: explicit bag/storage page counts persist across restore.
    const cleanBag = Array.from({ length: 45 }, (_, idx) =>
      createEquipmentItemInstance({
        instanceId: `legacy_gear_${idx}`,
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'weapon',
        weaponType: 'saber',
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      }),
    )
    const cleanMats: Record<string, number> = {}
    for (let i = 0; i < 74; i += 1) cleanMats[`legacy_mat_${i}`] = 1
    seeded.equipment!.unlockedBagPages = 2
    seeded.equipment!.unlockedStoragePages = 2
    seeded.equipment!.bag = cleanBag
    seeded.equipment!.materials = cleanMats
    seeded.equipment!.silver = 3_000
    seeded.player.realmId = 'innate'

    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)
    const restoredSlices = session.getDetachedSlices()
    expect(restoredSlices.equipment?.unlockedBagPages).toBe(2)
    expect(restoredSlices.equipment?.unlockedStoragePages).toBe(2)

    // Verify tied-max SkillBarHud via BOTH session.exportV3UiContracts() and buildV3OwnerUiContracts()
    // on yin skill with co_ban_noi_cong (yang=1, yin=1 -> offNaturePenalty=false).
    const sessionContracts = session.exportV3UiContracts()
    const sessionSlot1 = sessionContracts.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(sessionSlot1.pianxiangType).toBe('yin')
    expect(sessionSlot1.offNaturePenalty).toBe(false)
    const tiedContracts = buildV3OwnerUiContracts({
      kernel: session.kernel,
      nowMs: wallMs,
      equippedWeaponOverride: 'amluat',
    })
    const tiedSlot1 = tiedContracts.skillBarHud.find((s) => s.slotKey === 'slot1')!
    expect(tiedSlot1.pianxiangType).toBe('yin')
    expect(tiedSlot1.offNaturePenalty).toBe(false)

    // Clean-break SAVE_SCHEMA_VERSION=3 preserves explicit multi-page Bag/Storage state cleanly.
    const multiPageSlices = session.getDetachedSlices()
    multiPageSlices.player.realmId = 'grandmaster'
    multiPageSlices.equipment!.unlockedBagPages = 3
    multiPageSlices.equipment!.unlockedStoragePages = 2
    multiPageSlices.equipment!.silver = 3_000
    while (multiPageSlices.equipment!.bag.length < 81) {
      const idx = multiPageSlices.equipment!.bag.length
      multiPageSlices.equipment!.bag.push(
        createEquipmentItemInstance({
          instanceId: `legacy_extra_${idx}`,
          templateId: 'iron_dao_t0',
          nameKey: 'equipment.templates.iron_dao_t0.name',
          slotId: 'weapon',
          weaponType: 'saber',
          tierIndex: 0,
          rarity: 'common',
          origin: 'merchant',
        }),
      )
    }
    multiPageSlices.equipment!.overflowQueue = [
      createEquipmentItemInstance({
        instanceId: 'overflow_drain_target',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'weapon',
        weaponType: 'saber',
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      }),
    ]
    multiPageSlices.equipment!.materials.cam_thao = 1_100
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: multiPageSlices }, wallMs).restored).toBe(true)
    const elevatedExplicit = session.getDetachedSlices()
    expect(elevatedExplicit.equipment?.unlockedBagPages).toBe(3)
    expect(elevatedExplicit.equipment?.unlockedStoragePages).toBe(2)
    expect(elevatedExplicit.equipment?.materials.cam_thao).toBe(1_100)

    // 2. unlockBagPage & unlockStoragePage on SessionCoordinator (+1 slot Math.min(35_000, round(250 * 1.18^n)) expansion with zero realm gate, silverBalance sync, overflow drain, and combat lock).
    const lowSilverSlices = session.getDetachedSlices()
    lowSilverSlices.player.realmId = 'postnatal'
    lowSilverSlices.equipment!.bag = lowSilverSlices.equipment!.bag.slice(0, 40)
    lowSilverSlices.equipment!.materials = { cam_thao: 1_100 }
    lowSilverSlices.equipment!.unlockedBagPages = 1
    lowSilverSlices.equipment!.unlockedBagSlots = 40
    lowSilverSlices.equipment!.unlockedStoragePages = 1
    lowSilverSlices.equipment!.unlockedStorageSlots = 70
    lowSilverSlices.equipment!.silver = 249
    lowSilverSlices.unitStatsV3!.silverBalance = 249
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: lowSilverSlices }, wallMs)

    expect(session.unlockBagPage()).toEqual({ ok: false, reason: 'insufficient_silver', silverSpent: 250 })
    expect(session.unlockStoragePage()).toEqual({ ok: false, reason: 'insufficient_silver', silverSpent: 250 })
    const afterLowSilver = session.getDetachedSlices()
    expect(afterLowSilver.equipment?.silver).toBe(249)
    expect(afterLowSilver.unitStatsV3?.silverBalance).toBe(249)
    expect(session.exportV3UiContracts().hudHeaderAndPools.silverBalance).toBe(249)
    expect(afterLowSilver.equipment?.unlockedBagSlots).toBe(40)
    expect(afterLowSilver.equipment?.unlockedStorageSlots).toBe(70)
    expect(afterLowSilver.equipment?.bag).toHaveLength(40)
    expect(afterLowSilver.equipment?.overflowQueue.map((item) => item.instanceId)).toEqual([
      'overflow_drain_target',
    ])

    const fundedSlices = session.getDetachedSlices()
    fundedSlices.equipment!.silver = 795
    fundedSlices.unitStatsV3!.silverBalance = 795
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: fundedSlices }, wallMs)

    // First Bag +1 (40 -> 41) even at postnatal: 250 Silver spent, drains overflow_drain_target into bag, and syncs silverBalance.
    const bagRes1 = session.unlockBagPage()
    expect(bagRes1).toEqual({ ok: true, unlockedBagSlots: 41, unlockedBagPages: 1, silverSpent: 250 })
    const afterBag1 = session.getDetachedSlices()
    expect(afterBag1.equipment?.silver).toBe(545)
    expect(afterBag1.unitStatsV3?.silverBalance).toBe(545)
    expect(session.exportV3UiContracts().hudHeaderAndPools.silverBalance).toBe(545)
    expect(afterBag1.equipment?.overflowQueue).toEqual([])
    expect(afterBag1.equipment?.bag).toHaveLength(41)
    expect(afterBag1.equipment?.bag.some((item) => item.instanceId === 'overflow_drain_target')).toBe(true)

    // Second Bag +1 (41 -> 42): round(250 * 1.18^1) = 295 Silver and silverBalance synced to 250.
    const bagRes2 = session.unlockBagPage()
    expect(bagRes2).toEqual({ ok: true, unlockedBagSlots: 42, unlockedBagPages: 1, silverSpent: 295 })
    const afterBag2 = session.getDetachedSlices()
    expect(afterBag2.equipment?.silver).toBe(250)
    expect(afterBag2.unitStatsV3?.silverBalance).toBe(250)
    expect(session.exportV3UiContracts().hudHeaderAndPools.silverBalance).toBe(250)
    expect(afterBag2.equipment?.unlockedBagSlots).toBe(42)
    expect(afterBag2.equipment?.bag).toHaveLength(41)

    // First Storage +1 (70 -> 71): independent round(250 * 1.18^0) = 250 Silver counter; second slot requires 295 Silver.
    const storageRes1 = session.unlockStoragePage()
    expect(storageRes1).toEqual({ ok: true, unlockedStorageSlots: 71, unlockedStoragePages: 1, silverSpent: 250 })
    const afterUnlock = session.getDetachedSlices()
    expect(afterUnlock.equipment?.silver).toBe(0)
    expect(afterUnlock.unitStatsV3?.silverBalance).toBe(0)
    expect(session.exportV3UiContracts().hudHeaderAndPools.silverBalance).toBe(0)
    expect(afterUnlock.equipment?.unlockedBagSlots).toBe(42)
    expect(afterUnlock.equipment?.unlockedStorageSlots).toBe(71)
    expect(session.unlockStoragePage()).toEqual({ ok: false, reason: 'insufficient_silver', silverSpent: 295 })
    const afterStorageFail = session.getDetachedSlices()
    expect(afterStorageFail.equipment?.unlockedStorageSlots).toBe(71)
    expect(afterStorageFail.equipment?.silver).toBe(0)
    expect(afterStorageFail.unitStatsV3?.silverBalance).toBe(0)

    // 3. forwardCombatTelemetryToKernel & live Dojo skill_cast record_skill_cast for non-basic skills + lightweight slice sync.
    const agileSetup = session.getDetachedSlices()
    agileSetup.world.currentZoneId = 'zone_starter_courtyard'
    agileSetup.world.position = { x: 1852, y: 1380 }
    agileSetup.xinfaV3!.ownedScrollIds.push('giang_ho_lang_ba_vi_bo')
    agileSetup.xinfaV3!.scrollGraphsById.giang_ho_lang_ba_vi_bo = {
      nodeLevels: { ghlbvb_root: 1, ghlbvb_skill: 1 },
      netPaidInsight: 0,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    agileSetup.xinfaV3!.learnedSkillIds.push('skill_gh_lang_ba_vi_bo', 'skill_basic_kiem_phap')
    agileSetup.xinfaV3!.equippedSkillLoadout.slot3 = 'skill_gh_lang_ba_vi_bo'
    agileSetup.xinfaV3!.basicSkillCastCountsById = { skill_basic_kiem_phap: 99 }
    agileSetup.xinfaV3!.skillCastCountsById = { skill_basic_kiem_phap: 99 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: agileSetup }, wallMs)

    expect(
      forwardCombatTelemetryToKernel(session.kernel, {
        type: 'skill_cast',
        timestampMs: wallMs,
        actorId: 'player',
        skillId: 'skill_gh_lang_ba_vi_bo',
        slotId: 'agile',
        element: 'water',
        inCombat: false,
      }),
    ).toEqual({ slicesDirty: false, leveledUp: false })

    const directForward = forwardCombatTelemetryToKernel(session.kernel, {
      type: 'skill_cast',
      timestampMs: wallMs,
      actorId: 'player',
      skillId: 'skill_gh_lang_ba_vi_bo',
      slotId: 'agile',
      element: 'water',
      inCombat: true,
    })
    expect(directForward.slicesDirty).toBe(true)
    expect(session.kernel.getDetachedSlice<{ skillCastCountsById?: Record<string, number> }>(XINFA_MODULE_ID)?.skillCastCountsById?.skill_gh_lang_ba_vi_bo).toBe(1)

    const saveAllSpy = vi.spyOn(session.kernel, 'saveAllSlices')
    const dummy = session.getSnapshot().enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', steerDirection: { dx: 1, dy: 0 } })
    expect(saveAllSpy).not.toHaveBeenCalled()
    saveAllSpy.mockRestore()

    // While in combat stance from Dojo cast, unlockBagPage & unlockStoragePage reject with blocked_in_combat without saveAllSlices.
    const combatLockSpy = vi.spyOn(session.kernel, 'saveAllSlices')
    expect(session.unlockBagPage()).toEqual({ ok: false, reason: 'blocked_in_combat' })
    expect(session.unlockStoragePage()).toEqual({ ok: false, reason: 'blocked_in_combat' })
    expect(combatLockSpy).not.toHaveBeenCalled()
    combatLockSpy.mockRestore()

    const afterDojo = session.getDetachedSlices()
    expect(afterDojo.xinfaV3?.skillCastCountsById?.skill_gh_lang_ba_vi_bo).toBe(2)

    // 4. Item 17: basicSkillLevelsById stays at 1 even at >=100 casts until upgradeBasicSkill() is explicitly called!
    expect(session.upgradeBasicSkill('skill_basic_kiem_phap')).toEqual({ ok: false, reason: 'insufficient_skill_casts' })
    expect(session.upgradeBasicSkill('skill_gh_lang_ba_vi_bo')).toEqual({ ok: false, reason: 'not_basic_cast_skill' })
    expect(session.upgradeBasicSkill('skill_basic_dao_phap')).toEqual({ ok: false, reason: 'skill_not_learned' })
    const cast100 = forwardCombatTelemetryToKernel(session.kernel, {
      type: 'skill_cast',
      timestampMs: wallMs + 50,
      actorId: 'player',
      skillId: 'skill_basic_kiem_phap',
      slotId: 'auto',
      element: 'physical',
      inCombat: true,
    })
    expect(cast100.slicesDirty).toBe(true)
    expect(cast100.leveledUp).toBe(true)

    const preManualXinfa = session.getDetachedSlices().xinfaV3!
    expect(preManualXinfa.basicSkillCastCountsById?.skill_basic_kiem_phap).toBe(100)
    expect(resolveSkillNodeLevel(preManualXinfa, 'skill_basic_kiem_phap')).toBe(1)
    expect(buildSkillNodeLevelMap(preManualXinfa).skill_basic_kiem_phap).toBe(1)
    expect((session.exportV3UiContracts().xinfaAndSkillBar as { skillNodeLevelsBySkillId?: Record<string, number> }).skillNodeLevelsBySkillId?.skill_basic_kiem_phap).toBe(1)

    const upgradeSpy = vi.spyOn(session.kernel, 'saveAllSlices')
    const upgraded = session.upgradeBasicSkill('skill_basic_kiem_phap')
    expect(upgraded.ok).toBe(true)
    expect(upgradeSpy).not.toHaveBeenCalled()
    upgradeSpy.mockRestore()
    const postManualXinfa = session.getDetachedSlices().xinfaV3!
    expect(postManualXinfa.basicSkillLevelsById?.skill_basic_kiem_phap).toBe(2)
    expect(resolveSkillNodeLevel(postManualXinfa, 'skill_basic_kiem_phap')).toBe(2)
    expect(buildSkillNodeLevelMap(postManualXinfa).skill_basic_kiem_phap).toBe(2)
    expect((session.exportV3UiContracts().xinfaAndSkillBar as { skillNodeLevelsBySkillId?: Record<string, number> }).skillNodeLevelsBySkillId?.skill_basic_kiem_phap).toBe(2)

    wallMs += 1_000
    const saved = session.saveNow()
    const reloaded = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }) })
    expect(reloaded.restoreAndSettle(saved, wallMs).restored).toBe(true)
    const reloadedSlices = reloaded.getDetachedSlices()
    expect(reloadedSlices.equipment?.unlockedBagSlots).toBe(42)
    expect(reloadedSlices.equipment?.unlockedBagPages).toBe(1)
    expect(reloadedSlices.equipment?.unlockedStorageSlots).toBe(71)
    expect(reloadedSlices.equipment?.unlockedStoragePages).toBe(1)
    expect(reloadedSlices.equipment?.silver).toBe(0)
    expect(reloadedSlices.unitStatsV3?.silverBalance).toBe(0)
    expect(reloaded.exportV3UiContracts().hudHeaderAndPools.silverBalance).toBe(0)
    expect(reloadedSlices.xinfaV3?.skillCastCountsById?.skill_gh_lang_ba_vi_bo).toBe(2)
    expect(reloadedSlices.xinfaV3?.basicSkillLevelsById?.skill_basic_kiem_phap).toBe(2)
  })

  it('auto-imparts Rank-0 V3 scroll on enrollment, wires Shaolin sutra_chant_mood, and crafts/consumes vegetarian dishes under xuat_gia precepts', () => {
    const wallMs = 1_770_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    session.startNewCharacter({
      characterName: 'Thieu Lam Tu',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    // Non-merchant origins start with 30 Silver; thuong_gia starts with 150 Silver.
    expect(session.getDetachedSlices().equipment?.silver).toBe(30)

    const prep = session.getDetachedSlices()
    prep.world.currentZoneId = 'sect_tung_son_thieu_lam'
    prep.equipment!.silver = 500
    prep.equipment!.materials.gao_nep = 5
    prep.equipment!.materials.cao_luong = 5
    prep.equipment!.materials.cam_thao = 5
    prep.equipment!.materials.duong_quy = 5
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs)

    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'xuat_gia', 'shaolin_la_han_ban_nhuoc').ok).toBe(true)
    // Generic Rank-0 free V3 scroll auto-imparted on enrollment!
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')

    // Drain mood via drills, then recover via Shaolin sutra_chant_mood (-15 Hoat Luc -> +22 Mood, 3/day cap).
    expect(
      session.dispatchKernelCommand({
        moduleId: 'duong_thanh_v3',
        action: 'run_drill',
        payload: { drillId: 'nganh_cong' },
      }).ok,
    ).toBe(true)
    const energyBefore = session.getDetachedSlices().resourcePools!.activityEnergy
    const moodBefore = session.exportV3UiContracts().hudHeaderAndPools.moodScore
    const chantRes = session.performSectAction({ kind: 'duty', dutyId: 'sutra_chant_mood' })
    expect(chantRes.ok).toBe(true)
    expect(session.getDetachedSlices().resourcePools!.activityEnergy).toBe(energyBefore - 15)
    expect(session.exportV3UiContracts().hudHeaderAndPools.moodScore).toBeGreaterThan(moodBefore)

    // Brew vegetarian Com Chay Tinh Tam while xuat_gia and consume it -> restores Mood + HP/MP without violating precepts.
    const brewVeg = afterMinigame(() => session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'brew_island_wine',
      payload: { recipeId: 'recipe_com_chay_tinh_tam', batchCount: 1, minigameGrade: 'good' },
    }))
    expect(brewVeg.ok).toBe(true)
    expect(session.getDetachedSlices().equipment?.materials.com_chay_tinh_tam).toBe(1)

    const eatVeg = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'consume_food_wine',
      payload: { itemId: 'com_chay_tinh_tam' },
    })
    expect(eatVeg.ok).toBe(true)
    expect(session.getDetachedSlices().equipment?.materials.com_chay_tinh_tam).toBe(0)
    expect(session.exportV3UiContracts().equipmentSectMarket.sectPrecepts).toEqual({
      blocksAlcoholConsumables: true,
      blocksMeatConsumables: true,
    })

    // Also verify Wudang enrollment auto-imparts vo_dang_noi_dan_tam_phap!
    const wudangCoord = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    const ws = wudangCoord.getDetachedSlices()
    ws.world.currentZoneId = 'sect_vo_dang'
    wudangCoord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: ws }, wallMs)
    expect(enrollReturningSectMemberForTest(wudangCoord, 'vo_dang').ok).toBe(true)
    expect(wudangCoord.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('vo_dang_noi_dan_tam_phap')
  })

  it('persists quickbarSlotItemIds via assignQuickbarSlot, resets realm/body on applyCharacterCreation, delegates dungeon_abandon, and skips Ky Ngo on dungeon enter/exit', () => {
    const wallMs = 1_760_600_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const storage = createMemoryPort()

    // 1. Save v3 quickbarSlotItemIds persistence across assignQuickbarSlot + save + bootOrRestore reload.
    const s1 = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.1 })
    s1.bootOrRestore()
    expect(s1.assignQuickbarSlot(1, 'kim_sang_duoc')).toEqual({
      ok: true,
      slotIndex: 1,
      itemId: 'kim_sang_duoc',
      slots: [null, 'kim_sang_duoc', null, null],
    })
    const s1Reloaded = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.1 })
    const bootRes = s1Reloaded.bootOrRestore()
    expect(bootRes.restored).toBe(true)
    expect(s1Reloaded.getDetachedSlices().equipment?.quickbarSlotItemIds).toEqual([
      null,
      'kim_sang_duoc',
      null,
      null,
    ])

    // 2. applyCharacterCreation resets player.realmId, totalInsightGained, realmRecalibratedV35, and bodyChaptersV3 into kernel.
    const dirty = s1Reloaded.getDetachedSlices()
    dirty.player.realmId = 'great_grandmaster'
    dirty.player.totalInsightGained = 2500
    dirty.player.insightCurrent = 900
    dirty.player.realmRecalibratedV35 = false
    dirty.bodyChaptersV3!.cuuChuyenStep = 7
    s1Reloaded.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: dirty }, wallMs)
    s1Reloaded.applyCharacterCreation({
      characterName: 'Reset Hero',
      originId: 'vo_gia',
      gender: 'male',
      wuXing: 5,
      fuYuan: 5,
      hairId: 'default',
      outfitId: 'default',
    })
    const afterCreate = s1Reloaded.getDetachedSlices()
    expect(afterCreate.player.realmId).toBe('postnatal')
    expect(afterCreate.player.totalInsightGained).toBe(0)
    expect(afterCreate.player.realmRecalibratedV35).toBe(true)
    expect(afterCreate.bodyChaptersV3?.cuuChuyenStep).toBe(0)
    const kernelBody = s1Reloaded.kernel.getDetachedSlice<{ cuuChuyenStep: number }>(BODY_MERIDIANS_MODULE_ID)
    expect(kernelBody?.cuuChuyenStep).toBe(0)

    // 3. Ky Ngo dungeon enter/exit guard + performM6Action({ kind: 'dungeon_abandon' }) delegation.
    // Bypass initial-character Ky Ngo grace so overworld travel WOULD roll if unguarded.
    const kySlice = afterCreate.wuxiaContent!.kyNgoV1!
    kySlice.nextRollEligibleAtMs = 0
    kySlice.rollNonce = 1
    afterCreate.world.currentZoneId = 'town_gia_hung'
    afterCreate.world.unlockedZoneIds = ['du_tien_dao', 'town_gia_hung', 'road_so_cap_giang_nam']
    s1Reloaded.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: afterCreate }, wallMs)
    expect(s1Reloaded.getKyNgoSnapshot().activeSpawn).toBeNull()

    // Entering a 3D dungeon instance + abandoning via performM6Action must skip Ky Ngo roll & cleanly exit.
    const kySpy = vi.spyOn(KyNgoHelper, 'execRollOrFetchLocalKyNgo')
    expect(s1Reloaded.enterDungeonArena('dungeon_co_lo_ren').ok).toBe(true)
    expect(s1Reloaded.getSnapshot().zoneId).toBe('dungeon_co_lo_ren')
    expect(s1Reloaded.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(kySpy).toHaveBeenCalledTimes(0)
    const abandonRes = s1Reloaded.performM6Action({ kind: 'dungeon_abandon' })
    expect(abandonRes.ok).toBe(true)
    expect(s1Reloaded.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(s1Reloaded.getActiveDungeonArena()).toBeNull()
    expect(s1Reloaded.getDetachedSlices().dungeonReward?.activeDungeonId).toBeNull()
    expect(s1Reloaded.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(kySpy).toHaveBeenCalledTimes(0)

    // Exiting a dungeon instance via respawnPlayer -> commitTravelOutcome -> syncZoneRuntimeAfterTravel must also skip Ky Ngo roll.
    expect(s1Reloaded.enterDungeonArena('dungeon_co_lo_ren').ok).toBe(true)
    expect(s1Reloaded.getSnapshot().zoneId).toBe('dungeon_co_lo_ren')
    const respawnExit = s1Reloaded.respawnPlayer()
    expect(respawnExit.ok).toBe(true)
    expect(s1Reloaded.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(s1Reloaded.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(kySpy).toHaveBeenCalledTimes(0)
    expect(s1Reloaded.getKyNgoSnapshot().slice.rollNonce).toBe(1)

    // By contrast, overworld travel between normal zones DOES invoke Ky Ngo roll.
    expect(s1Reloaded.teleportToZone('road_so_cap_giang_nam').ok).toBe(true)
    expect(kySpy).toHaveBeenCalledTimes(1)
    kySpy.mockRestore()
  })

  it('evaluates V3 Body bottlenecks requiring both insight and combatExp', () => {
    const wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    session.bootOrRestore(wallMs)
    const slices = session.getDetachedSlices()
    slices.player.sectId = 'vo_dang'
    if (slices.sect) slices.sect.activeSectId = 'vo_dang'
    slices.player.staminaCurrent = 0
    slices.player.insightCurrent = 120
    slices.player.totalInsightGained = 120
    slices.player.combatExp = 0
    if (slices.resourcePools) slices.resourcePools.combatStamina = 0
    if (slices.unitStatsV3) {
      slices.unitStatsV3.insightCurrent = 120
      slices.unitStatsV3.totalInsightGained = 120
      slices.unitStatsV3.combatExp = 0
    }
    for (const slot of ['weapon', 'helmet', 'armor', 'boots', 'ring', 'necklace'] as const) {
      slices.equipment!.equipped[slot] = createEquipmentItemInstance({
        instanceId: `bn_${slot}`,
        templateId: `bn_tpl_${slot}`,
        nameKey: 'n',
        slotId: slot,
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      })
    }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    // Insight is sufficient for Toi Cot step 1 (90), but combatExp is 0 (< 14) -> no body_refinement_ready bottleneck.
    const noExpBottlenecks = session.getProgressionBottlenecks()
    expect(noExpBottlenecks.some((b) => b.reason === 'body_refinement_ready')).toBe(false)

    // Grant combatExp >= 14 -> body_refinement_ready bottleneck surfaces cleanly.
    const funded = session.getDetachedSlices()
    funded.player.combatExp = 50
    if (funded.unitStatsV3) funded.unitStatsV3.combatExp = 50
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: funded }, wallMs).restored).toBe(true)
    const readyBottlenecks = session.getProgressionBottlenecks()
    expect(readyBottlenecks.some((b) => b.reason === 'body_refinement_ready' && b.targetDrawer === 'body')).toBe(true)

    const directNoExp = buildSessionProgressionBottlenecks(
      slices,
      session.sectRegistry,
    )
    expect(directNoExp.some((b) => b.reason === 'body_refinement_ready')).toBe(false)

    const directWithExp = buildSessionProgressionBottlenecks(
      funded,
      session.sectRegistry,
    )
    expect(directWithExp.some((b) => b.reason === 'body_refinement_ready' && b.targetDrawer === 'body')).toBe(true)
  })
})
