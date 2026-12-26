// Pure Vietnamese toast mapper for M2 Equipment, Chien Bao Pho, Ma Phu, and Blueprint Forging actions.

import type { UiToastTone } from '@/stores/uiNotificationStore'
import type { M2PanelAction, M2PanelActionOutcome } from './dispatchM2Action'

export interface MappedM2Toast {
  readonly key: string
  readonly tone: UiToastTone
  readonly params?: Readonly<Record<string, string | number>>
}

const FORGE_ERROR_REASON_KEYS: Readonly<Record<string, string>> = {
  blocked_in_combat: 'combat.errors.blockedInCombat',
  locked_in_combat: 'combat.errors.blockedInCombat',
  stat_requirement_unmet: 'equipment.statGateToasts.genGu',
  missing_blueprint: 'v3.forge.toasts.errInsufficientBlueprint',
  unknown_blueprint: 'v3.forge.toasts.errInsufficientBlueprint',
  insufficient_blueprint: 'v3.forge.toasts.errInsufficientBlueprint',
  slot_not_allowed_for_blueprint: 'v3.forge.toasts.errGeneric',
  unknown_mineral: 'v3.forge.toasts.errInsufficientMineral',
  insufficient_mineral: 'v3.forge.toasts.errInsufficientMineral',
  insufficient_silver: 'v3.forge.toasts.errInsufficientSilver',
  insufficient_materials: 'v3.forge.toasts.errInsufficientMaterials',
  insufficient_activity_energy: 'v3.forge.toasts.errInsufficientActivityEnergy',
  cong_tuong_score_too_low: 'v3.forge.toasts.errScoreTooLow',
  bag_full: 'v3.forge.toasts.errBagFull',
  item_locked: 'v3.forge.toasts.errItemLocked',
  silver_escrow_full: 'm6.errors.silver_escrow_full',
  locked_item: 'v3.forge.toasts.errItemLocked',
  mount_cannot_dissolve: 'v3.forge.toasts.errMountCannotDissolve',
  mount_cannot_enhance: 'v3.forge.toasts.errMountCannotEnhance',
  no_forge_uses: 'v3.forge.toasts.errNoForgeUses',
  no_forge_uses_left: 'v3.forge.toasts.errNoForgeUses',
  no_sub_affixes: 'v3.forge.toasts.errNoSubAffixes',
  no_active_preview: 'v3.forge.toasts.errNoPreview',
  no_pending_preview: 'v3.forge.toasts.errNoPreview',
  max_enhance_level_reached: 'v3.forge.toasts.errMaxEnhance',
  enhance_capped_by_cong_tuong: 'v3.forge.toasts.errEnhanceCappedBySkill',
  page_locked: 'equipment.chienBaoPho.toasts.errPageLocked',
  invalid_page_index: 'equipment.chienBaoPho.toasts.errInvalidPage',
  max_pages_unlocked: 'equipment.chienBaoPho.toasts.errMaxPages',
  requires_mount_merchant_town: 'equipment.mounts.toasts.errTownRequired',
  max_mount_tier: 'equipment.mounts.toasts.errMaxTier',
  max_mount_tier_reached: 'equipment.mounts.toasts.errMaxTier',
}

const BAG_UNLOCK_ERROR_KEYS: Readonly<Record<string, string>> = {
  blocked_in_combat: 'combat.errors.blockedInCombat',
  locked_in_combat: 'combat.errors.blockedInCombat',
  insufficient_silver: 'v3.forge.toasts.errInsufficientSilver',
  max_pages_unlocked: 'equipment.bagUi.toasts.errMaxPages',
  max_slots_unlocked: 'equipment.bagUi.toasts.errMaxPages',
  bag_unlock_unwired: 'equipment.bagUi.toasts.errUnlockFailed',
}

const STORAGE_UNLOCK_ERROR_KEYS: Readonly<Record<string, string>> = {
  blocked_in_combat: 'combat.errors.blockedInCombat',
  locked_in_combat: 'combat.errors.blockedInCombat',
  insufficient_silver: 'v3.forge.toasts.errInsufficientSilver',
  max_pages_unlocked: 'equipment.storage.toasts.errMaxPages',
  max_slots_unlocked: 'equipment.storage.toasts.errMaxPages',
  storage_unlock_unwired: 'equipment.storage.toasts.errUnlockFailed',
}

