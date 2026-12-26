// Rule A13 isolated Sect Quests for Vo Dang Phai - Pillars 1..5 (SQ-VD-01 .. SQ-VD-14).
// Covers Entry Trials (Unified Seven Heroes Oath), Rank Trials (300/900/2000 CH),
// Truong Tam Phong 3-Chapter Taiji Story, 4 v3.8 Commissions (Herbs, Tea, Sword Forge, Patrol),
// Tu Qua Nhai Penance, and Chan Vo That Tiet 3D Exit Rite.

import { doctrineTrial, reviseRoute } from '../../sectQuestRoute'
import type {
  SectQuestDef,
  SectQuestGuidanceTarget,
  SectQuestPillar,
  SectQuestRepeatPolicy,
  SectQuestRewardExtension,
  SectQuestStatePredicate,
  SectQuestStepDef,
} from '../../SectQuestContracts'
import { VO_DANG_SECT_ID } from './voDangCatalog'

const VD_ZONE = 'sect_vo_dang'
const FOOT_VD_ZONE = 'foot_vo_dang'

export const VD_GUIDANCE = {
  tramDich: { zoneId: FOOT_VD_ZONE, targetKind: 'npc', targetId: 'npc_tram_dich', fallbackPosition: { x: 1932, y: 856 } },
  tuTieuShrine: { zoneId: VD_ZONE, targetKind: 'shrine', targetId: 'shrine_vo_dang_tu_tieu', fallbackPosition: { x: 2600, y: 1500 } },
  tuQuaNhai: { zoneId: VD_ZONE, targetKind: 'landmark', targetId: 'landmark_vo_dang_tu_qua_nhai', fallbackPosition: { x: 1810, y: 605 } },
  thaiCucThachBich: { zoneId: VD_ZONE, targetKind: 'landmark', targetId: 'landmark_vo_dang_thai_cuc_thach_bich', fallbackPosition: { x: 3670, y: 520 } },
  thatTietArena: { zoneId: VD_ZONE, targetKind: 'formation_arena', targetId: 'chan_vo_that_tiet', fallbackPosition: { x: 4830, y: 1568 } },
  truongMon: { zoneId: VD_ZONE, targetKind: 'npc', targetId: 'npc_vo_dang_truong_mon', fallbackPosition: { x: 2714, y: 1454 } },
  truongTamPhong: { zoneId: VD_ZONE, targetKind: 'npc', targetId: 'npc_vo_dang_truong_tam_phong', fallbackPosition: { x: 3496, y: 485 } },
  duLienChau: { zoneId: VD_ZONE, targetKind: 'npc', targetId: 'npc_vo_dang_du_lien_chau', fallbackPosition: { x: 4508, y: 1711 } },
  truongTungKhe: { zoneId: VD_ZONE, targetKind: 'npc', targetId: 'npc_vo_dang_truong_tung_khe', fallbackPosition: { x: 2024, y: 2082 } },
  outerThuongKhach: { zoneId: VD_ZONE, targetKind: 'spawn', targetId: 'spawn_vo_dang_outer_thuong_khach', fallbackPosition: { x: 460, y: 560 } },
  outerAmKhi: { zoneId: VD_ZONE, targetKind: 'spawn', targetId: 'spawn_vo_dang_outer_am_khi', fallbackPosition: { x: 740, y: 780 } },
  outerElite: { zoneId: VD_ZONE, targetKind: 'spawn', targetId: 'spawn_vo_dang_outer_elite', fallbackPosition: { x: 500, y: 1280 } },
  giangNamBandit: { zoneId: 'road_so_cap_giang_nam', targetKind: 'spawn', targetId: 'spawn_bandit_ambush_3', fallbackPosition: { x: 3818, y: 555 } },
  tayNamBandit: { zoneId: 'road_hiem_dia_tay_nam', targetKind: 'spawn', targetId: 'spawn_road_hiem_dia_bandit_2', fallbackPosition: { x: 2728, y: 1061 } },
} as const satisfies Readonly<Record<string, SectQuestGuidanceTarget>>

