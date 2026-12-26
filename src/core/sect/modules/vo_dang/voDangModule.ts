// Rule A13 isolated Sect #2 implementation: Vo Dang Phai (Hanh Tho, Orthodox).
// Implements unified unbranched sect structure, Thuan Duong & Tien Thien purity tracking,
// Taiji equilibrium gauge (0 alcohol/convoy locks), rankTrialClearedIndex, satKhi shattering, and 23 Sect Quests.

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
import type { SectQuestDef } from '../../SectQuestContracts'
import {
  VO_DANG_COMBAT_BOXES,
  VO_DANG_CULTIVATION_METHODS,
  VO_DANG_DUAL_SEAL_AFFIXES,
  VO_DANG_PASSIVES,
  VO_DANG_PURITY_CAP_BY_REALM,
  VO_DANG_RANKS,
  VO_DANG_SECT_ID,
} from './voDangCatalog'
import { VO_DANG_MANUAL_SECT_QUESTS } from './voDangManualQuests'
import { VO_DANG_CORE_SECT_QUESTS } from './voDangQuests'

export const VO_DANG_SECT_QUESTS: readonly SectQuestDef[] = [
  ...VO_DANG_CORE_SECT_QUESTS,
  ...VO_DANG_MANUAL_SECT_QUESTS,
]

export const voDangPersistedStateSchema = z
  .object({
    sectElement: z.literal('earth'),
    cleanPerfectChuThienCount: z.number().int().min(0).max(90),
    hiepNghiaTam: z.number().finite().min(0),
    rankTrialClearedIndex: z.number().int().min(0).max(3).default(0),
    martialPathMasteryFlags: z
      .object({
        kiemUnlocked: z.boolean(),
        quyenUnlocked: z.boolean(),
        khiTranUnlocked: z.boolean(),
      })
      .strict(),
    taoHeartShattered: z.boolean(),
    satKhiOffenseCount: z.number().int().min(0),
    lawfulExitCleared: z.boolean(),
    taijiIntentStacks: z.number().int().min(0).max(5).default(0),
    lastWeeklyChoreBucket: z.number().int().min(-1).default(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
    lastDailyPatrolDayBucket: z.number().int().min(-1).default(-1),
    lastSutraChantMoodDayBucket: z.number().int().min(-1).default(-1),
    sutraChantMoodCountToday: z.number().int().min(0).max(10).default(0),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.taoHeartShattered && s.cleanPerfectChuThienCount > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cleanPerfectChuThienCount'],
        message: 'Shattered taoHeart must hold cleanPerfectChuThienCount = 0',
      })
    }
  })

export type VoDangPersistedState = z.infer<typeof voDangPersistedStateSchema>

