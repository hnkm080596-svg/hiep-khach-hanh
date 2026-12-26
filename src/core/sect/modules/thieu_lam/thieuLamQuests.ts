// Rule A13 isolated Sect Quests for Thieu Lam Tu - Pillars 1..5 (SQ-TL-01 .. SQ-TL-14).
// Covers Entry Trials, Rank Trials (0->1->2->3), Tuc Gia -> Xuat Gia Ordination Rite,
// Tao Dia Tang 3-Chapter Bodhi Story, v3.8 Daily/Weekly Commissions, Penance, and 18-Bronze Exit Rite.

import type {
  SectQuestDef,
  SectQuestGuidanceTarget,
  SectQuestPillar,
  SectQuestRepeatPolicy,
  SectQuestRewardExtension,
  SectQuestStatePredicate,
  SectQuestStepDef,
} from '../../SectQuestContracts'
import { THIEU_LAM_SECT_ID } from './thieuLamCatalog'

const TL_ZONE = 'sect_tung_son_thieu_lam'
const FOOT_TL_ZONE = 'foot_thieu_lam'

export const TL_GUIDANCE = {
  tramDich: { zoneId: FOOT_TL_ZONE, targetKind: 'npc', targetId: 'npc_tram_dich', fallbackPosition: { x: 1932, y: 856 } },
  daiHungShrine: { zoneId: TL_ZONE, targetKind: 'shrine', targetId: 'shrine_thieu_lam_dai_hung', fallbackPosition: { x: 2600, y: 1200 } },
  datMaDong: { zoneId: TL_ZONE, targetKind: 'landmark', targetId: 'landmark_thieu_lam_dat_ma_dong', fallbackPosition: { x: 1564, y: 434 } },
  dongNhanArena: { zoneId: TL_ZONE, targetKind: 'formation_arena', targetId: 'thap_bat_dong_nhan', fallbackPosition: { x: 3588, y: 457 } },
  huyenTu: { zoneId: TL_ZONE, targetKind: 'npc', targetId: 'npc_thieu_lam_huyen_tu', fallbackPosition: { x: 2576, y: 1889 } },
  huyenTich: { zoneId: TL_ZONE, targetKind: 'npc', targetId: 'npc_thieu_lam_huyen_tich', fallbackPosition: { x: 3542, y: 1184 } },
  huyenKho: { zoneId: TL_ZONE, targetKind: 'npc', targetId: 'npc_thieu_lam_huyen_kho', fallbackPosition: { x: 1587, y: 1184 } },
  khoTue: { zoneId: TL_ZONE, targetKind: 'npc', targetId: 'npc_thieu_lam_kho_tue', fallbackPosition: { x: 2185, y: 1184 } },
  taoDiaTang: { zoneId: TL_ZONE, targetKind: 'npc', targetId: 'npc_thieu_lam_tao_dia_tang', fallbackPosition: { x: 2944, y: 1227 } },
  outerDaoKhach: { zoneId: TL_ZONE, targetKind: 'spawn', targetId: 'spawn_thieu_lam_outer_dao_khach', fallbackPosition: { x: 500, y: 360 } },
  outerCungThu: { zoneId: TL_ZONE, targetKind: 'spawn', targetId: 'spawn_thieu_lam_outer_cung_thu', fallbackPosition: { x: 740, y: 420 } },
  outerElite: { zoneId: TL_ZONE, targetKind: 'spawn', targetId: 'spawn_thieu_lam_outer_elite', fallbackPosition: { x: 540, y: 680 } },
  giangNamBandit: { zoneId: 'road_so_cap_giang_nam', targetKind: 'spawn', targetId: 'spawn_bandit_ambush_3', fallbackPosition: { x: 3818, y: 555 } },
  tayNamBandit: { zoneId: 'road_hiem_dia_tay_nam', targetKind: 'spawn', targetId: 'spawn_road_hiem_dia_bandit_2', fallbackPosition: { x: 2728, y: 1061 } },
} as const satisfies Readonly<Record<string, SectQuestGuidanceTarget>>

