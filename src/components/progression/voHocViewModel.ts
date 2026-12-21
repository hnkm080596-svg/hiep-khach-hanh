// View-model builder for the 3-column Huyen Kim Vo Hoc panel (Items 16-19 & 22-VoHoc).
// Joins V3 skill registries, cast counts, manual basicSkillLevelsById, weapon lock,
// Pianxiang/Guantong bypass, and SkillDamageFormulaPreview without Vue imports.

import {
  previewSkillDamageFormula,
  type SkillDamageFormulaPreview,
} from '@/core/combat/SkillDamageFormulaPreview'
import type { SkillSlotHudContract } from '@/core/combat/WeaponCastValidator'
import type { ControlSchemeId } from '@/core/contracts/combat'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import { assembleUnitStats, type AssembledUnitStats } from '@/core/stats/UnitStatAssembler'
import {
  findOwnerXinfaScrollForSkill,
  listAllV3MartialSkills,
  resolveSkillNodeLevel,
  resolveV3MartialSkill,
} from '@/core/xinfa/V3SkillAndPassiveRegistry'
import {
  computeMartialSkillLevelMultiplier,
  getMartialSkillMasteryTier,
  getSkillCastThresholds,
  isBasicCastSkill,
  MARTIAL_SKILL_MASTERY_TIERS,
  requiredCastsForSkillLevel,
  resolveSkillDisplayNameKey,
  resolveTargetSlotKey,
  type SkillSlotKey,
  type XinfaPersistedState,
} from '@/core/xinfa/XinfaContracts'
import {
  V34_SKILL_TIER_BONUSES_BY_ID,
  type V34SkillTierBonus,
} from '@/data/xinfa/v34SkillTierBonuses'
import type {
  V3MartialSkillEntry,
  V3MartialSkillSourceKind,
} from '@/data/xinfa/v3MartialSkillsCatalog'
import { GUANTONG_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { resolveV3SkillIconName } from '@/components/world/controlSchemeLabels'
import { resolveSkillSlotTagId } from '@/ui/wuxiaCalligraphyProjection'
import type { WuxiaSkillTagId } from '@/ui/wuxiaChrome'

export type VoHocRoleFilter = 'all' | 'slot1' | 'slot3' | SkillSlotKey
export type VoHocWeaponFilter = 'all' | WeaponMasteryKey | 'any'
export type VoHocPianxiangFilter = 'all' | PianxiangId
export type VoHocInteractionMode = 'idle' | 'skill_first' | 'slot_first'

export interface VoHocSlotMeta {
  readonly slotKey: SkillSlotKey
  readonly shortKey: string
  readonly hotkeyKey: string
  readonly roleNameKey: string
}

export const VO_HOC_SLOT_METAS: readonly VoHocSlotMeta[] = [
  { slotKey: 'slot1', shortKey: 'V\u00f5', hotkeyKey: 'v3.voHoc.slotRoles.slot1', roleNameKey: 'v3.voHoc.slotRoles.slot1' },
  { slotKey: 'slot3', shortKey: 'Th\u00e2n', hotkeyKey: 'v3.voHoc.slotRoles.slot3', roleNameKey: 'v3.voHoc.slotRoles.slot3' },
]

const SLOT_META_BY_KEY: ReadonlyMap<SkillSlotKey, VoHocSlotMeta> = new Map(VO_HOC_SLOT_METAS.map((m) => [m.slotKey, m]))

let cachedSectRegistry: ReturnType<typeof createDefaultMartialSectRegistry> | null = null
function getSectRegistry() {
  if (!cachedSectRegistry) cachedSectRegistry = createDefaultMartialSectRegistry()
  return cachedSectRegistry
}

let cachedFallbackAttacker: AssembledUnitStats | null = null
function getFallbackAttackerStats(): AssembledUnitStats {
  if (!cachedFallbackAttacker) {
    cachedFallbackAttacker = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: { tiLi: 10, shenFa: 10, genGu: 10, neiLi: 10, zhiJue: 10, jingJue: 10, wuXing: 10, fuYuan: 10 },
      layer0WeaponMasteries: { quyen: 0, kiem: 0, dao: 0, con: 0, amkhi: 0, amluat: 0 },
      contributions: [],
    })
  }
  return cachedFallbackAttacker
}

export interface VoHocTierMilestoneVm {
  readonly level: 2 | 3 | 4 | 5
  readonly tierNameKey: string
  readonly bonus: V34SkillTierBonus
  readonly unlocked: boolean
}

