// Rule A13 isolated Sect #3 implementation: Ngu Doc Giao (Hanh Moc, Unorthodox).
// Implements 5-bug Natal Gu feeding, Doc Chuong equilibrium gauge, +20% town merchant surcharge,
// red-name cave relay refuge exemption, and strict Zod persisted state validation.

import { z } from 'zod'
import type { SectCombatGaugeSnapshot } from '../../../contracts/sect'
import {
  resolveSectWeekBucket,
  tryConsumeDailyChantDayBucket,
  type MartialSectModule,
  type SectModuleDutyContext,
  type SectModuleDutyResult,
} from '../../MartialSectKit'
import {
  NGU_DOC_BUG_TYPES,
  NGU_DOC_COMBAT_BOXES,
  NGU_DOC_CULTIVATION_METHODS,
  NGU_DOC_DUAL_SEAL_AFFIXES,
  NGU_DOC_PASSIVES,
  NGU_DOC_RANKS,
  NGU_DOC_SECT_ID,
  NGU_DOC_TRIAL_QUEST_IDS,
  type NguDocBugType,
} from './nguDocCatalog'

const NATAL_BUG_FEED_DURATION_MS = 24 * 3_600_000

export const nguDocPersistedStateSchema = z
  .object({
    sectElement: z.literal('wood'),
    natalBugType: z.enum(NGU_DOC_BUG_TYPES),
    natalBugFedUntilMs: z.number().finite().nonnegative(),
    martialPathMasteryFlags: z
      .object({
        tienCauUnlocked: z.boolean(),
        amKhiUnlocked: z.boolean(),
        chuongTraoUnlocked: z.boolean(),
      })
      .strict(),
    antiVenomDesertionDebuffActive: z.boolean(),
    lawfulExitCleared: z.boolean(),
    lastWeeklyChoreBucket: z.number().int().min(-1).default(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
  })
  .strict()

export type NguDocPersistedState = z.infer<typeof nguDocPersistedStateSchema>

function buildNguDocCombatGauge(
  state: NguDocPersistedState,
  _satKhi: number,
): SectCombatGaugeSnapshot {
  const bugIndex = NGU_DOC_BUG_TYPES.indexOf(state.natalBugType)
  // Decision 1A: Sat Khi is dormant; Doc Chuong equilibrium is 100% PvE/Solo bug-driven (35..55).
  const docChuong = state.antiVenomDesertionDebuffActive ? 90 : 35 + bugIndex * 5
  const isOverloaded = state.antiVenomDesertionDebuffActive || docChuong > 80
  const inSweetSpot = !isOverloaded && docChuong >= 30 && docChuong <= 75

  return {
    sectId: NGU_DOC_SECT_ID,
    gaugeNameKey: 'sects.ngu_doc.gauge_doc_chuong',
    stateId: isOverloaded ? 'le_khi_phan_phe' : inSweetSpot ? 'phat_quang_ho_the' : 'dieu_hoa',
    primaryValue: docChuong,
    secondaryValue: bugIndex + 1,
    capValue: 100,
    marginValue: isOverloaded ? 80 - docChuong : 75 - docChuong,
    damageReductionFraction: 0,
    healingEffectivenessMultiplier: isOverloaded ? 0.7 : 1,
    critDamagePenaltyFraction: 0,
    skillHpDrainFraction: isOverloaded ? 0.025 : 0,
    blocksAlcoholConsumables: false,
    blocksMeatConsumables: false,
    blocksConvoyPk: false,
    // Decision 1A: Hung Co Khat Huyet triggers off Doc Chuong (30..75) in 100% PvE/Solo without needing Sat Khi.
    pveSignatureActive: inSweetSpot,
  }
}

function unlockNguDocItem(params: Record<string, unknown>, state: NguDocPersistedState): SectModuleDutyResult {
  const itemId = typeof params.itemId === 'string' ? params.itemId : ''
  const cult = NGU_DOC_CULTIVATION_METHODS.find((m) => m.id === itemId)
  if (cult) return { ok: true, unlockedCultivationId: cult.id }

  const box = NGU_DOC_COMBAT_BOXES.find((b) => b.id === itemId)
  if (box) {
    if (box.id === 'ngudoc_kim_xa_toa_hon') state.martialPathMasteryFlags.tienCauUnlocked = true
    if (box.id === 'ngudoc_ham_sa_xa_anh') state.martialPathMasteryFlags.amKhiUnlocked = true
    if (box.id === 'ngudoc_van_co_thuc_tam') state.martialPathMasteryFlags.chuongTraoUnlocked = true
    return { ok: true, unlockedCombatKitId: box.id }
  }

  const passive = NGU_DOC_PASSIVES.find((p) => p.passiveId === itemId)
  if (passive) return { ok: true, unlockedPassiveId: passive.passiveId }
  return { ok: false, reason: 'unknown_sect_item' }
}

function handleNguDocDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: NguDocPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  if (dutyId === 'weekly_chore') {
    const weekBucket = resolveSectWeekBucket(params, ctx.wallNowMs)
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    state.natalBugFedUntilMs = Math.max(state.natalBugFedUntilMs, ctx.wallNowMs) + NATAL_BUG_FEED_DURATION_MS
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, ctx.wallNowMs)) {
      return { ok: false, reason: 'daily_chant_already_done' }
    }
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'penance') {
    state.antiVenomDesertionDebuffActive = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'clear_lawful_exit') {
    state.lawfulExitCleared = true
    return { ok: true }
  }
  if (dutyId === 'feed_natal_bug') {
    state.natalBugFedUntilMs = Math.max(state.natalBugFedUntilMs, ctx.wallNowMs) + NATAL_BUG_FEED_DURATION_MS
    return { ok: true, contributionDelta: 20 }
  }
  if (dutyId === 'select_natal_bug') {
    const bug = params.bugType
    if (typeof bug !== 'string' || !NGU_DOC_BUG_TYPES.includes(bug as NguDocBugType)) {
      return { ok: false, reason: 'invalid_natal_bug_type' }
    }
    state.natalBugType = bug as NguDocBugType
    return { ok: true }
  }
  if (dutyId === 'unlock_sect_item') {
    return unlockNguDocItem(params, state)
  }
  return { ok: false, reason: 'unknown_sect_duty' }
}

