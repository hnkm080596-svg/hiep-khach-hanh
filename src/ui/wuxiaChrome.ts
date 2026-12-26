// Wuxia UI nine-slice chrome registry and skin CSS variable installer (Owner 19).
// Reads clean Wuxia art paths under /assets/ui/wuxia-ui/ with zero legacy strings.

import { getDungeonInstanceBaseMinimapZoneId } from '@/core/world/dungeonInstanceZones'
import rawManifest from './wuxia-chrome.json'
import hudV3RawManifest from './hud-v3-manifest.json'
import { WUXIA_UI_TOKENS } from './wuxiaTokens'

export type WuxiaChromeStatus = 'pending' | 'ready'
export type WuxiaChromeCenterMode = 'transparent' | 'fill' | 'stretch'

export interface WuxiaChromeAsset {
  readonly id: string
  readonly role: string
  readonly status: WuxiaChromeStatus
  readonly url1x: string
  readonly url2x: string
  readonly sourceWidth: number
  readonly sourceHeight: number
  readonly slices: {
    readonly left: number
    readonly right: number
    readonly top: number
    readonly bottom: number
  }
  readonly center: WuxiaChromeCenterMode
  readonly edgeMode: 'stretch' | 'tile'
  readonly tintable: boolean
  readonly minimumWidth: number
  readonly minimumHeight: number
}

interface RawChromeAsset extends Omit<WuxiaChromeAsset, 'status' | 'center' | 'edgeMode'> {
  readonly status: string
  readonly center: string
  readonly edgeMode: string
}

const SKIN_ART: Readonly<Record<string, string>> = {
  'navigation-rail': '/assets/ui/wuxia-ui/runtime/navigation-rail.png',
  'section-header': '/assets/ui/wuxia-ui/runtime/section-header.png',
  'power-ribbon': '/assets/ui/wuxia-ui/runtime/power-ribbon.png',
  'slot-frame': '/assets/ui/wuxia-ui/runtime/slot-frame.png',
  'orb-frame': '/assets/ui/wuxia-ui/runtime/orb-frame.png',
  'title-plaque': '/assets/ui/wuxia-ui/runtime/title-plaque.png',
  'paper-panel': '/assets/ui/wuxia-ui/runtime/paper-panel.png',
  'button-primary': '/assets/ui/wuxia-ui/runtime/button-primary.png',
  'building-plaque': '/assets/ui/wuxia-ui/runtime/building-plaque.png',
  'resource-pill-1x': '/assets/ui/wuxia-ui/runtime/resource-pill@1x.png',
  'identity-plate-1x': '/assets/ui/wuxia-ui/runtime/identity-plate@1x.png',
  'paper-surface': '/assets/ui/wuxia-ui/runtime/paper-surface.png',
  'panel-frame-v2': '/assets/ui/wuxia-ui/runtime/panel-frame-v2.png',
  'world-vista': '/assets/ui/wuxia-ui/source/world-vista.png',
  'world-vista-warm': '/assets/ui/wuxia-ui/source/world-vista-warm-v1.png',
  'warm-landscape-header': '/assets/ui/wuxia-ui/source/warm-landscape-header-v1.png',
  'warm-branch-corner': '/assets/ui/wuxia-ui/source/warm-branch-corner-v1.png',
  'shared-paper-page': '/assets/ui/wuxia-ui/source/shared-paper-page-v1.png',
  'shared-title-cloud': '/assets/ui/wuxia-ui/source/shared-title-cloud-v1.png',
  'vohoc-stage-bg': '/assets/ui/wuxia-ui/backdrops/vohoc-stage-bg.png',
  'tamphap-vanhanh-bg': '/assets/ui/wuxia-ui/backdrops/tamphap-vanhanh-bg.png',
  'tamphap-tree-bg': '/assets/ui/wuxia-ui/backdrops/tamphap-tree-bg.png',
  'jianghu-world-map': '/assets/ui/wuxia-ui/maps/jianghu-world-map.webp',
}

export type WuxiaBackdropId = 'vohoc-stage-bg' | 'tamphap-vanhanh-bg' | 'tamphap-tree-bg' | 'jianghu-world-map'

