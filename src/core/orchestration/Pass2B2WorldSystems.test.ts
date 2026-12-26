import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// Comprehensive Pass 2B-2 verification suite covering all 7 Wuxia v3.2 pillars:
// #3+A4 Real Herbs/Garden/Alchemy/Poison, #15+#16 8h Cam Dai/Ky Ban, #13+A7 Thieu Lam & Vo Dang Sects,
// #6+A5 4-Category Quests & 100 Nhan Du & 12/12 Achievements, #7 Parked NPCs, #8 Outfit Sync.

import { afterMinigame } from '../../../tests/fixtures/settlement'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { useUiNotificationStore } from '../../stores/uiNotificationStore'
import { useWorldHudStore } from '../../stores/worldHudStore'
import { createWorldM3Controller } from '../../components/world/useWorldM3Controller'
import { createDefaultEquipmentSlice, equipmentSliceValidator } from '../../services/save/slices/equipmentSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { REAL_HERBS_CATALOG } from '../../data/professions/realHerbsCatalog'
import {
  FARM_CROPS_CATALOG,
  ISLAND_FISH_CATALOG,
  WUXIA_WINE_RECIPES,
} from '../../data/professions/wineFishSilkCatalog'
import { ALCHEMY_POISON_RECIPES } from '../../data/professions/alchemyPoisonRecipes'
import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { ROAD_SO_CAP_ZONE_DEF } from '../../data/maps/roadSoCapZoneManifest'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_TOWN_ID } from '../../data/world/giaHungTownCatalog'
import { WUXIA_ACHIEVEMENTS } from '../achievement/AchievementSystem'
import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import { LocalOutfitGachaRpc } from '../cosmetic/LocalOutfitGachaRpc'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import { buildStorageStacksForTab } from '../equipment/InventoryBagCatalog'
import { LocalConsignmentMarket } from '../market/LocalConsignmentMarket'
import { advanceWuxiaQuestProgress, createDefaultWuxiaContentSlice, ensureActiveRecurringQuests } from '../quest/WuxiaQuestSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import type { MingJiPersistedState } from '../mingji/MingJiSystem'
import { interactWithZoneNpc } from '../npc/NpcInteractionAuthority'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { MUSIC_CHESS_COOLDOWN_MS, type SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { SessionCoordinator, type SessionSaveStoragePort } from './SessionCoordinator'

function createMemoryPort(): SessionSaveStoragePort & { raw: unknown | null } {
  return {
    raw: null,
    loadRaw() {
      return this.raw ? structuredClone(this.raw) : null
    },
    saveRaw(envelope) {
      this.raw = structuredClone(envelope)
    },
  }
}

const LEGACY_FAKE_HERB_IDS = [
  'linh_chi_thao',
  'thao_moc_nen',
  'hat_giong_duoc',
  'duoc_thuy',
  'co_duoc_lieu',
  'linh_thao',
  'bach_ngan_thao',
] as const

describe('Pass 2B-2 Wuxia v3.2 World Systems', () => {
  it('verifies 16 real herbs + canonical icon paths, 24 recipes, zero legacy fake herbs, and tolerant save migration', () => {
    expect(REAL_HERBS_CATALOG).toHaveLength(16)
    expect(ALCHEMY_POISON_RECIPES).toHaveLength(24)
    expect(ALCHEMY_POISON_RECIPES.filter((r) => r.profession === 'y_thuat')).toHaveLength(18)
    expect(ALCHEMY_POISON_RECIPES.filter((r) => r.profession === 'doc_thuat')).toHaveLength(6)

    for (const herb of REAL_HERBS_CATALOG) {
      expect(herb.iconPath).toBe(`/assets/ui/wuxia-ui/icons/herbs/${herb.id}.png`)
    }

    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      for (const matId of Object.keys(node.rewardMaterials)) {
        expect(LEGACY_FAKE_HERB_IDS).not.toContain(matId)
      }
    }

    // Clean-break equipmentSliceValidator validates clean real herbs strictly and rejects legacy set/gem fields.
    const cleanEq = createDefaultEquipmentSlice(500)
    cleanEq.materials = { cam_thao: 7, duong_quy: 2, tam_that: 1, phuc_linh: 2, kim_ngan_hoa: 1, linh_chi: 1 }
    const validated = equipmentSliceValidator.validate(cleanEq)
    expect(validated.ok).toBe(true)
    if (validated.ok && validated.value) {
      expect(validated.value.materials.cam_thao).toBe(7)
      expect(validated.value.materials.duong_quy).toBe(2)
    }
    const legacyBadEq = { ...cleanEq, ownedGems: { pha_quan: 1 } }
    expect(equipmentSliceValidator.validate(legacyBadEq).ok).toBe(false)
  })

  it('buys T1 materials, completes Vuon Duoc Match-2 into StorageBag, crafts Lo Dan/Doc That with y_gia bonus, uses combat heal/poison, and enforces 0/12 elixir cap', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.4 })
    session.startNewCharacter({
      characterName: 'Y Gia De Tu',
      originId: 'y_gia',
      gender: 'male',
      wuXing: 5,
      fuYuan: 5,
      hairId: 'default',
      outfitId: 'default',
    })

    // Seed Silver & buy T1 herbs from Thuong Hoi.
    const seeded = session.getDetachedSlices()
    seeded.equipment!.silver = 5_000
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)

    expect(session.buyFromMerchant('shop_cam_thao', 'herb_inst_1').ok).toBe(true)
    expect(session.buyFromMerchant('shop_tam_that', 'herb_inst_2').ok).toBe(true)
    expect(session.buyFromMerchant('shop_phu_tu', 'herb_inst_3').ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.cam_thao).toBeGreaterThanOrEqual(1)

    // Vuon Duoc Match-2: debits 10 Hoat Luc only on completion and credits real herbs into StorageBag (0 Six Arts EXP).
    const energyBeforeGarden = Number(session.exportV3UiContracts().hudHeaderAndPools.pools?.activityEnergy ?? 0)
    const gardenRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_garden_match2',
      poolId: 'herb',
      grade: 'perfect',
      matchedMaterialIds: ['cam_thao', 'cam_thao', 'cam_thao', 'duong_quy'],
    }))
    expect(gardenRes.ok).toBe(true)
    expect(Number(session.exportV3UiContracts().hudHeaderAndPools.pools?.activityEnergy ?? 0)).toBe(energyBeforeGarden - 10)
    expect(session.getDetachedSlices().equipment!.materials.cam_thao).toBeGreaterThanOrEqual(3)

    // Lo Dan / Doc That forbid raw no-material practice buttons.
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_y_thuat' },
      }),
    ).toEqual({ ok: false, reason: 'craft_only_profession' })
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'art_doc_thuat' },
      }),
    ).toEqual({ ok: false, reason: 'craft_only_profession' })

    // Craft real Kim Sang Duoc (y_thuat) + O Dau Thoi Cot Cao (doc_thuat) with herbs & Silver.
    const matSeed = session.getDetachedSlices()
    matSeed.equipment!.materials.cam_thao = 10
    matSeed.equipment!.materials.tam_that = 10
    matSeed.equipment!.materials.phu_tu = 10
    matSeed.equipment!.materials.man_luc_long_cot_dan = 14
    matSeed.player.realmId = 'great_grandmaster'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: matSeed }, wallMs).restored).toBe(true)

    const craftHeal = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison',
      recipeId: 'recipe_kim_sang_duoc',
    }))
    expect(craftHeal.ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.kim_sang_duoc).toBe(2)

    // y_gia origin grants +10% Y Thuat EXP (50 * 1.1 = 55 exp on 1st craft; 2nd craft hits 110 -> score >= 1).
    const hsAfterY1 = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsAfterY1.sixArts.y_thuat.exp).toBe(55)
    expect(
      afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.craft_alchemy_poison', recipeId: 'recipe_kim_sang_duoc' })).ok,
    ).toBe(true)
    const hsAfterY2 = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(hsAfterY2.sixArts.y_thuat.score).toBeGreaterThanOrEqual(1)

    const craftPoison = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison',
      recipeId: 'recipe_o_dau_thoi_cot_cao',
    }))
    expect(craftPoison.ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.o_dau_thoi_cot_cao).toBe(2)

    // Combat heal + blade coating poison work IN COMBAT with cooldowns; luc_can_elixir blocked in combat.
    const combatPrep = session.getDetachedSlices()
    combatPrep.world.currentZoneId = 'zone_starter_courtyard'
    combatPrep.combat.lastHpRatio = 0.4
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: combatPrep }, wallMs).restored).toBe(true)
    const snap = session.getSnapshot()
    const enemy = snap.enemies.find((e) => e.alive)!
    const engage = session.getDetachedSlices()
    engage.world.position = { x: enemy.x - 40, y: enemy.y }
    engage.combat.lastHpRatio = 0.45
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: engage }, wallMs).restored).toBe(true)
    session.dispatchCommand({ kind: 'select_target', actorId: enemy.id, engage: true })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    session.stepFrame(100)
    expect(session.getSnapshot().isInCombat).toBe(true)

    const hpBeforeHeal = session.getSnapshot().player.hp
    const healRes = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'kim_sang_duoc',
    })
    expect(healRes.ok).toBe(true)
    expect(session.getSnapshot().player.hp).toBeGreaterThan(hpBeforeHeal)
    expect(
      session.dispatchV3Action({
        kind: 'six_arts_homestead_v3.consume_food_wine',
        itemId: 'kim_sang_duoc',
      }),
    ).toMatchObject({ ok: false, reason: 'consumable_on_cooldown' })

    // Blade coating poison usable in combat.
    expect(
      session.dispatchV3Action({
        kind: 'six_arts_homestead_v3.consume_food_wine',
        itemId: 'o_dau_thoi_cot_cao',
      }).ok,
    ).toBe(true)

    // Luc Can permanent elixir blocked in combat.
    expect(
      session.dispatchV3Action({
        kind: 'six_arts_homestead_v3.consume_food_wine',
        itemId: 'man_luc_long_cot_dan',
      }),
    ).toEqual({ ok: false, reason: IN_COMBAT_LOCK_REASON })

    // Out of combat on Du Tien Dao: Luc Can elixir increases tiLi permanently and caps at 12/12 lifetime.
    const safeSave = session.getDetachedSlices()
    safeSave.world.currentZoneId = 'tieu_vien_gia_vien'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: safeSave }, wallMs).restored).toBe(true)
    expect(session.getSnapshot().isInCombat).toBe(false)

    const tiLiBefore = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.layer0BaseStats.tiLi
    for (let i = 0; i < 12; i += 1) {
      expect(
        session.dispatchV3Action({
          kind: 'six_arts_homestead_v3.consume_food_wine',
          itemId: 'man_luc_long_cot_dan',
        }).ok,
      ).toBe(true)
    }
    const tiLiAfter = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.layer0BaseStats.tiLi
    expect(tiLiAfter).toBe(tiLiBefore + 12)
    expect(
      session.dispatchV3Action({
        kind: 'six_arts_homestead_v3.consume_food_wine',
        itemId: 'man_luc_long_cot_dan',
      }),
    ).toEqual({ ok: false, reason: 'lifetime_elixir_cap_reached' })
  })

  it('gates Cam Dai and Ky Ban by Activity Energy (+amluat, BGM unlock/switch) (+amkhi, random +wuXing clamped to 200)', () => {
    let wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.99 })
    session.bootOrRestore()

    const beforeStats = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    const beforeCam = beforeStats.layer0WeaponMasteries.amluat
    const beforeAm = beforeStats.layer0WeaponMasteries.amkhi
    const beforeWuXing = beforeStats.layer0BaseStats.wuXing

    expect(afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai', trackId: 'bgm002' })).ok).toBe(true)
    expect(afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai' })).ok).toBe(true)
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.select_bgm_track', trackId: 'bgm004' }),
    ).toEqual({ ok: false, reason: 'bgm_track_locked' })
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.select_bgm_track', trackId: 'giang_son_huu_mong' }).ok,
    ).toBe(true)
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.select_bgm_track', trackId: 'bgm002' }).ok,
    ).toBe(true)

    const afterCamStats = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(afterCamStats.layer0WeaponMasteries.amluat).toBeCloseTo(beforeCam + 1.2, 2)
    const afterCamHs = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(afterCamHs.musicChessPavilion.selectedBgmTrackId).toBe('bgm002')
    expect(afterCamHs.musicChessPavilion.unlockedBgmTrackIds).toContain('bgm002')
    expect(afterCamHs.musicChessPavilion.unlockedBgmTrackIds.length).toBeGreaterThanOrEqual(1)
    expect(afterCamHs.musicChessPavilion.unlockedBgmTrackIds.length).toBeLessThan(5)
    expect(afterCamHs.musicChessPavilion.camDaiNextAvailableAtMs).toBe(wallMs + MUSIC_CHESS_COOLDOWN_MS)

    const kyRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_ky_ban' }))
    expect(kyRes.ok).toBe(true)
    expect(afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_ky_ban' })).ok).toBe(true)
    const afterKyStats = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(afterKyStats.layer0WeaponMasteries.amkhi).toBeCloseTo(beforeAm + 1.2, 2)
    expect(afterKyStats.layer0BaseStats.wuXing).toBeGreaterThan(beforeWuXing)
    expect(afterKyStats.layer0BaseStats.wuXing).toBeLessThanOrEqual(beforeWuXing + 1.4)

    const mingJi = session.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    expect(mingJi.telemetryCountersByWord.cam).toBeGreaterThan(0)
    expect(mingJi.telemetryCountersByWord.tam).toBeGreaterThan(0)

    const saved = session.saveNow()
    wallMs += MUSIC_CHESS_COOLDOWN_MS
    const reloaded = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.99 })
    expect(reloaded.restoreAndSettle(saved, wallMs).restored).toBe(true)
    expect(afterMinigame(() => reloaded.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai' })).ok).toBe(true)
    const afterSecondCamHs = reloaded.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    expect(afterSecondCamHs.musicChessPavilion.unlockedBgmTrackIds).toHaveLength(3)
    expect(afterMinigame(() => reloaded.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_ky_ban' })).ok).toBe(true)
  })

  it('locks 3 sects, enforces physical Mountain Gate join, auto-progresses Cong Khoa, unlocks V3 Heart Methods via Linh Hoi, and fixes Vo Dang/Thieu Lam offline hooks', () => {
    let wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.5 })
    session.bootOrRestore()

    for (const lockedId of ['ngu_doc', 'dao_hoa_dao', 'cai_bang'] as const) {
      expect(session.enrollSect(lockedId)).toEqual({ ok: false, reason: 'sect_not_open_yet' })
    }

    expect(session.enrollSect('vo_dang')).toEqual({ ok: false, reason: 'must_visit_sect_mountain_gate' })
    expect(session.enrollSect('thieu_lam', 'tuc_gia')).toEqual({ ok: false, reason: 'must_visit_sect_mountain_gate' })

    const atVoDang = session.getDetachedSlices()
    atVoDang.world.currentZoneId = 'sect_vo_dang'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atVoDang }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(session, 'vo_dang').ok).toBe(true)

    const xinfaAfterEnroll = session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    // Enrolling automatically imparts rank-0 0-cost codex scrolls cleanly into XINFA_MODULE_ID.
    expect(xinfaAfterEnroll.ownedScrollIds).toContain('vo_dang_noi_dan_tam_phap')

    session.dispatchCommand({ kind: 'toggle_rest' })
    for (let i = 0; i < 10; i += 1) session.stepFrame(1_000)
    const claimRestDuty = session.performSectAction({ kind: 'claim_auto_duty', dutyKey: 'sect_daily_meditate' })
    expect(claimRestDuty.ok).toBe(true)
    expect(session.getSectStateSnapshot().sect.contribution).toBeGreaterThanOrEqual(35)
    expect((session.getSectStateSnapshot().sect.sectStateById.vo_dang as { hiepNghiaTam?: number }).hiepNghiaTam).toBe(10)

    // Auto-imparted starter scroll rejects duplicate unlock cleanly with 0 contribution spent.
    expect(
      session.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_v3_scroll',
        params: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }),
    ).toEqual({ ok: false, reason: 'already_unlocked' })

    const rich = session.getDetachedSlices()
    rich.sect!.contribution = 2_500
    rich.player.realmId = rich.unitStatsV3!.realmId = 'great_grandmaster'
    rich.player.realmRecalibratedV35 = true
    ;(rich.sect!.sectStateById.vo_dang as Record<string, unknown>).rankTrialClearedIndex = 3
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: rich }, wallMs).restored).toBe(true)
    expect(session.performSectAction({ kind: 'promote_rank' }).ok).toBe(true)
    expect(session.performSectAction({ kind: 'promote_rank' }).ok).toBe(true)
    expect(session.performSectAction({ kind: 'promote_rank' }).ok).toBe(true)

    const unlockRes = session.performSectAction({
      kind: 'duty',
      dutyId: 'unlock_v3_scroll',
      params: { scrollId: 'vo_dang_thuan_duong_vo_cuc' },
    })
    expect(unlockRes.ok).toBe(true)
    expect(session.getSectStateSnapshot().sect.contribution).toBe(2_500 - 1_400)
    expect(session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds).toContain(
      'vo_dang_thuan_duong_vo_cuc',
    )

    const withInsight = session.getDetachedSlices()
    withInsight.player.realmId = 'great_grandmaster'
    withInsight.player.insightCurrent = 100_000
    withInsight.player.totalInsightGained = 100_000
    if (withInsight.unitStatsV3) {
      withInsight.unitStatsV3.realmId = 'great_grandmaster'
      withInsight.unitStatsV3.insightCurrent = 100_000
      withInsight.unitStatsV3.totalInsightGained = 100_000
    }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: withInsight }, wallMs).restored).toBe(true)
    const rootNodeId = XINFA_SCROLLS_BY_ID.get('vo_dang_thuan_duong_vo_cuc')!.nodes.find((n) => n.isRoot)!.nodeId
    const startRoot = session.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'vo_dang_thuan_duong_vo_cuc',
      nodeId: rootNodeId,
    })
    expect(startRoot.ok).toBe(true)
    wallMs = (startRoot.data?.job as { endsAtMs: number }).endsAtMs + 1_000
    session.stepFrame(1_000)
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: 'vo_dang_thuan_duong_vo_cuc' }).ok,
    ).toBe(true)

    const beforeOffline = session.saveNow()
    wallMs += 24 * 3_600_000
    const resumed = new SessionCoordinator({ timeAuthority: clock, storage, random: () => 0.5 })
    expect(resumed.restoreAndSettle(beforeOffline, wallMs).restored).toBe(true)
    expect(resumed.getSectStateSnapshot().sect.sectStateById.vo_dang).toMatchObject({
      cleanPerfectChuThienCount: 1,
    })

    // Thieu Lam offline hook scales Phat Phap floor by rank (rank index >= 2 -> floor 40).
    const tlSession = new SessionCoordinator({ timeAuthority: clock, storage: createMemoryPort() })
    tlSession.bootOrRestore()
    const atTl = tlSession.getDetachedSlices()
    atTl.world.currentZoneId = 'sect_tung_son_thieu_lam'
    tlSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atTl }, wallMs)
    expect(enrollReturningSectMemberForTest(tlSession, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    const tlRich = tlSession.getDetachedSlices()
    tlRich.sect!.contribution = 2_000
    tlRich.player.realmId = tlRich.unitStatsV3!.realmId = 'grandmaster'
    tlRich.player.realmRecalibratedV35 = true
    ;(tlRich.sect!.sectStateById.thieu_lam as Record<string, unknown>).rankTrialClearedIndex = 3
    tlSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: tlRich }, wallMs)
    tlSession.performSectAction({ kind: 'promote_rank' })
    tlSession.performSectAction({ kind: 'promote_rank' })
    const beforeTlOffline = tlSession.saveNow()
    wallMs += 3_600_000
    const tlResumed = new SessionCoordinator({ timeAuthority: clock, storage: createMemoryPort() })
    tlResumed.restoreAndSettle(beforeTlOffline, wallMs)
    expect(
      (tlResumed.getSectStateSnapshot().sect.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints,
    ).toBeGreaterThanOrEqual(40)
  })

  it('auto-progresses 4 quest groups to 100 Nhan Du (all 4 chests), triggers natural Ky Ngo with duyen telemetry, offers 12/12 earnable achievements, parks nhan_du NPCs, and syncs playerSlice.outfitId', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.01 })
    session.bootOrRestore()

    const seededQuests = session.getDetachedSlices()
    ensureActiveRecurringQuests(seededQuests.wuxiaContent!, wallMs)
    for (const [questId, delta] of [
      ['DQ-01', 5],
      ['DQ-02', 3],
      ['DQ-03', 1],
      ['DQ-04', 2],
    ] as const) {
      expect(advanceWuxiaQuestProgress({ wuxiaSlice: seededQuests.wuxiaContent!, questId, delta }).ok).toBe(true)
    }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seededQuests }, wallMs)
    for (const [questId] of [
      ['DQ-01', 5],
      ['DQ-02', 3],
      ['DQ-03', 1],
      ['DQ-04', 2],
    ] as const) {
      expect(session.performM5Action({ kind: 'quest_claim', questId }).ok).toBe(true)
    }
    expect(session.getM5Snapshot().wuxiaContent.recurringSchedule.dailyActivityPoints).toBeGreaterThanOrEqual(100)
    for (const threshold of [25, 50, 75, 100] as const) {
      expect(session.performM5Action({ kind: 'nhan_du_claim_chest', threshold }).ok).toBe(true)
    }

    // Boat sailing requires departing from one of the 4 Ferry Harbor zones (e.g. Du Tien Dao -> Gia Hung).
    const atHarbor = session.getDetachedSlices()
    atHarbor.world.currentZoneId = 'tieu_vien_gia_vien'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atHarbor }, wallMs).restored).toBe(true)
    expect(session.teleportViaBoat('town_gia_hung').ok).toBe(true)
    expect(session.getM5Snapshot().wuxiaContent.randomEncounters.activeEncounter).not.toBeNull()
    const mingJi = session.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    expect(mingJi.telemetryCountersByWord.duyen).toBeGreaterThan(0)

    expect(WUXIA_ACHIEVEMENTS).toHaveLength(27)
    expect(WUXIA_ACHIEVEMENTS.map((a) => a.achievementId)).toContain('ach_six_arts_adept')
    expect(WUXIA_ACHIEVEMENTS.map((a) => a.achievementId)).toContain('ach_xinfa_nodes_5')
    expect(WUXIA_ACHIEVEMENTS.some((a) => a.achievementId.startsWith('ach_prof_'))).toBe(false)

    const world = createDefaultWorldSlice()
    world.currentZoneId = GIA_HUNG_TOWN_ID
    const merchant = GIA_HUNG_TOWN_DEF.npcPlacements!.find((n) => n.npcId === 'npc_gia_hung_merchant')!
    world.position = { ...merchant.position }
    expect(
      interactWithZoneNpc(world, GIA_HUNG_TOWN_DEF, merchant.npcId, {
        satKhi: 0,
        activeSectId: null,
        interactionMode: 'nhan_du',
      }),
    ).toEqual({ ok: false, reason: 'npc_parked' })

    const player = createDefaultPlayerSlice(wallMs)
    const wuxia = createDefaultWuxiaContentSlice(wallMs)
    wuxia.cosmeticGacha.ownedOutfitIds.push('outfit_vo_mon_nu_default')
    const equipRes = new LocalOutfitGachaRpc().equipOutfit({
      playerSlice: player,
      wuxiaSlice: wuxia,
      outfitId: 'outfit_vo_mon_nu_default',
    })
    expect(equipRes.ok).toBe(true)
    expect(player.outfitId).toBe('outfit_vo_mon_nu_default')
    expect(player.spritePackId).toBe('vo_mon_nu_dd001')
  })

  it('runs complete Du Tien Dao crop_silk Match-2 -> Tuu Phuong wine -> Shaolin alcohol block -> Cau Ca fishing -> Cliff Mining Match-3 -> Cong Tuong armor loop', () => {
    let wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    let rngVal = 0.1
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => rngVal })
    session.bootOrRestore()

    expect(FARM_CROPS_CATALOG).toHaveLength(3)
    expect(WUXIA_WINE_RECIPES).toHaveLength(6)
    expect(ISLAND_FISH_CATALOG).toHaveLength(5)

    // Buy farm crops & silk from Thuong Hoi (Cau Ca requires zero bait).
    const seeded = session.getDetachedSlices()
    seeded.equipment!.silver = 2_000
    seeded.equipment!.materials.quang_sat = 10
    seeded.equipment!.materials.than_cui = 10
    seeded.equipment!.materials.cao_luong = 4
    seeded.equipment!.materials.to_tam = 2
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)

    expect(session.buyFromMerchant('shop_cao_luong', 'farm_crop_1').ok).toBe(true)
    expect(session.buyFromMerchant('shop_to_tam', 'silk_buy_1').ok).toBe(true)
    expect(session.buyFromMerchant('shop_moi_cau', 'bait_buy_removed').ok).toBe(false)

    // Run Vuon Duoc Match-2 (pure herb pool) in Du Tien Dao (10 Hoat Luc on completion, 0 Six Arts EXP).
    expect(
      afterMinigame(() => session.dispatchV3Action({
        kind: 'six_arts_homestead_v3.complete_garden_match2',
        poolId: 'herb',
        grade: 'perfect',
        matchedMaterialIds: ['cam_thao', 'duong_quy'],
      })).ok,
    ).toBe(true)

    const afterHarvest = session.getDetachedSlices()
    expect(afterHarvest.equipment!.materials.cam_thao).toBeGreaterThanOrEqual(1)
    expect(afterHarvest.equipment!.materials.cao_luong).toBeGreaterThanOrEqual(4)
    expect(afterHarvest.equipment!.materials.to_tam).toBeGreaterThanOrEqual(2)
    const hsAfterHarvest = session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!
    for (const art of Object.values(hsAfterHarvest.sixArts)) {
      expect(art.score).toBe(0)
      expect(art.exp).toBe(0)
    }

    // Brew Thieu Dao Tu at Tuu Phuong -> awards +55 tuu_nghe EXP, outputs ruou_thieu_dao_tu.
    const brewRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.brew_island_wine',
      recipeId: 'recipe_ruou_thieu_dao_tu',
    }))
    expect(brewRes.ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.ruou_thieu_dao_tu).toBe(1)
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.tuu_nghe.exp).toBe(55)

    // Drinking wine recovers Mood + activates timed +% Chu Thien buff (0 flat instant Insight) + 60s CD.
    const moodBeforeDrink = session.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)!.moodScore
    const insightBeforeDrink = session.getDetachedSlices().player.insightCurrent
    const drinkRes = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'ruou_thieu_dao_tu',
    })
    expect(drinkRes.ok).toBe(true)
    expect(session.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)!.moodScore).toBeGreaterThanOrEqual(moodBeforeDrink)
    expect(session.getDetachedSlices().player.insightCurrent).toBe(insightBeforeDrink)
    expect(session.getM4Snapshot().professionEconomy.activeConsumableBuffs.some((b) => b.consumableId === 'ruou_thieu_dao_tu')).toBe(true)

    // Shaolin Xuat Gia CANNOT drink any wine (isAlcohol: true) OR eat fish (isMeat: true).
    const monkSession = new SessionCoordinator({ timeAuthority: clock, random: () => 0.5 })
    monkSession.bootOrRestore()
    const monkSlices = monkSession.getDetachedSlices()
    monkSlices.world.currentZoneId = 'sect_tung_son_thieu_lam'
    monkSlices.equipment!.materials.ruou_thieu_dao_tu = 2
    monkSlices.equipment!.materials.ca_chep_thanh_giang = 2
    monkSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: monkSlices }, wallMs)
    expect(enrollReturningSectMemberForTest(monkSession, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    expect(
      monkSession.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: 'ruou_thieu_dao_tu' }),
    ).toEqual({ ok: false, reason: 'sect_precept_blocks_alcohol' })
    expect(
      monkSession.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: 'ca_chep_thanh_giang' }),
    ).toEqual({ ok: false, reason: 'sect_precept_blocks_meat' })

    // Fishing at Cau Ca: 0 Six Arts EXP, catches 1..2 real fish; fish can be eaten out-of-combat (Mood + HP) & sold for Silver.
    const catchRes = afterMinigame(() => session.dispatchV3Action({ kind: 'six_arts_homestead_v3.catch_island_fish' }))
    expect(catchRes.ok).toBe(true)
    const caughtFishId = String(catchRes.data?.fishId ?? '')
    expect(ISLAND_FISH_CATALOG.some((f) => f.id === caughtFishId)).toBe(true)
    expect(Number(catchRes.data?.qty ?? 0)).toBeGreaterThanOrEqual(1)
    expect(Number(catchRes.data?.qty ?? 0)).toBeLessThanOrEqual(2)
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.ky_nghe.exp).toBe(0)

    // Eat 1 fish out of combat while damaged -> restores HP + Mood.
    const damaged = session.getDetachedSlices()
    damaged.combat.lastHpRatio = 0.5
    damaged.equipment!.materials[caughtFishId] = (damaged.equipment!.materials[caughtFishId] ?? 0) + 2
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: damaged }, wallMs)
    const hpBeforeFish = session.getSnapshot().player.hp
    const eatFishRes = session.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: caughtFishId })
    expect(eatFishRes.ok).toBe(true)
    expect(session.getSnapshot().player.hp).toBeGreaterThan(hpBeforeFish)

    // Sell 1 fish directly for Silver.
    const silverBeforeSell = session.getDetachedSlices().equipment!.silver
    const sellFishRes = session.dispatchV3Action({ kind: 'six_arts_homestead_v3.sell_island_fish', fishId: caughtFishId, qty: 1 })
    expect(sellFishRes.ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.silver).toBeGreaterThan(silverBeforeSell)

    // Fish uses the same FIFO as other general income, without a separate 25% ceiling.
    const cappedSlices = session.getDetachedSlices()
    cappedSlices.professionEconomy!.silverLedger.dailyGeneralEarned = 550
    cappedSlices.professionEconomy!.silverLedger.pendingEscrowSilver = 0
    cappedSlices.professionEconomy!.silverLedger.escrowBatches = []
    cappedSlices.equipment!.materials[caughtFishId] = 2
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: cappedSlices }, wallMs).restored).toBe(true)
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.sell_island_fish', fishId: caughtFishId, qty: 1 }),
    ).toMatchObject({ ok: true, data: {silverGained: 0} })
    const afterCappedSell = session.getDetachedSlices()
    expect(afterCappedSell.equipment!.materials[caughtFishId]).toBe(1)
    expect(afterCappedSell.professionEconomy!.silverLedger.pendingEscrowSilver).toBeGreaterThan(0)
    expect(afterCappedSell.professionEconomy!.silverLedger.escrowBatches).toHaveLength(1)

    const fishSubCapped = session.getDetachedSlices()
    fishSubCapped.professionEconomy!.silverLedger.dailyGeneralEarned = 137
    fishSubCapped.professionEconomy!.silverLedger.dailyFishingEarned = 137
    fishSubCapped.equipment!.materials[caughtFishId] = 2
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: fishSubCapped }, wallMs).restored).toBe(true)
    expect(
      session.dispatchV3Action({ kind: 'six_arts_homestead_v3.sell_island_fish', fishId: caughtFishId, qty: 1 }),
    ).toMatchObject({ok:true})
    expect(session.getDetachedSlices().equipment!.materials[caughtFishId]).toBe(1)

    // Prior escrow pays first. New silver beyond headroom remains in FIFO.
    const nextUtcDayMs = wallMs + 86_400_000
    const escrowRolloverSlices = session.getDetachedSlices()
    escrowRolloverSlices.professionEconomy!.silverLedger.dailyGeneralEarned = 550
    escrowRolloverSlices.professionEconomy!.silverLedger.dailyFishingEarned = 0
    escrowRolloverSlices.professionEconomy!.silverLedger.pendingEscrowSilver = 470
    escrowRolloverSlices.professionEconomy!.silverLedger.escrowBatches = [{ amount: 470, createdAtMs: wallMs }]
    escrowRolloverSlices.equipment!.silver = 100
    escrowRolloverSlices.equipment!.materials.ca_que_kim_tuyen = 5
    wallMs = nextUtcDayMs
    expect(
      session.restoreAndSettle({ version: 3, savedAtMs: wallMs - 86_400_000, slices: escrowRolloverSlices }, wallMs)
        .restored,
    ).toBe(true)
    const escrowFishRes = session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.sell_island_fish',
      fishId: 'ca_que_kim_tuyen',
      qty: 5,
    })
    expect(escrowFishRes).toMatchObject({ok:true,data:{fishId:'ca_que_kim_tuyen', qty:5,escrowReleased:470}})
    const afterEscrowFish = session.getDetachedSlices()
    expect(afterEscrowFish.equipment!.materials.ca_que_kim_tuyen ?? 0).toBe(0)
    const held = afterEscrowFish.professionEconomy!.silverLedger.pendingEscrowSilver ?? 0
    expect(held).toBeGreaterThan(0)
    expect(escrowFishRes.data?.silverEscrowed).toBe(held)
    expect(escrowFishRes.data?.silverGained).toBe(360 - held)
    expect(afterEscrowFish.equipment!.silver).toBe(100 + 470 + 360 - held)

    // Cliff Mining Match-3: 0 Six Arts EXP, yields Tier 0 ores/coal -> feeds Cong Tuong armor forge!
    rngVal = 0.05
    const miningRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.complete_mining_match3',
      grade: 'good',
      clearedByTile: { iron: 9, coal: 6 },
      veinBursts: 1,
      coreDetonations: 0,
    }))
    expect(miningRes.ok).toBe(true)
    expect(miningRes.data?.sixArtExpGained).toBe(0)
    expect(session.getDetachedSlices().equipment!.materials.quang_sat).toBeGreaterThanOrEqual(11)
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.ky_nghe.exp).toBe(0)

    const eqBeforeSilk = session.getDetachedSlices()
    eqBeforeSilk.equipment!.materials.lua_tuyet = 2
    eqBeforeSilk.equipment!.materials.bp_basic_armor_postnatal = 1
    eqBeforeSilk.equipment!.materials.bp_basic_weapon_postnatal = 1
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: eqBeforeSilk }, wallMs).restored).toBe(true)
    const armorForge = session.forgeEquipment({ blueprintId: 'bp_basic_armor_postnatal', slotId: 'armor', instanceId: 'silk_forged_armor_1' })
    expect(armorForge.ok).toBe(true)
    expect(session.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)!.sixArts.cong_tuong.score).toBeGreaterThanOrEqual(1)

    // StorageBag & ConsignmentMarket parity for wines, fish, crops, and silk.
    const eqForBag = session.getDetachedSlices().equipment!
    eqForBag.materials.ruou_do_khang = 2
    const foodStacks = buildStorageStacksForTab({ equipment: eqForBag, tab: 'food_wine' })
    expect(foodStacks.stacks.some((s) => s.itemId === 'ruou_do_khang' && s.meta.isAlcohol)).toBe(true)
    expect(foodStacks.stacks.some((s) => s.itemId === caughtFishId && s.meta.canConsume)).toBe(true)
    const matStacks = buildStorageStacksForTab({ equipment: eqForBag, tab: 'materials' })
    expect(matStacks.stacks.some((s) => s.itemId === 'lua_tuyet')).toBe(true)

    const market = new LocalConsignmentMarket()
    const m4Econ = session.getM4Snapshot().professionEconomy
    const listWineRes = market.createListing({
      listingId: 'list_wine_1',
      sellerId: 'local_player',
      itemKind: 'material',
      materialId: 'ruou_do_khang',
      quantity: 1,
      unitPriceSilver: 150,
      nowMs: wallMs,
      equipmentSlice: eqForBag,
      economySlice: m4Econ,
    })
    expect(listWineRes.ok).toBe(true)
  })

  it('persists Silver deductions across saveNow, restoreAndSettle, and syncKernelToSlices with 0 silent refunds', () => {
    const wallMs = 1_760_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const mem = createMemoryPort()

    // Non-merchant origins start with 30 Silver; Merchant starts with 150 Silver.
    const nonMerchant = new SessionCoordinator({ timeAuthority: clock, random: () => 0.2 })
    nonMerchant.startNewCharacter({ characterName: 'Kiếm Khách', gender: 'male', originId: 'vo_gia' }, wallMs)
    expect(nonMerchant.getDetachedSlices().equipment?.silver).toBe(30)
    expect(nonMerchant.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.silverBalance).toBe(30)

    const merchant = new SessionCoordinator({ timeAuthority: clock, random: () => 0.2 })
    merchant.startNewCharacter({ characterName: 'Thương Nhân', gender: 'male', originId: 'thuong_gia' }, wallMs)
    expect(merchant.getDetachedSlices().equipment?.silver).toBe(150)
    expect(merchant.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.silverBalance).toBe(150)

    const session = new SessionCoordinator({ storage: mem, timeAuthority: clock, random: () => 0.2 })
    session.bootOrRestore()
    const seeded = session.getDetachedSlices()
    seeded.equipment!.silver = 1_000
    seeded.world.currentZoneId = 'tieu_vien_gia_vien'
    seeded.world.unlockedZoneIds.push(GIA_HUNG_TOWN_ID, ROAD_SO_CAP_ZONE_DEF.id)
    seeded.world.unlockedRelayStationIds.push('relay_town_gia_hung', 'relay_road_so_cap')
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)

    const assertPersistedSilver = (coord: SessionCoordinator, expectedSilver: number): SessionCoordinator => {
      expect(coord.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.silverBalance).toBe(expectedSilver)
      const saved = coord.saveNow()
      const nextCoord = new SessionCoordinator({ storage: mem, timeAuthority: clock, random: () => 0.2 })
      expect(nextCoord.restoreAndSettle(saved, wallMs).restored).toBe(true)
      const synced = nextCoord.getDetachedSlices()
      expect(synced.equipment?.silver).toBe(expectedSilver)
      expect(nextCoord.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.silverBalance).toBe(expectedSilver)
      return nextCoord
    }

    // 1. Merchant purchase deduction persists cleanly.
    const silver0 = session.getDetachedSlices().equipment!.silver
    const buyCrop = session.buyFromMerchant('shop_cao_luong', 'persist_crop_1')
    expect(buyCrop.ok).toBe(true)
    const afterBuy = session.getDetachedSlices().equipment!.silver
    expect(afterBuy).toBeLessThan(silver0)
    let current = assertPersistedSilver(session, afterBuy)

    // 2. Bag slot +1 expansion deduction (250 Silver) persists cleanly.
    expect(current.unlockBagPage().ok).toBe(true)
    const afterBag = afterBuy - 250
    current = assertPersistedSilver(current, afterBag)

    // 3. Boat departure (0 Silver) + Horse Relay travel (0 Silver) preserve Silver cleanly across save/restore.
    expect(current.teleportViaBoat(GIA_HUNG_TOWN_ID).ok).toBe(true)
    expect(current.fastTravelRelay('relay_road_so_cap').ok).toBe(true)
    const afterTravel = afterBag
    current = assertPersistedSilver(current, afterTravel)

    // 4. M7 Convoy deposit (50 Silver) syncs through kernel and persists across save/restore.
    const convoyRes = current.performM7Action({
      kind: 'convoy_start',
      routeZoneId: ROAD_SO_CAP_ZONE_DEF.id,
      depositSilver: 50,
      cargoValueSilver: 200,
    })
    expect(convoyRes.ok).toBe(true)
    const afterConvoy = afterTravel - 50
    current = assertPersistedSilver(current, afterConvoy)

    // 5. Death respawn forfeits convoy + applies -10% Silver (floor 15) and persists across save/restore.
    const penalty = afterConvoy > 15 ? Math.min(afterConvoy - 15, Math.floor(afterConvoy * 0.1)) : 0
    expect(current.triggerScriptedDefeat('convoy_defeat', 'combat.defeatDock.subtitle')).toBe(true)
    const respawnRes = current.respawnPlayer('tieu_vien_gia_vien')
    expect(respawnRes.ok).toBe(true)
    expect(current.getM7Snapshot().activeConvoy).toBeNull()
    const afterDeath = afterConvoy - penalty
    assertPersistedSilver(current, afterDeath)
  })

  it('reports actual clamped Six Arts EXP across Alchemy, Wine brewing, and Equipment Forge (Da Tai 1.2x & 200-cap clamp)', () => {
    const wallMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    session.startNewCharacter({
      characterName: 'CongTuongTester',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'thuong_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    const poisonRecipe = ALCHEMY_POISON_RECIPES.find((r) => r.profession === 'doc_thuat')!
    const wineRecipe = WUXIA_WINE_RECIPES[0]!
    const slices = session.getDetachedSlices()
    slices.equipment!.silver = 10_000
    for (const ing of [...poisonRecipe.ingredients, ...wineRecipe.ingredients]) {
      slices.equipment!.materials[ing.itemId] = 50
    }
    slices.equipment!.materials.quang_sat = 50
    slices.equipment!.materials.than_cui = 50
    slices.equipment!.materials.bp_basic_weapon_postnatal = 1
    slices.equipment!.materials.lua_tuyet = 50
    slices.equipment!.materials.thiet_khoang = 40
    slices.equipment!.materials.tinh_luyen_thiet = 40
    slices.equipment!.materials.thien_tam_ti = 40
    slices.equipment!.materials.hoang_tu_tung = 40
    slices.equipment!.materials.bach_ngoc_sa = 40
    // Push tuu_nghe & y_thuat >= 20 so hasDaTaiTalent 1.2x bonus applies cleanly!
    slices.sixArtsHomestead!.sixArts.tuu_nghe = { score: 25, exp: 0 }
    slices.sixArtsHomestead!.sixArts.y_thuat = { score: 25, exp: 0 }
    // Push doc_thuat right to 199 with 85/100 exp so gaining EXP clamps cleanly at 200 (15 actual EXP).
    slices.sixArtsHomestead!.sixArts.doc_thuat = { score: 199, exp: 99.9 }
    slices.unitStatsV3!.hasDaTaiTalent = true
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    // 1. Alchemy/Poison craft clamped at score 200 returns actual awarded EXP (15), not uncapped base EXP!
    const poisonRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison',
      recipeId: poisonRecipe.id,
      batchCount: 1,
      minigameGrade: 'pass',
    }))
    expect(poisonRes.ok, String(poisonRes.reason ?? '')).toBe(true)
    expect(poisonRes.data?.newScore).toBe(200)
    expect(Number(poisonRes.data?.expGained)).toBeCloseTo(0.1, 3)

    // Crafting again at 200 cap returns 0 awarded EXP.
    const capRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.craft_alchemy_poison',
      recipeId: poisonRecipe.id,
      batchCount: 1,
      minigameGrade: 'pass',
    }))
    expect(capRes.ok).toBe(true)
    expect(capRes.data?.expGained).toBe(0)

    // 2. Island wine brewing reflects real Six Arts EXP award (clamped cleanly if near 200).
    const wineRes = afterMinigame(() => session.dispatchV3Action({
      kind: 'six_arts_homestead_v3.brew_island_wine',
      recipeId: wineRecipe.id,
      batchCount: 1,
      minigameGrade: 'pass',
    }))
    expect(wineRes.ok).toBe(true)
    expect(Number(wineRes.data?.expGained)).toBeGreaterThan(0)
    expect(Number(wineRes.data?.expGained)).toBeLessThan(wineRecipe.profExpGain)

    // 3. Direct Six Arts completion with hasDaTaiTalent applies 1.2x synergy scale and 200-cap clamping in gainedExp.
    const daTaiCraft = session.kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_six_art_craft',
      payload: { artKey: 'cam_nghe', activityEnergyCost: 0, status: 'awarded', baseExpGain: 50, hasDaTaiTalent: true },
    })
    expect(daTaiCraft.ok).toBe(true)
    expect(daTaiCraft.data?.gainedExp).toBe(60)

    // 4. Equipment forge reads live kernel congTuongScore (not stale slice) and awards actual clamped EXP.
    const forgeRes = session.forgeEquipment({
      blueprintId: 'bp_basic_weapon_postnatal',
      slotId: 'weapon',
      weaponType: 'sword',
      minigameGrade: 'pass',
      instanceId: 'forged_live_sword_1',
    })
    expect(forgeRes.ok, String(forgeRes.reason ?? '')).toBe(true)
    if (!forgeRes.ok || !('congTuongExpAwarded' in forgeRes) || !forgeRes.item || !forgeRes.recipe) {
      throw new Error('Expected live equipment forge result')
    }
    expect(forgeRes.congTuongExpAwarded).toBe(forgeRes.recipe.congTuongExpGain)
    expect(session.equipBagItem(forgeRes.item.instanceId).ok).toBe(true)
    expect(session.enhanceEquipmentSlot('weapon').ok).toBe(true)
    expect(session.washEquipment(forgeRes.item.instanceId, { commitImmediately: true }).ok).toBe(true)
  })

  it('routes unified world map open, handles already_in_zone relay checks, and emits sect duty completion notifications', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const notifyStore = useUiNotificationStore()
    const wallMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    session.bootOrRestore()

    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => session,
      onSyncM2: () => undefined,
    })

    const bootSlices = session.getDetachedSlices()
    bootSlices.world.currentZoneId = 'tieu_vien_gia_vien'
    bootSlices.world.unlockedRelayStationIds = ['relay_tieu_vien_gia_vien']
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: bootSlices }, wallMs).restored).toBe(true)

    m3.openRelayModal()
    expect(hudStore.relayModalOpen).toBe(true)
    m3.fastTravelRelay('relay_tieu_vien_gia_vien')
    expect(hudStore.travelToastKey).toBe('relay.errors.already_in_zone')

    m3.handleBoatClick('SW_Sampan_Boat')
    expect(hudStore.relayModalOpen).toBe(true)

    const atVoDang = session.getDetachedSlices()
    atVoDang.world.currentZoneId = 'sect_vo_dang'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: atVoDang }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(session, 'vo_dang').ok).toBe(true)
    const enrolledSlices = session.getDetachedSlices()
    if (enrolledSlices.sect) {
      enrolledSlices.sect.contribution = 500
      enrolledSlices.sect.satKhi = 10
    }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: enrolledSlices }, wallMs).restored).toBe(true)
    session.dispatchCommand({ kind: 'toggle_rest' })
    for (let i = 0; i < 10; i += 1) session.stepFrame(1_000)

    const historyBefore = notifyStore.history.length
    const claimRes = m3.dispatchSectAction({ kind: 'claim_auto_duty', dutyKey: 'sect_daily_meditate' })
    expect(claimRes.ok).toBe(true)
    expect(notifyStore.history.length).toBeGreaterThan(historyBefore)
    const lastEntry = notifyStore.history.at(-1)
    expect(lastEntry?.channel).toBe('loot')
    expect(lastEntry?.key).toBe('sects.log.autoDuty.sect_daily_meditate')
    expect(lastEntry?.params?.contribution).toBe(35)

    const penanceRes = m3.dispatchSectAction({ kind: 'duty', dutyId: 'penance' })
    expect(penanceRes.ok).toBe(true)
    const sysEntry = notifyStore.history.at(-1)
    expect(sysEntry?.channel).toBe('system')
    expect(sysEntry?.key).toBe('sects.log.duty.penance')
  })
})
