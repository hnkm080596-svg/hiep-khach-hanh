// Pure internal orchestration helpers extracted from SessionCoordinator
// to keep SessionCoordinator thin (< 350 LOC) and single-authority clean.

import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import {
  buildBodyLayer1Contribution,
  canAdvanceAnyBodyChapter,
  createInitialBodyChaptersV3State,
  type BodyChaptersV3State,
} from '../body/BodyMeridiansV3'
import { elementToPianxiang, qualificationToWeaponMasteryKey, skillSlotIdToSlotKey } from '../combat/weaponKeyBridge'
import type { CastableSkillDescriptor } from '../combat/WeaponCastValidator'
import { buildV3OwnerUiContracts, type V3OwnerUiContractsBundle } from '../contracts/v3UiContracts'
import { collectSessionLiveBuffContributions } from './SessionLiveBuffAssembler'
import { buildSkillNodeLevelMap, resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'
import {
  type SkillSlotKey,
  type XinfaPersistedState,
  type XinfaStaminaSpec,
} from '../xinfa/XinfaContracts'
import type { CombatTelemetryEvent, SkillSlotId } from '../contracts/combat'
import { EQUIPMENT_SLOT_IDS, SOCKETABLE_COMBAT_SLOTS, type EquipmentItemInstance } from '../contracts/equipment'
import { REALM_IDS, type RealmId } from '../foundation/realm'
import type { CombatSlice, OfflineSettlementReport, PlayerSlice, SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { WorldCombatStateSnapshot } from '../contracts/worldRuntime'
import { evaluateProgressionBottlenecks, type BottleneckRecommendation } from '../cultivation/ProgressionBottleneckAdvisor'
import { getResourcePoolMax } from '../economy/ResourcePoolsV3'
import { creditSilver } from '../economy/SilverLedger'
import { EQUIPMENT_V3_MODULE_ID, type EquipmentV3State } from '../equipment/EquipmentV3Module'
import { buildCompactSlotV3Stats } from '../equipment/V3SubAffixCatalog'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { OfflineProgressSystem } from '../idle/OfflineProgressSystem'
import type { GameKernel } from '../kernel/GameKernel'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { resolveMingJiUtilityBonuses, type MingJiPersistedState } from '../mingji/MingJiSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge, settleOfflineSectHooks } from '../sect/MartialSectSystem'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { computeSelfCultivatedBaseStats, resolveAutomaticRealmTitle } from '../stats/SelfCultivatedStats'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { WorldZoneDef } from '../world/WorldMapContract'
import { advanceWorldClockSeconds, resolveWorldClockState, syncPlayerPlayedDayCount } from '../world/WorldClock'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { isPlayerSnapshotActingOrMoving, setSnapshotIslandActivity } from '../world-combat/WorldCombatSnapshot'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { MultiplayerShardPort } from '../multiplayer/MultiplayerShardPort'
import { getCombatHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import { VO_MON_BASIC_KIT_ID, VO_MON_TAN_TU_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import {
  findCheapestV3XinfaNodeCost,
  resolveActiveIslandActivityMeta,
  resolveOfflineChuThienConfig,
} from './SessionHomesteadActions'
import * as M2 from './SessionM2Actions'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'
import { ensureSectSlicePresent, execStepWorldRelayUnlocks, getResolvedZoneDef } from './SessionM3Actions'
import { ensureM4SlicesPresent, execSettleOfflineM4Jobs, execStepM4Runtime } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'
import { ensureM6SlicePresent } from './SessionM6Actions'
import { ensureM7SlicePresent, execStepM7OnlineRuntime } from './SessionM7Actions'

function syncAffiliationAndBalances(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  if (slices.player.originId) {
    const curStats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    if (curStats && curStats.originId !== slices.player.originId) {
      kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_origin', payload: { originId: slices.player.originId } })
    }
  }
  const beforeAff = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'set_affiliation_and_talents', payload: { activeSectId: slices.player.sectId } })
  const afterAff = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  if (!beforeAff || !afterAff) return
  const insDelta = afterAff.insightCurrent - beforeAff.insightCurrent
  const expDelta = afterAff.combatExp - beforeAff.combatExp
  if (insDelta > 0) slices.player.insightCurrent = Number((slices.player.insightCurrent + insDelta).toFixed(4))
  if (expDelta > 0) slices.player.combatExp = Number((slices.player.combatExp + expDelta).toFixed(4))
}

export function syncSessionMetaToKernel(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  const prevStats = kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const bodyState = kernel.getDetachedSlice<BodyChaptersV3State>(BODY_MERIDIANS_MODULE_ID) ?? slices.bodyChaptersV3
  const xinfaState = kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID) ?? slices.xinfaV3
  const basePrevRealm = slices.player.realmRecalibratedV35 ? slices.player.realmId : 'postnatal'
  const autoRealm = resolveAutomaticRealmTitle(prevStats ?? slices.unitStatsV3, bodyState, xinfaState, basePrevRealm)
  slices.player.realmId = autoRealm
  slices.player.realmRecalibratedV35 = true
  const playerIns = Math.max(0, Math.floor(slices.player.insightCurrent))
  const playerExp = Math.max(0, Math.floor(slices.player.combatExp))
  const playerTotalIns = Math.max(playerIns, Math.floor(slices.player.totalInsightGained))
  const eqSilver = slices.equipment ? Math.max(0, Math.round(slices.equipment.silver)) : 0
  const needsSync = !prevStats || prevStats.realmId !== autoRealm || playerIns !== prevStats.insightCurrent ||
    playerExp !== prevStats.combatExp || playerTotalIns > prevStats.totalInsightGained || eqSilver !== prevStats.silverBalance
  if (needsSync) {
    kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID, action: 'sync_progress',
      payload: {
        realmId: autoRealm,
        insightCurrent: playerIns,
        combatExp: playerExp,
        ...(playerTotalIns > (prevStats?.totalInsightGained ?? 0) ? { totalInsightGained: playerTotalIns } : {}),
        silverBalance: eqSilver,
      },
    })
  }
  syncAffiliationAndBalances(kernel, slices)
  syncEquipmentToKernelV3(kernel, slices)
}

