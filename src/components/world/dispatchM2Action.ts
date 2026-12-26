// Pure M2 panel action dispatcher routing UI intents into SessionCoordinator commands.

import type {
  CombatEquipmentSlotId,
  EquipmentSlotId,
} from '@/core/contracts/equipment'
import {
  MAX_EQUIPPED_TALENTS,
  type CombatHeartMethodDef,
  type NguCanTrainingGameId,
  type ProfessionHeartMethodDef,
  type ProgressionSlice,
  type SharedPassiveDef,
} from '@/core/contracts/progression'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import type { SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import { utcWeekBucket } from '@/core/idle/GameClock'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { BODY_MERIDIANS_MODULE_ID } from '@/core/body/BodyMeridiansModule'
import {
  getActiveSequentialMeridian,
  getActiveSequentialOrgan,
} from '@/core/body/BodyMeridiansV3'
import { getSharedPassiveById } from '@/data/heart-methods/heartMethodsCatalog'

export type BodyChapterKey = 'body_refinement' | 'meridians' | 'nine_turns_qi' | 'five_organs'

export type M2PanelAction =
  | { readonly kind: 'equip_cultivation'; readonly methodId: string }
  | { readonly kind: 'equip_combat'; readonly kitId: string }
  | { readonly kind: 'upgrade_combat_level' }
  | {
      readonly kind: 'upgrade_node'
      readonly slotKind: 'combat' | 'profession'
      readonly techniqueId: string
      readonly nodeId: string
    }
  | {
      readonly kind: 'respec_nodes'
      readonly slotKind: 'combat' | 'profession'
      readonly techniqueId: string
    }
  | { readonly kind: 'equip_profession'; readonly methodId: string }
  | { readonly kind: 'advance_body_chapter'; readonly chapter: BodyChapterKey }
  | { readonly kind: 'advance_hidden_trial' }
  | { readonly kind: 'complete_training_game'; readonly gameId: NguCanTrainingGameId }
  | { readonly kind: 'roll_starter_talent' }
  | { readonly kind: 'choose_talent'; readonly talentId: string }
  | { readonly kind: 'enhance_slot'; readonly slotId: EquipmentSlotId }
  | { readonly kind: 'unequip_slot'; readonly slotId: EquipmentSlotId }
  | { readonly kind: 'equip_item'; readonly instanceId: string }
  | { readonly kind: 'toggle_equipment_item_lock'; readonly instanceId: string }
  | { readonly kind: 'switch_equipment_page'; readonly pageIndex: number }
  | { readonly kind: 'unlock_equipment_page' }
  | { readonly kind: 'unlock_bag_page' }
  | { readonly kind: 'unlock_storage_page' }
  | { readonly kind: 'unlock_bag_slot' }
  | { readonly kind: 'unlock_storage_slot' }
  | { readonly kind: 'upgrade_mount' }
  | { readonly kind: 'select_mount'; readonly mountId: string }
  | {
      readonly kind: 'forge_equipment'
      readonly blueprintId: string
      readonly slotId?: CombatEquipmentSlotId
      readonly weaponType?: WeaponQualificationKey
      readonly mineralId?: string
      readonly minigameGrade?: 'pass' | 'good' | 'perfect'
    }
  | {
      readonly kind: 'wash_item'
      readonly instanceId: string
      readonly lockedIndices?: readonly number[]
      readonly commitImmediately?: boolean
    }
  | { readonly kind: 'commit_forge_preview'; readonly instanceId?: string }
  | { readonly kind: 'discard_forge_preview' }
  | { readonly kind: 'refine_item'; readonly instanceId: string }
  | { readonly kind: 'dissolve_item'; readonly instanceId: string }
  | { readonly kind: 'buy_merchant_entry'; readonly entryId: string }

export interface M2PanelActionOutcome {
  readonly silverGained?: number
  readonly silverEscrowed?: number
  readonly escrowReleased?: number
  readonly ok: boolean
  readonly reason?: string
  readonly params?: Readonly<Record<string, string | number>>
}

const MS_PER_DAY = 86_400_000
const DAYS_PER_WEEK = 7
const THURSDAY_TO_MONDAY_OFFSET_DAYS = 4

export function computeProfessionCooldownDaysLeft(
  progression: ProgressionSlice | null | undefined,
  wallNowMs: number,
): number {
  if (!progression?.equippedHeartMethods.professionId) return 0
  const safeMs = Number.isFinite(wallNowMs) && wallNowMs >= 0 ? wallNowMs : 0
  const currentWeekBucket = utcWeekBucket(safeMs)
  if (progression.lastProfessionSwitchWeekBucket < currentWeekBucket) return 0
  const nextUtcDays = (currentWeekBucket + 1) * DAYS_PER_WEEK + THURSDAY_TO_MONDAY_OFFSET_DAYS
  const nextWeekMs = Math.max(safeMs, nextUtcDays * MS_PER_DAY)
  return Math.max(1, Math.ceil((nextWeekMs - safeMs) / MS_PER_DAY))
}

export function collectAvailablePassives(
  progression: ProgressionSlice | null | undefined,
  combatDefs: readonly CombatHeartMethodDef[],
  professionDefs: readonly ProfessionHeartMethodDef[],
): readonly SharedPassiveDef[] {
  const seen = new Map<string, SharedPassiveDef>()
  const addId = (passiveId: string | undefined) => {
    if (!passiveId || seen.has(passiveId)) return
    const def = getSharedPassiveById(passiveId)
    if (def) seen.set(passiveId, def)
  }
  if (progression) {
    for (const id of progression.unlockedPassiveIds) addId(id)
    for (const id of progression.equippedPassiveIds) addId(id)
  }
  for (const kit of combatDefs) {
    for (const node of kit.nodes) addId(node.unlocksPassiveId)
  }
  for (const prof of professionDefs) {
    for (const node of prof.nodes) addId(node.unlocksPassiveId)
  }
  return [...seen.values()]
}

function advanceBodyChapterStep(
  coordinator: SessionCoordinator,
  slices: SaveV1SlicesBundle,
  chapter: BodyChapterKey,
): M2PanelActionOutcome {
  if (chapter === 'body_refinement') {
    return coordinator.dispatchKernelCommand({
      moduleId: BODY_MERIDIANS_MODULE_ID,
      action: 'advance_chapter',
      payload: { chapter: 'toi_cot' },
    })
  }
  if (chapter === 'nine_turns_qi') {
    return coordinator.dispatchKernelCommand({
      moduleId: BODY_MERIDIANS_MODULE_ID,
      action: 'advance_chapter',
      payload: { chapter: 'cuu_chuyen' },
    })
  }
  const body = slices.bodyChaptersV3
  if (!body) return { ok: false, reason: 'no_body_state' }
  if (chapter === 'meridians') {
    const activeMeridian = getActiveSequentialMeridian(body)
    return activeMeridian
      ? coordinator.dispatchKernelCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'upgrade_meridian',
          payload: { meridianId: activeMeridian.meridianId },
        })
      : { ok: false, reason: 'max_reached' }
  }
  const activeOrgan = getActiveSequentialOrgan(body)
  return activeOrgan
    ? coordinator.dispatchKernelCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'advance_chapter',
        payload: { chapter: 'ngu_tang', organId: activeOrgan.organId },
      })
    : { ok: false, reason: 'max_reached' }
}

