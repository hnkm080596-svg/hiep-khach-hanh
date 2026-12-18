// Rule A13 isolated Sect #4 implementation: Dao Hoa Dao (Hanh Thuy, Neutral).
// Implements Hundred Arts profession synergy, bound Jiu Hua pills, dynamic elemental channel
// reversal/opposed Spirit check, Doan Can Lenh betrayal tracking, and strict Zod validation.

import { z } from 'zod'
import type { SectCombatGaugeSnapshot } from '../../../contracts/sect'
import type { ElementType } from '../../../foundation/element'
import {
  resolveSectWeekBucket,
  tryConsumeDailyChantDayBucket,
  type MartialSectModule,
  type SectModuleDutyContext,
  type SectModuleDutyResult,
} from '../../MartialSectKit'
import {
  DAO_HOA_BOUND_PILL_RECIPE_ID,
  DAO_HOA_COMBAT_BOXES,
  DAO_HOA_CULTIVATION_METHODS,
  DAO_HOA_DUAL_SEAL_AFFIXES,
  DAO_HOA_PASSIVES,
  DAO_HOA_RANKS,
  DAO_HOA_SECT_ID,
  DAO_HOA_TRIAL_QUEST_IDS,
} from './daoHoaCatalog'

const REVERSE_ELEMENT_CYCLE: Readonly<Record<ElementType, ElementType>> = {
  metal: 'fire',
  wood: 'metal',
  earth: 'wood',
  water: 'earth',
  fire: 'water',
}

export const daoHoaPersistedStateSchema = z
  .object({
    sectElement: z.literal('water'),
    // Aligned with Unified 6 Six Arts (0..6 mastered arts at >= 100 score).
    masteredProfessionCount: z.number().int().min(0).max(6),
    jiuHuaPillsBoundCount: z.number().int().min(0),
    martialPathMasteryFlags: z
      .object({
        tieuTranUnlocked: z.boolean(),
        chiAmKhiUnlocked: z.boolean(),
        kiemChuongUnlocked: z.boolean(),
      })
      .strict(),
    doanCanLenhActive: z.boolean(),
    lawfulExitCleared: z.boolean(),
    lastWeeklyChoreBucket: z.number().int().min(-1).default(-1),
    lastDailyChantDayBucket: z.number().int().min(-1).default(-1),
  })
  .strict()

export type DaoHoaPersistedState = z.infer<typeof daoHoaPersistedStateSchema>

function buildDaoHoaCombatGauge(state: DaoHoaPersistedState): SectCombatGaugeSnapshot {
  const highResonance = !state.doanCanLenhActive && state.masteredProfessionCount >= 3
  return {
    sectId: DAO_HOA_SECT_ID,
    gaugeNameKey: 'sects.dao_hoa_dao.gauge_ky_mon',
    stateId: state.doanCanLenhActive
      ? 'le_khi_phan_phe'
      : highResonance
        ? 'phat_quang_ho_the'
        : 'dieu_hoa',
    primaryValue: state.masteredProfessionCount,
    secondaryValue: state.jiuHuaPillsBoundCount,
    capValue: 6,
    marginValue: state.masteredProfessionCount * 20,
    damageReductionFraction: highResonance ? 0.05 : 0,
    healingEffectivenessMultiplier: state.doanCanLenhActive ? 0.85 : 1,
    critDamagePenaltyFraction: 0,
    skillHpDrainFraction: 0,
    blocksAlcoholConsumables: false,
    blocksMeatConsumables: false,
    blocksConvoyPk: false,
    // Decision 3A: Bagua Sheng/Kai Gate enables EXCHANGE_PIANXIANG under high resonance.
    grantsExchangePianxiang: highResonance,
  }
}