const WUXIA_BACKDROPS: Readonly<Record<WuxiaBackdropId, string>> = Object.freeze({
  'vohoc-stage-bg': '/assets/ui/wuxia-ui/backdrops/vohoc-stage-bg.png',
  'tamphap-vanhanh-bg': '/assets/ui/wuxia-ui/backdrops/tamphap-vanhanh-bg.png',
  'tamphap-tree-bg': '/assets/ui/wuxia-ui/backdrops/tamphap-tree-bg.png',
  'jianghu-world-map': '/assets/ui/wuxia-ui/maps/jianghu-world-map.webp',
})

export function wuxiaBackdropUrl(id: WuxiaBackdropId): string {
  return WUXIA_BACKDROPS[id]
}

const CONTROL_VARS: Readonly<Record<string, string>> = {
  '--pc-slot-art': "url('/assets/ui/wuxia-ui/controls/item-slot-v1.png')",
  '--pc-primary-button': "url('/assets/ui/wuxia-ui/controls/btn9-primary.svg')",
  '--pc-secondary-button': "url('/assets/ui/wuxia-ui/controls/btn9-secondary.svg')",
  '--pc-danger-button': "url('/assets/ui/wuxia-ui/controls/btn9-danger.svg')",
  '--pc-pressed-button': "url('/assets/ui/wuxia-ui/controls/btn9-pressed.svg')",
  '--pc-slider-track': "url('/assets/ui/wuxia-ui/controls/slider-track-clean.svg')",
  '--pc-slider-fill': "url('/assets/ui/wuxia-ui/controls/slider-fill-clean.svg')",
  '--pc-inspector-art': "url('/assets/ui/wuxia-ui/controls/inspector-v1.png')",
}

const chromeEntries: WuxiaChromeAsset[] = (rawManifest.assets as RawChromeAsset[]).map((a) => ({
  ...a,
  status: a.status as WuxiaChromeStatus,
  center: a.center as WuxiaChromeCenterMode,
  edgeMode: a.edgeMode as 'stretch' | 'tile',
}))

export const WUXIA_CHROME: Readonly<Record<string, WuxiaChromeAsset>> = Object.freeze(
  Object.fromEntries(chromeEntries.map((a) => [a.id, Object.freeze(a)])),
)

export function chromeSlice(id: string): {
  readonly url1x: string
  readonly url2x: string
  readonly slices: WuxiaChromeAsset['slices']
} | null {
  const entry = WUXIA_CHROME[id]
  if (!entry || entry.status !== 'ready') return null
  return { url1x: entry.url1x, url2x: entry.url2x, slices: entry.slices }
}

export type WuxiaDockIconState = 'normal' | 'hover' | 'active' | 'pressed' | 'locked'

export function wuxiaIconUrl(name: string): string {
  return `/assets/ui/wuxia-ui/icons/${name}.png`
}

export function wuxiaDockIconUrl(name: string, state: WuxiaDockIconState = 'normal'): string {
  return `/assets/ui/wuxia-ui/controls/dock-v1/icon-${name}-${state}.png`
}

export function wuxiaDockIconStateVars(name: string): Record<string, string> {
  return {
    '--dock-icon-normal': `url("${wuxiaDockIconUrl(name, 'normal')}")`,
    '--dock-icon-hover': `url("${wuxiaDockIconUrl(name, 'hover')}")`,
    '--dock-icon-active': `url("${wuxiaDockIconUrl(name, 'active')}")`,
    '--dock-icon-pressed': `url("${wuxiaDockIconUrl(name, 'pressed')}")`,
    '--dock-icon-locked': `url("${wuxiaDockIconUrl(name, 'locked')}")`,
  }
}

const WUXIA_BESPOKE_ICON_VERSION = '2'

export function wuxiaSkillIconUrl(fileName: string): string {
  const suffix = fileName.startsWith('skill_') ? `?v=${WUXIA_BESPOKE_ICON_VERSION}` : ''
  return `/assets/ui/wuxia-skills/${fileName}.png${suffix}`
}

