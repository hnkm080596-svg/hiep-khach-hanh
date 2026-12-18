// Authoritative In-Combat Stat/Build Lock & Safe-Zone-Only [Z] Rest guards (v3.2 #12).
// Keeps SessionCoordinator thin (< 700 LOC) while enforcing strict combat mutation isolation.

import type { KernelCommand } from '../kernel/GameModule'

export const IN_COMBAT_LOCK_REASON = 'blocked_in_combat' as const
export const SAFE_ZONE_REST_REASON = 'rest_requires_safe_zone' as const

export const IN_COMBAT_LOCK_TOAST_VI =
  'Đang trong giao tranh, không thể thay đổi trang bị hay võ học!'
export const SAFE_ZONE_REST_TOAST_VI =
  'Chỉ có thể điều tức tại thành trấn hoặc khu vực an toàn!'

const BLOCKED_IN_COMBAT_KERNEL_ACTIONS: Readonly<Record<string, ReadonlySet<string>>> = {
  xinfa_v3: new Set([
    'equip_main_scroll',
    'equip_sub_scroll',
    'unequip_sub_scroll',
    'start_node_learning',
    'tan_cong_scroll',
    'equip_skill',
  ]),
  equipment_v3: new Set([
    'equip_slot_item',
    'unequip_slot',
    'sync_slot_enhance_levels',
    'switch_equipment_page',
    'unlock_equipment_page',
    'unlock_bag_page',
    'unlock_storage_page',
    'unlock_bag_slot',
    'unlock_storage_slot',
    'set_mount_state',
    'forge_equipment',
  ]),
  body_meridians_v3: new Set([
    'upgrade_meridian',
    'allocate_meridian_pianxiang',
    'advance_chapter',
  ]),
  duong_thanh_v3: new Set(['run_drill']),
  unit_stats_v3: new Set(['train_layer0_stat', 'train_weapon_mastery']),
  mingji_v3: new Set(['inscribe_or_swap']),
}

/**
 * Returns true when a kernel command mutates permanent stats/build and must be blocked in combat.
 * Temporary combat buffs/potions/food (e.g. six_arts_homestead_v3.consume_food_wine) stay allowed.
 */
export function isKernelCommandBlockedInCombat(command: KernelCommand): boolean {
  const blockedSet = BLOCKED_IN_COMBAT_KERNEL_ACTIONS[command.moduleId]
  return Boolean(blockedSet?.has(command.action))
}

/**
 * Returns true when activating [Z] Rest must be rejected because the active zone is not a safe zone.
 * Deactivating rest is always allowed.
 */
export function isSafeZoneRestBlocked(
  isSafeZone: boolean,
  currentlyResting: boolean,
  requestedActive?: boolean,
): boolean {
  const nextActive = requestedActive ?? !currentlyResting
  return nextActive && !isSafeZone
}
