// Canonical 6 Character Creation Origins (Xuat Than) for Wuxia v3.3.
// Defines fixed Layer-0 Luc Can bonuses (+10 total per origin), Origin Passive modifiers,
// fixed unique per-Origin (male/female) modular wardrobes, single starter co_ban_noi_cong,
// and 6 exclusive cast-count-leveled basic weapon skills.

import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { Layer0BaseStats, WeaponMasteryKey } from '../../core/stats/CompactRealmCaps'
import {
  STARTER_XINFA_ROOT_NODE_ID,
  STARTER_XINFA_SCROLL_ID,
  type BasicCastSkillId,
} from '../../core/xinfa/XinfaContracts'

export const ORIGIN_IDS = [
  'vo_gia',
  'thu_sinh',
  'thuong_gia',
  'y_gia',
  'du_hiep',
  'phat_dao_duyen',
] as const

export type OriginId = (typeof ORIGIN_IDS)[number]

export const DEFAULT_ORIGIN_ID: OriginId = 'vo_gia'
export const CREATION_WUXING_FUYUAN_SUM = 10

export type OriginHairId =
  | 'default'
  | 'hair_bb033'
  | 'hair_ba007'
  | 'hair_ba010'
  | 'hair_ba001'
  | 'hair_ba018'
  | 'hair_da001'
  | 'hair_da004'
  | 'hair_db016'
  | 'hair_da002'
  | 'hair_db005'

export type OriginOutfitId =
  | 'default'
  | 'outfit_ba001'
  | 'outfit_ba004'
  | 'outfit_ba005'
  | 'outfit_ba006'
  | 'outfit_ba007'
  | 'outfit_ba010'
  | 'outfit_ba018'
  | 'outfit_ba020'
  | 'outfit_bb033'
  | 'outfit_da001'
  | 'outfit_da002'
  | 'outfit_da004'
  | 'outfit_da005'
  | 'outfit_da011'
  | 'outfit_db005'
  | 'outfit_db016'
  | 'outfit_db018'
  | 'outfit_dd005'

export interface OriginWardrobeLook {
  readonly outfitId: OriginOutfitId
  readonly hairId: OriginHairId
}

export interface OriginWardrobeByGender {
  readonly male: OriginWardrobeLook
  readonly female: OriginWardrobeLook
}

export interface OriginPassiveModifiers {
  readonly externalDamageBonusPct: number
  readonly chuThienInsightGainPct: number
  readonly merchantBuyPriceMultiplier: number
  readonly consignmentDepositRateMultiplier: number
  readonly convoySilverBonusPct: number
  readonly starterSilverBonus: number
  readonly medicineRecoveryBonusPct: number
  readonly yThuatExpGainBonusPct: number
  readonly moveSpeedBonusPct: number
  readonly dodgeRateBonus: number
  readonly neiDefenceAddRateBonus: number
  readonly drillMoodDecayMultiplier: number
}

export interface OriginLucCanBonus {
  readonly tiLi?: number
  readonly shenFa?: number
  readonly genGu?: number
  readonly neiLi?: number
  readonly zhiJue?: number
  readonly jingJue?: number
}

export interface OriginStarterKit {
  readonly weaponMasteryKey: WeaponMasteryKey
  readonly weaponQualification: WeaponQualificationKey
  readonly starterWeaponTemplateId: string
  readonly starterWeaponNameKey: string
  readonly heartMethodId: string
  readonly rootNodeId: string
  readonly autoSkillId: BasicCastSkillId
}

export interface OriginDef {
  readonly id: OriginId
  readonly nameKey: string
  readonly subtitleKey: string
  readonly descKey: string
  readonly passiveNameKey: string
  readonly passiveDescKey: string
  readonly fixedLucCan: OriginLucCanBonus
  readonly passiveModifiers: OriginPassiveModifiers
  readonly wardrobe: OriginWardrobeByGender
  readonly starterKit: OriginStarterKit
}

const NEUTRAL_ORIGIN_PASSIVE_MODIFIERS: OriginPassiveModifiers = {
  externalDamageBonusPct: 0,
  chuThienInsightGainPct: 0,
  merchantBuyPriceMultiplier: 1,
  consignmentDepositRateMultiplier: 1,
  convoySilverBonusPct: 0,
  starterSilverBonus: 30,
  medicineRecoveryBonusPct: 0,
  yThuatExpGainBonusPct: 0,
  moveSpeedBonusPct: 0,
  dodgeRateBonus: 0,
  neiDefenceAddRateBonus: 0,
  drillMoodDecayMultiplier: 1,
}

