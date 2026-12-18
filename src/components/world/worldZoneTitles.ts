// Shared 17-zone display-title lookup table mapping canonical ZoneId slugs to i18n keys.
import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'

export const WORLD_ZONE_TITLE_KEYS: Readonly<Record<string, string>> = {
  tieu_vien_gia_vien: 'world.duTienDao',
  zone_starter_courtyard: 'world.starterCourtyard',
  town_gia_hung: 'world.giaHungTown',
  road_so_cap_giang_nam: 'world.roadSoCap',
  foot_thieu_lam: 'world.footThieuLam',
  sect_tung_son_thieu_lam: 'world.thieuLamTu',
  foot_vo_dang: 'world.footVoDang',
  sect_vo_dang: 'world.voDangSect',
  sect_cai_bang: 'world.caiBangSect',
  town_lac_duong: 'world.lacDuongTown',
  road_hiem_dia_tay_nam: 'world.roadHiemDia',
  sect_dao_hoa_dao: 'world.daoHoaSect',
  town_hac_thuy: 'world.hacThuyTown',
  sect_ngu_doc: 'world.nguDocSect',
  vo_luong_son: 'world.voLuongSon',
  dong_phu_vo_luong_son: 'world.dongPhuVoLuongSon',
  dao_hiep_khach: 'world.daoHiepKhach',
}

export function resolveZoneTitleKey(zoneId: string): string | undefined {
  return WORLD_ZONE_TITLE_KEYS[zoneId] ?? (isDungeonInstanceZoneId(zoneId) ? `dungeons.${zoneId}.name` : undefined)
}