export function makeTlStep(
  questKey: string,
  stepId: string,
  spec: Omit<SectQuestStepDef, 'stepId' | 'titleKey' | 'descriptionKey'>,
): SectQuestStepDef {
  return {
    stepId,
    titleKey: `sectQuests.thieu_lam.${questKey}.steps.${stepId}.title`,
    descriptionKey: `sectQuests.thieu_lam.${questKey}.steps.${stepId}.desc`,
    ...spec,
  }
}

export function makeTlQuest(spec: {
  readonly questId: string
  readonly key: string
  readonly pillar: SectQuestPillar
  readonly repeatPolicy: SectQuestRepeatPolicy
  readonly sortOrder: number
  readonly giverNpcId: string
  readonly turnInNpcId: string
  readonly unlockPredicate: SectQuestStatePredicate
  readonly steps: readonly SectQuestStepDef[]
  readonly rewards: SectQuestRewardExtension
  readonly prerequisiteQuestIds?: readonly string[]
  readonly requiredRealmId?: SectQuestDef['requiredRealmId']
  readonly grantsRankClearanceIndex?: 1 | 2 | 3
}): SectQuestDef {
  return {
    questId: spec.questId,
    sectId: THIEU_LAM_SECT_ID,
    pillar: spec.pillar,
    repeatPolicy: spec.repeatPolicy,
    sortOrder: spec.sortOrder,
    giverNpcId: spec.giverNpcId,
    turnInNpcId: spec.turnInNpcId,
    nameKey: `sectQuests.thieu_lam.${spec.key}.name`,
    summaryKey: `sectQuests.thieu_lam.${spec.key}.summary`,
    ...(spec.requiredRealmId ? { requiredRealmId: spec.requiredRealmId } : {}),
    ...(spec.prerequisiteQuestIds ? { prerequisiteQuestIds: spec.prerequisiteQuestIds } : {}),
    ...(spec.grantsRankClearanceIndex ? { grantsRankClearanceIndex: spec.grantsRankClearanceIndex } : {}),
    unlockPredicate: spec.unlockPredicate,
    steps: spec.steps,
    rewards: spec.rewards,
  }
}