function dispatchHeartMethodAction(
  coordinator: SessionCoordinator,
  slices: SaveV1SlicesBundle,
  action: M2PanelAction,
): M2PanelActionOutcome | null {
  switch (action.kind) {
    case 'equip_cultivation':
      return coordinator.equipCultivationMethod(action.methodId)
    case 'equip_combat':
      return coordinator.equipCombatBox(action.kitId)
    case 'upgrade_combat_level':
      return coordinator.upgradeCombatBoxLevel(slices.combat.equippedCombatKitId)
    case 'upgrade_node':
      return coordinator.upgradeHeartMethodNode(action.slotKind, action.techniqueId, action.nodeId)
    case 'respec_nodes':
      return coordinator.respecHeartMethodNodes(action.slotKind, action.techniqueId)
    case 'equip_profession':
      return coordinator.switchProfessionMethod(action.methodId)
    default:
      return null
  }
}

function dispatchProgressionAction(
  coordinator: SessionCoordinator,
  slices: SaveV1SlicesBundle,
  action: M2PanelAction,
): M2PanelActionOutcome | null {
  switch (action.kind) {
    case 'advance_body_chapter':
      return advanceBodyChapterStep(coordinator, slices, action.chapter)
    case 'advance_hidden_trial':
      return coordinator.advanceHiddenBodyTrial(slices.player.realmId)
    case 'complete_training_game':
      return { ok: false, reason: 'legacy_m2_training_purged' }
    case 'roll_starter_talent':
      return { ok: coordinator.rollStarterTalentDraft() !== null }
    case 'choose_talent': {
      if (coordinator.isInCombat()) return { ok: false, reason: 'blocked_in_combat' }
      const selectedCount = slices.progression?.selectedTalentIds.length ?? 0
      const replaceIdx = selectedCount >= MAX_EQUIPPED_TALENTS ? 0 : undefined
      return { ok: coordinator.pickBreakthroughTalent(action.talentId, replaceIdx) }
    }
    default:
      return null
  }
}