export { syncEquipmentSilverToKernel }

export function syncKernelToSlices(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  const kernelSlices = kernel.saveAllSlices() as Partial<SaveV1SlicesBundle>
  Object.assign(slices, kernelSlices)
  if (slices.equipment && slices.unitStatsV3) {
    slices.equipment.silver = Math.max(0, Math.round(slices.unitStatsV3.silverBalance))
  }
  const basePrevRealm = slices.player.realmRecalibratedV35 ? slices.player.realmId : 'postnatal'
  const autoRealm = resolveAutomaticRealmTitle(
    slices.unitStatsV3,
    slices.bodyChaptersV3,
    slices.xinfaV3,
    basePrevRealm,
  )
  slices.player.realmId = autoRealm
  slices.player.realmRecalibratedV35 = true
  if (slices.unitStatsV3) {
    if (slices.unitStatsV3.realmId !== autoRealm) {
      slices.unitStatsV3.realmId = autoRealm
      if (kernel.hasModule(UNIT_STATS_MODULE_ID)) {
        kernel.dispatchCommand({
          moduleId: UNIT_STATS_MODULE_ID,
          action: 'set_realm',
          payload: { realmId: autoRealm },
        })
      }
    }
    slices.player.originId = slices.unitStatsV3.originId
    const fractional = Math.max(0, slices.player.insightCurrent - Math.floor(slices.player.insightCurrent))
    if (Math.floor(slices.player.insightCurrent) !== Math.floor(slices.unitStatsV3.insightCurrent)) {
      slices.player.insightCurrent = Number((Math.floor(slices.unitStatsV3.insightCurrent) + fractional).toFixed(4))
    }
    const maxTotal = Math.max(
      slices.player.totalInsightGained,
      slices.player.insightCurrent,
      slices.unitStatsV3.totalInsightGained,
    )
    if (maxTotal !== slices.player.totalInsightGained) {
      slices.player.totalInsightGained = Number(maxTotal.toFixed(4))
    }
    const expFractional = Math.max(0, slices.player.combatExp - Math.floor(slices.player.combatExp))
    if (Math.floor(slices.player.combatExp) !== Math.floor(slices.unitStatsV3.combatExp)) {
      slices.player.combatExp = Number((Math.floor(slices.unitStatsV3.combatExp) + expFractional).toFixed(4))
    }
  }
  if (slices.resourcePools) {
    const selfStats = computeSelfCultivatedBaseStats(slices.unitStatsV3, slices.bodyChaptersV3, slices.xinfaV3)
    slices.player.staminaMax = getResourcePoolMax('combatStamina', selfStats.genGu)
    slices.player.staminaCurrent = Number(
      Math.max(0, Math.min(slices.player.staminaMax, slices.resourcePools.combatStamina)).toFixed(4),
    )
    slices.player.staminaLastRefillMs = slices.resourcePools.lastRefillAtMs
  }
}

export function buildSessionCombatSnapshot(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly tickerSnap: { readonly tickCount: number; readonly elapsedSimSeconds: number }
  readonly nowMs: number
  readonly includeFrameEvents: boolean
}): WorldCombatStateSnapshot {
  const activityMeta = resolveActiveIslandActivityMeta(input.kernel, input.slices.world.currentZoneId)
  const snap = input.combatRuntime.buildDetachedSnapshot(
    input.slices.player,
    input.slices.world,
    input.slices.combat,
    input.tickerSnap,
    input.nowMs,
    input.includeFrameEvents,
    activityMeta?.animActionKey ?? null,
  )
  const clockState = resolveWorldClockState(input.slices.clock)
  const enrichedSnap: WorldCombatStateSnapshot = {
    ...snap,
    worldTimeOfDay01: clockState.worldTimeOfDay01,
    worldDayCount: clockState.worldDayCount,
  }
  setSnapshotIslandActivity(enrichedSnap, activityMeta)
  return enrichedSnap
}

