// Pure catalog and container stack-splitting helpers for Storage Bag (Tru Vat):
// Material Bag (70 slots/page x 4 pages, 1,000/stack), Pills (Dan Duoc), and Food/Tea/Wine (Tuu Thuc).
// Huong 2B: includes 7 Precious Minerals and 24 Forging Blueprints (0 Gems).

import {
  BASIC_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_CATALOG,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import {
  ALCHEMY_POISON_RECIPES,
  type AlchemyPoisonCategory,
} from '../../data/professions/alchemyPoisonRecipes'
import {
  REAL_HERBS_BY_ID,
  REAL_HERBS_BY_SEED_ID,
} from '../../data/professions/realHerbsCatalog'
import {
  FARM_CROPS_BY_ID,
  FARM_CROPS_BY_SEED_ID,
  ISLAND_FISH_CATALOG,
  WUXIA_VEGETARIAN_RECIPES,
  WUXIA_WINE_RECIPES,
} from '../../data/professions/wineFishSilkCatalog'
import {
  EQUIPMENT_RARITIES,
  MAX_STACK_AMOUNT,
  type EquipmentRarity,
  type EquipmentSlice,
} from '../contracts/equipment'
import { MARKET_MAIL_TTL_MS, type ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { Layer0BaseStatKey } from '../stats/CompactRealmCaps'
import { getStorageBagCapacity } from './EquipmentBagPageSystem'

export type StorageSubTabId = 'materials' | 'pills' | 'food_wine'
export type MaterialCategoryKey = 'ore' | 'wood' | 'herb' | 'elixir' | 'mineral' | 'blueprint' | 'other'
export type ConsumableCategoryKey = 'pill' | 'food_tea_wine'

export interface StorageItemMeta {
  readonly id: string
  readonly tab: StorageSubTabId
  readonly category: MaterialCategoryKey | ConsumableCategoryKey
  readonly quality: EquipmentRarity
  readonly nameKey: string
  readonly descKey: string
  readonly sourceKey: string
  readonly iconPath?: string
  readonly canConsume: boolean
  readonly usableInCombat?: boolean
  readonly cooldownSec?: number
  readonly alchemyCategory?: AlchemyPoisonCategory
  readonly isAlcohol?: boolean
  readonly isMeat?: boolean
  readonly moodRecovery?: number
  readonly permanentStatKey?: Layer0BaseStatKey
  readonly permanentStatDelta?: number
  readonly insightGain?: number
  readonly durationSeconds?: number
}

export interface StorageStackCell {
  readonly stackKey: string
  readonly itemId: string
  readonly meta: StorageItemMeta
  readonly stackAmount: number
  readonly totalOwned: number
  readonly stackIndex: number
}

const MATERIAL_DEFS: Readonly<
  Record<
    string,
    Omit<StorageItemMeta, 'id' | 'tab' | 'nameKey' | 'canConsume'> & {
      readonly nameKey?: string
    }
  >
> = {
  quang_sat: { category: 'ore', quality: 'common', descKey: 'equipment.storage.desc.ore_common', sourceKey: 'equipment.storage.source.worldNode' },
  than_cui: { category: 'wood', quality: 'common', descKey: 'equipment.storage.desc.fuel_common', sourceKey: 'equipment.storage.source.craftOrNode' },
  tinh_luyen_thiet: { category: 'ore', quality: 'uncommon', descKey: 'equipment.storage.desc.ore_uncommon', sourceKey: 'equipment.storage.source.craftOrDungeon' },
  iron_scrap: { category: 'ore', quality: 'common', descKey: 'equipment.storage.desc.iron_scrap', sourceKey: 'equipment.storage.source.dissolve' },
  huyen_thiet_tinh: { category: 'ore', quality: 'rare', descKey: 'equipment.storage.desc.ore_rare', sourceKey: 'equipment.storage.source.dungeon' },
  thien_tinh_thiet: { category: 'ore', quality: 'epic', descKey: 'equipment.storage.desc.ore_epic', sourceKey: 'equipment.storage.source.dungeonBoss' },
  hoa_vi_phoi: { category: 'ore', quality: 'epic', descKey: 'equipment.storage.desc.forge_embryo', sourceKey: 'equipment.storage.source.dungeon' },
  than_binh_nguyen_phoi: { category: 'ore', quality: 'legendary', descKey: 'equipment.storage.desc.forge_legendary', sourceKey: 'equipment.storage.source.dungeonBoss' },
  doan_bao_thach: { category: 'ore', quality: 'rare', descKey: 'equipment.storage.desc.gem_cut_stone', sourceKey: 'equipment.storage.source.craftOrDungeon' },
  huyet_tinh_thach: { category: 'ore', quality: 'rare', descKey: 'equipment.storage.desc.blood_crystal', sourceKey: 'equipment.storage.source.dungeon' },
  tho_tinh: { category: 'other', quality: 'uncommon', descKey: 'equipment.storage.desc.earth_crystal', sourceKey: 'equipment.storage.source.escort' },
  go_tho: { category: 'wood', quality: 'common', descKey: 'equipment.storage.desc.wood_common', sourceKey: 'equipment.storage.source.worldNode' },
  go_than: { category: 'wood', quality: 'uncommon', descKey: 'equipment.storage.desc.wood_uncommon', sourceKey: 'equipment.storage.source.craftOrNode' },
  nuoc_toi_thep: { category: 'other', quality: 'uncommon', descKey: 'equipment.storage.desc.tempering_water', sourceKey: 'equipment.storage.source.craft' },
  hat_giong_luong: { category: 'herb', quality: 'common', descKey: 'equipment.storage.desc.seed_grain', sourceKey: 'equipment.storage.source.worldNode' },
  nong_san_luong: { category: 'herb', quality: 'common', descKey: 'equipment.storage.desc.grain', sourceKey: 'equipment.storage.source.craftOrNode' },
  lua_tuyet: { category: 'herb', quality: 'uncommon', descKey: 'equipment.storage.desc.snow_wheat', sourceKey: 'equipment.storage.source.farm' },
  to_tam: { category: 'other', quality: 'rare', descKey: 'equipment.storage.desc.silk_thread', sourceKey: 'equipment.storage.source.farm' },
  giay_vo_kinh: { category: 'other', quality: 'uncommon', descKey: 'equipment.storage.desc.manual_paper', sourceKey: 'equipment.storage.source.craft' },
  tinh_hoa_bao_the: { category: 'elixir', quality: 'epic', descKey: 'equipment.storage.desc.alchemy_essence', sourceKey: 'equipment.storage.source.craftOrDungeon' },
  tuy_co_ngoc_gian: { category: 'other', quality: 'epic', descKey: 'equipment.storage.desc.jade_slip', sourceKey: 'equipment.storage.source.dungeonBoss' },
  ngu_hanh_tinh_hoa: { category: 'elixir', quality: 'rare', descKey: 'equipment.storage.desc.wuxing_essence', sourceKey: 'equipment.storage.source.worldNode' },
  moi_cau: { category: 'other', quality: 'common', descKey: 'equipment.storage.desc.fishing_bait', sourceKey: 'equipment.storage.source.merchant' },
  ...Object.fromEntries(
    PRECIOUS_MINERAL_CATALOG.map((m) => [
      m.mineralId,
      {
        category: 'mineral' as const,
        quality: m.grantsHeavyCritSource || m.mineralId === 'thanh_ngoc_tuy' ? ('epic' as const) : ('rare' as const),
        nameKey: m.nameKey,
        descKey: m.descKey,
        sourceKey: 'equipment.storage.source.worldOrDungeon',
      },
    ]),
  ),
  ...Object.fromEntries(
    BASIC_BLUEPRINT_CATALOG.map((bp) => [
      bp.blueprintId,
      {
        category: 'blueprint' as const,
        quality: 'uncommon' as const,
        nameKey: bp.nameKey,
        descKey: bp.descKey,
        sourceKey: 'equipment.storage.source.merchant',
      },
    ]),
  ),
  ...Object.fromEntries(
    MASTERWORK_BLUEPRINT_CATALOG.map((bp) => [
      bp.blueprintId,
      {
        category: 'blueprint' as const,
        quality: bp.tierIndex >= 3 ? ('legendary' as const) : ('epic' as const),
        nameKey: bp.nameKey,
        descKey: bp.descKey,
        sourceKey: 'equipment.storage.source.dungeonBoss',
      },
    ]),
  ),
}

const STATIC_CONSUMABLE_DEFS: Readonly<Record<string, Omit<StorageItemMeta, 'id' | 'tab' | 'nameKey'>>> = {
  com_chay_tinh_tam: { category: 'food_tea_wine', quality: 'common', descKey: 'equipment.storage.desc.food_mood', sourceKey: 'equipment.storage.source.farm', canConsume: true, isAlcohol: false, moodRecovery: 6 },
  luong_kho_chien_tieu: { category: 'food_tea_wine', quality: 'common', descKey: 'equipment.storage.desc.food_ration', sourceKey: 'equipment.storage.source.craft', canConsume: true, isAlcohol: false, moodRecovery: 10 },
  thanh_tam_tra: { category: 'food_tea_wine', quality: 'uncommon', descKey: 'equipment.storage.desc.tea_insight', sourceKey: 'equipment.storage.source.craft', canConsume: true, isAlcohol: false, insightGain: 180, moodRecovery: 12 },
  tra_long_tinh: { category: 'food_tea_wine', quality: 'rare', descKey: 'equipment.storage.desc.tea_high', sourceKey: 'equipment.storage.source.craft', canConsume: true, isAlcohol: false, insightGain: 420, moodRecovery: 18 },
  my_tuu_ngo_dao: { category: 'food_tea_wine', quality: 'rare', descKey: 'equipment.storage.desc.wine_insight', sourceKey: 'equipment.storage.source.craft', canConsume: true, isAlcohol: true, insightGain: 900, durationSeconds: 1_800, moodRecovery: 16 },
  kim_sang_duoc: { category: 'pill', quality: 'common', descKey: 'equipment.storage.desc.heal_pill', sourceKey: 'equipment.storage.source.craftOrMerchant', canConsume: true, usableInCombat: true, cooldownSec: 30 },
  sinh_mach_dan: { category: 'pill', quality: 'uncommon', descKey: 'equipment.storage.desc.heal_pill', sourceKey: 'equipment.storage.source.craft', canConsume: true, usableInCombat: true, cooldownSec: 30 },
  tieu_hoan_dan: { category: 'pill', quality: 'common', descKey: 'equipment.storage.desc.insight_pill', sourceKey: 'equipment.storage.source.craft', canConsume: true, insightGain: 240 },
  dai_hoan_dan: { category: 'pill', quality: 'rare', descKey: 'equipment.storage.desc.insight_pill', sourceKey: 'equipment.storage.source.craftOrDungeon', canConsume: true, insightGain: 800 },
  thong_mach_dan: { category: 'pill', quality: 'uncommon', descKey: 'equipment.storage.desc.thong_mach_dan', sourceKey: 'equipment.storage.source.craftOrQuest', canConsume: true, usableInCombat: false, insightGain: 320 },
  bound_cuu_hoa_ngoc_lo_hoan: { category: 'pill', quality: 'epic', descKey: 'equipment.storage.desc.bound_cuu_hoa_ngoc_lo_hoan', sourceKey: 'equipment.storage.source.sect', canConsume: true, usableInCombat: true, cooldownSec: 25 },
}

const ALCHEMY_CONSUMABLE_MAP: ReadonlyMap<string, StorageItemMeta> = new Map(
  ALCHEMY_POISON_RECIPES.map((r) => [
    r.outputItemId,
    {
      id: r.outputItemId,
      tab: 'pills' as const,
      category: 'pill' as const,
      quality: r.rarity,
      nameKey: r.nameKey,
      descKey: r.descKey,
      sourceKey: 'equipment.storage.source.craft',
      iconPath: r.iconPath,
      canConsume: r.category !== 'combat_poison',
      usableInCombat: r.effect.usableInCombat,
      cooldownSec: r.effect.cooldownSec,
      alchemyCategory: r.category,
      permanentStatKey: r.effect.permanentLucCanStatKey,
      permanentStatDelta: r.effect.permanentStatDelta,
      durationSeconds: r.effect.buffDurationSec,
    },
  ]),
)

const WINE_FISH_CONSUMABLE_MAP: ReadonlyMap<string, StorageItemMeta> = new Map([
  ...WUXIA_WINE_RECIPES.map((w): [string, StorageItemMeta] => [
    w.outputItemId,
    {
      id: w.outputItemId,
      tab: 'food_wine' as const,
      category: 'food_tea_wine' as const,
      quality: w.rarity,
      nameKey: w.nameKey,
      descKey: w.descKey,
      sourceKey: 'equipment.storage.source.craft',
      canConsume: true,
      isAlcohol: true,
      cooldownSec: w.cooldownSec,
      insightGain: w.insightGain,
      moodRecovery: w.moodRecovery,
      durationSeconds: w.durationSeconds,
    },
  ]),
  ...ISLAND_FISH_CATALOG.map((f): [string, StorageItemMeta] => [
    f.id,
    {
      id: f.id,
      tab: 'food_wine' as const,
      category: 'food_tea_wine' as const,
      quality: f.rarity,
      nameKey: f.nameKey,
      descKey: 'equipment.storage.desc.fish_dish',
      sourceKey: 'equipment.storage.source.fishing',
      canConsume: true,
      isAlcohol: false,
      isMeat: f.isMeat,
      moodRecovery: f.moodRecovery,
    },
  ]),
  ...WUXIA_VEGETARIAN_RECIPES.map((v): [string, StorageItemMeta] => [
    v.outputItemId,
    {
      id: v.outputItemId,
      tab: 'food_wine' as const,
      category: 'food_tea_wine' as const,
      quality: v.rarity,
      nameKey: v.nameKey,
      descKey: v.descKey,
      sourceKey: 'equipment.storage.source.craft',
      canConsume: true,
      usableInCombat: v.outputItemId === 'thanh_tam_tra',
      isAlcohol: false,
      isMeat: false,
      moodRecovery: v.moodRecovery,
    },
  ]),
])

export function getConsumableMetaById(itemId: string): StorageItemMeta | null {
  const alchemyMeta = ALCHEMY_CONSUMABLE_MAP.get(itemId)
  if (alchemyMeta) return alchemyMeta
  const wineFishMeta = WINE_FISH_CONSUMABLE_MAP.get(itemId)
  if (wineFishMeta) return wineFishMeta
  const def = STATIC_CONSUMABLE_DEFS[itemId]
  if (!def) return null
  return {
    id: itemId,
    tab: def.category === 'pill' ? 'pills' : 'food_wine',
    nameKey: `materials.${itemId}`,
    ...def,
  }
}

function resolveStorageItemMeta(id: string): StorageItemMeta {
  const consumable = getConsumableMetaById(id)
  if (consumable) return consumable
  const herb = REAL_HERBS_BY_ID.get(id)
  if (herb) {
    return {
      id,
      tab: 'materials',
      category: 'herb',
      quality: herb.rarity,
      nameKey: herb.nameKey,
      descKey: herb.category === 'toxic' ? 'equipment.storage.desc.herb_toxic' : 'equipment.storage.desc.herb_medicinal',
      sourceKey: 'equipment.storage.source.herbGardenOrWorld',
      iconPath: herb.iconPath,
      canConsume: false,
    }
  }
  const herbBySeed = REAL_HERBS_BY_SEED_ID.get(id)
  if (herbBySeed) {
    return {
      id,
      tab: 'materials',
      category: 'herb',
      quality: herbBySeed.rarity,
      nameKey: herbBySeed.seedNameKey,
      descKey: 'equipment.storage.desc.seed_herb',
      sourceKey: 'equipment.storage.source.merchantOrWorld',
      iconPath: herbBySeed.iconPath,
      canConsume: false,
    }
  }
  const farmCrop = FARM_CROPS_BY_ID.get(id)
  if (farmCrop) {
    return {
      id,
      tab: 'materials',
      category: 'herb',
      quality: farmCrop.rarity,
      nameKey: farmCrop.nameKey,
      descKey: 'equipment.storage.desc.farm_crop',
      sourceKey: 'equipment.storage.source.herbGardenOrWorld',
      iconPath: farmCrop.iconPath,
      canConsume: false,
    }
  }
  const farmSeed = FARM_CROPS_BY_SEED_ID.get(id)
  if (farmSeed) {
    return {
      id,
      tab: 'materials',
      category: 'herb',
      quality: farmSeed.rarity,
      nameKey: farmSeed.seedNameKey,
      descKey: 'equipment.storage.desc.seed_farm_crop',
      sourceKey: 'equipment.storage.source.merchantOrWorld',
      iconPath: farmSeed.iconPath,
      canConsume: false,
    }
  }
  const mat = MATERIAL_DEFS[id]
  if (mat) {
    return {
      id,
      tab: 'materials',
      canConsume: false,
      ...mat,
      nameKey: mat.nameKey ?? `materials.${id}`,
    }
  }
  return {
    id,
    tab: 'materials',
    category: 'other',
    quality: 'common',
    nameKey: `materials.${id}`,
    descKey: 'equipment.storage.desc.generic_material',
    sourceKey: 'equipment.storage.source.jianghu',
    canConsume: false,
  }
}

export function splitAmountIntoStacks(amount: number, maxPerSlot = MAX_STACK_AMOUNT): readonly number[] {
  const safe = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0))
  if (safe <= 0) return []
  const cap = Math.max(1, Math.floor(maxPerSlot))
  const stacks: number[] = []
  let remaining = safe
  while (remaining > 0) {
    const chunk = Math.min(remaining, cap)
    stacks.push(chunk)
    remaining -= chunk
  }
  return stacks
}