function resolveMountUpgradeTier(res: ReturnType<SessionCoordinator['upgradeMount']>): number | null {
  if (!res.ok || !('mountState' in res) || !res.mountState || typeof res.mountState !== 'object') {
    return null
  }
  const tier = (res.mountState as { readonly tier?: unknown }).tier
  return typeof tier === 'number' ? tier : null
}

function resolveNumericUnlockCount(res: unknown, key: string): number | null {
  if (!res || typeof res !== 'object') return null
  const val = (res as Readonly<Record<string, unknown>>)[key]
  return typeof val === 'number' ? val : null
}

function dispatchCapacityUnlockAction(
  coordinator: SessionCoordinator,
  kind: 'bag' | 'storage',
): M2PanelActionOutcome {
  const fn = kind === 'bag' ? coordinator.unlockBagPage : coordinator.unlockStoragePage
  if (typeof fn !== 'function') {
    return { ok: false, reason: kind === 'bag' ? 'bag_unlock_unwired' : 'storage_unlock_unwired' }
  }
  const res = fn.call(coordinator)
  const slotKey = kind === 'bag' ? 'unlockedBagSlots' : 'unlockedStorageSlots'
  const pageKey = kind === 'bag' ? 'unlockedBagPages' : 'unlockedStoragePages'
  const slots = res.ok
    ? (resolveNumericUnlockCount(res, slotKey) ?? resolveNumericUnlockCount(res, pageKey))
    : null
  return { ok: res.ok, reason: res.reason, params: slots !== null ? { slots, count: slots } : undefined }
}

function formatEquipmentGateOutcome(res: unknown): M2PanelActionOutcome {
  if (!res || typeof res !== 'object') return { ok: false }
  const obj = res as {
    readonly ok?: boolean
    readonly reason?: string
    readonly statRequirement?: {
      readonly statKey?: string | null
      readonly requiredValue?: number
      readonly currentValue?: number
      readonly isMasterwork?: boolean
    }
    readonly requiredGenGu?: number
    readonly requiredTiLiOrGenGu?: boolean
  }
  if (obj.statRequirement?.statKey) {
    return {
      ok: Boolean(obj.ok),
      reason: obj.reason,
      params: {
        statKey: obj.statRequirement.statKey,
        required: obj.statRequirement.requiredValue ?? 0,
        current: obj.statRequirement.currentValue ?? 0,
        masterwork: obj.statRequirement.isMasterwork ? 1 : 0,
      },
    }
  }
  if (typeof obj.requiredGenGu === 'number') {
    return {
      ok: Boolean(obj.ok),
      reason: obj.reason,
      params: {
        required: obj.requiredGenGu,
        tiLiOrGenGu: obj.requiredTiLiOrGenGu ? 1 : 0,
      },
    }
  }
  return { ok: Boolean(obj.ok), reason: obj.reason }
}

function dispatchPageAndMountAction(
  coordinator: SessionCoordinator,
  action: M2PanelAction,
): M2PanelActionOutcome | null {
  if (action.kind === 'switch_equipment_page') {
    const res = coordinator.switchEquipmentPage(action.pageIndex)
    return res.ok ? res : formatEquipmentGateOutcome(res)
  }
  if (action.kind === 'unlock_equipment_page') {
    const res = coordinator.unlockEquipmentPage()
    if (!res.ok) return formatEquipmentGateOutcome(res)
    const count = resolveNumericUnlockCount(res, 'unlockedEquipmentPages')
    return { ok: true, params: count !== null ? { count } : undefined }
  }
  if (action.kind === 'unlock_bag_page' || action.kind === 'unlock_bag_slot') {
    return dispatchCapacityUnlockAction(coordinator, 'bag')
  }
  if (action.kind === 'unlock_storage_page' || action.kind === 'unlock_storage_slot') {
    return dispatchCapacityUnlockAction(coordinator, 'storage')
  }
  if (action.kind === 'upgrade_mount') {
    const res = coordinator.upgradeMount()
    const tier = resolveMountUpgradeTier(res)
    return { ok: res.ok, reason: res.reason, params: tier !== null ? { tier } : undefined }
  }
  if (action.kind === 'select_mount') {
    const res = coordinator.selectMount(action.mountId)
    return { ok: res.ok, reason: res.reason }
  }
  return null
}

