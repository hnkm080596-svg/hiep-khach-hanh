// Pluggable GameFeatureModule owning v3.2 XinfaDeck (1 Main 100% + 1..3 Sub 33.3%),
// 5-Tier Multi-Level DAG Skill-Tree Nodes (Timed Learning ONLY, Dual Currency on Skill Nodes),
// Permanent Root Chu Thien/s scaled by tier, Auto-Activated Heart Method Talents, Guantong & Aoyi.

import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { buildBodyLayer1Contribution, type BodyChaptersV3State } from '../body/BodyMeridiansV3'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import type { KernelDomainEvent } from '../kernel/KernelEventBus'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import { evaluateManualWuXingGate } from '../ky-ngo/KyNgoResolutionEngine'
import { computeMasteredSixArtsWuXingBonus } from '../six-arts/SixArtsSystem'
import { FLAT_WUXING_CAP, type SixArtKey } from '../stats/CompactRealmCaps'
import { computeSelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  applyExternalSkillAndPassiveSync,
  buildCombinedSharedPassivesMap,
  type V3SectSkillPassivePort,
} from './V3SkillAndPassiveRegistry'
import {
  equipSkillToSlot,
  hasScrollGraphInvestment,
  isScrollRootUnlocked,
  resetScrollGraph,
} from './TalentGraph'
import {
  createInitialXinfaPersistedState,
  isBasicCastSkill,
  normalizeLegacyXinfaRaw,
  requiredCastsForSkillLevel,
  resolveSkillLevelFromCasts,
  xinfaPersistedStateSchema,
  type SkillSlotKey,
  type XinfaPersistedState,
} from './XinfaContracts'
import {
  equipMainScroll,
  equipSubScroll,
  pruneExcessSubScrollSlots,
  resolveXinfaDeckEffects,
  unequipSubScroll,
} from './XinfaDeck'
import {
  cancelLearningJobsForScroll,
  cancelNodeLearningJob,
  getRecordedSkillCastCount,
  settleMatureLearningJobs,
  startNodeLearningJob,
  type CompletedLearningJob,
} from './XinfaLearningJobs'
import { buildXinfaUiContractSnapshot } from './XinfaUiContractBuilder'

export const XINFA_MODULE_ID = 'xinfa_v3'

type XinfaCommandPayload = Readonly<Record<string, unknown>> | undefined
type XinfaActionHandler = (
  state: XinfaPersistedState,
  payload: XinfaCommandPayload,
  ctx: KernelModuleContext,
  sectRegistry?: V3SectSkillPassivePort,
) => KernelCommandResult

function readUnitStats(ctx: KernelModuleContext): Readonly<UnitStatsLayer0State> | undefined {
  return ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
}

function readSelfCultivatedNeiLi(
  ctx: KernelModuleContext,
  xinfaState: XinfaPersistedState,
  sectRegistry?: V3SectSkillPassivePort,
): number {
  const stats = readUnitStats(ctx)
  const bodyState = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  return computeSelfCultivatedBaseStats(
    stats,
    bodyState,
    xinfaState,
    buildCombinedSharedPassivesMap(sectRegistry),
  ).neiLi
}

function resolveEffectiveAffiliation(payload: XinfaCommandPayload, ctx: KernelModuleContext): string | null {
  if (typeof payload?.activeSectId === 'string') return payload.activeSectId
  return readUnitStats(ctx)?.activeSectId ?? null
}

function readSixArtScores(ctx: KernelModuleContext): Partial<Record<SixArtKey, number>> | undefined {
  const hs = ctx.getReadonlyState<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  if (!hs) return undefined
  return {
    cong_tuong: hs.sixArts.cong_tuong.score,
    y_thuat: hs.sixArts.y_thuat.score,
    doc_thuat: hs.sixArts.doc_thuat.score,
    tuu_nghe: hs.sixArts.tuu_nghe.score,
    cam_nghe: hs.sixArts.cam_nghe.score,
    ky_nghe: hs.sixArts.ky_nghe.score,
  }
}

/**
 * Computes permanent self-cultivated WuXing (Layer-0 + Layer-1 Body + Mastered Six Arts)
 * strictly excluding temporary Layer-2 equipment, Layer-3 wine buffs, and hot-swapped deck scrolls (R4-A / C2-05).
 */