function collectMaterialStackCells(
  materials: Readonly<Record<string, number>>,
  tab: StorageSubTabId,
  stacks: StorageStackCell[],
): number {
  let uniqueKinds = 0
  for (const [matId, rawCount] of Object.entries(materials)) {
    const count = Math.floor(Number.isFinite(rawCount) ? rawCount : 0)
    if (count <= 0) continue
    const meta = resolveStorageItemMeta(matId)
    if (meta.tab !== tab) continue
    uniqueKinds += 1
    splitAmountIntoStacks(count, MAX_STACK_AMOUNT).forEach((chunk, idx) => {
      stacks.push({
        stackKey: idx === 0 ? matId : `${matId}#${idx}`,
        itemId: matId,
        meta,
        stackAmount: chunk,
        totalOwned: count,
        stackIndex: idx,
      })
    })
  }
  return uniqueKinds
}

function countStorageTabSlotsUsed(
  equipment: Pick<EquipmentSlice, 'materials'>,
  tab: StorageSubTabId,
): number {
  let slots = 0
  for (const [matId, rawCount] of Object.entries(equipment.materials)) {
    const count = Math.floor(Number.isFinite(rawCount) ? rawCount : 0)
    if (count <= 0) continue
    const meta = resolveStorageItemMeta(matId)
    if (meta.tab === tab) {
      slots += Math.ceil(count / MAX_STACK_AMOUNT)
    }
  }
  return slots
}

