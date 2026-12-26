// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import SectPanel from '../../../../components/sect/SectPanel.vue'
import { THIEU_LAM_ZONE_DEF } from '../../../../data/maps/thieuLamZoneManifest'
import { resolveNpcDialogueProfile } from '../../../../data/npcs/npcDialogueRegistry'
import en from '../../../../locales/en.json'
import viLocale from '../../../../locales/vi.json'
import { sectSliceValidator } from '../../../../services/save/slices/sectSlice'
import { TimeAuthority } from '../../../idle/TimeAuthority'
import { SessionCoordinator } from '../../../orchestration/SessionCoordinator'
import { ensureM2SlicesPresent } from '../../../orchestration/SessionM2Actions'
import { ensureSectSlicePresent, execGetSectStateSnapshot, execPerformSectAction } from '../../../orchestration/SessionM3Actions'
import { ensureM4SlicesPresent } from '../../../orchestration/SessionM4Actions'
import { ensureM5SlicePresent } from '../../../orchestration/SessionM5Actions'
import {
  acceptWuxiaQuest,
  advanceWuxiaQuestProgress,
  claimWuxiaQuest,
  getActiveSectQuestGuidance,
} from '../../../quest/WuxiaQuestSystem'
import type { RewardApplicationContext } from '../../../quest/WuxiaRewardApplier'
import { createInitialWeaponMasteries, type Layer0WeaponMasteries } from '../../../stats/CompactRealmCaps'
import { isZonePointBlocked } from '../../../world/WorldMovementSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import { evaluateShaolinPhatPhapGauge, thieuLamModule, THIEU_LAM_SECT_QUESTS, type ShaolinPersistedState } from './thieuLamModule'

function mountUi(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return { host, unmount: () => { app.unmount(); host.remove() } }
}

function createShaolinQuestHarness() {
  let nowMs = 1_780_000_000_000
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    random: () => 0.5,
  })
  coord.bootOrRestore()
  const slices = coord.getDetachedSlices()
  slices.world.currentZoneId = 'sect_tung_son_thieu_lam'
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const sectSlice = ensureSectSlicePresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const registry = createDefaultMartialSectRegistry()
  const ownedScrollIds: string[] = []
  const activePassiveIds: string[] = []
  const weaponMasteries: Layer0WeaponMasteries = createInitialWeaponMasteries()
  const npcAffinityById: Record<string, number> = {}

  // Seed plentiful clean crafting materials for quest submissions
  Object.assign(equipment.materials, {
    thanh_tam_tra: 30,
    thong_mach_dan: 30,
    tinh_hoa_bao_the: 10,
    com_chay_tinh_tam: 20,
    go_tho: 60,
    than_cui: 30,
    go_than: 20,
    tinh_luyen_thiet: 20,
    doan_bao_thach: 20,
  })

  const buildCtx = (): RewardApplicationContext => ({
    playerSlice: slices.player,
    progressionSlice: progression,
    equipmentSlice: equipment,
    economySlice: professionEconomy,
    wuxiaSlice,
    combatSlice: slices.combat,
    sectSlice,
    sectRegistry: registry,
    ownedScrollIds,
    activePassiveIds,
    onUnlockScroll: (id) => {
      if (!ownedScrollIds.includes(id)) ownedScrollIds.push(id)
    },
    weaponMasteries,
    npcAffinityById,
    nowMs,
  })

  const runQuest = (questId: string, stepChoices?: Readonly<Record<number, string>>) => {
    const def = registry.findSectQuest(questId)!
    expect(def, `Missing quest ${questId}`).toBeDefined()
    const acc = acceptWuxiaQuest({ questId, nowMs, rewardCtx: buildCtx(), activeSectId: sectSlice.activeSectId })
    expect(acc, `Accept failed for ${questId}: ${acc.reason}`).toEqual({ ok: true })
    def.steps.forEach((step, idx) => {
      const choiceId = stepChoices?.[idx] ?? step.choices?.find((c) => !c.wrongDoctrineRetryNodeId)?.choiceId
      const adv = advanceWuxiaQuestProgress({
        wuxiaSlice,
        questId,
        delta: step.targetCount,
        ...(choiceId ? { branchId: choiceId } : {}),
        rewardCtx: buildCtx(),
      })
      expect(adv.ok, `Step ${idx} (${step.stepId}) failed on ${questId}: ${adv.reason}`).toBe(true)
    })
    const clm = claimWuxiaQuest({ questId, currentZoneId: slices.world.currentZoneId, rewardCtx: buildCtx() })
    expect(clm.ok, `Claim failed for ${questId}: ${clm.reason}`).toBe(true)
    return clm
  }

  return {
    slices, progression, equipment, professionEconomy, sectSlice, wuxiaSlice, registry,
    ownedScrollIds, activePassiveIds, weaponMasteries, npcAffinityById,
    advanceClock: (ms: number) => { nowMs += ms },
    getNow: () => nowMs,
    buildCtx,
    runQuest,
  }
}