export interface VoHocSkillItemVm {
  readonly skillId: string
  readonly nameKey: string
  readonly descKey: string
  readonly iconName: string
  readonly sourceKind: V3MartialSkillSourceKind
  readonly slotRole: SkillSlotKey
  readonly skillTier: 'vo' | 'tuyet' | 'tran' | 'than'
  readonly typeTagId: Exclude<WuxiaSkillTagId, 'phan' | 'van'> | null
  readonly slotMeta: VoHocSlotMeta
  readonly requiredWeaponTypes: readonly (WeaponMasteryKey | 'any')[]
  readonly weaponQualification: V3MartialSkillEntry['weaponQualification']
  readonly pianxiangType: PianxiangId
  readonly damageType: 'internal' | 'external'
  readonly powerMultiplier: number
  readonly mpCost: number
  readonly cooldownSec: number
  readonly effectiveAttackIntervalSec: number | null
  readonly spellGroupId: string | null
  readonly spellGroupIds: readonly string[]
  readonly ownerScrollId: string
  readonly ownerScrollNameKey: string | null
  readonly ownerScrollNodeUnlocked: boolean
  readonly skillNodeLevel: number
  readonly masteryTierNameKey: string | null
  readonly damageMultiplier: number
  readonly isBasicCastSkill: boolean
  readonly basicCastCount: number
  readonly basicNextCastThreshold: number | null
  readonly basicCastProgressPct: number
  readonly castCount?: number
  readonly nextCastThreshold?: number | null
  readonly castProgressPct?: number
  readonly castsMetForNextLevel?: boolean
  readonly canUpgradeBasicSkill?: boolean
  readonly castThresholds?: readonly number[]
  readonly tierMilestones?: readonly VoHocTierMilestoneVm[]
  readonly formulaPreview?: SkillDamageFormulaPreview | null
  readonly effectiveMpCost?: number
  readonly isLearned: boolean
  readonly isStarterFallback: boolean
  readonly equippedInSlot: SkillSlotKey | null
  readonly matchesHeldWeapon: boolean
  readonly offNaturePenalty: boolean
  readonly guantongBypass: boolean
  readonly exchangeBypass: boolean
  readonly sectExclusiveAffiliation: string | null
  readonly sectLocked: boolean
  readonly compatibleWithSelectedSlot: boolean
}

export interface VoHocDiamondSlotVm {
  readonly meta: VoHocSlotMeta
  readonly skill: VoHocSkillItemVm | null
  readonly hudContract: SkillSlotHudContract | null
  readonly wrongWeapon: boolean
  readonly canUnequip: boolean
}

export interface VoHocJingjieTierVm {
  readonly level: 1 | 2 | 3 | 4 | 5
  readonly nameKey: string
  readonly pctText: string
  readonly castThreshold?: number
  readonly met: boolean
}

export interface VoHocPanelViewModel {
  readonly heldWeapon: WeaponMasteryKey
  readonly mainPianxiang: PianxiangId | null
  readonly mainScrollId: string | null
  readonly activeSectId: string | null
  readonly insightCurrent: number
  readonly wuXingDiscountRate: number
  readonly globalExchangeActive: boolean
  readonly diamondSlots: readonly VoHocDiamondSlotVm[]
  readonly equippedSlotCount: number
  readonly learnedSkills: readonly VoHocSkillItemVm[]
  readonly filteredSkills: readonly VoHocSkillItemVm[]
  readonly selectedSkill: VoHocSkillItemVm | null
  readonly jingjieTiers: readonly VoHocJingjieTierVm[]
}

const PURGED_LEGACY_WUXING_SKILLS: ReadonlySet<string> = new Set([
  'vo_mon_liem_hoa_chuong',
  'vo_mon_lac_bo_than_phap',
  'vo_mon_cuu_cung_chan_dia',
])

type XinfaContractShape = Partial<XinfaPersistedState> & {
  readonly mainScrollId?: string | null
  readonly skillNodeLevelsBySkillId?: Readonly<Record<string, number>>
  readonly autoActivePassiveIds?: readonly string[]
}

function isPurgedOrEmptySkillId(skillId: string | null | undefined): boolean {
  return !skillId || skillId.startsWith('empty_slot_') || PURGED_LEGACY_WUXING_SKILLS.has(skillId)
}

function readNonNegInt(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
}

