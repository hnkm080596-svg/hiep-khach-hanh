// XinfaDeck (v3.4): 1 Main (100%) + 1..3 Sub (33.3%) + Learned unequipped (0% Chu Thien/s).
// - Root-node activation contributes scroll.chuThienPerSec * computeXinfaNodeLevelMultiplier(rootLevel) at
//   Main 100%, Sub 33.3% (1/3), and Learned unequipped 0%.
// - Multi-level 5-tier DAG node stats (1.00x .. 2.00x) apply ONLY when equipped (Main 100%, Sub 33.3%, Unequipped 0%).
// - Unlocked Heart Method Talents (Thien Phu Tam Phap, type=3) auto-activate at 100% on BOTH Main and Sub slots
//   (binary tags like EXCHANGE_PIANXIANG still respect mainOnly when set); leaving a sect never mutes learned scrolls.
// - Main Heart Method is required for active Chu Thien Insight generation (chuThienInsightPerSec = main ? total : 0).

import { SHARED_PASSIVES_BY_ID_V3, type SharedPassiveModifierDef } from '../../data/xinfa/sharedPassivesV3'
import {
  AOYI_CATALOG_V3,
  GUANTONG_CATALOG_V3,
  XINFA_SCROLLS_BY_ID,
} from '../../data/xinfa/xinfaCatalogV3'
import type { StatContribution } from '../kernel/GameModule'
import {
  addPianxiang,
  createZeroPianxiang,
  type PianxiangId,
  type PianxiangRecord,
} from '../pianxiang/pianxiang'
import {
  computeTotalPermanentChuThienPerSec,
  getNodeLevel,
  isScrollRootUnlocked,
  resolveSubScrollWeightForTier,
  XINFA_CHU_THIEN_WEIGHT_SUB_HIGH_TIER,
} from './TalentGraph'
import {
  computeXinfaNodeLevelMultiplier,
  type AoyiComboDef,
  type GuantongRuleDef,
  type ScrollGraphProgress,
  type XinfaPersistedState,
  type XinfaScrollDef,
  type XinfaStaminaSpec,
} from './XinfaContracts'

const BASE_SUB_SCROLL_WEIGHT = 1 / 3

const BASE_MAX_BATTLE_STAMINA = 80
const BASE_BATTLE_STAMINA_REGEN_PER_SEC = 10
const DEFAULT_AUTO_ATTACK_STAMINA_COST = 6
const DEFAULT_PARRY_STAMINA_COST = 18

function buildEffectiveXinfaStaminaSpec(
  mainDef: XinfaScrollDef | null,
  subDefs: readonly XinfaScrollDef[],
): XinfaStaminaSpec {
  const mainSpec = mainDef?.xinfaStaminaSpec
  let maxBonus = mainSpec ? mainSpec.maxBattleStamina - BASE_MAX_BATTLE_STAMINA : 0
  let regenBonus = mainSpec ? mainSpec.regenPerSec - BASE_BATTLE_STAMINA_REGEN_PER_SEC : 0
  for (const sub of subDefs) {
    const subSpec = sub.xinfaStaminaSpec
    if (!subSpec) continue
    const w = resolveSubScrollWeightForTier(sub.tier)
    maxBonus += (subSpec.maxBattleStamina - BASE_MAX_BATTLE_STAMINA) * w
    regenBonus += (subSpec.regenPerSec - BASE_BATTLE_STAMINA_REGEN_PER_SEC) * w
  }
  return {
    maxBattleStamina: Math.max(20, Math.round(BASE_MAX_BATTLE_STAMINA + maxBonus)),
    regenPerSec: Math.max(1, Number((BASE_BATTLE_STAMINA_REGEN_PER_SEC + regenBonus).toFixed(2))),
    autoAttackCost: mainSpec?.autoAttackCost ?? DEFAULT_AUTO_ATTACK_STAMINA_COST,
    parryCost: mainSpec?.parryCost ?? DEFAULT_PARRY_STAMINA_COST,
  }
}

export interface ResolvedXinfaDeckEffects {
  readonly mainScrollId: string | null
  readonly mainScrollPrimaryPianxiang: PianxiangId | null
  readonly subScrollIds: readonly string[]
  readonly maxSubScrollSlots: number
  readonly subScrollWeight: number
  readonly missingMainScrollWarning: boolean
  readonly effectiveStaminaSpec: XinfaStaminaSpec
  readonly activeAoyiCombos: readonly AoyiComboDef[]
  readonly autoActivePassiveIds: readonly string[]
  readonly exchangePianxiangEnabled: boolean
  // Permanent stacking Chu Thien/sec across ALL learned Heart Methods (root level >= 1) without equip.
  readonly totalChuThienPerSec: number
  readonly chuThienInsightPerSec: number
  readonly contributions: readonly StatContribution[]
}