function resolvePermanentLearningWuXing(
  stats: Readonly<UnitStatsLayer0State> | undefined,
  ctx: KernelModuleContext,
): number {
  if (!stats) return 0
  const bodyState = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  const bodyWuXing = bodyState ? (buildBodyLayer1Contribution(bodyState).flatStats?.wuXing ?? 0) : 0
  const hs = ctx.getReadonlyState<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const sixArtsWuXing = hs ? computeMasteredSixArtsWuXingBonus(hs.sixArts) : 0
  const raw = Math.max(0, stats.layer0BaseStats.wuXing + bodyWuXing + sixArtsWuXing)
  return Math.min(FLAT_WUXING_CAP, raw)
}

function resolveLearningWallets(payload: XinfaCommandPayload, ctx: KernelModuleContext) {
  const stats = readUnitStats(ctx)
  if (stats && ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    const wuXing = resolvePermanentLearningWuXing(stats, ctx)
    return {
      availableInsight: stats.insightCurrent,
      availableCombatExp: stats.combatExp,
      wuXing,
      wuXingDiscountRate: Math.min(0.2, 0.001 * wuXing),
      useKernelWallet: true,
    }
  }
  const fallbackWuXing = typeof payload?.wuXing === 'number' && Number.isFinite(payload.wuXing) ? payload.wuXing : 0
  return {
    availableInsight: Number(payload?.availableInsight ?? 0),
    availableCombatExp: Number(payload?.availableCombatExp ?? 0),
    wuXing: fallbackWuXing,
    wuXingDiscountRate: Number(payload?.wuXingDiscountRate ?? 0),
    useKernelWallet: false,
  }
}

function creditRefundedInsight(ctx: KernelModuleContext, amount: number): void {
  if (amount <= 0 || !ctx.hasModule(UNIT_STATS_MODULE_ID)) return
  // Strictly excluded from totalInsightGained to prevent breakthrough insight inflation exploit.
  ctx.dispatchCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'credit_insight',
    payload: { amount, countTowardTotal: false },
  })
}

function creditRefundedCombatExp(ctx: KernelModuleContext, amount: number): void {
  if (amount <= 0 || !ctx.hasModule(UNIT_STATS_MODULE_ID)) return
  ctx.dispatchCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'credit_combat_exp',
    payload: { amount },
  })
}

function runSettleLearningJobs(
  state: XinfaPersistedState,
  nowMs: number,
  ctx: KernelModuleContext,
): readonly CompletedLearningJob[] {
  const { completed } = settleMatureLearningJobs(state, nowMs)
  for (const job of completed) {
    ctx.emit('xinfa:node_unlocked', {
      scrollId: job.scrollId,
      nodeId: job.nodeId,
      paidInsight: job.paidInsight,
      paidCombatExp: job.paidCombatExp,
      newNodeLevel: job.newNodeLevel,
      timedCompletion: true,
    })
  }
  return completed
}

function buildConditionCtx(stats: Readonly<UnitStatsLayer0State> | undefined, ctx: KernelModuleContext) {
  return {
    layer0BaseStats: stats?.layer0BaseStats,
    layer0WeaponMasteries: stats?.layer0WeaponMasteries,
    sixArts: readSixArtScores(ctx),
  }
}