export function canAddStorageStack(input: {
  readonly equipment: Pick<EquipmentSlice, 'materials' | 'unlockedStoragePages' | 'unlockedStorageSlots'>
  readonly itemId: string
  readonly amount?: number
}): boolean {
  const rawAmount = input.amount ?? 1
  const delta = Math.max(0, Math.floor(Number.isFinite(rawAmount) ? rawAmount : 0))
  if (delta <= 0) return true

  const tab = resolveStorageItemMeta(input.itemId).tab
  const rawCurrent = input.equipment.materials[input.itemId] ?? 0
  const currentQty = Math.max(0, Math.floor(Number.isFinite(rawCurrent) ? rawCurrent : 0))
  const slotsBefore = currentQty > 0 ? Math.ceil(currentQty / MAX_STACK_AMOUNT) : 0
  const slotsAfter = Math.ceil((currentQty + delta) / MAX_STACK_AMOUNT)
  const additionalSlots = Math.max(0, slotsAfter - slotsBefore)
  if (additionalSlots === 0) return true

  const usedSlots = countStorageTabSlotsUsed(input.equipment, tab)
  const capacity = getStorageBagCapacity(input.equipment)
  return usedSlots + additionalSlots <= capacity
}

let overflowMailSeq = 1

export function creditMaterialWithStorageGuard(
  equipment: Pick<EquipmentSlice, 'materials' | 'unlockedStoragePages' | 'unlockedStorageSlots'>,
  itemId: string,
  amount: number,
  overflowTarget?: {
    readonly economySlice?: ProfessionEconomySlice
    readonly nowMs?: number
    readonly recipientId?: string
  },
): { readonly addedToBag: number; readonly mailedOverflow: number } {
  const delta = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0))
  if (!itemId || delta <= 0) return { addedToBag: 0, mailedOverflow: 0 }

  const tab = resolveStorageItemMeta(itemId).tab
  const rawCurrent = equipment.materials[itemId] ?? 0
  const currentQty = Math.max(0, Math.floor(Number.isFinite(rawCurrent) ? rawCurrent : 0))
  const currentStacks = currentQty > 0 ? Math.ceil(currentQty / MAX_STACK_AMOUNT) : 0
  const roomInCurrentStacks = Math.max(0, currentStacks * MAX_STACK_AMOUNT - currentQty)
  const usedSlots = countStorageTabSlotsUsed(equipment, tab)
  const capacity = getStorageBagCapacity(equipment)
  const freeSlots = Math.max(0, capacity - usedSlots)
  const maxAddable = roomInCurrentStacks + freeSlots * MAX_STACK_AMOUNT
  const fitQty = Math.min(delta, maxAddable)
  const overflowQty = delta - fitQty

  if (fitQty > 0) {
    equipment.materials[itemId] = currentQty + fitQty
  }
  if (overflowQty > 0 && overflowTarget?.economySlice) {
    const safeNow =
      typeof overflowTarget.nowMs === 'number' && Number.isFinite(overflowTarget.nowMs) && overflowTarget.nowMs >= 0
        ? Math.trunc(overflowTarget.nowMs)
        : 0
    overflowMailSeq += 1
    overflowTarget.economySlice.marketMail.push({
      mailId: `mail_ovf_${safeNow}_${overflowMailSeq}_${itemId}`,
      recipientId: overflowTarget.recipientId ?? 'local_player',
      kind: 'expired_return',
      silverAmount: 0,
      refundDepositSilver: 0,
      materialId: itemId,
      quantity: overflowQty,
      createdAtMs: safeNow,
      expiresAtMs: safeNow + MARKET_MAIL_TTL_MS,
      claimed: false,
    })
    return { addedToBag: fitQty, mailedOverflow: overflowQty }
  }
  if (overflowQty > 0) {
    // Headless fallback without economySlice: preserve existing stack if already present, else cap losslessly if space unavailable.
    if (currentQty > 0) {
      equipment.materials[itemId] = currentQty + delta
      return { addedToBag: delta, mailedOverflow: 0 }
    }
  }
  return { addedToBag: fitQty, mailedOverflow: 0 }
}