function dispatchForgeAndMountAction(
  coordinator: SessionCoordinator,
  action: M2PanelAction,
  nextItemSeq: number,
): M2PanelActionOutcome | null {
  const pageOrMount = dispatchPageAndMountAction(coordinator, action)
  if (pageOrMount !== null) return pageOrMount

  switch (action.kind) {
    case 'forge_equipment': {
      const stamp = Math.floor(coordinator.timeAuthority.now())
      const instanceId = `forge_${action.slotId ?? 'bp'}_${stamp}_${nextItemSeq}`
      const forgeInput = {
        blueprintId: action.blueprintId,
        ...(action.slotId ? { slotId: action.slotId } : {}),
        ...(action.weaponType ? { weaponType: action.weaponType } : {}),
        ...(action.mineralId ? { mineralId: action.mineralId } : {}),
        ...(action.minigameGrade ? { minigameGrade: action.minigameGrade } : {}),
        instanceId,
      }
      const res = coordinator.forgeEquipment(forgeInput)
      const exp =
        res.ok && 'congTuongExpAwarded' in res && typeof res.congTuongExpAwarded === 'number'
          ? res.congTuongExpAwarded
          : null
      return { ok: res.ok, reason: res.reason, params: exp !== null ? { exp } : undefined }
    }
    default:
      return null
  }
}

export function executeM2PanelActionDetailed(
  coordinator: SessionCoordinator,
  action: M2PanelAction,
  nextItemSeq: number,
): M2PanelActionOutcome {
  const slices = coordinator.getDetachedSlices()
  const hmResult = dispatchHeartMethodAction(coordinator, slices, action)
  if (hmResult !== null) return hmResult

  const progResult = dispatchProgressionAction(coordinator, slices, action)
  if (progResult !== null) return progResult

  const forgeMountResult = dispatchForgeAndMountAction(coordinator, action, nextItemSeq)
  if (forgeMountResult !== null) return forgeMountResult

  switch (action.kind) {
    case 'enhance_slot': {
      const res = coordinator.enhanceEquipmentSlot(action.slotId)
      return { ok: res.ok, reason: res.reason, params: res.ok && 'newLevel' in res ? { level: res.newLevel ?? 1 } : undefined }
    }
    case 'unequip_slot':
      return coordinator.unequipEquipmentSlot(action.slotId)
    case 'equip_item': {
      const res = coordinator.equipBagItem(action.instanceId)
      return res.ok ? res : formatEquipmentGateOutcome(res)
    }
    case 'toggle_equipment_item_lock':
      return coordinator.toggleEquipmentItemLock(action.instanceId)
    case 'wash_item':
      return coordinator.washEquipment(action.instanceId, {
        lockedIndices: action.lockedIndices,
        commitImmediately: action.commitImmediately,
      })
    case 'commit_forge_preview':
      return coordinator.commitForgePreview(action.instanceId)
    case 'discard_forge_preview':
      return { ok: coordinator.discardForgePreview(), reason: 'no_active_preview' }
    case 'refine_item':
      return coordinator.refineEquipment(action.instanceId)
    case 'dissolve_item':
      return coordinator.dissolveEquipment(action.instanceId)
    case 'buy_merchant_entry': {
      const stamp = Math.floor(coordinator.timeAuthority.now())
      const instanceId = `merch_${action.entryId}_${stamp}_${nextItemSeq}`
      return coordinator.buyFromMerchant(action.entryId, instanceId)
    }
    default:
      return { ok: false }
  }
}

export function executeM2PanelAction(
  coordinator: SessionCoordinator,
  action: M2PanelAction,
  nextItemSeq: number,
): boolean {
  return executeM2PanelActionDetailed(coordinator, action, nextItemSeq).ok
}