const XINFA_SUB_SLOT_2_NEI_LI = 50
const XINFA_SUB_SLOT_3_NEI_LI = 130

export function getMaxSubScrollSlots(selfCultivatedNeiLi: number): number {
  const safe = Number.isFinite(selfCultivatedNeiLi) ? Math.max(0, selfCultivatedNeiLi) : 0
  if (safe >= XINFA_SUB_SLOT_3_NEI_LI) return 3
  if (safe >= XINFA_SUB_SLOT_2_NEI_LI) return 2
  return 1
}

export function pruneExcessSubScrollSlots(state: XinfaPersistedState, selfCultivatedNeiLi: number): void {
  const maxSubs = getMaxSubScrollSlots(selfCultivatedNeiLi)
  if (state.xinfaDeck.subScrollIds.length > maxSubs) {
    state.xinfaDeck.subScrollIds.length = maxSubs
  }
}

export function equipMainScroll(input: {
  readonly state: XinfaPersistedState
  readonly scrollId: string | null
  readonly activeSectId?: string | null
  readonly catalogById?: ReadonlyMap<string, XinfaScrollDef>
}): { readonly ok: boolean; readonly reason?: string } {
  if (input.scrollId === null) {
    input.state.xinfaDeck.mainScrollId = null
    return { ok: true }
  }
  const catalog = input.catalogById ?? XINFA_SCROLLS_BY_ID
  const def = catalog.get(input.scrollId)
  if (!def) return { ok: false, reason: 'unknown_scroll' }
  if (def.manualCategory === 'martial_skill') return { ok: false, reason: 'martial_skill_cannot_equip_in_deck' }
  if (!input.state.ownedScrollIds.includes(input.scrollId)) return { ok: false, reason: 'scroll_not_owned' }
  if (!isScrollRootUnlocked(input.state, def)) {
    return { ok: false, reason: 'scroll_not_learned' }
  }
  const prevMainId = input.state.xinfaDeck.mainScrollId
  const subIdx = input.state.xinfaDeck.subScrollIds.indexOf(input.scrollId)
  if (subIdx >= 0) {
    if (prevMainId && prevMainId !== input.scrollId) {
      input.state.xinfaDeck.subScrollIds[subIdx] = prevMainId
    } else {
      input.state.xinfaDeck.subScrollIds.splice(subIdx, 1)
    }
  }
  input.state.xinfaDeck.mainScrollId = input.scrollId
  return { ok: true }
}

function isValidSubSlotIndex(slotIndex: unknown, maxSubs: number): slotIndex is number {
  return typeof slotIndex === 'number' && Number.isInteger(slotIndex) && slotIndex >= 0 && slotIndex < maxSubs
}

function swapMainScrollIntoSub(
  state: XinfaPersistedState,
  scrollId: string,
  maxSubs: number,
  slotIndex: number | undefined,
): { readonly ok: boolean; readonly reason?: string } {
  const subs = state.xinfaDeck.subScrollIds
  if (subs.length > maxSubs) {
    subs.length = maxSubs
  }
  if (slotIndex !== undefined) {
    if (slotIndex < subs.length) {
      state.xinfaDeck.mainScrollId = subs[slotIndex]!
      subs[slotIndex] = scrollId
      return { ok: true }
    }
    state.xinfaDeck.mainScrollId = null
    subs.push(scrollId)
    return { ok: true }
  }
  if (subs.length < maxSubs) {
    state.xinfaDeck.mainScrollId = null
    subs.push(scrollId)
    return { ok: true }
  }
  if (subs.length > 0) {
    state.xinfaDeck.mainScrollId = subs[0]!
    subs[0] = scrollId
    return { ok: true }
  }
  return { ok: false, reason: 'sub_scroll_slots_full' }
}

function handleExistingSubScrollEquip(
  subs: string[],
  scrollId: string,
  existingIdx: number,
  slotIndex: number | undefined,
): { readonly ok: boolean; readonly reason?: string } {
  if (slotIndex === undefined || slotIndex === existingIdx || slotIndex >= subs.length) {
    return { ok: false, reason: 'scroll_already_in_sub_slot' }
  }
  const displaced = subs[slotIndex]!
  subs[slotIndex] = scrollId
  subs[existingIdx] = displaced
  return { ok: true }
}