export function buildStorageStacksForTab(input: {
  readonly equipment: EquipmentSlice
  readonly tab: StorageSubTabId
}): {
  readonly stacks: readonly StorageStackCell[]
  readonly totalSlotsUsed: number
  readonly capacity: number
  readonly uniqueKinds: number
} {
  const stacks: StorageStackCell[] = []
  const uniqueKinds = collectMaterialStackCells(input.equipment.materials, input.tab, stacks)
  return {
    stacks,
    totalSlotsUsed: stacks.length,
    capacity: getStorageBagCapacity(input.equipment),
    uniqueKinds,
  }
}

export function decrementMaterialClean(materials: Record<string, number>, itemId: string, amount = 1): number {
  const debit = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0))
  const cur = Math.max(0, Math.floor(Number.isFinite(materials[itemId]) ? (materials[itemId] ?? 0) : 0))
  const next = Math.max(0, cur - debit)
  if (next <= 0) {
    if (Object.prototype.hasOwnProperty.call(materials, itemId)) materials[itemId] = 0
  } else {
    materials[itemId] = next
  }
  return next
}

export function getQualityRank(rarity: EquipmentRarity): number {
  const idx = EQUIPMENT_RARITIES.indexOf(rarity)
  return idx >= 0 ? idx + 1 : 1
}