describe('Thieu Lam 23 Sect Quests, Dat Ma Dong, 5 Masters & Sanctum UI (Batch C)', () => {
  it('registers all 23 quests (SQ-TL-01 .. SQ-TL-19D), keeps Tay Tuy Kinh out of Tang Kinh Cac, verifies Dat Ma Dong walkability, and wires 5-port 1-HP spar NPCs', () => {
    expect(THIEU_LAM_SECT_QUESTS).toHaveLength(23)
    const ids = THIEU_LAM_SECT_QUESTS.map((q) => q.questId)
    expect(new Set(ids).size).toBe(23)
    expect(ids[0]).toBe('SQ-TL-01')
    expect(ids[22]).toBe('SQ-TL-19D')

    // Tay Tuy Kinh is canonical for Thieu Lam scroll counting, NEVER sold in Tang Kinh Cac v3CodexScrolls
    expect(thieuLamModule.heartMethods.v3CodexScrolls).toHaveLength(14)
    expect(thieuLamModule.heartMethods.v3CodexScrolls?.some((s) => s.scrollId === 'thieu_lam_tay_tuy_kinh')).toBe(false)
    expect(thieuLamModule.heartMethods.canonicalV3ScrollIds).toContain('thieu_lam_tay_tuy_kinh')

    // Every step across all 23 quests declares valid [F] guidance coordinates and 0 bad economy rewards
    for (const q of THIEU_LAM_SECT_QUESTS) {
      expect(q.steps.length).toBeGreaterThanOrEqual(1)
      expect(q.rewards.outfitTokens ?? 0).toBe(0)
      expect(q.rewards.cosmeticSilk ?? 0).toBe(0)
      for (const s of q.steps) {
        expect(s.guidance.zoneId.length).toBeGreaterThan(0)
        expect(s.guidance.targetId.length).toBeGreaterThan(0)
      }
    }

    // Verify landmark_thieu_lam_dat_ma_dong exists in thieuLamZoneManifest and sits on walkable ground
    const datMaLandmark = THIEU_LAM_ZONE_DEF.landmarks?.find((l) => l.landmarkId === 'landmark_thieu_lam_dat_ma_dong')
    expect(datMaLandmark).toBeDefined()
    expect(
      isZonePointBlocked(THIEU_LAM_ZONE_DEF, datMaLandmark!.position.x, datMaLandmark!.position.y),
    ).toBe(false)

    // Verify all 5 Shaolin Masters resolve dedicated 5-port profiles with stopAtHp: 1 sparConfig
    for (const npcId of [
      'npc_thieu_lam_huyen_tu',
      'npc_thieu_lam_huyen_tich',
      'npc_thieu_lam_huyen_kho',
      'npc_thieu_lam_kho_tue',
      'npc_thieu_lam_tao_dia_tang',
    ]) {
      const prof = resolveNpcDialogueProfile(npcId)
      expect(prof.isFallback).not.toBe(true)
      expect(prof.giftPreferences.enabled).toBe(true)
      expect(prof.sparConfig).toMatchObject({ enabled: true, stopAtHp: 1 })
    }
  })

  it('completes full Xuat Gia journey (SQ-TL-01 -> SQ-TL-19D), verifies duplicateScrollFallbackReward on SQ-TL-15..18B, and earns Tay Tuy Kinh + -2 Le Khi relief', () => {
    const h = createShaolinQuestHarness()
    h.slices.player.realmId = 'grandmaster'

    // SQ-TL-01 (choice_persuade mercy vow) -> SQ-TL-02 (retry wrong vow, then join Xuat Gia with 25 + 5 = 30 Phat Phap)
    h.runQuest('SQ-TL-01', { 1: 'choice_persuade' })
    expect(acceptWuxiaQuest({ questId: 'SQ-TL-02', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: null }).ok).toBe(true)
    const retry = advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-02', branchId: 'choice_vow_hegemony', rewardCtx: h.buildCtx() })
    expect(retry).toMatchObject({ ok: true, retryNodeId: 'tl02_retry_vow', currentStepIndex: 0 })
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-02', branchId: 'choice_vow_protect_life', rewardCtx: h.buildCtx() })
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-02', rewardCtx: h.buildCtx() })
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-02', branchId: 'choice_join_xuat_gia', rewardCtx: h.buildCtx() })
    expect(claimWuxiaQuest({ questId: 'SQ-TL-02', currentZoneId: 'sect_tung_son_thieu_lam', rewardCtx: h.buildCtx() }).ok).toBe(true)

    expect(h.sectSlice.activeSectId).toBe('thieu_lam')
    expect(h.sectSlice.rankId).toBe('tl_sa_di')
    expect(h.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')
    const st = () => h.sectSlice.sectStateById.thieu_lam as unknown as ShaolinPersistedState
    expect(st().phatPhapPoints).toBe(30)

    // Daily & Weekly commissions SQ-TL-10, SQ-TL-11, SQ-TL-12
    h.runQuest('SQ-TL-10')
    h.runQuest('SQ-TL-11')
    h.runQuest('SQ-TL-12', { 1: 'choice_alms_rations' })

    // Rank trials 0 -> 1 -> 2 -> 3
    h.ownedScrollIds.push('bk_tl_la_han_quyen')
    h.sectSlice.contribution = 350
    st().phatPhapPoints = 50
    h.runQuest('SQ-TL-03')
    expect(h.sectSlice.rankId).toBe('tl_tang_nhan_la_han')
    expect(st().woodenDummyCleared).toBe(true)

    h.sectSlice.contribution = 950
    st().phatPhapPoints = 72
    h.runQuest('SQ-TL-04', { 2: 'choice_redeem_compassion' })
    expect(h.sectSlice.rankId).toBe('tl_tang_luc_dat_ma')

    // Tao Dia Tang 3-chapter story SQ-TL-07 -> SQ-TL-08 -> SQ-TL-09
    h.runQuest('SQ-TL-07')
    h.activePassiveIds.push('passive_tl_kim_cang_no_muc') // weight 2 -> load 30, PhatPhap >= 82 -> margin >= 52 >= 15
    h.runQuest('SQ-TL-08')
    h.runQuest('SQ-TL-09')
    expect(h.wuxiaSlice.unlockedTitleIds).toContain('title_thieu_lam_bo_de_vo_tuong')
    expect(h.npcAffinityById.npc_thieu_lam_tao_dia_tang).toBeGreaterThanOrEqual(60)

    // Rank 3 trial SQ-TL-05 (blocked below great_grandmaster, clears at great_grandmaster)
    h.sectSlice.contribution = 2_100
    st().phatPhapPoints = 92
    expect(acceptWuxiaQuest({ questId: 'SQ-TL-05', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: 'thieu_lam' })).toEqual({
      ok: false,
      reason: 'realm_requirement_unmet',
    })
    h.slices.player.realmId = 'great_grandmaster'
    h.runQuest('SQ-TL-05')
    expect(h.sectSlice.rankId).toBe('tl_thu_toa_duong')

    // Pre-own Tang Kinh Cac scrolls to verify duplicateScrollFallbackReward on SQ-TL-15, 16, 17, 18B
    h.ownedScrollIds.push(
      'bk_tl_nhat_vi_do_giang',
      'thieu_lam_cuu_duong_cong',
      'bk_tl_phong_ma_truong',
      'bk_tl_phuc_ma_thap_bat_con',
      'thieu_lam_dich_can_kinh',
    )
    h.weaponMasteries.con = 65

    const c15Before = h.sectSlice.contribution
    expect(h.runQuest('SQ-TL-15').duplicateScrollFallbackApplied).toBe(true)
    expect(h.sectSlice.contribution).toBe(c15Before + 220)

    const c16Before = h.sectSlice.contribution
    expect(h.runQuest('SQ-TL-16').duplicateScrollFallbackApplied).toBe(true)
    expect(h.sectSlice.contribution).toBe(c16Before + 500)

    const c17Before = h.sectSlice.contribution
    expect(h.runQuest('SQ-TL-17', { 0: 'choice_tran_con' }).duplicateScrollFallbackApplied).toBe(true)
    expect(h.sectSlice.contribution).toBe(c17Before + 750)

    h.runQuest('SQ-TL-18A')
    const c18Before = h.sectSlice.contribution
    expect(h.runQuest('SQ-TL-18B', { 0: 'choice_unattached_flow' }).duplicateScrollFallbackApplied).toBe(true)
    expect(h.sectSlice.contribution).toBe(c18Before + 900)

    // Epic 4-Chapter Dat Ma Dien Bich -> Tay Tuy Kinh (SQ-TL-19A .. SQ-TL-19D)
    expect(acceptWuxiaQuest({ questId: 'SQ-TL-19A', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: 'thieu_lam' }).ok).toBe(true)
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-19A', rewardCtx: h.buildCtx() })
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-19A', rewardCtx: h.buildCtx() })
    expect(getActiveSectQuestGuidance(h.wuxiaSlice, 'SQ-TL-19A', h.registry)?.targetId).toBe('landmark_thieu_lam_dat_ma_dong')
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-TL-19A', rewardCtx: h.buildCtx() })
    expect(claimWuxiaQuest({ questId: 'SQ-TL-19A', currentZoneId: 'sect_tung_son_thieu_lam', rewardCtx: h.buildCtx() }).ok).toBe(true)

    h.runQuest('SQ-TL-19B')
    h.runQuest('SQ-TL-19C')
    h.runQuest('SQ-TL-19D')

    expect(h.ownedScrollIds).toContain('thieu_lam_tay_tuy_kinh')
    expect(h.wuxiaSlice.unlockedTitleIds).toContain('title_thieu_lam_dat_ma_chan_truyen')

    // Equipping passive_tl_tay_tuy_phat_mao reduces effectiveLeKhiWeight by -2 (from 4 -> 2, saving 30 Le Khi load)
    const snapWithout = evaluateShaolinPhatPhapGauge(st(), 0, 4, h.getNow(), [])
    const snapWith = evaluateShaolinPhatPhapGauge(st(), 0, 4, h.getNow(), ['passive_tl_tay_tuy_phat_mao'])
    expect(snapWithout.secondaryValue).toBe(4)
    expect(snapWith.secondaryValue).toBe(2)
    expect(snapWith.marginValue - snapWithout.marginValue).toBe(30)
  })

  it('lets Tuc Gia Rank 3 (45/45 Phat Phap) earn Tay Tuy Kinh, supports SQ-TL-06 ordination, SQ-TL-13 penance, SQ-TL-14 lawful exit keeping scrolls, legacy save inference & Sanctum [F] buttons', async () => {
    const h = createShaolinQuestHarness()
    h.slices.player.realmId = 'great_grandmaster'

    // Enroll as Tuc Gia via SQ-TL-01 -> SQ-TL-02
    h.runQuest('SQ-TL-01', { 1: 'choice_subdue' })
    h.runQuest('SQ-TL-02', { 0: 'choice_vow_protect_life', 2: 'choice_join_tuc_gia' })
    const st = () => h.sectSlice.sectStateById.thieu_lam as unknown as ShaolinPersistedState
    expect(st().branch).toBe('tuc_gia')
    expect(h.sectSlice.rankId).toBe('tl_ky_danh_de_tu')

    // Advance Tuc Gia to Rank 3 (tl_dai_ho_phap) at 45/45 Phat Phap and complete SQ-TL-07..09
    h.ownedScrollIds.push('bk_tl_vi_da_con')
    h.sectSlice.contribution = 2_200
    st().phatPhapPoints = 45
    h.runQuest('SQ-TL-03')
    h.runQuest('SQ-TL-04', { 2: 'choice_vajra_wrath' })
    h.activePassiveIds.push('passive_tl_kim_cang_no_muc') // weight 2 -> 45 - 30 = +15 margin for SQ-TL-08
    h.runQuest('SQ-TL-07')
    h.runQuest('SQ-TL-08')
    h.activePassiveIds.length = 0
    st().phatPhapPoints = 45
    h.runQuest('SQ-TL-09')
    h.runQuest('SQ-TL-05')
    expect(h.sectSlice.rankId).toBe('tl_dai_ho_phap')

    // Tuc Gia is barred from Xuat Gia exclusive SQ-TL-18A, YET unlocks & completes SQ-TL-19A..19D for Tay Tuy Kinh!
    expect(
      acceptWuxiaQuest({ questId: 'SQ-TL-18A', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: 'thieu_lam' }),
    ).toEqual({ ok: false, reason: 'sect_branch_mismatch' })

    h.runQuest('SQ-TL-19A')
    h.runQuest('SQ-TL-19B')
    h.runQuest('SQ-TL-19C')
    h.runQuest('SQ-TL-19D')
    expect(h.ownedScrollIds).toContain('thieu_lam_tay_tuy_kinh')

    // Test SQ-TL-13 Penance clearing frozen Tang Kinh Cac + penance timer
    st().penanceRemainingSeconds = 300
    st().tangKinhCacFrozen = true
    h.runQuest('SQ-TL-13')
    expect(st().penanceRemainingSeconds).toBe(0)
    expect(st().tangKinhCacFrozen).toBe(false)

    // Test SQ-TL-06 Ordination preserving Rank 3 (tl_dai_ho_phap -> tl_thu_toa_duong) & purging active alcohol buffs
    h.professionEconomy.activeConsumableBuffs.push({
      consumableId: 'my_tuu_ngo_dao',
      nameKey: 'materials.my_tuu_ngo_dao',
      isAlcohol: true,
      insightBonusMultiplier: 1.15,
      expiresAtMs: h.getNow() + 60_000,
      statModifiers: [],
    })
    h.runQuest('SQ-TL-06')
    expect(st().branch).toBe('xuat_gia')
    expect(h.sectSlice.rankId).toBe('tl_thu_toa_duong')
    expect(h.professionEconomy.activeConsumableBuffs.some((b) => b.isAlcohol)).toBe(false)
    expect(st().phatPhapPoints).toBe(55)

    // Test SQ-TL-14 Lawful Exit via 18 Bronze Monks -> leave_lawfully preserves thieu_lam_tay_tuy_kinh 100%
    h.runQuest('SQ-TL-14')
    expect(st().lawfulExitCleared).toBe(true)
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'leave_lawfully' }, h.getNow()).ok).toBe(true)
    expect(h.ownedScrollIds).toContain('thieu_lam_tay_tuy_kinh')

    // Legacy save without rankTrialClearedIndex infers rankTrialClearedIndex = 2 for tl_tang_luc_dat_ma
    const legacyValidated = sectSliceValidator.validate({
      activeSectId: 'thieu_lam',
      satKhi: 0,
      contribution: 950,
      rankId: 'tl_tang_luc_dat_ma',
      trialProgressBySect: {},
      betrayalRecords: [],
      rejoinCooldownUntilMs: 0,
      sectStateById: {
        thieu_lam: {
          sectElement: 'metal',
          branch: 'xuat_gia',
          phatPhapPoints: 72,
          martialPathMasteryFlags: { quyenUnlocked: true, conUnlocked: false, daoUnlocked: false },
          penanceRemainingSeconds: 0,
          tangKinhCacFrozen: false,
          lastWeeklyChoreBucket: -1,
          woodenDummyCleared: true,
          eighteenBronzeCleared: false,
          lawfulExitCleared: false,
        },
      },
      lockedSectHeartMethodIds: [],
      lockedSectPassiveIds: [],
    })
    expect(legacyValidated.ok).toBe(true)
    expect((legacyValidated.value?.sectStateById.thieu_lam as { rankTrialClearedIndex?: number })?.rankTrialClearedIndex).toBe(2)

    // UI Sanctum buttons "Khao Thi Thang Pham [F]" & "Sam Hoi Gioi Luat Vien [F]" emit guideZone cleanly
    const uiHarness = createShaolinQuestHarness()
    uiHarness.runQuest('SQ-TL-01', { 1: 'choice_persuade' })
    uiHarness.runQuest('SQ-TL-02', { 0: 'choice_vow_protect_life', 2: 'choice_join_xuat_gia' })
    ;(uiHarness.sectSlice.sectStateById.thieu_lam as unknown as ShaolinPersistedState).penanceRemainingSeconds = 120
    const snap = execGetSectStateSnapshot(uiHarness.slices, uiHarness.registry, uiHarness.getNow())
    const guideSpy = vi.fn()
    const mounted = mountUi(SectPanel, {
      sectSnapshot: snap,
      progression: uiHarness.progression,
      currentZoneId: 'sect_tung_son_thieu_lam',
      onGuideZone: guideSpy,
    })
    await nextTick()
    const rankTrialBtn = mounted.host.querySelector('[data-testid="btn-sect-guide-rank-trial"]') as HTMLButtonElement | null
    const penanceBtn = mounted.host.querySelector('[data-testid="btn-sect-guide-penance"]') as HTMLButtonElement | null
    expect(rankTrialBtn?.textContent).toContain('Khảo Thí Thăng Phẩm [F]')
    expect(penanceBtn?.textContent).toContain('Sám Hối Giới Luật Viện [F]')
    expect(penanceBtn?.disabled).toBe(false)
    rankTrialBtn?.click()
    penanceBtn?.click()
    expect(guideSpy).toHaveBeenNthCalledWith(1, 'sect_tung_son_thieu_lam', 'npc_thieu_lam_huyen_kho')
    expect(guideSpy).toHaveBeenNthCalledWith(2, 'sect_tung_son_thieu_lam', 'npc_thieu_lam_huyen_tich')
    mounted.unmount()
  })
})
