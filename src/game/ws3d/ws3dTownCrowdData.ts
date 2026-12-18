// Canonical non-interactive Gia Hung ordinary commoner stall vendors (verified in heightfield.json).

import type { CompassDirection } from '@/core/foundation/spatial25d'

export const ORDINARY_CITIZEN_PACK_IDS = [
  'npc_tap_hoa_bb001',
  'npc_tieu_nhi_bc022',
  'npc_truong_thon_bb018',
  'npc_nghe_moc_lao_nong_bd076',
  'npc_nghe_hoa_tuu_quan_ec001',
  'npc_nghe_thuy_dai_phu_bb003',
  'npc_nghe_kim_tho_ren_bc002',
  'npc_cai_bang_de_tu_bd035',
] as const

export type OrdinaryCitizenPackId = (typeof ORDINARY_CITIZEN_PACK_IDS)[number]

export interface TownVendorSpec {
  readonly id: string
  readonly packId: OrdinaryCitizenPackId
  readonly wx: number
  readonly wz: number
  readonly duskDepartDx: number
  readonly duskDepartDz: number
  readonly duskStepOutZFirst?: boolean
  readonly facing: CompassDirection
  readonly cries: readonly [string, string]
  readonly cryIntervalSec: number
  readonly cryPhaseSec: number
}

export function resolveVendorDuskPosition(
  v: TownVendorSpec,
  progress01: number,
): { readonly wx: number; readonly wz: number; readonly facing: CompassDirection } {
  const p = progress01 < 0 ? 0 : progress01 > 1 ? 1 : progress01
  if (v.duskStepOutZFirst && p > 0) {
    if (p <= 0.3) {
      return {
        wx: v.wx,
        wz: v.wz + v.duskDepartDz * (p / 0.3),
        facing: v.duskDepartDz >= 0 ? 'south' : 'north',
      }
    }
    return {
      wx: v.wx + v.duskDepartDx * ((p - 0.3) / 0.7),
      wz: v.wz + v.duskDepartDz,
      facing: v.duskDepartDx >= 0 ? 'east' : 'west',
    }
  }
  return {
    wx: v.wx + v.duskDepartDx * p,
    wz: v.wz + v.duskDepartDz * p,
    facing: v.duskDepartDx >= 0 ? 'east' : 'west',
  }
}

export interface TownPedestrianWaypoint {
  readonly wx: number
  readonly wz: number
  readonly pauseSec?: number
  readonly pauseFacing?: CompassDirection
}

export interface TownPedestrianRouteSpec {
  readonly id: string
  readonly packId: OrdinaryCitizenPackId
  readonly speedMps: number
  readonly initialProgress: number
  readonly waypoints: readonly TownPedestrianWaypoint[]
}

