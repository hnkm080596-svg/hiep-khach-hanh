// Shared pour-visual channel and view-model builders for 5-Chapter Luyen The panel (v3.6).
// Strict sequential 24 -> 32 -> 36 -> 45 -> 54 unlock chain, Dai Chu Thien & Ngu Khi resonances,
// zero Dieu Khi / Ngu Tinh, and compact 2-column stat comparison (Next Step vs Current Total).

import type { InjectionKey } from 'vue'
import {
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianResonanceTier,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  countMeridianSteps,
  countOrganSteps,
  evaluateBodyChapterLocks,
  getActiveSequentialMeridian,
  getActiveSequentialOrgan,
  getCuuChuyenStepDelta,
  getHonNguyenStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_RANK,
  MAX_MERIDIAN_STEPS,
  MAX_NGU_TANG_STEPS,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_RESONANCE_MILESTONES,
  ORGAN_RESONANCE_MILESTONES,
  resolveHonNguyenStepMeta,
  resolveOrganRanks,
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
  readonly requiredSteps: number
  readonly maxSteps: number
  readonly shortLabel: string
  readonly label: string
  readonly requirementText: string
  readonly summary: string
  readonly statRows: readonly BodyDetailStatRow[]
  readonly done: boolean
}

export interface BodyDetailsViewModel {
  readonly title: string
  readonly identity: string
  readonly nextInCycleHint: string | null
  readonly progressLabel: string
  readonly progressPct: number
  readonly fillCur: number
  readonly fillCap: number
  readonly gainRows: readonly BodyDetailStatRow[]
  readonly totalRows: readonly BodyDetailStatRow[]
  readonly resonanceTitle: string | null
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
      'Cần hoàn tất 100% Rèn Thân ({progress}/{required})',
      { required: lock.required, progress: lock.progress, rank },
    )
  }
  if (reason === 'cuu_chuyen_locked_require_meridians') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.cuu_chuyen_locked_require_meridians',
      'Cần hoàn tất 100% Kỳ Kinh Bát Mạch ({progress}/{required})',
      { rank, progress: lock.progress, required: lock.required },
    )
  }
  if (reason === 'ngu_tang_locked_require_cuu_chuyen') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.ngu_tang_locked_require_cuu_chuyen',
      'Cần hoàn tất 100% Cửu Chuyển Chân Khí ({progress}/{required})',
      { required: lock.required, progress: lock.progress, rank },
    )
  }
  if (reason === 'kim_cang_locked_require_ngu_tang') {
    return trBodyWithFallback(
      t,
      te,
      'body.chapterLockReasons.kim_cang_locked_require_ngu_tang',
      'Cần hoàn tất 100% Ngũ Khí Quy Tạng ({progress}/{required})',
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
  regenMpTurnPct: 'v3.char.detailStats.regenMpTurnPct.label',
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

function stripMeridianSuffix(full: string): string {
  return full.replace(/\s+Mạch$/i, '').replace(/\s+Vessel$/i, '').replace(/\s+Channel$/i, '') || full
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
  const stageId = nextStep?.stageId ?? TOI_COT_STAGE_IDS[TOI_COT_STAGE_IDS.length - 1]!
  const tierRank = nextStep?.realmRank ?? 4
  const cost = capped ? 0 : computeBodyChapterStepCost('toi_cot', cur + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  return {
    title: `${t(`body.toiCotStages.${stageId}`)} · ${t('v3.char.meridianRankLabel', { rank: tierRank })}`,
    identity: `${t('body.bodyRefinement')} · ${t('v3.char.chapterProgress', { cur, max })}`,
    nextInCycleHint: null,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: nextStep ? formatDeltaRows(nextStep, t) : [],
    totalRows: formatDeltaRows(sumToiCotDeltas(cur), t),
    resonanceTitle: null,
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
    pourTargetId: stageId,
    pourVisualFromAbs: cur,
    pourVisualToAbs: capped ? cur : cur + 1,
  }
}

function buildMeridianResonanceChips(
  state: BodyChaptersV3State,
  t: TranslateFn,
  te?: KeyExistsFn,
): readonly BodyResonanceChip[] {
  const activeTier = computeMeridianResonanceTier(state)
  return MERIDIAN_RESONANCE_MILESTONES.map((m) => {
    const statRows = formatDeltaRows(m, t)
    return {
      id: m.id,
      tier: m.tier,
      requiredMinRank: m.requiredMinRank,
      requiredSteps: m.requiredSteps,
      maxSteps: MAX_MERIDIAN_STEPS,
      shortLabel: trBodyWithFallback(t, te, `body.meridianResonances.${m.id}`, `V${m.tier}`),
      label: trBodyWithFallback(t, te, `body.meridianResonanceFullNames.${m.id}`, m.id),
      requirementText: trBodyWithFallback(
        t,
        te,
        'body.meridianResonanceRankReq',
        'Yêu cầu cả 8 mạch đạt Bậc {rank} ({steps}/32)',
        { rank: m.requiredMinRank, steps: m.requiredSteps },
      ),
      summary: statRows.map((r) => `${r.label} ${r.value}`).join('\n'),
      statRows,
      done: activeTier >= m.tier,
    }
  })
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
  const activeNext = getActiveSequentialMeridian(state)
  const inspectedId = selectedMeridian
  const inspectedRank = state.meridianRanks[inspectedId] ?? 0
  const maxRank = MAX_MERIDIAN_RANK
  const inspectedCapped = inspectedRank >= maxRank
  const allCapped = activeNext === null
  const totalSteps = countMeridianSteps(state)
  const meridianLock = locks.meridian
  const lockedByRenThan = !meridianLock.unlocked

  // Action button and costs ALWAYS advance the next sequential meridian in the round.
  const cost = allCapped ? 0 : computeMeridianUpgradeCost(activeNext.targetRank)
  const combatExpCost = allCapped ? 0 : computeBodyCombatExpCost(cost)
  const nextName = activeNext ? t(`v3.meridians.${activeNext.meridianId}`) : null
  const nextShortName = nextName ? stripMeridianSuffix(nextName) : null

  const gainRows: BodyDetailStatRow[] = inspectedCapped
    ? []
    : formatDeltaRows(getMeridianRankDelta(inspectedId, inspectedRank + 1), t)
  const totalRows: BodyDetailStatRow[] = formatDeltaRows(sumSingleMeridianDeltas(inspectedId, inspectedRank), t)

  const lockMsg = lockedByRenThan ? resolveBodyChapterLockText(meridianLock, t, te) : null
  const gateHint = lockMsg
    ? lockMsg
    : allCapped
      ? t('body.chapterCappedHint')
      : inspectedCapped
        ? trBodyWithFallback(t, te, 'body.meridianCappedHint', 'Kinh mạch này đã đạt Bậc 4/4.')
        : null

  const actionBase = t('v3.char.upgradeMeridianBtn')
  const actionLabel =
    nextShortName && !allCapped
      ? trBodyWithFallback(t, te, 'body.actionAdvanceTarget', '{action} · {target}', {
          action: actionBase,
          target: nextShortName,
        })
      : actionBase

  return {
    title: t(`v3.meridians.${inspectedId}`),
    identity: `${t('body.meridians')} · ${t('v3.char.chapterProgress', { cur: totalSteps, max: MAX_MERIDIAN_STEPS })}`,
    nextInCycleHint:
      activeNext && activeNext.meridianId !== inspectedId && !lockedByRenThan
        ? trBodyWithFallback(t, te, 'body.nextInCycleHint', 'Bước kế: {name}', {
            name: `${t(`v3.meridians.${activeNext.meridianId}`)} (${t('v3.char.meridianRankLabel', { rank: activeNext.targetRank })})`,
          })
        : null,
    progressLabel: `${inspectedRank} / ${maxRank}`,
    progressPct: Math.min(100, Math.round((inspectedRank / maxRank) * 100)),
    fillCur: activeNext ? (state.meridianRanks[activeNext.meridianId] ?? 0) : maxRank,
    fillCap: maxRank,
    gainRows,
    totalRows,
    resonanceTitle: trBodyWithFallback(t, te, 'body.meridianResonancesTitle', 'Cộng Hưởng Đại Chu Thiên'),
    resonances: buildMeridianResonanceChips(state, t, te),
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel,
    actionDisabled: allCapped || lockedByRenThan || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: lockedByRenThan,
    lockTooltipReason: lockMsg,
    gateHint,
    pourTargetId: activeNext?.meridianId ?? inspectedId,
    pourVisualFromAbs: activeNext ? (state.meridianRanks[activeNext.meridianId] ?? 0) : maxRank,
    pourVisualToAbs: activeNext ? activeNext.targetRank : maxRank,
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
  const tier = cur <= 0 ? 1 : Math.min(4, Math.floor((cur - 1) / 9) + 1)
  const turn = cur <= 0 ? 0 : ((cur - 1) % 9) + 1
  const lockMsg = locked ? resolveBodyChapterLockText(cycleLock, t, te) : null
  const gateHint = lockMsg ?? (capped ? t('body.chapterCappedHint') : null)
  return {
    title: t('body.nineTurnsQi'),
    identity: trBodyWithFallback(t, te, 'body.cuuChuyenFloorTurnBadge', 'Tầng {tier} · Chuyển {turn}/9', {
      tier,
      turn,
    }),
    nextInCycleHint: null,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: capped ? [] : formatDeltaRows(getCuuChuyenStepDelta(cur + 1), t),
    totalRows: formatDeltaRows(sumCuuChuyenDeltas(cur), t),
    resonanceTitle: null,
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
  const activeNext = getActiveSequentialOrgan(state)
  const inspectedRank = organs[selectedOrgan] ?? 0
  const maxOrganRank = MAX_ORGAN_RANK
  const inspectedCapped = inspectedRank >= maxOrganRank
  const allOrgansMaxed = activeNext === null
  const coreLock = locks.ngu_tang
  const lockedByCuuChuyen = !coreLock.unlocked
  const cost = allOrgansMaxed ? 0 : computeOrganUpgradeCost(activeNext.targetRank)
  const combatExpCost = allOrgansMaxed ? 0 : computeBodyCombatExpCost(cost)
  const resonanceTier = computeOrganResonanceTier(state)
  const totalOrganSteps = countOrganSteps(state)
  const lockMsg = lockedByCuuChuyen ? resolveBodyChapterLockText(coreLock, t, te) : null
  const gateHint = lockMsg
    ? lockMsg
    : allOrgansMaxed
      ? t('body.chapterCappedHint')
      : inspectedCapped
        ? trBodyWithFallback(t, te, 'body.organCappedHint', 'Tạng đã đạt Vòng 9/9.')
        : null

  const actionBase = t('body.practiceBtn')
  const actionLabel =
    activeNext && !allOrgansMaxed
      ? trBodyWithFallback(t, te, 'body.actionAdvanceTarget', '{action} · {target}', {
          action: actionBase,
          target: t(`body.organs.${activeNext.organId}`),
        })
      : actionBase

  return {
    title: t(`body.organs.${selectedOrgan}`),
    identity: `${t('body.fiveOrgans')} · ${t('v3.char.chapterProgress', { cur: totalOrganSteps, max: MAX_NGU_TANG_STEPS })}`,
    nextInCycleHint:
      activeNext && activeNext.organId !== selectedOrgan && !lockedByCuuChuyen
        ? trBodyWithFallback(t, te, 'body.nextInCycleHint', 'Bước kế: {name}', {
            name: `${t(`body.organs.${activeNext.organId}`)} (${activeNext.targetRank}/${maxOrganRank})`,
          })
        : null,
    progressLabel: `${inspectedRank} / ${maxOrganRank}`,
    progressPct: Math.min(100, Math.round((inspectedRank / maxOrganRank) * 100)),
    fillCur: activeNext ? (organs[activeNext.organId] ?? 0) : maxOrganRank,
    fillCap: maxOrganRank,
    gainRows: inspectedCapped ? [] : formatDeltaRows(getOrganRankDelta(selectedOrgan, inspectedRank + 1), t),
    totalRows: formatDeltaRows(sumSingleOrganDeltas(selectedOrgan, inspectedRank), t),
    resonanceTitle: t('body.resonancesTitle'),
    resonances: ORGAN_RESONANCE_MILESTONES.map((m) => {
      const statRows = formatDeltaRows(m, t)
      return {
        id: m.id,
        tier: m.tier,
        requiredMinRank: m.requiredMinRank,
        requiredSteps: m.requiredSteps,
        maxSteps: MAX_NGU_TANG_STEPS,
        shortLabel: trBodyWithFallback(t, te, `body.organResonanceShort.${m.id}`, t(`body.organResonances.${m.id}`)),
        label: t(`body.organResonances.${m.id}`),
        requirementText: trBodyWithFallback(
          t,
          te,
          'body.resonanceRankReq',
          'Yêu cầu cả 5 tạng đạt Vòng {rank} ({steps}/45)',
          { rank: m.requiredMinRank, steps: m.requiredSteps },
        ),
        summary: statRows.map((r) => `${r.label} ${r.value}`).join('\n'),
        statRows,
        done: resonanceTier >= m.tier,
      }
    }),
    cost,
    insightCost: cost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel,
    actionDisabled: allOrgansMaxed || lockedByCuuChuyen || available < cost || availableCombatExp < combatExpCost,
    isLockedByGate: lockedByCuuChuyen,
    lockTooltipReason: lockMsg,
    gateHint,
    pourTargetId: activeNext?.organId ?? selectedOrgan,
    pourVisualFromAbs: totalOrganSteps,
    pourVisualToAbs: allOrgansMaxed ? totalOrganSteps : totalOrganSteps + 1,
  }
}

function buildHonNguyenView(
  state: BodyChaptersV3State,
  available: number,
  availableCombatExp: number,
  locks: BodyChaptersLockSummary,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailsViewModel {
  const cur = state.kimCangLevel
  const max = Math.max(1, MAX_HON_NGUYEN_STEPS)
  const capped = cur >= max
  const hnLock = locks.kim_cang
  const locked = !hnLock.unlocked
  const cost = capped ? 0 : computeBodyChapterStepCost('kim_cang', cur + 1)
  const combatExpCost = capped ? 0 : computeBodyCombatExpCost(cost)
  const lockMsg = locked ? resolveBodyChapterLockText(hnLock, t, te) : null
  const gateHint = lockMsg ?? (capped ? t('body.chapterCappedHint') : null)
  const nextMeta = capped ? resolveHonNguyenStepMeta(max) : resolveHonNguyenStepMeta(cur + 1)
  const ringLabel = trBodyWithFallback(t, te, `body.honNguyenRings.${nextMeta.ringId}`, nextMeta.ringId)
  const wordLabel = trBodyWithFallback(t, te, `body.honNguyenWords.${nextMeta.wordId}`, nextMeta.wordId)
  const identity = capped
    ? trBodyWithFallback(t, te, 'body.honNguyenTierBadge', 'Bậc {tier}/9 · {cur}/54', { tier: 9, cur })
    : trBodyWithFallback(t, te, 'body.honNguyenRingProgress', '{ring} · {word} ({stepInRing}/{ringSize})', {
        ring: `${ringLabel} (${nextMeta.tier}/9)`,
        word: wordLabel,
        stepInRing: nextMeta.stepInRing,
        ringSize: nextMeta.ringSize,
      })

  return {
    title: trBodyWithFallback(t, te, 'body.kimCangFullTitle', 'Hỗn Nguyên Cửu Trùng'),
    identity,
    nextInCycleHint: null,
    progressLabel: `${cur} / ${max}`,
    progressPct: Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    gainRows: capped ? [] : formatDeltaRows(getHonNguyenStepDelta(cur + 1), t),
    totalRows: formatDeltaRows(sumKimCangDeltas(cur), t),
    resonanceTitle: null,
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
    return buildHonNguyenView(input.state, available, availableCombatExp, locks, input.t, input.te)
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
