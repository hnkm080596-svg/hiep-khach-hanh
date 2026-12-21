// Tier 1 Sandbox Unique Nhan Du Side Quests (UQ-01..UQ-04, branching choices)
// and Non-Blocking Chapter 0 Prologue Milestones ("So Nhap Giang Ho", PROLOGUE_01..PROLOGUE_06).
// Main story rail WQ-01..12 remains removed in favor of free exploration and non-blocking guidance.

import type { WuxiaQuestDef, WuxiaRewardBundle } from '../../core/contracts/wuxiaContent'

export const PROLOGUE_CHAPTER_ID = 'chapter_so_nhap_giang_ho' as const

export const PROLOGUE_MILESTONE_IDS = [
  'PROLOGUE_01',
  'PROLOGUE_02',
  'PROLOGUE_03',
  'PROLOGUE_04',
  'PROLOGUE_05',
  'PROLOGUE_06',
] as const

export type PrologueMilestoneId = (typeof PROLOGUE_MILESTONE_IDS)[number]

export type PrologueObjectiveKind =
  | 'equip_main_xinfa'
  | 'homestead_activity'
  | 'visit_gia_hung'
  | 'first_combat_victory'
  | 'unlock_xinfa_node'
  | 'choose_jianghu_path'

export type PrologueGuideTargetKind = 'zone' | 'panel'

export interface PrologueMilestoneDef {
  readonly stepId: PrologueMilestoneId
  readonly order: 1 | 2 | 3 | 4 | 5 | 6
  readonly chapterId: typeof PROLOGUE_CHAPTER_ID
  readonly objectiveKind: PrologueObjectiveKind
  readonly nameKey: string
  readonly descriptionKey: string
  readonly hintKey: string
  readonly guideTargetKind: PrologueGuideTargetKind
  readonly guideZoneId: string | null
  readonly alternateGuideZoneIds?: readonly string[]
  readonly guidePanelId?: 'heart_methods' | 'dungeon_bestiary' | 'sect'
  readonly guideLabelKey: string
  readonly rewards: WuxiaRewardBundle
}

export const PROLOGUE_MILESTONES: readonly PrologueMilestoneDef[] = [
  {
    stepId: 'PROLOGUE_01',
    order: 1,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'equip_main_xinfa',
    nameKey: 'prologue.steps.PROLOGUE_01.name',
    descriptionKey: 'prologue.steps.PROLOGUE_01.desc',
    hintKey: 'prologue.steps.PROLOGUE_01.hint',
    guideTargetKind: 'zone',
    guideZoneId: 'tieu_vien_gia_vien',
    guidePanelId: 'heart_methods',
    guideLabelKey: 'prologue.steps.PROLOGUE_01.guideLabel',
    rewards: {
      silver: 80,
      insightCurrent: 60,
      materials: { cam_thao: 3 },
    },
  },
  {
    stepId: 'PROLOGUE_02',
    order: 2,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'homestead_activity',
    nameKey: 'prologue.steps.PROLOGUE_02.name',
    descriptionKey: 'prologue.steps.PROLOGUE_02.desc',
    hintKey: 'prologue.steps.PROLOGUE_02.hint',
    guideTargetKind: 'zone',
    guideZoneId: 'tieu_vien_gia_vien',
    guideLabelKey: 'prologue.steps.PROLOGUE_02.guideLabel',
    rewards: {
      silver: 90,
      insightCurrent: 70,
      materials: { duong_quy: 2, tam_that: 2 },
    },
  },
  {
    stepId: 'PROLOGUE_03',
    order: 3,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'visit_gia_hung',
    nameKey: 'prologue.steps.PROLOGUE_03.name',
    descriptionKey: 'prologue.steps.PROLOGUE_03.desc',
    hintKey: 'prologue.steps.PROLOGUE_03.hint',
    guideTargetKind: 'zone',
    guideZoneId: 'town_gia_hung',
    guideLabelKey: 'prologue.steps.PROLOGUE_03.guideLabel',
    rewards: {
      silver: 120,
      insightCurrent: 80,
      combatExp: 60,
    },
  },
  {
    stepId: 'PROLOGUE_04',
    order: 4,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'first_combat_victory',
    nameKey: 'prologue.steps.PROLOGUE_04.name',
    descriptionKey: 'prologue.steps.PROLOGUE_04.desc',
    hintKey: 'prologue.steps.PROLOGUE_04.hint',
    guideTargetKind: 'zone',
    guideZoneId: 'zone_starter_courtyard',
    guideLabelKey: 'prologue.steps.PROLOGUE_04.guideLabel',
    rewards: {
      silver: 110,
      combatExp: 140,
      insightCurrent: 80,
    },
  },
  {
    stepId: 'PROLOGUE_05',
    order: 5,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'unlock_xinfa_node',
    nameKey: 'prologue.steps.PROLOGUE_05.name',
    descriptionKey: 'prologue.steps.PROLOGUE_05.desc',
    hintKey: 'prologue.steps.PROLOGUE_05.hint',
    guideTargetKind: 'panel',
    guideZoneId: null,
    guidePanelId: 'heart_methods',
    guideLabelKey: 'prologue.steps.PROLOGUE_05.guideLabel',
    rewards: {
      silver: 140,
      insightCurrent: 120,
      combatExp: 100,
    },
  },
  {
    stepId: 'PROLOGUE_06',
    order: 6,
    chapterId: PROLOGUE_CHAPTER_ID,
    objectiveKind: 'choose_jianghu_path',
    nameKey: 'prologue.steps.PROLOGUE_06.name',
    descriptionKey: 'prologue.steps.PROLOGUE_06.desc',
    hintKey: 'prologue.steps.PROLOGUE_06.hint',
    guideTargetKind: 'zone',
    guideZoneId: 'sect_tung_son_thieu_lam',
    alternateGuideZoneIds: ['sect_vo_dang'],
    guidePanelId: 'dungeon_bestiary',
    guideLabelKey: 'prologue.steps.PROLOGUE_06.guideLabel',
    rewards: {
      silver: 200,
      insightCurrent: 160,
      combatExp: 160,
      materials: { seed_ha_thu_o: 2 },
    },
  },
]

