// Bidirectional adapters mapping M1/M2 combat keys to canonical v3.1.1 Wuxia domain keys.
// Keeps ElementType/WeaponQualificationKey combat defs cleanly bridged to PianxiangId/WeaponMasteryKey.

import type { ElementOrPhysical, SkillSlotId } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { ElementType } from '../foundation/element'
import type { PianxiangId } from '../pianxiang/pianxiang'
import type { WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { SkillSlotKey } from '../xinfa/XinfaContracts'

const QUAL_TO_MASTERY: Readonly<Record<WeaponQualificationKey, WeaponMasteryKey>> = {
  fist: 'quyen',
  sword: 'kiem',
  saber: 'dao',
  spear_staff: 'con',
  dual_dagger: 'amkhi',
  hidden_flute: 'amluat',
}

const ELEMENT_TO_PIANXIANG: Readonly<Record<ElementOrPhysical, PianxiangId>> = {
  metal: 'gang',
  wood: 'du',
  water: 'yin',
  fire: 'yang',
  earth: 'rou',
  physical: 'gang',
}

export const PIANXIANG_TO_LEGACY_ELEMENT: Readonly<Record<PianxiangId, ElementType>> = {
  gang: 'metal',
  du: 'wood',
  yin: 'water',
  yang: 'fire',
  rou: 'earth',
}

const SLOT_ID_TO_KEY: Readonly<Record<SkillSlotId, SkillSlotKey>> = {
  auto: 'slot1',
  special: 'slot2',
  agile: 'slot3',
  ultimate: 'slot4',
}

export function qualificationToWeaponMasteryKey(q: WeaponQualificationKey): WeaponMasteryKey {
  return QUAL_TO_MASTERY[q]
}

export function elementToPianxiang(el: ElementOrPhysical): PianxiangId {
  return ELEMENT_TO_PIANXIANG[el]
}

export function skillSlotIdToSlotKey(slotId: SkillSlotId): SkillSlotKey {
  return SLOT_ID_TO_KEY[slotId]
}
