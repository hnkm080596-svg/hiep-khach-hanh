// Pluggable GameFeatureModule owning 5-Chapter Sequential Body Progression (v3.6):
// Ren Than 24 -> Ky Kinh 32 -> Cuu Chuyen 36 -> Ngu Khi 45 -> Hon Nguyen 54.
// Enforces atomic dual-currency (bodyExpPool + insightCurrent + combatExp) spend on upgrades.

import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  bodyChaptersV3StateSchema,
  buildBodyLayer1Contribution,
  checkCuuChuyenPrereq,
  checkKimCangPrereq,
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianResonanceTier,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  createInitialBodyChaptersV3State,
  createZeroMeridianRecord,
  evaluateBodyChapterLocks,
  getActiveSequentialMeridian,
  getActiveSequentialOrgan,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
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

function advanceToiCot(state: BodyChaptersV3State, ctx: KernelModuleContext): KernelCommandResult {
  if (state.toiCotLevel >= MAX_TOI_COT_LEVEL) return { ok: false, reason: 'chapter_capped_or_invalid' }
  const cost = computeBodyChapterStepCost('toi_cot', state.toiCotLevel + 1)
  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  state.toiCotLevel += 1
  ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 2 })
  return { ok: true, data: { toiCotLevel: state.toiCotLevel, ...pay } }
}

function advanceCuuChuyen(state: BodyChaptersV3State, ctx: KernelModuleContext): KernelCommandResult {
  const gate = checkCuuChuyenPrereq(state)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  const cost = computeBodyChapterStepCost('cuu_chuyen', state.cuuChuyenStep + 1)
  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  state.cuuChuyenStep += 1
  ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 2 })
  return { ok: true, data: { cuuChuyenStep: state.cuuChuyenStep, ...pay } }
}

function advanceNguTang(
  state: BodyChaptersV3State,
  ctx: KernelModuleContext,
  requestedOrganId?: string,
): KernelCommandResult {
  if (requestedOrganId !== undefined && !(ORGAN_IDS as readonly string[]).includes(requestedOrganId)) {
    return { ok: false, reason: 'invalid_organ_id' }
  }
  const validatedOrganId = requestedOrganId as OrganId | undefined
  const preview = upgradeOrganRank({ state: structuredClone(state), organId: validatedOrganId })
  if (!preview.ok || !preview.organId || !preview.newRank) return { ok: false, reason: preview.reason }
  const cost = computeOrganUpgradeCost(preview.newRank)
  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  const res = upgradeOrganRank({ state, organId: preview.organId })
  if (!res.ok) return { ok: false, reason: res.reason }
  ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 3 })
  return { ok: true, data: { organId: res.organId, newRank: res.newRank, nguTangStep: state.nguTangStep, ...pay } }
}

function advanceKimCang(state: BodyChaptersV3State, ctx: KernelModuleContext): KernelCommandResult {
  const gate = checkKimCangPrereq(state)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  const cost = computeBodyChapterStepCost('kim_cang', state.kimCangLevel + 1)
  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  state.kimCangLevel += 1
  ctx.emit('combat:telemetry', { kind: 'breakthrough_or_body', delta: 4 })
  return { ok: true, data: { kimCangLevel: state.kimCangLevel, ...pay } }
}

function advanceBodyChapter(
  state: BodyChaptersV3State,
  chapter: string,
  ctx: KernelModuleContext,
  requestedOrganId?: string,
): KernelCommandResult {
  if (chapter === 'toi_cot') return advanceToiCot(state, ctx)
  if (chapter === 'cuu_chuyen') return advanceCuuChuyen(state, ctx)
  if (chapter === 'ngu_tang') return advanceNguTang(state, ctx, requestedOrganId)
  if (chapter === 'kim_cang') return advanceKimCang(state, ctx)
  return { ok: false, reason: 'chapter_capped_or_invalid' }
}

function handleUpgradeMeridian(
  state: BodyChaptersV3State,
  requestedMeridianId: string | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (requestedMeridianId !== undefined && !(MERIDIAN_IDS as readonly string[]).includes(requestedMeridianId)) {
    return { ok: false, reason: 'invalid_meridian_id' }
  }
  const meridianId = requestedMeridianId as MeridianId | undefined
  const preview = upgradeMeridianRank({ state: structuredClone(state), meridianId })
  if (!preview.ok || !preview.meridianId || !preview.newRank) return { ok: false, reason: preview.reason }

  const cost = computeMeridianUpgradeCost(preview.newRank)
  const pay = debitBodyUpgradeCost(state, cost, ctx)
  if (!pay.ok) return { ok: false, reason: 'insufficient_insight_or_combat_exp' }
  const res = upgradeMeridianRank({ state, meridianId: preview.meridianId })
  if (res.ok) {
    ctx.emit('body:meridian_upgraded', { meridianId: res.meridianId, newRank: res.newRank })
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
    const rawId = typeof payload?.meridianId === 'string' ? payload.meridianId : undefined
    return handleUpgradeMeridian(state, rawId, ctx)
  }
  if (action === 'allocate_meridian_pianxiang') {
    return { ok: false, reason: 'dieu_khi_removed' }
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
      const activeOrgan = getActiveSequentialOrgan(state)
      const toiCotInsightCost =
        state.toiCotLevel < MAX_TOI_COT_LEVEL
          ? computeBodyChapterStepCost('toi_cot', state.toiCotLevel + 1)
          : 0
      const meridianInsightCost = activeMeridian ? computeMeridianUpgradeCost(activeMeridian.targetRank) : 0
      const cuuChuyenInsightCost =
        state.cuuChuyenStep < MAX_CUU_CHUYEN_STEPS
          ? computeBodyChapterStepCost('cuu_chuyen', state.cuuChuyenStep + 1)
          : 0
      const nguTangInsightCost = activeOrgan ? computeOrganUpgradeCost(activeOrgan.targetRank) : 0
      const kimCangInsightCost =
        state.kimCangLevel < MAX_HON_NGUYEN_STEPS
          ? computeBodyChapterStepCost('kim_cang', state.kimCangLevel + 1)
          : 0
      const chapterLocks = evaluateBodyChapterLocks(state)
      return {
        toiCotLevel: state.toiCotLevel,
        cuuChuyenStep: state.cuuChuyenStep,
        nguTangStep: state.nguTangStep,
        organRanks: { ...organs },
        organResonanceTier: computeOrganResonanceTier(state),
        meridianResonanceTier: computeMeridianResonanceTier(state),
        kimCangLevel: state.kimCangLevel,
        bodyExpPool: state.bodyExpPool,
        meridianRanks: { ...state.meridianRanks },
        meridianSubNodes: { ...subNodes },
        activeMeridianId: activeMeridian?.meridianId ?? null,
        activeOrganId: activeOrgan?.organId ?? null,
        meridiansUnlocked: state.toiCotLevel >= MAX_TOI_COT_LEVEL,
        chapterLocks,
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