export function makeVdStep(
  questKey: string,
  stepId: string,
  spec: Omit<SectQuestStepDef, 'stepId' | 'titleKey' | 'descriptionKey'>,
): SectQuestStepDef {
  return {
    stepId,
    titleKey: `sectQuests.vo_dang.${questKey}.steps.${stepId}.title`,
    descriptionKey: `sectQuests.vo_dang.${questKey}.steps.${stepId}.desc`,
    ...spec,
  }
}

export function makeVdQuest(spec: {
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
    sectId: VO_DANG_SECT_ID,
    pillar: spec.pillar,
    repeatPolicy: spec.repeatPolicy,
    sortOrder: spec.sortOrder,
    giverNpcId: spec.giverNpcId,
    turnInNpcId: spec.turnInNpcId,
    nameKey: `sectQuests.vo_dang.${spec.key}.name`,
    summaryKey: `sectQuests.vo_dang.${spec.key}.summary`,
    ...(spec.requiredRealmId ? { requiredRealmId: spec.requiredRealmId } : {}),
    ...(spec.prerequisiteQuestIds ? { prerequisiteQuestIds: spec.prerequisiteQuestIds } : {}),
    ...(spec.grantsRankClearanceIndex ? { grantsRankClearanceIndex: spec.grantsRankClearanceIndex } : {}),
    unlockPredicate: spec.unlockPredicate,
    steps: spec.steps,
    rewards: spec.rewards,
  }
}