export function wuxiaPassiveIconUrl(passiveId: string): string {
  return `/assets/ui/wuxia-ui/icons/passives/${passiveId}.png?v=${WUXIA_BESPOKE_ICON_VERSION}`
}

export function wuxiaTalentNodeIconUrl(nodeKey: string): string {
  return `/assets/ui/wuxia-ui/icons/nodes/${nodeKey}.png?v=${WUXIA_BESPOKE_ICON_VERSION}`
}

export const CANONICAL_BESPOKE_SKILL_IDS: ReadonlySet<string> = new Set([
  'skill_basic_quyen_phap',
  'skill_basic_dao_phap',
  'skill_basic_am_khi',
  'skill_basic_con_phap',
  'skill_basic_tieu_phap',
  'skill_basic_kiem_phap',
  'tl_phuc_ma_dao',
  'tl_thien_truc_tuyet_dao',
  'tl_tam_gioi_quy_thien',
  'la_han_phuc_ho_quyen',
  'dai_luc_kim_cang_chuong',
  'thieu_lam_ban_nhuoc_chuong',
  'vi_da_tao_duong',
  'phong_ma_toan_truong',
  'thieu_lam_phuc_ma_thap_bat_con',
  'tl_nhat_vi_do_giang',
  'than_mon_thap_tam_kiem',
  'vd_chan_vo_that_tiet_kiem',
  'vo_dang_thai_cuc_kiem',
  'vo_dang_mien_chuong',
  'vd_bat_quai_du_than_chuong',
  'vo_dang_thai_cuc_quyen',
  'vd_huyen_hu_diem_huyet',
  'vd_ngan_cau_thiet_hoach',
  'vo_dang_y_thien_do_long_cong',
  'the_van_dap_khong',
  'skill_gh_ngu_phong_kiem_quyet',
  'skill_gh_cuong_phong_dao_phap',
  'skill_gh_huyen_am_tieu_phap',
  'skill_gh_truy_hon_doc_tieu',
  'skill_gh_man_thien_hoa_vu',
  'skill_gh_bao_vu_le_hoa_cham',
  'skill_gh_that_luat_doan_hon_tieu',
  'skill_gh_bich_hai_trieu_sinh_khuc',
  'skill_gh_kim_nhan_cong',
  'skill_gh_lang_ba_vi_bo',
])

export const CANONICAL_BESPOKE_PASSIVE_IDS: ReadonlySet<string> = new Set([
  'psv_co_ban',
  'psv_boi_nguyen',
  'passive_tl_thien_tam_khi_lieu',
  'passive_tl_la_han_dinh_than',
  'passive_tl_hoanh_luyen_kim_chung',
  'passive_tl_kim_cang_no_muc',
  'passive_tl_thanh_phong_phat_son',
  'passive_tl_lang_gia_cuu_duong',
  'passive_tl_dich_can_tay_tuy',
  'passive_tl_ban_nhuoc_pha_chuong',
  'passive_tl_tay_tuy_bat_hoai',
  'passive_vd_noi_dan_dieu_tuc',
  'passive_vd_thanh_hu_linh_bo',
  'passive_vd_mien_ly_tang_cham',
  'passive_vd_so_duong_ho_khi',
  'passive_vd_thai_cuc_suc_the',
  'passive_vd_tinh_cong_hu_thuc',
  'passive_vd_thuan_duong_chan_khi',
  'passive_vd_tu_tieu_tien_xa',
  'passive_vd_hau_ky_vo_cuc',
  'passive_gh_thap_bo_nhat_sat',
  'passive_gh_ngo_cau_suong_tuyet',
  'passive_gh_bach_thu_thai_huyen',
  'passive_gh_bac_minh_hap_khi',
  'passive_gh_di_than_quy_hai',
  'passive_gh_bac_minh_bach_xuyen',
  'passive_gh_van_doc_thuc_cot',
  'passive_gh_bach_doc_bat_xam',
  'passive_gh_huyen_bang_han_khi',
  'passive_gh_huyen_am_nhiep_khi',
  'passive_gh_thien_nhan_lien_phong',
  'passive_gh_tat_phong_luu_anh',
  'passive_gh_than_chieu_ho_the',
  'passive_gh_quy_tuc_phuc_sinh',
])

