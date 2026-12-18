// Authoritative Vo Khi Quyen Y (Bare-Handed Unarmed Mastery) rules and scaling helpers.
// Active whenever the player has no weapon equipped (or equipment is suppressed in trials).

import { MAX_SLOT_ENHANCE_LEVEL, type EquipmentSlice } from '../contracts/equipment'
import type { FiveBaseStats, StatModifier } from '../contracts/stats'
import type { RealmId } from '../foundation/realm'
import { computeSmoothBareHandWeaponWeiLi } from '../stats/SelfCultivatedStats'

export const UNARMED_NATURAL_ARMOR_PIERCE_BONUS = 0.12
export const UNARMED_MOVE_SPEED_BONUS = 0.08

export function isPlayerBareHanded(
  equipment: EquipmentSlice | undefined,
  suppressed = false,
): boolean {
  return suppressed || !equipment?.equipped.weapon
}

export function buildUnarmedMasteryStatModifiers(input: {
  readonly realmId?: RealmId
  readonly baseStats: FiveBaseStats
  readonly weaponSlotEnhanceLevel: number
  readonly quyenMastery?: number
  readonly selfTiLi?: number
  readonly selfNeiLi?: number
}): StatModifier[] {
  const baseUnarmedMight = computeSmoothBareHandWeaponWeiLi(
    input.quyenMastery ?? 0,
    input.selfTiLi ?? input.baseStats.strength,
    input.selfNeiLi ?? input.baseStats.attunement,
  )
  const clampedLevel = Math.max(
    0,
    Math.min(MAX_SLOT_ENHANCE_LEVEL, Math.trunc(input.weaponSlotEnhanceLevel)),
  )
  const enhanceScale = 1 + clampedLevel * 0.04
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
