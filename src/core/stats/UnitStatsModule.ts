// Pluggable GameFeatureModule owning raw Layer-0 player stats, 6 Weapon Masteries,
// and canonical Layer-0 resource/affiliation flags (v3.2).
// Strictly persists ONLY Layer-0 stats (never assembled 7-layer totals - Rule A1).

import { z } from 'zod'
import {
  DEFAULT_ORIGIN_ID,
  getOriginPassiveModifiers,
  isOriginId,
  ORIGIN_IDS,
  type OriginId,
} from '../../data/character/originsCatalog'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import {
  createInitialLayer0BaseStats,
  createInitialWeaponMasteries,
  FLAT_FUYUAN_CAP,
  FLAT_WUXING_CAP,
  getRealmDuongThanhCaps,
  GLOBAL_LUC_CAN_TOTAL_CAP,
  GLOBAL_WEAPON_MASTERY_CAP,
  LAYER0_BASE_STAT_KEYS,
  layer0BaseStatsSchema,
  layer0WeaponMasteriesSchema,
  WEAPON_MASTERY_KEYS,
  type Layer0BaseStatKey,
  type WeaponMasteryKey,
} from './CompactRealmCaps'

export const UNIT_STATS_MODULE_ID = 'unit_stats_v3'

export const unitStatsLayer0StateSchema = z
  .object({
    realmId: z.enum(REALM_IDS),
    layer: z.number().int().min(1).max(12).optional().default(1),
    originId: z.enum(ORIGIN_IDS).optional().default(DEFAULT_ORIGIN_ID),
    layer0BaseStats: layer0BaseStatsSchema,
    layer0WeaponMasteries: layer0WeaponMasteriesSchema,
    insightCurrent: z.number().finite().min(0).default(0),
    combatExp: z.number().finite().min(0).default(0),
    totalInsightGained: z.number().finite().min(0).default(0),
    realmInsightAccumulated: z.number().finite().min(0).optional().default(0),
    silverBalance: z.number().int().min(0).default(0),
    activeSectId: z.string().min(1).nullable().default(null),
    hasThanhThuTalent: z.boolean().default(false),
    hasCanCoThamHauTalent: z.boolean().default(false),
    hasDaTaiTalent: z.boolean().default(false),
    hasSpecialistTalent: z.boolean().default(false),
    selectedTalentIds: z.array(z.string().min(1)).max(8).default([]),
  })
  .strict()

export type UnitStatsLayer0State = z.infer<typeof unitStatsLayer0StateSchema>

export function createInitialUnitStatsLayer0State(): UnitStatsLayer0State {
  return {
    realmId: 'postnatal',
    layer: 1,
    originId: DEFAULT_ORIGIN_ID,
    layer0BaseStats: createInitialLayer0BaseStats(),
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    insightCurrent: 0,
    combatExp: 0,
    totalInsightGained: 0,
    realmInsightAccumulated: 0,
    silverBalance: 0,
    activeSectId: null,
    hasThanhThuTalent: false,
    hasCanCoThamHauTalent: false,
    hasDaTaiTalent: false,
    hasSpecialistTalent: false,
    selectedTalentIds: [],
  }
}

function round4NonNeg(val: number): number {
  return Number.isFinite(val) && val > 0 ? Number(val.toFixed(4)) : 0
}

function getLayer0StatCap(key: Layer0BaseStatKey): number {
  if (key === 'wuXing') return FLAT_WUXING_CAP
  if (key === 'fuYuan') return FLAT_FUYUAN_CAP
  return GLOBAL_LUC_CAN_TOTAL_CAP
}

function applySingleStatGain(state: UnitStatsLayer0State, key: Layer0BaseStatKey, delta: number): number {
  const cap = getLayer0StatCap(key)
  const next = Math.min(cap, Number((state.layer0BaseStats[key] + delta).toFixed(4)))
  state.layer0BaseStats[key] = next
  return next
}