export function equipSubScroll(input: {
  readonly state: XinfaPersistedState
  readonly scrollId: string
  readonly selfCultivatedNeiLi?: number
  readonly slotIndex?: number
  readonly activeSectId?: string | null
  readonly catalogById?: ReadonlyMap<string, XinfaScrollDef>
}): { readonly ok: boolean; readonly reason?: string } {
  const catalog = input.catalogById ?? XINFA_SCROLLS_BY_ID
  const def = catalog.get(input.scrollId)
  if (!def) return { ok: false, reason: 'unknown_scroll' }
  if (def.manualCategory === 'martial_skill') return { ok: false, reason: 'martial_skill_cannot_equip_in_deck' }
  if (!input.state.ownedScrollIds.includes(input.scrollId)) return { ok: false, reason: 'scroll_not_owned' }
  if (!isScrollRootUnlocked(input.state, def)) return { ok: false, reason: 'scroll_not_learned' }

  const maxSubs = getMaxSubScrollSlots(input.selfCultivatedNeiLi ?? 0)
  if (input.slotIndex !== undefined && !isValidSubSlotIndex(input.slotIndex, maxSubs)) {
    return { ok: false, reason: 'invalid_sub_slot_index' }
  }
  const subs = input.state.xinfaDeck.subScrollIds
  const existingIdx = subs.indexOf(input.scrollId)
  if (existingIdx >= 0) return handleExistingSubScrollEquip(subs, input.scrollId, existingIdx, input.slotIndex)
  if (input.state.xinfaDeck.mainScrollId === input.scrollId) {
    return swapMainScrollIntoSub(input.state, input.scrollId, maxSubs, input.slotIndex)
  }
  if (input.slotIndex !== undefined && input.slotIndex < subs.length) {
    subs[input.slotIndex] = input.scrollId
    return { ok: true }
  }
  if (subs.length >= maxSubs) return { ok: false, reason: 'sub_scroll_slots_full' }
  subs.push(input.scrollId)
  return { ok: true }
}

export function unequipSubScroll(state: XinfaPersistedState, scrollId: string): { readonly ok: boolean; readonly reason?: string } {
  const idx = state.xinfaDeck.subScrollIds.indexOf(scrollId)
  if (idx < 0) return { ok: false, reason: 'scroll_not_in_sub_slot' }
  state.xinfaDeck.subScrollIds.splice(idx, 1)
  return { ok: true }
}