export function resolveBespokeSkillIconName(skillId: string | null | undefined): string | null {
  return skillId && CANONICAL_BESPOKE_SKILL_IDS.has(skillId) ? `skill_${skillId}` : null
}

const WEAPON_MASTERY_ICON_KEYS = ['quyen', 'kiem', 'dao', 'con', 'amkhi', 'amluat'] as const

function findWeaponMasteryNodeKey(
  flatStats?: Readonly<Record<string, number | undefined>>,
  pctStats?: Readonly<Record<string, number | undefined>>,
): string | null {
  for (const wp of WEAPON_MASTERY_ICON_KEYS) {
    if ((flatStats?.[wp] ?? 0) > 0 || (pctStats?.[wp] ?? 0) > 0) return `node_mastery_${wp}`
  }
  return null
}

function hasBodyVitalStats(
  flatStats?: Readonly<Record<string, number | undefined>>,
  pctStats?: Readonly<Record<string, number | undefined>>,
): boolean {
  return (
    (flatStats?.genGu ?? 0) > 0 ||
    (flatStats?.tiLi ?? 0) > 0 ||
    (flatStats?.maxHp ?? 0) > 0 ||
    (pctStats?.maxHp ?? 0) > 0 ||
    (pctStats?.maxHpPct ?? 0) > 0
  )
}

const PIANXIANG_NODE_PAIR_BY_ID: Readonly<Record<string, readonly [string, string]>> = {
  gang: ['node_px_gang_body', 'node_px_gang_qi'],
  rou: ['node_px_rou_flow', 'node_px_rou_dan'],
  yang: ['node_px_yang_flame', 'node_px_yang_spirit'],
  yin: ['node_px_yin_moon', 'node_px_yin_tide'],
  du: ['node_px_du_venom', 'node_px_du_miasma'],
}

function resolveDominantPianxiang(bonus?: Readonly<Record<string, number | undefined>>): string | null {
  if (!bonus) return null
  let bestKey: string | null = null
  let bestVal = 0
  for (const [k, v] of Object.entries(bonus)) {
    if (typeof v === 'number' && v > bestVal) {
      bestVal = v
      bestKey = k
    }
  }
  return bestKey
}

export function resolveTalentAttrNodeIconKey(input: {
  readonly flatStats?: Readonly<Record<string, number | undefined>>
  readonly pctStats?: Readonly<Record<string, number | undefined>>
  readonly pianXiangBonus?: Readonly<Record<string, number | undefined>>
}): string {
  const masteryKey = findWeaponMasteryNodeKey(input.flatStats, input.pctStats)
  if (masteryKey) return masteryKey
  if ((input.flatStats?.blockRating ?? 0) > 0 || (input.pctStats?.blockRating ?? 0) > 0) return 'node_guard_ward'
  if ((input.flatStats?.regenMpTurnPct ?? 0) > 0 || (input.pctStats?.regenMpTurnPct ?? 0) > 0) return 'node_mp_regen'

  const px = resolveDominantPianxiang(input.pianXiangBonus)
  const pxPair = px ? PIANXIANG_NODE_PAIR_BY_ID[px] : undefined
  if (pxPair) {
    const preferFirst =
      px === 'yin' || px === 'rou'
        ? (input.flatStats?.shenFa ?? 0) > 0 || (input.flatStats?.jingJue ?? 0) > 0
        : hasBodyVitalStats(input.flatStats, input.pctStats)
    return preferFirst ? pxPair[0] : pxPair[1]
  }
  return hasBodyVitalStats(input.flatStats, input.pctStats) ? 'node_vital_blood_bone' : 'node_inner_meridian_mind'
}

export function wuxiaControlUrl(name: string): string {
  return `/assets/ui/wuxia-ui/controls/${name}.png`
}

export function wuxiaControlSvgUrl(name: string): string {
  return `/assets/ui/wuxia-ui/controls/${name}.svg`
}

export function wuxiaDialogUrl(name: string): string {
  return `/assets/ui/wuxia-ui/dialog/${name}.png`
}

export function wuxiaRuntimeUrl(name: string): string {
  return `/assets/ui/wuxia-ui/runtime/${name}.png`
}

