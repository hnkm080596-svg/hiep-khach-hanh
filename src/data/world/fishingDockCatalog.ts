// Canonical Overworld Fishing Docks & Dam Linh Ngu (spirit_shoal) catalog (v3.7).
// Every dock anchor is verified on walkable shoreline with >= 3.2m clear water along +X (east) or -X (west).

import type { ZoneId } from '../../core/foundation/ids'
import type { WorldPoint } from '../../core/foundation/spatial25d'
import { ISLAND_FISHING_HOAT_LUC_COST } from '../professions/wineFishSilkCatalog'

export type WorldFishingDockTier = 'standard' | 'spirit_shoal'
export type WorldFishingDockFacing = 'east' | 'west'

const SPIRIT_SHOAL_HOAT_LUC_COST = 20
export const FISHING_PERFECT_RARE_ARTIFACTS = ['han_thiet', 'thanh_ngoc_tuy'] as const

export interface WorldFishingDockDef {
  readonly dockId: string
  readonly zoneId: ZoneId
  readonly nameKey: string
  readonly tier: WorldFishingDockTier
  readonly facing: WorldFishingDockFacing
  readonly position: WorldPoint
  readonly interactRadiusPx: number
  readonly castReachM: number
  readonly waterY: number
  readonly speciesWeightMultipliers: Readonly<Record<string, number>>
}

export const WORLD_FISHING_DOCKS: readonly WorldFishingDockDef[] = [
  {
    dockId: 'dock_starter_thanh_phong',
    zoneId: 'zone_starter_courtyard',
    nameKey: 'world.fishingDocks.starterThanhPhong',
    tier: 'standard',
    facing: 'east',
    position: { x: 1314, y: 900 },
    interactRadiusPx: 145,
    castReachM: 2.15,
    waterY: -0.22,
    speciesWeightMultipliers: { ca_chep_thanh_giang: 1.8, ca_tram_co: 1.45 },
  },
  {
    dockId: 'dock_giang_nam_co_do',
    zoneId: 'road_so_cap_giang_nam',
    nameKey: 'world.fishingDocks.giangNamCoDo',
    tier: 'standard',
    facing: 'east',
    position: { x: 1969, y: 191 },
    interactRadiusPx: 145,
    castReachM: 2.15,
    waterY: -0.22,
    speciesWeightMultipliers: { ca_chep_thanh_giang: 1.5, ca_tram_co: 1.4, ngan_ngu_thai_ho: 1.65 },
  },
  {
    dockId: 'dock_lac_duong_ngu_ha',
    zoneId: 'town_lac_duong',
    nameKey: 'world.fishingDocks.lacDuongNguHa',
    tier: 'standard',
    facing: 'east',
    position: { x: 563, y: 1487 },
    interactRadiusPx: 145,
    castReachM: 2.15,
    waterY: -0.22,
    speciesWeightMultipliers: { ca_tram_co: 1.4, ca_loc_hac_thuy: 1.75, ngan_ngu_thai_ho: 1.5 },
  },
  {
    dockId: 'dock_gia_hung_nam_ho',
    zoneId: 'town_gia_hung',
    nameKey: 'world.fishingDocks.giaHungNamHo',
    tier: 'spirit_shoal',
    facing: 'west',
    position: { x: 2167, y: 1464 },
    interactRadiusPx: 150,
    castReachM: 2.15,
    waterY: -1.6,
    speciesWeightMultipliers: { ngan_ngu_thai_ho: 2.4, ca_que_kim_tuyen: 2.1 },
  },
  {
    dockId: 'dock_vo_dang_han_dam',
    zoneId: 'foot_vo_dang',
    nameKey: 'world.fishingDocks.voDangHanDam',
    tier: 'spirit_shoal',
    facing: 'east',
    position: { x: 915, y: 1025 },
    interactRadiusPx: 150,
    castReachM: 2.15,
    waterY: -0.22,
    speciesWeightMultipliers: { ca_loc_hac_thuy: 2.1, ngan_ngu_thai_ho: 2.2, ca_que_kim_tuyen: 2.3 },
  },
  {
    dockId: 'dock_dao_hoa_bich_hai',
    zoneId: 'sect_dao_hoa_dao',
    nameKey: 'world.fishingDocks.daoHoaBichHai',
    tier: 'spirit_shoal',
    facing: 'east',
    position: { x: 1573, y: 527 },
    interactRadiusPx: 150,
    castReachM: 2.15,
    waterY: 0.354,
    speciesWeightMultipliers: { ngan_ngu_thai_ho: 2.3, ca_que_kim_tuyen: 2.8 },
  },
  {
    dockId: 'dock_hiep_khach_dong_hai',
    zoneId: 'dao_hiep_khach',
    nameKey: 'world.fishingDocks.hiepKhachDongHai',
    tier: 'spirit_shoal',
    facing: 'west',
    position: { x: 2230, y: 1984 },
    interactRadiusPx: 150,
    castReachM: 2.15,
    waterY: -0.55,
    speciesWeightMultipliers: { ngan_ngu_thai_ho: 2.5, ca_que_kim_tuyen: 3.2 },
  },
] as const

const DOCKS_BY_ID: ReadonlyMap<string, WorldFishingDockDef> = new Map(
  WORLD_FISHING_DOCKS.map((d) => [d.dockId, d]),
)

export function getFishingDockById(dockId: string | null | undefined): WorldFishingDockDef | undefined {
  if (!dockId) return undefined
  return DOCKS_BY_ID.get(dockId)
}

export function getFishingDocksForZone(zoneId: ZoneId): readonly WorldFishingDockDef[] {
  return WORLD_FISHING_DOCKS.filter((d) => d.zoneId === zoneId)
}

/** Both shores use the same activity pool; rarer catches cost more, never a timer. */
export function getFishingDockHoatLucCost(dockId: string | null | undefined): number {
  return getFishingDockById(dockId)?.tier === 'spirit_shoal' ? SPIRIT_SHOAL_HOAT_LUC_COST : ISLAND_FISHING_HOAT_LUC_COST
}
