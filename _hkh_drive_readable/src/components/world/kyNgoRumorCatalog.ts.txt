// Semi-cryptic rumor catalog mapping all 19 Wave 6A Ky Ngo steps and 11 M5 encounters
// to atmospheric motif keys and vague regional landmark keys (zero spoilers, zero digits).

import { resolveZoneTitleKey } from './worldZoneTitles'

export interface KyNgoRumorEntry {
  readonly motifKey: string
  readonly areaKeyByZone: Readonly<Record<string, string>>
  readonly defaultAreaKey: string
}

const DEFAULT_FALLBACK_MOTIF_KEY = 'kyNgo.rumorMotifs.fallback'
const DEFAULT_FALLBACK_AREA_KEY = 'kyNgo.rumorAreas.quietCorner'

export const KY_NGO_RUMOR_CATALOG: Readonly<Record<string, KyNgoRumorEntry>> = {
  kn_01: {
    motifKey: 'kyNgo.rumorMotifs.kn_01',
    areaKeyByZone: {
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyRoadside',
  },
  kn_02: {
    motifKey: 'kyNgo.rumorMotifs.kn_02',
    areaKeyByZone: {
      town_lac_duong: 'kyNgo.rumorAreas.shelteredAlley',
      town_gia_hung: 'kyNgo.rumorAreas.shelteredStalls',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.shelteredAlley',
  },
  kn_03: {
    motifKey: 'kyNgo.rumorMotifs.kn_03',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
      zone_starter_courtyard: 'kyNgo.rumorAreas.quietStreamBank',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietWaterfront',
  },
  kn_04a: {
    motifKey: 'kyNgo.rumorMotifs.kn_04a',
    areaKeyByZone: {
      town_hac_thuy: 'kyNgo.rumorAreas.shelteredAlley',
      town_lac_duong: 'kyNgo.rumorAreas.shelteredAlley',
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.shelteredAlley',
  },
  kn_04b: {
    motifKey: 'kyNgo.rumorMotifs.kn_04b',
    areaKeyByZone: {
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.mistyRoadside',
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyRoadside',
  },
  kn_05a: {
    motifKey: 'kyNgo.rumorMotifs.kn_05a',
    areaKeyByZone: {
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
      town_lac_duong: 'kyNgo.rumorAreas.outerGateShadow',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyRoadside',
  },
  kn_05b: {
    motifKey: 'kyNgo.rumorMotifs.kn_05b',
    areaKeyByZone: {
      town_lac_duong: 'kyNgo.rumorAreas.oldForgeQuarter',
      town_gia_hung: 'kyNgo.rumorAreas.oldForgeQuarter',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.oldForgeQuarter',
  },
  kn_06a: {
    motifKey: 'kyNgo.rumorMotifs.kn_06a',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietWaterfront',
  },
  kn_06b: {
    motifKey: 'kyNgo.rumorMotifs.kn_06b',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
      tieu_vien_gia_vien: 'kyNgo.rumorAreas.quietShore',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietWaterfront',
  },
  kn_07a: {
    motifKey: 'kyNgo.rumorMotifs.kn_07a',
    areaKeyByZone: {
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.mistyRoadside',
      vo_luong_son: 'kyNgo.rumorAreas.mistyLakeside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyRoadside',
  },
  kn_07b: {
    motifKey: 'kyNgo.rumorMotifs.kn_07b',
    areaKeyByZone: {
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.northRidge',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.northRidge',
  },
  kn_07c: {
    motifKey: 'kyNgo.rumorMotifs.kn_07c',
    areaKeyByZone: {
      dong_phu_vo_luong_son: 'kyNgo.rumorAreas.deepSanctuary',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.deepSanctuary',
  },
  kn_08a: {
    motifKey: 'kyNgo.rumorMotifs.kn_08a',
    areaKeyByZone: {
      vo_luong_son: 'kyNgo.rumorAreas.mistyLakeside',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.northRidge',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyLakeside',
  },
  kn_08b: {
    motifKey: 'kyNgo.rumorMotifs.kn_08b',
    areaKeyByZone: {
      vo_luong_son: 'kyNgo.rumorAreas.mistyLakeside',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyLakeside',
  },
  kn_08c: {
    motifKey: 'kyNgo.rumorMotifs.kn_08c',
    areaKeyByZone: {
      dong_phu_vo_luong_son: 'kyNgo.rumorAreas.northStoneChamber',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.northStoneChamber',
  },
  kn_09a: {
    motifKey: 'kyNgo.rumorMotifs.kn_09a',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.shelteredAlley',
      town_lac_duong: 'kyNgo.rumorAreas.shelteredAlley',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.shelteredAlley',
  },
  kn_09b: {
    motifKey: 'kyNgo.rumorMotifs.kn_09b',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
      town_lac_duong: 'kyNgo.rumorAreas.shelteredAlley',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietWaterfront',
  },
  kn_09c: {
    motifKey: 'kyNgo.rumorMotifs.kn_09c',
    areaKeyByZone: {
      dao_hiep_khach: 'kyNgo.rumorAreas.northRidge',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.northRidge',
  },
  kn_09d: {
    motifKey: 'kyNgo.rumorMotifs.kn_09d',
    areaKeyByZone: {
      dao_hiep_khach: 'kyNgo.rumorAreas.northRidge',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.northRidge',
  },
  'RQ-COM-01': {
    motifKey: 'kyNgo.rumorMotifs.RQ-COM-01',
    areaKeyByZone: {
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.shelteredAlley',
  },
  'RQ-COM-02': {
    motifKey: 'kyNgo.rumorMotifs.RQ-COM-02',
    areaKeyByZone: {
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mistyRoadside',
  },
  'RQ-COM-03': {
    motifKey: 'kyNgo.rumorMotifs.RQ-COM-03',
    areaKeyByZone: {
      foot_thieu_lam: 'kyNgo.rumorAreas.rockySlope',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.rockySlope',
  },
  'RQ-COM-04': {
    motifKey: 'kyNgo.rumorMotifs.RQ-COM-04',
    areaKeyByZone: {
      sect_tung_son_thieu_lam: 'kyNgo.rumorAreas.quietCourtyard',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietCourtyard',
  },
  'RQ-COM-05': {
    motifKey: 'kyNgo.rumorMotifs.RQ-COM-05',
    areaKeyByZone: {
      zone_starter_courtyard: 'kyNgo.rumorAreas.quietStreamBank',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietStreamBank',
  },
  'RQ-LEG-01': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-01',
    areaKeyByZone: {
      sect_vo_dang: 'kyNgo.rumorAreas.northRidge',
      sect_tung_son_thieu_lam: 'kyNgo.rumorAreas.quietCourtyard',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.windSweptCliff',
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
      town_lac_duong: 'kyNgo.rumorAreas.outerGateShadow',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.windSweptCliff',
  },
  'RQ-LEG-02': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-02',
    areaKeyByZone: {
      sect_vo_dang: 'kyNgo.rumorAreas.quietCourtyard',
      zone_starter_courtyard: 'kyNgo.rumorAreas.quietClearing',
      town_gia_hung: 'kyNgo.rumorAreas.quietWaterfront',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.quietClearing',
  },
  'RQ-LEG-03': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-03',
    areaKeyByZone: {
      sect_vo_dang: 'kyNgo.rumorAreas.northRidge',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.windSweptOverlook',
      road_so_cap_giang_nam: 'kyNgo.rumorAreas.mistyRoadside',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.northRidge',
  },
  'RQ-LEG-04': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-04',
    areaKeyByZone: {
      town_lac_duong: 'kyNgo.rumorAreas.oldForgeQuarter',
      town_gia_hung: 'kyNgo.rumorAreas.oldForgeQuarter',
      zone_starter_courtyard: 'kyNgo.rumorAreas.quietClearing',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.oldForgeQuarter',
  },
  'RQ-LEG-05': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-05',
    areaKeyByZone: {
      sect_tung_son_thieu_lam: 'kyNgo.rumorAreas.quietCourtyard',
      sect_vo_dang: 'kyNgo.rumorAreas.windSweptOverlook',
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.windSweptOverlook',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.windSweptOverlook',
  },
  'RQ-LEG-06': {
    motifKey: 'kyNgo.rumorMotifs.RQ-LEG-06',
    areaKeyByZone: {
      road_hiem_dia_tay_nam: 'kyNgo.rumorAreas.mossyCrevice',
      vo_luong_son: 'kyNgo.rumorAreas.mistyLakeside',
      town_hac_thuy: 'kyNgo.rumorAreas.outerGateShadow',
    },
    defaultAreaKey: 'kyNgo.rumorAreas.mossyCrevice',
  },
}

const FALLBACK_MOTIF_VI: Readonly<Record<string, string>> = {
  'kyNgo.rumorMotifs.kn_01': 'một lão nhân sắc mặt xanh xám gục bên làn khói lạ',
  'kyNgo.rumorMotifs.kn_02': 'bóng người bí ẩn bày ba chiếc hộp gỗ tối màu bên lề phố',
  'kyNgo.rumorMotifs.kn_03': 'một vị hắc y nhân kỳ lạ ngồi lặng bên cổ cầm giữa đêm sương',
  'kyNgo.rumorMotifs.kn_04a': 'một lão nhân áo rách mang xiềng cũ ngồi co ro trên chiếu rơm',
  'kyNgo.rumorMotifs.kn_04b': 'ánh lửa trại lập lòe cùng bóng vài hắc y nhân vây ép một lão nhân',
  'kyNgo.rumorMotifs.kn_05a': 'tiếng hô hoán đuổi theo một chiếc rương gỗ bọc đồng giữa đường',
  'kyNgo.rumorMotifs.kn_05b': 'một vị lão thợ kỳ lạ gõ nhịp búa thanh mảnh bên bàn rèn nhỏ',
  'kyNgo.rumorMotifs.kn_06a': 'một thanh y nhân ngồi trầm ngâm trước bàn cờ đá trắng đen',
  'kyNgo.rumorMotifs.kn_06b': 'ánh đèn lồng xanh dịu cùng bóng người áo thanh đứng lặng nghe sóng',
  'kyNgo.rumorMotifs.kn_07a': 'một tấm bia đá khắc nét cổ mờ hiện giữa làn sương mỏng',
  'kyNgo.rumorMotifs.kn_07b': 'bóng hạc trắng lượn quanh ấn ngọc thanh bích bên vách đá dựng',
  'kyNgo.rumorMotifs.kn_07c': 'làn hương trầm thanh khiết tỏa quanh tấm bồ đoàn trước pho tượng cổ',
  'kyNgo.rumorMotifs.kn_08a': 'phiến bia mặc ngọc phủ rêu xanh lặng lẽ tỏa hơi sương bạc',
  'kyNgo.rumorMotifs.kn_08b': 'một ẩn giả trọng thương tựa bên khối đá nứt loé tia hàn quang tím',
  'kyNgo.rumorMotifs.kn_08c': 'những cột đá cổ xoay vòng luồng khí lạnh quanh chiếc bệ ngọc tối',
  'kyNgo.rumorMotifs.kn_09a': 'một lão ăn mày gầy guộc ôm bụng ngồi lặng bên chiếc bát đất sứt',
  'kyNgo.rumorMotifs.kn_09b': 'hai người áo sẫm bí ẩn trông coi chiếc vạc đồng bốc hương thảo dược lạ',
  'kyNgo.rumorMotifs.kn_09c': 'những vết đục lấp lánh ánh vàng trên vách đá dựng giữa gió biển',
  'kyNgo.rumorMotifs.kn_09d': 'luồng khí kim mặc tụ thành bóng kiếm mờ ảo trước mặt vách đá cổ',
  'kyNgo.rumorMotifs.RQ-COM-01': 'một lão khách say khướt ôm bầu rượu cũ tựa bên ánh đèn đêm',
  'kyNgo.rumorMotifs.RQ-COM-02': 'chiếc xe gỗ gãy trục nằm nghiêng cùng vài kiện hàng bên lề đá',
  'kyNgo.rumorMotifs.RQ-COM-03': 'vệt đá ánh kim mới lộ ra sau cơn mưa giữa khe núi',
  'kyNgo.rumorMotifs.RQ-COM-04': 'một vị hành giả áo nâu dừng bước lặng lẽ dưới mái hiên cổ',
  'kyNgo.rumorMotifs.RQ-COM-05': 'cụm thảo dược tỏa hương thanh mát mọc chen bên bờ đá ẩm',
  'kyNgo.rumorMotifs.RQ-LEG-01': 'vết kiếm cổ sâu hoắm hằn trên vách đá rêu phong tỏa hàn khí',
  'kyNgo.rumorMotifs.RQ-LEG-02': 'luồng khí trắng đen xoắn nhẹ trên phiến đá phẳng giữa trời quang',
  'kyNgo.rumorMotifs.RQ-LEG-03': 'bóng người áo hạc đứng lặng nhìn mây trôi bên đỉnh dốc vắng',
  'kyNgo.rumorMotifs.RQ-LEG-04': 'tàn tích lò gạch phủ tro lạnh hé lộ khe hở ánh kim bên dưới',
  'kyNgo.rumorMotifs.RQ-LEG-05': 'hai chiếc bồ đoàn đối diện nhau bên tách trà còn vương hơi ấm',
  'kyNgo.rumorMotifs.RQ-LEG-06': 'một mảnh ngọc bích cổ khảm chữ mờ ánh lên dưới khe đá rêu',
  [DEFAULT_FALLBACK_MOTIF_KEY]: 'một bóng người kỳ lạ mang theo vật lạ thoáng qua rồi biến mất',
}

const FALLBACK_AREA_VI: Readonly<Record<string, string>> = {
  'kyNgo.rumorAreas.mistyRoadside': 'vệ đường mòn nhiều sương',
  'kyNgo.rumorAreas.shelteredAlley': 'nơi góc phố khuất gió',
  'kyNgo.rumorAreas.shelteredStalls': 'dãy sạp vắng khuất gió',
  'kyNgo.rumorAreas.quietWaterfront': 'quanh bến nước vắng',
  'kyNgo.rumorAreas.quietStreamBank': 'bên bờ suối vắng',
  'kyNgo.rumorAreas.outerGateShadow': 'gần cổng thành khuất bóng',
  'kyNgo.rumorAreas.oldForgeQuarter': 'gần phường lò cũ',
  'kyNgo.rumorAreas.quietShore': 'bên bờ biển vắng',
  'kyNgo.rumorAreas.mistyLakeside': 'quanh bờ hồ sương phủ',
  'kyNgo.rumorAreas.northRidge': 'sườn núi phía bắc',
  'kyNgo.rumorAreas.deepSanctuary': 'nơi thạch thất sâu kín',
  'kyNgo.rumorAreas.northStoneChamber': 'gian thạch thất phía bắc',
  'kyNgo.rumorAreas.rockySlope': 'sườn núi nhiều đá',
  'kyNgo.rumorAreas.quietCourtyard': 'trước khoảng sân vắng',
  'kyNgo.rumorAreas.windSweptCliff': 'nơi vách đá khuất gió',
  'kyNgo.rumorAreas.quietClearing': 'nơi khoảng đất vắng',
  'kyNgo.rumorAreas.windSweptOverlook': 'trên mô đá cao thoáng gió',
  'kyNgo.rumorAreas.mossyCrevice': 'nơi khe đá rêu phong',
  [DEFAULT_FALLBACK_AREA_KEY]: 'một góc khuất vắng vẻ',
}

export function formatCrypticKyNgoRumor(input: {
  readonly id: string
  readonly zoneId: string
  readonly translate: (key: string, params?: Record<string, string | number>) => string
  readonly hasKey: (key: string) => boolean
}): string {
  const normalizedZoneId = input.zoneId === 'du_tien_dao' ? 'tieu_vien_gia_vien' : input.zoneId
  const entry = KY_NGO_RUMOR_CATALOG[input.id]
  const motifKey = entry?.motifKey ?? DEFAULT_FALLBACK_MOTIF_KEY
  const areaKey = entry
    ? (entry.areaKeyByZone[normalizedZoneId] ?? entry.defaultAreaKey)
    : DEFAULT_FALLBACK_AREA_KEY

  const motif = input.hasKey(motifKey)
    ? input.translate(motifKey)
    : (FALLBACK_MOTIF_VI[motifKey] ?? FALLBACK_MOTIF_VI[DEFAULT_FALLBACK_MOTIF_KEY]!)
  const area = input.hasKey(areaKey)
    ? input.translate(areaKey)
    : (FALLBACK_AREA_VI[areaKey] ?? FALLBACK_AREA_VI[DEFAULT_FALLBACK_AREA_KEY]!)

  const zoneKey = resolveZoneTitleKey(normalizedZoneId)
  const zone = zoneKey && input.hasKey(zoneKey) ? input.translate(zoneKey) : input.zoneId

  if (input.hasKey('kyNgo.ui.crypticRumorTemplate')) {
    return input.translate('kyNgo.ui.crypticRumorTemplate', { motif, area, zone })
  }
  return `Nghe đồn có người thấy ${motif} tại ${area} ở ${zone}.`
}