function resolveLearnedSkillSet(
  xinfaRaw: XinfaContractShape | null,
  skillBarHud: readonly SkillSlotHudContract[],
): { readonly learnedSet: Set<string>; readonly starterHudMap: Map<SkillSlotKey, string> } {
  const learnedSet = new Set<string>(
    (Array.isArray(xinfaRaw?.learnedSkillIds) ? xinfaRaw.learnedSkillIds : []).filter(
      (id) => !isPurgedOrEmptySkillId(id),
    ),
  )
  const starterHudMap = new Map<SkillSlotKey, string>()
  for (const hud of skillBarHud) {
    if (hud.slotKey !== 'slot1') continue
    if (!isPurgedOrEmptySkillId(hud.skillId) && hud.castBlockReason !== 'not_learned') {
      starterHudMap.set('slot1', hud.skillId!)
      learnedSet.add(hud.skillId!)
    }
  }
  return { learnedSet, starterHudMap }
}

function resolveSkillNodeLevelForVm(
  xinfaRaw: XinfaContractShape | null,
  entry: V3MartialSkillEntry,
): number {
  if (isBasicCastSkill(entry.skillId)) {
    const manualLv = xinfaRaw?.basicSkillLevelsById?.[entry.skillId]
    if (typeof manualLv === 'number' && Number.isFinite(manualLv) && manualLv >= 1) {
      return Math.min(5, Math.floor(manualLv))
    }
    return 1
  }
  const fromMap = xinfaRaw?.skillNodeLevelsBySkillId?.[entry.skillId]
  if (typeof fromMap === 'number' && Number.isFinite(fromMap) && fromMap >= 1) {
    return Math.min(5, Math.floor(fromMap))
  }
  if (!xinfaRaw?.scrollGraphsById) return 1
  const safeGraphs: Record<string, NonNullable<XinfaPersistedState['scrollGraphsById']>[string]> = {}
  for (const [sid, graph] of Object.entries(xinfaRaw.scrollGraphsById)) {
    if (!graph || typeof graph !== 'object') continue
    const rawGraph = graph as unknown as { nodeLevels?: Record<string, number> }
    safeGraphs[sid] = {
      ...graph,
      nodeLevels: rawGraph.nodeLevels && typeof rawGraph.nodeLevels === 'object' ? rawGraph.nodeLevels : {},
    }
  }
  const safeState = {
    ...xinfaRaw,
    scrollGraphsById: safeGraphs,
    learnedSkillIds: Array.isArray(xinfaRaw.learnedSkillIds) ? xinfaRaw.learnedSkillIds : [],
  } as XinfaPersistedState
  return Math.max(1, resolveSkillNodeLevel(safeState, entry.skillId))
}

export function resolveSkillCornerTags(
  roleSlotKey: SkillSlotKey,
  entry?: Pick<V3MartialSkillEntry, 'skillTier'>,
): { readonly typeTagId: Exclude<WuxiaSkillTagId, 'phan' | 'van'> | null } {
  const tier = entry?.skillTier
  const tagId: WuxiaSkillTagId | null =
    tier === 'vo' || tier === 'tuyet' || tier === 'tran' || tier === 'than'
      ? tier
      : resolveSkillSlotTagId(roleSlotKey)
  return tagId === 'phan' || tagId === 'van'
    ? { typeTagId: null }
    : { typeTagId: tagId }
}

function hasGuantongBypassForSkill(mainScrollId: string | null, spellGroupIds: readonly string[]): boolean {
  if (!mainScrollId || spellGroupIds.length === 0) return false
  return GUANTONG_CATALOG_V3.some(
    (r) => r.mainScrollId === mainScrollId && spellGroupIds.includes(r.spellGroupId) && r.grantsExchangePianxiang,
  )
}

function isSkillCompatibleWithSlot(roleSlotKey: SkillSlotKey, selectedSlotKey: SkillSlotKey | null): boolean {
  return (selectedSlotKey === 'slot1' || selectedSlotKey === 'slot3') && roleSlotKey === selectedSlotKey
}

export function buildTierMilestonesForSkill(skillId: string, skillLevel: number): readonly VoHocTierMilestoneVm[] {
  const spec = V34_SKILL_TIER_BONUSES_BY_ID.get(skillId)
  if (!spec) return []
  const levels = [2, 3, 4, 5] as const
  return levels.map((lv) => {
    const bonus = lv === 2 ? spec.lv2 : lv === 3 ? spec.lv3 : lv === 4 ? spec.lv4 : spec.lv5
    return {
      level: lv,
      tierNameKey: MARTIAL_SKILL_MASTERY_TIERS[lv - 1]?.nameKey ?? `v3.voHoc.masteryTiers.lv${lv}`,
      bonus,
      unlocked: skillLevel >= lv,
    }
  })
}