function unlockDaoHoaItem(params: Record<string, unknown>, state: DaoHoaPersistedState): SectModuleDutyResult {
  const itemId = typeof params.itemId === 'string' ? params.itemId : ''
  const cult = DAO_HOA_CULTIVATION_METHODS.find((m) => m.id === itemId)
  if (cult) return { ok: true, unlockedCultivationId: cult.id }

  const box = DAO_HOA_COMBAT_BOXES.find((b) => b.id === itemId)
  if (box) {
    if (box.id === 'daohoa_bich_hai_trieu_sinh') state.martialPathMasteryFlags.tieuTranUnlocked = true
    if (box.id === 'daohoa_dan_chi_lan_hoa') state.martialPathMasteryFlags.chiAmKhiUnlocked = true
    if (box.id === 'daohoa_lac_anh_bich_ba') state.martialPathMasteryFlags.kiemChuongUnlocked = true
    return { ok: true, unlockedCombatKitId: box.id }
  }

  const passive = DAO_HOA_PASSIVES.find((p) => p.passiveId === itemId)
  if (passive) return { ok: true, unlockedPassiveId: passive.passiveId }
  return { ok: false, reason: 'unknown_sect_item' }
}

function handleDaoHoaDuty(
  dutyId: string,
  params: Record<string, unknown>,
  state: DaoHoaPersistedState,
  ctx: SectModuleDutyContext,
): SectModuleDutyResult {
  if (dutyId === 'weekly_chore') {
    const weekBucket = resolveSectWeekBucket(params, ctx.wallNowMs)
    if (state.lastWeeklyChoreBucket >= weekBucket) return { ok: false, reason: 'weekly_chore_already_done' }
    state.lastWeeklyChoreBucket = weekBucket
    state.masteredProfessionCount = Math.min(6, state.masteredProfessionCount + 1)
    return { ok: true, contributionDelta: 120 }
  }
  if (dutyId === 'chant') {
    if (!tryConsumeDailyChantDayBucket(params, state, ctx.wallNowMs)) {
      return { ok: false, reason: 'daily_chant_already_done' }
    }
    return { ok: true, contributionDelta: 25 }
  }
  if (dutyId === 'penance') {
    state.doanCanLenhActive = false
    return { ok: true, clearSatKhi: true }
  }
  if (dutyId === 'clear_lawful_exit') {
    state.lawfulExitCleared = true
    return { ok: true }
  }
  if (dutyId === 'craft_jiu_hua_pill') {
    const qty =
      typeof params.quantity === 'number' && Number.isFinite(params.quantity)
        ? Math.max(1, Math.min(10, Math.trunc(params.quantity)))
        : 1
    state.jiuHuaPillsBoundCount += qty
    return { ok: true, contributionDelta: qty * 10 }
  }
  if (dutyId === 'sync_hundred_arts') {
    const count =
      typeof params.masteredCount === 'number' && Number.isFinite(params.masteredCount)
        ? Math.max(0, Math.min(6, Math.trunc(params.masteredCount)))
        : state.masteredProfessionCount
    state.masteredProfessionCount = count
    return { ok: true }
  }
  if (dutyId === 'unlock_sect_item') {
    return unlockDaoHoaItem(params, state)
  }
  return { ok: false, reason: 'unknown_sect_duty' }
}

