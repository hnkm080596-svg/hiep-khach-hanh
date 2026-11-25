// Complete 10 2-purpose Wu Xing Gems (Sinh Mach uses hpRegenPerSecond, zero seal-array overhead)
// plus base x10 gear template builders for all 7 Equipment slots including Mount (#7).

import {
  wuXingGemDefSchema,
  type EquipmentItemInstance,
  type EquipmentOrigin,
  type EquipmentRarity,
  type EquipmentSlotId,
  type WuXingGemDef,
} from '../../core/contracts/equipment'
import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { StatKey, StatModifier } from '../../core/contracts/stats'
import type { ElementType } from '../../core/foundation/element'

function makeGem(
  gemId: string,
  element: ElementType,
  allowedSlots: WuXingGemDef['allowedSlots'],
  forgeKind: WuXingGemDef['forgeEffect']['kind'],
  targetTags: readonly string[],
  socketStat: StatKey,
  value: { readonly flat?: number; readonly percent?: number },
  extraModifiers: readonly StatModifier[] = [],
): WuXingGemDef {
  return {
    gemId,
    element,
    nameKey: `equipment.gems.${gemId}.name`,
    allowedSlots,
    forgeEffect: {
      kind: forgeKind,
      descriptionKey: `equipment.gems.${gemId}.forge`,
      targetTags: [...targetTags],
    },
    socketModifiers: [
      {
        id: `gem_socket_${gemId}`,
        sourceId: gemId,
        sourceType: 'equipment',
        stat: socketStat,
        ...(value.flat !== undefined ? { flat: value.flat } : {}),
        ...(value.percent !== undefined ? { percent: value.percent } : {}),
      },
      ...extraModifiers,
    ],
  }
}

const RAW_WU_XING_GEMS: readonly WuXingGemDef[] = [
  makeGem('liet_tam', 'fire', ['weapon', 'ring'], 'double_roll_quality', ['quality'], 'skillDamagePercent', {
    flat: 0.08,
  }),
  makeGem('huyet_phach', 'fire', ['weapon', 'necklace'], 'boost_affix_group', ['leech', 'might', 'maxHp'], 'leechPercent', {
    flat: 0.04,
  }),
  makeGem('tu_hai', 'water', ['armor', 'necklace'], 'boost_affix_group', ['wardMax'], 'wardMax', {
    flat: 220,
  }),
  makeGem('tinh_hon', 'water', ['helmet', 'necklace'], 'boost_affix_group', ['ailmentResistRating', 'dotResistancePercent'], 'ailmentResistRating', {
    flat: 60,
  }),
  makeGem('sinh_mach', 'wood', ['armor', 'necklace'], 'boost_affix_group', ['maxHp', 'hpRegenPerSecond', 'vitality'], 'hpRegenPerSecond', {
    flat: 30,
  }),
  makeGem('tat_anh', 'wood', ['boots', 'ring'], 'boost_affix_group', ['speed', 'evasionRating', 'accuracyRating', 'dexterity'], 'evasionRating', {
    flat: 75,
  }),
  makeGem('pha_quan', 'metal', ['weapon', 'ring'], 'boost_affix_group', ['critRating', 'criticalDamage', 'accuracyRating', 'penetration'], 'accuracyRating', {
    flat: 75,
  }),
  makeGem('tinh_nhan', 'metal', ['weapon', 'ring'], 'raise_sub_roll', ['primary_half'], 'critRating', {
    flat: 65,
  }),
  makeGem(
    'tran_son',
    'earth',
    ['armor', 'helmet'],
    'boost_affix_group',
    ['armorRating', 'guardRating', 'resistance', 'finalDamageReductionPercent'],
    'armorRating',
    { flat: 80 },
    [{ id: 'gem_socket_tran_son_guard', sourceId: 'tran_son', sourceType: 'equipment', stat: 'guardRating', flat: 65 }],
  ),
  makeGem(
    'bat_dong',
    'earth',
    ['helmet', 'boots'],
    'raise_sub_roll',
    ['sub_half', 'critAvoidanceRating'],
    'wardMax',
    { flat: 220 },
    [{ id: 'gem_socket_bat_dong_crit_avoid', sourceId: 'bat_dong', sourceType: 'equipment', stat: 'critAvoidanceRating', flat: 60 }],
  ),
]

export const WU_XING_GEM_CATALOG: readonly WuXingGemDef[] = RAW_WU_XING_GEMS.map((gem) =>
  wuXingGemDefSchema.parse(gem),
)

export const WU_XING_GEM_BY_ID: ReadonlyMap<string, WuXingGemDef> = new Map(
  WU_XING_GEM_CATALOG.map((gem) => [gem.gemId, gem]),
)

export const SUB_AFFIX_POOL_KEYS: readonly StatKey[] = [
  'might',
  'defense',
  'maxHp',
  'maxMp',
  'critRating',
  'critDamageRating',
  'critAvoidanceRating',
  'guardRating',
  'evasionRating',
  'accuracyRating',
  'armorRating',
  'hpRegenPerSecond',
]

