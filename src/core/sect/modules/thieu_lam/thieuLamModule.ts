// Rule A13 isolated Sect #1 implementation: Thieu Lam Tu (Hanh Kim, Orthodox).
// Enforces Phat Phap vs Le Khi margin, Xuat Gia vs Tuc Gia balance, Tay Tuy Kinh -2 Le Khi relief,
// rankTrialClearedIndex backward-compatible progression, 23 Sect Quests, weekly chores, and penance.

import { z } from 'zod'
import type { SectCombatGaugeSnapshot } from '../../../contracts/sect'
import { utcDayBucket } from '../../../idle/GameClock'
import {
  resolveSectWeekBucket,
  tryConsumeDailyChantDayBucket,
  type MartialSectModule,
  type SectModuleDutyContext,
  type SectModuleDutyResult,
  type SectV3ScrollCodexEntry,
} from '../../MartialSectKit'
import {
  THIEU_LAM_ALL_RANKS,
  THIEU_LAM_COMBAT_BOXES,
  THIEU_LAM_CULTIVATION_METHODS,
  THIEU_LAM_DUAL_SEAL_AFFIXES,
  THIEU_LAM_PASSIVES,
  THIEU_LAM_SECT_ID,
  THIEU_LAM_UPPER_TIER_PASSIVES,
} from './thieuLamCatalog'
import { THIEU_LAM_MANUAL_SECT_QUESTS } from './thieuLamManualQuests'
import { THIEU_LAM_CORE_SECT_QUESTS } from './thieuLamQuests'

export type ThieuLamBranch = 'xuat_gia' | 'tuc_gia'

export const THIEU_LAM_SECT_QUESTS = [
  ...THIEU_LAM_CORE_SECT_QUESTS,
  ...THIEU_LAM_MANUAL_SECT_QUESTS,
] as const

export const shaolinPersistedStateSchema = z
  .object({
    sectElement: z.literal('metal'),
    branch: z.enum(['xuat_gia', 'tuc_gia']),
    phatPhapPoints: z.number().finite().min(0).max(100),
    rankTrialClearedIndex: z.number().int().min(0).max(3).default(0),
    martialPathMasteryFlags: z
      .object({
        quyenUnlocked: z.boolean(),
        conUnlocked: z.boolean(),
        daoUnlocked: z.boolean(),
      })
      .strict(),
    penanceRemainingSeconds: z.number().finite().nonnegative(),
    tangKinhCacFrozen: z.boolean(),
    lastWeeklyChoreBucket: z.number().int().min(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
    lastSutraChantMoodDayBucket: z.number().int().min(-1).default(-1),
    sutraChantMoodCountToday: z.number().int().min(0).max(10).default(0),
    woodenDummyCleared: z.boolean(),
    eighteenBronzeCleared: z.boolean(),
    lawfulExitCleared: z.boolean(),
  })
  .strict()
  .superRefine((s, ctx) => {
    const cap = s.branch === 'tuc_gia' ? 45 : 100
    if (s.phatPhapPoints > cap) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phatPhapPoints'],
        message: `phatPhapPoints (${s.phatPhapPoints}) exceeds ${s.branch} cap (${cap})`,
      })
    }
  })

export type ShaolinPersistedState = z.infer<typeof shaolinPersistedStateSchema>

const SHAOLIN_V3_PASSIVE_LE_KHI_WEIGHTS: Readonly<Record<string, number>> = {
  passive_tl_thien_tam_khi_lieu: 1,
  passive_tl_la_han_dinh_than: 1,
  passive_tl_hoanh_luyen_kim_chung: 1,
  passive_tl_kim_cang_no_muc: 2,
  passive_tl_thanh_phong_phat_son: 1,
  passive_tl_lang_gia_cuu_duong: 2,
  passive_tl_dich_can_tay_tuy: 2,
  passive_tl_ban_nhuoc_pha_chuong: 3,
  passive_tl_tay_tuy_bat_hoai: 2,
  passive_tl_tay_tuy_phat_mao: 0,
  passive_tl_thien_dinh_linh_tuy: 0,
  passive_tl_pham_thien_tao_hoa: 0,
}