export const VO_DANG_CORE_SECT_QUESTS: readonly SectQuestDef[] = [
  reviseRoute(makeVdQuest({
    questId: 'SQ-VD-01', key: 'sq_vd_01', pillar: 'entry', repeatPolicy: 'once_ever', sortOrder: 201,
    giverNpcId: 'npc_tram_dich', turnInNpcId: 'npc_vo_dang_truong_tung_khe',
    unlockPredicate: { requireNoActiveSect: true, forbidBetrayedSect: true },
    steps: [
      makeVdStep('sq_vd_01', 'step_01_inquire_relay', { objectiveKind: 'talk_npc', targetId: 'npc_tram_dich', targetCount: 1, guidance: VD_GUIDANCE.tramDich }),
      makeVdStep('sq_vd_01', 'step_02_quell_highwaymen', {
        objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_thuong_khach', targetCount: 2, guidance: VD_GUIDANCE.outerThuongKhach,
        choices: [
          { choiceId: 'choice_deflect_mercy', labelKey: 'sectQuests.vo_dang.sq_vd_01.choices.deflectMercy', responseKey: 'sectQuests.vo_dang.sq_vd_01.choices.deflectMercyResp', bonusRewards: { insightCurrent: 30 } },
          { choiceId: 'choice_righteous_blade', labelKey: 'sectQuests.vo_dang.sq_vd_01.choices.righteousBlade', responseKey: 'sectQuests.vo_dang.sq_vd_01.choices.righteousBladeResp', bonusRewards: { combatExp: 40 } },
        ],
      }),
      makeVdStep('sq_vd_01', 'step_03_incense_tu_tieu', { objectiveKind: 'interact_shrine', targetId: 'shrine_vo_dang_tu_tieu', targetCount: 1, guidance: VD_GUIDANCE.tuTieuShrine }),
    ],
    rewards: { silver: 60, insightCurrent: 70 },
  }), steps => steps.map(step => step.stepId === 'step_03_incense_tu_tieu'
    ? doctrineTrial({ ...step, objectiveKind: 'talk_npc', targetId: VD_GUIDANCE.duLienChau.targetId, guidance: VD_GUIDANCE.duLienChau }, 'crossing')
    : step)),
  makeVdQuest({
    questId: 'SQ-VD-02', key: 'sq_vd_02', pillar: 'entry', repeatPolicy: 'once_ever', sortOrder: 202,
    prerequisiteQuestIds: ['SQ-VD-01'], giverNpcId: 'npc_vo_dang_du_lien_chau', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { requireNoActiveSect: true, forbidBetrayedSect: true },
    steps: [
      makeVdStep('sq_vd_02', 'step_01_vow_chivalry', {
        objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, guidance: VD_GUIDANCE.duLienChau,
        choices: [
          { choiceId: 'choice_vow_domination', labelKey: 'sectQuests.vo_dang.sq_vd_02.choices.vowDomination', responseKey: 'sectQuests.vo_dang.sq_vd_02.choices.vowDominationRetry', wrongDoctrineRetryNodeId: 'vd02_retry_vow' },
          { choiceId: 'choice_vow_stillness_chivalry', labelKey: 'sectQuests.vo_dang.sq_vd_02.choices.vowChivalry', responseKey: 'sectQuests.vo_dang.sq_vd_02.choices.vowChivalryResp' },
        ],
      }),
      makeVdStep('sq_vd_02', 'step_02_spar_du_lien_chau', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_02', 'step_03_oath_seven_heroes', {
        objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, guidance: VD_GUIDANCE.truongMon,
        choices: [
          {
            choiceId: 'choice_enroll_vo_dang',
            labelKey: 'sectQuests.vo_dang.sq_vd_02.choices.enrollVoDang',
            responseKey: 'sectQuests.vo_dang.sq_vd_02.choices.enrollVoDangResp',
            bonusRewards: {
              sectDutyTrigger: {
                dutyId: 'enroll_into_sect',
                params: {
                  sectId: VO_DANG_SECT_ID,
                  initialSignatureDelta: 25,
                  priorChoiceBonus: { questId: 'SQ-VD-01', choiceId: 'choice_deflect_mercy', delta: 5 },
                },
              },
            },
          },
        ],
      }),
    ],
    rewards: { unlockScrollId: 'vo_dang_noi_dan_tam_phap', sectContributionDelta: 50, insightCurrent: 80 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-03', key: 'sq_vd_03', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 203,
    requiredRealmId: 'innate', giverNpcId: 'npc_vo_dang_truong_tung_khe', turnInNpcId: 'npc_vo_dang_truong_tung_khe', grantsRankClearanceIndex: 1,
    unlockPredicate: { minRankIndex: 0, maxRankIndex: 0, minContribution: 300, minSignatureMargin: 15, minOwnedSectScrolls: 2, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_03', 'step_01_verify_basics', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tung_khe', targetCount: 1, guidance: VD_GUIDANCE.truongTungKhe }),
      makeVdStep('sq_vd_03', 'step_02_spar_truong_tung_khe', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_tung_khe', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongTungKhe }),
    ],
    rewards: { insightCurrent: 110, sectSignatureGaugeDelta: 6 },
  }),
  reviseRoute(makeVdQuest({
    questId: 'SQ-VD-04', key: 'sq_vd_04', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 204,
    requiredRealmId: 'grandmaster', giverNpcId: 'npc_vo_dang_du_lien_chau', turnInNpcId: 'npc_vo_dang_du_lien_chau', grantsRankClearanceIndex: 2,
    unlockPredicate: { minRankIndex: 1, maxRankIndex: 1, minContribution: 900, minSignatureMargin: 25, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_04', 'step_01_receive_sword_warrant', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_du_lien_chau', targetCount: 1, guidance: VD_GUIDANCE.duLienChau }),
      makeVdStep('sq_vd_04', 'step_02_quell_giang_nam', { objectiveKind: 'defeat_spawn', targetId: 'spawn_bandit_ambush_3', targetCount: 1, guidance: VD_GUIDANCE.giangNamBandit }),
      makeVdStep('sq_vd_04', 'step_03_quell_tay_nam', {
        objectiveKind: 'defeat_spawn', targetId: 'spawn_road_hiem_dia_bandit_2', targetCount: 1, guidance: VD_GUIDANCE.tayNamBandit,
        choices: [
          { choiceId: 'choice_soft_deflection', labelKey: 'sectQuests.vo_dang.sq_vd_04.choices.softDeflection', responseKey: 'sectQuests.vo_dang.sq_vd_04.choices.softDeflectionResp', signatureGaugeDelta: 10, bonusRewards: { insightCurrent: 120 } },
          { choiceId: 'choice_zhenwu_judgment', labelKey: 'sectQuests.vo_dang.sq_vd_04.choices.zhenwuJudgment', responseKey: 'sectQuests.vo_dang.sq_vd_04.choices.zhenwuJudgmentResp', signatureGaugeDelta: 4, bonusRewards: { combatExp: 180 } },
        ],
      }),
    ],
    rewards: { silver: 140, insightCurrent: 160 },
  }), steps => steps.map(step => step.stepId === 'step_02_quell_giang_nam'
    ? makeVdStep('sq_vd_04', 'step_02_turn_wind', { objectiveKind: 'defeat_spawn', targetId: VD_GUIDANCE.outerElite.targetId, targetCount: 1, guidance: VD_GUIDANCE.outerElite })
    : step)),
  makeVdQuest({
    questId: 'SQ-VD-05', key: 'sq_vd_05', pillar: 'rank_trial', repeatPolicy: 'once_per_enrollment', sortOrder: 205,
    requiredRealmId: 'great_grandmaster', giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_mon', grantsRankClearanceIndex: 3,
    unlockPredicate: { minRankIndex: 2, maxRankIndex: 2, minContribution: 2000, minSignatureMargin: 40, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_05', 'step_01_tao_discourse', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, stateGoal: { minSignatureMargin: 40 }, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_05', 'step_02_repel_outer_elites', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_elite', targetCount: 2, guidance: VD_GUIDANCE.outerElite }),
      makeVdStep('sq_vd_05', 'step_03_spar_leader', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, stopAtHp: 1, guidance: VD_GUIDANCE.truongMon }),
    ],
    rewards: { insightCurrent: 260, titleId: 'title_vo_dang_that_hiep' },
  }),
  makeVdQuest({
    questId: 'SQ-VD-06', key: 'sq_vd_06', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 206,
    giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 1, minOwnedSectScrolls: 2 },
    steps: [
      makeVdStep('sq_vd_06', 'step_01_listen_patriarch', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_06', 'step_02_gaze_clouds', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_tu_qua_nhai', targetCount: 1, guidance: VD_GUIDANCE.tuQuaNhai }),
      makeVdStep('sq_vd_06', 'step_03_offer_cloud_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 2, consumeSubmittedMaterials: { thanh_tam_tra: 2 }, guidance: VD_GUIDANCE.truongTamPhong }),
    ],
    rewards: {
      sectContributionDelta: 100, sectSignatureGaugeDelta: 10, insightCurrent: 140,
      sectDutyTrigger: { dutyId: 'grant_clean_chu_thien', params: { delta: 1 } },
      npcAffinityDeltas: { npc_vo_dang_truong_tam_phong: 15 },
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-07', key: 'sq_vd_07', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 207,
    prerequisiteQuestIds: ['SQ-VD-06'], giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 1 },
    steps: [
      makeVdStep('sq_vd_07', 'step_01_meridian_pills', { objectiveKind: 'submit_materials', targetId: 'thong_mach_dan', targetCount: 2, consumeSubmittedMaterials: { thong_mach_dan: 2 }, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_07', 'step_02_deflect_dart_raiders', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_am_khi', targetCount: 2, guidance: VD_GUIDANCE.outerAmKhi }),
      makeVdStep('sq_vd_07', 'step_03_prove_taiji_harmony', { objectiveKind: 'reach_sect_state', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, stateGoal: { minSignatureMargin: 25, requireZeroPenance: true }, guidance: VD_GUIDANCE.truongTamPhong }),
    ],
    rewards: {
      sectContributionDelta: 160, sectSignatureGaugeDelta: 12, insightCurrent: 200,
      materials: { tinh_hoa_bao_the: 1 },
      npcAffinityDeltas: { npc_vo_dang_truong_tam_phong: 20 },
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-08', key: 'sq_vd_08', pillar: 'signature_story', repeatPolicy: 'once_ever', sortOrder: 208,
    prerequisiteQuestIds: ['SQ-VD-07'], giverNpcId: 'npc_vo_dang_truong_tam_phong', turnInNpcId: 'npc_vo_dang_truong_tam_phong',
    unlockPredicate: { minRankIndex: 2 },
    steps: [
      makeVdStep('sq_vd_08', 'step_01_formless_taiji_spar', { objectiveKind: 'spar_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, stopAtHp: 1, stateGoal: { minSignatureMargin: 20 }, guidance: VD_GUIDANCE.truongTamPhong }),
      makeVdStep('sq_vd_08', 'step_02_receive_taiji_seal', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_tam_phong', targetCount: 1, guidance: VD_GUIDANCE.truongTamPhong }),
    ],
    rewards: {
      sectContributionDelta: 260, sectSignatureGaugeDelta: 15, insightCurrent: 320,
      titleId: 'title_vo_dang_thai_cuc_tong_su',
      sectDutyTrigger: { dutyId: 'grant_clean_chu_thien', params: { delta: 2 } },
      npcAffinityDeltas: { npc_vo_dang_truong_tam_phong: 25 },
    },
  }),
  makeVdQuest({
    questId: 'SQ-VD-09', key: 'sq_vd_09', pillar: 'commission', repeatPolicy: 'recurring_daily', sortOrder: 209,
    giverNpcId: 'npc_vo_dang_truong_tung_khe', turnInNpcId: 'npc_vo_dang_truong_tung_khe', unlockPredicate: {},
    steps: [makeVdStep('sq_vd_09', 'step_01_deliver_mountain_herbs', { objectiveKind: 'submit_materials', targetId: 'cam_thao', targetCount: 4, consumeSubmittedMaterials: { cam_thao: 4 }, guidance: VD_GUIDANCE.truongTungKhe })],
    rewards: { sectContributionDelta: 65, sectSignatureGaugeDelta: 4, silver: 80, sixArtExpKey: 'y_thuat', sixArtExp: 45 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-10', key: 'sq_vd_10', pillar: 'commission', repeatPolicy: 'recurring_daily', sortOrder: 210,
    giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_mon', unlockPredicate: {},
    steps: [makeVdStep('sq_vd_10', 'step_01_deliver_vong_van_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 2, consumeSubmittedMaterials: { thanh_tam_tra: 2 }, guidance: VD_GUIDANCE.truongMon })],
    rewards: { sectContributionDelta: 65, sectSignatureGaugeDelta: 4, silver: 80, sixArtExpKey: 'tuu_nghe', sixArtExp: 45 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-11', key: 'sq_vd_11', pillar: 'commission', repeatPolicy: 'recurring_daily', sortOrder: 211,
    giverNpcId: 'npc_vo_dang_du_lien_chau', turnInNpcId: 'npc_vo_dang_du_lien_chau', unlockPredicate: {},
    steps: [makeVdStep('sq_vd_11', 'step_01_deliver_sword_iron', { objectiveKind: 'submit_materials', targetId: 'tinh_luyen_thiet', targetCount: 2, consumeSubmittedMaterials: { tinh_luyen_thiet: 2 }, guidance: VD_GUIDANCE.duLienChau })],
    rewards: { sectContributionDelta: 75, sectSignatureGaugeDelta: 3, silver: 90, sixArtExpKey: 'cong_tuong', sixArtExp: 50 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-12', key: 'sq_vd_12', pillar: 'commission', repeatPolicy: 'recurring_weekly', sortOrder: 212,
    giverNpcId: 'npc_vo_dang_du_lien_chau', turnInNpcId: 'npc_vo_dang_du_lien_chau', unlockPredicate: {},
    steps: [
      makeVdStep('sq_vd_12', 'step_01_sweep_highwaymen', { objectiveKind: 'defeat_spawn', targetId: 'spawn_vo_dang_outer_thuong_khach', targetCount: 2, guidance: VD_GUIDANCE.outerThuongKhach }),
      makeVdStep('sq_vd_12', 'step_02_patrol_relay', {
        objectiveKind: 'talk_npc', targetId: 'npc_tram_dich', targetCount: 1, guidance: VD_GUIDANCE.tramDich,
        choices: [
          { choiceId: 'choice_aid_merchants', labelKey: 'sectQuests.vo_dang.sq_vd_12.choices.aidMerchants', responseKey: 'sectQuests.vo_dang.sq_vd_12.choices.aidMerchantsResp', signatureGaugeDelta: 10, bonusRewards: { insightCurrent: 140 } },
          { choiceId: 'choice_fortify_terrace', labelKey: 'sectQuests.vo_dang.sq_vd_12.choices.fortifyTerrace', responseKey: 'sectQuests.vo_dang.sq_vd_12.choices.fortifyTerraceResp', bonusRewards: { silver: 160, materials: { doan_bao_thach: 2 } } },
        ],
      }),
    ],
    rewards: { sectContributionDelta: 150 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-13', key: 'sq_vd_13', pillar: 'penance', repeatPolicy: 'conditional_state', sortOrder: 213,
    giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { requireAbnormalOrPenanceState: true },
    steps: [
      makeVdStep('sq_vd_13', 'step_01_repent_incense', { objectiveKind: 'interact_shrine', targetId: 'shrine_vo_dang_tu_tieu', targetCount: 1, guidance: VD_GUIDANCE.tuTieuShrine }),
      makeVdStep('sq_vd_13', 'step_02_contemplate_cliff', { objectiveKind: 'interact_world_landmark', targetId: 'landmark_vo_dang_tu_qua_nhai', targetCount: 1, guidance: VD_GUIDANCE.tuQuaNhai }),
      makeVdStep('sq_vd_13', 'step_03_offer_pure_tea', { objectiveKind: 'submit_materials', targetId: 'thanh_tam_tra', targetCount: 1, consumeSubmittedMaterials: { thanh_tam_tra: 1 }, guidance: VD_GUIDANCE.truongMon }),
    ],
    rewards: { sectDutyTrigger: { dutyId: 'penance' }, sectSignatureGaugeDelta: 10 },
  }),
  makeVdQuest({
    questId: 'SQ-VD-14', key: 'sq_vd_14', pillar: 'exit_rite', repeatPolicy: 'once_per_enrollment', sortOrder: 214,
    giverNpcId: 'npc_vo_dang_truong_mon', turnInNpcId: 'npc_vo_dang_truong_mon',
    unlockPredicate: { minRankIndex: 1, requireZeroPenance: true },
    steps: [
      makeVdStep('sq_vd_14', 'step_01_request_exit_rite', { objectiveKind: 'talk_npc', targetId: 'npc_vo_dang_truong_mon', targetCount: 1, guidance: VD_GUIDANCE.truongMon }),
      makeVdStep('sq_vd_14', 'step_02_clear_seven_star_array', { objectiveKind: 'clear_exit_formation', targetId: 'chan_vo_that_tiet', targetCount: 1, guidance: VD_GUIDANCE.thatTietArena }),
    ],
    rewards: { insightCurrent: 200, titleId: 'title_vo_dang_xuat_su_vien_man', sectDutyTrigger: { dutyId: 'clear_lawful_exit' } },
  }),
]