export function evaluateVoDangThaiCucGauge(
  state: VoDangPersistedState,
  satKhi: number,
  wallNowMs?: number,
  activePassiveIds?: readonly string[],
): SectCombatGaugeSnapshot {
  const todayBucket = wallNowMs !== undefined ? utcDayBucket(wallNowMs) : state.lastSutraChantMoodDayBucket
  const sutraMoodUsed =
    state.lastSutraChantMoodDayBucket >= 0 && state.lastSutraChantMoodDayBucket === todayBucket
      ? Math.min(3, Math.max(0, state.sutraChantMoodCountToday ?? 0))
      : 0
  const sutraChantMood = { dailyUsed: sutraMoodUsed, dailyCap: 3, hoatLucCost: 15, moodGain: 20 }
  const shattered = state.taoHeartShattered || satKhi > 0
  if (shattered) {
    return {
      sectId: VO_DANG_SECT_ID,
      gaugeNameKey: 'sects.vo_dang.gauge_thai_cuc',
      stateId: 'le_khi_phan_phe',
      primaryValue: 0,
      secondaryValue: Math.max(1, satKhi),
      capValue: 90,
      marginValue: -20,
      damageReductionFraction: 0,
      healingEffectivenessMultiplier: 0.88,
      critDamagePenaltyFraction: 0.1,
      skillHpDrainFraction: 0,
      blocksAlcoholConsumables: false,
      blocksConvoyPk: false,
      sutraChantMood,
    }
  }

  const purityBonus = state.cleanPerfectChuThienCount * 0.0018
  const hiepBonus = Math.min(0.04, state.hiepNghiaTam * 0.0004)
  const voCucBonus = activePassiveIds?.includes('passive_vd_vo_cuc_hoa_sinh') ? 0.025 : 0
  const highHarmony = state.cleanPerfectChuThienCount >= 2 || state.hiepNghiaTam >= 35
  const drCap = voCucBonus > 0 ? 0.145 : 0.12
  const dr = highHarmony ? Math.min(drCap, 0.04 + purityBonus + hiepBonus + voCucBonus) : 0.02 + voCucBonus

  return {
    sectId: VO_DANG_SECT_ID,
    gaugeNameKey: 'sects.vo_dang.gauge_thai_cuc',
    stateId: highHarmony ? 'phat_quang_ho_the' : 'dieu_hoa',
    primaryValue: state.cleanPerfectChuThienCount,
    secondaryValue: Math.round(state.hiepNghiaTam),
    capValue: 90,
    marginValue: state.cleanPerfectChuThienCount + Math.round(state.hiepNghiaTam * 0.5),
    damageReductionFraction: Math.round(dr * 1000) / 1000,
    healingEffectivenessMultiplier: 1,
    critDamagePenaltyFraction: 0,
    skillHpDrainFraction: 0,
    blocksAlcoholConsumables: false,
    blocksMeatConsumables: false,
    blocksConvoyPk: false,
    grantsExchangePianxiang: highHarmony || state.taijiIntentStacks >= 3,
    sutraChantMood,
  }
}

function unlockVoDangItem(params: Record<string, unknown>, state: VoDangPersistedState): SectModuleDutyResult {
  const itemId = typeof params.itemId === 'string' ? params.itemId : ''
  const cult = VO_DANG_CULTIVATION_METHODS.find((m) => m.id === itemId)
  if (cult) return { ok: true, unlockedCultivationId: cult.id }
  const box = VO_DANG_COMBAT_BOXES.find((b) => b.id === itemId)
  if (box) {
    if (box.id === 'wudang_thai_cuc_vo_chieu') state.martialPathMasteryFlags.kiemUnlocked = true
    if (box.id === 'wudang_luong_nghi_hoa_kinh') state.martialPathMasteryFlags.quyenUnlocked = true
    if (box.id === 'wudang_chan_vo_that_tiet') state.martialPathMasteryFlags.khiTranUnlocked = true
    return { ok: true, unlockedCombatKitId: box.id }
  }
  const passive = VO_DANG_PASSIVES.find((p) => p.passiveId === itemId)
  if (passive) return { ok: true, unlockedPassiveId: passive.passiveId }
  return { ok: false, reason: 'unknown_sect_item' }
}

