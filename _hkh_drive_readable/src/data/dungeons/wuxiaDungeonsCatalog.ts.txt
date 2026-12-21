// Pure data catalog for 7 Cao Vo 2.5D Dungeons (0 daily cap, 0 sweep, 0 completed gear drops),
// 6 JX1 Elite Aura affixes, 5 Golden World Bosses (Pianxiang-aligned), and realm resolution helper.

import {
  dungeonDefSchema,
  goldenWorldBossDefSchema,
  jx1AuraDefSchema,
  type DungeonDef,
  type GoldenWorldBossDef,
  type Jx1AuraAffixId,
  type Jx1AuraDef,
} from '../../core/contracts/dungeonReward'
import { REALM_IDS, type RealmId } from '../../core/foundation/realm'

export function resolveRealmIdFromZoneTier(zoneTierIndex: number): RealmId {
  const idx = Math.max(0, Math.min(REALM_IDS.length - 1, Math.trunc(zoneTierIndex)))
  return REALM_IDS[idx] ?? 'postnatal'
}

export const WUXIA_DUNGEONS_CATALOG: readonly DungeonDef[] = [
  {
    dungeonId: 'dungeon_tang_kinh_cac',
    nameKey: 'dungeons.dungeon_tang_kinh_cac.name',
    descriptionKey: 'dungeons.dungeon_tang_kinh_cac.desc',
    minRealmId: 'postnatal',
    zoneTierIndex: 0,
    baseStaminaCost: 40,
    isWeeklyRanked: false,
    allowCoop: false,
    rewards: {
      silver: 60,
      combatExp: 180,
      outfitTokens: 0,
      materials: { tinh_luyen_thiet: 3, phuc_linh: 3 },
    },
    rareDrops: [
      { materialId: 'bp_mw_lan_bi_trien_thu', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_tinh_tam_quan_mao', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'han_thiet', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_huyet_tri_luyen_cot',
    nameKey: 'dungeons.dungeon_huyet_tri_luyen_cot.name',
    descriptionKey: 'dungeons.dungeon_huyet_tri_luyen_cot.desc',
    minRealmId: 'postnatal',
    zoneTierIndex: 0,
    baseStaminaCost: 40,
    isWeeklyRanked: false,
    allowCoop: false,
    rewards: {
      silver: 55,
      combatExp: 120,
      outfitTokens: 0,
      materials: { doan_bao_thach: 3, phuc_linh: 3 },
    },
    rareDrops: [
      { materialId: 'bp_mw_lan_bi_trien_thu', chance: 0.25, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_nhan_linh_dao', chance: 0.25, minQty: 1, maxQty: 1 },
      { materialId: 'xich_viem_dong', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_co_lo_ren',
    nameKey: 'dungeons.dungeon_co_lo_ren.name',
    descriptionKey: 'dungeons.dungeon_co_lo_ren.desc',
    minRealmId: 'innate',
    zoneTierIndex: 1,
    baseStaminaCost: 60,
    isWeeklyRanked: false,
    allowCoop: true,
    rewards: {
      silver: 95,
      combatExp: 160,
      outfitTokens: 0,
      materials: { tinh_luyen_thiet: 5, doan_bao_thach: 2 },
    },
    rareDrops: [
      { materialId: 'bp_mw_thanh_suong_kiem', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_nhan_linh_dao', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'huyen_thiet_khoang', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_duoc_vuong_coc',
    nameKey: 'dungeons.dungeon_duoc_vuong_coc.name',
    descriptionKey: 'dungeons.dungeon_duoc_vuong_coc.desc',
    minRealmId: 'innate',
    zoneTierIndex: 1,
    baseStaminaCost: 60,
    isWeeklyRanked: false,
    allowCoop: true,
    rewards: {
      silver: 95,
      combatExp: 160,
      outfitTokens: 0,
      materials: { kim_ngan_hoa: 5, nhan_sam: 2 },
    },
    rareDrops: [
      { materialId: 'bp_mw_tat_phong_ngoa', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_khong_tuoc_tram', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'to_bang_tam', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'bich_lan_tinh', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_tu_bao_son_trang',
    nameKey: 'dungeons.dungeon_tu_bao_son_trang.name',
    descriptionKey: 'dungeons.dungeon_tu_bao_son_trang.desc',
    minRealmId: 'grandmaster',
    zoneTierIndex: 2,
    baseStaminaCost: 80,
    isWeeklyRanked: false,
    allowCoop: true,
    rewards: {
      silver: 180,
      combatExp: 220,
      outfitTokens: 0,
      materials: { doan_bao_thach: 4 },
    },
    rareDrops: [
      { materialId: 'bp_mw_huyen_thiet_con', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_luc_khoi_cam', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_o_kim_nhuyen_giap', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'van_thiet_sa', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_vo_lam_loi_dai_tuan',
    nameKey: 'dungeons.dungeon_vo_lam_loi_dai_tuan.name',
    descriptionKey: 'dungeons.dungeon_vo_lam_loi_dai_tuan.desc',
    minRealmId: 'grandmaster',
    zoneTierIndex: 2,
    baseStaminaCost: 100,
    isWeeklyRanked: true,
    allowCoop: true,
    rewards: {
      silver: 280,
      combatExp: 400,
      outfitTokens: 0,
      materials: { tinh_luyen_thiet: 8, hoa_vi_phoi: 2 },
    },
    rareDrops: [
      { materialId: 'bp_mw_luc_khoi_cam', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_huyen_ngoc_chi', chance: 0.3, minQty: 1, maxQty: 1 },
      { materialId: 'thanh_ngoc_tuy', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
  {
    dungeonId: 'dungeon_tu_tuong_dai_boss',
    nameKey: 'dungeons.dungeon_tu_tuong_dai_boss.name',
    descriptionKey: 'dungeons.dungeon_tu_tuong_dai_boss.desc',
    minRealmId: 'great_grandmaster',
    zoneTierIndex: 3,
    baseStaminaCost: 120,
    isWeeklyRanked: true,
    allowCoop: true,
    rewards: {
      silver: 400,
      combatExp: 560,
      outfitTokens: 0,
      materials: { linh_chi: 2, huyen_thiet_tinh: 4, lua_tuyet: 2 },
    },
    rareDrops: [
      { materialId: 'bp_mw_bang_tam_ngoc_boi', chance: 0.32, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_thien_cong_luyen_khi', chance: 0.28, minQty: 1, maxQty: 1 },
      { materialId: 'van_thiet_sa', chance: 0.4, minQty: 1, maxQty: 1 },
      { materialId: 'thanh_ngoc_tuy', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
].map((d) => dungeonDefSchema.parse(d))

export const WUXIA_DUNGEONS_BY_ID = new Map(WUXIA_DUNGEONS_CATALOG.map((d) => [d.dungeonId, d]))

export const JX1_AURAS_CATALOG: readonly Jx1AuraDef[] = [
  {
    auraId: 'phan_chan',
    nameKey: 'auras.phan_chan.name',
    descriptionKey: 'auras.phan_chan.desc',
    maxHpBonusPct: 0.1,
    speedBonusPct: 0,
    meleeReflectPct: 0.12,
    enrageBelowHpRatio: 0,
  },
  {
    auraId: 'tat_phong',
    nameKey: 'auras.tat_phong.name',
    descriptionKey: 'auras.tat_phong.desc',
    maxHpBonusPct: 0,
    speedBonusPct: 0.25,
    meleeReflectPct: 0,
    enrageBelowHpRatio: 0,
  },
  {
    auraId: 'thiet_huyet',
    nameKey: 'auras.thiet_huyet.name',
    descriptionKey: 'auras.thiet_huyet.desc',
    maxHpBonusPct: 0.6,
    speedBonusPct: 0,
    meleeReflectPct: 0,
    enrageBelowHpRatio: 0,
  },
  {
    auraId: 'doc_vu',
    nameKey: 'auras.doc_vu.name',
    descriptionKey: 'auras.doc_vu.desc',
    maxHpBonusPct: 0.15,
    speedBonusPct: 0,
    meleeReflectPct: 0,
    enrageBelowHpRatio: 0,
  },
  {
    auraId: 'ho_khang',
    nameKey: 'auras.ho_khang.name',
    descriptionKey: 'auras.ho_khang.desc',
    maxHpBonusPct: 0.25,
    speedBonusPct: 0,
    meleeReflectPct: 0,
    enrageBelowHpRatio: 0,
  },
  {
    auraId: 'cuong_bao',
    nameKey: 'auras.cuong_bao.name',
    descriptionKey: 'auras.cuong_bao.desc',
    maxHpBonusPct: 0.2,
    speedBonusPct: 0.15,
    meleeReflectPct: 0,
    enrageBelowHpRatio: 0.4,
  },
].map((a) => jx1AuraDefSchema.parse(a))

const JX1_AURAS_BY_ID: ReadonlyMap<Jx1AuraAffixId, Jx1AuraDef> = new Map(
  JX1_AURAS_CATALOG.map((a) => [a.auraId, a]),
)
void JX1_AURAS_BY_ID

export const GOLDEN_WORLD_BOSSES: readonly GoldenWorldBossDef[] = [
  {
    bossId: 'boss_gold_metal',
    pianxiang: 'gang',
    nameKey: 'worldBosses.boss_gold_metal.name',
    zoneId: 'sect_tung_son_thieu_lam',
    zoneTierIndex: 1,
    baseStaminaCost: 80,
    rewards: {
      silver: 270,
      combatExp: 340,
      outfitTokens: 0,
      materials: { thien_tinh_thiet: 1, tinh_luyen_thiet: 6 },
    },
    rareDrops: [
      { materialId: 'bp_mw_huyen_thiet_con', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'huyen_thiet_khoang', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
  {
    bossId: 'boss_gold_wood',
    pianxiang: 'du',
    nameKey: 'worldBosses.boss_gold_wood.name',
    zoneId: 'foot_vo_dang',
    zoneTierIndex: 3,
    baseStaminaCost: 100,
    rewards: {
      silver: 360,
      combatExp: 500,
      outfitTokens: 0,
      materials: { linh_chi: 2, ha_thu_o: 6 },
    },
    rareDrops: [
      { materialId: 'bp_mw_tat_phong_ngoa', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'bp_mw_khong_tuoc_tram', chance: 0.32, minQty: 1, maxQty: 1 },
      { materialId: 'bich_lan_tinh', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
  {
    bossId: 'boss_gold_water',
    pianxiang: 'yin',
    nameKey: 'worldBosses.boss_gold_water.name',
    zoneId: 'foot_thieu_lam',
    zoneTierIndex: 2,
    baseStaminaCost: 90,
    rewards: {
      silver: 310,
      combatExp: 410,
      outfitTokens: 0,
      materials: { nhan_sam: 3, lua_tuyet: 2 },
    },
    rareDrops: [
      { materialId: 'bp_mw_thanh_suong_kiem', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'han_thiet', chance: 0.4, minQty: 1, maxQty: 1 },
      { materialId: 'to_bang_tam', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  {
    bossId: 'boss_gold_fire',
    pianxiang: 'yang',
    nameKey: 'worldBosses.boss_gold_fire.name',
    zoneId: 'road_hiem_dia_tay_nam',
    zoneTierIndex: 2,
    baseStaminaCost: 90,
    rewards: {
      silver: 310,
      combatExp: 410,
      outfitTokens: 0,
      materials: { thien_tinh_thiet: 1, hoa_vi_phoi: 4 },
    },
    rareDrops: [
      { materialId: 'bp_mw_huyen_ngoc_chi', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'xich_viem_dong', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
  {
    bossId: 'boss_gold_earth',
    pianxiang: 'rou',
    nameKey: 'worldBosses.boss_gold_earth.name',
    zoneId: 'sect_vo_dang',
    zoneTierIndex: 3,
    baseStaminaCost: 100,
    rewards: {
      silver: 360,
      combatExp: 500,
      outfitTokens: 0,
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 6 },
    },
    rareDrops: [
      { materialId: 'bp_mw_o_kim_nhuyen_giap', chance: 0.35, minQty: 1, maxQty: 1 },
      { materialId: 'van_thiet_sa', chance: 0.4, minQty: 1, maxQty: 1 },
    ],
  },
].map((b) => goldenWorldBossDefSchema.parse(b))

export const GOLDEN_WORLD_BOSSES_BY_ID = new Map(GOLDEN_WORLD_BOSSES.map((b) => [b.bossId, b]))
