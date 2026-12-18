// Unit tests for Duong Thanh (Mood -8/drill, 0.85x..1.20x, #18 Can Co Tham Hau x1.10,
// morning floor 70, NPC Gifting -> Skill Teaching & Personal Quest Chains, strictly zero NPC follow).

import { describe, expect, it } from 'vitest'
import { NPC_TEACHING_PROFILES } from '../../data/npcs/npcTeachingCatalog'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { createUnitStatsFeatureModule, UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { createXinfaFeatureModule, XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { GameKernel } from '../kernel/GameKernel'
import {
  computeTrainingDrillOutcome,
  createInitialDuongThanhState,
  getMoodEfficiencyMultiplier,
  isTrainingDrillAtCap,
  recoverMoodScore,
  syncDuongThanhDayBucket,
} from './DuongThanhSystem'
import { createDuongThanhFeatureModule, DUONG_THANH_MODULE_ID } from './DuongThanhModule'
import {
  COMPANION_FOLLOW_SUPPORTED,
  completeNpcTeachingQuest,
  giftNpcForTeaching,
  learnSkillFromNpc,
} from './NpcGiftTeachingSystem'

describe('Duong Thanh (Mood, Drills, NPC Gifting -> Skill Teaching & Zero Follow, v3.1.3)', () => {
  it('applies Mood 0.85x/1.00x/1.20x + #18 Can Co x1.10 + facilityEfficiency, -8 Mood/drill, and morning floor 70', () => {
    const day5Ms = 5 * 86_400_000 + 3_600_000
    const state = createInitialDuongThanhState(day5Ms)
    expect(getMoodEfficiencyMultiplier(85)).toBe(1.2)
    expect(getMoodEfficiencyMultiplier(70)).toBe(1.0)
    expect(getMoodEfficiencyMultiplier(35)).toBe(0.85)

    const practice = computeTrainingDrillOutcome({
      state,
      drillId: 'noi_cong',
      status: 'practice',
      nowMs: day5Ms,
    })
    expect(practice.spiritCost).toBe(0)
    expect(practice.moodCost).toBe(0)
    expect(state.moodScore).toBe(85)

    const awarded = computeTrainingDrillOutcome({
      state,
      drillId: 'noi_cong',
      status: 'awarded',
      hasCanCoThamHauTalent: true,
      nowMs: day5Ms,
    })
    expect(awarded.spiritCost).toBe(20)
    expect(awarded.moodCost).toBe(8)
    expect(awarded.efficiencyMultiplier).toBeCloseTo(1.32, 4)
    expect(awarded.qualifiesForTinhMingJi).toBe(true)
    expect(state.moodScore).toBe(77)

    state.moodScore = 20
    syncDuongThanhDayBucket(state, day5Ms + 86_400_000)
    expect(state.moodScore).toBe(70)
    expect(recoverMoodScore(state, 20)).toBe(90)
  })

  it('teaches skills directly via NPC Gifting (>=60 / >=90) & quest chains (>=30) with zero NPC follow', () => {
    expect(COMPANION_FOLLOW_SUPPORTED).toBe(false)
    const state = createInitialDuongThanhState(1_000)
    state.moodScore = 70

    // Before affinity 30 -> quest & direct teaching locked.
    const g1 = giftNpcForTeaching({
      state,
      npcId: 'npc_dao_hoa_hoang_dung',
      giftTier: 'normal',
      nowMs: 1_000,
    })
    expect(g1.newAffinity).toBe(12)
    expect(g1.unlockedQuestId).toBeNull()
    expect(g1.companionFollowAllowed).toBe(false)
    expect(completeNpcTeachingQuest({ state, npcId: 'npc_dao_hoa_hoang_dung' }).ok).toBe(false)
    expect(learnSkillFromNpc({ state, npcId: 'npc_dao_hoa_hoang_dung', tier: 'direct' })).toEqual({
      ok: false,
      reason: 'insufficient_npc_affinity',
    })

    // Reach >= 30 via NPC item gifting -> unlocks NPC personal quest chain at 0 Spirit cost.
    const g2 = giftNpcForTeaching({
      state,
      npcId: 'npc_dao_hoa_hoang_dung',
      giftTier: 'favorite',
      nowMs: 2_000,
    })
    expect(g2.newAffinity).toBe(34)
    expect(g2.unlockedQuestId).toBe('npc_quest_hoang_dung_ky_mon')
    expect(g2.masterLegacyAvailable).toBe(false)

    // Global stat cap check (300) prevents training drill only when reaching the hidden safety ceiling.
    expect(
      isTrainingDrillAtCap({
        drillId: 'khinh_cong',
        baseStats: { tiLi: 10, shenFa: 300, genGu: 10, neiLi: 10, zhiJue: 10, jingJue: 10, wuXing: 10, fuYuan: 10 },
        weaponMasteries: { kiem: 0, dao: 0, con: 0, quyen: 0, amkhi: 0, amluat: 0 },
      }),
    ).toBe(true)
    expect(
      isTrainingDrillAtCap({
        drillId: 'khinh_cong',
        baseStats: { tiLi: 10, shenFa: 60, genGu: 10, neiLi: 10, zhiJue: 10, jingJue: 10, wuXing: 10, fuYuan: 10 },
        weaponMasteries: { kiem: 0, dao: 0, con: 0, quyen: 0, amkhi: 0, amluat: 0 },
      }),
    ).toBe(false)

    const questRes = completeNpcTeachingQuest({ state, npcId: 'npc_dao_hoa_hoang_dung' })
    expect(questRes).toMatchObject({
      ok: true,
      questId: 'npc_quest_hoang_dung_ky_mon',
      rewardScrollId: 'giang_ho_huyen_am_tieu_phap',
    })
    expect(completeNpcTeachingQuest({ state, npcId: 'npc_dao_hoa_hoang_dung' })).toEqual({
      ok: false,
      reason: 'npc_quest_already_completed',
    })

    // Kernel integration: gifting >=60 and >=90 forwards direct & master skills/scrolls directly into XinfaModule.
    const kernel = new GameKernel({ nowMs: () => 5_000 })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createDuongThanhFeatureModule())
    kernel.registerModule(createXinfaFeatureModule())

    for (let i = 0; i < 3; i += 1) {
      expect(
        kernel.dispatchCommand({
          moduleId: DUONG_THANH_MODULE_ID,
          action: 'gift_npc',
          payload: { npcId: 'npc_dao_hoa_hoang_dung', giftTier: 'favorite' },
        }).ok,
      ).toBe(true)
    }
    expect(
      kernel.dispatchCommand({
        moduleId: DUONG_THANH_MODULE_ID,
        action: 'complete_npc_quest',
        payload: { npcId: 'npc_dao_hoa_hoang_dung' },
      }).ok,
    ).toBe(true)

    // Legacy learn_npc_skill bypass was removed under v3.4 (impart uses 5-port NpcImpartSystem only).
    expect(
      kernel.dispatchCommand({
        moduleId: DUONG_THANH_MODULE_ID,
        action: 'learn_npc_skill',
        payload: { npcId: 'npc_dao_hoa_hoang_dung', tier: 'direct' },
      }),
    ).toEqual({ ok: false, reason: 'unknown_action' })

    const xinfa = kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfa.learnedSkillIds.some((id) => id.startsWith('skill_npc_'))).toBe(false)
    expect(xinfa.ownedScrollIds).toContain('giang_ho_huyen_am_tieu_phap')
    expect(xinfa.ownedScrollIds).not.toContain('giang_ho_ngu_phong_kiem_quyet')
    expect(xinfa.ownedScrollIds).not.toContain('giang_ho_thien_nhan_quyet')
    expect(xinfa.ownedScrollIds).not.toContain('giang_ho_thai_huyen_than_cong')
    expect(xinfa.ownedScrollIds.some((id) => id.startsWith('an_si_'))).toBe(false)

    const stats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(stats.insightCurrent).toBe(160)

    const uiContract = kernel.exportAllUiContracts()[DUONG_THANH_MODULE_ID]!
    expect(uiContract.companionFollowSupported).toBe(false)
    expect(uiContract.smartAssistNpcIds).toBeUndefined()

    // Every quest/direct/master scrollId in NPC_TEACHING_PROFILES resolves to a live XINFA_SCROLLS_BY_ID entry (zero loose skills or ghost scrolls).
    for (const profile of NPC_TEACHING_PROFILES) {
      for (const sid of [
        profile.questChain.rewardScrollId,
        profile.directTeaching.scrollId,
        profile.masterLegacy.scrollId,
      ]) {
        expect(sid.startsWith('an_si_')).toBe(false)
        expect(sid.startsWith('starter_')).toBe(false)
        expect(XINFA_SCROLLS_BY_ID.has(sid), `${profile.npcId} invalid scroll ${sid}`).toBe(true)
      }
    }
  })

  it('clamps appliedStatGains and appliedWeaponMasteryGains near realm cap and drains homestead drill_completed events cleanly', () => {
    const nowMs = 1_750_000_000_000
    const kernel = new GameKernel({ nowMs: () => nowMs })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createDuongThanhFeatureModule())

    const emitted: unknown[] = []
    kernel.registerModule({
      id: 'dt_test_observer',
      priority: 99,
      createInitialState: () => ({}),
      validateState: () => ({}),
      onEvent: (_s, ev) => {
        if (ev.type === 'duong_thanh:drill_completed') emitted.push(ev.payload)
      },
    })

    // Raise shenFa right below global ceiling (300) and verify smooth diminishing gain + global cap clamp.
    expect(
      kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'train_layer0_stat',
        payload: { statKey: 'shenFa', delta: 15.5 },
      }).ok,
    ).toBe(true)

    const drillRes = kernel.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'run_drill',
      payload: { drillId: 'khinh_cong', status: 'awarded', source: 'homestead' },
    })
    expect(drillRes.ok).toBe(true)
    const gainedShenFa = (drillRes.data?.appliedStatGains as Record<string, number>)?.shenFa ?? 0
    expect(gainedShenFa).toBeGreaterThan(0)
    expect(gainedShenFa).toBeLessThan(1.5)
    expect(typeof drillRes.data?.realEfficiencyMultiplier).toBe('number')

    // Train sword mastery near global 200 cap and verify smooth diminishing returns & targetWeaponKey propagation.
    expect(
      kernel.dispatchCommand({
        moduleId: UNIT_STATS_MODULE_ID,
        action: 'train_weapon_mastery',
        payload: { weaponKey: 'kiem', delta: 48.2 },
      }).ok,
    ).toBe(true)
    const weaponRes = kernel.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'run_drill',
      payload: { drillId: 'dien_vo_binh_khi', targetWeaponKey: 'kiem', status: 'awarded', source: 'homestead' },
    })
    expect(weaponRes.ok).toBe(true)
    expect(weaponRes.data?.targetWeaponKey).toBe('kiem')
    const gainedKiem = (weaponRes.data?.appliedWeaponMasteryGains as Record<string, number>)?.kiem ?? 0
    expect(gainedKiem).toBeGreaterThan(0)
    expect(gainedKiem).toBeLessThan(4.0)
    expect(emitted).toHaveLength(2)

    const drained = kernel.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'drain_completed_drill_events' })
    expect(drained.ok).toBe(true)
    expect(drained.data?.events as unknown[]).toHaveLength(2)
    // Subsequent drain returns empty array (no double processing).
    const secondDrain = kernel.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'drain_completed_drill_events' })
    expect(secondDrain.data?.events).toEqual([])
  })
})
