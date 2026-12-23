// Canonical Safe Regions vs Wild Combat Bounds across all 17 Wuxia world zones.
// Always-safe towns/homestead protect players everywhere; mixed village/sect maps define
// explicit inner sanctuary bounds so outer mountain trails and bandit camps remain live combat zones.

export interface SafeRegionRect {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
}

export interface SafeRegionCircle {
  readonly cx: number
  readonly cy: number
  readonly radiusPx: number
}

export type ZoneSafeRegionMode = 'always_safe' | 'mixed' | 'always_unsafe'

export interface ZoneSafeRegionSpec {
  readonly zoneId: string
  readonly mode: ZoneSafeRegionMode
  readonly safeRects: readonly SafeRegionRect[]
  readonly safeCircles: readonly SafeRegionCircle[]
}

const ALWAYS_SAFE_SPEC = (zoneId: string): ZoneSafeRegionSpec => ({
  zoneId,
  mode: 'always_safe',
  safeRects: [],
  safeCircles: [],
})

const ALWAYS_UNSAFE_SPEC = (zoneId: string): ZoneSafeRegionSpec => ({
  zoneId,
  mode: 'always_unsafe',
  safeRects: [],
  safeCircles: [],
})

export const ZONE_SAFE_REGION_SPECS: Readonly<Record<string, ZoneSafeRegionSpec>> = {
  // Always-safe homestead & major market towns (including canonical city_lac_duong alias).
  tieu_vien_gia_vien: ALWAYS_SAFE_SPEC('tieu_vien_gia_vien'),
  town_gia_hung: ALWAYS_SAFE_SPEC('town_gia_hung'),
  town_lac_duong: ALWAYS_SAFE_SPEC('town_lac_duong'),
  city_lac_duong: ALWAYS_SAFE_SPEC('city_lac_duong'),
  town_hac_thuy: ALWAYS_SAFE_SPEC('town_hac_thuy'),
  vo_luong_son: ALWAYS_SAFE_SPEC('vo_luong_son'),

  // Mixed map: Chan Nui Thieu Lam central stair/relay sanctuary vs 4 outer terraced camp clearings.
  foot_thieu_lam: {
    zoneId: 'foot_thieu_lam',
    mode: 'mixed',
    safeRects: [{ minX: 1120, maxX: 2150, minY: 80, maxY: 1600 }],
    safeCircles: [],
  },

  // Mixed map: Chan Nui Vo Dang central stair/relay sanctuary vs 4 outer terraced camp clearings.
  foot_vo_dang: {
    zoneId: 'foot_vo_dang',
    mode: 'mixed',
    safeRects: [{ minX: 1120, maxX: 2150, minY: 80, maxY: 1600 }],
    safeCircles: [],
  },

  // Open combat highways: unsafe everywhere.
  road_so_cap_giang_nam: ALWAYS_UNSAFE_SPEC('road_so_cap_giang_nam'),
  road_hiem_dia_tay_nam: ALWAYS_UNSAFE_SPEC('road_hiem_dia_tay_nam'),

  // Mixed map: Thanh Phong Thon inner village courtyard vs outer bandit trails & northern ridges.
  // Keeps safeSpawn (1932,1107), village NPCs, relay, south portal, and Moc Nhan dummy inside sanctuary,
  // while east bandit trailhead (x >= 2510) and northern/western wild camps stay strictly outside.
  zone_starter_courtyard: {
    zoneId: 'zone_starter_courtyard',
    mode: 'mixed',
    safeRects: [{ minX: 897, maxX: 2510, minY: 645, maxY: 1743 }],
    safeCircles: [
      { cx: 2650, cy: 956, radiusPx: 90 },
      { cx: 2861, cy: 1013, radiusPx: 90 },
      { cx: 2512, cy: 1538, radiusPx: 60 },
    ],
  },

  // Mixed map: Songshan Shaolin monastery, Dat Ma Dong, Thap Bat arena, and East Wing vs NW wilderness clearing.
  sect_tung_son_thieu_lam: {
    zoneId: 'sect_tung_son_thieu_lam',
    mode: 'mixed',
    safeRects: [{ minX: 1180, maxX: 5220, minY: 90, maxY: 2480 }],
    safeCircles: [],
  },

  // Mixed map: Wudang Tu Tieu Cung sanctuary, Vong Van, To Su Dien plateau, and East Kiem Dai vs West wilderness clearing.
  sect_vo_dang: {
    zoneId: 'sect_vo_dang',
    mode: 'mixed',
    safeRects: [{ minX: 1150, maxX: 5280, minY: 80, maxY: 2680 }],
    safeCircles: [],
  },

  // Mixed map: Cai Bang central camp & hall vs western/eastern riverbank wilds.
  sect_cai_bang: {
    zoneId: 'sect_cai_bang',
    mode: 'mixed',
    safeRects: [{ minX: 1800, maxX: 2660, minY: 240, maxY: 2020 }],
    safeCircles: [],
  },

  // Mixed map: Dao Hoa Dao western pavilion sanctuary vs eastern blossom maze & sea cliffs.
  sect_dao_hoa_dao: {
    zoneId: 'sect_dao_hoa_dao',
    mode: 'mixed',
    safeRects: [{ minX: 200, maxX: 1200, minY: 1300, maxY: 2140 }],
    safeCircles: [],
  },

  // Mixed map: Ngu Doc Giao central/south grotto sanctuary vs northern venom marshes.
  sect_ngu_doc: {
    zoneId: 'sect_ngu_doc',
    mode: 'mixed',
    safeRects: [{ minX: 850, maxX: 4320, minY: 1200, maxY: 2140 }],
    safeCircles: [],
  },

  // Mixed map: South-Center Lang Hoan Phuc Dia jade sanctuary (safe) vs North Thach That Bac Minh circular combat arena (unsafe).
  dong_phu_vo_luong_son: {
    zoneId: 'dong_phu_vo_luong_son',
    mode: 'mixed',
    safeRects: [{ minX: 300, maxX: 3564, minY: 1080, maxY: 2560 }],
    safeCircles: [],
  },

  // Mixed map: South Stormy Pier & Mid-Plateau Dien Lap Bat (safe) vs North Summit Dong Thach Bich Thai Huyen arena (unsafe for 9D Boss Duel).
  dao_hiep_khach: {
    zoneId: 'dao_hiep_khach',
    mode: 'mixed',
    safeRects: [{ minX: 0, maxX: 5796, minY: 1120, maxY: 2795 }],
    safeCircles: [],
  },
}