export const daoHoaModule: MartialSectModule<DaoHoaPersistedState> = {
  identity: {
    sectId: DAO_HOA_SECT_ID,
    sectElement: 'water',
    sectNatures: ['yin', 'rou'],
    alignment: 'neutral',
    availability: 'locked_coming_soon',
    hubZoneId: 'sect_dao_hoa_dao',
    keyNpcIds: [
      'npc_dao_hoa_hoang_duoc_su',
      'npc_dao_hoa_hoang_dung',
      'npc_dao_hoa_khuc_linh_phong',
      'npc_dao_hoa_luc_thua_phong',
    ],
  },
  entryTrial: { minRealmId: 'postnatal', trialQuestIds: DAO_HOA_TRIAL_QUEST_IDS },
  ranksAndDuties: DAO_HOA_RANKS,
  heartMethods: {
    cultivationHeartMethodIds: DAO_HOA_CULTIVATION_METHODS.map((m) => m.id),
    combatHeartMethodIds: DAO_HOA_COMBAT_BOXES.map((b) => b.id),
    canonicalV3ScrollIds: ['dao_hoa_bich_hai_trieu_sinh'],
    sectExclusive: true,
  },
  betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
  content: {
    cultivationMethods: DAO_HOA_CULTIVATION_METHODS,
    combatBoxes: DAO_HOA_COMBAT_BOXES,
    passives: DAO_HOA_PASSIVES,
    dualSealAffixes: DAO_HOA_DUAL_SEAL_AFFIXES,
  },
  createDefaultState(params?: Record<string, unknown>): DaoHoaPersistedState {
    const starterBox = typeof params?.starterBoxId === 'string' ? params.starterBoxId : 'daohoa_bich_hai_trieu_sinh'
    return {
      sectElement: 'water',
      masteredProfessionCount: 0,
      jiuHuaPillsBoundCount: 0,
      martialPathMasteryFlags: {
        tieuTranUnlocked: starterBox === 'daohoa_bich_hai_trieu_sinh',
        chiAmKhiUnlocked: starterBox === 'daohoa_dan_chi_lan_hoa',
        kiemChuongUnlocked: starterBox === 'daohoa_lac_anh_bich_ba',
      },
      doanCanLenhActive: false,
      lawfulExitCleared: false,
      lastWeeklyChoreBucket: -1,
      lastDailyChantDayBucket: -1,
    }
  },
  validatePersistedState(raw: unknown) {
    const parsed = daoHoaPersistedStateSchema.safeParse(raw)
    if (!parsed.success) {
      return { ok: false, errors: parsed.error.issues.map((i) => `dao_hoa_dao.${i.path.join('.')}: ${i.message}`) }
    }
    return { ok: true, value: structuredClone(parsed.data), errors: [] }
  },
  handleModuleDuty: handleDaoHoaDuty,
  ports: {
    combatGaugeHook: {
      evaluateCombatGauge(state) {
        const parsed = daoHoaPersistedStateSchema.safeParse(state)
        return parsed.success
          ? buildDaoHoaCombatGauge(parsed.data)
          : buildDaoHoaCombatGauge(daoHoaModule.createDefaultState())
      },
    },
    pianxiangChannelHook: {
      resolvePianxiangOverride(baseNature, state) {
        const parsed = daoHoaPersistedStateSchema.safeParse(state)
        if (!parsed.success || parsed.data.masteredProfessionCount < 1) return baseNature
        if (baseNature === 'yin') return 'yang'
        if (baseNature === 'yang') return 'yin'
        if (baseNature === 'gang') return 'rou'
        if (baseNature === 'rou') return 'gang'
        return baseNature
      },
      onChannelOpposedStatCheck(casterNeiLi, targetNeiLi) {
        const ratio = (casterNeiLi - targetNeiLi) / Math.max(20, Math.abs(targetNeiLi) + 20)
        return Math.round(Math.max(0.75, Math.min(1.35, 1 + ratio * 0.25)) * 1000) / 1000
      },
    },
    elementChannelHook: {
      resolveElementOverride(baseElement, state) {
        const parsed = daoHoaPersistedStateSchema.safeParse(state)
        if (!parsed.success || parsed.data.masteredProfessionCount < 1) return baseElement
        return REVERSE_ELEMENT_CYCLE[baseElement]
      },
      onChannelOpposedStatCheck(casterSpirit, targetSpirit) {
        const ratio = (casterSpirit - targetSpirit) / Math.max(20, Math.abs(targetSpirit) + 20)
        return Math.round(Math.max(0.75, Math.min(1.35, 1 + ratio * 0.25)) * 1000) / 1000
      },
    },
    professionSynergyHook: {
      getAdditionalBoundRecipeIds() {
        return [DAO_HOA_BOUND_PILL_RECIPE_ID]
      },
      getProfessionSynergyBonus(_professionId, state) {
        const parsed = daoHoaPersistedStateSchema.safeParse(state)
        return parsed.success ? Math.min(0.25, parsed.data.masteredProfessionCount * 0.05) : 0
      },
    },
  },
}
