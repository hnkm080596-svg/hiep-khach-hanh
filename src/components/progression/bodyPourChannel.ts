// Shared pour-visual channel and frontier + grand-total view-model builders for 5-Chapter Luyen The panel (v3.6).
// Details card strictly tracks the active progression frontier point, chapter progress bar (%), and merged 4-group stats.

import type { InjectionKey } from 'vue'
import {
  buildBodyLayer1Contribution,
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianUpgradeCost,
  computeOrganUpgradeCost,
  countMeridianSteps,
  countOrganSteps,
  getActiveSequentialMeridian,
  getActiveSequentialOrgan,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_STEPS,
  MAX_NGU_TANG_STEPS,
  MAX_TOI_COT_LEVEL,
  resolveHonNguyenStepMeta,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  type BodyChapterLockInfo,
  type BodyChaptersV3State,
} from '@/core/body/BodyMeridiansV3'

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
  readonly statKey: string
  readonly label: string
  readonly value: string
}

export type BodyStatGroupId = 'luc_can' | 'vitality' | 'offense' | 'defense'

export interface BodyStatGroup {
  readonly id: BodyStatGroupId
  readonly title: string
  readonly rows: readonly BodyDetailStatRow[]
}

export interface BodyFrontierDetailsViewModel {
  readonly frontierChapter: BodyChapterKey
  readonly title: string
  readonly progressPct: number
  readonly fillCur: number
  readonly fillCap: number
  readonly statGroups: readonly BodyStatGroup[]
  readonly allMaxed: boolean
  readonly insightCost: number
  readonly combatExpCost: number
  readonly available: number
  readonly availableCombatExp: number
  readonly actionLabel: string
  readonly actionDisabled: boolean
  readonly pourTargetId: string
  readonly pourVisualFromAbs: number
  readonly pourVisualToAbs: number
}

type TranslateFn = (key: string, params?: Record<string, unknown>) => string
type KeyExistsFn = (key: string) => boolean

const STAT_GROUPS_ORDER: readonly {
  readonly id: BodyStatGroupId
  readonly fallbackTitle: string
  readonly keys: readonly string[]
}[] = [
  {
    id: 'luc_can',
    fallbackTitle: 'Lục Căn',
    keys: ['tiLi', 'shenFa', 'genGu', 'neiLi', 'zhiJue', 'jingJue'],
  },
  {
    id: 'vitality',
    fallbackTitle: 'Khí Huyết & Hồi Phục',
    keys: [
      'maxHp',
      'maxMp',
      'regenHpTurnPct',
      'regenMpTurnPct',
      'healingEffectiveness',
      'mpCostReductionRate',
      'battleStaminaRegenBonus',
    ],
  },
  {
    id: 'offense',
    fallbackTitle: 'Công Kích',
    keys: ['externalDamageBonusPct', 'internalDamageBonusPct', 'allDamageBonusPct', 'critRate', 'accuracy'],
  },
  {
    id: 'defense',
    fallbackTitle: 'Phòng Thủ',
    keys: ['blockRating', 'dodgeRate', 'neiDefenceAddRate', 'damageTakenReductionPct'],
  },
]

const SHORT_STAT_FALLBACKS: Readonly<Record<string, string>> = {
  maxHp: 'Khí Huyết',
  maxMp: 'Nội Lực',
  regenHpTurnPct: 'Hồi Huyết',
  regenMpTurnPct: 'Hồi Nội',
  healingEffectiveness: 'Hồi Phục',
  mpCostReductionRate: 'Giảm Hao Nội',
  battleStaminaRegenBonus: 'Hồi Thể Khí',
  externalDamageBonusPct: 'Ngoại Thương',
  internalDamageBonusPct: 'Nội Thương',
  allDamageBonusPct: 'Toàn Thương',
  critRate: 'Bạo Kích',
  accuracy: 'Chính Xác',
  blockRating: 'Đỡ Đòn',
  dodgeRate: 'Né Tránh',
  neiDefenceAddRate: 'Hộ Thể',
  damageTakenReductionPct: 'Giảm ST Nhận',
}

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

export function resolveCleanBodyChapterLockText(
  lock: BodyChapterLockInfo,
  t: TranslateFn,
  te?: KeyExistsFn,
): string | null {
  const reason = lock.nextLockReason
  if (!reason) return null
  if (reason === 'meridians_locked_require_toi_cot') {
    return trBodyWithFallback(t, te, `body.chapterLockClean.${reason}`, 'Cần hoàn tất Rèn Thân để mở')
  }
  if (reason === 'cuu_chuyen_locked_require_meridians') {
    return trBodyWithFallback(t, te, `body.chapterLockClean.${reason}`, 'Cần hoàn tất Kỳ Kinh để mở')
  }
  if (reason === 'ngu_tang_locked_require_cuu_chuyen') {
    return trBodyWithFallback(t, te, `body.chapterLockClean.${reason}`, 'Cần hoàn tất Cửu Chuyển để mở')
  }
  if (reason === 'kim_cang_locked_require_ngu_tang') {
    return trBodyWithFallback(t, te, `body.chapterLockClean.${reason}`, 'Cần hoàn tất Ngũ Khí để mở')
  }
  return reason
}