const SUCCESS_KEY_BY_ACTION: Readonly<Partial<Record<M2PanelAction['kind'], string>>> = {
  switch_equipment_page: 'equipment.chienBaoPho.toasts.switched',
  unlock_equipment_page: 'equipment.chienBaoPho.toasts.unlocked',
  unlock_bag_page: 'equipment.bagUi.toasts.unlocked',
  unlock_bag_slot: 'equipment.bagUi.toasts.unlocked',
  unlock_storage_page: 'equipment.storage.toasts.unlocked',
  unlock_storage_slot: 'equipment.storage.toasts.unlocked',
  upgrade_mount: 'equipment.mounts.toasts.upgraded',
  select_mount: 'equipment.mounts.toasts.selected',
  forge_equipment: 'v3.forge.toasts.forgeSuccess',
  enhance_slot: 'v3.forge.toasts.enhanceSuccess',
  wash_item: 'v3.forge.toasts.washPreviewReady',
  commit_forge_preview: 'v3.forge.toasts.washCommitted',
  discard_forge_preview: 'v3.forge.toasts.washDiscarded',
  refine_item: 'v3.forge.toasts.refineSuccess',
  dissolve_item: 'v3.forge.toasts.dissolveSuccess',
}

function resolveCapacityUnlockErrorKey(actionKind: M2PanelAction['kind'], reason: string): string | undefined {
  if (actionKind === 'unlock_bag_page' || actionKind === 'unlock_bag_slot') {
    return BAG_UNLOCK_ERROR_KEYS[reason] ?? 'equipment.bagUi.toasts.errUnlockFailed'
  }
  if (actionKind === 'unlock_storage_page' || actionKind === 'unlock_storage_slot') {
    return STORAGE_UNLOCK_ERROR_KEYS[reason] ?? 'equipment.storage.toasts.errUnlockFailed'
  }
  return undefined
}

function resolveM2ErrorToast(
  action: M2PanelAction,
  outcome: M2PanelActionOutcome,
): MappedM2Toast {
  const reason = outcome.reason ?? 'unknown'
  if (reason === 'stat_requirement_unmet') {
    if (action.kind === 'unlock_equipment_page') {
      const key =
        outcome.params?.tiLiOrGenGu === 1
          ? 'equipment.chienBaoPho.toasts.errStatReqPage2'
          : 'equipment.chienBaoPho.toasts.errStatReqPage3'
      return { key, tone: 'error', params: outcome.params }
    }
    const statKey = typeof outcome.params?.statKey === 'string' ? outcome.params.statKey : 'genGu'
    return { key: `equipment.statGateToasts.${statKey}`, tone: 'error', params: outcome.params }
  }
  const errKey =
    resolveCapacityUnlockErrorKey(action.kind, reason) ??
    FORGE_ERROR_REASON_KEYS[reason] ??
    'v3.forge.toasts.errGeneric'
  const isCombatLock = reason === 'blocked_in_combat' || reason === 'locked_in_combat'
  return { key: errKey, tone: isCombatLock ? 'warning' : 'error', params: outcome.params }
}

export function resolveM2ActionToast(
  action: M2PanelAction,
  outcome: M2PanelActionOutcome,
): MappedM2Toast | null {
  if (!outcome.ok) return resolveM2ErrorToast(action, outcome)

  if (action.kind === 'dissolve_item' && outcome.silverGained !== undefined) {
    return {
      key: 'offers.silverReceipt',
      tone: 'success',
      params: { credited: outcome.silverGained, pending: outcome.silverEscrowed ?? 0, released: outcome.escrowReleased ?? 0 },
    }
  }
  const successKey = SUCCESS_KEY_BY_ACTION[action.kind]
  if (!successKey) return null

  if (action.kind === 'switch_equipment_page') {
    return {
      key: successKey,
      tone: 'info',
      params: { page: action.pageIndex + 1 },
    }
  }
  return {
    key: successKey,
    tone: 'success',
    params: outcome.params,
  }
}
