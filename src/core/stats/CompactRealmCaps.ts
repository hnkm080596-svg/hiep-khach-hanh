// Canonical Global Safety Ceilings & Realm Milestone Metadata (Phuong An 2, Zero Per-Realm Walls).
// Unifies global growth caps: Luc Can total growth <= 300, Weapon Mastery & Six Arts <= 200,
// WuXing <= 200, FuYuan <= 100. No intermediate 60/120/200 caps or per-layer L0..L6 sub-caps.

import { z } from 'zod'
import type { RealmId } from '../foundation/realm'

export const CORE_FOUR_STAT_KEYS = ['tiLi', 'shenFa', 'genGu', 'neiLi'] as const

export const AWARENESS_STAT_KEYS = ['zhiJue', 'jingJue'] as const

export const LAYER0_BASE_STAT_KEYS = [
  'tiLi',
  'shenFa',
  'genGu',
  'neiLi',
  'zhiJue',
  'jingJue',
  'wuXing',
  'fuYuan',
] as const
export type Layer0BaseStatKey = (typeof LAYER0_BASE_STAT_KEYS)[number]

export const WEAPON_MASTERY_KEYS = ['kiem', 'dao', 'con', 'quyen', 'amkhi', 'amluat'] as const
export type WeaponMasteryKey = (typeof WEAPON_MASTERY_KEYS)[number]

export const SIX_ARTS_KEYS = [
  'cong_tuong',
  'y_thuat',
  'doc_thuat',
  'tuu_nghe',
  'cam_nghe',
  'ky_nghe',
] as const
export type SixArtKey = (typeof SIX_ARTS_KEYS)[number]

const INITIAL_LAYER0_STAT_VALUE = 0
export const GLOBAL_LUC_CAN_TOTAL_CAP = 300
export const GLOBAL_WEAPON_MASTERY_CAP = 200
const GLOBAL_SIX_ARTS_CAP = 200
export const FLAT_WUXING_CAP = 200
export const FLAT_FUYUAN_CAP = 100

export interface RealmCompactBudget {
  readonly realmId: RealmId
  readonly order: number
  readonly isLive: boolean
  readonly totalCap: number
  readonly wuXingCap: number
  readonly fuYuanCap: number
  readonly weaponMasteryCap: number
  readonly sixArtsCap: number
}

const REALM_COMPACT_BUDGETS: Readonly<Record<RealmId, RealmCompactBudget>> = {
  postnatal: {
    realmId: 'postnatal',
    order: 1,
    isLive: true,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
  innate: {
    realmId: 'innate',
    order: 2,
    isLive: true,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
  grandmaster: {
    realmId: 'grandmaster',
    order: 3,
    isLive: true,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
  great_grandmaster: {
    realmId: 'great_grandmaster',
    order: 4,
    isLive: true,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
  martial_sovereign: {
    realmId: 'martial_sovereign',
    order: 5,
    isLive: false,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
  martial_monarch: {
    realmId: 'martial_monarch',
    order: 6,
    isLive: false,
    totalCap: GLOBAL_LUC_CAN_TOTAL_CAP,
    wuXingCap: FLAT_WUXING_CAP,
    fuYuanCap: FLAT_FUYUAN_CAP,
    weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
    sixArtsCap: GLOBAL_SIX_ARTS_CAP,
  },
}

export const layer0BaseStatsSchema = z
  .object({
    tiLi: z.number().finite().min(0),
    shenFa: z.number().finite().min(0),
    genGu: z.number().finite().min(0),
    neiLi: z.number().finite().min(0),
    zhiJue: z.number().finite().min(0),
    jingJue: z.number().finite().min(0),
    wuXing: z.number().finite().min(0).max(FLAT_WUXING_CAP),
    fuYuan: z.number().finite().min(0).max(FLAT_FUYUAN_CAP),
  })
  .strict()

export type Layer0BaseStats = z.infer<typeof layer0BaseStatsSchema>

export const layer0WeaponMasteriesSchema = z
  .object({
    kiem: z.number().finite().min(0),
    dao: z.number().finite().min(0),
    con: z.number().finite().min(0),
    quyen: z.number().finite().min(0),
    amkhi: z.number().finite().min(0),
    amluat: z.number().finite().min(0),
  })
  .strict()

export type Layer0WeaponMasteries = z.infer<typeof layer0WeaponMasteriesSchema>

export function createInitialLayer0BaseStats(): Layer0BaseStats {
  return {
    tiLi: INITIAL_LAYER0_STAT_VALUE,
    shenFa: INITIAL_LAYER0_STAT_VALUE,
    genGu: INITIAL_LAYER0_STAT_VALUE,
    neiLi: INITIAL_LAYER0_STAT_VALUE,
    zhiJue: INITIAL_LAYER0_STAT_VALUE,
    jingJue: INITIAL_LAYER0_STAT_VALUE,
    wuXing: INITIAL_LAYER0_STAT_VALUE,
    fuYuan: INITIAL_LAYER0_STAT_VALUE,
  }
}

export function createInitialWeaponMasteries(): Layer0WeaponMasteries {
  return { kiem: 0, dao: 0, con: 0, quyen: 0, amkhi: 0, amluat: 0 }
}

export interface RealmDuongThanhCaps {
  readonly lucCanCap: number
  readonly wuXingCap: number
  readonly weaponMasteryCap: number
}

// Phuong An 2 Law #4: no intermediate realm walls. Every realm shares the same global
// safety ceiling (300 Luc Can / 200 Wu Xing / 200 Weapon Mastery); realm progression is
// driven by attainment score and depth floor, never by a hard drill cap.
const GLOBAL_DUONG_THANH_CAPS: RealmDuongThanhCaps = {
  lucCanCap: GLOBAL_LUC_CAN_TOTAL_CAP,
  wuXingCap: FLAT_WUXING_CAP,
  weaponMasteryCap: GLOBAL_WEAPON_MASTERY_CAP,
}

const REALM_DUONG_THANH_CAPS: Readonly<Record<RealmId, RealmDuongThanhCaps>> = {
  postnatal: GLOBAL_DUONG_THANH_CAPS,
  innate: GLOBAL_DUONG_THANH_CAPS,
  grandmaster: GLOBAL_DUONG_THANH_CAPS,
  great_grandmaster: GLOBAL_DUONG_THANH_CAPS,
  martial_sovereign: GLOBAL_DUONG_THANH_CAPS,
  martial_monarch: GLOBAL_DUONG_THANH_CAPS,
}

export function getRealmDuongThanhCaps(realmId: RealmId): RealmDuongThanhCaps {
  return REALM_DUONG_THANH_CAPS[realmId]
}

export function getRealmCompactBudget(realmId: RealmId): RealmCompactBudget {
  return REALM_COMPACT_BUDGETS[realmId]
}

export function computeWeaponMasteryExternalBonus(masteryValue: number): number {
  const safe = Number.isFinite(masteryValue) && masteryValue > 0 ? masteryValue : 0
  return Math.min(0.2, 0.001 * safe)
}