export const PROLOGUE_MILESTONES_BY_ID: ReadonlyMap<string, PrologueMilestoneDef> = new Map(
  PROLOGUE_MILESTONES.map((step) => [step.stepId, step]),
)

export const WUXIA_UNIQUE_SIDE_QUESTS: readonly WuxiaQuestDef[] = [
  {
    questId: 'UQ-01',
    tier: 'unique_side',
    act: 1,
    nameKey: 'quests.UQ-01.name',
    descriptionKey: 'quests.UQ-01.desc',
    targetCount: 1,
    autoCompleteOnAccept: true,
    branches: [
      {
        branchId: 'reconcile_return',
        nameKey: 'quests.UQ-01.branches.reconcile_return.name',
        descriptionKey: 'quests.UQ-01.branches.reconcile_return.desc',
        rewards: { silver: 120, insightCurrent: 90, titleId: 'title_giang_ho_hoa_giai' },
      },
      {
        branchId: 'duel_honor',
        nameKey: 'quests.UQ-01.branches.duel_honor.name',
        descriptionKey: 'quests.UQ-01.branches.duel_honor.desc',
        rewards: { combatExp: 180, materials: { tinh_luyen_thiet: 5 }, titleId: 'title_doc_hanh_hiep' },
      },
    ],
    rewards: { silver: 120, insightCurrent: 90 },
  },
  {
    questId: 'UQ-02',
    tier: 'unique_side',
    act: 1,
    nameKey: 'quests.UQ-02.name',
    descriptionKey: 'quests.UQ-02.desc',
    targetCount: 1,
    autoCompleteOnAccept: true,
    branches: [
      {
        branchId: 'deliver_direct',
        nameKey: 'quests.UQ-02.branches.deliver_direct.name',
        descriptionKey: 'quests.UQ-02.branches.deliver_direct.desc',
        rewards: { silver: 140, combatExp: 120 },
      },
      {
        branchId: 'inspect_secret',
        nameKey: 'quests.UQ-02.branches.inspect_secret.name',
        descriptionKey: 'quests.UQ-02.branches.inspect_secret.desc',
        rewards: { silver: 80, insightCurrent: 180 },
      },
    ],
    rewards: { silver: 140, combatExp: 120 },
  },
  {
    questId: 'UQ-03',
    tier: 'unique_side',
    act: 2,
    nameKey: 'quests.UQ-03.name',
    descriptionKey: 'quests.UQ-03.desc',
    targetCount: 1,
    targetZoneId: 'town_lac_duong',
    rewards: { materials: { tinh_luyen_thiet: 6, doan_bao_thach: 6 }, sixArtExpKey: 'cong_tuong', sixArtExp: 80 },
  },
  {
    questId: 'UQ-04',
    tier: 'unique_side',
    act: 2,
    nameKey: 'quests.UQ-04.name',
    descriptionKey: 'quests.UQ-04.desc',
    targetCount: 1,
    targetZoneId: 'town_lac_duong',
    branches: [
      {
        branchId: 'report_magistrate',
        nameKey: 'quests.UQ-04.branches.report_magistrate.name',
        descriptionKey: 'quests.UQ-04.branches.report_magistrate.desc',
        rewards: { silver: 180, titleId: 'title_bo_khoai_nghia_si' },
      },
      {
        branchId: 'pardon_penitent',
        nameKey: 'quests.UQ-04.branches.pardon_penitent.name',
        descriptionKey: 'quests.UQ-04.branches.pardon_penitent.desc',
        rewards: { insightCurrent: 220, silver: 120, materials: { tinh_luyen_thiet: 2, doan_bao_thach: 2 } },
      },
    ],
    rewards: { silver: 180 },
  },
]
