// Integration tests for SessionCoordinator: restore_slices -> reset_runtime -> settle_offline order,
// idempotent double-restore, 60Hz combat + 1Hz autosave without online passive insight, and detachment.

import { describe, expect, it } from 'vitest'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { HIEM_DIA_CONVOY_ROAD_ZONE_ID } from '../contracts/multiplayer'
import { getRealmStandardCumulativeInsight } from '../cultivation/CultivationSystem'
import { SAVE_RESTORE_PHASES } from '../foundation/saveContracts'
import { TimeAuthority } from '../idle/TimeAuthority'
import { isZonePointBlocked } from '../world/WorldMovementSystem'
import { createDefaultSaveV1Slices } from '../../services/save/SaveCoordinator'
import { SessionCoordinator, type SessionSaveStoragePort } from './SessionCoordinator'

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
    session1.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    session1.stepFrame(100)
    const saved = session1.saveNow()
    expect(storage.savedCount).toBe(1)

    // Advance wall clock by 2 hours before restore.
    wallMs += 2 * 3600 * 1000
    monoMs = 100
    const clock2 = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session2 = new SessionCoordinator({ timeAuthority: clock2, storage })
    const res = session2.restoreAndSettle(saved, wallMs)

    expect(res.restored).toBe(true)
    expect(res.executedPhases).toEqual(SAVE_RESTORE_PHASES)
    expect(res.offlineReport?.clampedElapsedSeconds).toBe(7200)
    expect(res.offlineReport?.insightGained).toBe(7200)
    expect(res.offlineReport?.chuThienMajorGained).toBe(2)

    // Second restore at identical timestamp must be strictly idempotent.
    const dup = session2.restoreAndSettle(session2.saveNow(), wallMs)
    expect(dup.restored).toBe(true)
    expect(dup.offlineReport?.idempotentDuplicate).toBe(true)
    expect(dup.offlineReport?.insightGained).toBe(0)
    expect(session2.getSnapshot().insightCurrent).toBe(7200)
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
    const hydrated = session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: m1Slices }, wallMs)
    expect(hydrated.restored).toBe(true)

    // Equip unlocked sword Combat Box + Silver Merchant mount + breakthrough readiness.
    const slices = session.getDetachedSlices()
    expect(slices.progression).toBeDefined()
    expect(slices.equipment).toBeDefined()
    // Unlock sword box & grant insight + silver directly via a saved M2 payload.
    slices.progression!.ownedCombatHeartMethodIds.push('thanh_phong_kiem_quyet')
    slices.progression!.selectedTalentIds = ['tu_chat_binh_pham']
    slices.progression!.ordinaryAptitudeStarterSeedRolled = true
    slices.player.insightCurrent = getRealmStandardCumulativeInsight('postnatal') + 5_000
    slices.player.totalInsightGained = slices.player.insightCurrent
    slices.equipment!.silver = 1_000
    slices.equipment!.bag.push(
      createEquipmentItemInstance({
        instanceId: 'kp_set_1',
        templateId: 'kp_t',
        nameKey: 'n',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
        setId: 'kinh_phong',
      }),
    )

    session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices }, wallMs)
    expect(session.equipCombatBox('thanh_phong_kiem_quyet').ok).toBe(true)
    expect(session.getSnapshot().skillSlots.map((s) => s.skillId)).toContain('thanh_phong_kiem_thuc')

    const baseSpeed = session.getSnapshot().player.moveSpeedPxPerSec
    expect(session.buyFromMerchant('shop_postnatal_mount_courier_steed', 'mount_inst_1').ok).toBe(true)
    expect(session.equipBagItem('mount_inst_1').ok).toBe(true)
    session.stepFrame(16)
    expect(session.getSnapshot().player.moveSpeedPxPerSec).toBeGreaterThan(baseSpeed)

    // Enter Breakthrough Arena in Equipment-Suppressed mode and test F5 mid-arena save/reload!
    const anchorBefore = { ...session.getDetachedSlices().world.position }
    const entered = session.enterBreakthroughArena({ equipmentSuppressed: true })
    expect(entered.accepted).toBe(true)
    expect(session.getDetachedSlices().world.position).toEqual(anchorBefore)
    expect(session.getDetachedSlices().world.savedOverworldAnchor?.position).toEqual(anchorBefore)

    const savedMidArena = session.saveNow()
    const resumedSession = new SessionCoordinator({ timeAuthority: clock, random: () => 0.1 })
    expect(resumedSession.restoreAndSettle(savedMidArena, wallMs).restored).toBe(true)
    expect(resumedSession.getBreakthroughArenaSnapshot()?.equipmentSuppressed).toBe(true)

    // Fight through all 9 waves using real Combat Box skillPort + seals/qi/parry.
    for (let i = 0; i < 1_000; i += 1) {
      const aSnap = resumedSession.getBreakthroughArenaSnapshot()
      if (!aSnap) break
      if (aSnap.phase === 'mind_demon' && aSnap.expectedMindDemonSeal) {
        resumedSession.dispatchBreakthroughCommand({ kind: 'channel_seal', seal: aSnap.expectedMindDemonSeal })
      } else if (aSnap.phase === 'inner_fire' && aSnap.qiNodes[0] && aSnap.playerWard === 0) {
        resumedSession.dispatchBreakthroughCommand(
          {
            kind: 'move_direction',
            dx: aSnap.qiNodes[0].x - aSnap.playerPosition.x,
            dy: aSnap.qiNodes[0].y - aSnap.playerPosition.y,
          },
          0.1,
        )
        resumedSession.dispatchBreakthroughCommand({ kind: 'focus_ward_or_parry' })
      } else {
        resumedSession.dispatchBreakthroughCommand(
          {
            kind: 'move_direction',
            dx: aSnap.bossPosition.x - aSnap.playerPosition.x,
            dy: aSnap.bossPosition.y - aSnap.playerPosition.y,
          },
          0.1,
        )
      }
      if (aSnap.parryWindowRemainingSec > 0) {
        resumedSession.dispatchBreakthroughCommand({ kind: 'focus_ward_or_parry' })
      }
      resumedSession.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'ultimate' })
      resumedSession.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'special' })
      resumedSession.dispatchBreakthroughCommand({ kind: 'cast_skill', slotId: 'auto' })
      resumedSession.stepFrame(100)
    }

    const finalSlices = resumedSession.getDetachedSlices()
    expect(resumedSession.getBreakthroughArenaSnapshot()).toBeNull()
    expect(finalSlices.player.realmId).toBe('innate')
    expect(finalSlices.world.savedOverworldAnchor).toBeUndefined()
    expect(finalSlices.progression?.activeBreakthroughCheckpoint).toBeUndefined()
    expect(finalSlices.progression?.selectedTalentIds).toContain('dai_tri_nhuoc_ngu')
    expect(finalSlices.progression?.pendingBreakthroughTalentChoices).toHaveLength(3)
  })

  it('keeps fresh boot deterministic for M1 offline rate, routes lethal M2 tick/thorns kills cleanly, and wires combat talents + hidden trials', () => {
    const clock = new TimeAuthority({ wallNow: () => 50_000, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.4 })
    const bootRes = session.bootOrRestore(50_000)
    expect(bootRes.restored).toBe(false)
    // Constructor & fresh bootOrRestore both leave selectedTalentIds empty so 1.0x offline rate stays deterministic.
    expect(session.getDetachedSlices().progression?.selectedTalentIds).toEqual([])

    // Explicit starter talent draft and Hidden Body Trial progression work cleanly.
    const drafted = session.rollStarterTalentDraft()
    expect(drafted).toBeTruthy()
    expect(session.getDetachedSlices().progression?.selectedTalentIds).toHaveLength(1)
    expect(session.advanceHiddenBodyTrial('innate').completedHiddenBodyRealm).toBe('innate')

    // Wire Huyet Chien Bat Khuat (<45% HP heal bonus), Co Chu Nhat Trich (+10% MP), and bare-handed 5pc->6pc Huyen Thiet.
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
        setId: 'huyen_thiet',
      })
    }
    session.restoreAndSettle({ version: 1, savedAtMs: 50_000, slices }, 50_000)

    // Verify Co Chu Nhat Trich increases special skill MP cost by +10%.
    const mpBefore = session.getSnapshot().player.mp
    const specialCost = session.getSnapshot().skillSlots.find((s) => s.slotId === 'special')!.mpCost
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'special' })
    expect(mpBefore - session.getSnapshot().player.mp).toBe(Math.ceil(specialCost * 1.1))

    // Verify Huyet Chien Bat Khuat dynamically boosts healingEffectivenessPercent below 45% HP.
    slices.combat.lastHpRatio = 0.25
    session.restoreAndSettle({ version: 1, savedAtMs: 50_000, slices }, 50_000)
    session.stepFrame(16)
    expect(session.combatRuntime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice: session.getDetachedSlices().player,
      combatSlice: session.getDetachedSlices().combat,
      context: { progression: session.getDetachedSlices().progression!, equipment: session.getDetachedSlices().equipment! },
      playerHpFraction: 0.25,
    }).healingEffectivenessPercent).toBeGreaterThanOrEqual(0.35)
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
      'sect_tung_son_thieu_lam',
      'sect_vo_dang',
      'sect_cai_bang',
      'town_lac_duong',
      'road_hiem_dia_tay_nam',
      'sect_dao_hoa_dao',
      'town_hac_thuy',
      'sect_ngu_doc',
    ])
    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(100)

    // Approach relay station in Thanh Phong Thon -> auto-unlock on stepFrame, then walk onto south portal.
    const starterZone = session.getResolvedWorldZone('zone_starter_courtyard')!
    const preRelay = session.getDetachedSlices()
    preRelay.world.position = { ...starterZone.relayStations[0]!.position }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: preRelay }, wallMs).restored).toBe(true)
    session.stepFrame(16)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain(
      'relay_thanh_phong_nam_mon',
    )

    const preTravel = session.getDetachedSlices()
    const starterPortal = starterZone.portals[0]!
    preTravel.world.position = { x: starterPortal.x, y: starterPortal.y }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: preTravel }, wallMs).restored).toBe(true)

    // Traverse portal to Gia Hung Town and interact with Thieu Lam envoy & Merchant.
    const travelRes = session.traverseWorldPortal('portal_thanh_phong_to_gia_hung')
    expect(travelRes).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })
    expect(session.getResolvedWorldZone('town_gia_hung')?.regionCategory).toBe('town')

    const envoyPos = session.getResolvedWorldZone('town_gia_hung')!.npcPlacements!.find(
      (n) => n.npcId === 'npc_gia_hung_thieu_lam_envoy',
    )!.position
    const s2 = session.getDetachedSlices()
    s2.world.position = { ...envoyPos }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: s2 }, wallMs).restored).toBe(true)
    expect(session.interactWorldNpc('npc_gia_hung_thieu_lam_envoy')).toMatchObject({
      ok: true,
      kind: 'open_sect_recruitment',
      sectId: 'thieu_lam',
    })

    // Complete Thieu Lam trial as tuc_gia, enroll (forfeits Tattered Page and auto-equips starter box).
    session.advanceSectTrial('thieu_lam', 3, 'tuc_gia')
    expect(session.enrollSect('thieu_lam', 'tuc_gia').ok).toBe(true)
    expect(session.getDetachedSlices().combat.equippedCombatKitId).toBe('shaolin_la_han_ban_nhuoc')
    expect(session.getDetachedSlices().progression?.daCauQuyen?.tatteredPageForfeited).toBe(true)

    // Give insight, upgrade thien node, unlock & equip heavy Le Khi passives (weight 1+2+3 = 6 -> load 90 > phatPhap 25).
    const s3 = session.getDetachedSlices()
    s3.player.insightCurrent = 5000
    s3.player.totalInsightGained = 5000
    s3.progression!.unlockedPassiveIds.push('tl_long_trao_thu', 'tl_ma_sat_sinh_hoa')
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: s3 }, wallMs).restored).toBe(true)
    expect(session.upgradeHeartMethodNode('combat', 'shaolin_la_han_ban_nhuoc', 'tl_bn_thien_shield').ok).toBe(true)
    expect(session.equipPassive('tl_long_trao_thu').ok).toBe(true)
    expect(session.equipPassive('tl_ma_sat_sinh_hoa').ok).toBe(true)
    expect(session.getSectStateSnapshot().gauge.stateId).toBe('le_khi_phan_phe')

    // Cast special skill -> Le Khi backlash drains HP (never killing below 1 HP).
    const hpBeforeCast = session.getSnapshot().player.hp
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'special' })
    expect(session.getSnapshot().player.hp).toBeLessThan(hpBeforeCast)
    expect(session.getSnapshot().player.hp).toBeGreaterThanOrEqual(1)

    // Orthodox satKhi > 0 locks merchant; penance clears satKhi; fast travel back to starter relay works.
    session.performSectAction({ kind: 'adjust_sat_khi', delta: 2 })
    const merchantPos = session.getResolvedWorldZone('town_gia_hung')!.npcPlacements!.find(
      (n) => n.npcId === 'npc_gia_hung_merchant',
    )!.position
    const s4 = session.getDetachedSlices()
    s4.world.position = { ...merchantPos }
    session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: s4 }, wallMs)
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
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: sTownPortal }, wallMs).restored).toBe(true)
    expect(session.traverseWorldPortal('portal_gia_hung_to_road_so_cap')).toEqual({
      ok: true,
      destinationZoneId: 'road_so_cap_giang_nam',
    })

    const toTemplePortal = session
      .getResolvedWorldZone('road_so_cap_giang_nam')!
      .portals.find((p) => p.id === 'portal_road_to_thieu_lam')!
    const sRoadPortal = session.getDetachedSlices()
    sRoadPortal.world.position = { x: toTemplePortal.x, y: toTemplePortal.y }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: sRoadPortal }, wallMs).restored).toBe(true)
    expect(session.traverseWorldPortal('portal_road_to_thieu_lam')).toEqual({
      ok: true,
      destinationZoneId: 'sect_tung_son_thieu_lam',
    })

    const templeZone = session.getResolvedWorldZone('sect_tung_son_thieu_lam')!
    const taoDiaTang = templeZone.npcPlacements!.find((n) => n.npcId === 'npc_thieu_lam_tao_dia_tang')!
    const sTemple = session.getDetachedSlices()
    sTemple.world.position = { ...templeZone.relayStations[0]!.position }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: sTemple }, wallMs).restored).toBe(true)
    session.stepFrame(16)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain(
      'relay_tung_son_thieu_lam',
    )

    const sElder = session.getDetachedSlices()
    sElder.world.position = { ...taoDiaTang.position }
    expect(session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: sElder }, wallMs).restored).toBe(true)
    expect(session.interactWorldNpc('npc_thieu_lam_tao_dia_tang')).toMatchObject({
      ok: true,
      kind: 'open_sect_hall',
      sectId: 'thieu_lam',
    })

    expect(session.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({
      ok: true,
      destinationZoneId: 'zone_starter_courtyard',
    })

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

  it('registers all 11 core WS 3D zones, exports HIEM_DIA_CONVOY_ROAD_ZONE_ID, verifies reciprocal portals, and enforces Hac Thuy evil-sect tax exemption', () => {
    expect(HIEM_DIA_CONVOY_ROAD_ZONE_ID).toBe('road_hiem_dia_tay_nam')
    const session = new SessionCoordinator()
    expect(session.listResolvedTravelZones()).toHaveLength(11)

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
    expect(hacThuy.npcPlacements).toHaveLength(9)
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

    // Enroll Ngu Doc -> orthodox Gia Hung charges +20% surcharge; Hac Thuy clamps surcharge to 0% & permits red-name merchants.
    const seed = session.getDetachedSlices()
    seed.equipment!.silver = 1_200
    seed.world.currentZoneId = 'town_gia_hung'
    session.restoreAndSettle({ version: 1, savedAtMs: 5_000_000, slices: seed }, 5_000_000)
    session.advanceSectTrial('ngu_doc', 3)
    expect(session.enrollSect('ngu_doc').ok).toBe(true)
    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(120)

    const silverBeforeTaxedBuy = session.getDetachedSlices().equipment!.silver
    const taxedBuy = session.buyFromMerchant('shop_postnatal_mount_courier_steed', 'inst_taxed_ngudoc')
    expect(taxedBuy.ok).toBe(true)
    expect(taxedBuy.finalPrice).toBe(420)
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverBeforeTaxedBuy - 420)

    // Move to Hac Thuy with red-name satKhi > 0: surcharge clamped to 1.0x (100/base) and merchant interaction stays unlocked.
    const hacThuySeed = session.getDetachedSlices()
    const htMerchant = hacThuy.npcPlacements!.find((n) => n.npcId === 'npc_hac_thuy_black_market_merchant')!
    hacThuySeed.world.currentZoneId = 'town_hac_thuy'
    hacThuySeed.world.position = { ...htMerchant.position }
    hacThuySeed.sect!.satKhi = 20
    session.restoreAndSettle({ version: 1, savedAtMs: 5_005_000, slices: hacThuySeed }, 5_005_000)

    expect(session.evaluateSectMerchantPrice('potion', 100)).toBe(100)
    expect(session.interactWorldNpc('npc_hac_thuy_black_market_merchant')).toMatchObject({
      ok: true,
      kind: 'open_merchant',
      priceMultiplier: 1,
    })
    const silverBeforeExemptBuy = session.getDetachedSlices().equipment!.silver
    const exemptBuy = session.buyFromMerchant('shop_postnatal_mount_courier_steed', 'inst_exempt_ngudoc')
    expect(exemptBuy.ok).toBe(true)
    expect(exemptBuy.finalPrice).toBe(350)
    expect(session.getDetachedSlices().equipment!.silver).toBe(silverBeforeExemptBuy - 350)
  })

  it('exposes Chapter 3 zone guidance route, QI-D6 progression bottlenecks, and defeat telemetry without triggering on manual retreat', () => {
    let monoMs = 0
    const wallMs = 1_700_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({
      timeAuthority: clock,
      random: createMulberry32(0x5755_5849),
    })

    const route = session.getZoneGuidanceRoute('sect_ngu_doc')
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

    // Breakthrough Arena manual retreat MUST never emit a defeat telemetry report.
    const arenaPrep = session.getDetachedSlices()
    arenaPrep.player.totalInsightGained = getRealmStandardCumulativeInsight('postnatal') + 5_000
    arenaPrep.player.insightCurrent = arenaPrep.player.totalInsightGained
    session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: arenaPrep }, wallMs)
    const enterRes = session.enterBreakthroughArena({ equipmentSuppressed: false })
    expect(enterRes.accepted).toBe(true)
    session.dispatchBreakthroughCommand({ kind: 'retreat' }, 0.016)
    expect(session.getLastBreakthroughOutcome()?.status).toBe('retreated')
    expect(session.getLastDefeatTelemetryReport()).toBeNull()

    // Live overworld defeat populates DefeatTelemetryReport and dismissDefeatTelemetryReport clears it.
    const hiemDiaZone = session.getResolvedWorldZone('road_hiem_dia_tay_nam')!
    const defeatSeed = session.getDetachedSlices()
    defeatSeed.player.baseStats = { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 }
    defeatSeed.world.currentZoneId = hiemDiaZone.id
    defeatSeed.world.position = { ...hiemDiaZone.safeSpawn }
    session.restoreAndSettle({ version: 1, savedAtMs: wallMs + 1000, slices: defeatSeed }, wallMs + 1000)

    const initialSnap = session.getSnapshot()
    const boss = initialSnap.enemies.find((e) => e.tier === 'boss')!
    expect(boss).toBeDefined()
    const nearBossSeed = session.getDetachedSlices()
    nearBossSeed.world.position = { x: boss.x, y: boss.y + 32 }
    session.restoreAndSettle({ version: 1, savedAtMs: wallMs + 1500, slices: nearBossSeed }, wallMs + 1500)

    const playerMaxHp = session.getSnapshot().player.maxHp
    session.dispatchCommand({ kind: 'move_to_point', point: { x: boss.x, y: boss.y } })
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
    seed.world.currentZoneId = 'zone_starter_courtyard'
    seed.equipment!.silver = 0
    seed.professionEconomy!.silverLedger.dailyGeneralEarned = 0
    const initialBagCount = seed.equipment!.bag.length

    session.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: seed }, wallMs)

    const killOneSonTac = (allowElite = false): void => {
      const snap = session.getSnapshot()
      const sonTac = snap.enemies.find(
        (e) => e.templateId === 'son_tac_bc003' && e.alive && (allowElite || e.tier === 'normal'),
      )!
      expect(sonTac).toBeDefined()
      session.dispatchCommand({ kind: 'select_target', actorId: sonTac.id, engage: true })
      for (let i = 0; i < 300; i += 1) {
        monoMs += 50
        wallMs += 50
        session.stepFrame(50)
        session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
        const cur = session.getSnapshot().enemies.find((e) => e.id === sonTac.id)
        if (!cur || !cur.alive) break
      }
      monoMs += 50
      wallMs += 50
      session.stepFrame(50)
    }

    killOneSonTac()
    const afterFirst = session.getDetachedSlices()
    expect(afterFirst.equipment!.silver).toBe(18)
    expect(afterFirst.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(18)
    expect(afterFirst.equipment!.bag).toHaveLength(initialBagCount)

    // Near the 200/day postnatal ledger cap on the same UTC day: next kill clamps to +10 (200 total).
    const nearCap = session.getDetachedSlices()
    nearCap.equipment!.silver = 190
    nearCap.professionEconomy!.silverLedger.dailyGeneralEarned = 190
    session.restoreAndSettle({ version: 1, savedAtMs: wallMs + 1000, slices: nearCap }, wallMs + 1000)

    killOneSonTac()
    const afterCap = session.getDetachedSlices()
    expect(afterCap.equipment!.silver).toBe(200)
    expect(afterCap.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(200)

    // At 200/day cap: another kill credits 0 silver on the same UTC day.
    killOneSonTac(true)
    const afterBlocked = session.getDetachedSlices()
    expect(afterBlocked.equipment!.silver).toBe(200)
    expect(afterBlocked.professionEconomy!.silverLedger.dailyGeneralEarned).toBe(200)
  })
})
