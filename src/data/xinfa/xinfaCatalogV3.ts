// Canonical Wuxia v3.8 Unified DAG Scroll Catalog (46 manuals: 16 Heart Methods + 30 Bi Kip Vo Hoc),
// plus Guantong & Aoyi synergy registries (0 EXCHANGE_PIANXIANG).
// Single source of truth hydrated directly from portedXinfaDataset.json.

import type { PianxiangId, ReadonlyPianxiangRecord } from '../../core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../../core/stats/CompactRealmCaps'
import type {
  AoyiComboDef,
  GuantongRuleDef,
  ManualCategory,
  TalentNodeDef,
  XinfaQuality,
  XinfaScrollDef,
  XinfaStaminaSpec,
} from '../../core/xinfa/XinfaContracts'
import rawDataset from './portedXinfaDataset.json'

interface RawPortedNode {
  readonly id: string
  readonly nameKey?: string
  readonly nameVi: string
  readonly nameEn: string
  readonly isRoot: boolean
  readonly prereqNodeIds: readonly string[]
  readonly maxLevel: number
  readonly insightCostPerLevel: number
  readonly flatStats: Readonly<Record<string, number>>
  readonly pctStats: Readonly<Record<string, number>>
  readonly pianxiang: Readonly<Record<string, number>>
  readonly unlockSkillId: string | null
  readonly unlockPassiveId: string | null
  readonly x: number
  readonly y: number
}

interface RawPortedSkill {
  readonly id: string
  readonly weaponType: string
}

interface RawPortedHeartMethod {
  readonly id: string
  readonly manualCategory?: string
  readonly nameVi: string
  readonly nameEn: string
  readonly sectId: string | null
  readonly tier: number
  readonly primaryPianxiang: string
  readonly chuThienPerSec: number
  readonly enablesExchangePianxiang: boolean
  readonly nodes: readonly RawPortedNode[]
  readonly skills: readonly RawPortedSkill[]
}

const SECT_ID_MAP: Readonly<Record<string, string>> = {
  sect_thieu_lam: 'thieu_lam',
  sect_vo_dang: 'vo_dang',
}

function normalizeSectAffiliation(rawSectId: string | null): string | undefined {
  if (!rawSectId) return undefined
  return SECT_ID_MAP[rawSectId] ?? rawSectId
}

function clampQuality(tier: number): XinfaQuality {
  if (tier >= 5) return 5
  if (tier === 4) return 4
  if (tier === 3) return 3
  if (tier === 2) return 2
  return 1
}

function buildStaminaSpecForTier(tier: number, primary: PianxiangId): XinfaStaminaSpec {
  const maxBattleStamina = 80 + (tier - 1) * 8
  const regenPerSec = 10 + (tier - 1)
  const autoAttackCost = primary === 'rou' ? 5 : 6
  const parryCost = primary === 'gang' || primary === 'rou' ? 15 : 18
  return { maxBattleStamina, regenPerSec, autoAttackCost, parryCost }
}

function mapRawNode(raw: RawPortedNode, skillWeaponById: ReadonlyMap<string, string>): TalentNodeDef {
  const nodeType = raw.unlockSkillId ? 1 : raw.unlockPassiveId ? 3 : 2
  const weaponRaw = raw.unlockSkillId ? skillWeaponById.get(raw.unlockSkillId) : undefined
  const flatStats = Object.keys(raw.flatStats ?? {}).length > 0 ? raw.flatStats : undefined
  const pctStats = Object.keys(raw.pctStats ?? {}).length > 0 ? raw.pctStats : undefined
  const pianXiangBonus =
    Object.keys(raw.pianxiang ?? {}).length > 0
      ? (raw.pianxiang as Readonly<Partial<ReadonlyPianxiangRecord>>)
      : undefined
  const insightCostPerLevel = Math.max(0, Math.round(raw.insightCostPerLevel))
  const combatExpCostPerLevel =
    nodeType === 1 ? Math.max(20, Math.round(Math.max(40, insightCostPerLevel) * 0.6)) : undefined
  const maxLevel = nodeType === 3 ? 1 : 5
  return {
    nodeId: raw.id,
    type: nodeType,
    nameKey: raw.nameKey ?? `xinfa.nodes.${raw.id}`,
    isRoot: raw.isRoot,
    maxLevel,
    insightCostPerLevel,
    ...(combatExpCostPerLevel !== undefined ? { combatExpCostPerLevel } : {}),
    prerequisiteNodeIds: [...raw.prereqNodeIds],
    ...(raw.unlockSkillId ? { unlocksSkillId: raw.unlockSkillId } : {}),
    ...(weaponRaw ? { skillWeaponLock: weaponRaw as WeaponMasteryKey | 'any' } : {}),
    ...(flatStats ? { flatStats } : {}),
    ...(pctStats ? { pctStats } : {}),
    ...(pianXiangBonus ? { pianXiangBonus } : {}),
    ...(raw.unlockPassiveId ? { unlocksPassiveId: raw.unlockPassiveId } : {}),
    x: raw.x,
    y: raw.y,
  }
}