export const ORIGINS_CATALOG: readonly OriginDef[] = [
  {
    id: 'vo_gia',
    nameKey: 'onboarding.creation.origins.vo_gia.name',
    subtitleKey: 'onboarding.creation.origins.vo_gia.subtitle',
    descKey: 'onboarding.creation.origins.vo_gia.desc',
    passiveNameKey: 'onboarding.creation.origins.vo_gia.passiveName',
    passiveDescKey: 'onboarding.creation.origins.vo_gia.passiveDesc',
    fixedLucCan: { genGu: 4, tiLi: 4, shenFa: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      externalDamageBonusPct: 0.05,
    },
    wardrobe: {
      male: { outfitId: 'outfit_ba018', hairId: 'hair_ba018' },
      female: { outfitId: 'outfit_da001', hairId: 'hair_da001' },
    },
    starterKit: {
      weaponMasteryKey: 'kiem',
      weaponQualification: 'sword',
      starterWeaponTemplateId: 'chan_vo_co_kiem_t0',
      starterWeaponNameKey: 'equipment.templates.chan_vo_co_kiem_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_kiem_phap',
    },
  },
  {
    id: 'thu_sinh',
    nameKey: 'onboarding.creation.origins.thu_sinh.name',
    subtitleKey: 'onboarding.creation.origins.thu_sinh.subtitle',
    descKey: 'onboarding.creation.origins.thu_sinh.desc',
    passiveNameKey: 'onboarding.creation.origins.thu_sinh.passiveName',
    passiveDescKey: 'onboarding.creation.origins.thu_sinh.passiveDesc',
    fixedLucCan: { neiLi: 5, jingJue: 3, shenFa: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      chuThienInsightGainPct: 0.08,
    },
    wardrobe: {
      male: { outfitId: 'outfit_ba010', hairId: 'hair_ba010' },
      female: { outfitId: 'outfit_db018', hairId: 'hair_db016' },
    },
    starterKit: {
      weaponMasteryKey: 'amluat',
      weaponQualification: 'hidden_flute',
      starterWeaponTemplateId: 'starter_hidden_flute_t0',
      starterWeaponNameKey: 'equipment.templates.starter_hidden_flute_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_tieu_phap',
    },
  },
  {
    id: 'thuong_gia',
    nameKey: 'onboarding.creation.origins.thuong_gia.name',
    subtitleKey: 'onboarding.creation.origins.thuong_gia.subtitle',
    descKey: 'onboarding.creation.origins.thuong_gia.desc',
    passiveNameKey: 'onboarding.creation.origins.thuong_gia.passiveName',
    passiveDescKey: 'onboarding.creation.origins.thuong_gia.passiveDesc',
    fixedLucCan: { jingJue: 3, zhiJue: 3, shenFa: 2, neiLi: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      merchantBuyPriceMultiplier: 0.9,
      consignmentDepositRateMultiplier: 0,
      convoySilverBonusPct: 0.15,
      starterSilverBonus: 150,
    },
    wardrobe: {
      male: { outfitId: 'outfit_ba020', hairId: 'hair_ba007' },
      female: { outfitId: 'outfit_da004', hairId: 'hair_da004' },
    },
    starterKit: {
      weaponMasteryKey: 'con',
      weaponQualification: 'spear_staff',
      starterWeaponTemplateId: 'thien_co_kim_bong_t0',
      starterWeaponNameKey: 'equipment.templates.thien_co_kim_bong_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_con_phap',
    },
  },
  {
    id: 'y_gia',
    nameKey: 'onboarding.creation.origins.y_gia.name',
    subtitleKey: 'onboarding.creation.origins.y_gia.subtitle',
    descKey: 'onboarding.creation.origins.y_gia.desc',
    passiveNameKey: 'onboarding.creation.origins.y_gia.passiveName',
    passiveDescKey: 'onboarding.creation.origins.y_gia.passiveDesc',
    fixedLucCan: { zhiJue: 4, jingJue: 4, neiLi: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      medicineRecoveryBonusPct: 0.15,
      yThuatExpGainBonusPct: 0.1,
    },
    wardrobe: {
      male: { outfitId: 'outfit_ba001', hairId: 'hair_ba001' },
      female: { outfitId: 'outfit_db005', hairId: 'hair_db005' },
    },
    starterKit: {
      weaponMasteryKey: 'amkhi',
      weaponQualification: 'dual_dagger',
      starterWeaponTemplateId: 'starter_dual_dagger_t0',
      starterWeaponNameKey: 'equipment.templates.starter_dual_dagger_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_am_khi',
    },
  },
  {
    id: 'du_hiep',
    nameKey: 'onboarding.creation.origins.du_hiep.name',
    subtitleKey: 'onboarding.creation.origins.du_hiep.subtitle',
    descKey: 'onboarding.creation.origins.du_hiep.desc',
    passiveNameKey: 'onboarding.creation.origins.du_hiep.passiveName',
    passiveDescKey: 'onboarding.creation.origins.du_hiep.passiveDesc',
    fixedLucCan: { shenFa: 5, tiLi: 3, zhiJue: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      moveSpeedBonusPct: 0.06,
      dodgeRateBonus: 0.04,
    },
    wardrobe: {
      male: { outfitId: 'default', hairId: 'default' },
      female: { outfitId: 'outfit_da011', hairId: 'hair_da002' },
    },
    starterKit: {
      weaponMasteryKey: 'dao',
      weaponQualification: 'saber',
      starterWeaponTemplateId: 'iron_dao_t0',
      starterWeaponNameKey: 'equipment.templates.iron_dao_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_dao_phap',
    },
  },
  {
    id: 'phat_dao_duyen',
    nameKey: 'onboarding.creation.origins.phat_dao_duyen.name',
    subtitleKey: 'onboarding.creation.origins.phat_dao_duyen.subtitle',
    descKey: 'onboarding.creation.origins.phat_dao_duyen.desc',
    passiveNameKey: 'onboarding.creation.origins.phat_dao_duyen.passiveName',
    passiveDescKey: 'onboarding.creation.origins.phat_dao_duyen.passiveDesc',
    fixedLucCan: { genGu: 4, neiLi: 4, jingJue: 2 },
    passiveModifiers: {
      ...NEUTRAL_ORIGIN_PASSIVE_MODIFIERS,
      neiDefenceAddRateBonus: 0.1,
      drillMoodDecayMultiplier: 0.9,
    },
    wardrobe: {
      male: { outfitId: 'outfit_bb033', hairId: 'hair_bb033' },
      female: { outfitId: 'default', hairId: 'default' },
    },
    starterKit: {
      weaponMasteryKey: 'quyen',
      weaponQualification: 'fist',
      starterWeaponTemplateId: 'starter_fist_t0',
      starterWeaponNameKey: 'equipment.templates.starter_fist_t0.name',
      heartMethodId: STARTER_XINFA_SCROLL_ID,
      rootNodeId: STARTER_XINFA_ROOT_NODE_ID,
      autoSkillId: 'skill_basic_quyen_phap',
    },
  },
]

