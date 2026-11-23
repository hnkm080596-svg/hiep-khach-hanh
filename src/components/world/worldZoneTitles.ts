// Shared 11-zone display-title lookup table mapping canonical ZoneId slugs to i18n keys.

export const WORLD_ZONE_TITLE_KEYS: Readonly<Record<string, string>> = {
  zone_starter_courtyard: 'world.starterCourtyard',
  town_gia_hung: 'world.giaHungTown',
  road_so_cap_giang_nam: 'world.roadSoCap',
  sect_tung_son_thieu_lam: 'world.thieuLamTu',
  sect_vo_dang: 'world.voDangSect',
  sect_cai_bang: 'world.caiBangSect',
  town_lac_duong: 'world.lacDuongTown',
  road_hiem_dia_tay_nam: 'world.roadHiemDia',
  sect_dao_hoa_dao: 'world.daoHoaSect',
  town_hac_thuy: 'world.hacThuyTown',
  sect_ngu_doc: 'world.nguDocSect',
}

export function resolveZoneTitleKey(zoneId: string): string | undefined {
  return WORLD_ZONE_TITLE_KEYS[zoneId]
}
