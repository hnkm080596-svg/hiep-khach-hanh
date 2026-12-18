// Modular Co Long wardrobe IDs and gender-safe selection helpers for Rig2D.

export const MODULAR_HAIR_IDS = [
  'default',
  'hair_bb033',
  'hair_ba007',
  'hair_ba010',
  'hair_ba001',
  'hair_ba018',
  'hair_da001',
  'hair_da004',
  'hair_db016',
  'hair_da002',
  'hair_db005',
] as const
export type ModularHairId = (typeof MODULAR_HAIR_IDS)[number]

export const MODULAR_OUTFIT_IDS = [
  'default',
  'outfit_ba001',
  'outfit_ba004',
  'outfit_ba005',
  'outfit_ba006',
  'outfit_ba007',
  'outfit_ba010',
  'outfit_ba018',
  'outfit_ba020',
  'outfit_bb033',
  'outfit_da001',
  'outfit_da002',
  'outfit_da004',
  'outfit_da005',
  'outfit_da011',
  'outfit_db005',
  'outfit_db016',
  'outfit_db018',
  'outfit_dd005',
] as const
export type ModularOutfitId = (typeof MODULAR_OUTFIT_IDS)[number]

export function resolveGenderSafeModularWardrobe(
  packId: string,
  rawHairId?: string,
  rawOutfitId?: string,
): { readonly hairId: ModularHairId; readonly outfitId: ModularOutfitId } {
  const hairPrefix = packId === 'vo_mon_nu_dd001' ? 'hair_d' : packId === 'vo_mon_nam_ba026' ? 'hair_b' : ''
  const outfitPrefix = packId === 'vo_mon_nu_dd001' ? 'outfit_d' : packId === 'vo_mon_nam_ba026' ? 'outfit_b' : ''
  const hairId: ModularHairId =
    rawHairId && hairPrefix && rawHairId.startsWith(hairPrefix) && (MODULAR_HAIR_IDS as readonly string[]).includes(rawHairId)
      ? (rawHairId as ModularHairId)
      : 'default'
  const outfitId: ModularOutfitId =
    rawOutfitId &&
    outfitPrefix &&
    rawOutfitId.startsWith(outfitPrefix) &&
    (MODULAR_OUTFIT_IDS as readonly string[]).includes(rawOutfitId)
      ? (rawOutfitId as ModularOutfitId)
      : 'default'
  return { hairId, outfitId }
}