const ORIGINS_BY_ID: ReadonlyMap<OriginId, OriginDef> = new Map(
  ORIGINS_CATALOG.map((origin) => [origin.id, origin]),
)

export function isOriginId(raw: unknown): raw is OriginId {
  return typeof raw === 'string' && ORIGINS_BY_ID.has(raw as OriginId)
}

export function getOriginById(originId?: string | null): OriginDef {
  if (originId && ORIGINS_BY_ID.has(originId as OriginId)) {
    return ORIGINS_BY_ID.get(originId as OriginId)!
  }
  return ORIGINS_BY_ID.get(DEFAULT_ORIGIN_ID)!
}

export function getOriginPassiveModifiers(originId?: string | null): OriginPassiveModifiers {
  return getOriginById(originId).passiveModifiers
}

export function getOriginStarterKit(originId?: string | null): OriginStarterKit {
  return getOriginById(originId).starterKit
}

export function rollCreationWuXingFuYuan(
  rng: () => number = Math.random,
  previousWuXing?: number,
): { readonly wuXing: number; readonly fuYuan: number } {
  let wuXing = Math.min(
    CREATION_WUXING_FUYUAN_SUM,
    Math.max(0, Math.floor(rng() * (CREATION_WUXING_FUYUAN_SUM + 1))),
  )
  if (typeof previousWuXing === 'number' && wuXing === previousWuXing) {
    const retry = Math.min(
      CREATION_WUXING_FUYUAN_SUM,
      Math.max(0, Math.floor(rng() * (CREATION_WUXING_FUYUAN_SUM + 1))),
    )
    wuXing = retry === previousWuXing ? (wuXing + 1) % (CREATION_WUXING_FUYUAN_SUM + 1) : retry
  }
  return {
    wuXing,
    fuYuan: CREATION_WUXING_FUYUAN_SUM - wuXing,
  }
}

export function buildCreationLayer0Stats(
  originId: OriginId,
  wuXing: number,
  fuYuan: number,
): Layer0BaseStats {
  const origin = getOriginById(originId)
  const clampedWuXing = Math.min(CREATION_WUXING_FUYUAN_SUM, Math.max(0, Math.round(wuXing)))
  const clampedFuYuan = Math.min(CREATION_WUXING_FUYUAN_SUM, Math.max(0, Math.round(fuYuan)))
  return {
    tiLi: origin.fixedLucCan.tiLi ?? 0,
    shenFa: origin.fixedLucCan.shenFa ?? 0,
    genGu: origin.fixedLucCan.genGu ?? 0,
    neiLi: origin.fixedLucCan.neiLi ?? 0,
    zhiJue: origin.fixedLucCan.zhiJue ?? 0,
    jingJue: origin.fixedLucCan.jingJue ?? 0,
    wuXing: clampedWuXing,
    fuYuan: clampedFuYuan,
  }
}