const PASSIVE_WEIGHT_BY_ID = new Map<string, number>([
  ...THIEU_LAM_PASSIVES.map((p): [string, number] => [p.passiveId, p.passiveWeight ?? 0]),
  ...Object.entries(SHAOLIN_V3_PASSIVE_LE_KHI_WEIGHTS),
])

const RANK_FLOOR_PHAT_PHAP: Readonly<Record<string, number>> = {
  tl_sa_di: 25,
  tl_tang_nhan_la_han: 45,
  tl_tang_luc_dat_ma: 70,
  tl_thu_toa_duong: 85,
  tl_ky_danh_de_tu: 20,
  tl_ngoai_vien_vo_si: 30,
  tl_ngoai_vien_ho_phap: 40,
  tl_dai_ho_phap: 45,
}

export function evaluateShaolinPhatPhapGauge(
  state: ShaolinPersistedState,
  satKhi: number,
  activeLeKhiWeight: number,
  wallNowMs?: number,
  activePassiveIds?: readonly string[],
): SectCombatGaugeSnapshot {
  const capValue = state.branch === 'xuat_gia' ? 100 : 45
  const clampedPhatPhap = Math.min(capValue, Math.max(0, state.phatPhapPoints))
  const phatMaoRelief = activePassiveIds?.includes('passive_tl_tay_tuy_phat_mao') ? 2 : 0
  const effectiveLeKhiWeight = Math.max(0, activeLeKhiWeight - phatMaoRelief)
  const leKhiLoad = effectiveLeKhiWeight * 15
  const margin = Math.round((clampedPhatPhap - leKhiLoad) * 100) / 100
  const isXuatGia = state.branch === 'xuat_gia'
  const todayBucket = wallNowMs !== undefined ? utcDayBucket(wallNowMs) : state.lastSutraChantMoodDayBucket
  const sutraMoodUsed =
    state.lastSutraChantMoodDayBucket >= 0 && state.lastSutraChantMoodDayBucket === todayBucket
      ? Math.min(3, Math.max(0, state.sutraChantMoodCountToday ?? 0))
      : 0

  let stateId: 'phat_quang_ho_the' | 'dieu_hoa' | 'le_khi_phan_phe' = 'dieu_hoa'
  let damageReductionFraction = 0
  let healingEffectivenessMultiplier = 1
  let skillHpDrainFraction = 0

  if (margin < 0) {
    stateId = 'le_khi_phan_phe'
    const excessTier = Math.max(1, Math.ceil(Math.abs(margin) / 15))
    skillHpDrainFraction = Math.min(0.12, 0.03 + 0.015 * (excessTier - 1))
    healingEffectivenessMultiplier = Math.max(0.6, 0.75 - 0.05 * (excessTier - 1))
  } else if (margin >= 20 && isXuatGia && satKhi === 0 && state.penanceRemainingSeconds === 0) {
    stateId = 'phat_quang_ho_the'
    const extraMargin = Math.min(40, margin - 20)
    damageReductionFraction = Math.round((0.08 + (extraMargin / 40) * 0.06) * 1000) / 1000
  } else if (!isXuatGia && margin >= 15 && satKhi === 0 && state.penanceRemainingSeconds === 0) {
    const layExtra = Math.min(30, margin - 15)
    damageReductionFraction = Math.round((0.03 + (layExtra / 30) * 0.03) * 1000) / 1000
  }

  return {
    sectId: THIEU_LAM_SECT_ID,
    gaugeNameKey: 'sects.thieu_lam.gauge_phat_phap',
    stateId,
    primaryValue: clampedPhatPhap,
    secondaryValue: effectiveLeKhiWeight,
    capValue,
    marginValue: margin,
    damageReductionFraction,
    healingEffectivenessMultiplier,
    critDamagePenaltyFraction: isXuatGia ? 0.08 : 0,
    skillHpDrainFraction,
    blocksAlcoholConsumables: isXuatGia,
    blocksMeatConsumables: isXuatGia,
    blocksConvoyPk: isXuatGia,
    grantsExchangePianxiang: stateId === 'phat_quang_ho_the',
    sutraChantMood: {
      dailyUsed: sutraMoodUsed,
      dailyCap: 3,
      hoatLucCost: 15,
      moodGain: isXuatGia ? 22 : 16,
    },
  }
}