const XINFA_ACTION_HANDLERS: Readonly<Record<string, XinfaActionHandler>> = {
  acquire_scroll: (state, payload, ctx) => {
    const scrollId = typeof payload?.scrollId === 'string' ? payload.scrollId : ''
    if (!scrollId) return { ok: false, reason: 'invalid_scroll_id' }
    const stats = readUnitStats(ctx)
    if (stats && (payload?.viaKyNgo === true || payload?.enforceWuXingGate === true)) {
      const gate = evaluateManualWuXingGate(
        scrollId,
        stats.layer0BaseStats.wuXing,
        stats.layer0BaseStats.fuYuan,
      )
      if (!gate.ok) return { ok: false, reason: gate.reason ?? 'wu_xing_gate_failed' }
    }
    if (!state.ownedScrollIds.includes(scrollId)) state.ownedScrollIds.push(scrollId)
    return { ok: true, data: { scrollId } }
  },
  equip_main_scroll: (state, payload, ctx, sectRegistry) => {
    const scrollId = payload?.scrollId === null ? null : String(payload?.scrollId ?? '')
    const res = equipMainScroll({ state, scrollId, activeSectId: resolveEffectiveAffiliation(payload, ctx) })
    if (res.ok) {
      pruneExcessSubScrollSlots(state, readSelfCultivatedNeiLi(ctx, state, sectRegistry))
      ctx.emit('xinfa:deck_changed', { slot: 'main', scrollId })
    }
    return res
  },
  equip_sub_scroll: (state, payload, ctx, sectRegistry) => {
    const scrollId = String(payload?.scrollId ?? '')
    const slotIndex = typeof payload?.slotIndex === 'number' ? payload.slotIndex : undefined
    const res = equipSubScroll({
      state,
      scrollId,
      selfCultivatedNeiLi: readSelfCultivatedNeiLi(ctx, state, sectRegistry),
      slotIndex,
      activeSectId: resolveEffectiveAffiliation(payload, ctx),
    })
    if (res.ok) ctx.emit('xinfa:deck_changed', { slot: 'sub', scrollId, slotIndex })
    return res
  },
  unequip_sub_scroll: (state, payload, ctx, sectRegistry) => {
    const res = unequipSubScroll(state, String(payload?.scrollId ?? ''))
    if (res.ok) pruneExcessSubScrollSlots(state, readSelfCultivatedNeiLi(ctx, state, sectRegistry))
    return res
  },
  start_node_learning: (state, payload, ctx) => {
    const stats = readUnitStats(ctx)
    const scrollId = String(payload?.scrollId ?? '')
    if (stats) {
      const gate = evaluateManualWuXingGate(
        scrollId,
        stats.layer0BaseStats.wuXing,
        stats.layer0BaseStats.fuYuan,
      )
      const bypassOwnedThaiHuyen =
        gate.reason === 'wu_xing_too_high_for_thai_huyen' && state.ownedScrollIds.includes(scrollId)
      if (!gate.ok && !bypassOwnedThaiHuyen) {
        return { ok: false, reason: gate.reason ?? 'wu_xing_gate_failed' }
      }
    }
    const wallet = resolveLearningWallets(payload, ctx)
    const res = startNodeLearningJob({
      state,
      scrollId,
      nodeId: String(payload?.nodeId ?? ''),
      availableInsight: wallet.availableInsight,
      availableCombatExp: wallet.availableCombatExp,
      wuXing: wallet.wuXing,
      wuXingDiscountRate: wallet.wuXingDiscountRate,
      activeSectId: resolveEffectiveAffiliation(payload, ctx),
      conditionCtx: buildConditionCtx(stats, ctx),
      nowMs: ctx.nowMs(),
    })
    if (res.ok) {
      if (wallet.useKernelWallet && (res.paidInsight ?? 0) > 0) {
        ctx.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'spend_insight', payload: { amount: res.paidInsight } })
      }
      if (wallet.useKernelWallet && (res.paidCombatExp ?? 0) > 0) {
        ctx.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'spend_combat_exp', payload: { amount: res.paidCombatExp } })
      }
      ctx.emit('xinfa:learning_started', {
        scrollId: payload?.scrollId,
        nodeId: payload?.nodeId,
        paidInsight: res.paidInsight ?? 0,
        paidCombatExp: res.paidCombatExp ?? 0,
        endsAtMs: res.job?.endsAtMs ?? ctx.nowMs(),
      })
    }
    return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
  },
  cancel_node_learning: (state, payload, ctx) => {
    const scrollId = String(payload?.scrollId ?? '')
    const nodeId = String(payload?.nodeId ?? '')
    const res = cancelNodeLearningJob(state, scrollId, nodeId)
    if (res.ok) {
      const refundedInsight = res.refundedInsight ?? 0
      const refundedCombatExp = res.refundedCombatExp ?? 0
      creditRefundedInsight(ctx, refundedInsight)
      creditRefundedCombatExp(ctx, refundedCombatExp)
      ctx.emit('xinfa:learning_cancelled', { scrollId, nodeId, refundedInsight, refundedCombatExp })
    }
    return res.ok ? { ok: true, data: { ...res } } : { ok: false, reason: res.reason }
  },
  tan_cong_scroll: (state, payload, ctx, sectRegistry) => {
    const scrollId = String(payload?.scrollId ?? '')
    if (payload?.inCombat === true) return { ok: false, reason: 'cannot_tan_cong_in_combat' }
    if (!XINFA_SCROLLS_BY_ID.has(scrollId)) return { ok: false, reason: 'unknown_scroll' }
    const graph = state.scrollGraphsById[scrollId]
    const hasActiveJobs = state.activeLearningJobs.some((j) => j.scrollId === scrollId)
    if (!hasScrollGraphInvestment(graph) && !hasActiveJobs) return { ok: false, reason: 'scroll_graph_already_empty' }
    const cancelled = cancelLearningJobsForScroll(state, scrollId)
    const res = resetScrollGraph({ state, scrollId, inCombat: false, allowEmptyCompletedGraph: cancelled.cancelledJobs.length > 0 })
    if (!res.ok) return { ok: false, reason: res.reason }
    pruneExcessSubScrollSlots(state, readSelfCultivatedNeiLi(ctx, state, sectRegistry))
    const totalInsightRefund = cancelled.refundedInsight + (res.refundedInsight ?? 0)
    const totalCombatExpRefund = cancelled.refundedCombatExp + (res.refundedCombatExp ?? 0)
    creditRefundedInsight(ctx, totalInsightRefund)
    creditRefundedCombatExp(ctx, totalCombatExpRefund)
    ctx.emit('xinfa:tan_cong', {
      scrollId,
      refundedInsight: totalInsightRefund,
      refundedCombatExp: totalCombatExpRefund,
    })
    return {
      ok: true,
      data: {
        ...res,
        refundedInsight: totalInsightRefund,
        refundedCombatExp: totalCombatExpRefund,
        cancelledJobsCount: cancelled.cancelledJobs.length,
      },
    }
  },
  equip_skill: (state, payload, ctx, sectRegistry) => {
    const betrayedSectIds = Array.isArray(payload?.betrayedSectIds)
      ? payload.betrayedSectIds.filter((x): x is string => typeof x === 'string')
      : undefined
    return equipSkillToSlot(
      state,
      payload?.slotKey as SkillSlotKey,
      payload?.skillId === null ? null : String(payload?.skillId ?? ''),
      { activeSectId: resolveEffectiveAffiliation(payload, ctx), betrayedSectIds, sectRegistry },
    )
  },
  sync_external_unlocks: (state, payload, ctx, sectRegistry) => {
    applyExternalSkillAndPassiveSync(state, payload, sectRegistry, resolveEffectiveAffiliation(payload, ctx))
    return { ok: true }
  },
  record_skill_cast: (state, payload, ctx) => {
    const rawTargetSkill = payload?.skillId
    const targetSkill = typeof rawTargetSkill === 'string' ? rawTargetSkill : ''
    if (!targetSkill) return { ok: false, reason: 'invalid_skill_id' }
    if (!state.learnedSkillIds.includes(targetSkill)) return { ok: false, reason: 'skill_not_learned' }
    const skillCounts = state.skillCastCountsById ?? (state.skillCastCountsById = {})
    const prevCasts = getRecordedSkillCastCount(state, targetSkill)
    const prevLevel = resolveSkillLevelFromCasts(targetSkill, prevCasts)
    const rawDelta = typeof payload?.delta === 'number' && Number.isFinite(payload.delta) ? Math.trunc(payload.delta) : 1
    const delta = Math.max(1, rawDelta)
    const nextCasts = prevCasts + delta
    skillCounts[targetSkill] = nextCasts
    if (isBasicCastSkill(targetSkill)) {
      const basicCounts = state.basicSkillCastCountsById ?? (state.basicSkillCastCountsById = {})
      basicCounts[targetSkill] = nextCasts
    }
    const nextLevel = resolveSkillLevelFromCasts(targetSkill, nextCasts)
    const thresholdCrossed = nextLevel > prevLevel
    ctx.emit(
      'xinfa:skill_cast_recorded',
      { skillId: targetSkill, casts: nextCasts, prevLevel, newLevel: nextLevel, thresholdCrossed },
      { epochNeutral: !thresholdCrossed },
    )
    if (isBasicCastSkill(targetSkill) && thresholdCrossed) {
      ctx.emit('xinfa:basic_skill_leveled', { skillId: targetSkill, casts: nextCasts, prevLevel, newLevel: nextLevel })
    }
    return {
      ok: true,
      epochNeutral: !thresholdCrossed,
      data: { skillId: targetSkill, casts: nextCasts, prevLevel, newLevel: nextLevel, leveledUp: thresholdCrossed },
    }
  },
  record_basic_skill_cast: (state, payload, ctx) => {
    const rawTargetSkill = payload?.skillId
    const targetSkill = typeof rawTargetSkill === 'string' ? rawTargetSkill : ''
    if (!isBasicCastSkill(targetSkill)) return { ok: false, reason: 'not_basic_cast_skill' }
    return XINFA_ACTION_HANDLERS.record_skill_cast!(state, payload, ctx)
  },
  upgrade_basic_skill: (state, payload, ctx) => {
    const rawTarget = payload?.skillId
    const targetSkill = typeof rawTarget === 'string' ? rawTarget : ''
    if (!isBasicCastSkill(targetSkill)) return { ok: false, reason: 'not_basic_cast_skill' }
    if (!state.learnedSkillIds.includes(targetSkill)) return { ok: false, reason: 'skill_not_learned' }
    const levels = state.basicSkillLevelsById ?? (state.basicSkillLevelsById = {})
    const curLevel = Math.min(5, Math.max(1, Math.trunc(levels[targetSkill] ?? 1)))
    if (curLevel >= 5) return { ok: false, reason: 'skill_already_max_level' }
    const targetLevel = (curLevel + 1) as 2 | 3 | 4 | 5
    const casts = getRecordedSkillCastCount(state, targetSkill)
    const required = requiredCastsForSkillLevel(targetSkill, targetLevel, 'basic')
    if (casts < required) return { ok: false, reason: 'insufficient_skill_casts' }
    levels[targetSkill] = targetLevel
    ctx.emit('xinfa:basic_skill_leveled', { skillId: targetSkill, casts, prevLevel: curLevel, newLevel: targetLevel })
    return { ok: true, data: { skillId: targetSkill, prevLevel: curLevel, newLevel: targetLevel, casts } }
  },
}

