// Starter & Town NPC Merchant gear catalog (Silver only, zero mob equipment drops).
// Covers all 7 Equipment slots including Mount (#7) across early realms.

import { merchantCatalogEntrySchema, type MerchantCatalogEntry } from '../../core/contracts/equipment'
import { buildSlotBaseModifiers } from '../equipment/gemsAndItemsCatalog'

const RAW_STARTER_MERCHANT_ENTRIES: readonly MerchantCatalogEntry[] = [
  {
    entryId: 'shop_postnatal_weapon_iron_blade',
    templateId: 'iron_dao_t0',
    nameKey: 'equipment.templates.iron_dao_t0.name',
    slotId: 'weapon',
    tierIndex: 0,
    rarity: 'common',
    silverPrice: 120,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('iron_dao_t0', 'weapon', 0, 'common'),
  },
  {
    entryId: 'shop_postnatal_helmet_cloth_cap',
    templateId: 'cloth_cap_t0',
    nameKey: 'equipment.templates.cloth_cap_t0.name',
    slotId: 'helmet',
    tierIndex: 0,
    rarity: 'common',
    silverPrice: 90,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('cloth_cap_t0', 'helmet', 0, 'common'),
  },
  {
    entryId: 'shop_postnatal_armor_leather_vest',
    templateId: 'leather_vest_t0',
    nameKey: 'equipment.templates.leather_vest_t0.name',
    slotId: 'armor',
    tierIndex: 0,
    rarity: 'common',
    silverPrice: 140,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('leather_vest_t0', 'armor', 0, 'common'),
  },
  {
    entryId: 'shop_postnatal_boots_traveler',
    templateId: 'traveler_boots_t0',
    nameKey: 'equipment.templates.traveler_boots_t0.name',
    slotId: 'boots',
    tierIndex: 0,
    rarity: 'common',
    silverPrice: 95,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('traveler_boots_t0', 'boots', 0, 'common'),
  },
  {
    entryId: 'shop_postnatal_ring_copper',
    templateId: 'copper_ring_t0',
    nameKey: 'equipment.templates.copper_ring_t0.name',
    slotId: 'ring',
    tierIndex: 0,
    rarity: 'uncommon',
    silverPrice: 160,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('copper_ring_t0', 'ring', 0, 'uncommon'),
  },
  {
    entryId: 'shop_postnatal_necklace_jade',
    templateId: 'jade_pendant_t0',
    nameKey: 'equipment.templates.jade_pendant_t0.name',
    slotId: 'necklace',
    tierIndex: 0,
    rarity: 'uncommon',
    silverPrice: 160,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('jade_pendant_t0', 'necklace', 0, 'uncommon'),
  },
  {
    entryId: 'shop_postnatal_mount_courier_steed',
    templateId: 'courier_steed_t0',
    nameKey: 'equipment.templates.courier_steed_t0.name',
    slotId: 'mount',
    tierIndex: 0,
    rarity: 'uncommon',
    silverPrice: 350,
    minRealmId: 'postnatal',
    baseModifiers: buildSlotBaseModifiers('courier_steed_t0', 'mount', 0, 'uncommon'),
  },
  {
    entryId: 'shop_innate_weapon_fine_jian',
    templateId: 'fine_jian_t1',
    nameKey: 'equipment.templates.fine_jian_t1.name',
    slotId: 'weapon',
    tierIndex: 1,
    rarity: 'rare',
    silverPrice: 1_200,
    minRealmId: 'innate',
    baseModifiers: buildSlotBaseModifiers('fine_jian_t1', 'weapon', 1, 'rare'),
  },
]

export const STARTER_MERCHANT_CATALOG: readonly MerchantCatalogEntry[] =
  RAW_STARTER_MERCHANT_ENTRIES.map((entry) => merchantCatalogEntrySchema.parse(entry))

export const STARTER_MERCHANT_BY_ID: ReadonlyMap<string, MerchantCatalogEntry> = new Map(
  STARTER_MERCHANT_CATALOG.map((entry) => [entry.entryId, entry]),
)