// 14 Tang Kinh Cac scrolls (thieu_lam_tay_tuy_kinh is intentionally EXCLUDED - earned solely via SQ-TL-19A..19D).
const THIEU_LAM_V3_CODEX_SCROLLS: readonly SectV3ScrollCodexEntry[] = [
  { scrollId: 'thieu_lam_thien_tong_van_thu', requiredRankIndex: 0, contributionCost: 0 },
  { scrollId: 'thieu_lam_kim_chung_trao', requiredRankIndex: 1, contributionCost: 300 },
  { scrollId: 'thieu_lam_cuu_duong_cong', requiredRankIndex: 2, contributionCost: 750 },
  { scrollId: 'thieu_lam_dich_can_kinh', requiredRankIndex: 3, contributionCost: 1400, requiredBranch: 'xuat_gia' },
  { scrollId: 'bk_tl_phuc_ma_dao', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_tl_thien_truc_tuyet_dao', requiredRankIndex: 1, contributionCost: 260 },
  { scrollId: 'bk_tl_tam_gioi_quy_thien', requiredRankIndex: 3, contributionCost: 1100 },
  { scrollId: 'bk_tl_la_han_quyen', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_tl_dai_luc_kim_cang_chuong', requiredRankIndex: 1, contributionCost: 260 },
  { scrollId: 'bk_tl_ban_nhuoc_chuong', requiredRankIndex: 3, contributionCost: 1100 },
  { scrollId: 'bk_tl_vi_da_con', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_tl_phong_ma_truong', requiredRankIndex: 1, contributionCost: 260 },
  { scrollId: 'bk_tl_phuc_ma_thap_bat_con', requiredRankIndex: 3, contributionCost: 1100 },
  { scrollId: 'bk_tl_nhat_vi_do_giang', requiredRankIndex: 1, contributionCost: 220 },
]

function unlockShaolinV3Scroll(
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  if (state.tangKinhCacFrozen) return { ok: false, reason: 'tang_kinh_cac_frozen' }
  const scrollId = typeof params.scrollId === 'string' ? params.scrollId : ''
  const entry = THIEU_LAM_V3_CODEX_SCROLLS.find((s) => s.scrollId === scrollId)
  if (!entry) return { ok: false, reason: 'unknown_sect_item' }
  if (ctx.ownedV3ScrollIds?.includes(entry.scrollId)) return { ok: false, reason: 'already_unlocked' }
  if (entry.requiredBranch && state.branch !== entry.requiredBranch) return { ok: false, reason: 'branch_locked' }
  if ((ctx.currentRankIndex ?? 0) < entry.requiredRankIndex) return { ok: false, reason: 'insufficient_sect_rank' }
  if ((ctx.contribution ?? 0) < entry.contributionCost) return { ok: false, reason: 'insufficient_contribution' }
  return { ok: true, unlockedV3ScrollId: entry.scrollId, contributionSpent: entry.contributionCost }
}

function handleShaolinSutraChantMood(
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
  ctx: SectModuleDutyContext,
  cap: number,
): SectModuleDutyResult {
  const dayBucket = utcDayBucket(ctx.wallNowMs)
  const currentUsed = state.lastSutraChantMoodDayBucket === dayBucket ? state.sutraChantMoodCountToday : 0
  if (currentUsed >= 3) return { ok: false, reason: 'daily_sutra_chant_mood_cap_reached' }
  const energy = Number(ctx.availableActivityEnergy ?? params.availableActivityEnergy ?? 0)
  if (!Number.isFinite(energy) || energy + 1e-6 < 15) return { ok: false, reason: 'insufficient_activity_energy' }
  state.lastSutraChantMoodDayBucket = dayBucket
  state.sutraChantMoodCountToday = currentUsed + 1
  state.phatPhapPoints = Math.min(cap, state.phatPhapPoints + 2)
  return { ok: true, activityEnergyCost: 15, moodRecoveryDelta: state.branch === 'xuat_gia' ? 22 : 16 }
}

function handleShaolinQuestDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
  cap: number,
): SectModuleDutyResult | null {
  if (dutyId === 'adjust_signature_gauge') {
    const delta = typeof params.delta === 'number' && Number.isFinite(params.delta) ? params.delta : 0
    state.phatPhapPoints = Math.min(cap, Math.max(0, state.phatPhapPoints + delta))
    return { ok: true }
  }
  if (dutyId === 'grant_rank_clearance') {
    const idx = typeof params.clearanceIndex === 'number' && Number.isFinite(params.clearanceIndex) ? Math.trunc(params.clearanceIndex) : 0
    state.rankTrialClearedIndex = Math.min(3, Math.max(state.rankTrialClearedIndex ?? 0, idx))
    return { ok: true }
  }
  if (dutyId === 'complete_wooden_dummy_trial') {
    state.woodenDummyCleared = true
    return { ok: true }
  }
  return null
}

function convertShaolinTucGiaToXuatGia(
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
  satKhi: number,
): SectModuleDutyResult {
  if (state.branch === 'xuat_gia') return { ok: false, reason: 'already_xuat_gia' }
  if (satKhi > 0) return { ok: false, reason: 'sat_khi_must_be_zero' }
  state.branch = 'xuat_gia'
  state.tangKinhCacFrozen = false
  const delta = typeof params.phatPhapDelta === 'number' && Number.isFinite(params.phatPhapDelta) ? params.phatPhapDelta : 0
  if (delta > 0) state.phatPhapPoints = Math.min(100, Math.max(0, state.phatPhapPoints + delta))
  return {
    ok: true,
    purgeCultivationIds: ['shaolin_kim_cang_pha_tran'],
    preserveRankIndex: params.preserveRankIndex === true,
  }
}

function markShaolinLawfulExitCleared(state: ShaolinPersistedState): SectModuleDutyResult {
  if (state.branch === 'xuat_gia') state.eighteenBronzeCleared = true
  else state.woodenDummyCleared = true
  state.lawfulExitCleared = true
  return { ok: true }
}

function handleShaolinDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  const cap = state.branch === 'xuat_gia' ? 100 : 45
  const questDutyRes = handleShaolinQuestDuty(dutyId, params, state, cap)
  if (questDutyRes) return questDutyRes

  if (dutyId === 'weekly_chore') {
    const weekBucket = resolveSectWeekBucket(params, ctx.wallNowMs)
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    state.phatPhapPoints = Math.min(cap, state.phatPhapPoints + (state.branch === 'xuat_gia' ? 12 : 8))
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, ctx.wallNowMs)) return { ok: false, reason: 'daily_chant_already_done' }
    state.phatPhapPoints = Math.min(cap, state.phatPhapPoints + 4)
    return { ok: true, contributionDelta: 25, moodRecoveryDelta: state.branch === 'xuat_gia' ? 20 : 14 }
  }
  if (dutyId === 'sutra_chant_mood') return handleShaolinSutraChantMood(params, state, ctx, cap)
  if (dutyId === 'penance') {
    state.penanceRemainingSeconds = 0
    state.tangKinhCacFrozen = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'convert_to_xuat_gia') return convertShaolinTucGiaToXuatGia(params, state, ctx.satKhi)
  if (dutyId === 'clear_lawful_exit') return markShaolinLawfulExitCleared(state)
  if (dutyId === 'unlock_v3_scroll') return unlockShaolinV3Scroll(params, state, ctx)
  if (dutyId === 'unlock_sect_item') return unlockShaolinCatalogItem(params, state)
  return { ok: false, reason: 'unknown_sect_duty' }
}

