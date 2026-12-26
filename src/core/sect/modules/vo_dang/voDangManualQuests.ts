// Rule A13 isolated Sect Quests for Vo Dang Phai - Pillar 6 Secret Manuals (SQ-VD-15 .. SQ-VD-19D).
// Covers The Van Tung, Vo Dang Cuu Duong Cong, Vo Dang Tam Tuyet Tran Phai (Kiem / Quyen / Thu Phap),
// Kim Dinh Truyen Chan (Thai Cuc Than Cong & Thuan Duong Vo Cuc), and 4-Chapter Epic Thai Cuc Thach Bich -> Tien Thien Thai Cuc Dien.

import { doctrineTrial, reviseRoute } from '../../sectQuestRoute'
import type { SectQuestDef } from '../../SectQuestContracts'
import { makeVdQuest, makeVdStep, VD_GUIDANCE } from './voDangQuests'

const VD_TRAN_PHAI_FALLBACK = { sectContributionRefund: 780, insightCurrent: 420, combatExp: 360 } as const

export const VO_DANG_MANUAL_SECT_QUESTS: readonly SectQuestDef[] = [
  makeVdQuest({
    questId: 'SQ-VD-15', key: 'sq_vd_15', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 215,
    prerequisiteQuestIds: ['SQ-VD-03'], giverNpcId: 'npc_vo_dang_truong_tung_khe', turnInNpcId: 'npc_vo_dang_du_lien_chau',
    unlockPredicate: { minRankIndex: 1 },
    steps: [
      makeVdStep('sq_vd_15', 'step_01_cloud_ladder_parable', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_tu_qua_nhai', targetCount: 1, guidance: VD_GUIDANCE.tuQuaNhai }),
      makeVdStep('sq_vd_15', 'step_02_gather_light_silk', { objectiveKind: 'submit_materials', targetId: 'to_tam', targetCount: 2, consumeSubmittedMaterials: { to_tam: 2 }, guidance: VD_GUIDANCE.truongTungKhe }),
      makeVdStep('sq_vd_15', 'step_03_agility_spar', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.duLienChau }),
    ],
    rewards: {
      unlockScrollId: 'bk_vd_the_van_tung',
      duplicateScrollFallbackReward: { sectContributionRefund: 220, insightCurrent: 180, combatExp: 140 },
      sectSignatureGaugeDelta: 6, insightCurrent: 160,
      npcAffinityDeltas: { npc_vo_dang_truong_tung_khe: 10, npc_vo_dang_du_lien_chau: 10 },
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-16', key: 'sq_vd_16', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 216,
    prerequisiteQuestIds: ['SQ-VD-06'], giverNpcId: 'npc_vo_dang_du_lien_chau', turnInNpcId: 'npc_vo_dang_du_lien_chau',
    unlockPredicate: { minRankIndex: 1 },
    steps: [
      makeVdStep('sq_vd_16', 'step_01_missing_yang_chart', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_16', 'step_02_reclaim_chart_raiders', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_am_khi', targetCount: 2, guidance: VD_GUIDANCE.outerAmKhi }),
      makeVdStep('sq_vd_16', 'step_03_subdue_chart_leader', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_elite', targetCount: 1, guidance: VD_GUIDANCE.outerElite }),
      makeVdStep('sq_vd_16', 'step_04_kindle_pure_yang', { objectiveKind: 'interact_shrine', targetId: 'shrine_vo_dang_tu_tieu', targetCount: 1, consumeSubmittedMaterials: { thong_mach_dan: 2 }, guidance: VD_GUIDANCE.tuTieuShrine }),
    ],
    rewards: {
      unlockScrollId: 'vo_dang_cuu_duong_cong',
      duplicateScrollFallbackReward: { sectContributionRefund: 320, insightCurrent: 260 },
      sectSignatureGaugeDelta: 8, insightCurrent: 180,
      npcAffinityDeltas: { npc_vo_dang_du_lien_chau: 12 },
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-17', key: 'sq_vd_17', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 217,
    giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: {
      minRankIndex: 3,
      anyOfWeaponPaths: [
        { weaponKey: 'kiem', minScore: 60, requiredScrollId: 'bk_vd_chan_vo_that_tiet_kiem' },
        { weaponKey: 'quyen', minScore: 60, requiredScrollId: 'bk_vd_bat_quai_du_than_chuong' },
        { weaponKey: 'amkhi', minScore: 60, requiredScrollId: 'bk_vd_ngan_cau_thiet_hoach' },
      ],
    },
    steps: [
      makeVdStep('sq_vd_17', 'step_01_choose_supreme_art', {
        objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, guidance: VD_GUIDANCE.truongTamPhong,
        choices: [
          {
            choiceId: 'choice_tran_kiem', labelKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranKiem', responseKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranKiemResp',
            requiresWeaponMastery: { weaponKey: 'kiem', minScore: 60 }, requiresOwnedScrollId: 'bk_vd_chan_vo_that_tiet_kiem',
            bonusRewards: { unlockScrollId: 'bk_vd_thai_cuc_kiem', duplicateScrollFallbackReward: VD_TRAN_PHAI_FALLBACK },
          },
          {
            choiceId: 'choice_tran_quyen', labelKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranQuyen', responseKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranQuyenResp',
            requiresWeaponMastery: { weaponKey: 'quyen', minScore: 60 }, requiresOwnedScrollId: 'bk_vd_bat_quai_du_than_chuong',
            bonusRewards: { unlockScrollId: 'bk_vd_thai_cuc_quyen', duplicateScrollFallbackReward: VD_TRAN_PHAI_FALLBACK },
          },
          {
            choiceId: 'choice_tran_thu_phap', labelKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranThuPhap', responseKey: 'sectQuests.vo_dang.sq_vd_17.choices.tranThuPhapResp',
            requiresWeaponMastery: { weaponKey: 'amkhi', minScore: 60 }, requiresOwnedScrollId: 'bk_vd_ngan_cau_thiet_hoach',
            bonusRewards: { unlockScrollId: 'bk_vd_y_thien_do_long_cong', duplicateScrollFallbackReward: VD_TRAN_PHAI_FALLBACK },
          },
        ],
      }),
      makeVdStep('sq_vd_17', 'step_02_forge_ritual_tribute', { objectiveKind: 'submit_materials', targetId: 'tinh_luyen_thiet', targetCount: 4, consumeSubmittedMaterials: { tinh_luyen_thiet: 4, doan_bao_thach: 2 }, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_17', 'step_03_spar_du_lien_chau', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_17', 'step_04_spar_truong_tam_phong', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongTamPhong }),
    ],
    rewards: { insightCurrent: 220, npcAffinityDeltas: { npc_vo_dang_truong_tam_phong: 12 } },
  }),
  makeVdQuest({
    questId: 'SQ-VD-18A', key: 'sq_vd_18a', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 218,
    prerequisiteQuestIds: ['SQ-VD-07'], giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 2, minSignatureMargin: 25, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_18a', 'step_01_leader_summons', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, guidance: VD_GUIDANCE.truongMon }),
      makeVdStep('sq_vd_18a', 'step_02_repel_night_prowlers', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_elite', targetCount: 2, guidance: VD_GUIDANCE.outerElite }),
      makeVdStep('sq_vd_18a', 'step_03_offer_summit_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 3, consumeSubmittedMaterials: { thanh_tam_tra: 3 }, guidance: VD_GUIDANCE.truongTamPhong }),
    ],
    rewards: {
      unlockScrollId: 'vo_dang_thai_cuc_than_cong',
      duplicateScrollFallbackReward: { sectContributionRefund: 550, insightCurrent: 340, combatExp: 240 },
      sectSignatureGaugeDelta: 8, insightCurrent: 220,
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-18B', key: 'sq_vd_18b', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 219,
    prerequisiteQuestIds: ['SQ-VD-08', 'SQ-VD-18A'], giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { minRankIndex: 3, minSignatureMargin: 40, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_18b', 'step_01_pure_yang_riddle', {
        objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, guidance: VD_GUIDANCE.truongTamPhong,
        choices: [
          { choiceId: 'choice_scorch_meridian', labelKey: 'sectQuests.vo_dang.sq_vd_18b.choices.scorchMeridian', responseKey: 'sectQuests.vo_dang.sq_vd_18b.choices.scorchMeridianRetry', wrongDoctrineRetryNodeId: 'vd18b_retry_yang' },
          { choiceId: 'choice_gentle_unending_yang', labelKey: 'sectQuests.vo_dang.sq_vd_18b.choices.gentleYang', responseKey: 'sectQuests.vo_dang.sq_vd_18b.choices.gentleYangResp' },
        ],
      }),
      makeVdStep('sq_vd_18b', 'step_02_leader_verification_spar', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongMon }),
    ],
    rewards: {
      unlockScrollId: 'vo_dang_thuan_duong_vo_cuc',
      duplicateScrollFallbackReward: { sectContributionRefund: 950, insightCurrent: 460, combatExp: 350 },
      insightCurrent: 300,
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-19A', key: 'sq_vd_19a', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 220,
    requiredRealmId: 'great_grandmaster', prerequisiteQuestIds: ['SQ-VD-08'],
    giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { minRankIndex: 3, minSignatureMargin: 45, minNpcAffinity: { npcId: 'npc_vo_dang_truong_tam_phong', score: 60 }, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_19a', 'step_01_wordless_cliff_secret', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_19a', 'step_02_patriarch_seal', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, guidance: VD_GUIDANCE.truongMon }),
      makeVdStep('sq_vd_19a', 'step_03_inspect_taiji_cliff', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', targetCount: 1, guidance: VD_GUIDANCE.thaiCucThachBich }),
    ],
    rewards: { insightCurrent: 180, sectSignatureGaugeDelta: 6, npcAffinityDeltas: { npc_vo_dang_truong_mon: 10 } },
  }),
  reviseRoute(makeVdQuest({
    questId: 'SQ-VD-19B', key: 'sq_vd_19b', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 221,
    prerequisiteQuestIds: ['SQ-VD-19A'], giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 3 },
    steps: [
      makeVdStep('sq_vd_19b', 'step_01_prepare_incense_tribute', { objectiveKind: 'submit_materials', targetId: 'tinh_hoa_bao_the', targetCount: 1, consumeSubmittedMaterials: { tinh_hoa_bao_the: 1, thanh_tam_tra: 2 }, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_19b', 'step_02_clear_summit_intruders', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_elite', targetCount: 2, guidance: VD_GUIDANCE.outerElite }),
      makeVdStep('sq_vd_19b', 'step_03_riddle_void_solid', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', targetCount: 1, guidance: VD_GUIDANCE.thaiCucThachBich,
        choices: [
          { choiceId: 'choice_cling_solid', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.clingSolid', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.retryCliff', wrongDoctrineRetryNodeId: 'vd19b_retry_1' },
          { choiceId: 'choice_void_begets_solid', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.voidSolid', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.voidSolidResp' },
        ],
      }),
      makeVdStep('sq_vd_19b', 'step_04_riddle_soft_hard', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', targetCount: 1, guidance: VD_GUIDANCE.thaiCucThachBich,
        choices: [
          { choiceId: 'choice_reject_yang', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.rejectYang', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.retryCliff', wrongDoctrineRetryNodeId: 'vd19b_retry_2' },
          { choiceId: 'choice_soft_harbors_yang', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.softYang', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.softYangResp' },
        ],
      }),
      makeVdStep('sq_vd_19b', 'step_05_riddle_formless', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', targetCount: 1, guidance: VD_GUIDANCE.thaiCucThachBich,
        choices: [
          { choiceId: 'choice_memorize_forms', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.memorizeForms', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.retryCliff', wrongDoctrineRetryNodeId: 'vd19b_retry_3' },
          { choiceId: 'choice_forget_forms_keep_intent', labelKey: 'sectQuests.vo_dang.sq_vd_19b.choices.forgetForms', responseKey: 'sectQuests.vo_dang.sq_vd_19b.choices.forgetFormsResp' },
        ],
      }),
    ],
    rewards: { insightCurrent: 240, sectSignatureGaugeDelta: 6, silver: 160 },
  }), steps => steps.map(step => step.stepId === 'step_04_riddle_soft_hard'
    ? { ...step, objectiveKind: 'talk_npc', targetId: VD_GUIDANCE.duLienChau.targetId, guidance: VD_GUIDANCE.duLienChau,
        descriptionKey: 'sectQuests.vo_dang.sq_vd_19b.askDu' }
    : step)),
  reviseRoute(makeVdQuest({
    questId: 'SQ-VD-19C', key: 'sq_vd_19c', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 222,
    prerequisiteQuestIds: ['SQ-VD-19B'], giverNpcId: 'npc_vo_dang_truong_tung_khe', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { minRankIndex: 3 },
    steps: [
      makeVdStep('sq_vd_19c', 'step_01_meridian_pills', { objectiveKind: 'submit_materials', targetId: 'thong_mach_dan', targetCount: 3, consumeSubmittedMaterials: { thong_mach_dan: 3 }, guidance: VD_GUIDANCE.truongTungKhe }),
      makeVdStep('sq_vd_19c', 'step_02_gate_truong_tung_khe', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_tung_khe', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongTungKhe }),
      makeVdStep('sq_vd_19c', 'step_03_gate_du_lien_chau', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_19c', 'step_04_gate_truong_mon', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongMon }),
      makeVdStep('sq_vd_19c', 'step_05_settle_breath_tu_tieu', { objectiveKind: 'interact_shrine', targetId: 'shrine_vo_dang_tu_tieu', targetCount: 1, guidance: VD_GUIDANCE.tuTieuShrine }),
    ],
    rewards: {
      insightCurrent: 280, combatExp: 220,
      npcAffinityDeltas: { npc_vo_dang_truong_tung_khe: 10, npc_vo_dang_du_lien_chau: 10, npc_vo_dang_truong_mon: 10 },
    },
  }), steps => [
    steps[0]!, steps[1]!, steps[2]!,
    { ...steps[4]!, descriptionKey: 'sectQuests.vo_dang.sq_vd_19c.beforeLeader' },
    steps[3]!,
  ]),
  reviseRoute(makeVdQuest({
    questId: 'SQ-VD-19D', key: 'sq_vd_19d', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 223,
    prerequisiteQuestIds: ['SQ-VD-19C'], giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 3, minSignatureMargin: 50, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_19d', 'step_01_ultimate_spar_patriarch', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_19d', 'step_02_taiji_cliff_transmission', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', targetCount: 1, guidance: VD_GUIDANCE.thaiCucThachBich }),
    ],
    rewards: {
      unlockScrollId: 'vo_dang_tien_thien_thai_cuc_dien',
      insightCurrent: 450, sectContributionDelta: 300, sectSignatureGaugeDelta: 20,
      sectDutyTrigger: { dutyId: 'grant_clean_chu_thien', params: { delta: 3 } },
      titleId: 'title_vo_dang_tien_thien_chan_nhan',
    },
  }), steps => steps.map(step => step.objectiveKind === 'interact_world_landmark' ? doctrineTrial(step, 'yielding') : step)),
]