export const THIEU_LAM_CORE_SECT_QUESTS: readonly SectQuestDef[] = [
  makeTlQuest({
    questId: 'SQ-TL-01', key: 'sq_tl_01', pillar: 'entry', repeatPolicy: 'once_ever', sortOrder: 101,
    giverNpcId: 'npc_tram_dich', turnInNpcId: 'npc_thieu_lam_huyen_tich',
    unlockPredicate: { requireNoActiveSect: true, forbidBetrayedSect: true },
    steps: [
      makeTlStep('sq_tl_01', 'step_01_inquire_relay', { objectiveKind: 'talk_npc', targetId: 'npc_tram_dich', targetCount: 1, guidance: TL_GUIDANCE.tramDich }),
      makeTlStep('sq_tl_01', 'step_02_quell_bandits', {
        objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_dao_khach', targetCount: 2, guidance: TL_GUIDANCE.outerDaoKhach,
        choices: [
          { choiceId: 'choice_persuade', labelKey: 'sectQuests.thieu_lam.sq_tl_01.choices.persuade', responseKey: 'sectQuests.thieu_lam.sq_tl_01.choices.persuadeResp', bonusRewards: { insightCurrent: 30 } },
          { choiceId: 'choice_subdue', labelKey: 'sectQuests.thieu_lam.sq_tl_01.choices.subdue', responseKey: 'sectQuests.thieu_lam.sq_tl_01.choices.subdueResp', bonusRewards: { combatExp: 40 } },
        ],
      }),
      makeTlStep('sq_tl_01', 'step_03_incense_dai_hung', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, guidance: TL_GUIDANCE.daiHungShrine }),
    ],
    rewards: { silver: 60, insightCurrent: 70 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-02', key: 'sq_tl_02', pillar: 'entry', repeatPolicy: 'once_ever', sortOrder: 102,
    prerequisiteQuestIds: ['SQ-TL-01'], giverNpcId: 'npc_thieu_lam_huyen_tich', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { requireNoActiveSect: true, forbidBetrayedSect: true },
    steps: [
      makeTlStep('sq_tl_02', 'step_01_vow_compassion', {
        objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tich', targetCount: 1, guidance: TL_GUIDANCE.huyenTich,
        choices: [
          { choiceId: 'choice_vow_hegemony', labelKey: 'sectQuests.thieu_lam.sq_tl_02.choices.vowHegemony', responseKey: 'sectQuests.thieu_lam.sq_tl_02.choices.vowHegemonyRetry', wrongDoctrineRetryNodeId: 'tl02_retry_vow' },
          { choiceId: 'choice_vow_protect_life', labelKey: 'sectQuests.thieu_lam.sq_tl_02.choices.vowProtectLife', responseKey: 'sectQuests.thieu_lam.sq_tl_02.choices.vowProtectLifeResp' },
        ],
      }),
      makeTlStep('sq_tl_02', 'step_02_spar_huyen_tich', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_tich', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenTich }),
      makeTlStep('sq_tl_02', 'step_03_select_branch', {
        objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, guidance: TL_GUIDANCE.huyenTu,
        choices: [
          {
            choiceId: 'choice_join_xuat_gia',
            labelKey: 'sectQuests.thieu_lam.sq_tl_02.choices.joinXuatGia',
            responseKey: 'sectQuests.thieu_lam.sq_tl_02.choices.joinXuatGiaResp',
            bonusRewards: {
              sectDutyTrigger: {
                dutyId: 'enroll_into_sect',
                params: { sectId: THIEU_LAM_SECT_ID, branch: 'xuat_gia', initialPhatPhap: 25, priorChoiceBonus: { questId: 'SQ-TL-01', choiceId: 'choice_persuade', delta: 5 } },
              },
            },
          },
          {
            choiceId: 'choice_join_tuc_gia',
            labelKey: 'sectQuests.thieu_lam.sq_tl_02.choices.joinTucGia',
            responseKey: 'sectQuests.thieu_lam.sq_tl_02.choices.joinTucGiaResp',
            bonusRewards: { sectDutyTrigger: { dutyId: 'enroll_into_sect', params: { sectId: THIEU_LAM_SECT_ID, branch: 'tuc_gia', initialPhatPhap: 20 } } },
          },
        ],
      }),
    ],
    rewards: { unlockScrollId: 'thieu_lam_thien_tong_van_thu', sectContributionDelta: 50, insightCurrent: 80 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-03', key: 'sq_tl_03', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 103,
    requiredRealmId: 'innate', giverNpcId: 'npc_thieu_lam_huyen_kho', turnInNpcId: 'npc_thieu_lam_huyen_kho', grantsRankClearanceIndex: 1,
    unlockPredicate: { minRankIndex: 0, maxRankIndex: 0, minContribution: 300, minSignaturePrimaryByBranch: { xuat_gia: 45, tuc_gia: 30 }, minOwnedSectScrolls: 2, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_03', 'step_01_verify_scrolls', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_kho', targetCount: 1, guidance: TL_GUIDANCE.huyenKho }),
      makeTlStep('sq_tl_03', 'step_02_spar_kho_tue', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_kho_tue', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.khoTue }),
    ],
    rewards: { insightCurrent: 110, sectSignatureGaugeDelta: 4, sectDutyTrigger: { dutyId: 'complete_wooden_dummy_trial' } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-04', key: 'sq_tl_04', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 104,
    requiredRealmId: 'grandmaster', giverNpcId: 'npc_thieu_lam_huyen_tich', turnInNpcId: 'npc_thieu_lam_huyen_tich', grantsRankClearanceIndex: 2,
    unlockPredicate: { minRankIndex: 1, maxRankIndex: 1, minContribution: 900, minSignaturePrimaryByBranch: { xuat_gia: 70, tuc_gia: 40 }, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_04', 'step_01_receive_warrant', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tich', targetCount: 1, guidance: TL_GUIDANCE.huyenTich }),
      makeTlStep('sq_tl_04', 'step_02_quell_giang_nam', { objectiveKind: 'defeat_spawn', targetId: 'spawn_bandit_ambush_3', targetCount: 1, guidance: TL_GUIDANCE.giangNamBandit }),
      makeTlStep('sq_tl_04', 'step_03_quell_tay_nam', {
        objectiveKind: 'defeat_spawn', targetId: 'spawn_road_hiem_dia_bandit_2', targetCount: 1, guidance: TL_GUIDANCE.tayNamBandit,
        choices: [
          { choiceId: 'choice_redeem_compassion', labelKey: 'sectQuests.thieu_lam.sq_tl_04.choices.compassion', responseKey: 'sectQuests.thieu_lam.sq_tl_04.choices.compassionResp', signatureGaugeDelta: 10, bonusRewards: { insightCurrent: 120 } },
          { choiceId: 'choice_vajra_wrath', labelKey: 'sectQuests.thieu_lam.sq_tl_04.choices.vajraWrath', responseKey: 'sectQuests.thieu_lam.sq_tl_04.choices.vajraWrathResp', signatureGaugeDelta: 4, bonusRewards: { combatExp: 180 } },
        ],
      }),
    ],
    rewards: { silver: 140, insightCurrent: 160 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-05', key: 'sq_tl_05', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 105,
    requiredRealmId: 'great_grandmaster', giverNpcId: 'npc_thieu_lam_huyen_tu', turnInNpcId: 'npc_thieu_lam_huyen_tu', grantsRankClearanceIndex: 3,
    unlockPredicate: { minRankIndex: 2, maxRankIndex: 2, minContribution: 2000, minSignaturePrimaryByBranch: { xuat_gia: 85, tuc_gia: 45 }, minSignatureMargin: 0, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_05', 'step_01_zen_discourse', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, stateGoal: { minSignatureMargin: 0 }, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_05', 'step_02_repel_outer_elites', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_elite', targetCount: 2, guidance: TL_GUIDANCE.outerElite }),
      makeTlStep('sq_tl_05', 'step_03_spar_abbot', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, stopAtHp: 1, guidance: TL_GUIDANCE.huyenTu }),
    ],
    rewards: { insightCurrent: 260, titleId: 'title_thieu_lam_ho_phap' },
  }),
  makeTlQuest({
    questId: 'SQ-TL-06', key: 'sq_tl_06', pillar: 'branch_rite', repeatPolicy: 'once_per_enrollment', sortOrder: 106,
    giverNpcId: 'npc_thieu_lam_huyen_tu', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { requiredBranch: 'tuc_gia', requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_06', 'step_01_offer_pure_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 2, consumeSubmittedMaterials: { thanh_tam_tra: 2 }, guidance: TL_GUIDANCE.huyenTu }),
      makeTlStep('sq_tl_06', 'step_02_vow_at_dai_hung', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, guidance: TL_GUIDANCE.daiHungShrine }),
    ],
    rewards: { insightCurrent: 120, sectDutyTrigger: { dutyId: 'convert_to_xuat_gia', params: { preserveRankIndex: true, phatPhapDelta: 10, clearDietaryBuffs: true } } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-07', key: 'sq_tl_07', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 107,
    giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 1, minOwnedSectScrolls: 2 },
    steps: [
      makeTlStep('sq_tl_07', 'step_01_listen_sweeper', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_07', 'step_02_incense_dai_hung', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, guidance: TL_GUIDANCE.daiHungShrine }),
      makeTlStep('sq_tl_07', 'step_03_offer_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 2, consumeSubmittedMaterials: { thanh_tam_tra: 2 }, guidance: TL_GUIDANCE.taoDiaTang }),
    ],
    rewards: { sectContributionDelta: 100, sectSignatureGaugeDelta: 8, insightCurrent: 140, npcAffinityDeltas: { npc_thieu_lam_tao_dia_tang: 15 } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-08', key: 'sq_tl_08', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 108,
    prerequisiteQuestIds: ['SQ-TL-07'], giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 1 },
    steps: [
      makeTlStep('sq_tl_08', 'step_01_prepare_pills', { objectiveKind: 'submit_materials', targetId: 'thong_mach_dan', targetCount: 2, consumeSubmittedMaterials: { thong_mach_dan: 2 }, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_08', 'step_02_subdue_instigators', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_cung_thu', targetCount: 2, guidance: TL_GUIDANCE.outerCungThu }),
      makeTlStep('sq_tl_08', 'step_03_prove_dharma_balance', { objectiveKind: 'reach_sect_state', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, stateGoal: { minActiveSecondaryLoad: 2, minSignatureMargin: 15 }, guidance: TL_GUIDANCE.taoDiaTang }),
    ],
    rewards: { sectContributionDelta: 160, sectSignatureGaugeDelta: 10, insightCurrent: 200, materials: { tinh_hoa_bao_the: 1 }, npcAffinityDeltas: { npc_thieu_lam_tao_dia_tang: 20 } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-09', key: 'sq_tl_09', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 109,
    prerequisiteQuestIds: ['SQ-TL-08'], giverNpcId: 'npc_thieu_lam_tao_dia_tang', turnInNpcId: 'npc_thieu_lam_tao_dia_tang',
    unlockPredicate: { minRankIndex: 2 },
    steps: [
      makeTlStep('sq_tl_09', 'step_01_formless_spar', { objectiveKind: 'spar_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, stopAtHp: 1, stateGoal: { minSignatureMargin: 0 }, guidance: TL_GUIDANCE.taoDiaTang }),
      makeTlStep('sq_tl_09', 'step_02_receive_bodhi_seal', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_tao_dia_tang', targetCount: 1, guidance: TL_GUIDANCE.taoDiaTang }),
    ],
    rewards: { sectContributionDelta: 260, sectSignatureGaugeDelta: 12, insightCurrent: 320, titleId: 'title_thieu_lam_bo_de_vo_tuong', npcAffinityDeltas: { npc_thieu_lam_tao_dia_tang: 25 } },
  }),
  makeTlQuest({
    questId: 'SQ-TL-10', key: 'sq_tl_10', pillar: 'commission', repeatPolicy: 'recurring_daily', sortOrder: 110,
    giverNpcId: 'npc_thieu_lam_kho_tue', turnInNpcId: 'npc_thieu_lam_kho_tue', unlockPredicate: {},
    steps: [makeTlStep('sq_tl_10', 'step_01_deliver_zen_meals', { objectiveKind: 'submit_materials', targetId: 'com_chay_tinh_tam', targetCount: 2, consumeSubmittedMaterials: { com_chay_tinh_tam: 2 }, guidance: TL_GUIDANCE.khoTue })],
    rewards: { sectContributionDelta: 65, sectSignatureGaugeDelta: 3, silver: 80, sixArtExpKey: 'tuu_nghe', sixArtExp: 45 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-11', key: 'sq_tl_11', pillar: 'commission', repeatPolicy: 'recurring_daily', sortOrder: 111,
    giverNpcId: 'npc_thieu_lam_huyen_kho', turnInNpcId: 'npc_thieu_lam_huyen_kho', unlockPredicate: {},
    steps: [makeTlStep('sq_tl_11', 'step_01_deliver_pine_timber', { objectiveKind: 'submit_materials', targetId: 'go_tho', targetCount: 16, consumeSubmittedMaterials: { go_tho: 16 }, guidance: TL_GUIDANCE.huyenKho })],
    rewards: { sectContributionDelta: 75, sectSignatureGaugeDelta: 2, silver: 90, sixArtExpKey: 'cong_tuong', sixArtExp: 50 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-12', key: 'sq_tl_12', pillar: 'commission', repeatPolicy: 'recurring_weekly', sortOrder: 112,
    giverNpcId: 'npc_thieu_lam_kho_tue', turnInNpcId: 'npc_thieu_lam_kho_tue', unlockPredicate: {},
    steps: [
      makeTlStep('sq_tl_12', 'step_01_sweep_bandits', { objectiveKind: 'defeat_spawn', targetId: 'spawn_thieu_lam_outer_dao_khach', targetCount: 2, guidance: TL_GUIDANCE.outerDaoKhach }),
      makeTlStep('sq_tl_12', 'step_02_patrol_relay', {
        objectiveKind: 'talk_npc', targetId: 'npc_tram_dich', targetCount: 1, guidance: TL_GUIDANCE.tramDich,
        choices: [
          { choiceId: 'choice_alms_rations', labelKey: 'sectQuests.thieu_lam.sq_tl_12.choices.alms', responseKey: 'sectQuests.thieu_lam.sq_tl_12.choices.almsResp', signatureGaugeDelta: 8, bonusRewards: { insightCurrent: 140 } },
          { choiceId: 'choice_guard_armory', labelKey: 'sectQuests.thieu_lam.sq_tl_12.choices.armory', responseKey: 'sectQuests.thieu_lam.sq_tl_12.choices.armoryResp', bonusRewards: { silver: 160, materials: { doan_bao_thach: 2 } } },
        ],
      }),
    ],
    rewards: { sectContributionDelta: 150 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-13', key: 'sq_tl_13', pillar: 'penance', repeatPolicy: 'conditional_state', sortOrder: 113,
    giverNpcId: 'npc_thieu_lam_huyen_tich', turnInNpcId: 'npc_thieu_lam_huyen_tich',
    unlockPredicate: { requireAbnormalOrPenanceState: true },
    steps: [
      makeTlStep('sq_tl_13', 'step_01_repent_incense', { objectiveKind: 'interact_shrine', targetId: 'shrine_thieu_lam_dai_hung', targetCount: 1, guidance: TL_GUIDANCE.daiHungShrine }),
      makeTlStep('sq_tl_13', 'step_02_offer_penance_items', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 1, consumeSubmittedMaterials: { thanh_tam_tra: 1, than_cui: 2 }, guidance: TL_GUIDANCE.huyenTich }),
    ],
    rewards: { sectDutyTrigger: { dutyId: 'penance' }, sectSignatureGaugeDelta: 10 },
  }),
  makeTlQuest({
    questId: 'SQ-TL-14', key: 'sq_tl_14', pillar: 'exit_rite', repeatPolicy: 'once_per_enrollment', sortOrder: 114,
    giverNpcId: 'npc_thieu_lam_huyen_tu', turnInNpcId: 'npc_thieu_lam_huyen_tu',
    unlockPredicate: { minRankIndex: 1, requireZeroPenance: true },
    steps: [
      makeTlStep('sq_tl_14', 'step_01_request_exit_rite', { objectiveKind: 'talk_npc', targetId: 'npc_thieu_lam_huyen_tu', targetCount: 1, guidance: TL_GUIDANCE.huyenTu }),
      makeTlStep('sq_tl_14', 'step_02_clear_eighteen_bronze', { objectiveKind: 'clear_exit_formation', targetId: 'thap_bat_dong_nhan', targetCount: 1, guidance: TL_GUIDANCE.dongNhanArena }),
    ],
    rewards: { insightCurrent: 200, titleId: 'title_thieu_lam_xuat_su_vien_man', sectDutyTrigger: { dutyId: 'clear_lawful_exit' } },
  }),
]