// 14 Tang Kinh Cac scrolls (vo_dang_tien_thien_thai_cuc_dien is EXCLUDED - earned solely via SQ-VD-19A..19D).
const VO_DANG_V3_CODEX_SCROLLS: readonly SectV3ScrollCodexEntry[] = [
  { scrollId: 'vo_dang_noi_dan_tam_phap', requiredRankIndex: 0, contributionCost: 0 },
  { scrollId: 'vo_dang_cuu_duong_cong', requiredRankIndex: 1, contributionCost: 320 },
  { scrollId: 'vo_dang_thai_cuc_than_cong', requiredRankIndex: 2, contributionCost: 780 },
  { scrollId: 'vo_dang_thuan_duong_vo_cuc', requiredRankIndex: 3, contributionCost: 1400 },
  { scrollId: 'bk_vd_than_mon_thap_tam_kiem', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_vd_chan_vo_that_tiet_kiem', requiredRankIndex: 1, contributionCost: 300 },
  { scrollId: 'bk_vd_thai_cuc_kiem', requiredRankIndex: 3, contributionCost: 1150 },
  { scrollId: 'bk_vd_mien_chuong', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_vd_bat_quai_du_than_chuong', requiredRankIndex: 1, contributionCost: 280 },
  { scrollId: 'bk_vd_thai_cuc_quyen', requiredRankIndex: 3, contributionCost: 1150 },
  { scrollId: 'bk_vd_huyen_hu_diem_huyet', requiredRankIndex: 0, contributionCost: 80 },
  { scrollId: 'bk_vd_ngan_cau_thiet_hoach', requiredRankIndex: 1, contributionCost: 290 },
  { scrollId: 'bk_vd_y_thien_do_long_cong', requiredRankIndex: 3, contributionCost: 1150 },
  { scrollId: 'bk_vd_the_van_tung', requiredRankIndex: 1, contributionCost: 220 },
]

const VO_DANG_PURE_HEART_METHOD_IDS: ReadonlySet<string> = new Set([
  'wudang_thuan_duong_vo_cuc',
  'vo_dang_noi_dan_tam_phap',
  'vo_dang_cuu_duong_cong',
  'vo_dang_thuan_duong_vo_cuc',
  'vo_dang_thai_cuc_than_cong',
  'vo_dang_tien_thien_thai_cuc_dien',
])

function unlockVoDangV3Scroll(
  params: Record<string, unknown>,
  state: VoDangPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  if (state.taoHeartShattered) return { ok: false, reason: 'tao_heart_shattered' }
  const scrollId = typeof params.scrollId === 'string' ? params.scrollId : ''
  const entry = VO_DANG_V3_CODEX_SCROLLS.find((s) => s.scrollId === scrollId)
  if (!entry) return { ok: false, reason: 'unknown_sect_item' }
  if (ctx.ownedV3ScrollIds?.includes(entry.scrollId)) return { ok: false, reason: 'already_unlocked' }
  if ((ctx.currentRankIndex ?? 0) < entry.requiredRankIndex) return { ok: false, reason: 'insufficient_sect_rank' }
  if ((ctx.contribution ?? 0) < entry.contributionCost) return { ok: false, reason: 'insufficient_contribution' }
  return { ok: true, unlockedV3ScrollId: entry.scrollId, contributionSpent: entry.contributionCost }
}

function handleVoDangSutraChantMood(
  params: Record<string, unknown>,
  state: VoDangPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  const dayBucket = utcDayBucket(ctx.wallNowMs)
  const currentUsed = state.lastSutraChantMoodDayBucket === dayBucket ? state.sutraChantMoodCountToday : 0
  if (currentUsed >= 3) return { ok: false, reason: 'daily_sutra_chant_mood_cap_reached' }
  const energy = Number(ctx.availableActivityEnergy ?? params.availableActivityEnergy ?? 0)
  if (!Number.isFinite(energy) || energy + 1e-6 < 15) return { ok: false, reason: 'insufficient_activity_energy' }
  state.lastSutraChantMoodDayBucket = dayBucket
  state.sutraChantMoodCountToday = currentUsed + 1
  state.hiepNghiaTam += 4
  return { ok: true, activityEnergyCost: 15, moodRecoveryDelta: 20 }
}

function handleVoDangQuestDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: VoDangPersistedState,
): SectModuleDutyResult | null {
  if (dutyId === 'adjust_signature_gauge') {
    const delta = typeof params.delta === 'number' && Number.isFinite(params.delta) ? params.delta : 0
    state.hiepNghiaTam = Math.max(0, state.hiepNghiaTam + delta)
    return { ok: true }
  }
  if (dutyId === 'grant_rank_clearance') {
    const idx = typeof params.clearanceIndex === 'number' && Number.isFinite(params.clearanceIndex) ? Math.trunc(params.clearanceIndex) : 0
    state.rankTrialClearedIndex = Math.min(3, Math.max(state.rankTrialClearedIndex ?? 0, idx))
    return { ok: true }
  }
  if (dutyId === 'grant_clean_chu_thien') {
    if (!state.taoHeartShattered) {
      const delta = typeof params.delta === 'number' && Number.isFinite(params.delta) ? Math.trunc(params.delta) : 1
      state.cleanPerfectChuThienCount = Math.min(90, Math.max(0, state.cleanPerfectChuThienCount + delta))
    }
    return { ok: true }
  }
  return null
}

function handleVoDangDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: VoDangPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  const questDutyRes = handleVoDangQuestDuty(dutyId, params, state)
  if (questDutyRes) return questDutyRes
  if (dutyId === 'weekly_chore') {
    const weekBucket = resolveSectWeekBucket(params, ctx.wallNowMs)
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    state.hiepNghiaTam += 25
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, ctx.wallNowMs)) return { ok: false, reason: 'daily_chant_already_done' }
    state.hiepNghiaTam += 10
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'sutra_chant_mood') return handleVoDangSutraChantMood(params, state, ctx)
  if (dutyId === 'patrol_mountain' || dutyId === 'bounty_escort_oath') {
    const dayBucket = utcDayBucket(ctx.wallNowMs)
    if (state.lastDailyPatrolDayBucket >= dayBucket) return { ok: false, reason: 'daily_patrol_already_done' }
    const energy = Number(
      ctx.availableActivityEnergy ??
        (typeof params.availableActivityEnergy === 'number' ? params.availableActivityEnergy : 240),
    )
    if (!Number.isFinite(energy) || energy + 1e-6 < 15) return { ok: false, reason: 'insufficient_activity_energy' }
    state.lastDailyPatrolDayBucket = dayBucket
    state.hiepNghiaTam += 10
    return { ok: true, contributionDelta: 25, activityEnergyCost: 15 }
  }
  if (dutyId === 'penance') {
    state.taoHeartShattered = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'clear_lawful_exit' || dutyId === 'clear_that_tiet_lawful_exit') {
    state.lawfulExitCleared = true
    return { ok: true }
  }
  if (dutyId === 'unlock_v3_scroll') return unlockVoDangV3Scroll(params, state, ctx)
  if (dutyId === 'unlock_sect_item') return unlockVoDangItem(params, state)
  return { ok: false, reason: 'unknown_sect_duty' }
}

