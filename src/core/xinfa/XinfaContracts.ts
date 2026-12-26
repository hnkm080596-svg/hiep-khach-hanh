// Pure TypeScript & Zod contracts for Wuxia v3.2 Xinfa Deck (1 Main 100% + 1..3 Sub 33.3%),
// Multi-Level DAG Skill-Tree Nodes (0..maxLevel), Permanent Root Chu Thien/s without equip,
// Auto-Activated Passives on equipped Heart Methods (zero manual passive pool), Guantong & Aoyi.

import { z } from 'zod'
import type { PianxiangId, ReadonlyPianxiangRecord } from '../pianxiang/pianxiang'
import type { Layer0BaseStatKey, SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { runLegacyXinfaMigration } from './xinfaLegacyMigration'

export type XinfaQuality = 0 | 1 | 2 | 3 | 4 | 5
export type ManualCategory = 'heart_method' | 'martial_skill'
export type MartialSkillTier = 'vo' | 'tuyet' | 'tran' | 'than'
export type TalentNodeType = 1 | 2 | 3 | 4 | 5
export type SkillSlotKey = 'slot1' | 'slot2' | 'slot3' | 'slot4' | 'slotQ'
export type SkillSlotRole = SkillSlotKey | 'parry_counter'

export interface XinfaMasteryTierDef {
  readonly level: 1 | 2 | 3 | 4 | 5
  readonly id: string
  readonly nameKey: string
  readonly multiplier: number
}

export const LEVEL_COST_TIME_FACTORS = [1.0, 1.35, 1.75, 2.25, 2.85] as const

export type XinfaNodeInsightWeightCategory = 'stat' | 'root' | 'skill' | 'passive'

/**
 * Centralized balance tuning weights for all 42 Xinfa and Martial Skill manuals.
 * Keep Root Lv1 free (0 Insight, 0 Combat EXP, 10s = 5s * durationMultiplierK).
 */
export const XINFA_BALANCE_CONFIG = {
  /** Global Insight cost multiplier K across all paid nodes (Lv2+ Root and non-root). */
  insightCostMultiplierK: 5,
  /** Global learning duration multiplier K across all nodes (clamps [30, 900, 2565] -> [60, 1800, 5130]). */
  durationMultiplierK: 2,
  /** Global Combat EXP multiplier K kept at 1x on active skill nodes. */
  combatExpMultiplierK: 1,
  /** Differentiated Insight cost ratios per DAG node category. */
  nodeTypeInsightWeights: {
    stat: 1.0,
    root: 1.5,
    skill: 2.0,
    passive: 2.5,
  } as Readonly<Record<XinfaNodeInsightWeightCategory, number>>,
} as const

export function resolveXinfaNodeInsightCategory(
  node: Pick<TalentNodeDef, 'isRoot' | 'type'>,
): XinfaNodeInsightWeightCategory {
  if (node.isRoot) return 'root'
  if (node.type === 1) return 'skill'
  if (node.type === 3) return 'passive'
  return 'stat'
}

export const XINFA_DAO_MASTERY_LEVEL = 5

export const XINFA_MASTERY_TIERS: readonly XinfaMasteryTierDef[] = [
  { level: 1, id: 'so_khuy_mon_kinh', nameKey: 'v3.xinfa.ui.masteryTiers.lv1', multiplier: 1.0 },
  { level: 2, id: 'dang_duong_nhap_that', nameKey: 'v3.xinfa.ui.masteryTiers.lv2', multiplier: 1.15 },
  { level: 3, id: 'lo_hoa_thuan_thanh', nameKey: 'v3.xinfa.ui.masteryTiers.lv3', multiplier: 1.3 },
  { level: 4, id: 'dang_phong_tao_cuc', nameKey: 'v3.xinfa.ui.masteryTiers.lv4', multiplier: 1.45 },
  { level: XINFA_DAO_MASTERY_LEVEL, id: 'dao', nameKey: 'v3.xinfa.ui.masteryTiers.lv5', multiplier: 1.6 },
] as const

export const MARTIAL_SKILL_MASTERY_TIERS: readonly XinfaMasteryTierDef[] = [
  { level: 1, id: 'so_luyen_chieu_thuc', nameKey: 'v3.voHoc.masteryTiers.lv1', multiplier: 1.0 },
  { level: 2, id: 'tam_thu_tuong_ung', nameKey: 'v3.voHoc.masteryTiers.lv2', multiplier: 1.25 },
  { level: 3, id: 'xuat_than_nhap_hoa', nameKey: 'v3.voHoc.masteryTiers.lv3', multiplier: 1.5 },
  { level: 4, id: 'phan_phac_quy_chan', nameKey: 'v3.voHoc.masteryTiers.lv4', multiplier: 1.75 },
  { level: 5, id: 'vo_chieu_thang_huu_chieu', nameKey: 'v3.voHoc.masteryTiers.lv5', multiplier: 2.0 },
] as const

export function computeXinfaNodeLevelMultiplier(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0
  const clamped = Math.min(5, Math.max(1, Math.trunc(level)))
  return Number((1 + 0.15 * (clamped - 1)).toFixed(4))
}

export function computeMartialSkillLevelMultiplier(level: number): number {
  if (!Number.isFinite(level) || level <= 0) return 0
  const clamped = Math.min(5, Math.max(1, Math.trunc(level)))
  return Number((1 + 0.25 * (clamped - 1)).toFixed(4))
}

export function getXinfaMasteryTier(level: number): XinfaMasteryTierDef | null {
  if (!Number.isFinite(level) || level <= 0) return null
  const clamped = Math.min(5, Math.max(1, Math.trunc(level)))
  return XINFA_MASTERY_TIERS[clamped - 1] ?? null
}

export function getMartialSkillMasteryTier(level: number): XinfaMasteryTierDef | null {
  if (!Number.isFinite(level) || level <= 0) return null
  const clamped = Math.min(5, Math.max(1, Math.trunc(level)))
  return MARTIAL_SKILL_MASTERY_TIERS[clamped - 1] ?? null
}

export const STARTER_XINFA_SCROLL_ID = 'co_ban_noi_cong'
export const STARTER_XINFA_ROOT_NODE_ID = 'cbnc_root'

export const BASIC_CAST_SKILL_IDS = [
  'skill_basic_quyen_phap',
  'skill_basic_dao_phap',
  'skill_basic_am_khi',
  'skill_basic_con_phap',
  'skill_basic_tieu_phap',
  'skill_basic_kiem_phap',
] as const

export type BasicCastSkillId = (typeof BASIC_CAST_SKILL_IDS)[number]

export const DEFAULT_STARTER_BASIC_SKILL_ID: BasicCastSkillId = 'skill_basic_quyen_phap'
export const BASIC_SKILL_CAST_THRESHOLDS = [0, 100, 300, 900, 2700] as const
export const AUTO_SKILL_CAST_THRESHOLDS = [0, 100, 300, 900, 2700] as const
export const THAN_PHAP_SKILL_CAST_THRESHOLDS = [0, 20, 60, 150, 350] as const

export const AGILE_THAN_PHAP_SKILL_IDS = [
  'tl_nhat_vi_do_giang',
  'the_van_dap_khong',
  'skill_gh_kim_nhan_cong',
  'skill_gh_lang_ba_vi_bo',
] as const

const AGILE_THAN_PHAP_SKILL_ID_SET: ReadonlySet<string> = new Set(AGILE_THAN_PHAP_SKILL_IDS)
const BASIC_CAST_SKILL_ID_SET: ReadonlySet<string> = new Set(BASIC_CAST_SKILL_IDS)

export function isBasicCastSkill(skillId: string): skillId is BasicCastSkillId {
  return BASIC_CAST_SKILL_ID_SET.has(skillId)
}

function isAgileThanPhapSkill(skillId: string): boolean {
  return AGILE_THAN_PHAP_SKILL_ID_SET.has(skillId)
}

export function getSkillCastThresholds(
  skillId: string,
  slotRole?: 'auto' | 'basic' | 'agile',
): readonly [number, number, number, number, number] {
  if (slotRole === 'agile' || isAgileThanPhapSkill(skillId)) {
    return THAN_PHAP_SKILL_CAST_THRESHOLDS
  }
  return AUTO_SKILL_CAST_THRESHOLDS
}

export function requiredCastsForSkillLevel(
  skillId: string,
  targetLevel: number,
  slotRole?: 'auto' | 'basic' | 'agile',
): number {
  const clamped = Number.isFinite(targetLevel) ? Math.min(5, Math.max(1, Math.trunc(targetLevel))) : 1
  const thresholds = getSkillCastThresholds(skillId, slotRole)
  return thresholds[clamped - 1] ?? 0
}

export function resolveSkillLevelFromCasts(
  skillId: string,
  casts: number,
  slotRole?: 'auto' | 'basic' | 'agile',
): 1 | 2 | 3 | 4 | 5 {
  const safe = Number.isFinite(casts) && casts > 0 ? Math.floor(casts) : 0
  const thresholds = getSkillCastThresholds(skillId, slotRole)
  if (safe >= thresholds[4]) return 5
  if (safe >= thresholds[3]) return 4
  if (safe >= thresholds[2]) return 3
  if (safe >= thresholds[1]) return 2
  return 1
}

export function resolveSkillNextCastThreshold(
  skillId: string,
  casts: number,
  slotRole?: 'auto' | 'basic' | 'agile',
): number | null {
  const safe = Number.isFinite(casts) && casts > 0 ? Math.floor(casts) : 0
  const thresholds = getSkillCastThresholds(skillId, slotRole)
  for (let i = 1; i < thresholds.length; i += 1) {
    const threshold = thresholds[i]!
    if (safe < threshold) return threshold
  }
  return null
}

export function resolveBasicSkillLevelFromCasts(casts: number): 1 | 2 | 3 | 4 | 5 {
  return resolveSkillLevelFromCasts(DEFAULT_STARTER_BASIC_SKILL_ID, casts, 'basic')
}

export function resolveBasicSkillNextCastThreshold(casts: number): number | null {
  return resolveSkillNextCastThreshold(DEFAULT_STARTER_BASIC_SKILL_ID, casts, 'basic')
}

export function resolveSkillDisplayNameKey(skillId: string, level: number): string {
  if (isBasicCastSkill(skillId) && Number.isFinite(level) && Math.floor(level) >= 5) {
    return `skills.${skillId}.advancedName`
  }
  return `skills.${skillId}.name`
}

export function resolveTargetSlotKey(slotRole: SkillSlotRole): SkillSlotKey {
  return slotRole === 'parry_counter' ? 'slotQ' : slotRole
}

export interface TalentNodeCondition {
  readonly minLayer0Stat?: Readonly<Partial<Record<Layer0BaseStatKey, number>>>
  readonly minSixArt?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly minWeaponMastery?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
}

export interface TalentNodeDef {
  readonly nodeId: string
  readonly type: TalentNodeType
  readonly nameKey: string
  readonly isRoot?: boolean
  readonly maxLevel: number
  readonly insightCostPerLevel: number
  readonly combatExpCostPerLevel?: number
  readonly prerequisiteNodeIds: readonly string[]
  readonly condition?: TalentNodeCondition
  // type=1 (Skill): unlocks skillId for [1..4][Q]
  readonly unlocksSkillId?: string
  readonly skillWeaponLock?: WeaponMasteryKey | 'any'
  // Multi-level DAG node stats (applied ONLY while Heart Method is equipped: Main 100%, Sub 33.3%)
  readonly flatStats?: Readonly<Partial<Record<string, number>>>
  readonly pctStats?: Readonly<Partial<Record<string, number>>>
  readonly pianXiangBonus?: Readonly<Partial<ReadonlyPianxiangRecord>>
  // type=3 (Heart Method Talent / Thien Phu Tam Phap): auto-active whenever Heart Method is equipped
  readonly unlocksPassiveId?: string
  readonly passiveTags?: readonly string[]
  readonly x?: number
  readonly y?: number
}

export interface XinfaStaminaSpec {
  readonly maxBattleStamina: number
  readonly regenPerSec: number
  readonly autoAttackCost: number
  readonly parryCost?: number
}

export interface XinfaScrollDef {
  readonly scrollId: string
  readonly manualCategory?: ManualCategory
  readonly nameKey: string
  readonly quality: XinfaQuality
  readonly tier: number
  readonly primaryPianxiang: PianxiangId
  // Permanent Chu Thien Insight/sec stacked across ALL learned Heart Methods (root level >= 1) without equip.
  readonly chuThienPerSec: number
  readonly xinfaStaminaSpec?: XinfaStaminaSpec
  readonly enablesExchangePianxiang?: boolean
  readonly sectExclusive?: boolean
  readonly requiredAffiliation?: string
  readonly isHermitScroll?: boolean
  readonly nodes: readonly TalentNodeDef[]
}

export interface GuantongRuleDef {
  readonly ruleId: string
  readonly mainScrollId: string
  readonly spellGroupId: string
  readonly injectedEffectIds: readonly string[]
  readonly grantsExchangePianxiang?: boolean
  readonly damageBonusPct?: number
  readonly critRateBonus?: number
  readonly armorPenBonus?: number
}

export interface AoyiComboDef {
  readonly aoyiId: string
  readonly nameKey: string
  readonly requiredScrollIds: readonly string[]
  readonly requiredLearnedSkillId?: string
  readonly bonusPianxiang?: Readonly<Partial<ReadonlyPianxiangRecord>>
  readonly bonusFlatStats?: Readonly<Partial<Record<string, number>>>
  readonly bonusPctStats?: Readonly<Partial<Record<string, number>>>
  readonly grantsImmunityToDebuffs?: boolean
}

export const scrollGraphProgressSchema = z
  .object({
    nodeLevels: z.record(z.string().min(1), z.number().int().min(0).max(10)).default({}),
    netPaidInsight: z.number().finite().min(0).default(0),
    netPaidCombatExp: z.number().finite().min(0).default(0),
    spellJingjieLevels: z.record(z.string().min(1), z.number().int().min(0).max(3)).default({}),
  })
  .strict()

export type ScrollGraphProgress = z.infer<typeof scrollGraphProgressSchema>

export const xinfaLearningJobSchema = z
  .object({
    scrollId: z.string().min(1),
    nodeId: z.string().min(1),
    startedAtMs: z.number().finite().min(0),
    durationSec: z.number().int().min(1),
    endsAtMs: z.number().finite().min(0),
    paidInsight: z.number().finite().min(0),
    paidCombatExp: z.number().finite().min(0).default(0),
  })
  .strict()

export type XinfaLearningJob = z.infer<typeof xinfaLearningJobSchema>

const equippedSkillLoadoutSchema = z
  .object({
    slot1: z.string().min(1).nullable(),
    slot2: z.string().min(1).nullable(),
    slot3: z.string().min(1).nullable(),
    slot4: z.string().min(1).nullable(),
    slotQ: z.string().min(1).nullable(),
  })
  .strict()

export const xinfaPersistedStateSchema = z
  .object({
    ownedScrollIds: z.array(z.string().min(1)),
    xinfaDeck: z
      .object({
        mainScrollId: z.string().min(1).nullable(),
        subScrollIds: z.array(z.string().min(1)).max(3),
      })
      .strict(),
    scrollGraphsById: z.record(z.string().min(1), scrollGraphProgressSchema),
    learnedSkillIds: z.array(z.string().min(1)),
    skillCastCountsById: z.record(z.string().min(1), z.number().int().nonnegative()).optional(),
    basicSkillCastCountsById: z.record(z.string().min(1), z.number().int().nonnegative()).optional(),
    basicSkillLevelsById: z.record(z.string().min(1), z.number().int().min(1).max(5)).optional(),
    learnedSkillJingjieLevels: z.record(z.string().min(1), z.number().int().min(0).max(3)).optional(),
    equippedSkillLoadout: equippedSkillLoadoutSchema,
    unlockedPassiveIds: z.array(z.string().min(1)).default([]),
    activeLearningJobs: z.array(xinfaLearningJobSchema).max(2).default([]),
  })
  .strict()

export type XinfaPersistedState = z.infer<typeof xinfaPersistedStateSchema>

/** Backward-tolerant pre-migration for v3 saves carrying legacy fields or archived starter scrolls/loose skills. */
export function normalizeLegacyXinfaRaw(
  raw: unknown,
  catalogById?: ReadonlyMap<string, XinfaScrollDef>,
  fallbackBasicSkillId: BasicCastSkillId = DEFAULT_STARTER_BASIC_SKILL_ID,
): unknown {
  return runLegacyXinfaMigration({
    raw,
    starterScrollId: STARTER_XINFA_SCROLL_ID,
    starterRootNodeId: STARTER_XINFA_ROOT_NODE_ID,
    fallbackBasicSkillId,
    isBasicSkill: isBasicCastSkill,
    catalogById,
  })
}

export function createInitialXinfaPersistedState(
  starterBasicSkillId: BasicCastSkillId = DEFAULT_STARTER_BASIC_SKILL_ID,
): XinfaPersistedState {
  return {
    ownedScrollIds: [STARTER_XINFA_SCROLL_ID],
    xinfaDeck: {
      mainScrollId: STARTER_XINFA_SCROLL_ID,
      subScrollIds: [],
    },
    scrollGraphsById: {
      [STARTER_XINFA_SCROLL_ID]: {
        nodeLevels: {
          [STARTER_XINFA_ROOT_NODE_ID]: 1,
        },
        netPaidInsight: 0,
        netPaidCombatExp: 0,
        spellJingjieLevels: {},
      },
    },
    learnedSkillIds: [starterBasicSkillId],
    skillCastCountsById: { [starterBasicSkillId]: 0 },
    basicSkillCastCountsById: { [starterBasicSkillId]: 0 },
    equippedSkillLoadout: {
      slot1: starterBasicSkillId,
      slot2: null,
      slot3: null,
      slot4: null,
      slotQ: null,
    },
    unlockedPassiveIds: [],
    activeLearningJobs: [],
  }
}