function pushUniqueNonEmptyString(target: string[], raw: unknown): void {
  if (typeof raw !== 'string' || raw.length === 0) return
  if (!target.includes(raw)) target.push(raw)
}

// Leaving a sect never prunes, mutes, or blocks learned Heart Methods or skills; only Tan Cong forgets.
function handleXinfaKernelEvent(
  state: XinfaPersistedState,
  event: KernelDomainEvent,
): void {
  if (event.type === 'duong_thanh:npc_skill_taught') {
    const scrollId = typeof event.payload?.scrollId === 'string' ? event.payload.scrollId : ''
    if (scrollId && !KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId) && XINFA_SCROLLS_BY_ID.has(scrollId)) {
      pushUniqueNonEmptyString(state.ownedScrollIds, scrollId)
    }
    return
  }
  if (event.type === 'homestead:hermit_scroll_unlocked') {
    const scrollId = typeof event.payload?.scrollId === 'string' ? event.payload.scrollId : ''
    if (scrollId && !KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId)) {
      pushUniqueNonEmptyString(state.ownedScrollIds, scrollId)
    }
  }
}

export function clampValidatedDeckAndNodes(data: XinfaPersistedState): void {
  const ownedSet = new Set(data.ownedScrollIds)
  if (data.xinfaDeck.mainScrollId) {
    const def = XINFA_SCROLLS_BY_ID.get(data.xinfaDeck.mainScrollId)
    const validMain =
      Boolean(def) &&
      def!.manualCategory !== 'martial_skill' &&
      ownedSet.has(data.xinfaDeck.mainScrollId) &&
      isScrollRootUnlocked(data, def!)
    if (!validMain) data.xinfaDeck.mainScrollId = null
  }
  const seenSubIds = new Set<string>()
  data.xinfaDeck.subScrollIds = data.xinfaDeck.subScrollIds.filter((id) => {
    if (id === data.xinfaDeck.mainScrollId || seenSubIds.has(id) || !ownedSet.has(id)) return false
    const def = XINFA_SCROLLS_BY_ID.get(id)
    if (!def || def.manualCategory === 'martial_skill' || !isScrollRootUnlocked(data, def)) {
      return false
    }
    seenSubIds.add(id)
    return true
  })
  for (const [scrollId, graph] of Object.entries(data.scrollGraphsById)) {
    const def = XINFA_SCROLLS_BY_ID.get(scrollId)
    if (!def) continue
    const nodeMaxMap = new Map(def.nodes.map((n) => [n.nodeId, n.maxLevel]))
    for (const [nodeId, rawLevel] of Object.entries(graph.nodeLevels)) {
      const maxLv = nodeMaxMap.get(nodeId)
      if (maxLv !== undefined && rawLevel > maxLv) graph.nodeLevels[nodeId] = maxLv
    }
  }
}