export function resolveGuantongForCast(
  mainScrollId: string | null,
  spellGroupOrIds: string | readonly string[],
  catalog: readonly GuantongRuleDef[] = GUANTONG_CATALOG_V3,
): readonly GuantongRuleDef[] {
  if (!mainScrollId) return []
  const groupSet = Array.isArray(spellGroupOrIds) ? new Set(spellGroupOrIds) : new Set([spellGroupOrIds])
  const matched = catalog.filter((rule) => rule.mainScrollId === mainScrollId && groupSet.has(rule.spellGroupId))
  if (matched.length <= 1) return matched
  const seen = new Set<string>()
  return matched.filter((rule) => {
    const key = `${rule.mainScrollId}:${rule.injectedEffectIds.join(',')}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function resolveActiveAoyiCombos(
  equippedScrollIds: readonly string[],
  learnedSkillIds: readonly string[],
  catalog: readonly AoyiComboDef[],
): readonly AoyiComboDef[] {
  const deckSet = new Set(equippedScrollIds)
  const skillSet = new Set(learnedSkillIds)
  return catalog.filter(
    (combo) =>
      combo.requiredScrollIds.every((id) => deckSet.has(id)) &&
      (!combo.requiredLearnedSkillId || skillSet.has(combo.requiredLearnedSkillId)),
  )
}

function extractPassiveAssemblerTags(specialEffectTags: readonly string[] | undefined): string[] {
  if (!specialEffectTags || specialEffectTags.length === 0) return []
  const tags: string[] = []
  if (specialEffectTags.includes('EXCHANGE_PIANXIANG')) tags.push('EXCHANGE_PIANXIANG')
  if (
    specialEffectTags.includes('debuff_immune') ||
    specialEffectTags.includes('DEBUFF_IMMUNE') ||
    specialEffectTags.includes('debuff_immune_all')
  ) {
    tags.push('DEBUFF_IMMUNE')
  }
  if (specialEffectTags.includes('cold_poison_slow_immune')) tags.push('COLD_POISON_SLOW_IMMUNE')
  if (specialEffectTags.includes('attack_speed_cap_200')) tags.push('ATTACK_SPEED_CAP_200')
  if (specialEffectTags.includes('bach_thu_thai_huyen')) tags.push('BACH_THU_THAI_HUYEN')
  if (specialEffectTags.includes('multihit_icd_half')) tags.push('MULTIHIT_ICD_HALF')
  if (specialEffectTags.includes('CRIT_SOURCE_HEAVY_1_8X')) tags.push('CRIT_SOURCE_HEAVY_1_8X')
  return tags
}

function pushAutoPassiveContribution(input: {
  readonly passiveId: string
  readonly isMainSlot: boolean
  readonly affiliation: string | null
  readonly passivesMap: ReadonlyMap<string, SharedPassiveModifierDef>
  readonly autoActiveSet: Set<string>
  readonly outContributions: StatContribution[]
}): boolean {
  const pDef = input.passivesMap.get(input.passiveId)
  if (!pDef) return false
  if (pDef.autoActivateOnEquip === false) return false
  if (pDef.mainOnly && !input.isMainSlot) return false
  if (input.autoActiveSet.has(pDef.passiveId)) return false
  input.autoActiveSet.add(pDef.passiveId)
  const tags = extractPassiveAssemblerTags(pDef.specialEffectTags)
  input.outContributions.push({
    sourceId: `xinfa_auto_passive_${pDef.passiveId}`,
    layer: 5,
    ...(pDef.flatStats ? { flatStats: pDef.flatStats } : {}),
    ...(pDef.pctStats ? { pctStats: pDef.pctStats } : {}),
    ...(pDef.pianXiang ? { pianXiang: pDef.pianXiang } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  })
  return tags.includes('EXCHANGE_PIANXIANG')
}

function accumulateScaledNumericRecord(
  target: Record<string, number>,
  source: Readonly<Record<string, number | undefined>> | undefined,
  scale: number,
): boolean {
  if (!source) return false
  let added = false
  for (const [k, v] of Object.entries(source)) {
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
      target[k] = Number(((target[k] ?? 0) + v * scale).toFixed(4))
      added = true
    }
  }
  return added
}

function applySingleEquippedNodeStats(input: {
  readonly node: XinfaScrollDef['nodes'][number]
  readonly scale: number
  readonly isMainSlot: boolean
  readonly affiliation: string | null
  readonly passivesMap: ReadonlyMap<string, SharedPassiveModifierDef>
  readonly autoActiveSet: Set<string>
  readonly outContributions: StatContribution[]
  readonly acc: { flatStats: Record<string, number>; pctStats: Record<string, number>; pianXiang: PianxiangRecord; hasNodeStats: boolean; grantsExchangePianxiang: boolean }
}): void {
  const { node, scale, acc } = input
  if (accumulateScaledNumericRecord(acc.flatStats, node.flatStats, scale)) acc.hasNodeStats = true
  if (accumulateScaledNumericRecord(acc.pctStats, node.pctStats, scale)) acc.hasNodeStats = true
  if (node.pianXiangBonus) {
    acc.pianXiang = addPianxiang(acc.pianXiang, node.pianXiangBonus, scale)
    acc.hasNodeStats = true
  }
  if (node.unlocksPassiveId) {
    const passiveGrantsEx = pushAutoPassiveContribution({
      passiveId: node.unlocksPassiveId,
      isMainSlot: input.isMainSlot,
      affiliation: input.affiliation,
      passivesMap: input.passivesMap,
      autoActiveSet: input.autoActiveSet,
      outContributions: input.outContributions,
    })
    if (passiveGrantsEx) acc.grantsExchangePianxiang = true
  }
}

function collectEquippedScrollNodeContributions(input: {
  readonly state: XinfaPersistedState
  readonly scroll: XinfaScrollDef
  readonly weight: number
  readonly isMainSlot: boolean
  readonly affiliation: string | null
  readonly passivesMap: ReadonlyMap<string, SharedPassiveModifierDef>
  readonly autoActiveSet: Set<string>
  readonly outContributions: StatContribution[]
}): { readonly grantsExchangePianxiang: boolean } {
  const graph = input.state.scrollGraphsById[input.scroll.scrollId]
  const acc = {
    flatStats: {} as Record<string, number>,
    pctStats: {} as Record<string, number>,
    pianXiang: createZeroPianxiang(),
    hasNodeStats: false,
    grantsExchangePianxiang: Boolean(input.isMainSlot && input.scroll.enablesExchangePianxiang),
  }
  for (const node of input.scroll.nodes) {
    const level = getNodeLevel(graph, node.nodeId)
    if (level < 1) continue
    applySingleEquippedNodeStats({
      node,
      scale: computeXinfaNodeLevelMultiplier(level) * input.weight,
      isMainSlot: input.isMainSlot,
      affiliation: input.affiliation,
      passivesMap: input.passivesMap,
      autoActiveSet: input.autoActiveSet,
      outContributions: input.outContributions,
      acc,
    })
  }
  if (acc.hasNodeStats || acc.grantsExchangePianxiang) {
    input.outContributions.push({
      sourceId: `xinfa_${input.isMainSlot ? 'main' : 'sub'}_${input.scroll.scrollId}`,
      layer: 5,
      ...(Object.keys(acc.flatStats).length > 0 ? { flatStats: acc.flatStats } : {}),
      ...(Object.keys(acc.pctStats).length > 0 ? { pctStats: acc.pctStats } : {}),
      pianXiang: acc.pianXiang,
      tags: acc.grantsExchangePianxiang ? ['EXCHANGE_PIANXIANG'] : [],
    })
  }
  return { grantsExchangePianxiang: acc.grantsExchangePianxiang }
}

function resolveUsableEquippedScroll(
  state: XinfaPersistedState,
  scrollId: string | null,
  catalog: ReadonlyMap<string, XinfaScrollDef>,
): XinfaScrollDef | null {
  if (!scrollId || !state.ownedScrollIds.includes(scrollId)) return null
  const def = catalog.get(scrollId)
  if (!def || def.manualCategory === 'martial_skill') return null
  if (!isScrollRootUnlocked(state, def)) return null
  return def
}

function buildSingleMartialManualContribution(
  scrollId: string,
  def: XinfaScrollDef,
  graph: ScrollGraphProgress,
): StatContribution | null {
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  let hasStats = false
  for (const node of def.nodes) {
    const lv = getNodeLevel(graph, node.nodeId)
    if (lv < 1) continue
    const scale = computeXinfaNodeLevelMultiplier(lv)
    if (accumulateScaledNumericRecord(flatStats, node.flatStats, scale)) hasStats = true
    if (accumulateScaledNumericRecord(pctStats, node.pctStats, scale)) hasStats = true
  }
  if (!hasStats) return null
  return {
    sourceId: `martial_manual_${scrollId}`,
    layer: 5,
    ...(Object.keys(flatStats).length > 0 ? { flatStats } : {}),
    ...(Object.keys(pctStats).length > 0 ? { pctStats } : {}),
  }
}

function appendMartialManualPermanentContributions(
  state: XinfaPersistedState,
  catalog: ReadonlyMap<string, XinfaScrollDef>,
  contributions: StatContribution[],
): void {
  const seen = new Set<string>()
  for (const scrollId of state.ownedScrollIds) {
    if (seen.has(scrollId)) continue
    seen.add(scrollId)
    const def = catalog.get(scrollId)
    const graph = state.scrollGraphsById[scrollId]
    if (!def || def.manualCategory !== 'martial_skill' || !graph) continue
    const contrib = buildSingleMartialManualContribution(scrollId, def, graph)
    if (contrib) contributions.push(contrib)
  }
}

function appendAoyiContributions(combos: readonly AoyiComboDef[], contributions: StatContribution[]): void {
  for (const aoyi of combos) {
    contributions.push({
      sourceId: `aoyi_${aoyi.aoyiId}`,
      layer: 5,
      ...(aoyi.bonusFlatStats ? { flatStats: aoyi.bonusFlatStats } : {}),
      ...(aoyi.bonusPctStats ? { pctStats: aoyi.bonusPctStats } : {}),
      ...(aoyi.bonusPianxiang ? { pianXiang: aoyi.bonusPianxiang } : {}),
      tags: aoyi.grantsImmunityToDebuffs ? ['DEBUFF_IMMUNE'] : [],
    })
  }
}

export function resolveXinfaDeckEffects(input: {
  readonly state: XinfaPersistedState
  readonly selfCultivatedNeiLi?: number
  readonly activeSectId?: string | null
  readonly catalogById?: ReadonlyMap<string, XinfaScrollDef>
  readonly aoyiCatalog?: readonly AoyiComboDef[]
  readonly sharedPassivesMap?: ReadonlyMap<string, SharedPassiveModifierDef>
}): ResolvedXinfaDeckEffects {
  const catalog = input.catalogById ?? XINFA_SCROLLS_BY_ID
  const passivesMap = input.sharedPassivesMap ?? SHARED_PASSIVES_BY_ID_V3
  const maxSubScrollSlots = getMaxSubScrollSlots(input.selfCultivatedNeiLi ?? 0)
  const subScrollWeight = BASE_SUB_SCROLL_WEIGHT
  const affiliation = input.activeSectId ?? null

  // Weighted Chu Thien/sec summed across all learned Heart Methods (Main 100%, Sub 33.3%, Learned unequipped 10%).
  const totalChuThienPerSec = computeTotalPermanentChuThienPerSec(input.state, catalog, maxSubScrollSlots)

  const contributions: StatContribution[] = []
  const autoActiveSet = new Set<string>()
  const equippedScrollIds: string[] = []
  let exchangePianxiangEnabled = false

  const mainDef = resolveUsableEquippedScroll(input.state, input.state.xinfaDeck.mainScrollId, catalog)
  if (mainDef) {
    equippedScrollIds.push(mainDef.scrollId)
    const res = collectEquippedScrollNodeContributions({
      state: input.state,
      scroll: mainDef,
      weight: 1.0,
      isMainSlot: true,
      affiliation,
      passivesMap,
      autoActiveSet,
      outContributions: contributions,
    })
    if (res.grantsExchangePianxiang) exchangePianxiangEnabled = true
  }

  const usableSubs: string[] = []
  const usableSubDefs: XinfaScrollDef[] = []
  for (const subId of input.state.xinfaDeck.subScrollIds.slice(0, maxSubScrollSlots)) {
    const subDef = resolveUsableEquippedScroll(input.state, subId, catalog)
    if (!subDef) continue
    usableSubs.push(subId)
    usableSubDefs.push(subDef)
    equippedScrollIds.push(subDef.scrollId)
    const perScrollSubWeight = resolveSubScrollWeightForTier(subDef.tier)
    const res = collectEquippedScrollNodeContributions({
      state: input.state,
      scroll: subDef,
      weight: perScrollSubWeight,
      isMainSlot: false,
      affiliation,
      passivesMap,
      autoActiveSet,
      outContributions: contributions,
    })
    if (res.grantsExchangePianxiang) exchangePianxiangEnabled = true
  }

  const effectiveSubWeight = usableSubDefs.some((d) => d.tier >= 3)
    ? XINFA_CHU_THIEN_WEIGHT_SUB_HIGH_TIER
    : subScrollWeight
  const effectiveStaminaSpec = buildEffectiveXinfaStaminaSpec(mainDef, usableSubDefs)
  contributions.push({
    sourceId: 'xinfa_battle_stamina',
    layer: 1,
    flatStats: {
      battleStaminaMaxBonus: effectiveStaminaSpec.maxBattleStamina - BASE_MAX_BATTLE_STAMINA,
      battleStaminaRegenBonus: Number((effectiveStaminaSpec.regenPerSec - BASE_BATTLE_STAMINA_REGEN_PER_SEC).toFixed(4)),
      autoAttackStaminaCostDelta: effectiveStaminaSpec.autoAttackCost - DEFAULT_AUTO_ATTACK_STAMINA_COST,
      parryStaminaCostDelta: (effectiveStaminaSpec.parryCost ?? DEFAULT_PARRY_STAMINA_COST) - DEFAULT_PARRY_STAMINA_COST,
    },
  })

  appendMartialManualPermanentContributions(input.state, catalog, contributions)

  const activeAoyiCombos = resolveActiveAoyiCombos(
    equippedScrollIds,
    input.state.learnedSkillIds,
    input.aoyiCatalog ?? AOYI_CATALOG_V3,
  )
  appendAoyiContributions(activeAoyiCombos, contributions)

  return {
    mainScrollId: mainDef?.scrollId ?? null,
    mainScrollPrimaryPianxiang: mainDef?.primaryPianxiang ?? null,
    subScrollIds: usableSubs,
    maxSubScrollSlots,
    subScrollWeight: effectiveSubWeight,
    missingMainScrollWarning: mainDef === null,
    effectiveStaminaSpec,
    activeAoyiCombos,
    autoActivePassiveIds: [...autoActiveSet],
    exchangePianxiangEnabled,
    totalChuThienPerSec,
    chuThienInsightPerSec: mainDef ? totalChuThienPerSec : 0,
    contributions,
  }
}