function unlockShaolinCatalogItem(
  params: Record<string, unknown>,
  state: ShaolinPersistedState,
): SectModuleDutyResult {
  if (state.tangKinhCacFrozen) return { ok: false, reason: 'tang_kinh_cac_frozen' }
  const itemId = typeof params.itemId === 'string' ? params.itemId : ''
  const cult = THIEU_LAM_CULTIVATION_METHODS.find((m) => m.id === itemId)
  if (cult) {
    if (cult.id === 'shaolin_dich_can_kinh' && state.branch !== 'xuat_gia') return { ok: false, reason: 'branch_locked' }
    if (cult.id === 'shaolin_kim_cang_pha_tran' && state.branch !== 'tuc_gia') return { ok: false, reason: 'branch_locked' }
    return { ok: true, unlockedCultivationId: cult.id }
  }
  const box = THIEU_LAM_COMBAT_BOXES.find((b) => b.id === itemId)
  if (box) {
    if (box.id === 'shaolin_la_han_ban_nhuoc') state.martialPathMasteryFlags.quyenUnlocked = true
    if (box.id === 'shaolin_vi_da_phuc_ma') state.martialPathMasteryFlags.conUnlocked = true
    if (box.id === 'shaolin_nhien_moc_tu_bi') state.martialPathMasteryFlags.daoUnlocked = true
    return { ok: true, unlockedCombatKitId: box.id }
  }
  const passive = THIEU_LAM_PASSIVES.find((p) => p.passiveId === itemId)
  if (passive) {
    if (THIEU_LAM_UPPER_TIER_PASSIVES.includes(passive.passiveId) && state.branch !== 'xuat_gia') {
      return { ok: false, reason: 'upper_tier_xuat_gia_only' }
    }
    return { ok: true, unlockedPassiveId: passive.passiveId }
  }
  return { ok: false, reason: 'unknown_sect_item' }
}