function resolveCastProgressState(
  xinfaRaw: XinfaContractShape | null,
  entry: V3MartialSkillEntry,
  roleSlotKey: SkillSlotKey,
  skillNodeLevel: number,
) {
  const isBasic = isBasicCastSkill(entry.skillId)
  const castCount = Math.max(
    readNonNegInt(xinfaRaw?.skillCastCountsById?.[entry.skillId]),
    readNonNegInt(xinfaRaw?.basicSkillCastCountsById?.[entry.skillId]),
  )
  const castRole = roleSlotKey === 'slot3' ? 'agile' : 'auto'
  const castThresholds = getSkillCastThresholds(entry.skillId, castRole)
  const nextCastThreshold =
    skillNodeLevel >= 1 && skillNodeLevel < 5
      ? requiredCastsForSkillLevel(entry.skillId, skillNodeLevel + 1, castRole)
      : null
  const castProgressPct =
    skillNodeLevel >= 5
      ? 100
      : nextCastThreshold && nextCastThreshold > 0
        ? Math.min(100, Math.max(0, Math.round((castCount / nextCastThreshold) * 100)))
        : 0
  const castsMetForNextLevel =
    skillNodeLevel >= 1 && skillNodeLevel < 5 && nextCastThreshold !== null && castCount >= nextCastThreshold
  return {
    isBasic,
    castCount,
    castThresholds,
    nextCastThreshold,
    castProgressPct,
    castsMetForNextLevel,
    canUpgradeBasicSkill: isBasic && castsMetForNextLevel,
    resolvedNameKey: resolveSkillDisplayNameKey(entry.skillId, skillNodeLevel),
  }
}

function computeEffectiveAutoIntervalSec(
  roleSlotKey: SkillSlotKey,
  entry: V3MartialSkillEntry,
  attackSpeed: number,
): number | null {
  if (roleSlotKey !== 'slot1') return null
  const safeAs = Number.isFinite(attackSpeed) && attackSpeed > 0.1 ? attackSpeed : 1
  const baseCadence = entry.combatSkillDef?.stages?.[0]?.stageCadenceSec ?? 0.7
  return Number(Math.max(0.22, baseCadence / safeAs).toFixed(2))
}

export function resolveSkillFormulaFallback(
  skill: Pick<
    VoHocSkillItemVm,
    | 'skillId' | 'slotRole' | 'pianxiangType' | 'damageType' | 'requiredWeaponTypes'
    | 'weaponQualification' | 'mpCost' | 'cooldownSec' | 'powerMultiplier'
    | 'spellGroupId' | 'spellGroupIds' | 'skillNodeLevel' | 'exchangeBypass'
  >,
  mainPianxiang: PianxiangId | null,
): SkillDamageFormulaPreview | null {
  const entry = resolveV3MartialSkill(skill.skillId, getSectRegistry())
  const fallback = getFallbackAttackerStats()
  const attacker: AssembledUnitStats = mainPianxiang ? { ...fallback, mainPianxiang } : fallback
  return previewSkillDamageFormula({
    skill: {
      skillId: skill.skillId,
      slotRole: skill.slotRole,
      pianxiangType: skill.pianxiangType,
      damageType: skill.damageType,
      weaponQualification: skill.weaponQualification,
      requiredWeaponTypes: skill.requiredWeaponTypes,
      mpCost: skill.mpCost,
      cooldownSec: skill.cooldownSec,
      powerMultiplier: skill.powerMultiplier,
      ...(skill.spellGroupId ? { spellGroupId: skill.spellGroupId } : {}),
      spellGroupIds: skill.spellGroupIds,
      combatSkillDef: entry?.combatSkillDef ?? null,
    },
    attacker,
    skillLevel: Math.max(1, skill.skillNodeLevel || 1),
    exchangePianxiangActive: skill.exchangeBypass,
  })
}