function applySingleMasteryGain(state: UnitStatsLayer0State, key: WeaponMasteryKey, delta: number): number {
  const next = Math.min(GLOBAL_WEAPON_MASTERY_CAP, Number((state.layer0WeaponMasteries[key] + delta).toFixed(4)))
  state.layer0WeaponMasteries[key] = next
  return next
}

type StatsPayload = Readonly<Record<string, unknown>> | undefined
type StatsActionHandler = (
  state: UnitStatsLayer0State,
  payload: StatsPayload,
  ctx: KernelModuleContext,
) => KernelCommandResult

const UNIT_STATS_HANDLERS: Readonly<Record<string, StatsActionHandler>> = {
  train_layer0_stat: (state, payload, ctx) => {
    const key = payload?.statKey as Layer0BaseStatKey | undefined
    const delta = typeof payload?.delta === 'number' && Number.isFinite(payload.delta) ? payload.delta : 0
    if (!key || !(LAYER0_BASE_STAT_KEYS as readonly string[]).includes(key) || delta <= 0) {
      return { ok: false, reason: 'invalid_stat_training_input' }
    }
    const before = state.layer0BaseStats[key]
    const after = applySingleStatGain(state, key, delta)
    ctx.emit('unit_stats:layer0_changed', { statKey: key, before, after })
    return { ok: true, data: { statKey: key, before, after, cap: getLayer0StatCap(key) } }
  },
  train_weapon_mastery: (state, payload, ctx) => {
    const key = payload?.weaponKey as WeaponMasteryKey | undefined
    const delta = typeof payload?.delta === 'number' && Number.isFinite(payload.delta) ? payload.delta : 0
    if (!key || !(WEAPON_MASTERY_KEYS as readonly string[]).includes(key) || delta <= 0) {
      return { ok: false, reason: 'invalid_mastery_training_input' }
    }
    const before = state.layer0WeaponMasteries[key]
    const after = applySingleMasteryGain(state, key, delta)
    ctx.emit('unit_stats:mastery_changed', { weaponKey: key, before, after })
    return { ok: true, data: { weaponKey: key, before, after, cap: GLOBAL_WEAPON_MASTERY_CAP } }
  },
  apply_training_gains: (state, payload, ctx) => {
    const statGains = (payload?.statGains ?? {}) as Readonly<Partial<Record<Layer0BaseStatKey, number>>>
    const masteryGains = (payload?.weaponMasteryGains ?? {}) as Readonly<Partial<Record<WeaponMasteryKey, number>>>
    const realmCaps = payload?.enforceRealmCap === true ? getRealmDuongThanhCaps(state.realmId) : null
    const appliedStatGains: Partial<Record<Layer0BaseStatKey, number>> = {}
    const appliedWeaponMasteryGains: Partial<Record<WeaponMasteryKey, number>> = {}
    for (const [rawKey, delta] of Object.entries(statGains)) {
      if ((LAYER0_BASE_STAT_KEYS as readonly string[]).includes(rawKey) && typeof delta === 'number' && Number.isFinite(delta) && delta > 0) {
        const key = rawKey as Layer0BaseStatKey
        const before = state.layer0BaseStats[key]
        const realmCap = realmCaps
          ? (key === 'wuXing' ? realmCaps.wuXingCap : key === 'fuYuan' ? FLAT_FUYUAN_CAP : realmCaps.lucCanCap)
          : getLayer0StatCap(key)
        const allowedDelta = Math.max(0, Math.min(delta, Math.max(before, realmCap) - before))
        const after = allowedDelta > 0 ? applySingleStatGain(state, key, allowedDelta) : before
        appliedStatGains[key] = Number(Math.max(0, after - before).toFixed(4))
      }
    }
    for (const [rawKey, delta] of Object.entries(masteryGains)) {
      if ((WEAPON_MASTERY_KEYS as readonly string[]).includes(rawKey) && typeof delta === 'number' && Number.isFinite(delta) && delta > 0) {
        const key = rawKey as WeaponMasteryKey
        const before = state.layer0WeaponMasteries[key]
        const realmCap = realmCaps ? Math.min(GLOBAL_WEAPON_MASTERY_CAP, realmCaps.weaponMasteryCap) : GLOBAL_WEAPON_MASTERY_CAP
        const allowedDelta = Math.max(0, Math.min(delta, Math.max(before, realmCap) - before))
        const after = allowedDelta > 0 ? applySingleMasteryGain(state, key, allowedDelta) : before
        appliedWeaponMasteryGains[key] = Number(Math.max(0, after - before).toFixed(4))
      }
    }
    ctx.emit('unit_stats:training_applied', { realmId: state.realmId })
    return {
      ok: true,
      data: {
        appliedStatGains,
        appliedWeaponMasteryGains,
        layer0BaseStats: { ...state.layer0BaseStats },
        layer0WeaponMasteries: { ...state.layer0WeaponMasteries },
      },
    }
  },
  set_realm: (state, payload, ctx) => {
    const realmId = payload?.realmId as RealmId | undefined
    if (!realmId || !(REALM_IDS as readonly string[]).includes(realmId)) {
      return { ok: false, reason: 'invalid_realm_id' }
    }
    state.realmId = realmId
    if (typeof payload?.realmInsightAccumulated === 'number' && Number.isFinite(payload.realmInsightAccumulated)) {
      state.realmInsightAccumulated = Math.max(state.realmInsightAccumulated, round4NonNeg(payload.realmInsightAccumulated))
    }
    ctx.emit('unit_stats:realm_changed', { realmId: state.realmId, layer: state.layer })
    return { ok: true, data: { realmId: state.realmId, layer: state.layer, realmInsightAccumulated: state.realmInsightAccumulated } }
  },
  credit_insight: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? round4NonNeg(payload.amount) : 0
    const countTowardTotal = payload?.countTowardTotal !== false
    const totalAmount =
      typeof payload?.totalAmount === 'number' && Number.isFinite(payload.totalAmount)
        ? Math.max(amount, round4NonNeg(payload.totalAmount))
        : amount
    state.insightCurrent = round4NonNeg(state.insightCurrent + amount)
    if (countTowardTotal) {
      state.totalInsightGained = round4NonNeg(state.totalInsightGained + totalAmount)
      state.realmInsightAccumulated = Math.max(state.realmInsightAccumulated, state.totalInsightGained)
    }
    return {
      ok: true,
      data: {
        insightCurrent: state.insightCurrent,
        totalInsightGained: state.totalInsightGained,
        realmInsightAccumulated: state.realmInsightAccumulated,
        layer: state.layer,
      },
    }
  },
  spend_insight: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? round4NonNeg(payload.amount) : 0
    if (amount <= 0) return { ok: true, data: { insightCurrent: state.insightCurrent } }
    if (state.insightCurrent + 1e-6 < amount) return { ok: false, reason: 'insufficient_insight' }
    state.insightCurrent = round4NonNeg(state.insightCurrent - amount)
    return { ok: true, data: { insightCurrent: state.insightCurrent, spent: amount } }
  },
  credit_combat_exp: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? Math.max(0, Math.floor(payload.amount)) : 0
    state.combatExp += amount
    return { ok: true, data: { combatExp: state.combatExp } }
  },
  spend_combat_exp: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? Math.max(0, Math.floor(payload.amount)) : 0
    if (amount <= 0) return { ok: true, data: { combatExp: state.combatExp } }
    if (state.combatExp < amount) return { ok: false, reason: 'insufficient_combat_exp' }
    state.combatExp -= amount
    return { ok: true, data: { combatExp: state.combatExp, spent: amount } }
  },
  credit_silver: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? Math.max(0, Math.floor(payload.amount)) : 0
    state.silverBalance += amount
    return { ok: true, data: { silverBalance: state.silverBalance } }
  },
  spend_silver: (state, payload) => {
    const amount = typeof payload?.amount === 'number' && Number.isFinite(payload.amount) ? Math.max(0, Math.floor(payload.amount)) : 0
    if (amount <= 0) return { ok: true, data: { silverBalance: state.silverBalance } }
    if (state.silverBalance < amount) return { ok: false, reason: 'insufficient_silver' }
    state.silverBalance -= amount
    return { ok: true, data: { silverBalance: state.silverBalance, spent: amount } }
  },
  set_origin: (state, payload, ctx) => {
    const rawOrigin = payload?.originId
    if (!isOriginId(rawOrigin)) return { ok: false, reason: 'invalid_origin_id' }
    state.originId = rawOrigin
    ctx.emit('unit_stats:origin_changed', { originId: rawOrigin })
    return { ok: true, data: { originId: rawOrigin } }
  },
  apply_creation_profile: (state, payload, ctx) => {
    const rawOrigin = payload?.originId
    if (!isOriginId(rawOrigin)) return { ok: false, reason: 'invalid_origin_id' }
    state.originId = rawOrigin
    const rawStats = payload?.layer0BaseStats as Partial<Record<Layer0BaseStatKey, number>> | undefined
    if (rawStats) {
      for (const key of LAYER0_BASE_STAT_KEYS) {
        const val = rawStats[key]
        if (typeof val === 'number' && Number.isFinite(val)) {
          state.layer0BaseStats[key] = Math.min(getLayer0StatCap(key), Math.max(0, val))
        }
      }
    }
    state.layer0WeaponMasteries = createInitialWeaponMasteries()
    if (typeof payload?.starterSilver === 'number' && Number.isFinite(payload.starterSilver)) {
      state.silverBalance = Math.max(0, Math.floor(payload.starterSilver))
    }
    ctx.emit('unit_stats:origin_changed', { originId: rawOrigin })
    return { ok: true, data: { originId: rawOrigin, layer0BaseStats: { ...state.layer0BaseStats } } }
  },
  set_affiliation_and_talents: (state, payload, ctx) => {
    const prevSect = state.activeSectId
    if (payload && 'activeSectId' in payload) {
      state.activeSectId = typeof payload.activeSectId === 'string' && payload.activeSectId.length > 0 ? payload.activeSectId : null
    }
    // Breakthrough talents purged in v3.2; always keep legacy flags cleared.
    state.hasThanhThuTalent = false
    state.hasCanCoThamHauTalent = false
    state.hasDaTaiTalent = false
    state.hasSpecialistTalent = false
    state.selectedTalentIds = []
    if (prevSect !== state.activeSectId) {
      ctx.emit('unit_stats:affiliation_changed', { previousSectId: prevSect, activeSectId: state.activeSectId })
    }
    return { ok: true, data: { activeSectId: state.activeSectId } }
  },
  sync_progress: (state, payload, ctx) => {
    if (!payload) return { ok: true, data: { realmId: state.realmId, layer: state.layer } }
    const prevRealm = state.realmId
    if (typeof payload.realmId === 'string' && (REALM_IDS as readonly string[]).includes(payload.realmId)) {
      state.realmId = payload.realmId as RealmId
    }
    if (typeof payload.realmInsightAccumulated === 'number' && Number.isFinite(payload.realmInsightAccumulated)) {
      state.realmInsightAccumulated = Math.max(state.realmInsightAccumulated, round4NonNeg(payload.realmInsightAccumulated))
    }
    if (typeof payload.insightCurrent === 'number' && Number.isFinite(payload.insightCurrent)) {
      state.insightCurrent = round4NonNeg(payload.insightCurrent)
    }
    if (typeof payload.combatExp === 'number' && Number.isFinite(payload.combatExp)) {
      state.combatExp = Math.max(0, Math.floor(payload.combatExp))
    }
    if (typeof payload.totalInsightGained === 'number' && Number.isFinite(payload.totalInsightGained)) {
      const nextTotal = Math.max(state.totalInsightGained, round4NonNeg(payload.totalInsightGained))
      state.totalInsightGained = nextTotal
      state.realmInsightAccumulated = Math.max(state.realmInsightAccumulated, nextTotal)
    }
    if (typeof payload.silverBalance === 'number' && Number.isFinite(payload.silverBalance)) {
      state.silverBalance = Math.max(0, Math.floor(payload.silverBalance))
    }
    if (state.realmId !== prevRealm) {
      ctx.emit('unit_stats:realm_changed', { realmId: state.realmId, layer: state.layer })
    }
    return {
      ok: true,
      data: {
        realmId: state.realmId,
        layer: state.layer,
        realmInsightAccumulated: state.realmInsightAccumulated,
      },
    }
  },
}

