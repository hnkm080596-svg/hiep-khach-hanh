// @vitest-environment jsdom
import { createPinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import SectPanel from '../../../../components/sect/SectPanel.vue'
import { VO_DANG_ZONE_DEF } from '../../../../data/maps/voDangZoneManifest'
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
import { evaluateVoDangThaiCucGauge, VO_DANG_SECT_QUESTS, voDangModule, type VoDangPersistedState } from './voDangModule'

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

function createVoDangQuestHarness() {
  const nowMs = 1_785_000_000_000
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    random: () => 0.5,
  })
  coord.bootOrRestore()
  const slices = coord.getDetachedSlices()
  slices.world.currentZoneId = 'sect_vo_dang'
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const sectSlice = ensureSectSlicePresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const registry = createDefaultMartialSectRegistry()
  const ownedScrollIds: string[] = []
  const activePassiveIds: string[] = []
  const weaponMasteries: Layer0WeaponMasteries = createInitialWeaponMasteries()
  const npcAffinityById: Record<string, number> = {}

  Object.assign(equipment.materials, {
    cam_thao: 30,
    thanh_tam_tra: 30,
    thong_mach_dan: 30,
    tinh_hoa_bao_the: 10,
    tinh_luyen_thiet: 25,
    doan_bao_thach: 20,
    to_tam: 20,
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
    onAdjustNpcAffinity: (npcId, delta) => {
      npcAffinityById[npcId] = Math.min(100, Math.max(0, (npcAffinityById[npcId] ?? 0) + delta))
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
    buildCtx, runQuest,
    getNow: () => nowMs,
  }
}

describe('Vo Dang 23 Sect Quests, Tu Qua Nhai & Thai Cuc Thach Bich, 4 Grandmasters & Sanctum UI (Batch C)', () => {
  it('registers all 23 quests (SQ-VD-01 .. SQ-VD-19D), keeps Tien Thien Thai Cuc Dien out of Tang Kinh Cac, verifies walkable landmarks, and wires 5-port 1-HP spar NPCs', () => {
    expect(VO_DANG_SECT_QUESTS).toHaveLength(23)
    const ids = VO_DANG_SECT_QUESTS.map((q) => q.questId)
    expect(new Set(ids).size).toBe(23)
    expect(ids[0]).toBe('SQ-VD-01')
    expect(ids[22]).toBe('SQ-VD-19D')

    expect(voDangModule.heartMethods.v3CodexScrolls).toHaveLength(14)
    expect(voDangModule.heartMethods.v3CodexScrolls?.some((s) => s.scrollId === 'vo_dang_tien_thien_thai_cuc_dien')).toBe(false)
    expect(voDangModule.heartMethods.canonicalV3ScrollIds).toContain('vo_dang_tien_thien_thai_cuc_dien')

    for (const q of VO_DANG_SECT_QUESTS) {
      expect(q.steps.length).toBeGreaterThanOrEqual(1)
      expect(q.rewards.outfitTokens ?? 0).toBe(0)
      expect(q.rewards.cosmeticSilk ?? 0).toBe(0)
      for (const s of q.steps) {
        expect(s.guidance.zoneId.length).toBeGreaterThan(0)
        expect(s.guidance.targetId.length).toBeGreaterThan(0)
      }
    }

    for (const lmId of ['landmark_vo_dang_tu_qua_nhai', 'landmark_vo_dang_thai_cuc_thach_bich']) {
      const lm = VO_DANG_ZONE_DEF.landmarks?.find((l) => l.landmarkId === lmId)
      expect(lm, `Missing landmark ${lmId}`).toBeDefined()
      expect(isZonePointBlocked(VO_DANG_ZONE_DEF, lm!.position.x, lm!.position.y)).toBe(false)
    }

    // Du Lien Chau is open for SQ-VD-02 entry trial before enrollment
    const duPlacement = VO_DANG_ZONE_DEF.npcPlacements?.find((n) => n.npcId === 'npc_vo_dang_du_lien_chau')
    expect(duPlacement?.requiredSectId).toBeUndefined()

    for (const npcId of [
      'npc_vo_dang_truong_mon',
      'npc_vo_dang_truong_tam_phong',
      'npc_vo_dang_du_lien_chau',
      'npc_vo_dang_truong_tung_khe',
    ]) {
      const profile = resolveNpcDialogueProfile(npcId)
      expect(profile.npcId).toBe(npcId)
      expect(profile.sparConfig?.enabled).toBe(true)
      expect(profile.sparConfig?.stopAtHp).toBe(1)
      expect(profile.giftPreferences.enabled).toBe(true)
    }
  })

  it('runs full 23-quest Vo Dang journey: Entry + priorChoiceBonus -> Ranks 1..3 -> 3-Ch Taiji Story -> Commissions -> duplicateScrollFallback -> 4-Ch Thai Cuc Thach Bich -> Lawful Exit preserving all V3 scrolls', () => {
    const h = createVoDangQuestHarness()

    // 1. Entry SQ-VD-01 (deflect mercy) -> SQ-VD-02 (wrong doctrine retry then enroll -> 25 + 5 = 30 Hiep Nghia Tam)
    h.runQuest('SQ-VD-01', { 1: 'choice_deflect_mercy' })
    expect(acceptWuxiaQuest({ questId: 'SQ-VD-02', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: null })).toEqual({ ok: true })
    expect(getActiveSectQuestGuidance(h.wuxiaSlice, 'SQ-VD-02', h.registry)?.targetId).toBe('npc_vo_dang_du_lien_chau')
    const wrongVow = advanceWuxiaQuestProgress({
      wuxiaSlice: h.wuxiaSlice,
      questId: 'SQ-VD-02',
      delta: 1,
      branchId: 'choice_vow_domination',
      rewardCtx: h.buildCtx(),
    })
    expect(wrongVow).toMatchObject({ ok: true, retryNodeId: 'vd02_retry_vow', currentStepIndex: 0 })
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-VD-02', delta: 1, branchId: 'choice_vow_stillness_chivalry', rewardCtx: h.buildCtx() }).ok).toBe(true)
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-VD-02', delta: 1, rewardCtx: h.buildCtx() }).ok).toBe(true)
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-VD-02', delta: 1, branchId: 'choice_enroll_vo_dang', rewardCtx: h.buildCtx() }).ok).toBe(true)
    expect(claimWuxiaQuest({ questId: 'SQ-VD-02', currentZoneId: 'sect_vo_dang', rewardCtx: h.buildCtx() }).ok).toBe(true)

    expect(h.sectSlice.activeSectId).toBe('vo_dang')
    expect(h.sectSlice.rankId).toBe('wd_ngoai_son_de_tu')
    expect(h.ownedScrollIds).toContain('vo_dang_noi_dan_tam_phap')
    const vdState = () => h.sectSlice.sectStateById.vo_dang as unknown as VoDangPersistedState
    expect(vdState().hiepNghiaTam).toBe(30)

    // 2. Rank 1 gate: blocked by insufficient_sect_realm at postnatal, then rank_trial_required at innate until SQ-VD-03 clears
    h.sectSlice.contribution = 320
    h.ownedScrollIds.push('bk_vd_than_mon_thap_tam_kiem')
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'promote_rank' }, h.getNow())).toEqual({
      ok: false,
      reason: 'insufficient_sect_realm',
    })
    h.slices.player.realmId = 'innate'
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'promote_rank' }, h.getNow())).toEqual({
      ok: false,
      reason: 'rank_trial_required',
    })
    h.runQuest('SQ-VD-03')
    expect(vdState().rankTrialClearedIndex).toBe(1)
    expect(h.sectSlice.rankId).toBe('wd_tu_tieu_dao_si')

    // 3. 4 Commissions (SQ-VD-09..12) guarantee receipt Silver beyond dailyGeneralEarned cap -> Rank 2 (grandmaster + SQ-VD-04) -> Rank 3 (great_grandmaster + SQ-VD-05)
    h.professionEconomy.silverLedger.dailyGeneralEarned = 999_999
    expect(h.runQuest('SQ-VD-09').silverCredited).toBe(80)
    expect(h.runQuest('SQ-VD-10').silverCredited).toBe(80)
    expect(h.runQuest('SQ-VD-11').silverCredited).toBe(90)
    h.runQuest('SQ-VD-12', { 1: 'choice_aid_merchants' })

    h.slices.player.realmId = 'grandmaster'
    h.sectSlice.contribution = 950
    h.runQuest('SQ-VD-04', { 2: 'choice_soft_deflection' })
    expect(vdState().rankTrialClearedIndex).toBe(2)
    expect(h.sectSlice.rankId).toBe('wd_chan_vo_ho_phap')

    h.runQuest('SQ-VD-06')
    h.runQuest('SQ-VD-07')
    h.runQuest('SQ-VD-08')
    expect(h.wuxiaSlice.unlockedTitleIds).toContain('title_vo_dang_thai_cuc_tong_su')
    expect(vdState().cleanPerfectChuThienCount).toBe(3)

    h.slices.player.realmId = 'great_grandmaster'
    h.sectSlice.contribution = 2_100
    h.runQuest('SQ-VD-05')
    expect(vdState().rankTrialClearedIndex).toBe(3)
    expect(h.sectSlice.rankId).toBe('wd_chan_truyen_chap_su')

    // 4. Secret Manuals SQ-VD-15..18B including duplicateScrollFallbackReward when already owned
    h.ownedScrollIds.push('bk_vd_the_van_tung')
    const contribBeforeDup = h.sectSlice.contribution
    h.runQuest('SQ-VD-15')
    expect(h.sectSlice.contribution).toBe(contribBeforeDup + 220)

    h.runQuest('SQ-VD-16')
    expect(h.ownedScrollIds).toContain('vo_dang_cuu_duong_cong')

    h.ownedScrollIds.push('bk_vd_ngan_cau_thiet_hoach')
    h.weaponMasteries.amkhi = 65
    h.runQuest('SQ-VD-17', { 0: 'choice_tran_thu_phap' })
    expect(h.ownedScrollIds).toContain('bk_vd_y_thien_do_long_cong')

    h.runQuest('SQ-VD-18A')
    expect(h.ownedScrollIds).toContain('vo_dang_thai_cuc_than_cong')
    h.runQuest('SQ-VD-18B')
    expect(h.ownedScrollIds).toContain('vo_dang_thuan_duong_vo_cuc')

    // 5. 4-Chapter Epic SQ-VD-19A .. SQ-VD-19D -> unlocks unique T5 vo_dang_tien_thien_thai_cuc_dien
    h.npcAffinityById.npc_vo_dang_truong_tam_phong = 65
    h.runQuest('SQ-VD-19A')
    h.runQuest('SQ-VD-19B')
    h.runQuest('SQ-VD-19C')
    h.runQuest('SQ-VD-19D')
    expect(h.ownedScrollIds).toContain('vo_dang_tien_thien_thai_cuc_dien')
    expect(h.wuxiaSlice.unlockedTitleIds).toContain('title_vo_dang_tien_thien_chan_nhan')

    // 6. Shattered Tao Heart blocks requireZeroPenance & unlocks SQ-VD-13 Tu Qua Nhai Penance, then SQ-VD-14 Lawful Exit keeps all V3 scrolls!
    vdState().taoHeartShattered = true
    vdState().cleanPerfectChuThienCount = 0
    h.sectSlice.satKhi = 2
    expect(evaluateVoDangThaiCucGauge(vdState(), h.sectSlice.satKhi).stateId).toBe('le_khi_phan_phe')
    expect(
      acceptWuxiaQuest({ questId: 'SQ-VD-14', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: 'vo_dang' }).reason,
    ).toBe('sect_penance_active')

    h.runQuest('SQ-VD-13')
    expect(vdState().taoHeartShattered).toBe(false)
    expect(h.sectSlice.satKhi).toBe(0)

    h.runQuest('SQ-VD-14')
    expect(vdState().lawfulExitCleared).toBe(true)

    // Leave Vo Dang lawfully with an active daily quest -> active sect quest is purged, ALL learned V3 scrolls remain intact!
    h.wuxiaSlice.recurringSchedule.claimedDailyIds = []
    expect(acceptWuxiaQuest({ questId: 'SQ-VD-09', nowMs: h.getNow(), rewardCtx: h.buildCtx(), activeSectId: 'vo_dang' }).ok).toBe(true)
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'leave_lawfully' }, h.getNow()).ok).toBe(true)
    expect(h.sectSlice.activeSectId).toBeNull()
    expect(h.wuxiaSlice.activeQuests.some((q) => q.questId === 'SQ-VD-09')).toBe(false)
    expect(h.ownedScrollIds).toContain('vo_dang_tien_thien_thai_cuc_dien')
    expect(h.ownedScrollIds).toContain('bk_vd_y_thien_do_long_cong')
  })

  it('infers legacy rankTrialClearedIndex for old Vo Dang saves without demotion and renders Rank Trial & Tu Qua Nhai [F] buttons on SectPanel', async () => {
    const h = createVoDangQuestHarness()
    // Simulate legacy pre-v3.8 Vo Dang save at Rank 2 (wd_chan_vo_ho_phap) missing rankTrialClearedIndex
    const legacySectPayload = {
      activeSectId: 'vo_dang',
      satKhi: 0,
      contribution: 2_100,
      rankId: 'wd_chan_vo_ho_phap',
      trialProgressBySect: {},
      betrayalRecords: [],
      rejoinCooldownUntilMs: 0,
      sectStateById: {
        vo_dang: {
          sectElement: 'earth',
          cleanPerfectChuThienCount: 5,
          hiepNghiaTam: 80,
          martialPathMasteryFlags: { kiemUnlocked: true, quyenUnlocked: false, khiTranUnlocked: false },
          taoHeartShattered: true,
          satKhiOffenseCount: 1,
          lawfulExitCleared: false,
        },
      },
      lockedSectHeartMethodIds: [],
      lockedSectPassiveIds: [],
    }
    // Note: shattered taoHeart requires cleanPerfectChuThienCount = 0 per schema invariant
    legacySectPayload.sectStateById.vo_dang.cleanPerfectChuThienCount = 0
    const validated = sectSliceValidator.validate(legacySectPayload)
    expect(validated.ok).toBe(true)
    expect((validated.value?.sectStateById.vo_dang as Record<string, unknown>)?.rankTrialClearedIndex).toBe(2)

    h.slices.sect = validated.value!
    h.slices.player.sectId = 'vo_dang'
    const snap = execGetSectStateSnapshot(h.slices, h.registry)
    const onGuideZone = vi.fn()
    const mounted = mountUi(SectPanel, {
      sectSnapshot: snap,
      progression: h.progression,
      currentZoneId: 'sect_vo_dang',
      onGuideZone,
    })
    await nextTick()

    const rankBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-sect-guide-rank-trial"]')
    const penanceBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-sect-guide-penance"]')
    expect(rankBtn).not.toBeNull()
    expect(penanceBtn).not.toBeNull()
    expect(penanceBtn?.textContent).toContain('Tĩnh Tọa Tư Quá Nhai [F]')

    rankBtn!.click()
    penanceBtn!.click()
    expect(onGuideZone).toHaveBeenCalledWith('sect_vo_dang', 'npc_vo_dang_truong_mon')
    mounted.unmount()
  })
})