function buildScrollFromRaw(raw: RawPortedHeartMethod): XinfaScrollDef {
  const skillWeaponById = new Map(raw.skills.map((s) => [s.id, s.weaponType]))
  const affiliation = normalizeSectAffiliation(raw.sectId)
  const primary = raw.primaryPianxiang as PianxiangId
  const manualCategory: ManualCategory = raw.manualCategory === 'martial_skill' ? 'martial_skill' : 'heart_method'
  return {
    scrollId: raw.id,
    manualCategory,
    nameKey: `xinfa.scrolls.${raw.id}`,
    quality: clampQuality(raw.tier),
    tier: raw.tier,
    primaryPianxiang: primary,
    chuThienPerSec: manualCategory === 'martial_skill' ? 0 : raw.chuThienPerSec,
    enablesExchangePianxiang: false,
    ...(affiliation ? { sectExclusive: true, requiredAffiliation: affiliation } : {}),
    ...(manualCategory === 'heart_method' ? { xinfaStaminaSpec: buildStaminaSpecForTier(raw.tier, primary) } : {}),
    nodes: raw.nodes.map((n) => mapRawNode(n, skillWeaponById)),
  }
}

export const XINFA_SCROLL_CATALOG_V3: readonly XinfaScrollDef[] = (
  rawDataset.heartMethods as unknown as readonly RawPortedHeartMethod[]
).map(buildScrollFromRaw)

export const HEART_METHOD_SCROLLS_V3: readonly XinfaScrollDef[] = XINFA_SCROLL_CATALOG_V3.filter(
  (s) => s.manualCategory !== 'martial_skill',
)

export const MARTIAL_SKILL_MANUALS_V3: readonly XinfaScrollDef[] = XINFA_SCROLL_CATALOG_V3.filter(
  (s) => s.manualCategory === 'martial_skill',
)

export const XINFA_SCROLLS_BY_ID: ReadonlyMap<string, XinfaScrollDef> = new Map(
  XINFA_SCROLL_CATALOG_V3.map((scroll) => [scroll.scrollId, scroll]),
)

export function getRootNodeForScroll(scroll: XinfaScrollDef): TalentNodeDef | undefined {
  return scroll.nodes.find((n) => n.isRoot) ?? scroll.nodes[0]
}

export const GUANTONG_CATALOG_V3: readonly GuantongRuleDef[] = [
  {
    ruleId: 'gt_dich_can_shaolin',
    mainScrollId: 'thieu_lam_dich_can_kinh',
    spellGroupId: 'thieu_lam',
    injectedEffectIds: ['dich_can_phat_quang_chan'],
    damageBonusPct: 0.14,
    armorPenBonus: 0.08,
  },
  {
    ruleId: 'gt_tay_tuy_shaolin',
    mainScrollId: 'thieu_lam_tay_tuy_kinh',
    spellGroupId: 'thieu_lam',
    injectedEffectIds: ['tay_tuy_pham_am_hoi_mach'],
    damageBonusPct: 0.13,
    armorPenBonus: 0.08,
  },
  {
    ruleId: 'gt_cuu_duong_shaolin_dao',
    mainScrollId: 'thieu_lam_cuu_duong_cong',
    spellGroupId: 'dao',
    injectedEffectIds: ['cuu_duong_phat_hoa'],
    damageBonusPct: 0.12,
    armorPenBonus: 0.06,
  },
  {
    ruleId: 'gt_thai_cuc_kiem_vo_dang',
    mainScrollId: 'vo_dang_thai_cuc_than_cong',
    spellGroupId: 'kiem',
    injectedEffectIds: ['thai_cuc_hoi_khi_25pct'],
    damageBonusPct: 0.14,
    critRateBonus: 0.06,
  },
  {
    ruleId: 'gt_thai_cuc_vo_dang',
    mainScrollId: 'vo_dang_thai_cuc_than_cong',
    spellGroupId: 'vo_dang',
    injectedEffectIds: ['thai_cuc_hoi_khi_25pct'],
    damageBonusPct: 0.14,
    critRateBonus: 0.06,
  },
  {
    ruleId: 'gt_thuan_duong_vo_dang',
    mainScrollId: 'vo_dang_thuan_duong_vo_cuc',
    spellGroupId: 'vo_dang',
    injectedEffectIds: ['thuan_duong_chan_hoa'],
    damageBonusPct: 0.12,
    critRateBonus: 0.04,
  },
  {
    ruleId: 'gt_tien_thien_vo_dang',
    mainScrollId: 'vo_dang_tien_thien_thai_cuc_dien',
    spellGroupId: 'vo_dang',
    injectedEffectIds: ['tien_thien_luong_nghi_hoi_khi'],
    damageBonusPct: 0.14,
    critRateBonus: 0.06,
  },
  {
    ruleId: 'gt_thai_huyen_giang_ho',
    mainScrollId: 'giang_ho_thai_huyen_than_cong',
    spellGroupId: 'giang_ho',
    injectedEffectIds: ['thai_huyen_kiem_y'],
    damageBonusPct: 0.12,
    armorPenBonus: 0.06,
  },
]

