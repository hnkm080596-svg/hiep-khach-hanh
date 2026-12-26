import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { claimSectAutoDuty } from '../sect/sectAutoDutyBoard'
import { createDefaultSectSlice, evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { SessionCoordinator } from './SessionCoordinator'

describe('W33 Xinfa & Sect v3.2 Orchestration Contracts', () => {
  it('decouples enrollSect from Xinfa, exposes impartHeartMethodScroll, and supports rank-0 0-cost starter claim', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()
    const atShaolin = session.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atShaolin }, wallMs).restored).toBe(true)

    const beforeScrolls = [...session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds]
    expect(enrollReturningSectMemberForTest(session, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    const afterEnrollScrolls = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds
    expect(afterEnrollScrolls).toContain('thieu_lam_thien_tong_van_thu')
    expect(afterEnrollScrolls).toEqual([...beforeScrolls, 'thieu_lam_thien_tong_van_thu'])

    // Decoupled impartHeartMethodScroll cleanly dispatches XINFA_MODULE_ID: acquire_scroll.
    expect(session.impartHeartMethodScroll('starter_huyen_nguyen_binh_quyet').ok).toBe(true)
    expect(session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds).toContain(
      'starter_huyen_nguyen_binh_quyet',
    )

    // Auto-imparted rank-0 starter scroll rejects duplicate unlock cleanly with 0 contribution spent.
    expect(session.getSectStateSnapshot().sect.contribution).toBe(0)
    expect(
      session.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_v3_scroll',
        params: { scrollId: 'thieu_lam_thien_tong_van_thu' },
      }),
    ).toEqual({ ok: false, reason: 'already_unlocked' })
    expect(session.getSectStateSnapshot().sect.contribution).toBe(0)
  })

  it('blocks portals, fast travel, boat, enrollSect, and performSectAction with locked_in_combat while fighting', () => {
    let wallMs = 1_760_100_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()

    const prep = session.getDetachedSlices()
    prep.world.currentZoneId = 'road_so_cap'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs).restored).toBe(true)

    const enemy = session.getSnapshot().enemies.find((e) => e.alive)!
    const engage = session.getDetachedSlices()
    engage.world.position = { x: enemy.x - 40, y: enemy.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: engage }, wallMs).restored).toBe(true)
    session.dispatchCommand({ kind: 'select_target', actorId: enemy.id, engage: true })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    wallMs += 100
    monoMs += 100
    session.stepFrame(100)
    expect(session.isInCombat()).toBe(true)

    expect(session.traverseWorldPortal('portal_any')).toEqual({ ok: false, reason: 'locked_in_combat' })
    expect(session.fastTravelRelay('relay_thanh_phong_nam_mon')).toEqual({ ok: false, reason: 'locked_in_combat' })
    expect(session.teleportViaBoat('town_gia_hung')).toEqual({ ok: false, reason: 'locked_in_combat' })
    expect(session.enrollSect('vo_dang')).toEqual({ ok: false, reason: 'locked_in_combat' })
    expect(session.performSectAction({ kind: 'promote_rank' })).toEqual({ ok: false, reason: 'locked_in_combat' })
  })

  it('computes Shaolin Le Khi from active V3 Xinfa passives (passive_tl_*) and awards phatPhapPoints/hiepNghiaTam on auto duties', () => {
    const registry = createDefaultMartialSectRegistry()
    const sectSlice = createDefaultSectSlice()
    sectSlice.activeSectId = 'thieu_lam'
    sectSlice.sectStateById.thieu_lam = registry.get('thieu_lam')!.createDefaultState({ branch: 'xuat_gia' })
    const emptyProgression = createDefaultProgressionSlice()

    // With empty legacy equippedPassiveIds, passing active V3 passive_tl_* IDs drives Le Khi backlash.
    const gauge = evaluateActiveSectCombatGauge(sectSlice, emptyProgression, registry, [
      'passive_tl_kim_cang_no_muc', // weight 2
      'passive_tl_dich_can_tay_tuy', // weight 2
      'passive_tl_ban_nhuoc_pha_chuong', // weight 3 -> total 7 * 15 = 105 > 35 phatPhap -> backlash
    ])
    expect(gauge.secondaryValue).toBe(7)
    expect(gauge.stateId).toBe('le_khi_phan_phe')
    expect(gauge.skillHpDrainFraction).toBeGreaterThan(0)

    // Auto duty board awards +phatPhapPoints (Shaolin) via MartialSectRegistry with 0 sectId branching.
    const tlStart = (sectSlice.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints
    const nowMs = 10 * 86_400_000 + 1_000
    sectSlice.dutyBoard = {
      dayBucket: 10,
      weekBucket: 1,
      dailyKills: 0,
      dailyRestCycles: 1,
      dailyCraftOrDrills: 0,
      weeklyKills: 0,
      weeklyCraftOrDrills: 0,
      claimedDailyIds: [],
      claimedWeeklyIds: [],
    }
    expect(claimSectAutoDuty(sectSlice, 'sect_daily_meditate', nowMs, registry).ok).toBe(true)
    expect((sectSlice.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints).toBe(tlStart + 4)

    // Same path awards +hiepNghiaTam for Vo Dang.
    const vdSlice = createDefaultSectSlice()
    vdSlice.activeSectId = 'vo_dang'
    vdSlice.sectStateById.vo_dang = registry.get('vo_dang')!.createDefaultState()
    vdSlice.dutyBoard = {
      dayBucket: 10,
      weekBucket: 1,
      dailyKills: 0,
      dailyRestCycles: 0,
      dailyCraftOrDrills: 0,
      weeklyKills: 20,
      weeklyCraftOrDrills: 0,
      claimedDailyIds: [],
      claimedWeeklyIds: [],
    }
    expect(claimSectAutoDuty(vdSlice, 'sect_weekly_vanquish', nowMs, registry).ok).toBe(true)
    expect((vdSlice.sectStateById.vo_dang as { hiepNghiaTam: number }).hiepNghiaTam).toBe(25)
  })

  it('gates offline sect hook strictly on offline insightGained > 0 and expires active consumable buffs live during combat', () => {
    let wallMs = 1_760_200_000_000
    const monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()

    // Enroll Vo Dang, set Thuan Duong Vo Cuc on legacy field, but unequip Main V3 Heart Method -> 0 offline Insight -> 0 purity gain.
    const prep = session.getDetachedSlices()
    prep.world.currentZoneId = 'sect_vo_dang'
    prep.progression!.ownedCultivationHeartMethodIds.push('wudang_thuan_duong_vo_cuc')
    prep.progression!.equippedHeartMethods.cultivationId = 'wudang_thuan_duong_vo_cuc'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(session, 'vo_dang').ok).toBe(true)
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: null }).ok).toBe(true)
    const saved = session.saveNow()

    wallMs += 28_800 * 1_000
    const resumed = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    const settled = resumed.restoreAndSettle(saved, wallMs)
    expect(settled.restored).toBe(true)
    expect(settled.offlineReport?.insightGained).toBe(0)
    expect(
      (resumed.getSectStateSnapshot().sect.sectStateById.vo_dang as { cleanPerfectChuThienCount?: number })
        .cleanPerfectChuThienCount,
    ).toBe(0)

    // Live runtimeNowMs expires activeConsumableBuffs smoothly during 1Hz ticks without manual sync.
    let buffWallMs = 1_760_300_000_000
    let buffMonoMs = 0
    const buffClock = new TimeAuthority({ wallNow: () => buffWallMs, monotonicNow: () => buffMonoMs })
    const buffSession = new SessionCoordinator({ timeAuthority: buffClock })
    buffSession.bootOrRestore()
    const buffSlices = buffSession.getDetachedSlices()
    buffSlices.professionEconomy!.activeConsumableBuffs.push({
      consumableId: 'test_buff_speed_tonic',
      nameKey: 'test.buff',
      isAlcohol: false,
      expiresAtMs: buffClock.now() + 3_000,
      insightBonusMultiplier: 1,
      statModifiers: [
        {
          id: 'test_buff_speed_mod',
          sourceId: 'test_buff_speed_tonic',
          sourceType: 'buff',
          stat: 'moveSpeedMultiplier',
          percent: 0.4,
        },
        {
          id: 'test_buff_hp_mod',
          sourceId: 'test_buff_speed_tonic',
          sourceType: 'buff',
          stat: 'maxHp',
          flat: 500,
        },
      ],
    })
    expect(buffSession.restoreAndSettle({ version: 3, savedAtMs: buffWallMs, slices: buffSlices }, buffWallMs).restored).toBe(true)
    buffWallMs += 16
    buffMonoMs += 16
    buffSession.stepFrame(16)
    const speedWithBuff = buffSession.getSnapshot().player.moveSpeedPxPerSec
    const maxHpWithBuff = buffSession.getSnapshot().player.maxHp

    // Advance live wall/mono clock past expiry (4s) via stepFrame -> live runtimeNowMs drops expired buff.
    for (let i = 0; i < 4; i += 1) {
      buffWallMs += 1_000
      buffMonoMs += 1_000
      buffSession.stepFrame(1_000)
    }
    const speedAfterExpiry = buffSession.getSnapshot().player.moveSpeedPxPerSec
    const maxHpAfterExpiry = buffSession.getSnapshot().player.maxHp
    expect(speedWithBuff).toBeGreaterThan(speedAfterExpiry)
    expect(maxHpWithBuff).toBeGreaterThan(maxHpAfterExpiry)
  })

  it('never leaks legacy floating_back_swords or floatingSwordCount when enrolling into Vo Dang with Chan Vo That Tiet starter box in v3.4', () => {
    const wallMs = 1_766_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()

    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = 'sect_vo_dang'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    expect(enrollReturningSectMemberForTest(session, 'vo_dang', undefined, 'wudang_chan_vo_that_tiet').ok).toBe(true)
    const snap = session.stepFrame(16)
    expect(snap.player.stanceVisualMode).toBeUndefined()
    expect(snap.player.floatingSwordCount).toBeUndefined()
    expect(snap.player.bodyAuraKind).toBeUndefined()
  })
})