export function readActiveXinfaPassiveIds(kernel: GameKernel): readonly string[] {
  if (!kernel.hasModule(XINFA_MODULE_ID)) return []
  const raw = kernel.exportModuleUiContract(XINFA_MODULE_ID)?.autoActivePassiveIds
  return Array.isArray(raw) ? (raw.filter((id): id is string => typeof id === 'string') as readonly string[]) : []
}

export function syncCombatKitSkillsToXinfaKernel(
  kernel: GameKernel,
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  autoEquip = true,
): void {
  const kitId = slices.combat.equippedCombatKitId
  if (kitId === VO_MON_BASIC_KIT_ID || kitId === VO_MON_TAN_TU_KIT_ID) return
  const kit = getCombatHeartMethodById(kitId) ?? sectRegistry.findCombatBox(kitId)
  if (!kit) return
  const skillIds = [
    ...kit.skills.map((s) => s.skillId),
    ...(kit.parryCounterSkills ?? []).map((s) => s.skillId),
  ]
  const autoEquipSlots: Partial<Record<SkillSlotKey, string>> = {}
  if (autoEquip) {
    for (const s of kit.skills) autoEquipSlots[skillSlotIdToSlotKey(s.slotId)] = s.skillId
  }
  const activeSectId = slices.sect?.activeSectId ?? slices.player.sectId ?? null
  kernel.dispatchCommand({
    moduleId: XINFA_MODULE_ID,
    action: 'sync_external_unlocks',
    payload: { skillIds, activeSectId, ...(autoEquip ? { autoEquipSlots } : {}) },
  })
}

export function syncPassivePoolsAcrossSlicesAndKernel(
  kernel: GameKernel,
  slices: SaveV1SlicesBundle,
  _direction: 'slices_to_kernel' | 'kernel_to_slices' | 'union_restore',
): void {
  const { progression } = M2.ensureM2SlicesPresent(slices)
  const xinfa = kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
  if (!xinfa) return
  const mergedUnlocked = Array.from(new Set([...progression.unlockedPassiveIds, ...xinfa.unlockedPassiveIds]))
  progression.unlockedPassiveIds = mergedUnlocked
  kernel.dispatchCommand({
    moduleId: XINFA_MODULE_ID,
    action: 'sync_external_unlocks',
    payload: { passiveIds: mergedUnlocked },
  })
}

function resolveItemRealmId(item: EquipmentItemInstance): RealmId {
  const idx = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(item.tierIndex)))
  return REALM_IDS[idx] ?? 'postnatal'
}

function isEquippedSlotV3Dirty(input: {
  readonly item: EquipmentItemInstance
  readonly prevSlot: EquipmentV3State['equipped'][keyof EquipmentV3State['equipped']]
  readonly itemRealmId: RealmId
  readonly weaponType: string | undefined
  readonly forgeTotal: number
  readonly forgeRemaining: number
}): boolean {
  const { item, prevSlot, itemRealmId, weaponType, forgeTotal, forgeRemaining } = input
  if (!prevSlot || item.instanceId !== prevSlot.itemId) return true
  if (prevSlot.realmId !== itemRealmId || prevSlot.rarity !== (item.rarity ?? 'common')) return true
  if (
    prevSlot.weaponType !== weaponType ||
    prevSlot.tierOrigin !== item.tierOrigin ||
    prevSlot.baseRollFactor !== item.baseRollFactor ||
    prevSlot.blueprintId !== item.blueprintId ||
    prevSlot.blueprintPassiveId !== item.blueprintPassiveId ||
    prevSlot.infusedMineralId !== item.infusedMineralId ||
    (prevSlot.forgeUsesTotal ?? forgeTotal) !== forgeTotal ||
    (prevSlot.forgeUsesRemaining ?? forgeRemaining) !== forgeRemaining ||
    prevSlot.isBound !== Boolean(item.isBound)
  ) {
    return true
  }
  return JSON.stringify(prevSlot.v3SubAffixes ?? []) !== JSON.stringify(item.v3SubAffixes ?? [])
}