export const AOYI_CATALOG_V3: readonly AoyiComboDef[] = [
  {
    aoyiId: 'aoyi_tam_can_nhap_mon',
    nameKey: 'xinfa.aoyi.tam_can_nhap_mon',
    requiredScrollIds: ['co_ban_noi_cong', 'giang_ho_thien_nhan_quyet'],
    bonusFlatStats: { genGu: 3, tiLi: 3 },
    bonusPctStats: { allDamageBonusPct: 0.05 },
  },
  {
    aoyiId: 'aoyi_thieu_lam_kim_cang_dich_can',
    nameKey: 'xinfa.aoyi.thieu_lam_kim_cang_dich_can',
    requiredScrollIds: ['thieu_lam_dich_can_kinh', 'thieu_lam_kim_chung_trao'],
    bonusPianxiang: { gang: 14 },
    bonusPctStats: { damageTakenReductionPct: 0.08, allDamageBonusPct: 0.08 },
    grantsImmunityToDebuffs: true,
  },
  {
    aoyiId: 'aoyi_thieu_lam_dat_ma_nhi_kinh',
    nameKey: 'xinfa.aoyi.thieu_lam_dat_ma_nhi_kinh',
    requiredScrollIds: ['thieu_lam_dich_can_kinh', 'thieu_lam_tay_tuy_kinh'],
    bonusPianxiang: { gang: 12, yang: 12 },
    bonusFlatStats: { genGu: 8, neiLi: 8 },
    bonusPctStats: { allDamageBonusPct: 0.1, damageTakenReductionPct: 0.1 },
    grantsImmunityToDebuffs: true,
  },
  {
    aoyiId: 'aoyi_thieu_lam_cuu_duong_tay_tuy',
    nameKey: 'xinfa.aoyi.thieu_lam_cuu_duong_tay_tuy',
    requiredScrollIds: ['thieu_lam_tay_tuy_kinh', 'thieu_lam_cuu_duong_cong'],
    bonusPianxiang: { yang: 14, rou: 6 },
    bonusPctStats: { allDamageBonusPct: 0.09, damageTakenReductionPct: 0.06 },
  },
  {
    aoyiId: 'aoyi_thieu_lam_cuu_duong_dat_ma',
    nameKey: 'xinfa.aoyi.thieu_lam_cuu_duong_dat_ma',
    requiredScrollIds: ['thieu_lam_cuu_duong_cong', 'thieu_lam_thien_tong_van_thu'],
    bonusPianxiang: { yang: 10, gang: 8 },
    bonusPctStats: { allDamageBonusPct: 0.09, armorPenRate: 0.06 },
  },
  {
    aoyiId: 'aoyi_vo_dang_luong_nghi_thai_cuc',
    nameKey: 'xinfa.aoyi.vo_dang_luong_nghi_thai_cuc',
    requiredScrollIds: ['vo_dang_thai_cuc_than_cong', 'vo_dang_thuan_duong_vo_cuc'],
    bonusPianxiang: { rou: 12, yang: 12 },
    bonusPctStats: { allDamageBonusPct: 0.1, damageTakenReductionPct: 0.06 },
  },
  {
    aoyiId: 'aoyi_vo_dang_chan_vo_cuu_duong',
    nameKey: 'xinfa.aoyi.vo_dang_chan_vo_cuu_duong',
    requiredScrollIds: ['vo_dang_cuu_duong_cong', 'vo_dang_noi_dan_tam_phap'],
    bonusPianxiang: { yang: 12 },
    bonusPctStats: { critRate: 0.05, allDamageBonusPct: 0.08 },
  },
  {
    aoyiId: 'aoyi_vo_dang_tien_thien_vo_cuc',
    nameKey: 'xinfa.aoyi.vo_dang_tien_thien_vo_cuc',
    requiredScrollIds: ['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thuan_duong_vo_cuc'],
    bonusPianxiang: { rou: 12, yang: 12 },
    bonusFlatStats: { shenFa: 8, neiLi: 8 },
    bonusPctStats: { allDamageBonusPct: 0.1, damageTakenReductionPct: 0.1 },
    grantsImmunityToDebuffs: true,
  },
  {
    aoyiId: 'aoyi_vo_dang_thai_cuc_vien_man',
    nameKey: 'xinfa.aoyi.vo_dang_thai_cuc_vien_man',
    requiredScrollIds: ['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thai_cuc_than_cong'],
    bonusPianxiang: { rou: 14, yang: 6 },
    bonusPctStats: { allDamageBonusPct: 0.09, critRate: 0.06 },
  },
]