function buildSkillItemVm(input: {
  readonly entry: V3MartialSkillEntry
  readonly xinfaRaw: XinfaContractShape | null
  readonly rawLearnedSet: Set<string>
  readonly rawLoadout: Partial<Record<SkillSlotKey, string | null>>
  readonly loadoutSlotBySkillId: Map<string, SkillSlotKey>
  readonly skillBarHud: readonly SkillSlotHudContract[]
  readonly starterHudMap: Map<SkillSlotKey, string>
  readonly heldWeapon: WeaponMasteryKey
  readonly mainPianxiang: PianxiangId | null
  readonly mainScrollId: string | null
  readonly globalExchangeActive: boolean
  readonly activeSectId: string | null
  readonly betrayedSectIds: ReadonlySet<string>
  readonly assembled: AssembledUnitStats
  readonly activePassiveIds: readonly string[]
  readonly selectedSlotKey: SkillSlotKey | null
  readonly slotMetaByKey: ReadonlyMap<SkillSlotKey, VoHocSlotMeta>
}): VoHocSkillItemVm {
  const { entry } = input
  const owner = findOwnerXinfaScrollForSkill(entry.skillId, XINFA_SCROLLS_BY_ID)
  const ownerGraph = owner ? input.xinfaRaw?.scrollGraphsById?.[owner.scroll.scrollId] : undefined
  const ownerScrollNodeUnlocked = owner ? (ownerGraph?.nodeLevels?.[owner.skillNode.nodeId] ?? 0) >= 1 : true
  const roleSlotKey = resolveTargetSlotKey(entry.slotRole)
  const isStarterFallback =
    roleSlotKey === 'slot1' &&
    isPurgedOrEmptySkillId(input.rawLoadout[roleSlotKey]) &&
    input.starterHudMap.get('slot1') === entry.skillId
  const skillNodeLevel = resolveSkillNodeLevelForVm(input.xinfaRaw, entry)
  const prog = resolveCastProgressState(input.xinfaRaw, entry, roleSlotKey, skillNodeLevel)
  const masteryTier = getMartialSkillMasteryTier(skillNodeLevel)
  const spellGroupIds = entry.spellGroupIds ?? (entry.spellGroupId ? [entry.spellGroupId] : [])
  const guantongBypass = hasGuantongBypassForSkill(input.mainScrollId, spellGroupIds)
  const exchangeBypass = input.globalExchangeActive || guantongBypass
  const formulaPreview = previewSkillDamageFormula({
    skill: entry,
    attacker: input.assembled,
    skillLevel: Math.max(1, skillNodeLevel),
    mainScrollId: input.mainScrollId,
    attackerActivePassiveIds: input.activePassiveIds,
    exchangePianxiangActive: exchangeBypass,
  })
  const equippedInSlot = input.loadoutSlotBySkillId.get(entry.skillId) ?? (isStarterFallback ? roleSlotKey : null)
  const equippedHud = equippedInSlot
    ? input.skillBarHud.find((h) => h.slotKey === equippedInSlot && h.skillId === entry.skillId)
    : undefined
  const effectiveMpCost = equippedHud?.effectiveMpCost ?? formulaPreview.effectiveMpCost
  const { typeTagId } = resolveSkillCornerTags(roleSlotKey, entry)

  return {
    skillId: entry.skillId,
    nameKey: prog.resolvedNameKey,
    descKey: entry.descKey,
    iconName: resolveV3SkillIconName(entry),
    sourceKind: entry.sourceKind,
    slotRole: roleSlotKey,
    skillTier: entry.skillTier ?? (roleSlotKey === 'slot3' ? 'than' : 'vo'),
    typeTagId,
    slotMeta: input.slotMetaByKey.get(roleSlotKey) ?? SLOT_META_BY_KEY.get(roleSlotKey) ?? VO_HOC_SLOT_METAS[0]!,
    requiredWeaponTypes: entry.requiredWeaponTypes,
    weaponQualification: entry.weaponQualification,
    pianxiangType: entry.pianxiangType,
    damageType: entry.damageType,
    powerMultiplier: entry.powerMultiplier,
    mpCost: entry.mpCost,
    cooldownSec: entry.cooldownSec,
    effectiveAttackIntervalSec: computeEffectiveAutoIntervalSec(roleSlotKey, entry, input.assembled.attackSpeed),
    spellGroupId: entry.spellGroupId ?? null,
    spellGroupIds,
    ownerScrollId: owner ? owner.scroll.scrollId : '',
    ownerScrollNameKey: owner ? owner.scroll.nameKey : null,
    ownerScrollNodeUnlocked,
    skillNodeLevel,
    masteryTierNameKey: masteryTier?.nameKey ?? null,
    damageMultiplier: skillNodeLevel >= 1 ? computeMartialSkillLevelMultiplier(skillNodeLevel) : 1,
    isBasicCastSkill: prog.isBasic,
    basicCastCount: prog.castCount,
    basicNextCastThreshold: prog.nextCastThreshold,
    basicCastProgressPct: prog.castProgressPct,
    castCount: prog.castCount,
    nextCastThreshold: prog.nextCastThreshold,
    castProgressPct: prog.castProgressPct,
    castsMetForNextLevel: prog.castsMetForNextLevel,
    canUpgradeBasicSkill: prog.canUpgradeBasicSkill,
    castThresholds: prog.castThresholds,
    tierMilestones: buildTierMilestonesForSkill(entry.skillId, skillNodeLevel),
    formulaPreview,
    effectiveMpCost,
    isLearned: input.rawLearnedSet.has(entry.skillId),
    isStarterFallback,
    equippedInSlot,
    matchesHeldWeapon: entry.requiredWeaponTypes.includes('any') || entry.requiredWeaponTypes.includes(input.heldWeapon),
    offNaturePenalty: formulaPreview.isOffNature,
    guantongBypass,
    exchangeBypass,
    sectExclusiveAffiliation: entry.sectExclusiveAffiliation ?? null,
    sectLocked: Boolean(
      entry.sectExclusiveAffiliation &&
        entry.sectExclusiveAffiliation !== input.activeSectId &&
        input.betrayedSectIds.has(entry.sectExclusiveAffiliation),
    ),
    compatibleWithSelectedSlot: isSkillCompatibleWithSlot(roleSlotKey, input.selectedSlotKey),
  }
}

