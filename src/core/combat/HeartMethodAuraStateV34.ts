// Pure reactive evaluator mapping the active Main Heart Method + XinfaPassiveRuntimeV34
// telemetry to compact WorldActorVisualState heartMethodAura visuals.

import type { HeartMethodAuraVisualState } from '../contracts/worldRuntime'
import { XINFA_DAO_MASTERY_LEVEL } from '../xinfa/XinfaContracts'
import {
  MAX_BAN_NHUOC_STACKS,
  MAX_HUYEN_AM_STACKS,
  MAX_SUC_THE_STACKS,
  MAX_THIEN_DINH_STACKS,
  MAX_VAN_DOC_STACKS,
} from './XinfaPassiveRuntimeTypesV34'

/** Heart Method body aura unlocks exclusively when the equipped Main Heart Method reaches Dao (Root Lv 5). */
export const HEART_METHOD_AURA_MIN_ROOT_LEVEL = XINFA_DAO_MASTERY_LEVEL

export interface XinfaAuraTelemetrySignals {
  readonly reactivePulseSeq: number
  readonly thienDinhStacks: number
  readonly kimChungShockwaveIcd: number
  readonly thanhHuBuffRemainingSec: number
  readonly soDuongWardRemainingSec: number
  readonly sucTheStacks: number
  readonly autoCounterIcd: number
  readonly thapBoHasteRemainingSec: number
  readonly huyenAmStacks: number
  readonly thienNhanAutoHitCount: number
  readonly tatPhongDiscountRemainingSec: number
  readonly quyTucInvulnRemainingSec: number
  readonly bachDocIcd: number
  readonly maxVanDocStacks: number
  readonly maxBanNhuocStacks: number
  readonly bacMinhAbsorbPulseSec?: number
  readonly phamThienBuffRemainingSec?: number
  readonly tienThienBuffRemainingSec?: number
}

export interface HeartMethodRuntimeAuraInput extends XinfaAuraTelemetrySignals {
  readonly mainScrollId: string | null | undefined
  readonly mainScrollRootLevel?: number | null | undefined
  readonly playerHpRatio: number
  readonly playerMpRatio: number
  readonly playerWardRatio: number
  readonly inCombat: boolean
  readonly isResting: boolean
}

const LEGACY_HEART_SCROLL_ALIAS: Readonly<Record<string, string>> = {
  thieu_lam_la_han_phuc_ma_cong: 'thieu_lam_thien_tong_van_thu',
}