function syncSingleEquippedSlotToKernel(
  kernel: GameKernel,
  prevKernelState: EquipmentV3State | undefined,
  slotId: (typeof EQUIPMENT_SLOT_IDS)[number],
  item: EquipmentItemInstance | undefined,
): void {
  const prevSlot = prevKernelState?.equipped[slotId]
  if (!item) {
    if (prevSlot) {
      kernel.dispatchCommand({ moduleId: EQUIPMENT_V3_MODULE_ID, action: 'unequip_slot', payload: { slotId } })
    }
    return
  }
  const itemRealmId = resolveItemRealmId(item)
  const compact = buildCompactSlotV3Stats(slotId, itemRealmId, item.rarity, {
    tierOrigin: item.tierOrigin,
    baseRollFactor: item.baseRollFactor,
  })
  const forgeTotal = item.forgeUsesTotal ?? 0
  const forgeRemaining = item.forgeUsesRemaining ?? 0
  const weaponType = slotId === 'weapon' ? (item.weaponType ? qualificationToWeaponMasteryKey(item.weaponType) : 'quyen') : undefined
  if (!isEquippedSlotV3Dirty({ item, prevSlot, itemRealmId, weaponType, forgeTotal, forgeRemaining })) return

  kernel.dispatchCommand({
    moduleId: EQUIPMENT_V3_MODULE_ID,
    action: 'equip_slot_item',
    payload: {
      item: {
        itemId: item.instanceId,
        slotId,
        realmId: itemRealmId,
        rarity: item.rarity ?? 'common',
        ...(weaponType ? { weaponType } : {}),
        ...(item.tierOrigin ? { tierOrigin: item.tierOrigin } : {}),
        ...(typeof item.baseRollFactor === 'number' ? { baseRollFactor: item.baseRollFactor } : {}),
        ...(item.blueprintId ? { blueprintId: item.blueprintId } : {}),
        ...(item.blueprintPassiveId ? { blueprintPassiveId: item.blueprintPassiveId } : {}),
        ...(item.infusedMineralId && slotId !== 'mount' ? { infusedMineralId: item.infusedMineralId } : {}),
        ...(slotId !== 'mount' ? { forgeUsesTotal: forgeTotal, forgeUsesRemaining: forgeRemaining } : {}),
        isBound: Boolean(item.isBound),
        flatStats: compact.flatStats,
        pctStats: compact.pctStats,
        ...(item.v3SubAffixes ? { v3SubAffixes: item.v3SubAffixes } : {}),
        ...(compact.mountMoveSpeedBonus !== undefined ? { mountMoveSpeedBonus: compact.mountMoveSpeedBonus } : {}),
      },
    },
  })
}

export function syncEquipmentToKernelV3(kernel: GameKernel, slices: SaveV1SlicesBundle): void {
  if (!kernel.hasModule(EQUIPMENT_V3_MODULE_ID) || !slices.equipment) return
  const equipment = slices.equipment
  const prevKernelState = kernel.getDetachedSlice<EquipmentV3State>(EQUIPMENT_V3_MODULE_ID)
  const levelsDirty =
    !prevKernelState ||
    EQUIPMENT_SLOT_IDS.some(
      (slotId) => prevKernelState.slotEnhanceLevels[slotId] !== equipment.slotEnhanceLevels[slotId],
    )
  if (levelsDirty) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'sync_slot_enhance_levels',
      payload: { slotEnhanceLevels: equipment.slotEnhanceLevels },
    })
  }
  const desiredMount = equipment.mountState ?? { tier: 0, mountId: null }
  if (
    !prevKernelState ||
    prevKernelState.mountState.tier !== desiredMount.tier ||
    prevKernelState.mountState.mountId !== desiredMount.mountId
  ) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'set_mount_state',
      payload: { mountState: desiredMount },
    })
  }
  const activePage = equipment.activeEquipmentPageIndex ?? 0
  const unlockedPages = equipment.unlockedEquipmentPages ?? 1
  if (
    !prevKernelState ||
    prevKernelState.activeEquipmentPageIndex !== activePage ||
    prevKernelState.unlockedEquipmentPages !== unlockedPages
  ) {
    kernel.dispatchCommand({
      moduleId: EQUIPMENT_V3_MODULE_ID,
      action: 'sync_equipment_pages_meta',
      payload: { activeEquipmentPageIndex: activePage, unlockedEquipmentPages: unlockedPages },
    })
  }
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    syncSingleEquippedSlotToKernel(kernel, prevKernelState, slotId, equipment.equipped[slotId])
  }
  if (prevKernelState?.equipped.mount) {
    kernel.dispatchCommand({ moduleId: EQUIPMENT_V3_MODULE_ID, action: 'unequip_slot', payload: { slotId: 'mount' } })
  }
}

