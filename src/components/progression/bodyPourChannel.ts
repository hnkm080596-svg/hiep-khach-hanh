// Shared pour-visual channel and view-model builders for 5-Chapter Luyen The panel (v3.5).

import type { InjectionKey } from 'vue'
import {
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  evaluateBodyChapterLocks,
  getCuuChuyenStepDelta,
  getKimCangStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  MAX_CUU_CHUYEN_STEPS,
  MAX_KIM_CANG_LEVEL,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  ORGAN_IDS,
  ORGAN_RESONANCE_MILESTONES,
  resolveOrganRanks,
  sumAllMeridianDeltas,
  sumCuuChuyenDeltas,
  sumKimCangDeltas,
  sumSingleMeridianDeltas,
  sumSingleOrganDeltas,
  sumToiCotDeltas,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  type BodyChapterLockInfo,
  type BodyChaptersLockSummary,
  type BodyChaptersV3State,
  type BodyStatDelta,
  type MeridianId,
  type OrganId,
} from '@/core/body/BodyMeridiansV3'
import type { RealmId } from '@/core/foundation/realm'

export type BodyChapterKey = 'refinement' | 'meridian' | 'cycle' | 'core' | 'kim_cang'

export interface BodyPourSpec {
  readonly id: number
  readonly chapter: BodyChapterKey
  readonly targetId: string
  readonly haveFrom: number
  readonly haveTo: number
  readonly consumed: number
  readonly combatExpHaveFrom: number
  readonly combatExpHaveTo: number
  readonly combatExpConsumed: number
  readonly fillFrom: number
  readonly fillTo: number
  readonly cap: number
  readonly visualFromAbs: number
  readonly visualToAbs: number
}

export interface BodyPourVisualState {
  spec: BodyPourSpec | null
  progressAbs: number
}

export const BODY_POUR_VISUAL: InjectionKey<BodyPourVisualState> = Symbol('bodyPourVisual')

export interface BodyDetailStatRow {
  readonly statKey?: string
  readonly label: string
  readonly value: string
}

export interface BodyResonanceChip {
  readonly id: string
  readonly tier: 1 | 2 | 3 | 4
  readonly requiredMinRank: number
  readonly label: string
  readonly summary: string
  readonly statRows: readonly BodyDetailStatRow[]
  readonly done: boolean
}

export interface BodyDetailsViewModel {
  readonly title: string
  readonly identity: string
  readonly progressLabel: string
  readonly progressPct: number
  readonly fillCur: number
  readonly fillCap: number
  readonly gainRows: readonly BodyDetailStatRow[]
  readonly totalRows: readonly BodyDetailStatRow[]
  readonly resonances: readonly BodyResonanceChip[]
  readonly cost: number
  readonly insightCost: number
  readonly combatExpCost: number
  readonly available: number
  readonly availableCombatExp: number
  readonly actionLabel: string
  readonly actionDisabled: boolean
  readonly isLockedByGate: boolean
  readonly lockTooltipReason: string | null
  readonly gateHint: string | null
  readonly showDieuKhi: boolean
  readonly pourTargetId: string
  readonly pourVisualFromAbs: number
  readonly pourVisualToAbs: number
}

type TranslateFn = (key: string, params?: Record<string, unknown>) => string
type KeyExistsFn = (key: string) => boolean