export function resolveActiveBodyFrontier(state: BodyChaptersV3State): BodyChapterKey {
  if (state.toiCotLevel < MAX_TOI_COT_LEVEL) return 'refinement'
  if (getActiveSequentialMeridian(state) !== null) return 'meridian'
  if (state.cuuChuyenStep < MAX_CUU_CHUYEN_STEPS) return 'cycle'
  if (getActiveSequentialOrgan(state) !== null) return 'core'
  return 'kim_cang'
}

function formatGrandStatRow(
  statKey: string,
  groupId: BodyStatGroupId,
  flatStats: Readonly<Partial<Record<string, number>>>,
  pctStats: Readonly<Partial<Record<string, number>>>,
  t: TranslateFn,
  te?: KeyExistsFn,
): BodyDetailStatRow | null {
  const resolveLabel = () =>
    groupId === 'luc_can'
      ? t(`v3.stats.${statKey}`)
      : trBodyWithFallback(t, te, `body.shortStats.${statKey}`, SHORT_STAT_FALLBACKS[statKey] ?? statKey)

  const flatRaw = flatStats[statKey]
  if (typeof flatRaw === 'number' && Number.isFinite(flatRaw) && flatRaw > 0) {
    if (statKey === 'battleStaminaRegenBonus') {
      return { statKey, label: resolveLabel(), value: `+${Number(flatRaw.toFixed(2))}/s` }
    }
    const rounded = Number(flatRaw.toFixed(2))
    return { statKey, label: resolveLabel(), value: `+${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}` }
  }

  const pctRaw = pctStats[statKey]
  if (typeof pctRaw === 'number' && Number.isFinite(pctRaw) && pctRaw > 0) {
    const pct = Number((pctRaw * 100).toFixed(2))
    if (pct > 0) {
      return { statKey, label: resolveLabel(), value: `+${Number(pct.toFixed(2))}%` }
    }
  }
  return null
}

function buildBodyGrandTotalGroups(
  state: BodyChaptersV3State,
  t: TranslateFn,
  te?: KeyExistsFn,
): readonly BodyStatGroup[] {
  const merged = buildBodyLayer1Contribution(state)
  const flatStats = merged.flatStats ?? {}
  const pctStats = merged.pctStats ?? {}
  const groups: BodyStatGroup[] = []

  for (const spec of STAT_GROUPS_ORDER) {
    const rows: BodyDetailStatRow[] = []
    for (const statKey of spec.keys) {
      const row = formatGrandStatRow(statKey, spec.id, flatStats, pctStats, t, te)
      if (row) rows.push(row)
    }
    if (rows.length > 0) {
      groups.push({
        id: spec.id,
        title: trBodyWithFallback(t, te, `body.statGroups.${spec.id}`, spec.fallbackTitle),
        rows,
      })
    }
  }
  return groups
}