export const thieuLamModule: MartialSectModule<ShaolinPersistedState> = {
  identity: {
    sectId: THIEU_LAM_SECT_ID,
    sectElement: 'metal',
    sectNatures: ['gang', 'yang'],
    alignment: 'orthodox',
    availability: 'live',
    hubZoneId: 'sect_tung_son_thieu_lam',
    keyNpcIds: [
      'npc_gia_hung_thieu_lam_envoy',
      'npc_thieu_lam_huyen_tu',
      'npc_thieu_lam_huyen_tich',
      'npc_thieu_lam_huyen_kho',
      'npc_thieu_lam_kho_tue',
      'npc_thieu_lam_tao_dia_tang',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: ['SQ-TL-01', 'SQ-TL-02'] },
  ranksAndDuties: THIEU_LAM_ALL_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: THIEU_LAM_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: THIEU_LAM_COMBAT_BOXES.map((b) => b.id),
    canonicalV3ScrollIds: [...THIEU_LAM_V3_CODEX_SCROLLS.map((s) => s.scrollId), 'thieu_lam_tay_tuy_kinh'],
    v3CodexScrolls: THIEU_LAM_V3_CODEX_SCROLLS,
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: THIEU_LAM_CULTIVATION_METHODS,
    combatBoxes: THIEU_LAM_COMBAT_BOXES,
    passives: THIEU_LAM_PASSIVES,
    dualSealAffixes: THIEU_LAM_DUAL_SEAL_AFFIXES,
  },
  sectQuests: THIEU_LAM_SECT_QUESTS,
  createDefaultState(params?: Record<string, unknown>): ShaolinPersistedState {
    const branch: ThieuLamBranch = params?.branch === 'tuc_gia' ? 'tuc_gia' : 'xuat_gia'
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'shaolin_la_han_ban_nhuoc'
    const cap = branch === 'xuat_gia' ? 100 : 45
    const defaultPhatPhap = branch === 'xuat_gia' ? 35 : 25
    const rawInit = typeof params?.initialPhatPhap === 'number' && Number.isFinite(params.initialPhatPhap)
      ? Math.min(cap, Math.max(0, params.initialPhatPhap))
      : defaultPhatPhap
    return {
      sectElement: 'metal',
      branch,
      phatPhapPoints: rawInit,
      rankTrialClearedIndex: 0,
      martialPathMasteryFlags: {
        quyenUnlocked: starterBox === 'shaolin_la_han_ban_nhuoc',
        conUnlocked: starterBox === 'shaolin_vi_da_phuc_ma',
        daoUnlocked: starterBox === 'shaolin_nhien_moc_tu_bi',
      },
      penanceRemainingSeconds: 0,
      tangKinhCacFrozen: false,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
      lastSutraChantMoodDayBucket: -1,
      sutraChantMoodCountToday: 0,
      woodenDummyCleared: false,
      eighteenBronzeCleared: false,
      lawfulExitCleared: false,
    }
  },
  validatePersistedState(raw: unknown) {
    const parsed = shaolinPersistedStateSchema.safeParse(raw)
    if (!parsed.success) {
      return { ok: false, errors: parsed.error.issues.map((i) => `thieu_lam.${i.path.join('.')}: ${i.message}`) }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
  handleModuleDuty: handleShaolinDuty,
  ports: {
    combatGaugeHook: {
      onAutoDutyClaimed(period, state) {
        const s = state as unknown as ShaolinPersistedState
        const cap = s.branch === 'xuat_gia' ? 100 : 45
        const gain = period === 'weekly' ? (s.branch === 'xuat_gia' ? 12 : 8) : 4
        s.phatPhapPoints = Math.min(cap, Math.max(0, (s.phatPhapPoints ?? 0) + gain))
      },
      evaluateCombatGauge(state, ctx) {
        const parsed = shaolinPersistedStateSchema.safeParse(state)
        const s = parsed.success ? parsed.data : thieuLamModule.createDefaultState()
        return evaluateShaolinPhatPhapGauge(s, ctx.satKhi, ctx.activePassiveWeight, ctx.wallNowMs, ctx.activePassiveIds)
      },
    },
    passiveWeightHook: {
      evaluatePassiveWeight(passiveId) {
        return PASSIVE_WEIGHT_BY_ID.get(passiveId) ?? 0
      },
      isBranchNodeAllowed(nodeId, state) {
        const parsed = shaolinPersistedStateSchema.safeParse(state)
        if (!parsed.success) return true
        if (parsed.data.branch === 'xuat_gia' && nodeId.includes('_sat_')) return false
        return true
      },
    },
    merchantPriceHook: {
      adjustMerchantPrice(itemId, baseSilver, state) {
        const parsed = shaolinPersistedStateSchema.safeParse(state)
        if (parsed.success && parsed.data.branch === 'tuc_gia' && itemId.startsWith('tang_kinh_cac_')) {
          return Math.round(baseSilver * 1.3)
        }
        return baseSilver
      },
    },
    pkComplianceHook: {
      onKillingIntentChanged(delta, state) {
        if (delta <= 0) return
        const s = state as unknown as ShaolinPersistedState
        s.penanceRemainingSeconds = Math.max(0, (s.penanceRemainingSeconds ?? 0) + delta * 300)
        if (s.branch === 'tuc_gia') s.tangKinhCacFrozen = true
      },
      isRelayExemptFromRedName() {
        return false
      },
    },
    offlineSettlementHook: {
      onOfflineChuThienSettled(offlineSeconds, state, ctx) {
        if (!Number.isFinite(offlineSeconds) || offlineSeconds <= 0 || !state || typeof state !== 'object') return
        const s = state as unknown as ShaolinPersistedState
        if (typeof s.penanceRemainingSeconds === 'number' && Number.isFinite(s.penanceRemainingSeconds) && s.penanceRemainingSeconds > 0) {
          s.penanceRemainingSeconds = Math.max(0, s.penanceRemainingSeconds - offlineSeconds)
          if (s.penanceRemainingSeconds === 0) s.tangKinhCacFrozen = false
        }
        if (s.branch === 'xuat_gia' && typeof s.phatPhapPoints === 'number' && Number.isFinite(s.phatPhapPoints)) {
          const rankFloor = (ctx?.rankId ? RANK_FLOOR_PHAT_PHAP[ctx.rankId] : undefined) ?? RANK_FLOOR_PHAT_PHAP.tl_sa_di ?? 25
          s.phatPhapPoints = Math.max(rankFloor, s.phatPhapPoints - Math.floor(offlineSeconds / 28_800))
        }
      },
    },
  },
}