export function forwardCombatTelemetryToKernel(
  kernel: GameKernel,
  ev: CombatTelemetryEvent,
): { readonly slicesDirty: boolean; readonly leveledUp: boolean } {
  if (ev.type === 'actor_defeated' && ev.killerId === 'player') {
    kernel.emitEvent('combat:telemetry', { kind: 'kill', delta: ev.isBoss ? 15 : ev.isElite ? 6 : 2 })
  } else if (ev.type === 'hit_resolved' && ev.outcome.targetId === 'player' && ev.outcome.parried) {
    kernel.emitEvent('combat:telemetry', { kind: 'parry', delta: 4 })
  } else if (ev.type === 'skill_cast' && ev.inCombat === true) {
    const res = kernel.dispatchCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'record_skill_cast',
      payload: { skillId: ev.skillId },
    })
    return { slicesDirty: res.ok, leveledUp: res.ok && res.data?.leveledUp === true }
  }
  return { slicesDirty: false, leveledUp: false }
}

export function buildAndSyncM2Context(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly combatRuntime: WorldCombatRuntime
  readonly kernel?: GameKernel
  readonly nowMs: number
  readonly getNowMs?: () => number
  readonly equipmentSuppressedOverride?: boolean
  readonly previewMainHeartScrollId?: string | null
}) {
  const { progression, equipment } = M2.ensureM2SlicesPresent(input.slices)
  const sect = ensureSectSlicePresent(input.slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(input.slices, input.nowMs)
  const xinfaState = input.kernel?.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
  const xinfaContract =
    input.kernel && input.kernel.hasModule(XINFA_MODULE_ID)
      ? input.kernel.exportModuleUiContract(XINFA_MODULE_ID)
      : undefined
  const mainScrollId = xinfaState?.xinfaDeck.mainScrollId ?? null
  const xinfaAutoActivePassiveIds = Array.isArray(xinfaContract?.autoActivePassiveIds)
    ? (xinfaContract.autoActivePassiveIds.filter((id): id is string => typeof id === 'string') as readonly string[])
    : []
  let cachedStatsEpoch = -1
  let cachedAssembledStats: AssembledUnitStats | null = null
  const context = {
    progression,
    equipment,
    equippedCombatKitId: input.slices.combat.equippedCombatKitId,
    sect,
    sectRegistry: input.sectRegistry,
    equipmentSuppressed: false,
    natalWeapon,
    professionEconomy,
    get runtimeNowMs(): number {
      return input.getNowMs ? input.getNowMs() : input.nowMs
    },
    ...(input.kernel
      ? {
          getV3AssembledStats: () => {
            const k = input.kernel!
            const epoch = k.getStateEpoch()
            if (cachedAssembledStats && cachedStatsEpoch === epoch) return cachedAssembledStats
            cachedAssembledStats = assembleKernelUnitStats(k)
            cachedStatsEpoch = epoch
            return cachedAssembledStats
          },
          v3MainScrollId: mainScrollId,
          previewMainHeartScrollId: input.previewMainHeartScrollId ?? null,
          xinfaAutoActivePassiveIds,
          xinfaLoadout: xinfaState?.equippedSkillLoadout,
          xinfaLearnedSkillIds: xinfaState?.learnedSkillIds,
          xinfaSkillNodeLevels: xinfaState ? buildSkillNodeLevelMap(xinfaState) : undefined,
          xinfaStaminaSpec: xinfaContract?.effectiveStaminaSpec as XinfaStaminaSpec | undefined,
          onBonusCombatInsight: (rawBonus: number) => {
            const k = input.kernel!
            const rawInt = Math.max(0, Math.round(rawBonus))
            if (rawInt <= 0) return
            if (k.hasModule(UNIT_STATS_MODULE_ID)) {
              k.dispatchCommand({
                moduleId: UNIT_STATS_MODULE_ID,
                action: 'credit_insight',
                payload: { amount: rawInt, totalAmount: rawInt, countTowardTotal: true },
              })
            }
            input.slices.player.insightCurrent = Number((input.slices.player.insightCurrent + rawInt).toFixed(4))
            input.slices.player.totalInsightGained = Number(
              (input.slices.player.totalInsightGained + rawInt).toFixed(4),
            )
          },
        }
      : {}),
  }
  input.combatRuntime.setM2Context(context)
  return context
}

function readKernelMingJiUtilityBonuses(
  kernel: GameKernel | undefined,
  realmId: RealmId,
): Readonly<Record<string, number>> {
  if (!kernel?.hasModule(MING_JI_MODULE_ID)) return {}
  const state = kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)
  return state ? resolveMingJiUtilityBonuses(state, realmId) : {}
}

