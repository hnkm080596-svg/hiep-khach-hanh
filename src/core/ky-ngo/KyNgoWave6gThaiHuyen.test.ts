// Wave 6G authoritative headless test suite for Dao Hiep Khach (dao_hiep_khach) &
// Grand Ky Ngo #9 Thai Huyen Kinh (kn_09a -> kn_09b -> kn_09c -> kn_09d):
// 1. Strict unlocked_dao_hiep_khach travel gating across boat, portal, direct teleport, route BFS, and safe-zone bounds.
// 2. #9A Lao An May Ngo Nho: permanent fuYuan >= 40 roll gate (39 blocked, 40 eligible), 50 silver check/deduction,
//    +6 fuYuan, has_huyen_thiet_lenh story flag, and clean vanish on insufficient silver or pass_by.
// 3. #9B Thuong Thien Phat Ac Su: rolls even without 9A; insufficient maxHp/genGu/du triggers scripted defeat
//    bypassing Quy Tuc Phuc Sinh; survived without 9A pays Silver+Insight+clue (island stays locked);
//    survived with 9A permanently unlocks dao_hiep_khach (also verifying duResist >= 35 & poisonImmune OR paths).
// 4. #9C Thach Bich Nhi Thap Tu Thi: Choice 1 always lethal bypassing Quy Tuc; Choice 2 enforces HARD permanent
//    layer0BaseStats.wuXing < 10 (wuXing === 10 unavoidable lethal defeat bypassing Quy Tuc; wuXing === 9 succeeds).
// 5. #9D Huyen Anh Thach Bich: rolls without 9C (dormant stone fallback, 0 Boss); fail-closed without combatWon;
//    real 2-phase Boss Duel via WorldCombatRuntime (defeat & summit flee consume spawn with 0 reward;
//    real victory unlocks giang_ho_thai_huyen_than_cong at wuXing === 9 && fuYuan >= 40).
// 6. Full VI + EN zero-spoiler audit across kn_09a..kn_09d and liBaiWall (all 24 verses, 0 numeric leaks, 0 pipes).

import { describe, expect, it } from 'vitest'
import enLocale from '../../locales/en.json'
import viLocale from '../../locales/vi.json'
import { isPositionInSafeRegion } from '../../data/world/safeZoneBounds'
import { listAllTravelZones } from '../../data/world/giaHungTownCatalog'
import { DAO_HIEP_KHACH_ZONE_DEF, DAO_HIEP_KHACH_ZONE_ID } from '../../data/maps/daoHiepKhachZoneManifest'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_TOWN_ID } from '../../data/maps/giaHungZoneManifest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { WorldClockState } from '../world/WorldClock'
import {
  resolveSyntheticBoatDockMeta,
  validateTeleportToZone,
  validateTeleportViaBoat,
  validateTraversePortal,
} from '../world/WorldTravelSystem'
import { findZoneRoute } from '../world/WorldZoneGraph'
import { evaluateManualWuXingGate, resolveKyNgoAttempt } from './KyNgoResolutionEngine'
import { createDefaultKyNgoPlayerSlice, type KyNgoStepId } from './KyNgoContracts'
import { getKyNgoStepDef, KY_NGO_STEPS } from './KyNgoCatalog'
import {
  buildKyNgo9dBossSpec,
  KY_NGO_9D_BOSS_TAG,
  KY_NGO_9D_BOSS_TEMPLATE_ID,
} from './KyNgoCombatTrialHelper'
import { rollOrFetchLocalKyNgoSpawn } from './LocalKyNgoDirectorStub'

interface HeroSetupOpts {
  readonly nowMs: number
  readonly wuXing: number
  readonly fuYuan?: number
  readonly genGu?: number
  readonly tiLi?: number
  readonly shenFa?: number
  readonly neiLi?: number
  readonly weaponMasteryAll?: number
  readonly layer?: number
  readonly silver?: number
  readonly realmId?: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster'
  readonly equipQuyTuc?: boolean
  readonly equipBossFighterKit?: boolean
  readonly completedSteps?: readonly ('kn_09a' | 'kn_09b' | 'kn_09c')[]
  readonly storyFlags?: Readonly<Record<string, boolean>>
  readonly startZoneId?: string
  readonly startPosition?: { readonly x: number; readonly y: number }
}

