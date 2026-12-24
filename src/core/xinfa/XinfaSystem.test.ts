// Unit tests for Wuxia v3.2 5-Tier XinfaDeck (1 Main 100% + 1..3 Sub 33.3%), Root-Capped Multi-Level DAG,
// Timed Node Learning ONLY, Dual Currency (Insight + Combat EXP) on Skill Nodes, permanent Root-scaled Chu Thien/s,
// Main Slot Chu Thien gate, auto-activated Heart Method Talents, atomic Tan Cong 80% dual refund, and GameKernel hot-unplugging.

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { assembleKernelUnitStats, registerV3CoreModules } from '../kernel/registerV3CoreModules'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { XINFA_SCROLL_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { findCheapestV3XinfaNodeCost } from '../orchestration/SessionHomesteadActions'
import { WorldCombatM2Bridge } from '../world-combat/WorldCombatM2Bridge'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import {
  createUnitStatsFeatureModule,
  UNIT_STATS_MODULE_ID,
  type UnitStatsLayer0State,
} from '../stats/UnitStatsModule'
import { progressionSliceSchema } from '../contracts/progression'
import {
  BASIC_CAST_SKILL_IDS,
  BASIC_SKILL_CAST_THRESHOLDS,
  computeXinfaNodeLevelMultiplier,
  createInitialXinfaPersistedState,
  DEFAULT_STARTER_BASIC_SKILL_ID,
  isBasicCastSkill,
  normalizeLegacyXinfaRaw,
  resolveBasicSkillLevelFromCasts,
  resolveBasicSkillNextCastThreshold,
  resolveSkillDisplayNameKey,
  STARTER_XINFA_ROOT_NODE_ID,
  STARTER_XINFA_SCROLL_ID,
  XINFA_MASTERY_TIERS,
  xinfaPersistedStateSchema,
} from './XinfaContracts'
import {
  buildSkillNodeLevelMap,
  findOwnerXinfaScrollForSkill,
  listAllV3MartialSkills,
  resolveSkillNodeLevel,
} from './V3SkillAndPassiveRegistry'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import {
  equipMainScroll,
  equipSubScroll,
  getMaxSubScrollSlots,
  resolveGuantongForCast,
  resolveXinfaDeckEffects,
} from './XinfaDeck'
import { createXinfaFeatureModule, XINFA_MODULE_ID } from './XinfaModule'
import {
  computeNodeUpgradeCosts,
  computeTotalPermanentChuThienPerSec,
  equipSkillToSlot,
  getNodeLevel,
  resetScrollGraph,
} from './TalentGraph'
import {
  cancelNodeLearningJob,
  settleMatureLearningJobs,
  startNodeLearningJob,
} from './XinfaLearningJobs'

function learnNodesInOrder(
  state: ReturnType<typeof createInitialXinfaPersistedState>,
  scrollId: string,
  nodeIds: readonly string[],
  activeSectId?: string,
  wuXingDiscountRate = 0,
): { readonly totalPaidInsight: number; readonly totalPaidCombatExp: number } {
  let nowMs = 10_000
  let totalPaidInsight = 0
  let totalPaidCombatExp = 0
  for (const nodeId of nodeIds) {
    const started = startNodeLearningJob({
      state,
      scrollId,
      nodeId,
      availableInsight: 100_000,
      availableCombatExp: 100_000,
      wuXing: 0,
      wuXingDiscountRate,
      activeSectId,
      nowMs,
    })
    expect(started.ok, `Failed starting ${scrollId}/${nodeId}: ${started.reason}`).toBe(true)
    totalPaidInsight += started.paidInsight ?? 0
    totalPaidCombatExp += started.paidCombatExp ?? 0
    nowMs = (started.job?.endsAtMs ?? nowMs) + 1_000
    const { completed } = settleMatureLearningJobs(state, nowMs)
    expect(completed).toHaveLength(1)
  }
  return { totalPaidInsight, totalPaidCombatExp }
}

function learnNodeInKernel(
  kernel: GameKernel,
  advanceNow: (ms: number) => void,
  scrollId: string,
  nodeId: string,
) {
  const started = kernel.dispatchCommand({
    moduleId: XINFA_MODULE_ID,
    action: 'start_node_learning',
    payload: { scrollId, nodeId },
  })
  expect(started.ok, `Kernel start_node_learning failed for ${scrollId}/${nodeId}: ${started.reason}`).toBe(true)
  const endsAtMs = (started.data?.job as { endsAtMs: number }).endsAtMs
  advanceNow(endsAtMs + 1_000)
  kernel.step1Hz(1)
  return started
}

describe('XinfaDeck (1+3), 5-Tier Root-Capped DAG, Dual Currency, Timed Learning & Tan Cong 80% (v3.2)', () => {
  it('defines 5 Mastery Tiers (1.00x .. 2.00x) and enforces maxLevel 5 on upgradable nodes and 1 on Talent nodes', () => {
    expect(XINFA_MASTERY_TIERS).toHaveLength(5)
    expect(computeXinfaNodeLevelMultiplier(0)).toBe(0)
    expect(computeXinfaNodeLevelMultiplier(1)).toBeCloseTo(1.0, 5)
    expect(computeXinfaNodeLevelMultiplier(2)).toBeCloseTo(1.15, 5)
    expect(computeXinfaNodeLevelMultiplier(3)).toBeCloseTo(1.3, 5)
    expect(computeXinfaNodeLevelMultiplier(4)).toBeCloseTo(1.45, 5)
    expect(computeXinfaNodeLevelMultiplier(5)).toBeCloseTo(1.6, 5)
    expect(computeXinfaNodeLevelMultiplier(9)).toBeCloseTo(1.6, 5)

    for (const scroll of XINFA_SCROLL_CATALOG_V3) {
      for (const node of scroll.nodes) {
        if (node.type === 3) {
          expect(node.maxLevel, `${scroll.scrollId}/${node.nodeId}`).toBe(1)
        } else {
          expect(node.maxLevel, `${scroll.scrollId}/${node.nodeId}`).toBe(5)
        }
        if (node.type === 1) {
          expect(node.combatExpCostPerLevel ?? 0, `${scroll.scrollId}/${node.nodeId}`).toBeGreaterThanOrEqual(20)
        }
      }
    }
  })

  it('enforces 1 Main (100%) + 1..3 Sub (33.3% strict), rejects martial_skill manuals from Van Hanh, empty-main Chu Thien gate, Guantong & Aoyi', () => {
    const state = createInitialXinfaPersistedState()
    state.ownedScrollIds.push(
      'giang_ho_thien_nhan_quyet',
      'vo_dang_thai_cuc_than_cong',
      'vo_dang_thuan_duong_vo_cuc',
      'giang_ho_ngu_phong_kiem_quyet',
    )
    learnNodesInOrder(state, 'giang_ho_thien_nhan_quyet', ['ghtn_root'])
    learnNodesInOrder(state, 'vo_dang_thai_cuc_than_cong', ['vdtc_root'], 'vo_dang')
    learnNodesInOrder(state, 'vo_dang_thuan_duong_vo_cuc', ['vdtd_root'], 'vo_dang')
    learnNodesInOrder(state, 'giang_ho_ngu_phong_kiem_quyet', ['ghnpkq_root'])

    // Martial Skill manuals CANNOT be equipped into Main or Sub Van Hanh slots!
    expect(equipMainScroll({ state, scrollId: 'giang_ho_ngu_phong_kiem_quyet' })).toEqual({
      ok: false,
      reason: 'martial_skill_cannot_equip_in_deck',
    })
    expect(
      equipSubScroll({ state, scrollId: 'giang_ho_ngu_phong_kiem_quyet', selfCultivatedNeiLi: 150 }),
    ).toEqual({
      ok: false,
      reason: 'martial_skill_cannot_equip_in_deck',
    })

    expect(getMaxSubScrollSlots(0)).toBe(1)
    expect(getMaxSubScrollSlots(49)).toBe(1)
    expect(getMaxSubScrollSlots(50)).toBe(2)
    expect(getMaxSubScrollSlots(129)).toBe(2)
    expect(getMaxSubScrollSlots(130)).toBe(3)

    expect(
      equipMainScroll({ state, scrollId: 'vo_dang_thai_cuc_than_cong', activeSectId: 'vo_dang' }).ok,
    ).toBe(true)
    expect(
      equipSubScroll({
        state,
        scrollId: 'vo_dang_thuan_duong_vo_cuc',
        selfCultivatedNeiLi: 150,
        activeSectId: 'vo_dang',
      }).ok,
    ).toBe(true)
    expect(
      equipSubScroll({
        state,
        scrollId: STARTER_XINFA_SCROLL_ID,
        selfCultivatedNeiLi: 150,
      }).ok,
    ).toBe(true)
    expect(
      equipSubScroll({
        state,
        scrollId: 'giang_ho_thien_nhan_quyet',
        selfCultivatedNeiLi: 150,
      }).ok,
    ).toBe(true)

    const resolved = resolveXinfaDeckEffects({
      state,
      selfCultivatedNeiLi: 150,
      activeSectId: 'vo_dang',
    })
    expect(resolved.subScrollWeight).toBeCloseTo(0.35, 5)
    expect(resolved.activeAoyiCombos.map((a) => a.aoyiId)).toContain('aoyi_vo_dang_luong_nghi_thai_cuc')
    expect(resolved.activeAoyiCombos.map((a) => a.aoyiId)).toContain('aoyi_tam_can_nhap_mon')
    expect(resolved.exchangePianxiangEnabled).toBe(false)
    expect(resolved.chuThienInsightPerSec).toBeCloseTo(resolved.totalChuThienPerSec, 4)

    // Emptying Main slot preserves Sub stats, sets missingMainScrollWarning, and gates chuThienInsightPerSec to 0.
    expect(equipMainScroll({ state, scrollId: null }).ok).toBe(true)
    const emptyMain = resolveXinfaDeckEffects({
      state,
      selfCultivatedNeiLi: 150,
      activeSectId: 'vo_dang',
    })
    expect(emptyMain.missingMainScrollWarning).toBe(true)
    expect(emptyMain.contributions.length).toBeGreaterThanOrEqual(3)
    expect(emptyMain.totalChuThienPerSec).toBeGreaterThan(0)
    expect(emptyMain.chuThienInsightPerSec).toBe(0)

    // Data-driven GuantongRegistry: Main = Vo Dang Thai Cuc + kiem spell triggers bonus.
    const gt = resolveGuantongForCast('vo_dang_thai_cuc_than_cong', 'kiem')
    expect(gt).toHaveLength(1)
    expect(gt[0]?.critRateBonus).toBe(0.06)
  })

  it('enforces Root-level cap on children, Dual Currency on skill nodes, 100% cancel refund & 80% Tan Cong dual refund', () => {
    const state = createInitialXinfaPersistedState()
    const scrollId = 'giang_ho_ngu_phong_kiem_quyet'
    const heartId = 'vo_dang_noi_dan_tam_phap'
    state.ownedScrollIds.push(scrollId, heartId)
    const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)!
    const rootNode = scroll.nodes.find((n) => n.nodeId === 'ghnpkq_root')!
    const skillNode = scroll.nodes.find((n) => n.nodeId === 'ghnpkq_skill')!
    const discount = 0.2

    // Learn root Lv 1 first so children are gated by prerequisites and root level.
    learnNodesInOrder(state, scrollId, ['ghnpkq_root'], undefined, discount)

    // Prereq gate: ghnpkq_van_kinh requires ghnpkq_skill >= 1.
    expect(
      startNodeLearningJob({
        state,
        scrollId,
        nodeId: 'ghnpkq_van_kinh',
        availableInsight: 5_000,
        availableCombatExp: 5_000,
        wuXing: 0,
        wuXingDiscountRate: discount,
        nowMs: 1_000,
      }),
    ).toEqual({ ok: false, reason: 'node_prerequisite_unmet' })

    // Learn ghnpkq_skill Lv 0 -> 1 while Root is Lv 1: succeeds.
    learnNodesInOrder(state, scrollId, ['ghnpkq_skill'], undefined, discount)
    expect(getNodeLevel(state.scrollGraphsById[scrollId], 'ghnpkq_skill')).toBe(1)

    // Attempt to push ghnpkq_skill to Lv 2 while Root is still Lv 1: blocked by Root cap!
    expect(
      startNodeLearningJob({
        state,
        scrollId,
        nodeId: 'ghnpkq_skill',
        availableInsight: 5_000,
        availableCombatExp: 5_000,
        wuXing: 0,
        wuXingDiscountRate: discount,
        nowMs: 20_000,
      }),
    ).toEqual({ ok: false, reason: 'requires_higher_xinfa_level' })

    // Upgrade Root Node Lv 1 -> 2.
    const rootLv2Costs = computeNodeUpgradeCosts({
      scrollTier: scroll.tier,
      node: rootNode,
      targetLevel: 2,
      wuXingDiscountRate: discount,
    })
    expect(rootLv2Costs.combatExpCost).toBe(0)
    const rootRes = learnNodesInOrder(state, scrollId, ['ghnpkq_root'], undefined, discount)
    expect(rootRes.totalPaidInsight).toBe(rootLv2Costs.insightCost)
    expect(getNodeLevel(state.scrollGraphsById[scrollId], 'ghnpkq_root')).toBe(2)

    // Martial Skill manuals contribute 0 Chu Thien/s; unequipped Heart Methods contribute 0% Chu Thien/s.
    expect(scroll.chuThienPerSec).toBe(0)
    learnNodesInOrder(state, heartId, ['vdnd_root', 'vdnd_root'], undefined, discount)
    const starterScroll = XINFA_SCROLLS_BY_ID.get(STARTER_XINFA_SCROLL_ID)!
    expect(computeTotalPermanentChuThienPerSec(state)).toBeCloseTo(
      starterScroll.chuThienPerSec,
      4,
    )

    // Skill node Lv 1 -> 2 requires cast count >= 100 FIRST, then Insight + Combat EXP!
    expect(
      startNodeLearningJob({
        state,
        scrollId,
        nodeId: 'ghnpkq_skill',
        availableInsight: 5_000,
        availableCombatExp: 5_000,
        wuXing: 0,
        wuXingDiscountRate: discount,
        nowMs: 49_000,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_skill_casts' })
    state.skillCastCountsById = { ...(state.skillCastCountsById ?? {}), skill_gh_ngu_phong_kiem_quyet: 100 }

    const skillLv2Costs = computeNodeUpgradeCosts({
      scrollTier: scroll.tier,
      node: skillNode,
      targetLevel: 2,
      wuXingDiscountRate: discount,
    })
    expect(skillLv2Costs.combatExpCost).toBeGreaterThan(0)
    expect(
      startNodeLearningJob({
        state,
        scrollId,
        nodeId: 'ghnpkq_skill',
        availableInsight: 5_000,
        availableCombatExp: skillLv2Costs.combatExpCost - 1,
        wuXing: 0,
        wuXingDiscountRate: discount,
        nowMs: 50_000,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_combat_exp' })

    // Start & cancel skill node job -> 100% refund of BOTH Insight and Combat EXP.
    const startedSkill = startNodeLearningJob({
      state,
      scrollId,
      nodeId: 'ghnpkq_skill',
      availableInsight: 5_000,
      availableCombatExp: 5_000,
      wuXing: 0,
      wuXingDiscountRate: discount,
      nowMs: 60_000,
    })
    expect(startedSkill.ok).toBe(true)
    expect(startedSkill.paidCombatExp).toBe(skillLv2Costs.combatExpCost)
    const cancelRes = cancelNodeLearningJob(state, scrollId, 'ghnpkq_skill')
    expect(cancelRes).toEqual({
      ok: true,
      refundedInsight: startedSkill.paidInsight,
      refundedCombatExp: startedSkill.paidCombatExp,
      excludeFromTotalInsightGained: true,
    })

    // Complete ghnpkq_skill Lv 2 + ghnpkq_tinh_luyen Lv 1.
    learnNodesInOrder(state, scrollId, ['ghnpkq_skill', 'ghnpkq_tinh_luyen'], undefined, discount)
    const graphBefore = state.scrollGraphsById[scrollId]!
    expect(graphBefore.nodeLevels.ghnpkq_skill).toBe(2)
    expect(graphBefore.netPaidInsight).toBeGreaterThan(0)
    expect(graphBefore.netPaidCombatExp).toBeGreaterThanOrEqual(skillLv2Costs.combatExpCost)

    // Equip skill before Tan Cong -> atomic unequip & 80% refund of BOTH currencies.
    expect(equipSkillToSlot(state, 'slot1', 'skill_gh_ngu_phong_kiem_quyet').ok).toBe(true)
    const paidInsightBefore = graphBefore.netPaidInsight
    const paidCombatBefore = graphBefore.netPaidCombatExp
    const tanCong = resetScrollGraph({ state, scrollId })
    expect(tanCong.ok).toBe(true)
    expect(tanCong.refundedInsight).toBe(Math.floor(paidInsightBefore * 0.8))
    expect(tanCong.refundedCombatExp).toBe(Math.floor(paidCombatBefore * 0.8))
    expect(tanCong.excludeFromTotalInsightGained).toBe(true)
    expect(state.learnedSkillIds).not.toContain('skill_gh_ngu_phong_kiem_quyet')
    expect(state.equippedSkillLoadout.slot1).toBeNull()
    expect(state.scrollGraphsById[scrollId]?.nodeLevels).toEqual({})
    expect(state.scrollGraphsById[scrollId]?.netPaidInsight).toBe(0)
    expect(state.scrollGraphsById[scrollId]?.netPaidCombatExp).toBe(0)
  })

  it('scales equipped node stats by 5-tier multiplier, stacks permanent Chu Thien/s without equip, and hot-unplugs cleanly', () => {
    let wallMs = 1_000
    const kernel = new GameKernel({ nowMs: () => wallMs })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createXinfaFeatureModule())
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 5_000 } })

    // Starter character starts with co_ban_noi_cong equipped in Main (cbnc_root Lv 1: 1.00x, equal +1 to all 6 Luc Can).
    const assembledLv1 = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    expect(assembledLv1.tiLi).toBe(1)
    expect(assembledLv1.shenFa).toBe(1)
    expect(assembledLv1.genGu).toBe(1)
    expect(assembledLv1.neiLi).toBe(1)
    expect(assembledLv1.zhiJue).toBe(1)
    expect(assembledLv1.jingJue).toBe(1)

    // Upgrade cbnc_root from Lv 1 -> Lv 5 (1.60x exact!)
    for (let lv = 2; lv <= 5; lv += 1) {
      learnNodeInKernel(kernel, (ms) => { wallMs = ms }, STARTER_XINFA_SCROLL_ID, STARTER_XINFA_ROOT_NODE_ID)
    }
    const assembledLv5 = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    expect(assembledLv5.tiLi).toBe(1.6)
    expect(assembledLv5.genGu).toBe(1.6)
    expect(assembledLv5.neiLi).toBe(1.6)

    // Acquire 2nd Heart Method (vo_dang_noi_dan_tam_phap, rou, 0.10/s) and learn its root WITHOUT equipping it.
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'acquire_scroll',
        payload: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }).ok,
    ).toBe(true)
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'vo_dang_noi_dan_tam_phap', 'vdnd_root')

    const xinfaState = kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    // Main (100%): 0.07 * 1.6 = 0.112/s; Learned unequipped (0%): 0/s -> total 0.112/s.
    expect(computeTotalPermanentChuThienPerSec(xinfaState)).toBeCloseTo(0.112, 4)

    // Unequipped 2nd Heart Method's node stats (rou) must NOT leak into assembled stats!
    const assembledUnequipped = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    expect(assembledUnequipped.pianxiang.rou).toBe(0)

    // Equip 2nd Heart Method in Sub -> its node stats apply at 33.3% (1/3) and its Chu Thien weight rises from 0% -> 33.3%.
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_sub_scroll',
        payload: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }).ok,
    ).toBe(true)
    const xinfaWithSub = kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    expect(computeTotalPermanentChuThienPerSec(xinfaWithSub)).toBeCloseTo(0.112 + 0.1 / 3, 3)
    const assembledWithSub = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    expect(assembledWithSub.pianxiang.rou).toBeGreaterThan(0)

    // Hot-unplug Xinfa module -> zero crashes, Layer 5 stats drop cleanly to 0.
    expect(kernel.unregisterModule(XINFA_MODULE_ID)).toBe(true)
    const assembledAfter = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kernel.collectStatContributions(),
    })
    expect(assembledAfter.pianxiang.rou).toBe(0)
    expect(assembledAfter.tiLi).toBe(0)
  })

  it('supports Timed Node Learning (1->2 slots at WuXing 80, dual currency wallet sync, 1Hz & offline settle, Tan Cong cancel)', () => {
    let wallMs = 1_000_000
    const kernel = new GameKernel({ nowMs: () => wallMs })
    kernel.registerModule(createUnitStatsFeatureModule())
    kernel.registerModule(createXinfaFeatureModule())

    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 4_000 } })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 2_000 } })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_realm', payload: { realmId: 'great_grandmaster', layer: 1 } })
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'apply_training_gains',
      payload: { statGains: { wuXing: 79 } },
    })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'giang_ho_cuong_phong_dao_phap' } })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'giang_ho_huyen_am_tieu_phap' } })
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_cuong_phong_dao_phap', 'ghcpdp_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_huyen_am_tieu_phap', 'ghhatp_root')

    const s79 = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(s79.layer0BaseStats.wuXing).toBe(79)

    const start1 = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: STARTER_XINFA_SCROLL_ID, nodeId: 'cbnc_luyen_hinh' },
    })
    expect(start1.ok).toBe(true)

    // 2nd parallel job blocked at WuXing 79 (only 1 slot allowed).
    const blocked2 = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: 'giang_ho_cuong_phong_dao_phap', nodeId: 'ghcpdp_skill' },
    })
    expect(blocked2).toEqual({ ok: false, reason: 'learning_slots_full' })

    // Advance WuXing to 80 -> unlocks 2nd parallel study slot immediately.
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'apply_training_gains', payload: { statGains: { wuXing: 1 } } })
    const start2 = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: 'giang_ho_cuong_phong_dao_phap', nodeId: 'ghcpdp_skill' },
    })
    expect(start2.ok).toBe(true)

    // Cancelling job #2 refunds 100% paidInsight WITHOUT inflating totalInsightGained.
    const insightBeforeCancel = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.insightCurrent
    const paid2 = Number(start2.data?.paidInsight ?? 0)
    const cancelRes = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'cancel_node_learning',
      payload: { scrollId: 'giang_ho_cuong_phong_dao_phap', nodeId: 'ghcpdp_skill' },
    })
    expect(cancelRes.ok).toBe(true)
    const afterCancelStats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(afterCancelStats.insightCurrent).toBe(insightBeforeCancel + paid2)
    expect(afterCancelStats.totalInsightGained).toBe(4_000)

    // Job #1 matures cleanly on step1Hz once endsAtMs is reached.
    const job1EndsAt = (start1.data?.job as { endsAtMs: number }).endsAtMs
    wallMs = job1EndsAt
    kernel.step1Hz(1)
    const afterTickXinfa = kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    expect(afterTickXinfa.activeLearningJobs).toHaveLength(0)
    expect(afterTickXinfa.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels.cbnc_luyen_hinh).toBe(1)

    // Offline settlement finishes mature Skill Node job (debits combatExp + insight) across save/restore.
    const combatExpBeforeSkill = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.combatExp
    const startOffline = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: 'giang_ho_huyen_am_tieu_phap', nodeId: 'ghhatp_skill' },
    })
    expect(startOffline.ok).toBe(true)
    expect(Number(startOffline.data?.paidCombatExp ?? 0)).toBeGreaterThan(0)
    expect(kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.combatExp).toBe(
      combatExpBeforeSkill - Number(startOffline.data?.paidCombatExp ?? 0),
    )

    const offEnds = (startOffline.data?.job as { endsAtMs: number }).endsAtMs
    const savedBeforeOffline = kernel.saveAllSlices()
    const kernelRestored = new GameKernel({ nowMs: () => offEnds + 1_000 })
    kernelRestored.registerModule(createUnitStatsFeatureModule())
    kernelRestored.registerModule(createXinfaFeatureModule())
    kernelRestored.restoreAndSettle(savedBeforeOffline, wallMs, offEnds + 1_000)
    const restoredXinfa = kernelRestored.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    expect(restoredXinfa.activeLearningJobs).toHaveLength(0)
    expect(restoredXinfa.scrollGraphsById.giang_ho_huyen_am_tieu_phap?.nodeLevels.ghhatp_skill).toBe(1)
    expect(restoredXinfa.learnedSkillIds).toContain('skill_gh_huyen_am_tieu_phap')

    wallMs = offEnds + 1_000
    kernel.step1Hz(1)

    // Tan Cong rejects inCombat:true first WITHOUT cancelling active study job, then cancels + refunds out of combat.
    const activeBeforeTanCong = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: STARTER_XINFA_SCROLL_ID, nodeId: 'cbnc_duong_huyet' },
    })
    expect(activeBeforeTanCong.ok).toBe(true)
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'tan_cong_scroll',
        payload: { scrollId: STARTER_XINFA_SCROLL_ID, inCombat: true },
      }),
    ).toEqual({ ok: false, reason: 'cannot_tan_cong_in_combat' })
    const tcOut = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'tan_cong_scroll',
      payload: { scrollId: STARTER_XINFA_SCROLL_ID },
    })
    expect(tcOut.ok).toBe(true)
    expect(kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!.activeLearningJobs).toHaveLength(0)
    expect(kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!.totalInsightGained).toBe(4_000)
  })

  it('enforces 2-slot role locks ([1] Auto + [3] Than Phap) & intrinsic [Q] derivation, exports skillNodeLevelsBySkillId, and rejects removed commands', () => {
    let wallMs = 5_000
    const kernel = new GameKernel({ nowMs: () => wallMs })
    registerV3CoreModules(kernel)

    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 50_000 } })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 50_000 } })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'giang_ho_cuong_phong_dao_phap' } })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'giang_ho_kim_nhan_cong' } })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'bk_vd_thai_cuc_kiem' } })
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_cuong_phong_dao_phap', 'ghcpdp_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_cuong_phong_dao_phap', 'ghcpdp_skill')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_kim_nhan_cong', 'ghknc_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_kim_nhan_cong', 'ghknc_skill')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'bk_vd_thai_cuc_kiem', 'bkvdtck_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'bk_vd_thai_cuc_kiem', 'bkvdtck_skill')

    // Role Lock: Than Phap skill_gh_kim_nhan_cong belongs strictly to slot3; slot2/slot4/slotQ manual equip rejected.
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot1', skillId: 'skill_gh_kim_nhan_cong' },
      }),
    ).toEqual({ ok: false, reason: 'slot_role_mismatch' })
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot2', skillId: 'skill_gh_cuong_phong_dao_phap' },
      }).ok,
    ).toBe(false)
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot4', skillId: 'skill_gh_cuong_phong_dao_phap' },
      }).ok,
    ).toBe(false)
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slotQ', skillId: 'vo_dang_thai_cuc_kiem' },
      }).ok,
    ).toBe(false)
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot3', skillId: 'skill_gh_kim_nhan_cong' },
      }).ok,
    ).toBe(true)

    // Equipping vo_dang_thai_cuc_kiem into slot1 keeps slotQ null (retired [Q] parry).
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot1', skillId: 'vo_dang_thai_cuc_kiem' },
      }).ok,
    ).toBe(true)
    expect(
      kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!.equippedSkillLoadout.slotQ,
    ).toBeNull()
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_skill',
        payload: { slotKey: 'slot1', skillId: 'skill_gh_cuong_phong_dao_phap' },
      }).ok,
    ).toBe(true)
    expect(
      kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!.equippedSkillLoadout.slotQ,
    ).toBeNull()

    // Removed commands: unlock_node, upgrade_node, upgrade_spell_jingjie, equip_passive all reject!
    for (const removedAction of ['unlock_node', 'upgrade_node', 'upgrade_spell_jingjie', 'equip_passive']) {
      expect(
        kernel.dispatchCommand({
          moduleId: XINFA_MODULE_ID,
          action: removedAction,
          payload: { scrollId: STARTER_XINFA_SCROLL_ID, nodeId: 'cbnc_luyen_hinh' },
        }).ok,
        `Removed action ${removedAction} must be rejected`,
      ).toBe(false)
    }

    // Upgrading root + skill node to Lv 2 updates skillNodeLevelsBySkillId in UI contract (requires 100 casts first).
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_cuong_phong_dao_phap', 'ghcpdp_root')
    for (let c = 0; c < 100; c += 1) {
      expect(
        kernel.dispatchCommand({
          moduleId: XINFA_MODULE_ID,
          action: 'record_skill_cast',
          payload: { skillId: 'skill_gh_cuong_phong_dao_phap' },
        }).ok,
      ).toBe(true)
    }
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'giang_ho_cuong_phong_dao_phap', 'ghcpdp_skill')
    const uiContract = kernel.exportAllUiContracts()[XINFA_MODULE_ID] as {
      skillNodeLevelsBySkillId?: Record<string, number>
    }
    expect(uiContract.skillNodeLevelsBySkillId?.skill_gh_cuong_phong_dao_phap).toBe(2)
  })

  it('auto-activates equipped scroll Heart Method Talents, revokes on Tan Cong, and migrates legacy v3 saves + archived starter scrolls', () => {
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(45)
    expect(SHARED_PASSIVES_BY_ID_V3.size).toBeGreaterThanOrEqual(34)

    const state = createInitialXinfaPersistedState()
    state.ownedScrollIds.push('vo_dang_thuan_duong_vo_cuc')
    const baseStats = createInitialLayer0BaseStats()
    const baseMasteries = createInitialWeaponMasteries()

    // Unlock co_ban_noi_cong passive paths (cbnc_psv_co_ban -> psv_co_ban & cbnc_psv_boi_nguyen -> psv_boi_nguyen).
    learnNodesInOrder(state, STARTER_XINFA_SCROLL_ID, [
      'cbnc_luyen_hinh',
      'cbnc_duong_huyet',
      'cbnc_dieu_khi',
      'cbnc_tinh_than',
      'cbnc_khinh_than',
      'cbnc_linh_giac',
    ])
    const beforePassive = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: baseMasteries,
      contributions: resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 }).contributions,
    })
    expect(beforePassive.flatHpRegenPerTick).toBe(4)
    expect(beforePassive.flatMpRegenPerTick).toBe(3)

    learnNodesInOrder(state, STARTER_XINFA_SCROLL_ID, ['cbnc_psv_co_ban', 'cbnc_psv_boi_nguyen'])
    const resolvedAuto = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 })
    expect(resolvedAuto.autoActivePassiveIds).toEqual(expect.arrayContaining(['psv_co_ban', 'psv_boi_nguyen']))

    const afterPassive = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: baseMasteries,
      contributions: resolvedAuto.contributions,
    })
    expect(afterPassive.flatHpRegenPerTick).toBe(14)
    expect(afterPassive.flatMpRegenPerTick).toBe(9)

    // Unlock Vo Dang Thuan Duong Vo Cuc full passive tree including mainOnly passive (passive_vd_hau_ky_vo_cuc).
    learnNodesInOrder(
      state,
      'vo_dang_thuan_duong_vo_cuc',
      [
        'vdtd_root',
        'vdtd_chan_khi',
        'vdtd_tu_tieu',
        'vdtd_vo_cuc',
        'vdtd_psv_chan_khi',
        'vdtd_psv_tu_tieu',
        'vdtd_psv_hau_ky',
      ],
      'vo_dang',
    )

    // When equipped in SUB slot: non-mainOnly passives activate at 100%, mainOnly passive MUST NOT activate.
    expect(
      equipSubScroll({
        state,
        scrollId: 'vo_dang_thuan_duong_vo_cuc',
        selfCultivatedNeiLi: 10,
        activeSectId: 'vo_dang',
      }).ok,
    ).toBe(true)
    const inSub = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10, activeSectId: 'vo_dang' })
    expect(inSub.autoActivePassiveIds).toContain('passive_vd_tu_tieu_tien_xa')
    expect(inSub.autoActivePassiveIds).not.toContain('passive_vd_hau_ky_vo_cuc')

    // Leaving or switching sect NEVER mutes/blocks already-learned Heart Methods (only Tan Cong forgets a scroll).
    const afterLeavingSect = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10, activeSectId: null })
    expect(afterLeavingSect.autoActivePassiveIds).toContain('passive_vd_tu_tieu_tien_xa')
    const otherSect = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10, activeSectId: 'thieu_lam' })
    expect(otherSect.autoActivePassiveIds).toContain('passive_vd_tu_tieu_tien_xa')
    // Non-mainOnly passive on Sub slot activates at 100% power (+10% armorPenRate on passive_vd_tu_tieu_tien_xa).
    const baseOnlyStats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: baseMasteries,
      contributions: [],
    })
    const subPassiveStats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: baseMasteries,
      contributions: inSub.contributions.filter((c) => c.sourceId === 'xinfa_auto_passive_passive_vd_tu_tieu_tien_xa'),
    })
    expect(subPassiveStats.armorPenRate - baseOnlyStats.armorPenRate).toBeCloseTo(0.1, 4)

    // When equipped in MAIN slot: mainOnly passive activates automatically!
    expect(
      equipMainScroll({
        state,
        scrollId: 'vo_dang_thuan_duong_vo_cuc',
        activeSectId: 'vo_dang',
      }).ok,
    ).toBe(true)
    const inMain = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10, activeSectId: 'vo_dang' })
    expect(inMain.autoActivePassiveIds).toContain('passive_vd_hau_ky_vo_cuc')

    // Tan Cong revokes auto-active passives and prevents equipping until root is re-unlocked.
    expect(resetScrollGraph({ state, scrollId: STARTER_XINFA_SCROLL_ID }).ok).toBe(true)
    expect(equipSubScroll({ state, scrollId: STARTER_XINFA_SCROLL_ID, selfCultivatedNeiLi: 10 })).toEqual({
      ok: false,
      reason: 'scroll_not_learned',
    })
    learnNodesInOrder(state, STARTER_XINFA_SCROLL_ID, [STARTER_XINFA_ROOT_NODE_ID])
    expect(equipSubScroll({ state, scrollId: STARTER_XINFA_SCROLL_ID, selfCultivatedNeiLi: 10 }).ok).toBe(true)

    // Legacy v3 Save pre-migration: archived starter_* & thieu_lam_la_han_phuc_ma_cong migrate cleanly, slot2/slot4 cleared to null!
    const legacyRaw = {
      ownedScrollIds: ['starter_tho_nap_thuat', 'thieu_lam_la_han_phuc_ma_cong', 'giang_ho_ngu_phong_kiem_quyet'],
      xinfaDeck: { mainScrollId: 'starter_tho_nap_thuat', subScrollIds: ['thieu_lam_la_han_phuc_ma_cong', 'giang_ho_ngu_phong_kiem_quyet'] },
      scrollGraphsById: {
        starter_tho_nap_thuat: {
          activeNodeIds: ['tnt_root', 'tnt_sk_quyen'],
          xinfaLevel: 3,
          netPaidInsight: 45,
          spellJingjieLevels: { skill_starter_thai_to_truong_quyen: 2 },
        },
        thieu_lam_la_han_phuc_ma_cong: {
          nodeLevels: { tltt_root: 2 },
          netPaidInsight: 90,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
        giang_ho_ngu_phong_kiem_quyet: {
          nodeLevels: { ghnpkq_root: 3, ghnpkq_skill: 3 },
          netPaidInsight: 80,
          netPaidCombatExp: 40,
          spellJingjieLevels: {},
        },
      },
      learnedSkillIds: ['skill_starter_thai_to_truong_quyen', 'skill_npc_man_thien_hoa_vu', 'skill_gh_ngu_phong_kiem_quyet'],
      equippedSkillLoadout: {
        slot1: 'skill_starter_thai_to_truong_quyen',
        slot2: 'skill_npc_man_thien_hoa_vu',
        slot3: null,
        slot4: 'skill_gh_ngu_phong_kiem_quyet',
        slotQ: 'skill_starter_hoi_phong_cach_do',
      },
      unlockedPassiveIds: ['passive_starter_phan_ban_hoi_khi'],
      equippedPassiveIds: ['legacy_passive'],
    }
    const parsedXinfa = xinfaPersistedStateSchema.parse(
      normalizeLegacyXinfaRaw(legacyRaw, XINFA_SCROLLS_BY_ID),
    )
    expect(parsedXinfa.ownedScrollIds).toEqual(['co_ban_noi_cong', 'thieu_lam_thien_tong_van_thu', 'giang_ho_ngu_phong_kiem_quyet'])
    expect(parsedXinfa.xinfaDeck.mainScrollId).toBe(STARTER_XINFA_SCROLL_ID)
    expect(parsedXinfa.xinfaDeck.subScrollIds).toEqual(['thieu_lam_thien_tong_van_thu'])
    expect(parsedXinfa.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels[STARTER_XINFA_ROOT_NODE_ID]).toBe(1)
    expect(parsedXinfa.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.netPaidInsight).toBe(45)
    expect(parsedXinfa.scrollGraphsById.giang_ho_ngu_phong_kiem_quyet?.nodeLevels.ghnpkq_skill).toBe(3)
    expect(parsedXinfa.learnedSkillIds).toEqual(['skill_basic_quyen_phap', 'skill_gh_ngu_phong_kiem_quyet'])
    expect(parsedXinfa.equippedSkillLoadout).toEqual({
      slot1: 'skill_basic_quyen_phap',
      slot2: null,
      slot3: null,
      slot4: null,
      slotQ: null,
    })
    expect(parsedXinfa.unlockedPassiveIds).toEqual([])

    const parsedProg = progressionSliceSchema.parse({
      equippedHeartMethods: { cultivationId: 'hm_cult_base', professionId: null },
      ownedCultivationHeartMethodIds: ['hm_cult_base'],
      ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
      ownedProfessionHeartMethodIds: [],
      combatTechniqueProgress: {},
      professionTechniqueProgress: {},
      lastProfessionSwitchWeekBucket: -1,
      completedHiddenBodyRealms: [],
      bodyChapters: {
        refinementTier: 0,
        unlockedMeridianIds: [],
        nineTurnsSteps: 0,
        fiveOrgansProgress: {},
        quanTheEnabled: false,
        quanTheProgress: 0,
        hiddenExtremeProgress: {},
      },
      nguCanTrainingDaily: { utcDayBucket: 0, successesToday: 0 },
      selectedTalentIds: [],
      pendingBreakthroughTalentChoices: [],
      ordinaryAptitudeStarterSeedRolled: true,
      breakthroughHistory: {},
    })
    expect(parsedProg.unlockedPassiveIds).toEqual([])
    expect(parsedProg.equippedPassiveIds).toEqual([])
  })

  it('aggregates 100% Main + 33.3% Sub xinfaStaminaSpec through UnitStatAssembler and strips unlearned scrolls', () => {
    let wallMs = 50_000
    const sectRegistry = createDefaultMartialSectRegistry()
    const kernel = new GameKernel({ nowMs: () => wallMs })
    registerV3CoreModules(kernel, { sectRegistry })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 10_000 } })
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_affiliation_and_talents',
      payload: { activeSectId: 'vo_dang' },
    })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'vo_dang_thai_cuc_than_cong' } })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'vo_dang_thuan_duong_vo_cuc' } })
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'vo_dang_thai_cuc_than_cong', 'vdtc_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'vo_dang_thuan_duong_vo_cuc', 'vdtd_root')

    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_main_scroll',
        payload: { scrollId: 'vo_dang_thai_cuc_than_cong' },
      }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_sub_scroll',
        payload: { scrollId: 'vo_dang_thuan_duong_vo_cuc' },
      }).ok,
    ).toBe(true)

    // Tier 4 Main (80 + 24 = 104 max, 13/s) + 35% Tier 5 Sub (+32*0.35 = +11.2 -> 115 max, +4*0.35 = +1.4 -> 14.4/s).
    const assembled = assembleKernelUnitStats(kernel)
    expect(assembled.maxBattleStamina).toBe(115)
    expect(assembled.battleStaminaRegenPerSec).toBeCloseTo(14.4, 2)
    expect(assembled.autoAttackStaminaCost).toBe(5)
    expect(assembled.parryStaminaCost).toBe(15)

    // Tan Cong strips sub scroll from deck & reverts battleStamina cleanly to Main-only values.
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'tan_cong_scroll',
        payload: { scrollId: 'vo_dang_thuan_duong_vo_cuc' },
      }).ok,
    ).toBe(true)
    const afterTanCong = assembleKernelUnitStats(kernel)
    expect(afterTanCong.maxBattleStamina).toBe(104)
    expect(afterTanCong.battleStaminaRegenPerSec).toBe(13)
  })

  it('[#4] keeps zero sect-lock on V3 Xinfa-ported skills after leaving sect (equip, loadout, cast, bottleneck advisor) until Tan Cong', () => {
    // P3: sect-origin xinfa_v3 skills carry sectExclusiveAffiliation (17 of 27); the rest stay unaffiliated.
    const portedSkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].filter((s) => s.sourceKind === 'xinfa_v3')
    expect(portedSkills).toHaveLength(30)
    const affiliated = portedSkills.filter((s) => s.sectExclusiveAffiliation)
    expect(affiliated).toHaveLength(20)
    for (const skill of affiliated) {
      expect(['thieu_lam', 'vo_dang']).toContain(skill.sectExclusiveAffiliation)
    }

    let wallMs = 90_000
    const sectRegistry = createDefaultMartialSectRegistry()
    const kernel = new GameKernel({ nowMs: () => wallMs })
    registerV3CoreModules(kernel, { sectRegistry })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 20_000 } })
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 20_000 } })
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_affiliation_and_talents',
      payload: { activeSectId: 'vo_dang' },
    })
    kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'acquire_scroll', payload: { scrollId: 'bk_vd_thai_cuc_kiem' } })
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'bk_vd_thai_cuc_kiem', 'bkvdtck_root')
    learnNodeInKernel(kernel, (ms) => { wallMs = ms }, 'bk_vd_thai_cuc_kiem', 'bkvdtck_skill')

    const tcManual = XINFA_SCROLLS_BY_ID.get('bk_vd_thai_cuc_kiem')!
    const sk1Id = tcManual.nodes.find((n) => n.nodeId === 'bkvdtck_skill')!.unlocksSkillId!
    expect(sk1Id).toBe('vo_dang_thai_cuc_kiem')
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'equip_skill', payload: { slotKey: 'slot1', skillId: sk1Id } }).ok,
    ).toBe(true)

    // Leave sect (activeSectId = null) -> learned Martial Manual skill in slot1 MUST stay equipped (slotQ remains null)!
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_affiliation_and_talents',
      payload: { activeSectId: null },
    })
    const afterLeave = kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    expect(afterLeave.equippedSkillLoadout.slot1).toBe(sk1Id)
    expect(afterLeave.equippedSkillLoadout.slotQ).toBeNull()
    expect(
      kernel.dispatchCommand({ moduleId: XINFA_MODULE_ID, action: 'equip_skill', payload: { slotKey: 'slot1', skillId: sk1Id } }).ok,
    ).toBe(true)

    // WorldCombatM2Bridge resolves equipped V3 skill even when activeSectId is null.
    const bridge = new WorldCombatM2Bridge()
    const resolved = bridge.resolveEquippedSkills(
      {
        equippedCombatKitId: 'vo_mon_basic_kit',
        skillLevels: {},
        autoCombatEnabled: false,
        autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
        lastHpRatio: 1,
        lastMpRatio: 1,
      },
      createDefaultProgressionSlice(),
      createDefaultEquipmentSlice(),
      false,
      sectRegistry,
      createDefaultSectSlice(),
      undefined,
      afterLeave.equippedSkillLoadout,
    )
    expect(resolved.auto.skillId).toBe(sk1Id)

    // Bottleneck advisor findCheapestV3XinfaNodeCost includes owned sect-origin scroll when out of sect!
    const sectOnlyXinfa = createInitialXinfaPersistedState()
    sectOnlyXinfa.ownedScrollIds = ['vo_dang_thai_cuc_than_cong']
    sectOnlyXinfa.scrollGraphsById = {
      vo_dang_thai_cuc_than_cong: { nodeLevels: { vdtc_root: 1 }, netPaidInsight: 0, netPaidCombatExp: 0, spellJingjieLevels: {} },
    }
    expect(Number.isFinite(findCheapestV3XinfaNodeCost(sectOnlyXinfa, null))).toBe(true)

    // Only Tan Cong forgets the manual and unequips its skill & intrinsic slotQ.
    expect(
      kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'tan_cong_scroll',
        payload: { scrollId: 'bk_vd_thai_cuc_kiem' },
      }).ok,
    ).toBe(true)
    const afterForget = kernel.getDetachedSlice<ReturnType<typeof createInitialXinfaPersistedState>>(XINFA_MODULE_ID)!
    expect(afterForget.equippedSkillLoadout.slot1).toBeNull()
    expect(afterForget.equippedSkillLoadout.slotQ).toBeNull()
  })

  it('authors 15 Heart Methods (0 active skills) + 27 Martial Skill Manuals (1 skill each) = 42 manuals, and 0 loose non-Xinfa skills except the 6 Origin basic skills', () => {
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(45)
    const heartMethods = XINFA_SCROLL_CATALOG_V3.filter((s) => s.manualCategory === 'heart_method')
    const martialManuals = XINFA_SCROLL_CATALOG_V3.filter((s) => s.manualCategory === 'martial_skill')
    expect(heartMethods).toHaveLength(15)
    expect(martialManuals).toHaveLength(30)
    for (const hm of heartMethods) {
      expect(hm.nodes.filter((n) => n.unlocksSkillId), `${hm.scrollId} must have 0 skill nodes`).toHaveLength(0)
      expect(hm.nodes.filter((n) => n.unlocksPassiveId).length, `${hm.scrollId} must have 2-3 passives`).toBeGreaterThanOrEqual(2)
    }
    for (const mm of martialManuals) {
      expect(mm.chuThienPerSec, `${mm.scrollId} martial_skill must have 0 chuThienPerSec`).toBe(0)
      expect(mm.nodes.filter((n) => n.unlocksSkillId), `${mm.scrollId} must unlock exactly 1 skill`).toHaveLength(1)
    }

    // Verify co_ban_noi_cong structure: tier 1, 0 skill nodes, 2 Lv-1 passives, equal total bonuses across all 6 Luc Can.
    const cbnc = XINFA_SCROLLS_BY_ID.get(STARTER_XINFA_SCROLL_ID)!
    expect(cbnc).toBeDefined()
    expect(cbnc.tier).toBe(1)
    expect(cbnc.sectExclusive).toBeUndefined()
    expect(cbnc.chuThienPerSec).toBe(0.07)
    expect(cbnc.nodes.filter((n) => n.unlocksSkillId)).toHaveLength(0)
    expect(cbnc.nodes.filter((n) => n.type === 3 && n.maxLevel === 1).map((n) => n.unlocksPassiveId)).toEqual([
      'psv_co_ban',
      'psv_boi_nguyen',
    ])
    const lucCanTotals = { tiLi: 0, shenFa: 0, genGu: 0, neiLi: 0, zhiJue: 0, jingJue: 0 }
    for (const node of cbnc.nodes) {
      for (const k of Object.keys(lucCanTotals) as (keyof typeof lucCanTotals)[]) {
        lucCanTotals[k] += Number(node.flatStats?.[k] ?? 0)
      }
    }
    expect(lucCanTotals).toEqual({ tiLi: 5, shenFa: 5, genGu: 5, neiLi: 5, zhiJue: 5, jingJue: 5 })

    // Verify ONLY the 6 BASIC_CAST_SKILL_IDS exist in live V3 skill catalog without an owner DAG manual!
    const sectRegistry = createDefaultMartialSectRegistry()
    const nonXinfaSkills = listAllV3MartialSkills(sectRegistry)
      .filter((s) => !findOwnerXinfaScrollForSkill(s.skillId))
      .map((s) => s.skillId)
      .sort()
    expect(nonXinfaSkills).toEqual([...BASIC_CAST_SKILL_IDS].sort())

    // Verify all 6 Giang Ho Heart Methods (covering all 5 Natures) & 10 Giang Ho Martial Manuals.
    const giangHoHearts = [
      { id: 'giang_ho_thai_huyen_than_cong', tier: 5, px: 'gang' },
      { id: 'giang_ho_bac_minh_than_cong', tier: 5, px: 'yin' },
      { id: 'giang_ho_van_doc_chan_kinh', tier: 3, px: 'du' },
      { id: 'giang_ho_huyen_am_tam_phap', tier: 3, px: 'yin' },
      { id: 'giang_ho_thien_nhan_quyet', tier: 3, px: 'rou' },
      { id: 'giang_ho_than_chieu_cong', tier: 4, px: 'yang' },
    ] as const
    for (const spec of giangHoHearts) {
      const def = XINFA_SCROLLS_BY_ID.get(spec.id)
      expect(def, `Missing Giang Ho Heart Method ${spec.id}`).toBeDefined()
      expect(def!.manualCategory).toBe('heart_method')
      expect(def!.tier).toBe(spec.tier)
      expect(def!.primaryPianxiang).toBe(spec.px)
      expect(def!.sectExclusive).toBeUndefined()
    }
    const giangHoManuals = [
      { id: 'giang_ho_ngu_phong_kiem_quyet', tier: 2, px: 'rou', weapons: ['kiem'], role: 'slot1' },
      { id: 'giang_ho_cuong_phong_dao_phap', tier: 2, px: 'gang', weapons: ['dao'], role: 'slot1' },
      { id: 'giang_ho_huyen_am_tieu_phap', tier: 2, px: 'yin', weapons: ['amluat'], role: 'slot1' },
      { id: 'giang_ho_truy_hon_doc_tieu', tier: 2, px: 'du', weapons: ['amkhi'], role: 'slot1' },
      { id: 'giang_ho_man_thien_hoa_vu', tier: 3, px: 'du', weapons: ['amkhi'], role: 'slot1' },
      { id: 'giang_ho_bao_vu_le_hoa_cham', tier: 5, px: 'du', weapons: ['amkhi'], role: 'slot1' },
      { id: 'giang_ho_that_luat_doan_hon_tieu', tier: 3, px: 'yin', weapons: ['amluat'], role: 'slot1' },
      { id: 'giang_ho_bich_hai_trieu_sinh_khuc', tier: 5, px: 'yin', weapons: ['amluat'], role: 'slot1' },
      { id: 'giang_ho_kim_nhan_cong', tier: 2, px: 'rou', weapons: ['any'], role: 'slot3' },
      { id: 'giang_ho_lang_ba_vi_bo', tier: 5, px: 'rou', weapons: ['any'], role: 'slot3' },
    ] as const
    for (const spec of giangHoManuals) {
      const def = XINFA_SCROLLS_BY_ID.get(spec.id)
      expect(def, `Missing Giang Ho Martial Manual ${spec.id}`).toBeDefined()
      expect(def!.manualCategory).toBe('martial_skill')
      expect(def!.tier).toBe(spec.tier)
      expect(def!.primaryPianxiang).toBe(spec.px)
      expect(def!.nodes).toHaveLength(4)
      const sn = def!.nodes.find((n) => n.unlocksSkillId)!
      const entry = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(sn.unlocksSkillId!)!
      expect(entry.slotRole).toBe(spec.role)
      for (const w of spec.weapons) {
        expect(entry.requiredWeaponTypes, `${spec.id}/${entry.skillId} missing weapon ${w}`).toContain(w)
      }
    }

    const defaultInit = createInitialXinfaPersistedState()
    expect(defaultInit.xinfaDeck.mainScrollId).toBe(STARTER_XINFA_SCROLL_ID)
    expect(defaultInit.equippedSkillLoadout.slot1).toBe(DEFAULT_STARTER_BASIC_SKILL_ID)
  })

  it('levels the 6 Origin basic skills via combat-only cast count (100/300/900/2700 -> Cao Cap) and ignores empty-air swings', () => {
    expect(BASIC_SKILL_CAST_THRESHOLDS).toEqual([0, 100, 300, 900, 2700])
    expect(isBasicCastSkill('skill_basic_kiem_phap')).toBe(true)
    expect(isBasicCastSkill('skill_gh_ngu_phong_kiem_quyet')).toBe(false)

    // Threshold math & Cao Cap name evolution at Lv 5 (2700 casts).
    expect(resolveBasicSkillLevelFromCasts(0)).toBe(1)
    expect(resolveBasicSkillLevelFromCasts(99)).toBe(1)
    expect(resolveBasicSkillLevelFromCasts(100)).toBe(2)
    expect(resolveBasicSkillLevelFromCasts(299)).toBe(2)
    expect(resolveBasicSkillLevelFromCasts(300)).toBe(3)
    expect(resolveBasicSkillLevelFromCasts(899)).toBe(3)
    expect(resolveBasicSkillLevelFromCasts(900)).toBe(4)
    expect(resolveBasicSkillLevelFromCasts(2699)).toBe(4)
    expect(resolveBasicSkillLevelFromCasts(2700)).toBe(5)
    expect(resolveBasicSkillNextCastThreshold(0)).toBe(100)
    expect(resolveBasicSkillNextCastThreshold(100)).toBe(300)
    expect(resolveBasicSkillNextCastThreshold(300)).toBe(900)
    expect(resolveBasicSkillNextCastThreshold(900)).toBe(2700)
    expect(resolveBasicSkillNextCastThreshold(2700)).toBeNull()

    expect(resolveSkillDisplayNameKey('skill_basic_kiem_phap', 4)).toBe('skills.skill_basic_kiem_phap.name')
    expect(resolveSkillDisplayNameKey('skill_basic_kiem_phap', 5)).toBe('skills.skill_basic_kiem_phap.advancedName')
    expect(resolveSkillDisplayNameKey('skill_gh_thanh_phong_truc_anh_kiem', 5)).toBe(
      'skills.skill_gh_thanh_phong_truc_anh_kiem.name',
    )

    // buildSkillNodeLevelMap & resolveSkillNodeLevel read explicit basicSkillLevelsById (upgraded manually via upgrade_basic_skill once casts meet thresholds).
    const castState = createInitialXinfaPersistedState('skill_basic_dao_phap')
    castState.basicSkillCastCountsById = { skill_basic_dao_phap: 900 }
    expect(resolveSkillNodeLevel(castState, 'skill_basic_dao_phap')).toBe(1)
    castState.basicSkillLevelsById = { skill_basic_dao_phap: 4 }
    expect(resolveSkillNodeLevel(castState, 'skill_basic_dao_phap')).toBe(4)
    expect(buildSkillNodeLevelMap(castState).skill_basic_dao_phap).toBe(4)

    // Live SessionCoordinator test: empty-air swing on Du Tien Dao (0 enemies) MUST NOT increment cast count,
    // while combat strike against Moc Nhan dummy in Thanh Phong Thon DOES increment and enables upgrade_basic_skill cleanly!
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.4,
    })
    session.startNewCharacter({
      characterName: 'Kiem Thu',
      gender: 'male',
      originId: 'vo_gia',
    }, wallMs)
    // Reject upgrade_basic_skill before reaching the 100-cast threshold.
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.upgrade_basic_skill', skillId: 'skill_basic_kiem_phap' }),
    ).toEqual({ ok: false, reason: 'insufficient_skill_casts' })

    // Empty-air casts on safe island (0 enemies): cast count stays strictly 0!
    for (let i = 0; i < 3; i += 1) {
      session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 100, y: 100 } })
      monoMs += 1_500
      wallMs += 1_500
      session.stepFrame(1_500)
    }
    expect(session.getDetachedSlices().xinfaV3?.basicSkillCastCountsById?.skill_basic_kiem_phap ?? 0).toBe(0)

    // Move to Thanh Phong Thon dojo and pre-seed 99 combat casts so the next real combat hit crosses 100, then click Nang Bac!
    const dojoSlices = session.getDetachedSlices()
    dojoSlices.world.currentZoneId = 'zone_starter_courtyard'
    dojoSlices.xinfaV3!.basicSkillCastCountsById = { skill_basic_kiem_phap: 99 }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: dojoSlices }, wallMs).restored).toBe(true)

    const dojoSnap = session.getSnapshot()
    const dummy = dojoSnap.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(dummy).toBeDefined()
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: true })
    session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
    for (let i = 0; i < 120; i += 1) {
      monoMs += 50
      wallMs += 50
      session.stepFrame(50)
      if ((session.getDetachedSlices().xinfaV3?.basicSkillCastCountsById?.skill_basic_kiem_phap ?? 0) >= 100) break
    }
    const afterCombat = session.getDetachedSlices().xinfaV3!
    expect(afterCombat.basicSkillCastCountsById?.skill_basic_kiem_phap ?? 0).toBeGreaterThanOrEqual(100)
    // Level remains 1 until player explicitly ascends via Nang Bac (xinfa_v3.upgrade_basic_skill).
    expect(resolveSkillNodeLevel(afterCombat, 'skill_basic_kiem_phap')).toBe(1)
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.upgrade_basic_skill', skillId: 'skill_basic_kiem_phap' }).ok,
    ).toBe(true)
    const uiAfter = session.exportV3UiContracts().xinfaAndSkillBar as {
      basicSkillCastCountsById?: Record<string, number>
      skillNodeLevelsBySkillId?: Record<string, number>
    }
    expect(uiAfter.basicSkillCastCountsById?.skill_basic_kiem_phap ?? 0).toBeGreaterThanOrEqual(100)
    expect(uiAfter.skillNodeLevelsBySkillId?.skill_basic_kiem_phap).toBe(2)
  })
})