const RARITY_MULTIPLIER: Readonly<Record<EquipmentRarity, number>> = {
  common: 1.0,
  uncommon: 1.15,
  rare: 1.32,
  epic: 1.55,
  legendary: 1.85,
}

export function buildSlotBaseModifiers(
  templateId: string,
  slotId: EquipmentSlotId,
  tierIndex: number,
  rarity: EquipmentRarity,
): StatModifier[] {
  const tierScale = Math.pow(10, Math.min(3, Math.max(0, tierIndex)))
  const mult = tierScale * RARITY_MULTIPLIER[rarity]
  if (slotId === 'weapon') {
    return [{ id: `${templateId}_might`, sourceId: templateId, sourceType: 'equipment', stat: 'might', flat: Math.round(45 * mult) }]
  }
  if (slotId === 'helmet') {
    const mods: StatModifier[] = [
      { id: `${templateId}_hp`, sourceId: templateId, sourceType: 'equipment', stat: 'maxHp', flat: Math.round(220 * mult) },
    ]
    if (tierIndex >= 1) {
      const resFlat = 10 * Math.min(3, tierIndex)
      mods.push(
        { id: `${templateId}_cavoid`, sourceId: templateId, sourceType: 'equipment', stat: 'critAvoidanceRating', flat: Math.round(25 * mult) },
        { id: `${templateId}_water_res`, sourceId: templateId, sourceType: 'equipment', stat: 'waterResistance', flat: resFlat },
        { id: `${templateId}_fire_res`, sourceId: templateId, sourceType: 'equipment', stat: 'fireResistance', flat: resFlat },
      )
    }
    return mods
  }
  if (slotId === 'armor') {
    const mods: StatModifier[] = [
      { id: `${templateId}_def`, sourceId: templateId, sourceType: 'equipment', stat: 'defense', flat: Math.round(35 * mult) },
      { id: `${templateId}_hp`, sourceId: templateId, sourceType: 'equipment', stat: 'maxHp', flat: Math.round(280 * mult) },
    ]
    if (tierIndex >= 1) {
      const resFlat = 10 * Math.min(3, tierIndex)
      mods.push(
        { id: `${templateId}_guard`, sourceId: templateId, sourceType: 'equipment', stat: 'guardRating', flat: Math.round(28 * mult) },
        { id: `${templateId}_metal_res`, sourceId: templateId, sourceType: 'equipment', stat: 'metalResistance', flat: resFlat },
        { id: `${templateId}_wood_res`, sourceId: templateId, sourceType: 'equipment', stat: 'woodResistance', flat: resFlat },
        { id: `${templateId}_earth_res`, sourceId: templateId, sourceType: 'equipment', stat: 'earthResistance', flat: resFlat },
      )
    }
    return mods
  }
  if (slotId === 'boots') {
    return [
      { id: `${templateId}_eva`, sourceId: templateId, sourceType: 'equipment', stat: 'evasionRating', flat: Math.round(45 * mult) },
      { id: `${templateId}_spd`, sourceId: templateId, sourceType: 'equipment', stat: 'moveSpeedMultiplier', percent: 0.04 + tierIndex * 0.02 },
    ]
  }
  if (slotId === 'ring') {
    return [{ id: `${templateId}_crit`, sourceId: templateId, sourceType: 'equipment', stat: 'critRating', flat: Math.round(40 * mult) }]
  }
  if (slotId === 'necklace') {
    return [{ id: `${templateId}_ward`, sourceId: templateId, sourceType: 'equipment', stat: 'wardMax', flat: Math.round(140 * mult) }]
  }
  // Slot #7 Mount: movement speed bonus + stamina-free mobility feel; zero riding sprite required.
  return [
    { id: `${templateId}_mount_spd`, sourceId: templateId, sourceType: 'equipment', stat: 'moveSpeedMultiplier', percent: 0.12 + tierIndex * 0.06 },
  ]
}

export function createEquipmentItemInstance(input: {
  readonly instanceId: string
  readonly templateId: string
  readonly nameKey: string
  readonly slotId: EquipmentSlotId
  readonly weaponType?: WeaponQualificationKey
  readonly tierIndex: number
  readonly rarity: EquipmentRarity
  readonly origin: EquipmentOrigin
  readonly setId?: string
  readonly socketedGemId?: string
  readonly subAffixes?: readonly StatModifier[]
}): EquipmentItemInstance {
  return {
    instanceId: input.instanceId,
    templateId: input.templateId,
    nameKey: input.nameKey,
    slotId: input.slotId,
    ...(input.weaponType && input.slotId === 'weapon' ? { weaponType: input.weaponType } : {}),
    tierIndex: input.tierIndex,
    rarity: input.rarity,
    ...(input.setId ? { setId: input.setId } : {}),
    ...(input.socketedGemId && input.slotId !== 'mount'
      ? { socketedGemId: input.socketedGemId }
      : {}),
    baseModifiers: buildSlotBaseModifiers(input.templateId, input.slotId, input.tierIndex, input.rarity),
    subAffixes: [...(input.subAffixes ?? [])],
    isSetPieceProtected: input.setId !== undefined,
    origin: input.origin,
  }
}