export function wuxiaSourceUrl(name: string): string {
  return `/assets/ui/wuxia-ui/source/${name}.png`
}

export function wuxiaBodyArtUrl(name: string): string {
  return `/assets/ui/wuxia-ui/body/${name}.png`
}

export function wuxiaRealmArtUrl(file: string): string {
  return `/assets/ui/wuxia-ui/realm/${file}`
}

export type WuxiaSealVisualState = 'dim' | 'normal' | 'active'
export type WuxiaSkillTagId = 'vo' | 'tuyet' | 'than' | 'tran' | 'phan' | 'van'
export type WuxiaLucCanStatKey = 'tiLi' | 'shenFa' | 'genGu' | 'neiLi' | 'zhiJue' | 'jingJue'

const WUXIA_SEAL_ASSET_VERSION = '5'

export const WUXIA_VO_HOC_SEAL = 'vo-hoc' as const
export const CAM_NGHE_SEAL_URL = `/assets/ui/wuxia-ui/icons/cam-nghe-seal.png?v=${WUXIA_SEAL_ASSET_VERSION}`

const LUC_CAN_SEAL_STEM: Readonly<Record<WuxiaLucCanStatKey, string>> = {
  tiLi: 'luccan-tili',
  shenFa: 'luccan-shenfa',
  genGu: 'luccan-gengu',
  neiLi: 'luccan-neili',
  zhiJue: 'luccan-zhijue',
  jingJue: 'luccan-jingjue',
}

export function wuxiaSealIconUrl(name: string): string {
  return `/assets/ui/wuxia-ui/icons/wuxia-seals/${name}.png?v=${WUXIA_SEAL_ASSET_VERSION}`
}

export function wuxiaSealStateIconUrl(name: string, state: WuxiaSealVisualState = 'normal'): string {
  const suffix = state === 'normal' ? '' : `-${state}`
  return `/assets/ui/wuxia-ui/icons/wuxia-seals/${name}${suffix}.png?v=${WUXIA_SEAL_ASSET_VERSION}`
}

export function wuxiaLucCanSealUrl(
  statKey: WuxiaLucCanStatKey,
  state: WuxiaSealVisualState = 'normal',
): string {
  return wuxiaSealStateIconUrl(LUC_CAN_SEAL_STEM[statKey], state)
}

export function wuxiaSkillTagUrl(tag: WuxiaSkillTagId): string {
  return `/assets/ui/wuxia-ui/icons/skill-tags/tag-${tag}.png?v=${WUXIA_SEAL_ASSET_VERSION}`
}

export const CANONICAL_XINFA_BOOK_SCROLL_IDS: ReadonlySet<string> = new Set([
  // 15 Heart Methods (Tam Phap Noi Cong)
  'co_ban_noi_cong',
  'thieu_lam_thien_tong_van_thu',
  'thieu_lam_kim_chung_trao',
  'thieu_lam_cuu_duong_cong',
  'thieu_lam_dich_can_kinh',
  'thieu_lam_tay_tuy_kinh',
  'vo_dang_noi_dan_tam_phap',
  'vo_dang_cuu_duong_cong',
  'vo_dang_thai_cuc_than_cong',
  'vo_dang_thuan_duong_vo_cuc',
  'vo_dang_tien_thien_thai_cuc_dien',
  'giang_ho_thai_huyen_than_cong',
  'giang_ho_bac_minh_than_cong',
  'giang_ho_van_doc_chan_kinh',
  'giang_ho_huyen_am_tam_phap',
  'giang_ho_thien_nhan_quyet',
  'giang_ho_than_chieu_cong',
  // 10 Thieu Lam Martial Skill Manuals (Bi Kip Vo Hoc)
  'bk_tl_phuc_ma_dao',
  'bk_tl_thien_truc_tuyet_dao',
  'bk_tl_tam_gioi_quy_thien',
  'bk_tl_la_han_quyen',
  'bk_tl_dai_luc_kim_cang_chuong',
  'bk_tl_ban_nhuoc_chuong',
  'bk_tl_vi_da_con',
  'bk_tl_phong_ma_truong',
  'bk_tl_phuc_ma_thap_bat_con',
  'bk_tl_nhat_vi_do_giang',
  // 10 Vo Dang Martial Skill Manuals (Bi Kip Vo Hoc)
  'bk_vd_than_mon_thap_tam_kiem',
  'bk_vd_chan_vo_that_tiet_kiem',
  'bk_vd_thai_cuc_kiem',
  'bk_vd_mien_chuong',
  'bk_vd_bat_quai_du_than_chuong',
  'bk_vd_thai_cuc_quyen',
  'bk_vd_huyen_hu_diem_huyet',
  'bk_vd_ngan_cau_thiet_hoach',
  'bk_vd_y_thien_do_long_cong',
  'bk_vd_the_van_tung',
  // 10 Giang Ho Martial Skill Manuals (Bi Kip Vo Hoc)
  'giang_ho_ngu_phong_kiem_quyet',
  'giang_ho_cuong_phong_dao_phap',
  'giang_ho_huyen_am_tieu_phap',
  'giang_ho_truy_hon_doc_tieu',
  'giang_ho_man_thien_hoa_vu',
  'giang_ho_bao_vu_le_hoa_cham',
  'giang_ho_that_luat_doan_hon_tieu',
  'giang_ho_bich_hai_trieu_sinh_khuc',
  'giang_ho_kim_nhan_cong',
  'giang_ho_lang_ba_vi_bo',
])