export function settleSessionOfflineDomains(input: {
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly offlineSystem: OfflineProgressSystem
  readonly kernel?: GameKernel
  readonly nowMs: number
}): OfflineSettlementReport {
  const { slices, sectRegistry, offlineSystem, kernel, nowMs } = input
  const sect = ensureSectSlicePresent(slices)
  const mingJiUtil = readKernelMingJiUtilityBonuses(kernel, slices.player.realmId)
  const offlineCfg = resolveOfflineChuThienConfig({
    slices,
    kernel,
    mingJiOfflineInsightRate: Math.max(0, mingJiUtil.offlineInsightRate ?? 0),
    nowMs,
  })
  const report = offlineSystem.settle(slices.clock, slices.player, nowMs, slices.progression, {
    sectRegistry,
    sectSlice: sect,
    baseInsightPerSecondOverride: offlineCfg.baseInsightPerSecondOverride,
    ...(offlineCfg.combinedOfflineInsightMult > 1 ? { insightMultiplier: offlineCfg.combinedOfflineInsightMult } : {}),
    ...(offlineCfg.cultivationActive !== undefined ? { cultivationActive: offlineCfg.cultivationActive } : {}),
    ...(offlineCfg.remainderModSeconds !== undefined ? { remainderModSeconds: offlineCfg.remainderModSeconds } : {}),
  })
  if (report.clampedElapsedSeconds > 0) {
    const nextClock = advanceWorldClockSeconds(slices.clock, report.clampedElapsedSeconds)
    slices.clock.worldTimeOfDay01 = nextClock.worldTimeOfDay01
    slices.clock.worldDayCount = nextClock.worldDayCount
  }
  if (report.insightGained > 0 && kernel) {
    const tamDelta = Math.max(1, Math.min(30, Math.round(report.clampedElapsedSeconds / 600)))
    kernel.emitEvent('combat:telemetry', { kind: 'offline_chuthien', delta: tamDelta })
  }
  const xinfaState = kernel?.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID) ?? slices.xinfaV3
  if (report.insightGained > 0 && (!xinfaState || Boolean(xinfaState.xinfaDeck.mainScrollId))) {
    settleOfflineSectHooks(sect, sectRegistry, report.clampedElapsedSeconds, {
      cultivationId: slices.progression?.equippedHeartMethods.cultivationId ?? '',
      mainHeartMethodId: xinfaState?.xinfaDeck.mainScrollId ?? null,
      rankId: sect.rankId,
      satKhi: sect.satKhi,
      realmId: slices.player.realmId,
    })
  }
  execSettleOfflineM4Jobs(slices, nowMs)
  ensureM5SlicePresent(slices, nowMs)
  ensureM6SlicePresent(slices, nowMs)
  ensureM7SlicePresent(slices); syncPlayerPlayedDayCount(slices.clock, nowMs)
  return report
}

export function exportDetachedBaseSlices(slices: SaveV1SlicesBundle): {
  readonly clock: SaveV1SlicesBundle['clock']
  readonly player: PlayerSlice
  readonly combat: CombatSlice
} {
  return structuredClone({ clock: slices.clock, player: slices.player, combat: slices.combat })
}

function syncBusyActivityAndChuThienInterrupt(
  slices: SaveV1SlicesBundle, combatRuntime: WorldCombatRuntime, kernel: GameKernel | undefined, nowMs: number,
): void {
  const activeActivity = kernel ? resolveActiveIslandActivityMeta(kernel, slices.world.currentZoneId) : null
  const cultivatingChuThien = slices.player.isCultivatingChuThien === true
  if (!cultivatingChuThien && !activeActivity) return
  const probe = combatRuntime.buildDetachedSnapshot(
    slices.player, slices.world, slices.combat, { tickCount: 0, elapsedSimSeconds: 0 }, nowMs, false, activeActivity?.animActionKey ?? null,
  )
  const actingOrMoving = isPlayerSnapshotActingOrMoving(probe)
  if (cultivatingChuThien && (actingOrMoving || probe.player.pose !== 'rest')) slices.player.isCultivatingChuThien = false
  if (activeActivity && kernel && (actingOrMoving || probe.player.pose === 'rest')) {
    kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'cancel_island_activity' })
  }
}

function applyCombatFrameRewards(
  slices: SaveV1SlicesBundle, kernel: GameKernel | undefined, tickOutcome: ReturnType<WorldCombatRuntime['tick']>, nowMs: number,
): void {
  if (tickOutcome.combatExpGained > 0 && kernel?.hasModule(UNIT_STATS_MODULE_ID)) {
    kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'sync_progress', payload: { combatExp: Math.max(0, Math.floor(slices.player.combatExp)) } })
  }
  if (tickOutcome.silverEarnedRaw > 0) {
    const { equipment } = M2.ensureM2SlicesPresent(slices)
    const selfLucCanSum = M2.resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum
    creditSilver(equipment, ensureM4SlicesPresent(slices, nowMs).professionEconomy.silverLedger, tickOutcome.silverEarnedRaw, 'combat', selfLucCanSum, nowMs)
    if (kernel?.hasModule(UNIT_STATS_MODULE_ID)) kernel.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'sync_progress', payload: { silverBalance: Math.max(0, Math.round(equipment.silver)) } })
  }
  if (tickOutcome.materialDrops) {
    const { equipment } = M2.ensureM2SlicesPresent(slices)
    for (const [matId, qty] of Object.entries(tickOutcome.materialDrops)) { if (qty > 0) equipment.materials[matId] = (equipment.materials[matId] ?? 0) + qty }
  }
}

