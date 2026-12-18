// Gear template base modifiers and instance factory for Huong 2B 3-Tier Equipment Ladder.

import {
  type EquipmentItemInstance,
  type EquipmentOrigin,
  type EquipmentRarity,
  type EquipmentSlotId,
  type EquipmentTierOrigin,
  type V3SubAffixEntry,
} from '../../core/contracts/equipment'
import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { StatKey, StatModifier } from '../../core/contracts/stats'
import {
  ITEM_RARITY_FORGE_USES,
  rollInitialV3SubAffixesForCreation,
  v3SubAffixesToStatModifiers,
} from '../../core/equipment/V3SubAffixCatalog'
import {
  BLUEPRINT_PASSIVE_BY_ID,
  MASTERWORK_BLUEPRINT_BASELINE_MULT,
  MERCHANT_TIER1_BASELINE_MULT,
} from './blueprintsAndMineralsCatalog'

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

function resolveTierOriginBaselineMult(tierOrigin: EquipmentTierOrigin | undefined): number {
  if (tierOrigin === 'merchant') return MERCHANT_TIER1_BASELINE_MULT
  if (tierOrigin === 'masterwork_blueprint') return MASTERWORK_BLUEPRINT_BASELINE_MULT
  return 1.0
}

export function buildSlotBaseModifiers(
  templateId: string,
  slotId: EquipmentSlotId,
  tierIndex: number,
  rarity: EquipmentRarity,
  options?: {
    readonly tierOrigin?: EquipmentTierOrigin
    readonly baseRollFactor?: number
    readonly blueprintPassiveId?: string
  },
): StatModifier[] {
  const tierScale = Math.pow(10, Math.min(3, Math.max(0, tierIndex)))
  const originMult = resolveTierOriginBaselineMult(options?.tierOrigin)
  const rollMult =
    typeof options?.baseRollFactor === 'number' && Number.isFinite(options.baseRollFactor)
      ? options.baseRollFactor
      : 1.0
  const mult = tierScale * RARITY_MULTIPLIER[rarity] * originMult * rollMult
  const passiveDef = options?.blueprintPassiveId
    ? BLUEPRINT_PASSIVE_BY_ID[options.blueprintPassiveId]
    : undefined
  const hpBonusMult = 1 + (passiveDef?.equipBaseHpBonusPct ?? 0)

  if (slotId === 'weapon') {
    return [
      { id: `${templateId}_might`, sourceId: templateId, sourceType: 'equipment', stat: 'might', flat: Math.round(45 * mult) },
    ]
  }
  if (slotId === 'helmet') {
    const mods: StatModifier[] = [
      {
        id: `${templateId}_hp`,
        sourceId: templateId,
        sourceType: 'equipment',
        stat: 'maxHp',
        flat: Math.round(220 * mult * hpBonusMult),
      },
    ]
    if (tierIndex >= 1) {
      mods.push({
        id: `${templateId}_cavoid`,
        sourceId: templateId,
        sourceType: 'equipment',
        stat: 'critAvoidanceRating',
        flat: Math.round(25 * mult),
      })
    }
    return mods
  }
  if (slotId === 'armor') {
    const mods: StatModifier[] = [
      { id: `${templateId}_def`, sourceId: templateId, sourceType: 'equipment', stat: 'defense', flat: Math.round(35 * mult) },
      {
        id: `${templateId}_hp`,
        sourceId: templateId,
        sourceType: 'equipment',
        stat: 'maxHp',
        flat: Math.round(280 * mult * hpBonusMult),
      },
    ]
    if (tierIndex >= 1) {
      mods.push({
        id: `${templateId}_guard`,
        sourceId: templateId,
        sourceType: 'equipment',
        stat: 'guardRating',
        flat: Math.round(28 * mult),
      })
    }
    return mods
  }
  if (slotId === 'boots') {
    return [
      { id: `${templateId}_eva`, sourceId: templateId, sourceType: 'equipment', stat: 'evasionRating', flat: Math.round(45 * mult) },
      {
        id: `${templateId}_spd`,
        sourceId: templateId,
        sourceType: 'equipment',
        stat: 'moveSpeedMultiplier',
        percent: Number(((0.04 + tierIndex * 0.02) * originMult * rollMult).toFixed(4)),
      },
    ]
  }
  if (slotId === 'ring') {
    return [{ id: `${templateId}_crit`, sourceId: templateId, sourceType: 'equipment', stat: 'critRating', flat: Math.round(40 * mult) }]
  }
  if (slotId === 'necklace') {
    return [{ id: `${templateId}_ward`, sourceId: templateId, sourceType: 'equipment', stat: 'wardMax', flat: Math.round(140 * mult) }]
  }
  return [
    {
      id: `${templateId}_mount_spd`,
      sourceId: templateId,
      sourceType: 'equipment',
      stat: 'moveSpeedMultiplier',
      percent: 0.12 + tierIndex * 0.06,
    },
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
  readonly tierOrigin?: EquipmentTierOrigin
  readonly baseRollFactor?: number
  readonly blueprintId?: string
  readonly blueprintPassiveId?: string
  readonly infusedMineralId?: string
  readonly subAffixes?: readonly StatModifier[]
  readonly v3SubAffixes?: readonly V3SubAffixEntry[]
  readonly forgeUsesTotal?: number
  readonly forgeUsesRemaining?: number
  readonly rng?: () => number
  readonly subAffixRollOptions?: {
    readonly preferredStatKeys?: readonly string[]
    readonly minRollFrac?: number
    readonly biasHighAffixCount?: boolean
    readonly minSubAffixCount?: number
    readonly maxSubAffixCount?: number
  }
}): EquipmentItemInstance {
  const rolledV3 =
    input.v3SubAffixes !== undefined
      ? input.v3SubAffixes.map((e) => ({ ...e }))
      : input.subAffixes !== undefined
        ? []
        : rollInitialV3SubAffixesForCreation({
            instanceId: input.instanceId,
            slotId: input.slotId,
            rarity: input.rarity,
            rng: input.rng,
            preferredStatKeys: input.subAffixRollOptions?.preferredStatKeys,
            minRollFrac: input.subAffixRollOptions?.minRollFrac,
            biasHighAffixCount: input.subAffixRollOptions?.biasHighAffixCount,
            minSubAffixCount: input.subAffixRollOptions?.minSubAffixCount,
            maxSubAffixCount: input.subAffixRollOptions?.maxSubAffixCount,
          })
  const resolvedSubModifiers =
    input.subAffixes !== undefined
      ? [...input.subAffixes]
      : v3SubAffixesToStatModifiers({ templateId: input.templateId, v3SubAffixes: rolledV3 })
  const passiveDef = input.blueprintPassiveId
    ? BLUEPRINT_PASSIVE_BY_ID[input.blueprintPassiveId]
    : undefined
  const extraForgeUses = passiveDef?.extraForgeUses ?? 0
  const defaultForgeTotal =
    input.slotId === 'mount' ? 0 : (ITEM_RARITY_FORGE_USES[input.rarity] ?? 2) + extraForgeUses
  const forgeTotal =
    typeof input.forgeUsesTotal === 'number' && Number.isFinite(input.forgeUsesTotal)
      ? Math.max(0, Math.trunc(input.forgeUsesTotal))
      : defaultForgeTotal
  const forgeRemaining =
    typeof input.forgeUsesRemaining === 'number' && Number.isFinite(input.forgeUsesRemaining)
      ? Math.max(0, Math.min(forgeTotal, Math.trunc(input.forgeUsesRemaining)))
      : forgeTotal

  return {
    instanceId: input.instanceId,
    templateId: input.templateId,
    nameKey: input.nameKey,
    slotId: input.slotId,
    ...(input.weaponType && input.slotId === 'weapon' ? { weaponType: input.weaponType } : {}),
    tierIndex: input.tierIndex,
    rarity: input.rarity,
    ...(input.blueprintId ? { blueprintId: input.blueprintId } : {}),
    ...(input.blueprintPassiveId ? { blueprintPassiveId: input.blueprintPassiveId } : {}),
    ...(input.infusedMineralId && input.slotId !== 'mount'
      ? { infusedMineralId: input.infusedMineralId }
      : {}),
    ...(input.tierOrigin ? { tierOrigin: input.tierOrigin } : {}),
    ...(typeof input.baseRollFactor === 'number' ? { baseRollFactor: input.baseRollFactor } : {}),
    baseModifiers: buildSlotBaseModifiers(input.templateId, input.slotId, input.tierIndex, input.rarity, {
      tierOrigin: input.tierOrigin,
      baseRollFactor: input.baseRollFactor,
      blueprintPassiveId: input.blueprintPassiveId,
    }),
    subAffixes: resolvedSubModifiers,
    ...(rolledV3.length > 0 ? { v3SubAffixes: rolledV3 } : {}),
    ...(input.slotId !== 'mount' ? { forgeUsesTotal: forgeTotal, forgeUsesRemaining: forgeRemaining } : {}),
    origin: input.origin,
  }
}