function createHeroSession(opts: HeroSetupOpts): {
  readonly session: SessionCoordinator
  advanceMs: (deltaMs: number) => ReturnType<SessionCoordinator['stepFrame']>
  getNowMs: () => number
} {
  let simNowMs = opts.nowMs
  let monoMs = 0
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => simNowMs, monotonicNow: () => monoMs }),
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

  const slices = session.getDetachedSlices()
  const realmId = opts.realmId ?? 'grandmaster'
  slices.player.realmId = realmId
  if (opts.storyFlags) {
    Object.assign(slices.world.storyFlags, opts.storyFlags)
  }
  if (opts.startZoneId) {
    slices.world.currentZoneId = opts.startZoneId
    if (!slices.world.unlockedZoneIds.includes(opts.startZoneId)) {
      slices.world.unlockedZoneIds.push(opts.startZoneId)
    }
  }
  if (opts.startPosition) {
    slices.world.position = { ...opts.startPosition }
  }

  const stats = slices.unitStatsV3 as UnitStatsLayer0State
  stats.realmId = realmId
  if (typeof opts.layer === 'number') stats.layer = opts.layer
  stats.layer0BaseStats.wuXing = opts.wuXing
  if (typeof opts.fuYuan === 'number') stats.layer0BaseStats.fuYuan = opts.fuYuan
  if (typeof opts.genGu === 'number') stats.layer0BaseStats.genGu = opts.genGu
  if (typeof opts.tiLi === 'number') stats.layer0BaseStats.tiLi = opts.tiLi
  if (typeof opts.shenFa === 'number') stats.layer0BaseStats.shenFa = opts.shenFa
  if (typeof opts.neiLi === 'number') stats.layer0BaseStats.neiLi = opts.neiLi
  if (typeof opts.weaponMasteryAll === 'number') {
    for (const key of Object.keys(stats.layer0WeaponMasteries) as Array<keyof typeof stats.layer0WeaponMasteries>) {
      stats.layer0WeaponMasteries[key] = opts.weaponMasteryAll
    }
  }
  if (typeof opts.silver === 'number') {
    stats.silverBalance = opts.silver
    if (slices.equipment) slices.equipment.silver = opts.silver
  }

  if (opts.completedSteps && slices.wuxiaContent?.kyNgoV1) {
    for (const st of opts.completedSteps) {
      if (!slices.wuxiaContent.kyNgoV1.completedStepIds.includes(st)) {
        slices.wuxiaContent.kyNgoV1.completedStepIds.push(st)
      }
    }
  }

  const xinfa = slices.xinfaV3!
  if (opts.equipQuyTuc) {
    if (!xinfa.ownedScrollIds.includes('giang_ho_than_chieu_cong')) {
      xinfa.ownedScrollIds.push('giang_ho_than_chieu_cong')
    }
    xinfa.scrollGraphsById.giang_ho_than_chieu_cong = {
      nodeLevels: { ghtc_root: 1, ghtc_psv_quy_tuc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!xinfa.unlockedPassiveIds.includes('passive_gh_than_chieu_quy_tuc')) {
      xinfa.unlockedPassiveIds.push('passive_gh_than_chieu_quy_tuc')
    }
    xinfa.xinfaDeck.mainScrollId = 'giang_ho_than_chieu_cong'
  }
  if (opts.equipBossFighterKit && slices.equipment?.equipped.weapon) {
    slices.equipment.equipped.weapon = {
      ...slices.equipment.equipped.weapon,
      tierIndex: 3,
      rarity: 'legendary',
      v3SubAffixes: [
        { id: 'v3_hp', statKey: 'maxHp', kind: 'flat', value: 24000, rollTier: 4 },
        { id: 'v3_wl', statKey: 'weaponWeiLi', kind: 'flat', value: 1400, rollTier: 4 },
        { id: 'v3_as', statKey: 'attackSpeedPct', kind: 'pct', value: 0.65, rollTier: 4 },
        { id: 'v3_mp', statKey: 'maxMp', kind: 'flat', value: 2400, rollTier: 4 },
        { id: 'v3_mpr', statKey: 'regenMpTurnPct', kind: 'pct', value: 0.16, rollTier: 4 },
      ],
    }
    slices.equipment.equipped.armor = {
      ...slices.equipment.equipped.weapon,
      instanceId: 'test_w6g_armor',
      templateId: 'chien_bao_tong_su',
      nameKey: 'items.chien_bao_tong_su',
      slotId: 'armor',
      baseModifiers: [],
      v3SubAffixes: [
        { id: 'v3_hpr', statKey: 'regenHpTurnPct', kind: 'pct', value: 0.12, rollTier: 4 },
        { id: 'v3_crit', statKey: 'critRate', kind: 'pct', value: 0.45, rollTier: 4 },
        { id: 'v3_cdmg', statKey: 'critDmg', kind: 'pct', value: 0.5, rollTier: 4 },
        { id: 'v3_dmg', statKey: 'skillDmgPct', kind: 'pct', value: 0.45, rollTier: 4 },
        { id: 'v3_def', statKey: 'defense', kind: 'flat', value: 600, rollTier: 4 },
      ],
    }
    slices.equipment.slotEnhanceLevels.weapon = 15
    slices.equipment.slotEnhanceLevels.armor = 15
    if (!xinfa.ownedScrollIds.includes('bk_vd_thai_cuc_kiem')) {
      xinfa.ownedScrollIds.push('bk_vd_thai_cuc_kiem')
    }
    xinfa.scrollGraphsById.bk_vd_thai_cuc_kiem = {
      nodeLevels: { bkvdtck_root: 1, bkvdtck_skill: 1 },
      netPaidInsight: 500,
      netPaidCombatExp: 0,
      spellJingjieLevels: { vo_dang_thai_cuc_kiem: 5 },
    }
    if (!xinfa.learnedSkillIds.includes('vo_dang_thai_cuc_kiem')) {
      xinfa.learnedSkillIds.push('vo_dang_thai_cuc_kiem')
    }
    xinfa.equippedSkillLoadout.slot1 = 'vo_dang_thai_cuc_kiem'
    xinfa.skillCastCountsById = {
      ...(xinfa.skillCastCountsById ?? {}),
      vo_dang_thai_cuc_kiem: 1200,
    }
  }
  xinfa.ownedScrollIds = xinfa.ownedScrollIds.filter((id) => id !== 'giang_ho_thai_huyen_than_cong')

  const restoreRes = session.restoreAndSettle({ version: 3, savedAtMs: simNowMs, slices }, simNowMs)
  if (!restoreRes.restored) {
    throw new Error(`createHeroSession restoreAndSettle failed: ${JSON.stringify(restoreRes)}`)
  }
  const advanceMs = (deltaMs: number) => {
    simNowMs += deltaMs
    monoMs += deltaMs
    return session.stepFrame(deltaMs)
  }
  return { session, advanceMs, getNowMs: () => simNowMs }
}

