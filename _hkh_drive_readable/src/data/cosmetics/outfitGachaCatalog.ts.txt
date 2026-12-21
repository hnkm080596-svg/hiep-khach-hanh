// Pure cosmetic catalog for Server-Authoritative Outfit Gacha (0 P2W combat stats).
// Every outfit maps spritePackId strictly to a published 8-dir hero pack in public/assets/asset-catalog.json.

import { DEFAULT_STARTER_OUTFIT_ID, type OutfitCatalogEntry } from '../../core/contracts/wuxiaContent'

export const OUTFIT_GACHA_CATALOG: readonly OutfitCatalogEntry[] = [
  {
    outfitId: DEFAULT_STARTER_OUTFIT_ID,
    rarity: 'pham',
    nameKey: 'cosmetics.outfits.outfit_vo_mon_nam_default.name',
    descriptionKey: 'cosmetics.outfits.outfit_vo_mon_nam_default.desc',
    spritePackId: 'vo_mon_nam_ba026',
    silkExchangeCost: 20,
    duplicateSilkYield: 5,
  },
  {
    outfitId: 'outfit_vo_mon_nu_default',
    rarity: 'pham',
    nameKey: 'cosmetics.outfits.outfit_vo_mon_nu_default.name',
    descriptionKey: 'cosmetics.outfits.outfit_vo_mon_nu_default.desc',
    spritePackId: 'vo_mon_nu_dd001',
    silkExchangeCost: 20,
    duplicateSilkYield: 5,
  },
  {
    outfitId: 'outfit_giang_ho_lang_khach',
    rarity: 'huyen',
    nameKey: 'cosmetics.outfits.outfit_giang_ho_lang_khach.name',
    descriptionKey: 'cosmetics.outfits.outfit_giang_ho_lang_khach.desc',
    spritePackId: 'vo_mon_nam_ba026',
    silkExchangeCost: 60,
    duplicateSilkYield: 15,
  },
  {
    outfitId: 'outfit_lanh_nguyet_nu_hiep',
    rarity: 'huyen',
    nameKey: 'cosmetics.outfits.outfit_lanh_nguyet_nu_hiep.name',
    descriptionKey: 'cosmetics.outfits.outfit_lanh_nguyet_nu_hiep.desc',
    spritePackId: 'vo_mon_nu_dd001',
    silkExchangeCost: 60,
    duplicateSilkYield: 15,
  },
  {
    outfitId: 'outfit_thien_co_bach_y',
    rarity: 'dia',
    nameKey: 'cosmetics.outfits.outfit_thien_co_bach_y.name',
    descriptionKey: 'cosmetics.outfits.outfit_thien_co_bach_y.desc',
    spritePackId: 'vo_mon_nam_ba026',
    silkExchangeCost: 140,
    duplicateSilkYield: 40,
  },
  {
    outfitId: 'outfit_van_thu_ngoc_nu',
    rarity: 'dia',
    nameKey: 'cosmetics.outfits.outfit_van_thu_ngoc_nu.name',
    descriptionKey: 'cosmetics.outfits.outfit_van_thu_ngoc_nu.desc',
    spritePackId: 'vo_mon_nu_dd001',
    silkExchangeCost: 140,
    duplicateSilkYield: 40,
  },
  {
    outfitId: 'outfit_bach_duong_kiem_ton',
    rarity: 'thien',
    nameKey: 'cosmetics.outfits.outfit_bach_duong_kiem_ton.name',
    descriptionKey: 'cosmetics.outfits.outfit_bach_duong_kiem_ton.desc',
    spritePackId: 'vo_mon_nam_ba026',
    silkExchangeCost: 300,
    duplicateSilkYield: 100,
  },
  {
    outfitId: 'outfit_tuyet_the_vo_lam_chi_ton',
    rarity: 'tuyet_the',
    nameKey: 'cosmetics.outfits.outfit_tuyet_the_vo_lam_chi_ton.name',
    descriptionKey: 'cosmetics.outfits.outfit_tuyet_the_vo_lam_chi_ton.desc',
    spritePackId: 'vo_mon_nu_dd001',
    silkExchangeCost: 600,
    duplicateSilkYield: 250,
  },
]

export const OUTFITS_BY_ID: ReadonlyMap<string, OutfitCatalogEntry> = new Map(
  OUTFIT_GACHA_CATALOG.map((o) => [o.outfitId, o]),
)
