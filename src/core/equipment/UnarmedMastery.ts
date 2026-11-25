// Authoritative Vo Khi Quyen Y (Bare-Handed Unarmed Mastery) rules and scaling helpers.
// Active whenever the player has no weapon equipped (or equipment is suppressed in trials).

import { MAX_SLOT_ENHANCE_LEVEL, type EquipmentSlice } from '../contracts/equipment'
import type { FiveBaseStats, StatModifier } from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

export const UNARMED_NATURAL_ARMOR_PIERCE_BONUS = 0.12
export const UNARMED_MOVE_SPEED_BONUS = 0.08
export const UNARMED_PARRY_STAMINA_COST_MULT = 0.75

export function isPlayerBareHanded(
  equipment: EquipmentSlice | undefined,
  suppressed = false,
): boolean {
  return suppressed || !equipment?.equipped.weapon
}

export function buildUnarmedMasteryStatModifiers(input: {
  readonly realmId: RealmId
  readonly baseStats: FiveBaseStats
  readonly weaponSlotEnhanceLevel: number
}): StatModifier[] {
  const realmTier = Math.min(3, Math.max(0, getRealmTierIndex(input.realmId)))
  const baseUnarmedMight = Math.round(45 * Math.pow(10, realmTier))
  const clampedLevel = Math.max(
    0,
    Math.min(MAX_SLOT_ENHANCE_LEVEL, Math.trunc(input.weaponSlotEnhanceLevel)),
  )
  const enhanceScale = 1 + clampedLevel * 0.1
  const scaledMight = Math.round(baseUnarmedMight * enhanceScale)
  const statSynergyMight = Math.round(0.2 * (input.baseStats.strength + input.baseStats.vitality))
  return [
    {
      id: 'vo_khi_quyen_y_might',
      sourceId: 'vo_khi_quyen_y',
      sourceType: 'attribute',
      stat: 'might',
      flat: scaledMight + statSynergyMight,
    },
    {
      id: 'vo_khi_quyen_y_move',
      sourceId: 'vo_khi_quyen_y',
      sourceType: 'attribute',
      stat: 'moveSpeedMultiplier',
      flat: UNARMED_MOVE_SPEED_BONUS,
    },
  ]
}