export function syncValidatedCastCounts(data: XinfaPersistedState): void {
  const syncedCounts: Record<string, number> = {
    ...(data.basicSkillCastCountsById ?? {}),
    ...(data.skillCastCountsById ?? {}),
  }
  for (const [sid, cnt] of Object.entries(data.basicSkillCastCountsById ?? {})) {
    syncedCounts[sid] = Math.max(syncedCounts[sid] ?? 0, cnt)
  }
  data.skillCastCountsById = syncedCounts
  const basicCounts: Record<string, number> = {}
  for (const [sid, cnt] of Object.entries(syncedCounts)) {
    if (isBasicCastSkill(sid)) basicCounts[sid] = cnt
  }
  data.basicSkillCastCountsById = basicCounts
}

export function createXinfaFeatureModule(options?: {
  readonly sectRegistry?: V3SectSkillPassivePort
}): GameFeatureModule<XinfaPersistedState> {
  const sectRegistry = options?.sectRegistry
  return {
    id: XINFA_MODULE_ID,
    saveSliceKey: 'xinfaV3',
    priority: 30,
    createInitialState: () => createInitialXinfaPersistedState(),
    validateState: (raw) => {
      const parsed = xinfaPersistedStateSchema.safeParse(normalizeLegacyXinfaRaw(raw, XINFA_SCROLLS_BY_ID))
      if (!parsed.success) return createInitialXinfaPersistedState()
      const data = structuredClone(parsed.data)
      clampValidatedDeckAndNodes(data)
      syncValidatedCastCounts(data)
      return data
    },
    onTick1Hz(state, _dtSeconds, ctx): boolean {
      return runSettleLearningJobs(state, ctx.nowMs(), ctx).length > 0
    },
    settleOffline(state, input, ctx) {
      const completed = runSettleLearningJobs(state, input.nowMs, ctx)
      return { completedLearningJobsCount: completed.length }
    },
    contributeStats(state: XinfaPersistedState, ctx: KernelModuleContext): readonly StatContribution[] {
      const stats = readUnitStats(ctx)
      return resolveXinfaDeckEffects({
        state,
        selfCultivatedNeiLi: readSelfCultivatedNeiLi(ctx, state, sectRegistry),
        activeSectId: stats?.activeSectId ?? null,
        sharedPassivesMap: buildCombinedSharedPassivesMap(sectRegistry),
      }).contributions
    },
    handleCommand(state, action, payload, ctx): KernelCommandResult {
      const handler = XINFA_ACTION_HANDLERS[action]
      return handler ? handler(state, payload, ctx, sectRegistry) : { ok: false, reason: 'unknown_action' }
    },
    onEvent: (state, event) => handleXinfaKernelEvent(state, event),
    exportUiContract(state: XinfaPersistedState, ctx: KernelModuleContext): Readonly<Record<string, unknown>> {
      const stats = readUnitStats(ctx)
      return buildXinfaUiContractSnapshot({
        state,
        selfCultivatedNeiLi: readSelfCultivatedNeiLi(ctx, state, sectRegistry),
        effectiveWuXing: resolvePermanentLearningWuXing(stats, ctx),
        activeSectId: stats?.activeSectId ?? null,
        sectRegistry,
      })
    },
  }
}
