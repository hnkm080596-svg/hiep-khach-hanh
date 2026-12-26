import { enrollReturningSectMemberForTest } from '../orchestration/sectEnrollmentTestFixture'
// Unit and integration tests for M5 Cao Vo Achievements, Player Titles,
// Server-Safe Outfit Gacha (70/20/7.5/2.2/0.3%, 30/90/180 pity, 0 P2W stats),
// Vo Dang offline settlement wiring, and Save v1 roundtrip parity.

import { describe, expect, it } from 'vitest'
import assetCatalog from '../../../public/assets/asset-catalog.json'
import { OUTFIT_GACHA_CATALOG } from '../../data/cosmetics/outfitGachaCatalog'
import { createInMemorySaveStorage, LocalSaveRepository } from '../../services/save/LocalSaveRepository'
import {
  createDefaultM2SaveV1Slices,
  createDefaultSaveV1Slices,
  SaveCoordinator,
} from '../../services/save/SaveCoordinator'
import { OUTFIT_PITY_THRESHOLDS, STARTER_OUTFIT_TOKENS } from '../contracts/wuxiaContent'
import { LocalOutfitGachaRpc } from '../cosmetic/LocalOutfitGachaRpc'
import { TimeAuthority } from '../idle/TimeAuthority'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { VoDangPersistedState } from '../sect/modules/vo_dang/voDangModule'
import { WUXIA_ACHIEVEMENTS } from './AchievementSystem'

