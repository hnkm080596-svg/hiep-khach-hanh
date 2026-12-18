// Rule A13 isolated Sect #5 implementation: Cai Bang (Hanh Hoa, Orthodox).
// Implements o_y (-2 market slots) vs tinh_y (+2 market slots) symmetry, 1..9 pouch ladder,
// shard intel gating (>= 3 pouches), weekly two-way branch conversion, and Hao Khi gauge.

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
  CAI_BANG_ALL_RANKS,
  CAI_BANG_COMBAT_BOXES,
  CAI_BANG_CULTIVATION_METHODS,
  CAI_BANG_DUAL_SEAL_AFFIXES,
  CAI_BANG_PASSIVES,
  CAI_BANG_SECT_ID,
  CAI_BANG_TRIAL_QUEST_IDS,
} from './caiBangCatalog'

export type CaiBangBranch = 'o_y' | 'tinh_y'

export const caiBangPersistedStateSchema = z
  .object({
    sectElement: z.literal('fire'),
    branch: z.enum(['o_y', 'tinh_y']),
    pouchCount: z.number().int().min(1).max(9),
    lastBranchSwitchWeekBucket: z.number().int().min(-1),
    martialPathMasteryFlags: z
      .object({
        hangLongUnlocked: z.boolean(),
        daCauUnlocked: z.boolean(),
        tuyHoaUnlocked: z.boolean(),
      })
      .strict(),
    bloodKillOrderActive: z.boolean(),
    lawfulExitCleared: z.boolean(),
    lastWeeklyChoreBucket: z.number().int().min(-1).default(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
  })
  .strict()

export type CaiBangPersistedState = z.infer<typeof caiBangPersistedStateSchema>

function buildCaiBangCombatGauge(
  state: CaiBangPersistedState,
  satKhi: number,
): SectCombatGaugeSnapshot {
  const penalized = state.bloodKillOrderActive || satKhi > 0
  const haoKhiBase = Math.min(100, state.pouchCount * 10)
  const highSpirit = !penalized && state.pouchCount >= 6
  return {
    sectId: CAI_BANG_SECT_ID,
    gaugeNameKey: 'sects.cai_bang.gauge_hao_khi',
    stateId: penalized ? 'le_khi_phan_phe' : highSpirit ? 'phat_quang_ho_the' : 'dieu_hoa',
    primaryValue: penalized ? 0 : haoKhiBase,
    secondaryValue: state.pouchCount,
    capValue: 100,
    marginValue: penalized ? -20 : haoKhiBase - 30,
    damageReductionFraction: highSpirit ? 0.04 : 0,
    healingEffectivenessMultiplier: penalized ? 0.85 : 1,
    critDamagePenaltyFraction: 0,
    skillHpDrainFraction: 0,
    blocksAlcoholConsumables: false,
    blocksMeatConsumables: false,
    blocksConvoyPk: false,
    kietKhiActive: !penalized && state.pouchCount >= 3,
  }
}

function unlockCaiBangItem(params: Record<string, unknown>, state: CaiBangPersistedState): SectModuleDutyResult {
  const itemId = typeof params.itemId === 'string' ? params.itemId : ''
  const cult = CAI_BANG_CULTIVATION_METHODS.find((m) => m.id === itemId)
  if (cult) return { ok: true, unlockedCultivationId: cult.id }

  const box = CAI_BANG_COMBAT_BOXES.find((b) => b.id === itemId)
  if (box) {
    if (box.id === 'caibang_hang_long_thap_bat') state.martialPathMasteryFlags.hangLongUnlocked = true
    if (box.id === 'caibang_da_cau_bong_phap') state.martialPathMasteryFlags.daCauUnlocked = true
    if (box.id === 'caibang_tuy_hoa_lien_hoa') state.martialPathMasteryFlags.tuyHoaUnlocked = true
    return { ok: true, unlockedCombatKitId: box.id }
  }

  const passive = CAI_BANG_PASSIVES.find((p) => p.passiveId === itemId)
  if (passive) return { ok: true, unlockedPassiveId: passive.passiveId }
  return { ok: false, reason: 'unknown_sect_item' }
}

function handleCaiBangDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: CaiBangPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  const weekBucket = resolveSectWeekBucket(params, ctx.wallNowMs)

  if (dutyId === 'weekly_chore') {
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    if (state.pouchCount < 9) state.pouchCount += 1
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, ctx.wallNowMs)) {
      return { ok: false, reason: 'daily_chant_already_done' }
    }
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'penance') {
    state.bloodKillOrderActive = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'clear_lawful_exit') {
    state.lawfulExitCleared = true
    return { ok: true }
  }
  if (dutyId === 'promote_pouch') {
    if (state.pouchCount >= 9) return { ok: false, reason: 'max_pouch_reached' }
    state.pouchCount += 1
    return { ok: true }
  }
  if (dutyId === 'switch_branch_weekly') {
    if (state.lastBranchSwitchWeekBucket >= weekBucket) {
      return { ok: false, reason: 'branch_switch_cooldown_active' }
    }
    state.lastBranchSwitchWeekBucket = weekBucket
    state.branch = state.branch === 'o_y' ? 'tinh_y' : 'o_y'
    return { ok: true }
  }
  if (dutyId === 'unlock_sect_item') {
    return unlockCaiBangItem(params, state)
  }
  return { ok: false, reason: 'unknown_sect_duty' }
}

