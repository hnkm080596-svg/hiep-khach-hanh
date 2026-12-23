// Pluggable GameFeatureModule owning 7-Slot Equipment Layer-2 stats (Huong 2B):
// WeaponWeiLi (or 65% bare-hand fallback), +4%/level Slot Enhance (0..20),
// per-item Forge Uses tracking, Mount moveSpeedBonus, 7 Precious Minerals, and 12 Masterwork Passives.

import { z } from 'zod'
import {
  EQUIPMENT_RARITIES,
  EQUIPMENT_SLOT_IDS,
  EQUIPMENT_TIER_ORIGINS,
  MAX_EQUIPMENT_PAGES,
  MAX_SLOT_ENHANCE_LEVEL,
  mountStateSchema,
  SOCKETABLE_COMBAT_SLOTS,
  v3SubAffixEntrySchema,
  type EquipmentSlotId,
  type SocketableSlotId,
} from '../contracts/equipment'
import { getMountMoveSpeedBonusByTier } from '../../data/equipment/mountCatalog'
import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import { getRealmTierIndex, REALM_IDS } from '../foundation/realm'
import type {
  GameFeatureModule,
  KernelCommandResult,
  KernelModuleContext,
  StatContribution,
} from '../kernel/GameModule'
import { WEAPON_MASTERY_KEYS, type WeaponMasteryKey } from '../stats/CompactRealmCaps'
import {
  computeSelfCultivatedBaseStats,
  type SelfCultivatedBaseStats,
} from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { clampLegacyCompactFlatStats } from './V3SubAffixCatalog'
import {
  buildBlueprintAndMineralLayer2Contributions,
  computeWeaponWeiLi,
  resolveBareHandWeaponFallback,
  type EquippedMineralAndPassiveEntry,
} from './EquipmentV3Policy'

export const EQUIPMENT_V3_MODULE_ID = 'equipment_v3'

const equippedSlotV3Schema = z
  .object({
    itemId: z.string().min(1),
    slotId: z.enum(EQUIPMENT_SLOT_IDS),
    realmId: z.enum(REALM_IDS),
    rarity: z.enum(EQUIPMENT_RARITIES),
    weaponType: z.enum(WEAPON_MASTERY_KEYS).optional(),
    tierOrigin: z.enum(EQUIPMENT_TIER_ORIGINS).optional(),
    baseRollFactor: z.number().finite().min(0.8).max(1.25).optional(),
    blueprintId: z.string().min(1).optional(),
    blueprintPassiveId: z.string().min(1).optional(),
    infusedMineralId: z.string().min(1).optional(),
    forgeUsesTotal: z.number().int().min(0).max(20).optional(),
    forgeUsesRemaining: z.number().int().min(0).max(20).optional(),
    isBound: z.boolean().default(false),
    flatStats: z.record(z.string().min(1), z.number().finite()).default({}),
    pctStats: z.record(z.string().min(1), z.number().finite()).default({}),
    v3SubAffixes: z.array(v3SubAffixEntrySchema).max(5).optional(),
    mountMoveSpeedBonus: z.number().finite().min(0).max(0.4).optional(),
  })
  .strict()

export const equipmentV3StateSchema = z
  .object({
    slotEnhanceLevels: z
      .object({
        weapon: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        helmet: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        armor: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        boots: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        ring: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        necklace: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        mount: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL).default(0),
      })
      .strict(),
    equipped: z
      .object({
        weapon: equippedSlotV3Schema.optional(),
        helmet: equippedSlotV3Schema.optional(),
        armor: equippedSlotV3Schema.optional(),
        boots: equippedSlotV3Schema.optional(),
        ring: equippedSlotV3Schema.optional(),
        necklace: equippedSlotV3Schema.optional(),
        mount: equippedSlotV3Schema.optional(),
      })
      .strict(),
    activeEquipmentPageIndex: z.number().int().min(0).max(MAX_EQUIPMENT_PAGES - 1).default(0),
    unlockedEquipmentPages: z.number().int().min(1).max(MAX_EQUIPMENT_PAGES).default(1),
    mountState: mountStateSchema.default({ tier: 0, mountId: null }),
  })
  .strict()

export type EquipmentV3State = z.infer<typeof equipmentV3StateSchema>

export function createInitialEquipmentV3State(): EquipmentV3State {
  return {
    slotEnhanceLevels: { weapon: 0, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 0 },
    equipped: {},
    activeEquipmentPageIndex: 0,
    unlockedEquipmentPages: 1,
    mountState: { tier: 0, mountId: null },
  }
}

function readSelfCultivatedForEquipmentV3(ctx: KernelModuleContext): SelfCultivatedBaseStats {
  const unitStats = ctx.getReadonlyState<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const body = ctx.getReadonlyState<BodyChaptersV3State>('body_meridians_v3')
  const xinfa = ctx.getReadonlyState<XinfaPersistedState>('xinfa_v3')
  return computeSelfCultivatedBaseStats(unitStats, body, xinfa)
}