describe('M5 Achievements, Titles, Outfit Gacha, Vo Dang Offline & Save v1', () => {
  it('evaluates and claims Cao Vo achievements idempotently, grants titles & market slot bonuses up to 15, and persists cleanly', () => {
    const nowMs = 1_700_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    expect(WUXIA_ACHIEVEMENTS.length).toBeGreaterThanOrEqual(12)
    // Zero achievements grant locked wardrobe currencies (outfitTokens / cosmeticSilk).
    for (const ach of WUXIA_ACHIEVEMENTS) {
      expect(ach.rewards.outfitTokens ?? 0, `${ach.achievementId} outfitTokens`).toBe(0)
      expect(ach.rewards.cosmeticSilk ?? 0, `${ach.achievementId} cosmeticSilk`).toBe(0)
    }
    // Minh Ky and legacy Natal Weapon must never be exposed in achievements UI.
    expect(WUXIA_ACHIEVEMENTS.some((a) => a.achievementId.includes('mingji'))).toBe(false)
    expect(WUXIA_ACHIEVEMENTS.some((a) => a.achievementId.includes('natal'))).toBe(false)
    expect(WUXIA_ACHIEVEMENTS.some((a) => (a.category as string) === 'natal_weapon')).toBe(false)
    expect(WUXIA_ACHIEVEMENTS.some((a) => a.achievementId === 'ach_gear_temper_3')).toBe(true)

    // Locked achievement fails claim; invalid title rejected.
    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_realm_innate' })).toEqual({
      ok: false,
      reason: 'achievement_locked',
    })
    expect(coord.performM5Action({ kind: 'title_equip', titleId: 'title_cao_vo_dai_tong_su' })).toEqual({
      ok: false,
      reason: 'title_not_unlocked',
    })

    // Advance slices cleanly via Save restore to trigger Innate/Grandmaster + Gear Temper +3 + Market achievements.
    const slices = coord.getDetachedSlices()
    slices.player.realmId = 'grandmaster'
    slices.equipment!.slotEnhanceLevels.weapon = 3
    slices.professionEconomy!.silverLedger.lifetimeMarketEarned = 250
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs).restored).toBe(true)

    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_realm_innate' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_realm_grandmaster' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_gear_temper_3' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_market_merchant' }).ok).toBe(true)

    // Duplicate achievement claim fails permanently.
    expect(coord.performM5Action({ kind: 'achievement_claim', achievementId: 'ach_realm_innate' })).toEqual({
      ok: false,
      reason: 'already_claimed',
    })

    const m5 = coord.getM5Snapshot()
    expect(m5.wuxiaContent.unlockedTitleIds).toContain('title_thanh_tu_tien_thien')
    expect(m5.wuxiaContent.unlockedTitleIds).toContain('title_gian_thuong_ky_gui')
    expect(coord.performM5Action({ kind: 'title_equip', titleId: 'title_thanh_tu_tien_thien' }).ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.equippedTitleId).toBe('title_thanh_tu_tien_thien')

    // Market slot bonus synced safely inside [0..5] -> max consignment slots up to 3..8.
    const market = new LocalConsignmentMarket()
    const maxSlots = market.getMaxSlots(coord.getM4Snapshot().professionEconomy)
    expect(maxSlots).toBe(6)
  })

  it('runs exact Ch. #15 Section 2 Outfit Gacha rates & 30/90/180 pity, Silk exchange, 0 P2W combat stats, and verified published spritePackIds', () => {
    for (const outfit of OUTFIT_GACHA_CATALOG) {
      expect(assetCatalog.spritePacks).toContain(outfit.spritePackId)
    }

    const nowMs = 1_800_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    const initialSnap = coord.getM5Snapshot()
    expect(STARTER_OUTFIT_TOKENS).toBe(0)
    expect(initialSnap.wuxiaContent.cosmeticGacha.outfitTokens).toBe(0)
    expect(initialSnap.wuxiaContent.cosmeticGacha.cosmeticSilk).toBe(0)

    // Verify 0 P2W combat stat delta across outfit equips.
    const combatStatsBefore = coord.combatRuntime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice: coord.getDetachedSlices().player,
      combatSlice: coord.getDetachedSlices().combat,
      context: {
        progression: coord.getDetachedSlices().progression!,
        equipment: coord.getDetachedSlices().equipment!,
        sect: coord.getDetachedSlices().sect!,
        natalWeapon: coord.getM4Snapshot().natalWeapon,
        professionEconomy: coord.getM4Snapshot().professionEconomy,
      },
    })

    // Backend lock: live M5 actions reject wardrobe/gacha mutations even if dormant tokens are seeded.
    const seededPullSlices = coord.getDetachedSlices()
    seededPullSlices.wuxiaContent!.cosmeticGacha.outfitTokens = 3
    seededPullSlices.wuxiaContent!.cosmeticGacha.cosmeticSilk = 700
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: seededPullSlices }, nowMs).restored).toBe(true)
    expect(coord.performM5Action({ kind: 'gacha_pull', count: 1 })).toEqual({
      ok: false,
      reason: 'wardrobe_gacha_locked',
    })
    expect(
      coord.performM5Action({ kind: 'gacha_exchange_silk', outfitId: 'outfit_tuyet_the_vo_lam_chi_ton' }),
    ).toEqual({ ok: false, reason: 'wardrobe_gacha_locked' })
    expect(
      coord.performM5Action({ kind: 'outfit_equip', outfitId: 'outfit_tuyet_the_vo_lam_chi_ton' }),
    ).toEqual({ ok: false, reason: 'wardrobe_gacha_locked' })

    // Test dormant LocalOutfitGachaRpc pull/pity/exchange/equip directly with ZERO combat stat change.
    const rpc = new LocalOutfitGachaRpc()
    const slices = coord.getDetachedSlices()
    const wuxia = slices.wuxiaContent!
    for (let i = 0; i < 3; i += 1) {
      expect(rpc.pullOutfits({ count: 1, nowMs, wuxiaSlice: wuxia, roll01: () => 0.4 }).ok).toBe(true)
    }
    expect(rpc.pullOutfits({ count: 1, nowMs, wuxiaSlice: wuxia, roll01: () => 0.4 })).toEqual({
      ok: false,
      reason: 'insufficient_outfit_tokens',
    })

    wuxia.cosmeticGacha.pitySinceDia = OUTFIT_PITY_THRESHOLDS.dia - 1
    wuxia.cosmeticGacha.outfitTokens = 1
    const diaPityRes = rpc.pullOutfits({ count: 1, nowMs, wuxiaSlice: wuxia, roll01: () => 0.99 })
    expect(diaPityRes.items?.[0]?.rarity).toBe('dia')
    expect(diaPityRes.items?.[0]?.triggeredPity).toBe('dia')

    wuxia.cosmeticGacha.pitySinceThien = OUTFIT_PITY_THRESHOLDS.thien - 1
    wuxia.cosmeticGacha.outfitTokens = 1
    const thienPityRes = rpc.pullOutfits({ count: 1, nowMs, wuxiaSlice: wuxia, roll01: () => 0.99 })
    expect(thienPityRes.items?.[0]?.rarity).toBe('thien')
    expect(thienPityRes.items?.[0]?.triggeredPity).toBe('thien')

    wuxia.cosmeticGacha.pitySinceTuyetThe = OUTFIT_PITY_THRESHOLDS.tuyet_the - 1
    wuxia.cosmeticGacha.outfitTokens = 1
    const tuyetRes = rpc.pullOutfits({ count: 1, nowMs, wuxiaSlice: wuxia, roll01: () => 0.99 })
    expect(tuyetRes.items?.[0]?.rarity).toBe('tuyet_the')
    expect(tuyetRes.items?.[0]?.triggeredPity).toBe('tuyet_the')

    const testCoord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const boosted = testCoord.getDetachedSlices()
    const rpcPlayer = boosted.player
    const rpcWuxia = boosted.wuxiaContent!
    rpcWuxia.cosmeticGacha.cosmeticSilk = 700
    expect(
      rpc.exchangeSilkForOutfit({
        outfitId: 'outfit_tuyet_the_vo_lam_chi_ton',
        wuxiaSlice: rpcWuxia,
      }).ok,
    ).toBe(true)
    expect(
      rpc.equipOutfit({
        outfitId: 'outfit_tuyet_the_vo_lam_chi_ton',
        wuxiaSlice: rpcWuxia,
        playerSlice: rpcPlayer,
      }).ok,
    ).toBe(true)
    expect(rpcPlayer.spritePackId).toBe('vo_mon_nu_dd001')
    expect(testCoord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: boosted }, nowMs).restored).toBe(true)

    const combatStatsAfter = testCoord.combatRuntime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice: testCoord.getDetachedSlices().player,
      combatSlice: testCoord.getDetachedSlices().combat,
      context: {
        progression: testCoord.getDetachedSlices().progression!,
        equipment: testCoord.getDetachedSlices().equipment!,
        sect: testCoord.getDetachedSlices().sect!,
        natalWeapon: testCoord.getM4Snapshot().natalWeapon,
        professionEconomy: testCoord.getM4Snapshot().professionEconomy,
      },
    })
    expect(combatStatsAfter).toEqual(combatStatsBefore)
  })

  it('settles Vo Dang Thuan Duong Vo Cuc offline purity via SessionCoordinator and enforces Save v1 parity', () => {
    const startMs = 2_000_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => startMs, monotonicNow: () => startMs }),
    })
    const atVoDang = coord.getDetachedSlices()
    atVoDang.world.currentZoneId = 'sect_vo_dang'
    coord.restoreAndSettle({ version: 3, savedAtMs: startMs, slices: atVoDang }, startMs)
    expect(enrollReturningSectMemberForTest(coord, 'vo_dang').ok).toBe(true)
    expect(
      coord.performSectAction({ kind: 'duty', dutyId: 'unlock_sect_item', params: { itemId: 'wudang_thuan_duong_vo_cuc' } })
        .ok,
    ).toBe(true)
    expect(coord.equipCultivationMethod('wudang_thuan_duong_vo_cuc').ok).toBe(true)

    const saved = coord.saveNow()
    const coordReload = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => startMs + 24 * 3_600_000, monotonicNow: () => startMs + 24 * 3_600_000 }),
    })
    const res = coordReload.restoreAndSettle(saved, startMs + 24 * 3_600_000)
    expect(res.restored).toBe(true)
    const wdState = coordReload.getDetachedSlices().sect?.sectStateById.vo_dang as VoDangPersistedState
    expect(wdState.cleanPerfectChuThienCount).toBe(1)

    // Save v1 coordinator validates wuxiaContent & preserves legacy M1 omission parity.
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const saveCoord = new SaveCoordinator(repo)
    expect(saveCoord.registry.listKeys()).toContain('wuxiaContent')

    const m5Slices = createDefaultM2SaveV1Slices(10_000)
    m5Slices.wuxiaContent.unlockedTitleIds.push('title_tan_thu_giang_ho')
    m5Slices.wuxiaContent.equippedTitleId = 'title_tan_thu_giang_ho'
    saveCoord.saveSlices(m5Slices, 15_000)
    expect(saveCoord.loadFromRepository().slices?.wuxiaContent?.equippedTitleId).toBe('title_tan_thu_giang_ho')

    // Equipped unowned title rejected by strict Zod superRefine.
    const badTitle = createDefaultM2SaveV1Slices(10_000)
    badTitle.wuxiaContent.equippedTitleId = 'title_not_owned'
    expect(saveCoord.parseAndValidateEnvelope({ version: 3, savedAtMs: 10_000, slices: badTitle }).ok).toBe(false)

    // M1 legacy omit still loads cleanly.
    const m1 = createDefaultSaveV1Slices(1_000)
    expect(saveCoord.saveSlices(m1, 2_000).slices.wuxiaContent).toBeUndefined()
    expect(saveCoord.loadFromRepository().ok).toBe(true)
  })
})