export function stepSessionSimulationFrame(input: {
  readonly slices: SaveV1SlicesBundle; readonly defaultZone: WorldZoneDef; readonly combatRuntime: WorldCombatRuntime
  readonly kernel?: GameKernel; readonly sectRegistry: MartialSectRegistry; readonly shardHub: MultiplayerShardPort
  readonly dtSeconds: number; readonly nowMs: number
}): void {
  const { slices, defaultZone, combatRuntime, kernel, dtSeconds, nowMs } = input
  const nextWorldClock = advanceWorldClockSeconds(slices.clock, dtSeconds)
  slices.clock.worldTimeOfDay01 = nextWorldClock.worldTimeOfDay01; slices.clock.worldDayCount = nextWorldClock.worldDayCount
  syncPlayerPlayedDayCount(slices.clock, nowMs)
  const activeZone = getResolvedZoneDef(slices.world.currentZoneId) ?? defaultZone
  const tickOutcome = combatRuntime.tick(dtSeconds, slices.player, slices.world, slices.combat, nowMs)
  syncBusyActivityAndChuThienInterrupt(slices, combatRuntime, kernel, nowMs)
  applyCombatFrameRewards(slices, kernel, tickOutcome, nowMs)
  execStepWorldRelayUnlocks(slices.world, activeZone)
  execStepM7OnlineRuntime({ slices, hub: input.shardHub, sectRegistry: input.sectRegistry, zone: activeZone, dtSeconds, nowMs })
  execStepM4Runtime(slices, nowMs)
}

export function buildSessionProgressionBottlenecks(
  slices: SaveV1SlicesBundle,
  _sectRegistry: MartialSectRegistry,
  kernel?: GameKernel,
): readonly BottleneckRecommendation[] {
  const { equipment } = M2.ensureM2SlicesPresent(slices)
  // 6 combat gear slots only (mount is upgraded linearly at Ma Phu, never a bag item).
  const emptyEquipmentSlotIds = SOCKETABLE_COMBAT_SLOTS.filter((slotId) => !equipment.equipped[slotId])

  const unitStats = kernel?.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  const xinfaState = kernel?.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID) ?? slices.xinfaV3
  const effectiveInsight = unitStats ? unitStats.insightCurrent : slices.player.insightCurrent
  const effectiveTotalInsight = unitStats ? unitStats.totalInsightGained : slices.player.totalInsightGained
  const effectiveCombatExp = unitStats ? unitStats.combatExp : slices.player.combatExp
  const bodyState =
    (kernel?.hasModule(BODY_MERIDIANS_MODULE_ID)
      ? kernel.getDetachedSlice<BodyChaptersV3State>(BODY_MERIDIANS_MODULE_ID)
      : undefined) ??
    slices.bodyChaptersV3 ??
    createInitialBodyChaptersV3State()
  const homesteadState =
    (kernel?.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)
      ? kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
      : undefined) ?? slices.sixArtsHomestead
  const bodyWuXingBonus = buildBodyLayer1Contribution(bodyState).flatStats?.wuXing ?? 0
  const cheapestCost = findCheapestV3XinfaNodeCost(xinfaState, slices.player.sectId, {
    unitStats: unitStats ?? slices.unitStatsV3,
    homesteadState,
    bodyWuXingBonus,
    availableCombatExp: effectiveCombatExp,
  })
  return evaluateProgressionBottlenecks({
    realmId: slices.player.realmId,
    sectId: slices.player.sectId,
    insightCurrent: effectiveInsight,
    totalInsightGained: effectiveTotalInsight,
    combatExp: effectiveCombatExp,
    professionExp: slices.player.professionExp,
    staminaCurrent: slices.player.staminaCurrent,
    staminaMax: slices.player.staminaMax,
    emptyEquipmentSlotIds,
    cheapestAffordableNodeCost: Number.isFinite(cheapestCost) ? cheapestCost : null,
    canUpgradeCombatBox: false,
    canAdvanceBodyRefinement: canAdvanceAnyBodyChapter(bodyState, effectiveInsight, effectiveCombatExp),
  })
}