export const voDangModule: MartialSectModule<VoDangPersistedState> = {
  identity: {
    sectId: VO_DANG_SECT_ID,
    sectElement: 'earth',
    sectNatures: ['rou', 'yang'],
    alignment: 'orthodox',
    availability: 'live',
    hubZoneId: 'sect_vo_dang',
    keyNpcIds: [
      'npc_vo_dang_truong_mon',
      'npc_vo_dang_truong_tam_phong',
      'npc_vo_dang_du_lien_chau',
      'npc_vo_dang_truong_tung_khe',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: ['SQ-VD-01', 'SQ-VD-02'] },
  ranksAndDuties: VO_DANG_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: VO_DANG_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: VO_DANG_COMBAT_BOXES.map((b) => b.id),
    canonicalV3ScrollIds: [...VO_DANG_V3_CODEX_SCROLLS.map((s) => s.scrollId), 'vo_dang_tien_thien_thai_cuc_dien'],
    v3CodexScrolls: VO_DANG_V3_CODEX_SCROLLS,
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: VO_DANG_CULTIVATION_METHODS,
    combatBoxes: VO_DANG_COMBAT_BOXES,
    passives: VO_DANG_PASSIVES,
    dualSealAffixes: VO_DANG_DUAL_SEAL_AFFIXES,
  },
  sectQuests: VO_DANG_SECT_QUESTS,
  createDefaultState(params?: Record<string, unknown>): VoDangPersistedState {
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'wudang_thai_cuc_vo_chieu'
    const initHiep = typeof params?.initialHiepNghia === 'number' && Number.isFinite(params.initialHiepNghia)
      ? Math.max(0, params.initialHiepNghia)
      : 0
    return {
      sectElement: 'earth',
      cleanPerfectChuThienCount: 0,
      hiepNghiaTam: initHiep,
      rankTrialClearedIndex: 0,
      martialPathMasteryFlags: {
        kiemUnlocked: starterBox === 'wudang_thai_cuc_vo_chieu',
        quyenUnlocked: starterBox === 'wudang_luong_nghi_hoa_kinh',
        khiTranUnlocked: starterBox === 'wudang_chan_vo_that_tiet',
      },
      taoHeartShattered: false,
      satKhiOffenseCount: 0,
      lawfulExitCleared: false,
      taijiIntentStacks: 0,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
      lastDailyPatrolDayBucket: -1,
      lastSutraChantMoodDayBucket: -1,
      sutraChantMoodCountToday: 0,
    }
  },
  validatePersistedState(raw: unknown) {
    const parsed = voDangPersistedStateSchema.safeParse(raw)
    if (!parsed.success) {
      return { ok: false, errors: parsed.error.issues.map((i) => `vo_dang.${i.path.join('.')}: ${i.message}`) }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
  handleModuleDuty: handleVoDangDuty,
  ports: {
    combatGaugeHook: {
      onAutoDutyClaimed(period, state) {
        const s = state as unknown as VoDangPersistedState
        const gain = period === 'weekly' ? 25 : 10
        s.hiepNghiaTam = Math.max(0, (s.hiepNghiaTam ?? 0) + gain)
      },
      evaluateCombatGauge(state, ctx) {
        const parsed = voDangPersistedStateSchema.safeParse(state)
        const s = parsed.success ? parsed.data : voDangModule.createDefaultState()
        return evaluateVoDangThaiCucGauge(s, ctx.satKhi, ctx.wallNowMs, ctx.activePassiveIds)
      },
    },
    merchantPriceHook: {
      adjustMerchantPrice(_itemId, baseSilver, state) {
        const parsed = voDangPersistedStateSchema.safeParse(state)
        if (parsed.success && !parsed.data.taoHeartShattered && parsed.data.hiepNghiaTam >= 50) {
          return Math.max(1, Math.round(baseSilver * 0.95))
        }
        return baseSilver
      },
    },
    pkComplianceHook: {
      onKillingIntentChanged(delta, state) {
        if (delta <= 0) return
        const s = state as unknown as VoDangPersistedState
        s.cleanPerfectChuThienCount = 0
        s.taoHeartShattered = true
        s.satKhiOffenseCount = (s.satKhiOffenseCount ?? 0) + 1
      },
      isRelayExemptFromRedName() {
        return false
      },
    },
    offlineSettlementHook: {
      onOfflineChuThienSettled(offlineSeconds, state, ctx) {
        if (!ctx || ctx.satKhi > 0) return
        const isPureMain =
          (typeof ctx.mainHeartMethodId === 'string' && VO_DANG_PURE_HEART_METHOD_IDS.has(ctx.mainHeartMethodId)) ||
          VO_DANG_PURE_HEART_METHOD_IDS.has(ctx.cultivationId)
        if (!isPureMain) return
        const s = state as unknown as VoDangPersistedState
        if (s.taoHeartShattered) return
        const cycles = Math.floor(Math.max(0, offlineSeconds) / 28_800)
        if (cycles <= 0) return
        const cap = VO_DANG_PURITY_CAP_BY_REALM[ctx.realmId] ?? 90
        s.cleanPerfectChuThienCount = Math.min(cap, (s.cleanPerfectChuThienCount ?? 0) + cycles)
      },
    },
  },
}