export function buildBodyFrontierDetailsView(input: {
  readonly state: BodyChaptersV3State
  readonly insight: number
  readonly combatExp?: number
  readonly t: TranslateFn
  readonly te?: KeyExistsFn
}): BodyFrontierDetailsViewModel {
  const { state, t, te } = input
  const available = Math.floor(input.insight + state.bodyExpPool)
  const availableCombatExp = Math.floor(Math.max(0, input.combatExp ?? 0))
  const statGroups = buildBodyGrandTotalGroups(state, t, te)
  const frontierChapter = resolveActiveBodyFrontier(state)
  const actionLabel = t('body.practiceBtn')

  if (frontierChapter === 'refinement') {
    const cur = state.toiCotLevel
    const max = Math.max(1, MAX_TOI_COT_LEVEL)
    const nextSpec = TOI_COT_STEPS_24[cur] ?? TOI_COT_STEPS_24[TOI_COT_STEPS_24.length - 1]!
    const stageId = nextSpec?.stageId ?? TOI_COT_STAGE_IDS[0]!
    const insightCost = computeBodyChapterStepCost('toi_cot', cur + 1)
    const combatExpCost = computeBodyCombatExpCost(insightCost)
    return {
      frontierChapter,
      title: `${t('body.bodyRefinement')} · ${t(`body.toiCotStages.${stageId}`)}`,
      progressPct: Math.min(100, Math.round((cur / max) * 100)),
      fillCur: cur,
      fillCap: max,
      statGroups,
      allMaxed: false,
      insightCost,
      combatExpCost,
      available,
      availableCombatExp,
      actionLabel,
      actionDisabled: available < insightCost || availableCombatExp < combatExpCost,
      pourTargetId: stageId,
      pourVisualFromAbs: cur,
      pourVisualToAbs: cur + 1,
    }
  }

  if (frontierChapter === 'meridian') {
    const nextMer = getActiveSequentialMeridian(state)!
    const cur = countMeridianSteps(state)
    const max = Math.max(1, MAX_MERIDIAN_STEPS)
    const curRank = state.meridianRanks[nextMer.meridianId] ?? 0
    const insightCost = computeMeridianUpgradeCost(nextMer.targetRank)
    const combatExpCost = computeBodyCombatExpCost(insightCost)
    const chapterShort = trBodyWithFallback(t, te, 'body.tabLabels.meridian', t('body.meridians'))
    return {
      frontierChapter,
      title: `${chapterShort} · ${t(`v3.meridians.${nextMer.meridianId}`)}`,
      progressPct: Math.min(100, Math.round((cur / max) * 100)),
      fillCur: cur,
      fillCap: max,
      statGroups,
      allMaxed: false,
      insightCost,
      combatExpCost,
      available,
      availableCombatExp,
      actionLabel,
      actionDisabled: available < insightCost || availableCombatExp < combatExpCost,
      pourTargetId: nextMer.meridianId,
      pourVisualFromAbs: curRank,
      pourVisualToAbs: nextMer.targetRank,
    }
  }

  if (frontierChapter === 'cycle') {
    const cur = state.cuuChuyenStep
    const max = Math.max(1, MAX_CUU_CHUYEN_STEPS)
    const insightCost = computeBodyChapterStepCost('cuu_chuyen', cur + 1)
    const combatExpCost = computeBodyCombatExpCost(insightCost)
    return {
      frontierChapter,
      title: t('body.nineTurnsQi'),
      progressPct: Math.min(100, Math.round((cur / max) * 100)),
      fillCur: cur,
      fillCap: max,
      statGroups,
      allMaxed: false,
      insightCost,
      combatExpCost,
      available,
      availableCombatExp,
      actionLabel,
      actionDisabled: available < insightCost || availableCombatExp < combatExpCost,
      pourTargetId: 'cycle',
      pourVisualFromAbs: cur,
      pourVisualToAbs: cur + 1,
    }
  }

  if (frontierChapter === 'core') {
    const nextOrg = getActiveSequentialOrgan(state)!
    const cur = countOrganSteps(state)
    const max = Math.max(1, MAX_NGU_TANG_STEPS)
    const insightCost = computeOrganUpgradeCost(nextOrg.targetRank)
    const combatExpCost = computeBodyCombatExpCost(insightCost)
    const chapterShort = trBodyWithFallback(t, te, 'body.tabLabels.core', t('body.fiveOrgans'))
    return {
      frontierChapter,
      title: `${chapterShort} · ${t(`body.organs.${nextOrg.organId}`)}`,
      progressPct: Math.min(100, Math.round((cur / max) * 100)),
      fillCur: cur,
      fillCap: max,
      statGroups,
      allMaxed: false,
      insightCost,
      combatExpCost,
      available,
      availableCombatExp,
      actionLabel,
      actionDisabled: available < insightCost || availableCombatExp < combatExpCost,
      pourTargetId: nextOrg.organId,
      pourVisualFromAbs: cur,
      pourVisualToAbs: cur + 1,
    }
  }

  const cur = state.kimCangLevel
  const max = Math.max(1, MAX_HON_NGUYEN_STEPS)
  const allMaxed = cur >= max
  const insightCost = allMaxed ? 0 : computeBodyChapterStepCost('kim_cang', cur + 1)
  const combatExpCost = allMaxed ? 0 : computeBodyCombatExpCost(insightCost)
  const nextMeta = resolveHonNguyenStepMeta(allMaxed ? max : cur + 1)
  const ringLabel = trBodyWithFallback(t, te, `body.honNguyenRings.${nextMeta.ringId}`, nextMeta.ringId)
  const chapterShort = trBodyWithFallback(t, te, 'body.tabLabels.kim_cang', t('body.kimCangTitle'))
  const title = allMaxed
    ? trBodyWithFallback(t, te, 'body.allMaxedTitle', 'Hỗn Nguyên Viên Mãn')
    : `${chapterShort} · ${ringLabel}`

  return {
    frontierChapter,
    title,
    progressPct: allMaxed ? 100 : Math.min(100, Math.round((cur / max) * 100)),
    fillCur: cur,
    fillCap: max,
    statGroups,
    allMaxed,
    insightCost,
    combatExpCost,
    available,
    availableCombatExp,
    actionLabel,
    actionDisabled: allMaxed || available < insightCost || availableCombatExp < combatExpCost,
    pourTargetId: 'kim_cang',
    pourVisualFromAbs: cur,
    pourVisualToAbs: allMaxed ? cur : cur + 1,
  }
}