describe('Wave 6G: Dao Hiep Khach & Grand Ky Ngo #9 Thai Huyen Kinh (kn_09a..kn_09d)', () => {
  it('strictly blocks Dao Hiep Khach travel before #9B and unlocks immediately after #9A -> #9B; verifies mixed safe-zone bounds', () => {
    const zones = listAllTravelZones()
    const { session } = createHeroSession({
      nowMs: 1_767_000_000_000,
      wuXing: 9,
      fuYuan: 42,
      genGu: 110,
      silver: 120,
      realmId: 'grandmaster',
      startZoneId: GIA_HUNG_TOWN_ID,
      startPosition: { x: 2208, y: 1460 },
    })

    const lockedWorld = session.getDetachedSlices().world
    expect(lockedWorld.storyFlags.unlocked_dao_hiep_khach).toBeFalsy()

    // 1. All travel paths to dao_hiep_khach strictly fail before #9B.
    expect(validateTeleportViaBoat(lockedWorld, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(validateTeleportToZone(lockedWorld, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    const dhkPortal = GIA_HUNG_TOWN_DEF.portals.find((p) => p.id === 'portal_gia_hung_to_dao_hiep_khach')!
    expect(dhkPortal).toBeDefined()
    expect(validateTraversePortal(lockedWorld, dhkPortal, { satKhi: 0 }, DAO_HIEP_KHACH_ZONE_DEF)).toEqual({
      ok: false,
      reason: 'story_flag_locked',
    })
    expect(resolveSyntheticBoatDockMeta(DAO_HIEP_KHACH_ZONE_ID, GIA_HUNG_TOWN_ID).portalId).toBe(
      'dao_hiep_khach_boat_dock',
    )
    expect(
      findZoneRoute({
        fromZoneId: GIA_HUNG_TOWN_ID,
        targetZoneId: DAO_HIEP_KHACH_ZONE_ID,
        zones,
        unlockedRelayStationIds: [],
        storyFlags: lockedWorld.storyFlags,
      }).found,
    ).toBe(false)

    // 2. Complete #9A -> #9B -> unlocked_dao_hiep_khach flips true immediately.
    session.forceSpawnKyNgoStepForTesting('kn_09a', { zoneId: GIA_HUNG_TOWN_ID })
    const res9a = session.resolveKyNgoChoice('kn_09a_share_silver_food')
    expect(res9a.outcome.status).toBe('secret_success')

    session.forceSpawnKyNgoStepForTesting('kn_09b', { zoneId: GIA_HUNG_TOWN_ID })
    const res9b = session.resolveKyNgoChoice('kn_09b_drink_laba_porridge')
    expect(res9b.outcome.status).toBe('secret_success')
    expect(session.getDetachedSlices().world.storyFlags.unlocked_dao_hiep_khach).toBe(true)

    // 3. All travel paths unlock immediately after #9B!
    const unlockedWorld = session.getDetachedSlices().world
    expect(validateTeleportViaBoat(unlockedWorld, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: true,
      destinationZoneId: DAO_HIEP_KHACH_ZONE_ID,
    })
    expect(validateTeleportToZone(unlockedWorld, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: true,
      destinationZoneId: DAO_HIEP_KHACH_ZONE_ID,
    })
    expect(validateTraversePortal(unlockedWorld, dhkPortal, { satKhi: 0 }, DAO_HIEP_KHACH_ZONE_DEF)).toEqual({
      ok: true,
      destinationZoneId: DAO_HIEP_KHACH_ZONE_ID,
    })
    const routeToDhk = findZoneRoute({
      fromZoneId: GIA_HUNG_TOWN_ID,
      targetZoneId: DAO_HIEP_KHACH_ZONE_ID,
      zones,
      unlockedRelayStationIds: [],
      storyFlags: unlockedWorld.storyFlags,
    })
    expect(routeToDhk.found).toBe(true)
    // Must route directly to the real harbor boat portal (2208, 1460), never the west horse relay!
    expect(routeToDhk.nextPortalId).toBe('portal_gia_hung_to_dao_hiep_khach')
    expect(routeToDhk.nextPortalPoint).toEqual({ x: 2208, y: 1460 })

    const routeBack = findZoneRoute({
      fromZoneId: DAO_HIEP_KHACH_ZONE_ID,
      targetZoneId: GIA_HUNG_TOWN_ID,
      zones,
      unlockedRelayStationIds: [],
      storyFlags: unlockedWorld.storyFlags,
    })
    expect(routeBack.found).toBe(true)
    expect(routeBack.nextPortalId).toBe('portal_dao_hiep_khach_to_gia_hung')
    expect(routeBack.nextPortalPoint).toEqual({ x: 2898, y: 2430 })
    expect(session.traverseWorldPortal('portal_gia_hung_to_dao_hiep_khach')).toEqual({
      ok: true,
      destinationZoneId: DAO_HIEP_KHACH_ZONE_ID,
    })
    expect(session.getSnapshot().zoneId).toBe(DAO_HIEP_KHACH_ZONE_ID)

    // 4. Mixed safe-zone verification: South Pier & Mid-Plateau safe; North Summit strictly unsafe!
    expect(isPositionInSafeRegion(DAO_HIEP_KHACH_ZONE_ID, DAO_HIEP_KHACH_ZONE_DEF.safeSpawn)).toBe(true)
    expect(isPositionInSafeRegion(DAO_HIEP_KHACH_ZONE_ID, { x: 2898, y: 1600 })).toBe(true)
    expect(isPositionInSafeRegion(DAO_HIEP_KHACH_ZONE_ID, { x: 2898, y: 684 })).toBe(false)
    expect(isPositionInSafeRegion(DAO_HIEP_KHACH_ZONE_ID, { x: 2898, y: 450 })).toBe(false)
  })

  it('#9A enforces fuYuan >= 40 roll gate (39 blocked, 40 eligible), deducts 50 silver cleanly, and sets has_huyen_thiet_lenh + +6 fuYuan', () => {
    const baseClock: WorldClockState = { worldTimeOfDay01: 0.35, worldDayCount: 1 }
    const availableZones = [GIA_HUNG_TOWN_ID, 'town_lac_duong']
    const nonThaiHuyenSteps: KyNgoStepId[] = KY_NGO_STEPS.filter((s) => s.stepId !== 'kn_09a').map(
      (s) => s.stepId,
    )

    // At fuYuan === 39: kn_09a is strictly ineligible to roll.
    const slice39 = createDefaultKyNgoPlayerSlice()
    slice39.completedStepIds = [...nonThaiHuyenSteps]
    const roll39 = rollOrFetchLocalKyNgoSpawn({
      slice: slice39,
      userId: 'dhk_roll_gate_39',
      nowMs: 1_767_010_000_000,
      currentZoneId: GIA_HUNG_TOWN_ID,
      availableZoneIds: availableZones,
      clockState: baseClock,
      playerRealmId: 'grandmaster',
      permanentFuYuan: 39,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(roll39.activeSpawn).toBeNull()

    // At fuYuan === 40: kn_09a becomes immediately eligible and rolls cleanly!
    const slice40 = createDefaultKyNgoPlayerSlice()
    slice40.completedStepIds = [...nonThaiHuyenSteps]
    const roll40 = rollOrFetchLocalKyNgoSpawn({
      slice: slice40,
      userId: 'dhk_roll_gate_40',
      nowMs: 1_767_010_000_000,
      currentZoneId: GIA_HUNG_TOWN_ID,
      availableZoneIds: availableZones,
      clockState: baseClock,
      playerRealmId: 'grandmaster',
      permanentFuYuan: 40,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(roll40.activeSpawn?.stepId).toBe('kn_09a')

    // Insufficient silver (49 < 50): fails cleanly with 0 deducted and consumes spawn!
    const poor = createHeroSession({
      nowMs: 1_767_020_000_000,
      wuXing: 9,
      fuYuan: 40,
      silver: 49,
      startZoneId: GIA_HUNG_TOWN_ID,
    })
    poor.session.forceSpawnKyNgoStepForTesting('kn_09a', { zoneId: GIA_HUNG_TOWN_ID })
    const poorRes = poor.session.resolveKyNgoChoice('kn_09a_share_silver_food')
    expect(poorRes.outcome.status).toBe('gate_failed')
    expect(poorRes.outcome.consumedSpawn).toBe(true)
    expect(poorRes.outcome.consumedSilver).toBeUndefined()
    expect(poor.session.getDetachedSlices().equipment?.silver).toBe(49)
    expect(poor.session.getDetachedSlices().world.storyFlags.has_huyen_thiet_lenh).toBeFalsy()
    expect(poor.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_09a')

    // Pass by -> consumes spawn cleanly with 0 silver spent.
    const passBy = createHeroSession({
      nowMs: 1_767_030_000_000,
      wuXing: 9,
      fuYuan: 40,
      silver: 80,
      startZoneId: GIA_HUNG_TOWN_ID,
    })
    passBy.session.forceSpawnKyNgoStepForTesting('kn_09a', { zoneId: GIA_HUNG_TOWN_ID })
    const passRes = passBy.session.resolveKyNgoChoice('kn_09a_pass_by')
    expect(passRes.outcome.status).toBe('aborted')
    expect(passRes.outcome.consumedSpawn).toBe(true)
    expect(passRes.outcome.sfxIds).toEqual(['uise_common_cancel01'])
    expect(passBy.session.getDetachedSlices().equipment?.silver).toBe(80)
    const snap9a = passBy.session.getKyNgoSnapshot()
    expect(snap9a.playerSilver).toBe(80)
    expect(snap9a.assembledMaxHp).toBeGreaterThan(0)

    // Sufficient silver (80 >= 50): deducts 50 silver, grants +6 fuYuan, records kn_09a + has_huyen_thiet_lenh!
    const rich = createHeroSession({
      nowMs: 1_767_040_000_000,
      wuXing: 9,
      fuYuan: 40,
      silver: 80,
      startZoneId: 'town_lac_duong',
    })
    const fuYuanBefore = rich.session.getKyNgoSnapshot().permanentFuYuan
    rich.session.forceSpawnKyNgoStepForTesting('kn_09a', { zoneId: 'town_lac_duong' })
    const okRes = rich.session.resolveKyNgoChoice('kn_09a_share_silver_food')
    expect(okRes.outcome.status).toBe('secret_success')
    expect(okRes.outcome.consumedSpawn).toBe(true)
    expect(okRes.outcome.consumedSilver).toBe(50)
    expect(rich.session.getDetachedSlices().equipment?.silver).toBe(30)
    expect((rich.session.getDetachedSlices().unitStatsV3 as UnitStatsLayer0State).silverBalance).toBe(30)
    expect(rich.session.getKyNgoSnapshot().permanentFuYuan).toBe(fuYuanBefore + 6)
    expect(rich.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_09a')
    expect(rich.session.getDetachedSlices().world.storyFlags.has_huyen_thiet_lenh).toBe(true)
  })

  it('#9B Cháo Lạp Bát: weak player suffers scripted defeat bypassing Quy Tuc; strong player without 9A gets clue only; strong player with 9A unlocks Dao Hiep Khach', () => {
    // 1. Weak player (maxHp < 2200) WITH Quy Tuc Phuc Sinh active -> lethal poison bypasses Quy Tuc!
    const weak = createHeroSession({
      nowMs: 1_767_050_000_000,
      wuXing: 9,
      fuYuan: 42,
      genGu: 12,
      realmId: 'postnatal',
      equipQuyTuc: true,
      completedSteps: ['kn_09a'],
    })
    expect(weak.session.getSnapshot().player.maxHp).toBeLessThan(2200)
    weak.session.forceSpawnKyNgoStepForTesting('kn_09b', { zoneId: GIA_HUNG_TOWN_ID })
    const poisonRes = weak.session.resolveKyNgoChoice('kn_09b_drink_laba_porridge')
    expect(poisonRes.outcome.status).toBe('scripted_defeat')
    expect(poisonRes.outcome.consumedSpawn).toBe(true)
    expect(poisonRes.outcome.triggerHeroClip).toBe('drink_wine')
    expect(poisonRes.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_venom_backlash')
    expect(poisonRes.outcome.triggerScriptedDefeat?.reasonKey).toBe('kyNgo.defeatReasons.labaPoison')
    expect(poisonRes.scriptedDefeated).toBe(true)
    expect(weak.session.getSnapshot().player.alive).toBe(false)
    expect(weak.session.getSnapshot().player.hp).toBe(0)
    expect(weak.session.getDetachedSlices().world.storyFlags.unlocked_dao_hiep_khach).toBeFalsy()

    // 2. Strong player WITHOUT 9A -> rolls independently, survives porridge, gets Silver + Insight + clue, island stays LOCKED!
    const strongNo9a = createHeroSession({
      nowMs: 1_767_060_000_000,
      wuXing: 9,
      fuYuan: 42,
      genGu: 110,
      realmId: 'grandmaster',
    })
    expect(strongNo9a.session.getSnapshot().player.maxHp).toBeGreaterThanOrEqual(2200)
    strongNo9a.session.forceSpawnKyNgoStepForTesting('kn_09b', { zoneId: GIA_HUNG_TOWN_ID })
    const fallbackRes = strongNo9a.session.resolveKyNgoChoice('kn_09b_drink_laba_porridge')
    expect(fallbackRes.outcome.status).toBe('normal_fallback')
    expect(fallbackRes.outcome.consumedSpawn).toBe(true)
    expect(fallbackRes.outcome.triggerHeroClip).toBe('drink_wine')
    expect(fallbackRes.outcome.clueKey).toBe('kyNgo.steps.kn_09b.clue')
    expect(fallbackRes.rewardResult?.silverCredited).toBeGreaterThan(0)
    expect(fallbackRes.rewardResult?.insightCredited).toBeGreaterThan(0)
    expect(strongNo9a.session.getSnapshot().player.alive).toBe(true)
    expect(strongNo9a.session.getDetachedSlices().world.storyFlags.unlocked_dao_hiep_khach).toBeFalsy()
    expect(strongNo9a.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_09b')

    // 3. Direct resolution check for OR-branches: duResist >= 35 & poisonImmune pass even with genGu = 20!
    const slice = createDefaultKyNgoPlayerSlice()
    slice.completedStepIds = ['kn_09a']
    const spawn9b = {
      spawnId: 'test_9b_du',
      chainId: 'kn_09_thai_huyen' as const,
      stepId: 'kn_09b' as const,
      zoneId: GIA_HUNG_TOWN_ID,
      position: { x: 2820, y: 1180 },
      spawnedAtMs: 1_767_065_000_000,
      expiresAtMs: 1_767_066_000_000,
      engaged: true,
      source: 'debug_forced' as const,
    }
    slice.activeSpawn = spawn9b
    const viaDu = resolveKyNgoAttempt({
      slice,
      choiceId: 'kn_09b_drink_laba_porridge',
      nowMs: 1_767_065_100_000,
      permanentWuXing: 9,
      permanentFuYuan: 45,
      layer0GenGu: 20,
      assembledMaxHp: 2200,
      assembledDuResist: 35,
      poisonImmune: false,
    })
    expect(viaDu.status).toBe('secret_success')
    expect(viaDu.reward?.storyFlags).toContain('unlocked_dao_hiep_khach')

    const sliceImm = createDefaultKyNgoPlayerSlice()
    sliceImm.completedStepIds = ['kn_09a']
    sliceImm.activeSpawn = spawn9b
    const viaImmune = resolveKyNgoAttempt({
      slice: sliceImm,
      choiceId: 'kn_09b_drink_laba_porridge',
      nowMs: 1_767_065_200_000,
      permanentWuXing: 9,
      permanentFuYuan: 45,
      layer0GenGu: 10,
      assembledMaxHp: 2200,
      assembledDuResist: 0,
      poisonImmune: true,
    })
    expect(viaImmune.status).toBe('secret_success')
    expect(viaImmune.reward?.storyFlags).toContain('unlocked_dao_hiep_khach')
  })

  it('#9C HARD PERMANENT wuXing < 50 boundary: Choice 1 always lethal; Choice 2 lethal at wuXing === 50 bypassing Quy Tuc; succeeds at wuXing === 49', () => {
    // 1. Choice 1 (study poem meaning): ALWAYS lethal qi deviation even at wuXing === 5 WITH Quy Tuc!
    const studyFail = createHeroSession({
      nowMs: 1_767_070_000_000,
      wuXing: 5,
      fuYuan: 50,
      realmId: 'great_grandmaster',
      equipQuyTuc: true,
      completedSteps: ['kn_09a', 'kn_09b'],
      storyFlags: { has_huyen_thiet_lenh: true, unlocked_dao_hiep_khach: true },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 450 },
    })
    studyFail.session.forceSpawnKyNgoStepForTesting('kn_09c', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const c1Res = studyFail.session.resolveKyNgoChoice('kn_09c_study_poem_meaning')
    expect(c1Res.outcome.status).toBe('scripted_defeat')
    expect(c1Res.outcome.consumedSpawn).toBe(true)
    expect(c1Res.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_sonic_shatter')
    expect(c1Res.outcome.triggerScriptedDefeat?.reasonKey).toBe('kyNgo.defeatReasons.qiDeviation')
    expect(c1Res.scriptedDefeated).toBe(true)
    expect(studyFail.session.getSnapshot().player.alive).toBe(false)
    expect(studyFail.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_09c')

    // 2. Choice 2 at wuXing === 50 (EXACT BOUNDARY): unavoidable lethal qi deviation bypassing Quy Tuc!
    const wx10 = createHeroSession({
      nowMs: 1_767_080_000_000,
      wuXing: 50,
      fuYuan: 60,
      realmId: 'great_grandmaster',
      equipQuyTuc: true,
      completedSteps: ['kn_09a', 'kn_09b'],
      storyFlags: { has_huyen_thiet_lenh: true, unlocked_dao_hiep_khach: true },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 450 },
    })
    expect(wx10.session.getKyNgoSnapshot().permanentWuXing).toBe(50)
    wx10.session.forceSpawnKyNgoStepForTesting('kn_09c', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const wx10Res = wx10.session.resolveKyNgoChoice('kn_09c_trace_raw_strokes')
    expect(wx10Res.outcome.status).toBe('scripted_defeat')
    expect(wx10Res.outcome.consumedSpawn).toBe(true)
    expect(wx10Res.outcome.triggerScriptedDefeat?.reasonKey).toBe('kyNgo.defeatReasons.literateQiDeviation')
    expect(wx10Res.scriptedDefeated).toBe(true)
    expect(wx10.session.getSnapshot().player.alive).toBe(false)
    expect(wx10.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_09c')
    expect(wx10.session.getDetachedSlices().world.storyFlags.ky_ngo_9c_stone_wall_awakened).toBeFalsy()

    // 3. Choice 2 at wuXing === 49 (EXACT PASS BOUNDARY): strokes awaken into golden sword-intent & sets kn_09c!
    const wx9 = createHeroSession({
      nowMs: 1_767_090_000_000,
      wuXing: 49,
      fuYuan: 50,
      realmId: 'grandmaster',
      completedSteps: ['kn_09a', 'kn_09b'],
      storyFlags: { has_huyen_thiet_lenh: true, unlocked_dao_hiep_khach: true },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 450 },
    })
    expect(wx9.session.getKyNgoSnapshot().permanentWuXing).toBe(49)
    wx9.session.forceSpawnKyNgoStepForTesting('kn_09c', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const wx9Res = wx9.session.resolveKyNgoChoice('kn_09c_trace_raw_strokes')
    expect(wx9Res.outcome.status).toBe('secret_success')
    expect(wx9Res.outcome.consumedSpawn).toBe(true)
    expect(wx9Res.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_qi_channel')
    expect(wx9Res.scriptedDefeated).toBe(false)
    expect(wx9.session.getSnapshot().player.alive).toBe(true)
    expect(wx9.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_09c')
    expect(wx9.session.getDetachedSlices().world.storyFlags.ky_ngo_9c_stone_wall_awakened).toBe(true)

    // 4. NaN permanentWuXing MUST fail-closed on BOTH #9C Choice 2 and evaluateManualWuXingGate!
    expect(evaluateManualWuXingGate('giang_ho_thai_huyen_than_cong', Number.NaN, 50)).toMatchObject({
      ok: false,
      reason: 'wu_xing_too_high_for_thai_huyen',
    })
    const nanSlice = createDefaultKyNgoPlayerSlice()
    nanSlice.activeSpawn = {
      spawnId: 'test_9c_nan',
      chainId: 'kn_09_thai_huyen',
      stepId: 'kn_09c',
      zoneId: DAO_HIEP_KHACH_ZONE_ID,
      position: { x: 2898, y: 450 },
      spawnedAtMs: 1_767_095_000_000,
      expiresAtMs: 1_767_096_000_000,
      engaged: true,
      source: 'debug_forced',
    }
    const nanRes = resolveKyNgoAttempt({
      slice: nanSlice,
      choiceId: 'kn_09c_trace_raw_strokes',
      nowMs: 1_767_095_100_000,
      permanentWuXing: Number.NaN,
      permanentFuYuan: 50,
    })
    expect(nanRes.status).toBe('scripted_defeat')
    expect(nanRes.reason).toBe('wu_xing_literate_qi_deviation')
  })

  it('#9D 2-phase Huyen Anh Thach Bich Boss Duel: fallback without 9C, fail-closed, flee/defeat consume with 0 reward, real Boss victory unlocks Thai Huyen Kinh', () => {
    // 0. Verify Boss spec marks combatEntity.isBoss === true explicitly.
    const directBossSpec = buildKyNgo9dBossSpec({
      spawn: {
        spawnId: 'spec_check',
        chainId: 'kn_09_thai_huyen',
        stepId: 'kn_09d',
        zoneId: DAO_HIEP_KHACH_ZONE_ID,
        position: { x: 2898, y: 684 },
        spawnedAtMs: 1_767_099_000_000,
        expiresAtMs: 1_767_100_000_000,
        engaged: true,
        source: 'debug_forced',
      },
      zoneId: DAO_HIEP_KHACH_ZONE_ID,
      anchorPos: { x: 2898, y: 684 },
      playerRealmId: 'grandmaster',
    })
    expect(directBossSpec.combatEntity.isBoss).toBe(true)
    expect(directBossSpec.tier).toBe('boss')

    // 1. Without 9C: rolls cleanly & returns dormant stone Insight + clue (NO Boss spawned, NO manual).
    const no9c = createHeroSession({
      nowMs: 1_767_100_000_000,
      wuXing: 9,
      fuYuan: 50,
      completedSteps: ['kn_09a', 'kn_09b'],
      storyFlags: { has_huyen_thiet_lenh: true, unlocked_dao_hiep_khach: true },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    no9c.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const fallback9d = no9c.session.resolveKyNgoChoice('kn_09d_duel_stone_phantom')
    expect(fallback9d.outcome.status).toBe('normal_fallback')
    expect(fallback9d.outcome.consumedSpawn).toBe(true)
    expect(fallback9d.outcome.awardedScrollId).toBeUndefined()
    expect(no9c.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_9D_BOSS_TAG)).toBe(false)

    // 2. Fail-closed when combatWon omitted on kn_09d with kn_09c completed.
    const failClosed = createHeroSession({
      nowMs: 1_767_110_000_000,
      wuXing: 9,
      fuYuan: 50,
      completedSteps: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: {
        has_huyen_thiet_lenh: true,
        unlocked_dao_hiep_khach: true,
        ky_ngo_9c_stone_wall_awakened: true,
      },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    failClosed.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const failClosedRes = failClosed.session.resolveKyNgoChoice('kn_09d_duel_stone_phantom')
    expect(failClosedRes.outcome.status).toBe('combat_failed')
    expect(failClosedRes.outcome.awardedScrollId).toBeUndefined()

    // 3. Summit flee test: starting Boss Duel and retreating south across y >= 1120 cleans up Boss & consumes spawn!
    const fleeCtx = createHeroSession({
      nowMs: 1_767_120_000_000,
      wuXing: 9,
      fuYuan: 50,
      genGu: 150,
      completedSteps: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: {
        has_huyen_thiet_lenh: true,
        unlocked_dao_hiep_khach: true,
        ky_ngo_9c_stone_wall_awakened: true,
      },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    fleeCtx.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const startedFlee = fleeCtx.session.startKyNgoCombatTrial('kn_09d_duel_stone_phantom')
    expect(startedFlee.ok).toBe(true)
    expect(startedFlee.state?.dynamicTag).toBe(KY_NGO_9D_BOSS_TAG)
    expect(startedFlee.state?.totalEnemies).toBe(1)
    expect(fleeCtx.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_9D_BOSS_TAG)).toBe(true)
    const spawnedBossFlee = fleeCtx.session
      .getSnapshot()
      .enemies.find((e) => e.alive && e.templateId === KY_NGO_9D_BOSS_TEMPLATE_ID)
    expect(spawnedBossFlee).toBeDefined()

    // Retreat off North Summit into safe Mid-Plateau (y >= 1120) -> trial aborts cleanly!
    fleeCtx.session.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 })
    for (let i = 0; i < 120 && fleeCtx.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_9D_BOSS_TAG); i += 1) {
      fleeCtx.advanceMs(100)
    }
    const fleeSettled = fleeCtx.session.consumePendingKyNgoCombatResolution()
    expect(fleeSettled?.kind).toBe('resolved')
    expect(fleeSettled?.settlement.result).toBe('fled')
    if (fleeSettled?.kind === 'resolved') {
      expect(fleeSettled.outcome.status).toBe('combat_failed')
      expect(fleeSettled.outcome.awardedScrollId).toBeUndefined()
    }
    expect(fleeCtx.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_9D_BOSS_TAG)).toBe(false)
    expect(fleeCtx.session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(fleeCtx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_thai_huyen_than_cong')

    // 4. Player defeat during Boss Duel -> cleans up Boss & consumes spawn with 0 reward!
    const defeatCtx = createHeroSession({
      nowMs: 1_767_130_000_000,
      wuXing: 9,
      fuYuan: 50,
      genGu: 10,
      realmId: 'postnatal',
      completedSteps: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: {
        has_huyen_thiet_lenh: true,
        unlocked_dao_hiep_khach: true,
        ky_ngo_9c_stone_wall_awakened: true,
      },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    defeatCtx.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
    defeatCtx.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    expect(defeatCtx.session.startKyNgoCombatTrial('kn_09d_duel_stone_phantom').ok).toBe(true)
    for (let i = 0; i < 160 && defeatCtx.session.getSnapshot().player.alive; i += 1) {
      defeatCtx.advanceMs(100)
    }
    expect(defeatCtx.session.getSnapshot().player.alive).toBe(false)
    const defeatSettled = defeatCtx.session.consumePendingKyNgoCombatResolution()
    expect(defeatSettled?.kind).toBe('resolved')
    expect(defeatSettled?.settlement.result).toBe('defeat')
    if (defeatSettled?.kind === 'resolved') {
      expect(defeatSettled.outcome.status).toBe('combat_failed')
      expect(defeatSettled.outcome.awardedScrollId).toBeUndefined()
    }
    expect(defeatCtx.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_9D_BOSS_TAG)).toBe(false)
    expect(defeatCtx.session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(defeatCtx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_thai_huyen_than_cong')

    // 5. Real Boss Duel Victory via live WorldCombatRuntime attacks -> permanently unlocks Thai Huyen Kinh!
    const winCtx = createHeroSession({
      nowMs: 1_767_140_000_000,
      wuXing: 9,
      fuYuan: 52,
      genGu: 180,
      tiLi: 190,
      shenFa: 160,
      neiLi: 160,
      weaponMasteryAll: 150,
      layer: 12,
      realmId: 'grandmaster',
      equipQuyTuc: true,
      equipBossFighterKit: true,
      completedSteps: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: {
        has_huyen_thiet_lenh: true,
        unlocked_dao_hiep_khach: true,
        ky_ngo_9c_stone_wall_awakened: true,
      },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    winCtx.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const startWin = winCtx.session.startKyNgoCombatTrial('kn_09d_duel_stone_phantom')
    expect(startWin.ok, `startWin failed: ${JSON.stringify(startWin)}`).toBe(true)
    winCtx.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })

    let settled = winCtx.session.consumePendingKyNgoCombatResolution()
    let bossStartHp = 0
    let bossMinHp = Number.POSITIVE_INFINITY
    let sawPhase2 = false
    let playerCasts = 0
    for (let i = 0; i < 3000 && !settled; i += 1) {
      const snap = winCtx.session.getSnapshot()
      const boss = snap.enemies.find((e) => e.alive && e.templateId === KY_NGO_9D_BOSS_TEMPLATE_ID)
      if (boss) {
        if (bossStartHp === 0) bossStartHp = boss.maxHp
        bossMinHp = Math.min(bossMinHp, boss.hp)
        if (boss.hp <= boss.maxHp * 0.5) sawPhase2 = true
        winCtx.session.dispatchCommand({ kind: 'select_target', actorId: boss.id })
        const dx = boss.x - snap.player.x
        const dy = boss.y - snap.player.y
        const d = Math.hypot(dx, dy)
        const hasTelegraph = Boolean(boss.activeTelegraphKind)
        if (hasTelegraph && d < 150) {
          // Strafe laterally inside the North Summit arena instead of retreating south off the summit.
          const inv = d > 1 ? 1 / d : 1
          winCtx.session.dispatchCommand({ kind: 'move_direction', dx: -dy * inv, dy: dx * inv })
        } else if (d > 55) {
          winCtx.session.dispatchCommand({ kind: 'move_direction', dx: dx / d, dy: dy / d })
        } else {
          winCtx.session.dispatchCommand({ kind: 'stop_move' })
          winCtx.session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: boss.x, y: boss.y } })
          playerCasts += 1
        }
      }
      winCtx.advanceMs(100)
      settled = winCtx.session.consumePendingKyNgoCombatResolution()
    }

    const finalSnap = winCtx.session.getSnapshot()
    const diag = `bossHp=${bossMinHp}/${bossStartHp} casts=${playerCasts} pHp=${finalSnap.player.hp}/${finalSnap.player.maxHp} pMp=${Math.round(finalSnap.player.mp)}/${finalSnap.player.maxMp}`
    expect(sawPhase2, diag).toBe(true)
    expect(settled?.kind, diag).toBe('resolved')
    expect(settled?.settlement.result, diag).toBe('victory')
    if (settled?.kind === 'resolved') {
      expect(settled.outcome.status).toBe('secret_success')
      expect(settled.outcome.awardedScrollId).toBe('giang_ho_thai_huyen_than_cong')
    }
    expect(winCtx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_thai_huyen_than_cong')
    expect(winCtx.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_09d')
    expect(winCtx.session.getDetachedSlices().world.storyFlags.ky_ngo_9d_thai_huyen_unlocked).toBe(true)

    // 6. Victory resolution gate check: if permanent wuXing >= 50, Thai Huyen Kinh scroll stays strictly blocked!
    const highWx9d = createHeroSession({
      nowMs: 1_767_150_000_000,
      wuXing: 50,
      fuYuan: 52,
      completedSteps: ['kn_09a', 'kn_09b', 'kn_09c'],
      storyFlags: {
        has_huyen_thiet_lenh: true,
        unlocked_dao_hiep_khach: true,
        ky_ngo_9c_stone_wall_awakened: true,
      },
      startZoneId: DAO_HIEP_KHACH_ZONE_ID,
      startPosition: { x: 2898, y: 684 },
    })
    highWx9d.session.forceSpawnKyNgoStepForTesting('kn_09d', { zoneId: DAO_HIEP_KHACH_ZONE_ID })
    const blockedRes = highWx9d.session.resolveKyNgoChoice('kn_09d_duel_stone_phantom', { combatWon: true })
    expect(blockedRes.outcome.status).toBe('gate_failed')
    expect(blockedRes.outcome.awardedScrollId).toBeUndefined()
    expect(highWx9d.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_thai_huyen_than_cong')
  }, 15_000)

  it('passes full VI + EN zero-spoiler & 24-verse integrity audit across kn_09a..kn_09d and liBaiWall', () => {
    const forbiddenNumbers = /\b(40|50|2200|2,200|45|35)\b|< ?10|<= ?9|< ?50|<= ?49/i
    const prematureManualName = /Th[aá]i Huy[eề]n Kinh|Tai Xuan Jing|Thai Huyen/i

    for (const locale of [viLocale, enLocale] as const) {
      const steps = locale.kyNgo.steps
      const npcs = locale.kyNgo.npcs
      const preUnlockKeys = [
        npcs.kn_09a,
        npcs.kn_09b,
        npcs.kn_09c,
        npcs.kn_09d,
        steps.kn_09a.title,
        steps.kn_09a.teaser,
        steps.kn_09a.ambientHint,
        steps.kn_09a.choiceShare,
        steps.kn_09a.choicePassBy,
        steps.kn_09a.outcomeSecret,
        steps.kn_09a.outcomeInsufficientSilver,
        steps.kn_09a.outcomePassBy,
        steps.kn_09a.clue,
        steps.kn_09b.title,
        steps.kn_09b.teaser,
        steps.kn_09b.ambientHint,
        steps.kn_09b.choiceDrink,
        steps.kn_09b.choiceDecline,
        steps.kn_09b.outcomeSecret,
        steps.kn_09b.outcomeSurvivedNoToken,
        steps.kn_09b.outcomePoisoned,
        steps.kn_09b.outcomeDecline,
        steps.kn_09b.clue,
        steps.kn_09b.clueUnlocked,
        steps.kn_09c.title,
        steps.kn_09c.teaser,
        steps.kn_09c.ambientHint,
        steps.kn_09c.choiceStudyPoem,
        steps.kn_09c.choiceTraceStrokes,
        steps.kn_09c.choiceLeave,
        steps.kn_09c.outcomeSecret,
        steps.kn_09c.outcomePoemDeviation,
        steps.kn_09c.outcomeLiterateDeviation,
        steps.kn_09c.outcomeLeave,
        steps.kn_09c.clue,
        steps.kn_09d.title,
        steps.kn_09d.teaser,
        steps.kn_09d.ambientHint,
        steps.kn_09d.choiceDuel,
        steps.kn_09d.choiceWithdraw,
        steps.kn_09d.outcomeDormantStone,
        steps.kn_09d.outcomeCombatFailed,
        steps.kn_09d.outcomeGateBlocked,
        steps.kn_09d.outcomeWithdraw,
        steps.kn_09d.clue,
        locale.kyNgo.liBaiWall.title,
        locale.kyNgo.liBaiWall.subtitle,
        locale.kyNgo.liBaiWall.seal,
      ]

      for (const text of preUnlockKeys) {
        expect(text.includes('|'), `Pipe found in: ${text}`).toBe(false)
        expect(forbiddenNumbers.test(text), `Numeric spoiler found in: ${text}`).toBe(false)
        expect(prematureManualName.test(text), `Premature manual name spoiler in: ${text}`).toBe(false)
      }

      // All 24 verses of Li Bai's Hiep Khach Hanh must exist and be non-empty.
      const verses = locale.kyNgo.liBaiWall.verses as Record<string, string>
      expect(Object.keys(verses)).toHaveLength(24)
      for (let i = 1; i <= 24; i += 1) {
        const key = `v${String(i).padStart(2, '0')}`
        expect(verses[key]?.trim().length, `Missing verse ${key}`).toBeGreaterThan(5)
        expect(verses[key]?.includes('|')).toBe(false)
      }
    }

    // Verify catalog interaction modes and choice contracts.
    expect(getKyNgoStepDef('kn_09a')?.eligibility.minFuYuan).toBe(40)
    expect(getKyNgoStepDef('kn_09b')?.eligibility.minFuYuan).toBe(40)
    expect(getKyNgoStepDef('kn_09c')?.interactionMode).toBe('stone_wall_24')
    expect(getKyNgoStepDef('kn_09d')?.interactionMode).toBe('boss_duel_9d')
  })
})