function buildOriginPassiveLayer6Contribution(originId: OriginId | undefined): StatContribution | null {
  const mod = getOriginPassiveModifiers(originId)
  const pctStats: Record<string, number> = {}
  if (mod.externalDamageBonusPct > 0) pctStats.externalDamageBonusPct = mod.externalDamageBonusPct
  if (mod.chuThienInsightGainPct > 0) pctStats.chuThienInsightGainPct = mod.chuThienInsightGainPct
  if (mod.medicineRecoveryBonusPct > 0) pctStats.healingEffectiveness = mod.medicineRecoveryBonusPct
  if (mod.moveSpeedBonusPct > 0) pctStats.moveSpeedMultiplier = mod.moveSpeedBonusPct
  if (mod.dodgeRateBonus > 0) pctStats.dodgeRate = mod.dodgeRateBonus
  if (mod.neiDefenceAddRateBonus > 0) pctStats.neiDefenceAddRate = mod.neiDefenceAddRateBonus
  if (Object.keys(pctStats).length === 0) return null
  return { sourceId: `origin_${originId ?? DEFAULT_ORIGIN_ID}`, layer: 6, pctStats }
}

export function createUnitStatsFeatureModule(): GameFeatureModule<UnitStatsLayer0State> {
  return {
    id: UNIT_STATS_MODULE_ID,
    saveSliceKey: 'unitStatsV3',
    priority: 10,
    createInitialState: () => createInitialUnitStatsLayer0State(),
    validateState: (raw) => {
      const parsed = unitStatsLayer0StateSchema.safeParse(raw)
      if (!parsed.success) return createInitialUnitStatsLayer0State()
      const data = structuredClone(parsed.data)
      data.realmInsightAccumulated = Math.max(data.realmInsightAccumulated, round4NonNeg(data.totalInsightGained))
      data.hasThanhThuTalent = false
      data.hasCanCoThamHauTalent = false
      data.hasDaTaiTalent = false
      data.hasSpecialistTalent = false
      data.selectedTalentIds = []
      return data
    },
    contributeStats: (state): readonly StatContribution[] => {
      const originContrib = buildOriginPassiveLayer6Contribution(state.originId)
      return originContrib ? [originContrib] : []
    },
    handleCommand(state, action, payload, ctx): KernelCommandResult {
      const handler = UNIT_STATS_HANDLERS[action]
      return handler ? handler(state, payload, ctx) : { ok: false, reason: 'unknown_action' }
    },
    exportUiContract(state: UnitStatsLayer0State): Readonly<Record<string, unknown>> {
      const realmDrillCaps = getRealmDuongThanhCaps(state.realmId)
      return {
        realmId: state.realmId,
        layer: state.layer,
        originId: state.originId,
        realmTotalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
        layer0SubCap: realmDrillCaps.lucCanCap,
        awarenessSubCap: realmDrillCaps.lucCanCap,
        wuXingSubCap: realmDrillCaps.wuXingCap,
        duongThanhRealmCaps: realmDrillCaps,
        layer0BaseStats: { ...state.layer0BaseStats },
        layer0WeaponMasteries: { ...state.layer0WeaponMasteries },
        weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
        insightCurrent: state.insightCurrent,
        combatExp: state.combatExp,
        totalInsightGained: state.totalInsightGained,
        realmInsightAccumulated: state.realmInsightAccumulated,
        silverBalance: state.silverBalance,
        activeSectId: state.activeSectId,
      }
    },
  }
}