function formatFallbackTemplate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`))
}

export function trBodyWithFallback(
  t: TranslateFn,
  te: KeyExistsFn | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  if (te?.(key)) return params ? t(key, params) : t(key)
  return formatFallbackTemplate(fallback, params)
}

export function resolveBodyChapterLockText(
  lock: BodyChapterLockInfo,
  t: TranslateFn,
  te?: KeyExistsFn,
): string | null {
  const reason = lock.nextLockReason
  if (!reason) return null
  const rank = lock.nextTargetRank ?? 1
  if (reason === 'meridians_locked_require_toi_cot') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.meridians_locked_require_toi_cot',
      'Cần Tôi Cốt đạt cấp {required} ({progress}/{required}) để mở Kỳ Kinh Bát Mạch',
      { required: lock.required, progress: lock.progress, rank },
    )
  }
  if (reason === 'cuu_chuyen_locked_require_meridians') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.cuu_chuyen_locked_require_meridians',
      'Cần cả 8 Kỳ Kinh đạt tối thiểu Bậc 1 ({progress}/{required})',
      { rank, progress: lock.progress, required: lock.required },
    )
  }
  if (reason === 'ngu_tang_locked_require_cuu_chuyen') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.ngu_tang_locked_require_cuu_chuyen',
      'Cần Cửu Chuyển đạt cấp {required} ({progress}/{required}) để mở Ngũ Khí Quy Tạng',
      { required: lock.required, progress: lock.progress, rank },
    )
  }
  if (reason === 'kim_cang_locked_require_ngu_tang') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.kim_cang_locked_require_ngu_tang',
      'Cần Ngũ Khí Quy Tạng đều đạt Bậc 3 ({progress}/{required})',
      { progress: lock.progress, required: lock.required },
    )
  }
  return reason
}

const STAT_LABEL_KEYS: Readonly<Record<string, string>> = {
  tiLi: 'v3.stats.tiLi',
  shenFa: 'v3.stats.shenFa',
  genGu: 'v3.stats.genGu',
  neiLi: 'v3.stats.neiLi',
  zhiJue: 'v3.stats.zhiJue',
  jingJue: 'v3.stats.jingJue',
  maxHp: 'v3.char.detailStats.maxHp.label',
  maxMp: 'v3.char.detailStats.maxMp.label',
  blockRating: 'v3.char.detailStats.blockRating.label',
  accuracy: 'v3.char.detailStats.accuracy.label',
  critRate: 'v3.char.detailStats.critRate.label',
  dodgeRate: 'v3.char.detailStats.dodgeRate.label',
  externalDamageBonusPct: 'v3.char.detailStats.externalDamageBonusPct.label',
  internalDamageBonusPct: 'v3.char.detailStats.internalDamageBonusPct.label',
  allDamageBonusPct: 'v3.char.detailStats.allDamageBonusPct.label',
  neiDefenceAddRate: 'v3.char.detailStats.neiDefence.label',
  damageTakenReductionPct: 'v3.char.detailStats.damageTakenReductionPct.label',
  healingEffectiveness: 'v3.char.detailStats.healingEffectiveness.label',
  regenHpTurnPct: 'v3.char.detailStats.regenHpTurnPct.label',
  mpCostReductionRate: 'v3.char.detailStats.mpCostReductionRate.label',
  battleStaminaRegenBonus: 'v3.char.detailStats.battleStaminaRegenPerSec.label',
}

function appendFlatDeltaRows(
  rows: BodyDetailStatRow[],
  flatStats: NonNullable<BodyStatDelta['flatStats']>,
  t: TranslateFn,
): void {
  for (const [k, raw] of Object.entries(flatStats)) {
    if (!Number.isFinite(raw) || raw <= 0) continue
    const label = STAT_LABEL_KEYS[k] ? t(STAT_LABEL_KEYS[k]!) : k
    if (k === 'battleStaminaRegenBonus') {
      rows.push({ statKey: k, label, value: `+${Number(raw.toFixed(2))}/s` })
      continue
    }
    const val = Number(raw.toFixed(2))
    rows.push({ statKey: k, label, value: `+${Number.isInteger(val) ? val : val.toFixed(1)}` })
  }
}

function appendPctDeltaRows(
  rows: BodyDetailStatRow[],
  pctStats: NonNullable<BodyStatDelta['pctStats']>,
  t: TranslateFn,
): void {
  for (const [k, raw] of Object.entries(pctStats)) {
    if (!Number.isFinite(raw) || raw <= 0) continue
    const pct = Number((raw * 100).toFixed(2))
    if (pct <= 0) continue
    const label = STAT_LABEL_KEYS[k] ? t(STAT_LABEL_KEYS[k]!) : k
    rows.push({ statKey: k, label, value: `+${Number(pct.toFixed(2))}%` })
  }
}

function formatDeltaRows(delta: BodyStatDelta, t: TranslateFn): BodyDetailStatRow[] {
  const rows: BodyDetailStatRow[] = []
  if (delta.flatStats) appendFlatDeltaRows(rows, delta.flatStats, t)
  if (delta.pctStats) appendPctDeltaRows(rows, delta.pctStats, t)
  return rows
}

function buildRefinementView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  t: TranslateFn,
): BodyDetailsViewModel {
  const cur = state.toiCotLevel
  const max = Math.max(1, MAX_TOI_COT_LEVEL)
  const capped = cur >= max
  const nextStep = capped ? null : TOI_COT_STEPS_24[cur] ?? null
  const stageId = nextStep?.stageId ?? TOI_COT_STAGE_IDS[(Math.max(1, cur) - 1) % 6]!
  const tierRank = nextStep?.realmRank ?? 4
  const cost = capped ? 0 : computeBodyChapterStepCost('toi_cot', cur + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  return {
    title: `${t(`body.toiCotStages.${stageId}`)} · ${t('v3.char.meridianRankLabel', { rank: tierRank })}`,
    identity: `${t('body.bodyRefinement')} · ${t('v3.char.chapterProgress', { cur, max })}`,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: nextStep ? formatDeltaRows(nextStep, t) : [],
    totalRows: formatDeltaRows(sumToiCotDeltas(cur), t),
    resonances: [],
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel: t('body.practiceBtn'),
    actionDisabled: capped || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: false,
    lockTooltipReason: null,
    gateHint: capped ? t('body.chapterCappedHint') : null,
    showDieuKhi: false,
    pourTargetId: stageId,
    pourVisualFromAbs: cur,
    pourVisualToAbs: capped ? cur : cur + 1,
  }
}

function buildMeridianView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  selectedMeridian: MeridianId,
  locks: BodyChaptersLockSummary,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailsViewModel {
  const targetId = selectedMeridian
  const curRank = state.meridianRanks[targetId] ?? 0
  const maxRank = MAX_MERIDIAN_RANK
  const capped = curRank >= maxRank
  const allCapped = MERIDIAN_IDS.every((id) => (state.meridianRanks[id] ?? 0) >= maxRank)
  const meridianLock = locks.meridian
  const lockedByToiCot = !meridianLock.unlocked
  const cost = capped ? 0 : computeMeridianUpgradeCost(curRank + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  const alloc = state.meridianPianxiangAlloc[targetId] ?? 'yang'
  const openedCount = MERIDIAN_IDS.filter((id) => (state.meridianRanks[id] ?? 0) >= 1).length
  const anyUnlockedForDieuKhi = MERIDIAN_IDS.some((id) => (state.meridianRanks[id] ?? 0) > 0)

  const gainRows: BodyDetailStatRow[] = capped
    ? []
    : [
        ...formatDeltaRows(getMeridianRankDelta(targetId, curRank + 1), t),
        { label: t(`v3.pianxiang.${alloc}`), value: '+1' },
      ]

  const totalRows: BodyDetailStatRow[] = allCapped
    ? [
        { label: t('v3.char.meridianRankLabel', { rank: maxRank }), value: `${maxRank} / ${maxRank}` },
        ...formatDeltaRows(sumAllMeridianDeltas(state), t),
      ]
    : [
        { label: t(`v3.meridians.${targetId}`), value: `${curRank} / ${maxRank}` },
        ...(curRank > 0 ? [{ label: t(`v3.pianxiang.${alloc}`), value: `+${curRank}` }] : []),
        ...formatDeltaRows(sumSingleMeridianDeltas(targetId, curRank), t),
      ]

  const lockMsg = lockedByToiCot ? resolveBodyChapterLockText(meridianLock, t, te) : null
  const gateHint = lockMsg
    ? lockMsg
    : allCapped
      ? t('body.chapterCappedHint')
      : capped
        ? trBodyWithFallback(t, te, 'body.meridianCappedHint', 'Kinh mạch này đã đạt Bậc 4/4.')
        : null

  return {
    title: t(`v3.meridians.${targetId}`),
    identity: `${t('body.meridians')} · ${openedCount}/${MERIDIAN_IDS.length}`,
    progressLabel: `${curRank} / ${maxRank}`,
    progressPct: Math.min(100, Math.round((curRank / maxRank) * 100)),
    fillCur: curRank,
    fillCap: maxRank,
    gainRows,
    totalRows,
    resonances: [],
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel: t('v3.char.upgradeMeridianBtn'),
    actionDisabled: capped || lockedByToiCot || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: lockedByToiCot,
    lockTooltipReason: lockMsg,
    gateHint,
    showDieuKhi: anyUnlockedForDieuKhi,
    pourTargetId: targetId,
    pourVisualFromAbs: curRank,
    pourVisualToAbs: capped ? curRank : curRank + 1,
  }
}

function buildCycleView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  locks: BodyChaptersLockSummary,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailsViewModel {
  const cur = state.cuuChuyenStep
  const max = Math.max(1, MAX_CUU_CHUYEN_STEPS)
  const capped = cur >= max
  const cycleLock = locks.cuu_chuyen
  const locked = !cycleLock.unlocked
  const cost = capped ? 0 : computeBodyChapterStepCost('cuu_chuyen', cur + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  const tierRank = cur <= 0 ? 1 : Math.min(4, Math.floor((cur - 1) / 9) + 1)
  const lockMsg = locked ? resolveBodyChapterLockText(cycleLock, t, te) : null
  const gateHint = lockMsg ?? (capped ? t('body.chapterCappedHint') : null)
  return {
    title: t('body.nineTurnsQi'),
    identity: `${t('v3.char.meridianRankLabel', { rank: tierRank })} · ${t('v3.char.chapterProgress', { cur, max })}`,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: capped ? [] : formatDeltaRows(getCuuChuyenStepDelta(cur + 1), t),
    totalRows: formatDeltaRows(sumCuuChuyenDeltas(cur), t),
    resonances: [],
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel: t('body.practiceBtn'),
    actionDisabled: capped || locked || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: locked,
    lockTooltipReason: lockMsg,
    gateHint,
    showDieuKhi: false,
    pourTargetId: 'cycle',
    pourVisualFromAbs: cur,
    pourVisualToAbs: capped ? cur : cur + 1,
  }
}

function buildCoreView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  selectedOrgan: OrganId,
  locks: BodyChaptersLockSummary,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailsViewModel {
  const organs = resolveOrganRanks(state)
  const organRank = organs[selectedOrgan] ?? 0
  const maxOrganRank = MAX_ORGAN_RANK
  const capped = organRank >= maxOrganRank
  const allOrgansMaxed = ORGAN_IDS.every((id) => (organs[id] ?? 0) >= maxOrganRank)
  const coreLock = locks.ngu_tang
  const lockedByCuuChuyen = !coreLock.unlocked
  const targetRank = organRank + 1
  const cost = capped ? 0 : computeOrganUpgradeCost(targetRank)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  const resonanceTier = computeOrganResonanceTier(state)
  const totalOrganSteps = ORGAN_IDS.reduce((s, id) => s + organs[id], 0)
  const lockMsg = lockedByCuuChuyen ? resolveBodyChapterLockText(coreLock, t, te) : null
  const gateHint = lockMsg
    ? lockMsg
    : allOrgansMaxed
      ? t('body.chapterCappedHint')
      : capped
        ? trBodyWithFallback(t, te, 'body.organCappedHint', 'Tạng đã đạt Bậc 4/4.')
        : null
  return {
    title: t(`body.organs.${selectedOrgan}`),
    identity: `${t('body.fiveOrgans')} · ${t('v3.char.chapterProgress', { cur: totalOrganSteps, max: ORGAN_IDS.length * maxOrganRank })}`,
    progressLabel: `${organRank} / ${maxOrganRank}`,
    progressPct: Math.min(100, Math.round((organRank / Math.max(1, maxOrganRank)) * 100)),
    fillCur: organRank,
    fillCap: maxOrganRank,
    gainRows: capped ? [] : formatDeltaRows(getOrganRankDelta(selectedOrgan, targetRank), t),
    totalRows: formatDeltaRows(sumSingleOrganDeltas(selectedOrgan, organRank), t),
    resonances: ORGAN_RESONANCE_MILESTONES.map((m) => {
      const statRows = formatDeltaRows(m, t)
      return {
        id: m.id,
        tier: m.tier,
        requiredMinRank: m.requiredMinRank,
        label: t(`body.organResonances.${m.id}`),
        summary: statRows.map((r) => `${r.label} ${r.value}`).join(' · '),
        statRows,
        done: resonanceTier >= m.tier,
      }
    }),
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel: t('body.practiceBtn'),
    actionDisabled: capped || lockedByCuuChuyen || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: lockedByCuuChuyen,
    lockTooltipReason: lockMsg,
    gateHint,
    showDieuKhi: false,
    pourTargetId: selectedOrgan,
    pourVisualFromAbs: totalOrganSteps,
    pourVisualToAbs: capped ? totalOrganSteps : totalOrganSteps + 1,
  }
}

function buildKimCangView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  locks: BodyChaptersLockSummary,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailsViewModel {
  const cur = state.kimCangLevel
  const max = Math.max(1, MAX_KIM_CANG_LEVEL)
  const capped = cur >= max
  const kcLock = locks.kim_cang
  const locked = !kcLock.unlocked
  const cost = capped ? 0 : computeBodyChapterStepCost('kim_cang', cur + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  const lockMsg = locked ? resolveBodyChapterLockText(kcLock, t, te) : null
  const gateHint = lockMsg ?? (capped ? t('body.chapterCappedHint') : null)
  return {
    title: trBodyWithFallback(t, te, 'body.kimCangFullTitle', 'Bất Hoại Kim Cang'),
    identity: `${t('body.kimCangDesc')} · ${t('v3.char.chapterProgress', { cur, max })}`,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: capped ? [] : formatDeltaRows(getKimCangStepDelta(cur + 1), t),
    totalRows: formatDeltaRows(sumKimCangDeltas(cur), t),
    resonances: [],
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel: t('body.practiceBtn'),
    actionDisabled: capped || locked || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: locked,
    lockTooltipReason: lockMsg,
    gateHint,
    showDieuKhi: false,
    pourTargetId: 'kim_cang',
    pourVisualFromAbs: cur,
    pourVisualToAbs: capped ? cur : cur + 1,
  }
}

export function buildBodyChapterDetailsView(input: {
  readonly chapter: BodyChapterKey
  readonly realmId?: RealmId
  readonly state: BodyChaptersV3State
  readonly insight: number
  readonly combatExp?: number
  readonly selectedMeridian: MeridianId
  readonly selectedOrgan: OrganId
  readonly chapterLocks?: BodyChaptersLockSummary | null
  readonly t: TranslateFn
  readonly te?: KeyExistsFn
}): BodyDetailsViewModel {
  const available = Math.floor(input.insight + input.state.bodyExpPool)
  const availableCombatExp = Math.floor(Math.max(0, input.combatExp ?? 0))
  const locks = input.chapterLocks ?? evaluateBodyChapterLocks(input.state)
  if (input.chapter === 'refinement') {
    return buildRefinementView(input.state, available, availableCombatExp, input.t)
  }
  if (input.chapter === 'meridian') {
    return buildMeridianView(
      input.state,
      available,
      availableCombatExp,
      input.selectedMeridian,
      locks,
      input.t,
      input.te,
    )
  }
  if (input.chapter === 'cycle') {
    return buildCycleView(input.state, available, availableCombatExp, locks, input.t, input.te)
  }
  if (input.chapter === 'kim_cang') {
    return buildKimCangView(input.state, available, availableCombatExp, locks, input.t, input.te)
  }
  return buildCoreView(
    input.state,
    available,
    availableCombatExp,
    input.selectedOrgan,
    locks,
    input.t,
    input.te,
  )
}
