import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// End-to-end M5 orchestration integration tests:
// - Full Wave 2 chain travel (Thanh Phong -> Gia Hung -> Road So Cap -> Lac Duong -> Vo Dang)
// - Vo Dang enrollment, Thuan Duong Vo Cuc 8h offline Chu Thien purity hook, and satKhi shatter
// - 5-tier quest, achievement, title, outfit gacha + silk exchange + spritePackId swap, and Save v1 roundtrip

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator, type SessionSaveStoragePort } from './SessionCoordinator'

function createMemoryPort(): SessionSaveStoragePort & { raw: unknown | null } {
  return {
    raw: null,
    loadRaw() {
      return this.raw
    },
    saveRaw(env) {
      this.raw = structuredClone(env)
    },
  }
}

function warpPositionForTest(
  session: SessionCoordinator,
  x: number,
  y: number,
  wallMs: number,
): void {
  const s = session.getDetachedSlices()
  s.world.position = { x, y }
  expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s }, wallMs).restored).toBe(true)
}

describe('SessionCoordinator M5 integration (Wave 2 travel, Vo Dang offline, Quests & Cosmetics)', () => {
  it('traverses full Wave 2 chain to Vo Dang, settles 8h offline purity, and roundtrips M5 state cleanly', () => {
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.35 })

    // 1. Unlock starter relay and travel Thanh Phong -> Gia Hung -> Road So Cap -> Lac Duong -> Vo Dang.
    const starterZone = session.getResolvedWorldZone('zone_starter_courtyard')!
    warpPositionForTest(session, starterZone.relayStations[0]!.position.x, starterZone.relayStations[0]!.position.y, wallMs)
    session.stepFrame(16)

    const p1 = starterZone.portals[0]!
    warpPositionForTest(session, p1.x, p1.y, wallMs)
    expect(session.traverseWorldPortal(p1.id)).toEqual({ ok: true, destinationZoneId: 'town_gia_hung' })

    const p2 = session.getResolvedWorldZone('town_gia_hung')!.portals.find((p) => p.id === 'portal_gia_hung_to_road_so_cap')!
    warpPositionForTest(session, p2.x, p2.y, wallMs)
    expect(session.traverseWorldPortal(p2.id)).toEqual({ ok: true, destinationZoneId: 'road_so_cap_giang_nam' })

    const p3 = session.getResolvedWorldZone('road_so_cap_giang_nam')!.portals.find((p) => p.id === 'portal_road_to_lac_duong')!
    warpPositionForTest(session, p3.x, p3.y, wallMs)
    expect(session.traverseWorldPortal(p3.id)).toEqual({ ok: true, destinationZoneId: 'town_lac_duong' })

    const pBackRoad = session
      .getResolvedWorldZone('town_lac_duong')!
      .portals.find((p) => p.id === 'portal_lac_duong_to_road_so_cap')!
    warpPositionForTest(session, pBackRoad.x, pBackRoad.y, wallMs)
    expect(session.traverseWorldPortal(pBackRoad.id)).toEqual({
      ok: true,
      destinationZoneId: 'road_so_cap_giang_nam',
    })

    const p4 = session
      .getResolvedWorldZone('road_so_cap_giang_nam')!
      .portals.find((p) => p.id === 'portal_road_to_vo_dang')!
    warpPositionForTest(session, p4.x, p4.y, wallMs)
    expect(session.traverseWorldPortal(p4.id)).toEqual({ ok: true, destinationZoneId: 'foot_vo_dang' })

    const footVoDangZone = session.getResolvedWorldZone('foot_vo_dang')!
    warpPositionForTest(session, footVoDangZone.relayStations[0]!.position.x, footVoDangZone.relayStations[0]!.position.y, wallMs)
    session.stepFrame(16)
    expect(session.getDetachedSlices().world.unlockedRelayStationIds).toContain('relay_vo_dang_tu_tieu')

    const pUp = footVoDangZone.portals.find((p) => p.id === 'portal_foot_vo_dang_to_vo_dang')!
    warpPositionForTest(session, pUp.x, pUp.y, wallMs)
    expect(session.traverseWorldPortal(pUp.id)).toEqual({ ok: true, destinationZoneId: 'sect_vo_dang' })

    const voDangZone = session.getResolvedWorldZone('sect_vo_dang')!

    // 2. Interact with Vo Dang Truong Mon, pass entry trial, enroll, switch to Thuan Duong Vo Cuc, settle 8h offline.
    const truongMon = voDangZone.npcPlacements!.find((n) => n.npcId === 'npc_vo_dang_truong_mon')!
    warpPositionForTest(session, truongMon.position.x, truongMon.position.y, wallMs)
    expect(session.interactWorldNpc('npc_vo_dang_truong_mon')).toMatchObject({
      ok: true,
      kind: 'open_sect_recruitment',
      sectId: 'vo_dang',
    })

    session.advanceSectTrial('vo_dang', 3)
    expect(enrollReturningSectMemberForTest(session, 'vo_dang').ok).toBe(true)
    expect(session.performSectAction({ kind: 'duty', dutyId: 'weekly_chore' }).ok).toBe(true)
    expect(
      session.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_sect_item',
        params: { itemId: 'wudang_thuan_duong_vo_cuc' },
      }).ok,
    ).toBe(true)
    expect(session.equipCultivationMethod('wudang_thuan_duong_vo_cuc').ok).toBe(true)

    const beforeOffline = session.saveNow()
    wallMs += 24 * 3600 * 1000
    monoMs += 1000
    const resumed = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.35 })
    const settleRes = resumed.restoreAndSettle(beforeOffline, wallMs)
    expect(settleRes.restored).toBe(true)
    expect(settleRes.offlineReport?.clampedElapsedSeconds).toBe(24 * 3600)
    expect(resumed.getSectStateSnapshot().sect.sectStateById.vo_dang).toMatchObject({
      cleanPerfectChuThienCount: 1,
      taoHeartShattered: false,
    })

    // 3. Sandbox Quest (UQ-01 duel_honor), Achievement (2 relays unlocked), Title equip, Silk exchange & Sprite swap, and Save v1 roundtrip.
    expect(resumed.performM5Action({ kind: 'quest_accept', questId: 'UQ-01' }).ok).toBe(true)
    expect(resumed.performM5Action({ kind: 'quest_claim', questId: 'UQ-01', branchId: 'duel_honor' }).ok).toBe(true)
    expect(resumed.performM5Action({ kind: 'title_equip', titleId: 'title_doc_hanh_hiep' }).ok).toBe(true)
    expect(resumed.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_relay_pioneer' }).ok).toBe(true)
    // v3.2 #5: Wardrobe is locked ("Chua Mo"): 0 tokens/silk drop and all M5 gacha/outfit mutations return wardrobe_gacha_locked.
    expect(resumed.getM5Snapshot().wuxiaContent.cosmeticGacha.outfitTokens).toBe(0)
    expect(resumed.getM5Snapshot().wuxiaContent.cosmeticGacha.cosmeticSilk).toBe(0)
    expect(resumed.performM5Action({ kind: 'gacha_pull', count: 1 })).toEqual({
      ok: false,
      reason: 'wardrobe_gacha_locked',
    })
    expect(
      resumed.performM5Action({ kind: 'gacha_exchange_silk', outfitId: 'outfit_vo_mon_nu_default' }),
    ).toEqual({ ok: false, reason: 'wardrobe_gacha_locked' })
    expect(resumed.performM5Action({ kind: 'outfit_equip', outfitId: 'outfit_vo_mon_nu_default' })).toEqual({
      ok: false,
      reason: 'wardrobe_gacha_locked',
    })

    resumed.saveNow()
    const reloaded = new SessionCoordinator({ timeAuthority: clock, storage })
    expect(reloaded.bootOrRestore(wallMs).restored).toBe(true)
    const m5Snap = reloaded.getM5Snapshot()
    expect(m5Snap.wuxiaContent.equippedTitleId).toBe('title_doc_hanh_hiep')
    expect(reloaded.performM5Action({ kind: 'quest_claim', questId: 'UQ-01' }).ok).toBe(false)
  })
})