function resolveEquippedWeaponV3(
  state: EquipmentV3State | undefined,
  selfStats: SelfCultivatedBaseStats,
): {
  readonly weaponType: WeaponMasteryKey
  readonly weaponWeiLi: number
  readonly bareHanded: boolean
  readonly effectiveRealmId: (typeof REALM_IDS)[number]
  readonly effectiveTierIndex: number
} {
  const weapon = state?.equipped.weapon
  if (!weapon) {
    const fb = resolveBareHandWeaponFallback({
      quyenMastery: selfStats.weaponMasteries.quyen,
      selfTiLi: selfStats.tiLi,
      selfNeiLi: selfStats.neiLi,
    })
    return {
      ...fb,
      bareHanded: true,
      effectiveRealmId: 'postnatal',
      effectiveTierIndex: 0,
    }
  }
  return {
    weaponType: weapon.weaponType ?? 'quyen',
    weaponWeiLi: computeWeaponWeiLi({
      realmId: weapon.realmId,
      rarity: weapon.rarity,
      slotEnhanceLevel: state.slotEnhanceLevels.weapon,
      tierOrigin: weapon.tierOrigin,
      baseRollFactor: weapon.baseRollFactor,
    }),
    bareHanded: false,
    effectiveRealmId: weapon.realmId,
    effectiveTierIndex: getRealmTierIndex(weapon.realmId),
  }
}

export function resolveMountMoveSpeedBonusV3(state: EquipmentV3State | undefined): number {
  const tier = state?.mountState?.tier ?? 0
  if (tier > 0) {
    return Number(Math.min(0.4, getMountMoveSpeedBonusByTier(tier)).toFixed(4))
  }
  const legacyMount = state?.equipped.mount
  if (!legacyMount) return 0
  const base = legacyMount.mountMoveSpeedBonus ?? 0.15
  const enhanceScale = 1 + (state?.slotEnhanceLevels.mount ?? 0) * 0.01
  return Number(Math.min(0.4, base * enhanceScale).toFixed(4))
}

function addScaledStatsRecord(
  target: Record<string, number>,
  source: Readonly<Record<string, number>> | undefined,
  scale: number,
  maxAbsFilter?: number,
): void {
  for (const [k, v] of Object.entries(source ?? {})) {
    if (!Number.isFinite(v)) continue
    if (maxAbsFilter !== undefined && Math.abs(v) > maxAbsFilter) continue
    target[k] = Number(((target[k] ?? 0) + v * scale).toFixed(4))
  }
}

function accumulateEquippedItemContributionV3(
  state: EquipmentV3State,
  slotId: (typeof EQUIPMENT_SLOT_IDS)[number],
  flatStats: Record<string, number>,
  pctStats: Record<string, number>,
  mineralAndPassiveEntries: EquippedMineralAndPassiveEntry[],
): void {
  const item = state.equipped[slotId]
  if (!item) return
  const enhanceRate = slotId === 'mount' ? 0.01 : 0.04
  const enhanceScale = 1 + state.slotEnhanceLevels[slotId] * enhanceRate
  const clampedFlats = clampLegacyCompactFlatStats(item.flatStats)
  addScaledStatsRecord(flatStats, clampedFlats, enhanceScale)
  addScaledStatsRecord(pctStats, item.pctStats, enhanceScale, 1.0)
  for (const sub of item.v3SubAffixes ?? []) {
    if (!Number.isFinite(sub.value) || sub.value <= 0) continue
    const target = sub.kind === 'pct' ? pctStats : flatStats
    target[sub.statKey] = Number(((target[sub.statKey] ?? 0) + sub.value).toFixed(4))
  }
  const hasMineralOrPassive = Boolean(item.infusedMineralId || item.blueprintPassiveId)
  if ((SOCKETABLE_COMBAT_SLOTS as readonly string[]).includes(slotId) && hasMineralOrPassive) {
    mineralAndPassiveEntries.push({
      slotId: slotId as SocketableSlotId,
      effectiveTierIndex: getRealmTierIndex(item.realmId),
      ...(item.infusedMineralId ? { infusedMineralId: item.infusedMineralId } : {}),
      ...(item.blueprintPassiveId ? { blueprintPassiveId: item.blueprintPassiveId } : {}),
      ...(typeof clampedFlats.maxHp === 'number' ? { baseSlotMaxHp: Math.round(clampedFlats.maxHp * enhanceScale) } : {}),
    })
  }
}

function buildEquipmentV3Layer2Contributions(
  state: EquipmentV3State,
  selfStats: SelfCultivatedBaseStats,
): readonly StatContribution[] {
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  const resolvedWeapon = resolveEquippedWeaponV3(state, selfStats)
  flatStats.weaponWeiLi = resolvedWeapon.weaponWeiLi

  const mineralAndPassiveEntries: EquippedMineralAndPassiveEntry[] = []
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    accumulateEquippedItemContributionV3(state, slotId, flatStats, pctStats, mineralAndPassiveEntries)
  }

  const tags: string[] = []
  if (resolvedWeapon.bareHanded || resolvedWeapon.weaponType === 'quyen') {
    tags.push('WEAPON_IS_UNARMED_OR_QUYEN')
  }
  const out: StatContribution[] = [
    { sourceId: 'equipment_v3_slots', layer: 2, flatStats, pctStats, ...(tags.length > 0 ? { tags } : {}) },
  ]
  if (mineralAndPassiveEntries.length > 0) {
    out.push(...buildBlueprintAndMineralLayer2Contributions(mineralAndPassiveEntries))
  }
  return out
}