export const HEART_METHOD_TIERS_V34: Readonly<Record<string, 1 | 2 | 3 | 4 | 5>> = {
  co_ban_noi_cong: 1,
  thieu_lam_thien_tong_van_thu: 2,
  vo_dang_noi_dan_tam_phap: 2,
  thieu_lam_kim_chung_trao: 3,
  vo_dang_cuu_duong_cong: 3,
  giang_ho_van_doc_chan_kinh: 3,
  giang_ho_huyen_am_tam_phap: 3,
  giang_ho_thien_nhan_quyet: 3,
  thieu_lam_cuu_duong_cong: 4,
  vo_dang_thai_cuc_than_cong: 4,
  giang_ho_than_chieu_cong: 4,
  thieu_lam_dich_can_kinh: 5,
  thieu_lam_tay_tuy_kinh: 5,
  vo_dang_thuan_duong_vo_cuc: 5,
  vo_dang_tien_thien_thai_cuc_dien: 5,
  giang_ho_thai_huyen_than_cong: 5,
  giang_ho_bac_minh_than_cong: 5,
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

function round3(value: number): number {
  return Number(clamp01(value).toFixed(3))
}

type SignalEvaluator = (input: HeartMethodRuntimeAuraInput) => {
  readonly stackRatio01: number
  readonly reactiveIntensity01: number
}

const SIGNAL_EVALUATORS: Readonly<Record<string, SignalEvaluator>> = {
  co_ban_noi_cong: (i) => ({
    stackRatio01: 0,
    reactiveIntensity01: i.isResting ? 0.55 : !i.inCombat && i.playerHpRatio < 0.99 ? 0.35 : 0,
  }),
  thieu_lam_thien_tong_van_thu: (i) => {
    const stackRatio01 = clamp01(i.thienDinhStacks / MAX_THIEN_DINH_STACKS)
    return { stackRatio01, reactiveIntensity01: stackRatio01 * 0.85 }
  },
  thieu_lam_kim_chung_trao: (i) => {
    const stackRatio01 = clamp01(i.playerWardRatio / 0.22)
    return {
      stackRatio01,
      reactiveIntensity01: Math.max(stackRatio01 * 0.85, i.kimChungShockwaveIcd > 5.4 ? 1 : 0),
    }
  },
  thieu_lam_cuu_duong_cong: (i) => ({
    stackRatio01: i.playerHpRatio < 0.35 ? 1 : 0,
    reactiveIntensity01: i.playerHpRatio < 0.35 ? 0.95 : i.inCombat ? 0.45 : 0,
  }),
  thieu_lam_dich_can_kinh: (i) => {
    const stackRatio01 = clamp01(i.maxBanNhuocStacks / MAX_BAN_NHUOC_STACKS)
    return {
      stackRatio01,
      reactiveIntensity01: Math.max(stackRatio01 * 0.85, i.playerHpRatio >= 0.7 && i.inCombat ? 0.55 : 0),
    }
  },
  thieu_lam_tay_tuy_kinh: (i) => {
    const phamThien01 = clamp01((i.phamThienBuffRemainingSec ?? 0) / 5)
    const linhTuy01 = i.playerMpRatio >= 0.25 ? clamp01(i.playerMpRatio) * 0.82 : 0
    return {
      stackRatio01: Math.max(phamThien01, linhTuy01),
      reactiveIntensity01: Math.max(phamThien01, i.inCombat ? linhTuy01 * 0.75 : i.isResting ? 0.55 : 0),
    }
  },
  vo_dang_noi_dan_tam_phap: (i) => ({
    stackRatio01: i.thanhHuBuffRemainingSec > 0 ? clamp01(i.thanhHuBuffRemainingSec / 4) : 0,
    reactiveIntensity01: i.thanhHuBuffRemainingSec > 0 ? 0.9 : 0,
  }),
  vo_dang_cuu_duong_cong: (i) => {
    const wardActive = i.soDuongWardRemainingSec > 0 && i.playerWardRatio > 0
    const stackRatio01 = wardActive ? clamp01(i.playerWardRatio / 0.12) : 0
    return { stackRatio01, reactiveIntensity01: wardActive ? 0.88 : 0 }
  },
  vo_dang_thai_cuc_than_cong: (i) => {
    const stackRatio01 = clamp01(i.sucTheStacks / MAX_SUC_THE_STACKS)
    return {
      stackRatio01,
      reactiveIntensity01: Math.max(stackRatio01 * 0.88, i.autoCounterIcd > 1.0 ? 0.95 : 0),
    }
  },
  vo_dang_thuan_duong_vo_cuc: (i) => {
    const balanced = i.playerHpRatio >= 0.7 || i.playerMpRatio >= 0.7
    return {
      stackRatio01: balanced ? clamp01((i.playerHpRatio + i.playerMpRatio) * 0.5) : 0,
      reactiveIntensity01: balanced ? (i.inCombat ? 0.85 : 0.45) : 0,
    }
  },
  vo_dang_tien_thien_thai_cuc_dien: (i) => {
    const form01 = clamp01((i.tienThienBuffRemainingSec ?? 0) / 5)
    const vanThuan01 = i.playerMpRatio >= 0.25 ? clamp01(i.playerMpRatio) * 0.84 : 0
    return {
      stackRatio01: Math.max(form01, vanThuan01),
      reactiveIntensity01: Math.max(form01, i.inCombat ? vanThuan01 * 0.78 : i.isResting ? 0.56 : 0),
    }
  },
  giang_ho_van_doc_chan_kinh: (i) => {
    const stackRatio01 = clamp01(i.maxVanDocStacks / MAX_VAN_DOC_STACKS)
    return {
      stackRatio01,
      reactiveIntensity01: Math.max(stackRatio01 * 0.9, i.bachDocIcd > 0.65 ? 0.88 : 0),
    }
  },
  giang_ho_huyen_am_tam_phap: (i) => {
    const stackRatio01 = clamp01(i.huyenAmStacks / MAX_HUYEN_AM_STACKS)
    return { stackRatio01, reactiveIntensity01: stackRatio01 * 0.92 }
  },
  giang_ho_thien_nhan_quyet: (i) => {
    const cycleMod = i.thienNhanAutoHitCount % 3
    const stackRatio01 = i.thienNhanAutoHitCount > 0 && cycleMod === 0 ? 1 : cycleMod / 3
    return {
      stackRatio01,
      reactiveIntensity01: Math.max(i.tatPhongDiscountRemainingSec > 0 ? 0.92 : 0, stackRatio01 * 0.65),
    }
  },
  giang_ho_than_chieu_cong: (i) => ({
    stackRatio01: i.quyTucInvulnRemainingSec > 0 ? 1 : clamp01(1 - i.playerHpRatio),
    reactiveIntensity01: i.quyTucInvulnRemainingSec > 0 ? 1 : i.playerHpRatio < 0.5 ? 0.72 : 0,
  }),
  giang_ho_thai_huyen_than_cong: (i) => ({
    stackRatio01: i.thapBoHasteRemainingSec > 0 ? clamp01(i.thapBoHasteRemainingSec / 5) : 0,
    reactiveIntensity01: i.thapBoHasteRemainingSec > 0 ? 1 : i.inCombat ? 0.45 : 0,
  }),
  giang_ho_bac_minh_than_cong: (i) => {
    const pulse01 = clamp01((i.bacMinhAbsorbPulseSec ?? 0) / 2.5)
    const mpScale = clamp01(i.playerMpRatio)
    return {
      stackRatio01: Math.max(pulse01, mpScale * 0.85),
      reactiveIntensity01: Math.max(pulse01, i.inCombat ? mpScale * 0.55 : 0),
    }
  },
}

/** Resolves canonical scroll ID (handling legacy save alias) for a Main Heart Method. */
export function resolveCanonicalHeartMethodScrollId(scrollId: string | null | undefined): string | null {
  if (!scrollId) return null
  const canonical = LEGACY_HEART_SCROLL_ALIAS[scrollId] ?? scrollId
  return HEART_METHOD_TIERS_V34[canonical] ? canonical : null
}

/** Returns true only when the equipped Main Heart Method has reached pinnacle Dao mastery (Root Lv 5). */
export function isHeartMethodAuraDaoUnlocked(
  mainScrollRootLevel: number | null | undefined,
): boolean {
  return (
    typeof mainScrollRootLevel === 'number' &&
    Number.isFinite(mainScrollRootLevel) &&
    Math.trunc(mainScrollRootLevel) >= HEART_METHOD_AURA_MIN_ROOT_LEVEL
  )
}

/** Evaluates decoupled visual aura state for the currently equipped Main Heart Method (Dao mastery Lv 5+ only). */
export function evaluateHeartMethodAuraVisualState(
  input: HeartMethodRuntimeAuraInput,
): HeartMethodAuraVisualState | null {
  if (!isHeartMethodAuraDaoUnlocked(input.mainScrollRootLevel)) return null
  const scrollId = resolveCanonicalHeartMethodScrollId(input.mainScrollId)
  if (!scrollId) return null
  const tier = HEART_METHOD_TIERS_V34[scrollId]
  const evaluate = SIGNAL_EVALUATORS[scrollId]
  if (!tier || !evaluate) return null
  const { stackRatio01, reactiveIntensity01 } = evaluate(input)
  return {
    scrollId,
    tier,
    reactiveIntensity01: round3(reactiveIntensity01),
    reactivePulseSeq: Math.max(0, Math.floor(input.reactivePulseSeq)),
    stackRatio01: round3(stackRatio01),
  }
}

export interface HeartMethodEntityVitalsLike {
  readonly currentHp: number
  readonly maxHp: number
  readonly currentMp: number
  readonly maxMp: number
  readonly currentWard: number
  readonly externalWard?: { readonly amount: number } | null
}

/** Builds heartMethodAura snapshot directly from runtime vitals and XinfaPassiveRuntimeV34 signals. */
export function buildRuntimeHeartMethodAuraState(
  mainScrollId: string | null | undefined,
  signals: XinfaAuraTelemetrySignals,
  vitals: HeartMethodEntityVitalsLike | null | undefined,
  inCombat: boolean,
  isResting: boolean,
  mainScrollRootLevel?: number | null | undefined,
): HeartMethodAuraVisualState | null {
  const maxHp = Math.max(1, vitals?.maxHp ?? 1)
  const wardTotal = vitals ? vitals.currentWard + (vitals.externalWard?.amount ?? 0) : 0
  return evaluateHeartMethodAuraVisualState({
    ...signals,
    mainScrollId,
    mainScrollRootLevel,
    playerHpRatio: vitals ? vitals.currentHp / maxHp : 1,
    playerMpRatio: vitals && vitals.maxMp > 0 ? vitals.currentMp / vitals.maxMp : 1,
    playerWardRatio: vitals ? wardTotal / maxHp : 0,
    inCombat,
    isResting,
  })
}