function isPointInRect(pos: { readonly x: number; readonly y: number }, rect: SafeRegionRect): boolean {
  return pos.x >= rect.minX && pos.x <= rect.maxX && pos.y >= rect.minY && pos.y <= rect.maxY
}

const SAFE_CIRCLE_GROUND_Y_RATIO = 0.62

function isPointInCircle(pos: { readonly x: number; readonly y: number }, circle: SafeRegionCircle): boolean {
  const dx = pos.x - circle.cx
  const dy = (pos.y - circle.cy) / SAFE_CIRCLE_GROUND_Y_RATIO
  return dx * dx + dy * dy <= circle.radiusPx * circle.radiusPx
}

function getZoneSafeRegionSpec(zoneId: string): ZoneSafeRegionSpec {
  return ZONE_SAFE_REGION_SPECS[zoneId] ?? ALWAYS_UNSAFE_SPEC(zoneId)
}

export function isZoneAlwaysSafe(zoneId: string): boolean {
  return getZoneSafeRegionSpec(zoneId).mode === 'always_safe'
}

export function isZoneAlwaysCombat(zoneId: string): boolean {
  return getZoneSafeRegionSpec(zoneId).mode === 'always_unsafe'
}

export function isPositionInSafeRegion(
  zoneId: string,
  pos: { readonly x: number; readonly y: number },
): boolean {
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return false
  const spec = getZoneSafeRegionSpec(zoneId)
  if (spec.mode === 'always_safe') return true
  if (spec.mode === 'always_unsafe') return false
  for (const rect of spec.safeRects) {
    if (isPointInRect(pos, rect)) return true
  }
  for (const circle of spec.safeCircles) {
    if (isPointInCircle(pos, circle)) return true
  }
  return false
}
