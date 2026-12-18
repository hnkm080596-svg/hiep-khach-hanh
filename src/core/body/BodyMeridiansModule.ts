// Pluggable GameFeatureModule owning 5-Chapter Linear Body Progression & 8 Meridians x 4 Ranks (v3.5).
// Enforces atomic dual-currency (bodyExpPool + insightCurrent + combatExp) spend on body & meridian upgrades.

import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import type { PianxiangId } from '../pianxiang/pianxiang'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  allocateMeridianPianxiang,
  bodyChaptersV3StateSchema,
  buildBodyLayer1Contribution,
  checkCuuChuyenPrereq,
  checkKimCangPrereq,
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianPianxiangTotals,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  createInitialBodyChaptersV3State,
  createZeroMeridianRecord,
  evaluateBodyChapterLocks,
  getActiveSequentialMeridian,
  MAX_CUU_CHUYEN_STEPS,
  MAX_KIM_CANG_LEVEL,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  normalizeBodyChaptersV3State,
  ORGAN_IDS,
  resolveOrganRanks,
  upgradeMeridianRank,
  upgradeOrganRank,
  type BodyChaptersV3State,
  type MeridianId,
  type OrganId,
} from './BodyMeridiansV3'

export const BODY_MERIDIANS_MODULE_ID = 'body_meridians_v3'

function readStatsFromContext(ctx: KernelModuleContext): {
  readonly insightCurrent: number
  readonly combatExp: number
} {
  const stats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  return {
    insightCurrent: stats?.insightCurrent ?? 0,
    combatExp: stats?.combatExp ?? 0,
  }
}

function debitBodyUpgradeCost(
  state: BodyChaptersV3State,
  insightCost: number,
  ctx: KernelModuleContext,
): {
  readonly ok: boolean
  readonly spentBodyExp: number
  readonly spentInsight: number
  readonly spentCombatExp: number
} {
  const safeInsightCost = Math.max(0, Math.floor(insightCost))
  if (safeInsightCost <= 0) {
    return { ok: true, spentBodyExp: 0, spentInsight: 0, spentCombatExp: 0 }
  }
  const combatExpCost = computeBodyCombatExpCost(safeInsightCost)
  const fromBody = Math.min(state.bodyExpPool, safeInsightCost)
  const insightRemainder = safeInsightCost - fromBody

  if ((insightRemainder > 0 || combatExpCost > 0) && !ctx.hasModule(UNIT_STATS_MODULE_ID)) {
    return { ok: false, spentBodyExp: 0, spentInsight: 0, spentCombatExp: 0 }
  }

  // Pre-check both balances so neither currency mutates when either is insufficient.
  const { insightCurrent, combatExp } = readStatsFromContext(ctx)
  if (insightCurrent < insightRemainder || combatExp < combatExpCost) {
    return { ok: false, spentBodyExp: 0, spentInsight: 0, spentCombatExp: 0 }
  }

  if (insightRemainder > 0) {
    const spentInsightRes = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'spend_insight',
      payload: { amount: insightRemainder },
    })
    if (!spentInsightRes.ok) {
      return { ok: false, spentBodyExp: 0, spentInsight: 0, spentCombatExp: 0 }
    }
  }

  if (combatExpCost > 0) {
    const spentCombatRes = ctx.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'spend_combat_exp',
      payload: { amount: combatExpCost },
    })
    if (!spentCombatRes.ok) {
      if (insightRemainder > 0) {
        ctx.dispatchCommand({
          moduleId: UNIT_STATS_MODULE_ID,
          action: 'credit_insight',
          payload: { amount: insightRemainder, countTowardTotal: false },
        })
      }
      return { ok: false, spentBodyExp: 0, spentInsight: 0, spentCombatExp: 0 }
    }
  }

  state.bodyExpPool -= fromBody
  return {
    ok: true,
    spentBodyExp: fromBody,
    spentInsight: insightRemainder,
    spentCombatExp: combatExpCost,
  }
}

function resolveTargetOrganId(state: BodyChaptersV3State, requested?: string): OrganId | null {
  const organs = resolveOrganRanks(state)
  if (requested && (ORGAN_IDS as readonly string[]).includes(requested)) {
    const id = requested as OrganId
    return organs[id] < MAX_ORGAN_RANK ? id : null
  }
  let bestId: OrganId | null = null
  let bestRank = MAX_ORGAN_RANK
  for (const id of ORGAN_IDS) {
    if (organs[id] < bestRank) {
      bestRank = organs[id]
      bestId = id
    }
  }
  return bestId
}