export const nguDocModule: MartialSectModule<NguDocPersistedState> = {
  identity: {
    sectId: NGU_DOC_SECT_ID,
    sectElement: 'wood',
    sectNatures: ['du', 'yin'],
    alignment: 'unorthodox',
    availability: 'locked_coming_soon',
    hubZoneId: 'sect_ngu_doc',
    keyNpcIds: [
      'npc_ngu_doc_lam_phuong_hoang',
      'npc_ngu_doc_ha_thiet_thu',
      'npc_ngu_doc_bach_mo',
      'npc_ngu_doc_huyet_xa',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: NGU_DOC_TRIAL_QUEST_IDS },
  ranksAndDuties: NGU_DOC_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: NGU_DOC_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: NGU_DOC_COMBAT_BOXES.map((b) => b.id),
    canonicalV3ScrollIds: ['ngu_doc_ngu_tien_doc_kinh'],
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: NGU_DOC_CULTIVATION_METHODS,
    combatBoxes: NGU_DOC_COMBAT_BOXES,
    passives: NGU_DOC_PASSIVES,
    dualSealAffixes: NGU_DOC_DUAL_SEAL_AFFIXES,
  },
  createDefaultState(params?: Record<string, unknown>): NguDocPersistedState {
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'ngudoc_kim_xa_toa_hon'
    return {
      sectElement: 'wood',
      natalBugType: 'kim_xa',
      natalBugFedUntilMs: 0,
      martialPathMasteryFlags: {
        tienCauUnlocked: starterBox === 'ngudoc_kim_xa_toa_hon',
        amKhiUnlocked: starterBox === 'ngudoc_ham_sa_xa_anh',
        chuongTraoUnlocked: starterBox === 'ngudoc_van_co_thuc_tam',
      },
      antiVenomDesertionDebuffActive: false,
      lawfulExitCleared: false,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
    }
  },
  validatePersistedState(raw: unknown) {
    const parsed = nguDocPersistedStateSchema.safeParse(raw)
    if (!parsed.success) {
      return { ok: false, errors: parsed.error.issues.map((i) => `ngu_doc.${i.path.join('.')}: ${i.message}`) }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
  handleModuleDuty: handleNguDocDuty,
  ports: {
    combatGaugeHook: {
      evaluateCombatGauge(state, ctx) {
        const parsed = nguDocPersistedStateSchema.safeParse(state)
        return parsed.success
          ? buildNguDocCombatGauge(parsed.data, ctx.satKhi)
          : buildNguDocCombatGauge(nguDocModule.createDefaultState(), ctx.satKhi)
      },
    },
    merchantPriceHook: {
      adjustMerchantPrice(_itemId, baseSilver) {
        return Math.max(1, Math.round(baseSilver * 1.2))
      },
    },
    pkComplianceHook: {
      isRelayExemptFromRedName() {
        return true
      },
    },
  },
}