export const GIA_HUNG_STALL_VENDORS: readonly TownVendorSpec[] = [
  {
    id: 'vendor_w_produce',
    packId: 'npc_nghe_moc_lao_nong_bd076',
    wx: -24.10,
    wz: 12.46,
    duskDepartDx: -3.9,
    duskDepartDz: 0.9,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Rau quả vườn sớm tươi rói!', 'Quýt ngọt đào thơm mới hái đây!'],
    cryIntervalSec: 17,
    cryPhaseSec: 1.2,
  },
  {
    id: 'vendor_w_silk',
    packId: 'npc_tap_hoa_bb001',
    wx: -15.65,
    wz: 12.48,
    duskDepartDx: 4.0,
    duskDepartDz: 0.0,
    facing: 'north',
    cries: ['Lụa Giang Nam mịn mát đây!', 'Gấm Thủy Vân mới về, mời ghé xem!'],
    cryIntervalSec: 18,
    cryPhaseSec: 4.5,
  },
  {
    id: 'vendor_w_tea',
    packId: 'npc_truong_thon_bb018',
    wx: -9.35,
    wz: 12.48,
    duskDepartDx: -4.0,
    duskDepartDz: 0.0,
    facing: 'north',
    cries: ['Trà Long Tỉnh xuân hái sớm!', 'Hương trà thanh tao, mời ghé thử!'],
    cryIntervalSec: 19,
    cryPhaseSec: 8.1,
  },
  {
    id: 'vendor_sq_w_noodle',
    packId: 'npc_tieu_nhi_bc022',
    wx: -9.25,
    wz: 1.00,
    duskDepartDx: -3.6,
    duskDepartDz: 2.2,
    facing: 'east',
    cries: ['Mì hoành thánh nóng hổi đây!', 'Nước dùng xương hầm thơm phức!'],
    cryIntervalSec: 17,
    cryPhaseSec: 2.6,
  },
  {
    id: 'vendor_sq_e_porcelain',
    packId: 'npc_nghe_kim_tho_ren_bc002',
    wx: 9.25,
    wz: 1.00,
    duskDepartDx: 3.6,
    duskDepartDz: 2.2,
    facing: 'west',
    cries: ['Gốm thanh hoa Cảnh Đức Trấn!', 'Chén ngọc bình hoa, tinh xảo bền đẹp!'],
    cryIntervalSec: 20,
    cryPhaseSec: 6.2,
  },
  {
    id: 'vendor_sq_e_herbs',
    packId: 'npc_nghe_thuy_dai_phu_bb003',
    wx: 8.95,
    wz: 12.46,
    duskDepartDx: 4.0,
    duskDepartDz: 0.0,
    facing: 'north',
    cries: ['Thảo dược Bạch Thảo Đường vừa phơi!', 'Nhân sâm cam thảo hàng thượng hạng!'],
    cryIntervalSec: 21,
    cryPhaseSec: 10.4,
  },
  {
    id: 'vendor_e_tea',
    packId: 'npc_cai_bang_de_tu_bd035',
    wx: 12.75,
    wz: 12.48,
    duskDepartDx: -4.0,
    duskDepartDz: 0.0,
    facing: 'north',
    cries: ['Trà nóng nghỉ chân khách đường xa!', 'Một ấm Thiết Quan Âm thơm dịu đây!'],
    cryIntervalSec: 19,
    cryPhaseSec: 13.7,
  },
  {
    id: 'vendor_e_produce',
    packId: 'npc_nghe_hoa_tuu_quan_ec001',
    wx: 20.35,
    wz: 12.46,
    duskDepartDx: 3.9,
    duskDepartDz: 0.9,
    facing: 'north',
    cries: ['Cam ngọt lê mọng mới cập bến!', 'Hoa quả tươi ngon chuẩn vị Giang Nam!'],
    cryIntervalSec: 18,
    cryPhaseSec: 5.4,
  },
  {
    id: 'vendor_e_silk',
    packId: 'npc_tap_hoa_bb001',
    wx: 30.85,
    wz: 12.48,
    duskDepartDx: -4.0,
    duskDepartDz: 0.0,
    facing: 'north',
    cries: ['Áo vải gấm hoa mới dệt xong!', 'Lụa Hàng Châu mềm nhẹ đủ màu sắc!'],
    cryIntervalSec: 20,
    cryPhaseSec: 11.8,
  },
]

// Four stationary ordinary-commoner villagers for Thach Khe Thon (0 wandering pedestrians).
export const THANH_PHONG_VILLAGERS: readonly TownVendorSpec[] = [
  {
    id: 'villager_tp_west_farm',
    packId: 'npc_nghe_moc_lao_nong_bd076',
    wx: -15.0,
    wz: 14.2,
    duskDepartDx: -2.0,
    duskDepartDz: -1.6,
    facing: 'west',
    cries: ['Sương sớm tưới luống cải xanh mơn mởn!', 'Được mùa rau củ, lòng người cũng an vui!'],
    cryIntervalSec: 21,
    cryPhaseSec: 1.5,
  },
  {
    id: 'villager_tp_well_plaza',
    packId: 'npc_tap_hoa_bb001',
    wx: -5.4,
    wz: -1.2,
    duskDepartDx: -2.2,
    duskDepartDz: 0.4,
    facing: 'east',
    cries: ['Nước giếng Thạch Khê trong mát ngọt lành lắm!', 'Sáng nào cũng gánh đôi thùng nước sớm.'],
    cryIntervalSec: 23,
    cryPhaseSec: 6.2,
  },
  {
    id: 'villager_tp_inn_tea',
    packId: 'npc_truong_thon_bb018',
    wx: 12.6,
    wz: 21.4,
    duskDepartDx: -1.4,
    duskDepartDz: -1.6,
    facing: 'west',
    cries: ['Trà sen đầu vụ thơm nức cả hiên quán!', 'Mời thiếu hiệp ghé bàn dùng chén trà nóng.'],
    cryIntervalSec: 20,
    cryPhaseSec: 10.8,
  },
  {
    id: 'villager_tp_herb_yard',
    packId: 'npc_nghe_thuy_dai_phu_bb003',
    wx: 7.4,
    wz: -0.6,
    duskDepartDx: 1.8,
    duskDepartDz: -2.0,
    facing: 'north',
    cries: ['Phơi nắng mẻ cam thảo kẻo chiều xuống sương!', 'Dược thảo bên suối ngọc sinh trưởng tốt thật.'],
    cryIntervalSec: 24,
    cryPhaseSec: 15.1,
  },
]