function advanceBodyChapter(
  state: BodyChaptersV3State,
  chapter: string,
  ctx: KernelModuleContext,
  requestedOrganId?: string,
): KernelCommandResult {
  if (chapter === 'toi_cot') {
    if (state.toiCotLevel >= MAX_TOI_COT_LEVEL) return { ok: false, reason: 'chapter_capped_or_invalid' }
    const cost = computeBodyChapterStepCost('toi_cot', state.toiCotLevel + 1)
    const pay = debitBodyUpgradeCost(state, cost, ctx)
    if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
    state.toiCotLevel += 1
    ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 2 })
    return { ok: true, data: { toiCotLevel: state.toiCotLevel, ...pay } }
  }
  if (chapter === 'cuu_chuyen') {
    const gate = checkCuuChuyenPrereq(state)
    if (!gate.ok) return { ok: false, reason: gate.reason }
    const cost = computeBodyChapterStepCost('cuu_chuyen', state.cuuChuyenStep + 1)
    const pay = debitBodyUpgradeCost(state, cost, ctx)
    if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
    state.cuuChuyenStep += 1
    ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 2 })
    return { ok: true, data: { cuuChuyenStep: state.cuuChuyenStep, ...pay } }
  }
  if (chapter === 'ngu_tang') {
    const organId = resolveTargetOrganId(state, requestedOrganId)
    if (!organId) return { ok: false, reason: 'chapter_capped_or_invalid' }
    const preview = upgradeOrganRank({ state: structuredClone(state), organId })
    if (!preview.ok) return { ok: false, reason: preview.reason }
    const organs = resolveOrganRanks(state)
    const cost = computeOrganUpgradeCost(organs[organId] + 1)
    const pay = debitBodyUpgradeCost(state, cost, ctx)
    if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
    const res = upgradeOrganRank({ state, organId })
    if (!res.ok) return { ok: false, reason: res.reason }
    ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 3 })
    return { ok: true, data: { organId, newRank: res.newRank, nguTangStep: state.nguTangStep, ...pay } }
  }
  if (chapter === 'kim_cang') {
    const gate = checkKimCangPrereq(state)
    if (!gate.ok) return { ok: false, reason: gate.reason }
    const cost = computeBodyChapterStepCost('kim_cang', state.kimCangLevel + 1)
    const pay = debitBodyUpgradeCost(state, cost, ctx)
    if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
    state.kimCangLevel += 1
    ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 4 })
    return { ok: true, data: { kimCangLevel: state.kimCangLevel, ...pay } }
  }
  return { ok: false, reason: 'chapter_capped_or_invalid' }
}

function handleUpgradeMeridian(
  state: BodyChaptersV3State,
  meridianId: MeridianId,
  _mode: string | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (!(MERIDIAN_IDS as readonly string[]).includes(meridianId)) {
    return { ok: false, reason: 'invalid_meridian_id' }
  }
  const currentRank = state.meridianRanks[meridianId] ?? 0
  const cost = computeMeridianUpgradeCost(currentRank + 1)

  const previewCopy = structuredClone(state)
  const preview = upgradeMeridianRank({ state: previewCopy, meridianId })
  if (!preview.ok) return { ok: false, reason: preview.reason }

  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  const res = upgradeMeridianRank({ state, meridianId })
  if (res.ok) {
    ctx.emit('body:meridian_upgraded', { meridianId, newRank: res.newRank })
    ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 4 })
  }
  return res.ok ? { ok: true, data: { ...res, ...pay } } : { ok: false, reason: res.reason }
}

