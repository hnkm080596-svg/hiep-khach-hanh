// Pure data catalog for 7 Cao Vo 2.5D Dungeons (0 daily cap, 0 sweep, 0 completed gear drops),
// 6 JX1 Elite Aura affixes, 5 Elemental Golden World Bosses, and realm resolution helper.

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
      materials: { tuy_co_ngoc_gian: 3, giay_vo_kinh: 4 },
      gemIds: [],
    },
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
      materials: { huyet_tinh_thach: 4, linh_thao: 3 },
      gemIds: [],
    },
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
      gemIds: [],
    },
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
      materials: { bach_ngan_thao: 5, ngu_hanh_tinh_hoa: 3 },
      gemIds: [],
    },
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
      gemIds: ['tu_hai', 'tinh_hon'],
    },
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
      silver: 220,
      combatExp: 320,
      outfitTokens: 1,
      materials: { tinh_luyen_thiet: 8, hoa_vi_phoi: 2 },
      gemIds: ['pha_quan'],
    },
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
      silver: 320,
      combatExp: 460,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 2, huyen_thiet_tinh: 4 },
      gemIds: ['liet_tam', 'tran_son'],
    },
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
    element: 'metal',
    nameKey: 'worldBosses.boss_gold_metal.name',
    zoneId: 'sect_tung_son_thieu_lam',
    zoneTierIndex: 1,
    baseStaminaCost: 80,
    rewards: {
      silver: 220,
      combatExp: 280,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 1, tinh_luyen_thiet: 6 },
      gemIds: ['pha_quan'],
    },
  },
  {
    bossId: 'boss_gold_wood',
    element: 'wood',
    nameKey: 'worldBosses.boss_gold_wood.name',
    zoneId: 'sect_ngu_doc',
    zoneTierIndex: 3,
    baseStaminaCost: 100,
    rewards: {
      silver: 300,
      combatExp: 420,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 2, bach_ngan_thao: 6 },
      gemIds: ['sinh_mach'],
    },
  },
  {
    bossId: 'boss_gold_water',
    element: 'water',
    nameKey: 'worldBosses.boss_gold_water.name',
    zoneId: 'sect_dao_hoa_dao',
    zoneTierIndex: 2,
    baseStaminaCost: 90,
    rewards: {
      silver: 260,
      combatExp: 340,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 1, ngu_hanh_tinh_hoa: 5 },
      gemIds: ['tinh_hon'],
    },
  },
  {
    bossId: 'boss_gold_fire',
    element: 'fire',
    nameKey: 'worldBosses.boss_gold_fire.name',
    zoneId: 'road_hiem_dia_tay_nam',
    zoneTierIndex: 2,
    baseStaminaCost: 90,
    rewards: {
      silver: 260,
      combatExp: 340,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 1, hoa_vi_phoi: 4 },
      gemIds: ['liet_tam'],
    },
  },
  {
    bossId: 'boss_gold_earth',
    element: 'earth',
    nameKey: 'worldBosses.boss_gold_earth.name',
    zoneId: 'town_hac_thuy',
    zoneTierIndex: 3,
    baseStaminaCost: 100,
    rewards: {
      silver: 300,
      combatExp: 420,
      outfitTokens: 1,
      materials: { than_binh_nguyen_phoi: 2, doan_bao_thach: 6 },
      gemIds: ['tran_son'],
    },
  },
].map((b) => goldenWorldBossDefSchema.parse(b))

export const GOLDEN_WORLD_BOSSES_BY_ID = new Map(GOLDEN_WORLD_BOSSES.map((b) => [b.bossId, b]))