function collectHudActiveSkillsForSlots(input: {
  readonly combatRuntime: WorldCombatRuntime
  readonly slices: SaveV1SlicesBundle
  readonly sectRegistry: MartialSectRegistry
  readonly snapshot: WorldCombatStateSnapshot
}): {
  readonly cooldownsBySlot: Partial<Record<SkillSlotKey, number>>
  readonly extraMpReductionBySlot: Partial<Record<SkillSlotKey, number>>
  readonly talentMpMultiplierBySlot: Partial<Record<SkillSlotKey, number>>
  readonly activeSkillsForHud: Partial<Record<SkillSlotKey, CastableSkillDescriptor | null>>
} {
  const skillsBySlot = input.combatRuntime.getActiveSkillsBySlot(input.slices.combat)
  const cooldownsBySlot: Partial<Record<SkillSlotKey, number>> = {}
  const extraMpReductionBySlot: Partial<Record<SkillSlotKey, number>> = {}
  const talentMpMultiplierBySlot: Partial<Record<SkillSlotKey, number>> = {}
  const activeSkillsForHud: Partial<Record<SkillSlotKey, CastableSkillDescriptor | null>> = { slot2: null, slot4: null }
  for (const slotId of ['auto', 'agile'] as readonly SkillSlotId[]) {
    const slotKey = skillSlotIdToSlotKey(slotId)
    const def = skillsBySlot[slotId]
    const hudEntry = input.snapshot.skillSlots.find((s) => s.slotId === slotId)
    cooldownsBySlot[slotKey] = hudEntry?.remainingCooldownSec ?? 0
    if (hudEntry?.locked || def.isPassiveSlot) {
      activeSkillsForHud[slotKey] = null
      continue
    }
    const mpMods = input.combatRuntime.getSlotMpCostModifiers(slotId, def.skillId)
    if (!def.toggleStanceSpec) {
      if (mpMods.extraMpReduction > 0) extraMpReductionBySlot[slotKey] = mpMods.extraMpReduction
      if (mpMods.talentMpMultiplier !== 1) talentMpMultiplierBySlot[slotKey] = mpMods.talentMpMultiplier
    }
    const entry = resolveV3MartialSkill(def.skillId, input.sectRegistry)
    const toggleActCost = def.toggleStanceSpec
      ? (hudEntry?.isToggleActive ? 0 : Math.max(1, Math.round((input.snapshot.player.maxMp || 100) * def.toggleStanceSpec.activationMaxMpFraction)))
      : def.mpCost
    activeSkillsForHud[slotKey] = {
      skillId: def.skillId,
      requiredWeaponTypes: entry?.requiredWeaponTypes ?? (def.weaponQualification ? [qualificationToWeaponMasteryKey(def.weaponQualification)] : ['any']),
      pianxiangType: entry?.pianxiangType ?? elementToPianxiang(def.element),
      baseMpCost: toggleActCost,
      ...(entry?.sectExclusiveAffiliation ? { sectExclusiveAffiliation: entry.sectExclusiveAffiliation } : {}),
    }
  }
  return { cooldownsBySlot, extraMpReductionBySlot, talentMpMultiplierBySlot, activeSkillsForHud }
}

export function buildSessionV3UiContracts(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly sectRegistry: MartialSectRegistry
  readonly snapshot: WorldCombatStateSnapshot
  readonly nowMs: number
  readonly worldMode: 'solo' | 'online_hub' | 'coop_instance'
}): V3OwnerUiContractsBundle {
  const { slices, kernel, sectRegistry, snapshot, nowMs, worldMode } = input
  const { cooldownsBySlot, extraMpReductionBySlot, talentMpMultiplierBySlot, activeSkillsForHud } = collectHudActiveSkillsForSlots(input)
  const extraLiveContributions = collectSessionLiveBuffContributions(input)
  const clockState = resolveWorldClockState(slices.clock)
  const activeGauge =
    slices.sect && slices.progression
      ? evaluateActiveSectCombatGauge(slices.sect, slices.progression, sectRegistry, readActiveXinfaPassiveIds(kernel), nowMs)
      : null
  return buildV3OwnerUiContracts({
    kernel, nowMs, worldMode, currentZoneId: slices.world.currentZoneId,
    isCultivatingChuThien: Boolean(slices.player.isCultivatingChuThien), currentMp: snapshot.player.mp,
    equippedWeaponOverride: snapshot.player.equippedWeaponType ? qualificationToWeaponMasteryKey(snapshot.player.equippedWeaponType) : undefined,
    cooldownsBySlot, extraMpReductionBySlot, talentMpMultiplierBySlot, activeSkillsForHud, sectRegistry, extraLiveContributions,
    worldTimeOfDay01: clockState.worldTimeOfDay01, worldDayCount: clockState.worldDayCount, playedDayCount: syncPlayerPlayedDayCount(slices.clock, nowMs),
    ...(activeGauge
      ? {
          sectPrecepts: {
            blocksAlcoholConsumables: activeGauge.blocksAlcoholConsumables,
            blocksMeatConsumables: activeGauge.blocksMeatConsumables === true,
          },
        }
      : {}),
  })
}

export { createDefaultMartialSectRegistry }