export function wuxiaXinfaBookUrl(
  pianxiang: 'yin' | 'rou' | 'yang' | 'gang' | 'du',
  scrollId?: string,
): string {
  if (scrollId && CANONICAL_XINFA_BOOK_SCROLL_IDS.has(scrollId)) {
    return `/assets/ui/wuxia-ui/xinfa/books/${scrollId}.png`
  }
  return `/assets/ui/wuxia-ui/xinfa/codex-${pianxiang}.png`
}

export const CANONICAL_MINIMAP_ZONE_IDS: ReadonlySet<string> = new Set([
  'zone_starter_courtyard',
  'town_gia_hung',
  'town_lac_duong',
  'town_hac_thuy',
  'road_so_cap_giang_nam',
  'foot_thieu_lam',
  'sect_tung_son_thieu_lam',
  'foot_vo_dang',
  'sect_vo_dang',
  'tieu_vien_gia_vien',
  'road_hiem_dia_tay_nam',
  'sect_cai_bang',
  'sect_dao_hoa_dao',
  'sect_ngu_doc',
  'vo_luong_son',
  'dong_phu_vo_luong_son',
  'dao_hiep_khach',
])

export function wuxiaZoneMinimapUrl(zoneId: string): string | null {
  if (CANONICAL_MINIMAP_ZONE_IDS.has(zoneId)) {
    return `/assets/ws3d/minimaps/${zoneId}.webp`
  }
  const dungeonBaseId = getDungeonInstanceBaseMinimapZoneId(zoneId)
  return dungeonBaseId && CANONICAL_MINIMAP_ZONE_IDS.has(dungeonBaseId)
    ? `/assets/ws3d/minimaps/${dungeonBaseId}.webp`
    : null
}

export function wuxiaWorldMapUrl(): string {
  return '/assets/ui/wuxia-ui/maps/jianghu-world-map.webp'
}

export type HudV3AssetId = keyof typeof hudV3RawManifest.assets

export const HUD_V3_MANIFEST = hudV3RawManifest

export function wuxiaHudV3Url(id: HudV3AssetId): string {
  return hudV3RawManifest.assets[id].url
}

export function installWuxiaUiAssets(root: HTMLElement | null | undefined): void {
  if (!root) return
  root.style.setProperty('--hk-font-display', WUXIA_UI_TOKENS.fontDisplay)
  root.style.setProperty('--hk-font-ui', WUXIA_UI_TOKENS.fontUi)
  for (const [varName, cssVal] of Object.entries(CONTROL_VARS)) {
    root.style.setProperty(varName, cssVal)
  }
  for (const [name, url] of Object.entries(SKIN_ART)) {
    root.style.setProperty(`--wx-art-${name}`, `url(${JSON.stringify(url)})`)
  }
}
