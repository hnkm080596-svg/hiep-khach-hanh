// Rule A13 isolated Sect Quests for Thieu Lam Tu - Pillar 6 Secret Manuals (SQ-TL-15 .. SQ-TL-19D).
// Covers Nhat Vi Do Giang, Thieu Lam Cuu Duong, Dat Ma Tam Tuyet (T5 Weapon Paths),
// Dich Can Kinh (Xuat Gia 2-Chapter Chain), and 4-Chapter Epic Dat Ma Dien Bich -> Tay Tuy Kinh.

import { doctrineTrial, reviseRoute } from '../../sectQuestRoute'
import type { SectQuestDef } from '../../SectQuestContracts'
import { makeTlQuest, makeTlStep, TL_GUIDANCE } from './thieuLamQuests'

const TRAN_PHAI_FALLBACK = { sectContributionRefund: 750, insightCurrent: 420, combatExp: 360 } as const

export const THIEU_LAM_MANUAL_SECT_QUESTS: readonly SectQuestDef[] = [
  makeTlQuest({
    questId: 'SQ-TL-15', key: 'sq_tl_15', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 115,
    prerequisiteQuestIds: ['SQ-TL-03'], giverNpcId: 'npc_thieu_lam_kho_tue', turnInNpcId: 'npc_thieu_lam_huyen_kho',
    unlockPredicate: { minRankIndex: 1 },
    steps: [
      makeTlStep('sq_tl_15', 'step_01_reed_parable', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_kho_tue', targetCount: 1, guidance: TL_GUIDANCE.khoTue }),
      makeTlStep('sq_tl_15', 'step_02_gather_flexible_timber', { objectiveKind: 'submit_materials', targetId: 'go_than', targetCount: 3, consumeSubmittedMaterials: { go_than: 3 }, guidance: TL_GUIDANCE.khoTue }),
      makeTlStep('sq_tl_15', 'step_03_bell_endurance_spar', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_kho', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenKho }),
    ],
    rewards: {
      unlockScrollId: 'bk_tl_nhat_vi_do_giang',
      duplicateScrollFallbackReward: { sectContributionRefund: 220, insightCurrent: 180, combatExp: 140 },
      sectSignatureGaugeDelta: 5, insightCurrent: 160,
      npcAffinityDeltas: { npc_thieu_lam_kho_tue: 10, npc_thieu_lam_huyen_kho: 10 },
    },
  }),
  makeTlQuest({
    questId: 'SQ-TL-16', key: 'sq_tl_16', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 116,
    prerequisiteQuestIds: ['SQ-TL-07'], giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 2 },
    steps: [
      makeTlStep('sq_tl_16', 'step_01_missing_lankavatara_folio', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_16', 'step_02_reclaim_folio', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_cung_thu', targetCount: 2, guidance: TL_GUIDANCE.outerCungThu }),
      makeTlStep('sq_tl_16', 'step_03_quell_folio_leader', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_elite', targetCount: 1, guidance: TL_GUIDANCE.outerElite }),
      makeTlStep('sq_tl_16', 'step_04_kindle_nine_yang', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, consumeSubmittedMaterials: { thong_mach_dan: 2 }, guidance: TL_GUIDANCE.daiHungShrine }),
    ],
    rewards: {
      unlockScrollId: 'thieu_lam_cuu_duong_cong',
      duplicateScrollFallbackReward: { sectContributionRefund: 500, insightCurrent: 320 },
      sectSignatureGaugeDelta: 8, insightCurrent: 180,
      npcAffinityDeltas: { npc_thieu_lam_tao_dia_tang: 12 },
    },
  }),
  makeTlQuest({
    questId: 'SQ-TL-17', key: 'sq_tl_17', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 117,
    giverNpcId: 'npc_thieu_lam_huyen_kho', turnInNpcId: 'npc_thieu_lam_huyen_kho',
    unlockPredicate: {
      minRankIndex: 3,
      anyOfWeaponPaths: [
        { weaponKey: 'dao', minScore: 60, requiredScrollId: 'bk_tl_thien_truc_tuyet_dao' },
        { weaponKey: 'quyen', minScore: 60, requiredScrollId: 'bk_tl_dai_luc_kim_cang_chuong' },
        { weaponKey: 'con', minScore: 60, requiredScrollId: 'bk_tl_phong_ma_truong' },
      ],
    },
    steps: [
      makeTlStep('sq_tl_17', 'step_01_choose_supreme_weapon_way', {
        objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_kho', targetCount: 1, guidance: TL_GUIDANCE.huyenKho,
        choices: [
          {
            choiceId: 'choice_tran_dao', labelKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranDao', responseKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranDaoResp',
            requiresWeaponMastery: { weaponKey: 'dao', minScore: 60 }, requiresOwnedScrollId: 'bk_tl_thien_truc_tuyet_dao',
            bonusRewards: { unlockScrollId: 'bk_tl_tam_gioi_quy_thien', duplicateScrollFallbackReward: TRAN_PHAI_FALLBACK },
          },
          {
            choiceId: 'choice_tran_quyen', labelKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranQuyen', responseKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranQuyenResp',
            requiresWeaponMastery: { weaponKey: 'quyen', minScore: 60 }, requiresOwnedScrollId: 'bk_tl_dai_luc_kim_cang_chuong',
            bonusRewards: { unlockScrollId: 'bk_tl_ban_nhuoc_chuong', duplicateScrollFallbackReward: TRAN_PHAI_FALLBACK },
          },
          {
            choiceId: 'choice_tran_con', labelKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranCon', responseKey: 'sectQuests.thieu_lam.sq_tl_17.choices.tranConResp',
            requiresWeaponMastery: { weaponKey: 'con', minScore: 60 }, requiresOwnedScrollId: 'bk_tl_phong_ma_truong',
            bonusRewards: { unlockScrollId: 'bk_tl_phuc_ma_thap_bat_con', duplicateScrollFallbackReward: TRAN_PHAI_FALLBACK },
          },
        ],
      }),
      makeTlStep('sq_tl_17', 'step_02_forge_votive_offering', { objectiveKind: 'submit_materials', targetId: 'tinh_luyen_thiet', targetCount: 4, consumeSubmittedMaterials: { tinh_luyen_thiet: 4, doan_bao_thach: 2 }, guidance: TL_GUIDANCE.huyenKho }),
      makeTlStep('sq_tl_17', 'step_03_spar_huyen_kho', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_kho', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenKho }),
      makeTlStep('sq_tl_17', 'step_04_spar_kho_tue', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_kho_tue', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.khoTue }),
    ],
    rewards: { insightCurrent: 220, npcAffinityDeltas: { npc_thieu_lam_huyen_kho: 12 } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-18A', key: 'sq_tl_18a', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 118,
    prerequisiteQuestIds: ['SQ-TL-09'], giverNpcId: 'npc_thieu_lam_huyen_tu', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { requiredBranch: 'xuat_gia', minRankIndex: 3, minSignaturePrimary: 85 },
    steps: [
      makeTlStep('sq_tl_18a', 'step_01_abbot_warning', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, guidance: TL_GUIDANCE.huyenTu }),
      makeTlStep('sq_tl_18a', 'step_02_night_watch_elites', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_elite', targetCount: 2, guidance: TL_GUIDANCE.outerElite }),
      makeTlStep('sq_tl_18a', 'step_03_guard_pavilion_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 3, consumeSubmittedMaterials: { thanh_tam_tra: 3 }, guidance: TL_GUIDANCE.taoDiaTang }),
    ],
    rewards: { sectContributionDelta: 180, sectSignatureGaugeDelta: 6, insightCurrent: 220 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-18B', key: 'sq_tl_18b', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 119,
    prerequisiteQuestIds: ['SQ-TL-18A'], giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { requiredBranch: 'xuat_gia', minRankIndex: 3 },
    steps: [
      makeTlStep('sq_tl_18b', 'step_01_sanskrit_diagram', {
        objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, guidance: TL_GUIDANCE.taoDiaTang,
        choices: [
          { choiceId: 'choice_force_meridian', labelKey: 'sectQuests.thieu_lam.sq_tl_18b.choices.forceMeridian', responseKey: 'sectQuests.thieu_lam.sq_tl_18b.choices.forceMeridianRetry', wrongDoctrineRetryNodeId: 'tl18b_retry_sanskrit' },
          { choiceId: 'choice_unattached_flow', labelKey: 'sectQuests.thieu_lam.sq_tl_18b.choices.unattachedFlow', responseKey: 'sectQuests.thieu_lam.sq_tl_18b.choices.unattachedFlowResp' },
        ],
      }),
      makeTlStep('sq_tl_18b', 'step_02_abbot_impart_spar', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenTu }),
    ],
    rewards: {
      unlockScrollId: 'thieu_lam_dich_can_kinh',
      duplicateScrollFallbackReward: { sectContributionRefund: 900, insightCurrent: 450, combatExp: 350 },
      insightCurrent: 300,
    },
  }),
  makeTlQuest({
    questId: 'SQ-TL-19A', key: 'sq_tl_19a', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 120,
    requiredRealmId: 'great_grandmaster', prerequisiteQuestIds: ['SQ-TL-09'],
    giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { minRankIndex: 3, minSignaturePrimaryByBranch: { xuat_gia: 90, tuc_gia: 45 }, minNpcAffinity: { npcId: 'npc_thieu_lam_tao_dia_tang', score: 60 }, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_19a', 'step_01_lost_second_classic', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_19a', 'step_02_abbot_seal', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, guidance: TL_GUIDANCE.huyenTu }),
      makeTlStep('sq_tl_19a', 'step_03_inspect_wall_shadow', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', targetCount: 1, guidance: TL_GUIDANCE.datMaDong }),
    ],
    rewards: { insightCurrent: 180, sectSignatureGaugeDelta: 4, npcAffinityDeltas: { npc_thieu_lam_huyen_tu: 10 } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-19B', key: 'sq_tl_19b', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 121,
    prerequisiteQuestIds: ['SQ-TL-19A'], giverNpcId: 'npc_thieu_lam_huyen_tu', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 3 },
    steps: [
      makeTlStep('sq_tl_19b', 'step_01_craft_rubbing_offerings', { objectiveKind: 'submit_materials', targetId: 'tinh_hoa_bao_the', targetCount: 1, consumeSubmittedMaterials: { tinh_hoa_bao_the: 1, thanh_tam_tra: 2, than_cui: 4 }, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_19b', 'step_02_clear_ridge_disturbance', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_elite', targetCount: 2, guidance: TL_GUIDANCE.outerElite }),
      makeTlStep('sq_tl_19b', 'step_03_sever_attachment_victory', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', targetCount: 1, guidance: TL_GUIDANCE.datMaDong,
        choices: [
          { choiceId: 'choice_obsess_victory', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.obsessVictory', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.retryAttachment', wrongDoctrineRetryNodeId: 'tl19b_retry_attachment_1' },
          { choiceId: 'choice_sever_victory', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.severVictory', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.severVictoryResp' },
        ],
      }),
      makeTlStep('sq_tl_19b', 'step_04_sever_attachment_rigidity', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', targetCount: 1, guidance: TL_GUIDANCE.datMaDong,
        choices: [
          { choiceId: 'choice_obsess_gang', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.obsessGang', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.retryAttachment', wrongDoctrineRetryNodeId: 'tl19b_retry_attachment_2' },
          { choiceId: 'choice_yang_nurtures_marrow', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.yangMarrow', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.yangMarrowResp' },
        ],
      }),
      makeTlStep('sq_tl_19b', 'step_05_sever_attachment_form', {
        objectiveKind: 'interact_world_landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', targetCount: 1, guidance: TL_GUIDANCE.datMaDong,
        choices: [
          { choiceId: 'choice_obsess_robe', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.obsessRobe', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.retryAttachment', wrongDoctrineRetryNodeId: 'tl19b_retry_attachment_3' },
          { choiceId: 'choice_dharma_in_heart', labelKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.dharmaInHeart', responseKey: 'sectQuests.thieu_lam.sq_tl_19b.choices.dharmaInHeartResp' },
        ],
      }),
    ],
    rewards: { insightCurrent: 240, sectSignatureGaugeDelta: 5, silver: 160 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-19C', key: 'sq_tl_19c', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 122,
    prerequisiteQuestIds: ['SQ-TL-19B'], giverNpcId: 'npc_thieu_lam_huyen_kho', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { minRankIndex: 3 },
    steps: [
      makeTlStep('sq_tl_19c', 'step_01_meridian_pills', { objectiveKind: 'submit_materials', targetId: 'thong_mach_dan', targetCount: 3, consumeSubmittedMaterials: { thong_mach_dan: 3 }, guidance: TL_GUIDANCE.huyenKho }),
      makeTlStep('sq_tl_19c', 'step_02_gate_huyen_kho', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_kho', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenKho }),
      makeTlStep('sq_tl_19c', 'step_03_gate_huyen_tich', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_tich', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenTich }),
      makeTlStep('sq_tl_19c', 'step_04_gate_huyen_tu', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenTu }),
      makeTlStep('sq_tl_19c', 'step_05_seal_pure_qi', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, guidance: TL_GUIDANCE.daiHungShrine }),
    ],
    rewards: {
      insightCurrent: 280, combatExp: 220,
      npcAffinityDeltas: { npc_thieu_lam_huyen_kho: 10, npc_thieu_lam_huyen_tich: 10, npc_thieu_lam_huyen_tu: 10 },
    },
  }),
  reviseRoute(makeTlQuest({
    questId: 'SQ-TL-19D', key: 'sq_tl_19d', pillar: 'secret_manual', repeatPolicy: 'once_ever', sortOrder: 123,
    prerequisiteQuestIds: ['SQ-TL-19C'], giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 3, minSignatureMarginByBranch: { xuat_gia: 20, tuc_gia: 15 }, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_19d', 'step_01_ultimate_spar_tao_dia_tang', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_19d', 'step_02_bodhidharma_transmission', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', targetCount: 1, guidance: TL_GUIDANCE.datMaDong }),
    ],
    rewards: {
      unlockScrollId: 'thieu_lam_tay_tuy_kinh',
      insightCurrent: 450, sectContributionDelta: 300, sectSignatureGaugeDelta: 15,
      titleId: 'title_thieu_lam_dat_ma_chan_truyen',
    },
  }), steps => steps.map(step => step.objectiveKind === 'interact_world_landmark' ? doctrineTrial(step, 'stillness') : step)),
]