export const caiBangModule: MartialSectModule<CaiBangPersistedState> = {
  identity: {
    sectId: CAI_BANG_SECT_ID,
    sectElement: 'fire',
    sectNatures: ['gang', 'yang', 'rou'],
    alignment: 'orthodox',
    availability: 'locked_coming_soon',
    hubZoneId: 'sect_cai_bang',
    keyNpcIds: [
      'npc_cai_bang_kieu_phong',
      'npc_cai_bang_hong_that_cong',
      'npc_cai_bang_lo_huu_cuoc',
      'npc_cai_bang_truong_lao_tinh_y',
      'npc_cai_bang_truong_lao_o_y',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: CAI_BANG_TRIAL_QUEST_IDS },
  ranksAndDuties: CAI_BANG_ALL_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: CAI_BANG_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: CAI_BANG_COMBAT_BOXES.map((b) => b.id),
    canonicalV3ScrollIds: ['cai_bang_da_cau_tam_quyet'],
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: CAI_BANG_CULTIVATION_METHODS,
    combatBoxes: CAI_BANG_COMBAT_BOXES,
    passives: CAI_BANG_PASSIVES,
    dualSealAffixes: CAI_BANG_DUAL_SEAL_AFFIXES,
  },
  createDefaultState(params?: Record<string, unknown>): CaiBangPersistedState {
    const branch: CaiBangBranch = params?.branch === 'tinh_y' ? 'tinh_y' : 'o_y'
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'caibang_hang_long_thap_bat'
    return {
      sectElement: 'fire',
      branch,
      pouchCount: 3,
      lastBranchSwitchWeekBucket: -1,
      martialPathMasteryFlags: {
        hangLongUnlocked: starterBox === 'caibang_hang_long_thap_bat',
        daCauUnlocked: starterBox === 'caibang_da_cau_bong_phap',
        tuyHoaUnlocked: starterBox === 'caibang_tuy_hoa_lien_hoa',
      },
      bloodKillOrderActive: false,
      lawfulExitCleared: false,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
    }
  },
  validatePersistedState(raw: unknown) {
    const parsed = caiBangPersistedStateSchema.safeParse(raw)
    if (!parsed.success) {
      return { ok: false, errors: parsed.error.issues.map((i) => `cai_bang.${i.path.join('.')}: ${i.message}`) }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
  handleModuleDuty: handleCaiBangDuty,
  ports: {
    combatGaugeHook: {
      evaluateCombatGauge(state, ctx) {
        const parsed = caiBangPersistedStateSchema.safeParse(state)
        return parsed.success
          ? buildCaiBangCombatGauge(parsed.data, ctx.satKhi)
          : buildCaiBangCombatGauge(caiBangModule.createDefaultState(), ctx.satKhi)
      },
    },
    marketIntelHook: {
      getConsignmentSlotDelta(state) {
        const parsed = caiBangPersistedStateSchema.safeParse(state)
        if (!parsed.success) return 0
        return parsed.data.branch === 'o_y' ? -2 : 2
      },
      canAccessShardIntelFeed(state) {
        const parsed = caiBangPersistedStateSchema.safeParse(state)
        if (!parsed.success) return false
        return parsed.data.pouchCount >= 3 && !parsed.data.bloodKillOrderActive
      },
    },
  },
}