function handleEquipSlotItem(
  state: EquipmentV3State,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  const parsed = equippedSlotV3Schema.safeParse(payload?.item)
  if (!parsed.success) return { ok: false, reason: 'invalid_equipment_v3_item' }
  state.equipped[parsed.data.slotId] = structuredClone(parsed.data)
  ctx.emit('equipment_v3:equipped', { slotId: parsed.data.slotId, weaponType: parsed.data.weaponType })
  return { ok: true, data: { slotId: parsed.data.slotId } }
}

function handleSyncSlotEnhanceLevels(
  state: EquipmentV3State,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const levels = payload?.slotEnhanceLevels as Partial<Record<EquipmentSlotId, unknown>> | undefined
  if (!levels || typeof levels !== 'object') return { ok: false, reason: 'invalid_slot_enhance_levels' }
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const raw = levels[slotId]
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      state.slotEnhanceLevels[slotId] = Math.max(0, Math.min(MAX_SLOT_ENHANCE_LEVEL, Math.trunc(raw)))
    }
  }
  return { ok: true, data: { slotEnhanceLevels: { ...state.slotEnhanceLevels } } }
}

function handleEquipmentV3Command(
  state: EquipmentV3State,
  action: string,
  payload: Readonly<Record<string, unknown>> | undefined,
  ctx: KernelModuleContext,
): KernelCommandResult {
  if (action === 'equip_slot_item') return handleEquipSlotItem(state, payload, ctx)
  if (action === 'sync_slot_enhance_levels') return handleSyncSlotEnhanceLevels(state, payload)
  if (action === 'set_mount_state') {
    const parsed = mountStateSchema.safeParse(payload?.mountState)
    if (!parsed.success) return { ok: false, reason: 'invalid_mount_state' }
    state.mountState = { ...parsed.data }
    state.equipped.mount = undefined
    ctx.emit('equipment_v3:mount_updated', { ...state.mountState })
    return { ok: true, data: { mountState: { ...state.mountState } } }
  }
  if (action === 'sync_equipment_pages_meta') {
    const unlockedRaw = Number(payload?.unlockedEquipmentPages)
    const activeRaw = Number(payload?.activeEquipmentPageIndex)
    if (Number.isInteger(unlockedRaw) && unlockedRaw >= 1 && unlockedRaw <= MAX_EQUIPMENT_PAGES) {
      state.unlockedEquipmentPages = unlockedRaw
    }
    if (Number.isInteger(activeRaw) && activeRaw >= 0 && activeRaw < state.unlockedEquipmentPages) {
      state.activeEquipmentPageIndex = activeRaw
    }
    return {
      ok: true,
      data: {
        activeEquipmentPageIndex: state.activeEquipmentPageIndex,
        unlockedEquipmentPages: state.unlockedEquipmentPages,
      },
    }
  }
  if (action === 'unequip_slot') {
    const slotId = payload?.slotId as EquipmentSlotId | undefined
    if (!slotId || !(EQUIPMENT_SLOT_IDS as readonly string[]).includes(slotId)) return { ok: false, reason: 'invalid_slot_id' }
    state.equipped[slotId] = undefined
    ctx.emit('equipment_v3:unequipped', { slotId })
    return { ok: true, data: { slotId } }
  }
  return { ok: false, reason: 'unknown_action' }
}

export function createEquipmentV3FeatureModule(): GameFeatureModule<EquipmentV3State> {
  return {
    id: EQUIPMENT_V3_MODULE_ID,
    saveSliceKey: 'equipmentV3',
    priority: 25,
    createInitialState: () => createInitialEquipmentV3State(),
    validateState: (raw) => {
      const parsed = equipmentV3StateSchema.safeParse(raw)
      return parsed.success ? structuredClone(parsed.data) : createInitialEquipmentV3State()
    },
    contributeStats(state: EquipmentV3State, ctx: KernelModuleContext): readonly StatContribution[] {
      const selfStats = readSelfCultivatedForEquipmentV3(ctx)
      return buildEquipmentV3Layer2Contributions(state, selfStats)
    },
    handleCommand: handleEquipmentV3Command,
    exportUiContract(state: EquipmentV3State, ctx: KernelModuleContext): Readonly<Record<string, unknown>> {
      const selfStats = readSelfCultivatedForEquipmentV3(ctx)
      return {
        slotEnhanceLevels: { ...state.slotEnhanceLevels },
        equipped: structuredClone(state.equipped),
        activeEquipmentPageIndex: state.activeEquipmentPageIndex,
        unlockedEquipmentPages: state.unlockedEquipmentPages,
        mountState: { ...state.mountState },
        resolvedWeapon: resolveEquippedWeaponV3(state, selfStats),
        mountMoveSpeedBonus: resolveMountMoveSpeedBonusV3(state),
      }
    },
  }
}