// Six stationary ordinary-commoner capital market stall vendors for Lac Duong Thanh.
export const LAC_DUONG_STALL_VENDORS: readonly TownVendorSpec[] = [
  {
    id: 'vendor_ld_silk',
    packId: 'npc_tap_hoa_bb001',
    wx: -31.5,
    wz: 8.45,
    duskDepartDx: -4.0,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Gấm vóc Trung Châu thượng hạng tiến cung!', 'Lụa là sáu sắc mời quan khách xem qua!'],
    cryIntervalSec: 18,
    cryPhaseSec: 2.2,
  },
  {
    id: 'vendor_ld_tea',
    packId: 'npc_truong_thon_bb018',
    wx: -15.5,
    wz: 8.45,
    duskDepartDx: -3.8,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Trà Phổ Nhĩ lâu năm thơm dịu chốn kinh kỳ!', 'Xin mời tráng sĩ dừng bước thưởng trà!'],
    cryIntervalSec: 20,
    cryPhaseSec: 6.8,
  },
  {
    id: 'vendor_ld_porcelain',
    packId: 'npc_nghe_moc_lao_nong_bd076',
    wx: -7.5,
    wz: 8.45,
    duskDepartDx: 3.6,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Sứ Nhữ Diêu men ngọc nức tiếng Trung Nguyên!', 'Bình hoa mẫu đơn men rạn mới ra lò!'],
    cryIntervalSec: 19,
    cryPhaseSec: 11.4,
  },
  {
    id: 'vendor_ld_herbs',
    packId: 'npc_nghe_thuy_dai_phu_bb003',
    wx: 7.5,
    wz: 8.45,
    duskDepartDx: -3.6,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Thiên ma, nhân sâm Tung Sơn vừa nhập kho!', 'Dược liệu hảo hạng cho luyện đan đại sư!'],
    cryIntervalSec: 21,
    cryPhaseSec: 4.1,
  },
  {
    id: 'vendor_ld_noodle',
    packId: 'npc_tieu_nhi_bc022',
    wx: 15.5,
    wz: 8.45,
    duskDepartDx: 3.8,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Mì thịt dê Trung Châu nóng hổi thơm lừng!', 'Bát mì canh xương đậm đà ấm bụng lữ khách!'],
    cryIntervalSec: 17,
    cryPhaseSec: 9.2,
  },
  {
    id: 'vendor_ld_produce',
    packId: 'npc_nghe_hoa_tuu_quan_ec001',
    wx: 29.0,
    wz: 8.45,
    duskDepartDx: 4.0,
    duskDepartDz: -1.0,
    duskStepOutZFirst: true,
    facing: 'north',
    cries: ['Đào chín Lũng Tây và rượu hoa quế Trung Châu!', 'Hoa quả kinh thành tươi ngon giá phải chăng!'],
    cryIntervalSec: 22,
    cryPhaseSec: 14.5,
  },
]

// Compact Thuy Van Tran layout removes wandering pedestrians so only grounded stall vendors populate the town square and market row.
export const GIA_HUNG_PEDESTRIAN_ROUTES: readonly TownPedestrianRouteSpec[] = []