function buildDiamondSlots(input: {
  readonly rawLoadout: Partial<Record<SkillSlotKey, string | null>>
  readonly skillBarHud: readonly SkillSlotHudContract[]
  readonly starterHudMap: Map<SkillSlotKey, string>
  readonly bySkillId: Map<string, VoHocSkillItemVm>
  readonly slotMetas: readonly VoHocSlotMeta[]
}): readonly VoHocDiamondSlotVm[] {
  return input.slotMetas.map((meta) => {
    const hud = input.skillBarHud.find((h) => h.slotKey === meta.slotKey) ?? null
    const rawExplicit = input.rawLoadout[meta.slotKey] ?? null
    const explicitId = isPurgedOrEmptySkillId(rawExplicit) ? null : rawExplicit
    const activeSkillId = explicitId ?? (meta.slotKey === 'slot1' ? (input.starterHudMap.get('slot1') ?? null) : null)
    const skill = activeSkillId ? (input.bySkillId.get(activeSkillId) ?? null) : null
    const wrongWeapon = hud ? hud.castBlockReason === 'wrong_weapon' : Boolean(skill && !skill.matchesHeldWeapon)
    return {
      meta, skill, hudContract: hud, wrongWeapon,
      canUnequip: typeof explicitId === 'string' && explicitId.length > 0,
    }
  })
}

function buildLoadoutSlotMap(rawLoadout: Partial<Record<SkillSlotKey, string | null>>): Map<string, SkillSlotKey> {
  const map = new Map<string, SkillSlotKey>()
  for (const slotKey of ['slot1', 'slot3'] as const) {
    const sid = rawLoadout[slotKey]
    if (!isPurgedOrEmptySkillId(sid)) map.set(sid!, slotKey)
  }
  return map
}

function matchesSkillFilters(
  item: VoHocSkillItemVm,
  filters: {
    readonly selectedSlotKey: SkillSlotKey | null
    readonly roleFilter: VoHocRoleFilter
    readonly pianxiangFilter: VoHocPianxiangFilter
    readonly weaponFilter: VoHocWeaponFilter
    readonly onlyMatchingWeapon: boolean
    readonly onlyMatchingRole: boolean
  },
): boolean {
  if (filters.onlyMatchingRole && filters.selectedSlotKey && item.slotRole !== filters.selectedSlotKey) return false
  if (filters.roleFilter !== 'all' && item.slotRole !== filters.roleFilter) return false
  if (filters.pianxiangFilter !== 'all' && item.pianxiangType !== filters.pianxiangFilter) return false
  if (filters.weaponFilter === 'any' && !item.requiredWeaponTypes.includes('any')) return false
  if (filters.weaponFilter !== 'all' && filters.weaponFilter !== 'any' && !item.requiredWeaponTypes.includes(filters.weaponFilter)) {
    return false
  }
  return !filters.onlyMatchingWeapon || item.matchesHeldWeapon
}