function dispatchBodyCommand(
  state: BodyChaptersV3State,
  action: string,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (action === 'upgrade_meridian') {
    const mode = typeof payload?.mode === 'string' ? payload.mode : undefined
    return handleUpgradeMeridian(state, payload?.meridianId as MeridianId, mode, ctx)
  }
  if (action === 'allocate_meridian_pianxiang') {
    const res = allocateMeridianPianxiang({
      state,
      meridianId: payload?.meridianId as MeridianId,
      pianxiang: payload?.pianxiang as PianxiangId,
      inCombat: payload?.inCombat === true,
    })
    if (res.ok) ctx.emit('body:meridian_reallocated', { meridianId: payload?.meridianId })
    return res
  }
  if (action === 'advance_chapter') {
    const organId = typeof payload?.organId === 'string' ? payload.organId : undefined
    return advanceBodyChapter(state, String(payload?.chapter ?? ''), ctx, organId)
  }
  return { ok: false, reason: 'unknown_action' }
}

export function createBodyMeridiansFeatureModule(): GameFeatureModule<BodyChaptersV3State> {
  return {
    id: BODY_MERIDIANS_MODULE_ID,
    saveSliceKey: 'bodyChaptersV3',
    priority: 20,
    createInitialState: () => createInitialBodyChaptersV3State(),
    validateState: (raw) => {
      const parsed = bodyChaptersV3StateSchema.safeParse(raw)
      if (!parsed.success) return createInitialBodyChaptersV3State()
      return normalizeBodyChaptersV3State(structuredClone(parsed.data))
    },
    contributeStats: (state): readonly StatContribution[] => [buildBodyLayer1Contribution(state)],
    handleCommand: dispatchBodyCommand,
    exportUiContract(state: BodyChaptersV3State): Readonly<Record<string, unknown>> {
      const subNodes = createZeroMeridianRecord()
      const organs = resolveOrganRanks(state)
      const activeMeridian = getActiveSequentialMeridian(state)
      const toiCotInsightCost =
        state.toiCotLevel < MAX_TOI_COT_LEVEL
          ? computeBodyChapterStepCost('toi_cot', state.toiCotLevel + 1)
          : 0
      const meridianInsightCost = activeMeridian ? computeMeridianUpgradeCost(activeMeridian.targetRank) : 0
      const cuuChuyenInsightCost =
        state.cuuChuyenStep < MAX_CUU_CHUYEN_STEPS
          ? computeBodyChapterStepCost('cuu_chuyen', state.cuuChuyenStep + 1)
          : 0
      const nextOrganId = resolveTargetOrganId(state)
      const nguTangInsightCost = nextOrganId ? computeOrganUpgradeCost((organs[nextOrganId] ?? 0) + 1) : 0
      const kimCangInsightCost =
        state.kimCangLevel < MAX_KIM_CANG_LEVEL
          ? computeBodyChapterStepCost('kim_cang', state.kimCangLevel + 1)
          : 0
      const chapterLocks = evaluateBodyChapterLocks(state)
      return {
        toiCotLevel: state.toiCotLevel,
        cuuChuyenStep: state.cuuChuyenStep,
        nguTangStep: state.nguTangStep,
        organRanks: { ...organs },
        organResonanceTier: computeOrganResonanceTier(state),
        kimCangLevel: state.kimCangLevel,
        bodyExpPool: state.bodyExpPool,
        meridianRanks: { ...state.meridianRanks },
        meridianSubNodes: { ...subNodes },
        activeMeridianId: activeMeridian?.meridianId ?? null,
        meridiansUnlocked: state.toiCotLevel >= 6,
        chapterLocks,
        meridianPianxiangAlloc: { ...state.meridianPianxiangAlloc },
        meridianPianxiangTotals: computeMeridianPianxiangTotals(state),
        fullRankUpgradeCostPreview: computeMeridianUpgradeCost(1),
        insightCost: toiCotInsightCost,
        combatExpCost: computeBodyCombatExpCost(toiCotInsightCost),
        nextCosts: {
          toi_cot: { insightCost: toiCotInsightCost, combatExpCost: computeBodyCombatExpCost(toiCotInsightCost) },
          meridian: { insightCost: meridianInsightCost, combatExpCost: computeBodyCombatExpCost(meridianInsightCost) },
          cuu_chuyen: {
            insightCost: cuuChuyenInsightCost,
            combatExpCost: computeBodyCombatExpCost(cuuChuyenInsightCost),
          },
          ngu_tang: { insightCost: nguTangInsightCost, combatExpCost: computeBodyCombatExpCost(nguTangInsightCost) },
          kim_cang: { insightCost: kimCangInsightCost, combatExpCost: computeBodyCombatExpCost(kimCangInsightCost) },
        },
      }
    },
  }
}
