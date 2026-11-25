// Rule A13 isolated Sect #2 implementation: Vo Dang Phai (Hanh Tho, Orthodox).
// Implements unified unbranched sect structure, Thuan Duong Vo Cuc purity tracking,
// Taiji equilibrium gauge (0 alcohol/convoy locks), satKhi shattering, and clean duties.

import { z } from 'zod'
import type { SectCombatGaugeSnapshot } from '../../../contracts/sect'
import {
  tryConsumeDailyChantDayBucket,
  type MartialSectModule,
  type SectModuleDutyContext,
  type SectModuleDutyResult,
} from '../../MartialSectKit'
import {
  VO_DANG_COMBAT_BOXES,
  VO_DANG_CULTIVATION_METHODS,
  VO_DANG_DUAL_SEAL_AFFIXES,
  VO_DANG_PASSIVES,
  VO_DANG_PURITY_CAP_BY_REALM,
  VO_DANG_RANKS,
  VO_DANG_SECT_ID,
  VO_DANG_TRIAL_QUEST_IDS,
} from './voDangCatalog'

export const voDangPersistedStateSchema = z
  .object({
    sectElement: z.literal('earth'),
    cleanPerfectChuThienCount: z.number().int().min(0).max(90),
    hiepNghiaTam: z.number().finite().min(0),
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
    lastWeeklyChoreBucket: z.number().int().min(-1).default(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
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

function buildVoDangCombatGauge(
  state: VoDangPersistedState,
  satKhi: number,
): SectCombatGaugeSnapshot {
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
    }
  }

  const purityBonus = state.cleanPerfectChuThienCount * 0.0018
  const hiepBonus = Math.min(0.04, state.hiepNghiaTam * 0.0004)
  const highHarmony = state.cleanPerfectChuThienCount >= 1 || state.hiepNghiaTam >= 20
  const dr = highHarmony ? Math.min(0.16, 0.04 + purityBonus + hiepBonus) : 0.03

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
    blocksConvoyPk: false,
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

function handleVoDangDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: VoDangPersistedState,
  _ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  if (dutyId === 'weekly_chore') {
    const weekBucket = typeof params.utcWeekBucket === 'number' ? Math.trunc(params.utcWeekBucket) : 0
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    state.hiepNghiaTam += 25
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, _ctx.wallNowMs)) {
      return { ok: false, reason: 'daily_chant_already_done' }
    }
    state.hiepNghiaTam += 10
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'patrol_mountain' || dutyId === 'bounty_escort_oath') {
    state.hiepNghiaTam += 10
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'penance') {
    state.taoHeartShattered = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'clear_lawful_exit' || dutyId === 'clear_that_tiet_lawful_exit') {
    state.lawfulExitCleared = true
    return { ok: true }
  }
  if (dutyId === 'unlock_sect_item') {
    return unlockVoDangItem(params, state)
  }
  return { ok: false, reason: 'unknown_sect_duty' }
}

export const voDangModule: MartialSectModule<VoDangPersistedState> = {
  identity: {
    sectId: VO_DANG_SECT_ID,
    sectElement: 'earth',
    alignment: 'orthodox',
    hubZoneId: 'sect_vo_dang',
    keyNpcIds: [
      'npc_vo_dang_truong_mon',
      'npc_vo_dang_truong_tam_phong',
      'npc_vo_dang_du_lien_chau',
      'npc_vo_dang_truong_tung_khe',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: VO_DANG_TRIAL_QUEST_IDS },
  ranksAndDuties: VO_DANG_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: VO_DANG_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: VO_DANG_COMBAT_BOXES.map((b) => b.id),
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: VO_DANG_CULTIVATION_METHODS,
    combatBoxes: VO_DANG_COMBAT_BOXES,
    passives: VO_DANG_PASSIVES,
    dualSealAffixes: VO_DANG_DUAL_SEAL_AFFIXES,
  },
  createDefaultState(params?: Record<string, unknown>): VoDangPersistedState {
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'wudang_thai_cuc_vo_chieu'
    return {
      sectElement: 'earth',
      cleanPerfectChuThienCount: 0,
      hiepNghiaTam: 0,
      martialPathMasteryFlags: {
        kiemUnlocked: starterBox === 'wudang_thai_cuc_vo_chieu',
        quyenUnlocked: starterBox === 'wudang_luong_nghi_hoa_kinh',
        khiTranUnlocked: starterBox === 'wudang_chan_vo_that_tiet',
      },
      taoHeartShattered: false,
      satKhiOffenseCount: 0,
      lawfulExitCleared: false,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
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
      evaluateCombatGauge(state, ctx) {
        const parsed = voDangPersistedStateSchema.safeParse(state)
        if (!parsed.success) {
          return buildVoDangCombatGauge(voDangModule.createDefaultState(), ctx.satKhi)
        }
        return buildVoDangCombatGauge(parsed.data, ctx.satKhi)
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
        if (!ctx || ctx.cultivationId !== 'wudang_thuan_duong_vo_cuc' || ctx.satKhi > 0) return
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