function resolveVoHocHeaderContext(v3: V3OwnerUiContractsBundle | null) {
  const xinfaRaw = (v3?.xinfaAndSkillBar ?? null) as XinfaContractShape | null
  const fallbackAssembled = getFallbackAttackerStats()
  const rawAssembled = v3?.unitStats?.assembled
  const assembled =
    rawAssembled && typeof rawAssembled === 'object' && rawAssembled.pianxiang
      ? { ...fallbackAssembled, ...rawAssembled }
      : fallbackAssembled
  const equipRaw = (v3?.equipmentSectMarket?.equipmentV3 ?? null) as { readonly resolvedWeapon?: { readonly weaponType?: WeaponMasteryKey } } | null
  const sectRaw = (v3?.equipmentSectMarket as { readonly sect?: { readonly betrayalRecords?: readonly { readonly sectId?: string }[] } } | null)?.sect
  const betrayedSectIds = new Set<string>(
    (sectRaw?.betrayalRecords ?? [])
      .map((r) => r.sectId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )
  const heldWeapon: WeaponMasteryKey = equipRaw?.resolvedWeapon?.weaponType ?? 'quyen'
  const rawLoadout = xinfaRaw?.equippedSkillLoadout ?? { slot1: null, slot2: null, slot3: null, slot4: null, slotQ: null }
  return {
    xinfaRaw,
    assembled,
    heldWeapon,
    mainPianxiang: assembled.mainPianxiang ?? null,
    activeSectId: v3?.hudHeaderAndPools?.activeSectId ?? null,
    betrayedSectIds,
    insightCurrent: v3?.hudHeaderAndPools?.insightCurrent ?? 0,
    wuXingDiscountRate: assembled.nodeInsightDiscountRate ?? 0,
    mainScrollId: xinfaRaw?.xinfaDeck?.mainScrollId ?? xinfaRaw?.mainScrollId ?? null,
    globalExchangeActive: Boolean(assembled.exchangePianxiangEnabled),
    skillBarHud: v3?.skillBarHud ?? [],
    rawLearnedSet: new Set<string>(Array.isArray(xinfaRaw?.learnedSkillIds) ? xinfaRaw.learnedSkillIds : []),
    rawLoadout,
    activePassiveIds: Array.isArray(xinfaRaw?.autoActivePassiveIds) ? xinfaRaw.autoActivePassiveIds : [],
  }
}

function buildLearnedSkillList(input: {
  readonly learnedSet: Set<string>
  readonly xinfaRaw: XinfaContractShape | null
  readonly rawLearnedSet: Set<string>
  readonly rawLoadout: Partial<Record<SkillSlotKey, string | null>>
  readonly loadoutSlotBySkillId: Map<string, SkillSlotKey>
  readonly skillBarHud: readonly SkillSlotHudContract[]
  readonly starterHudMap: Map<SkillSlotKey, string>
  readonly heldWeapon: WeaponMasteryKey
  readonly mainPianxiang: PianxiangId | null
  readonly mainScrollId: string | null
  readonly globalExchangeActive: boolean
  readonly activeSectId: string | null
  readonly betrayedSectIds: ReadonlySet<string>
  readonly assembled: AssembledUnitStats
  readonly activePassiveIds: readonly string[]
  readonly selectedSlotKey: SkillSlotKey | null
}): readonly VoHocSkillItemVm[] {
  const sectRegistry = getSectRegistry()
  const allEntriesById = new Map(listAllV3MartialSkills(sectRegistry).map((e) => [e.skillId, e]))
  const learnedSkills: VoHocSkillItemVm[] = []
  for (const skillId of input.learnedSet) {
    const entry = allEntriesById.get(skillId) ?? resolveV3MartialSkill(skillId, sectRegistry)
    if (!entry) continue
    learnedSkills.push(buildSkillItemVm({ ...input, entry, slotMetaByKey: SLOT_META_BY_KEY }))
  }
  return learnedSkills
}

function buildJingjieTierList(selectedSkill: VoHocSkillItemVm | null): readonly VoHocJingjieTierVm[] {
  const curSkillLevel = selectedSkill?.skillNodeLevel ?? 0
  let activeThresholds: readonly number[] | null = null
  if (selectedSkill) {
    const role = selectedSkill.slotRole === 'slot3' ? 'agile' : 'auto'
    activeThresholds = selectedSkill.castThresholds ?? getSkillCastThresholds(selectedSkill.skillId, role)
  }
  return MARTIAL_SKILL_MASTERY_TIERS.map((tier) => ({
    level: tier.level,
    nameKey: tier.nameKey,
    pctText: `${tier.multiplier.toFixed(2)}x`,
    castThreshold: activeThresholds ? activeThresholds[tier.level - 1] : undefined,
    met: curSkillLevel >= tier.level,
  }))
}

export function buildVoHocPanelViewModel(input: {
  readonly v3Contracts: V3OwnerUiContractsBundle | null | undefined
  readonly progression: ProgressionSlice | null | undefined
  readonly equippedCombatKitId?: string
  readonly selectedSlotKey: SkillSlotKey | null
  readonly selectedSkillId: string | null
  readonly roleFilter?: VoHocRoleFilter
  readonly pianxiangFilter?: VoHocPianxiangFilter
  readonly weaponFilter?: VoHocWeaponFilter
  readonly onlyMatchingWeapon?: boolean
  readonly onlyMatchingRole?: boolean
  readonly controlScheme?: ControlSchemeId
}): VoHocPanelViewModel {
  const ctx = resolveVoHocHeaderContext(input.v3Contracts ?? null)
  const { learnedSet, starterHudMap } = resolveLearnedSkillSet(ctx.xinfaRaw, ctx.skillBarHud)
  const learnedSkills = buildLearnedSkillList({
    learnedSet,
    xinfaRaw: ctx.xinfaRaw,
    rawLearnedSet: ctx.rawLearnedSet,
    rawLoadout: ctx.rawLoadout,
    loadoutSlotBySkillId: buildLoadoutSlotMap(ctx.rawLoadout),
    skillBarHud: ctx.skillBarHud,
    starterHudMap,
    heldWeapon: ctx.heldWeapon,
    mainPianxiang: ctx.mainPianxiang,
    mainScrollId: ctx.mainScrollId,
    globalExchangeActive: ctx.globalExchangeActive,
    activeSectId: ctx.activeSectId,
    betrayedSectIds: ctx.betrayedSectIds,
    assembled: ctx.assembled,
    activePassiveIds: ctx.activePassiveIds,
    selectedSlotKey: input.selectedSlotKey,
  })
  const bySkillId = new Map(learnedSkills.map((s) => [s.skillId, s]))
  const diamondSlots = buildDiamondSlots({
    rawLoadout: ctx.rawLoadout,
    skillBarHud: ctx.skillBarHud,
    starterHudMap,
    bySkillId,
    slotMetas: VO_HOC_SLOT_METAS,
  })
  const filteredSkills = learnedSkills.filter((item) =>
    matchesSkillFilters(item, {
      selectedSlotKey: input.selectedSlotKey,
      roleFilter: input.roleFilter ?? 'all',
      pianxiangFilter: input.pianxiangFilter ?? 'all',
      weaponFilter: input.weaponFilter ?? 'all',
      onlyMatchingWeapon: input.onlyMatchingWeapon ?? false,
      onlyMatchingRole: input.onlyMatchingRole ?? false,
    }),
  )
  const activeDiamondSkill = input.selectedSlotKey
    ? (diamondSlots.find((s) => s.meta.slotKey === input.selectedSlotKey)?.skill ?? null)
    : null
  const explicitSelection = input.selectedSkillId ? bySkillId.get(input.selectedSkillId) : undefined
  const selectedSkill = explicitSelection ?? activeDiamondSkill ?? null
  const jingjieTiers = buildJingjieTierList(selectedSkill)
  const equippedSlotCount = diamondSlots.filter((s) => s.skill !== null).length

  return {
    heldWeapon: ctx.heldWeapon,
    mainPianxiang: ctx.mainPianxiang,
    mainScrollId: ctx.mainScrollId,
    activeSectId: ctx.activeSectId,
    insightCurrent: ctx.insightCurrent,
    wuXingDiscountRate: ctx.wuXingDiscountRate,
    globalExchangeActive: ctx.globalExchangeActive,
    diamondSlots,
    equippedSlotCount,
    learnedSkills,
    filteredSkills,
    selectedSkill,
    jingjieTiers,
  }
}
