// Authoritative domain rules for initial character creation (v3.3):
// name, gender, fixed per-Origin modular wardrobe, 6 Xuat Than origins (fixed Luc Can +10 + Origin Passive),
// single starter co_ban_noi_cong + 1 Origin basic weapon skill, base Luc Can = 0, Luc Binh = 0,
// and silent post-creation random WuXing + FuYuan = 10 roll.

import { z } from 'zod'
import {
  buildCreationLayer0Stats,
  CREATION_WUXING_FUYUAN_SUM,
  DEFAULT_ORIGIN_ID,
  getOriginById,
  getOriginPassiveModifiers,
  getOriginStarterKit,
  ORIGIN_IDS,
  rollCreationWuXingFuYuan,
  type OriginId,
  type OriginStarterKit,
} from '../../data/character/originsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { createInitialBodyChaptersV3State } from '../body/BodyMeridiansV3'
import { DEFAULT_STARTER_OUTFIT_ID } from '../contracts/wuxiaContent'
import { syncActivePageMirror } from '../equipment/ChienBaoPhoSystem'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { normalizeCharacterName, preprocessCharacterNameNfc } from '../foundation/characterName'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { createInitialUnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'

const FEMALE_STARTER_OUTFIT_ID = 'outfit_vo_mon_nu_default'

export const DEFAULT_HERO_SPRITE_PACK_ID = 'hero_mortal_auth' as const
export const CHARACTER_GENDERS = ['male', 'female'] as const
export type CharacterGender = (typeof CHARACTER_GENDERS)[number]

export const MALE_HAIR_IDS = [
  'default',
  'hair_bb033',
  'hair_ba007',
  'hair_ba010',
  'hair_ba001',
  'hair_ba018',
] as const

export const FEMALE_HAIR_IDS = [
  'default',
  'hair_da001',
  'hair_da004',
  'hair_db016',
  'hair_da002',
  'hair_db005',
] as const

export const CHARACTER_CREATION_HAIR_IDS = [
  'default',
  'hair_bb033',
  'hair_ba007',
  'hair_ba010',
  'hair_ba001',
  'hair_ba018',
  'hair_da001',
  'hair_da004',
  'hair_db016',
  'hair_da002',
  'hair_db005',
] as const
export type CharacterCreationHairId = (typeof CHARACTER_CREATION_HAIR_IDS)[number]

export const MALE_OUTFIT_IDS = [
  'default',
  'outfit_ba001',
  'outfit_ba004',
  'outfit_ba005',
  'outfit_ba006',
  'outfit_ba007',
  'outfit_ba010',
  'outfit_ba018',
  'outfit_ba020',
  'outfit_bb033',
] as const

export const FEMALE_OUTFIT_IDS = [
  'default',
  'outfit_da001',
  'outfit_da002',
  'outfit_da004',
  'outfit_da005',
  'outfit_da011',
  'outfit_db005',
  'outfit_db016',
  'outfit_db018',
  'outfit_dd005',
] as const

export const CHARACTER_CREATION_OUTFIT_IDS = [
  'default',
  'outfit_ba001',
  'outfit_ba004',
  'outfit_ba005',
  'outfit_ba006',
  'outfit_ba007',
  'outfit_ba010',
  'outfit_ba018',
  'outfit_ba020',
  'outfit_bb033',
  'outfit_da001',
  'outfit_da002',
  'outfit_da004',
  'outfit_da005',
  'outfit_da011',
  'outfit_db005',
  'outfit_db016',
  'outfit_db018',
  'outfit_dd005',
] as const
export type CharacterCreationOutfitId = (typeof CHARACTER_CREATION_OUTFIT_IDS)[number]

export function getHairIdsForGender(gender: CharacterGender): readonly CharacterCreationHairId[] {
  return gender === 'female' ? FEMALE_HAIR_IDS : MALE_HAIR_IDS
}

export function getOutfitIdsForGender(gender: CharacterGender): readonly CharacterCreationOutfitId[] {
  return gender === 'female' ? FEMALE_OUTFIT_IDS : MALE_OUTFIT_IDS
}

export const characterCreationDraftSchema = z
  .object({
    characterName: z.preprocess(preprocessCharacterNameNfc, z.string().min(1).max(24)),
    gender: z.enum(CHARACTER_GENDERS).default('male'),
    hairId: z.enum(CHARACTER_CREATION_HAIR_IDS).optional(),
    outfitId: z.enum(CHARACTER_CREATION_OUTFIT_IDS).optional(),
    originId: z.enum(ORIGIN_IDS).default(DEFAULT_ORIGIN_ID),
    wuXing: z.number().int().min(0).max(CREATION_WUXING_FUYUAN_SUM).optional(),
    fuYuan: z.number().int().min(0).max(CREATION_WUXING_FUYUAN_SUM).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.hairId !== undefined && !getHairIdsForGender(val.gender).includes(val.hairId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['hairId'], message: 'Hair id mismatch for gender' })
    }
    if (val.outfitId !== undefined && !getOutfitIdsForGender(val.gender).includes(val.outfitId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['outfitId'], message: 'Outfit id mismatch for gender' })
    }
    const hasWu = val.wuXing !== undefined
    const hasFu = val.fuYuan !== undefined
    if (hasWu !== hasFu || (hasWu && hasFu && val.wuXing! + val.fuYuan! !== CREATION_WUXING_FUYUAN_SUM)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['wuXing'],
        message: `wuXing + fuYuan must equal ${CREATION_WUXING_FUYUAN_SUM}`,
      })
    }
  })

export type CharacterCreationDraft = z.infer<typeof characterCreationDraftSchema>

export interface ResolvedCharacterCreationDraft extends CharacterCreationDraft {
  readonly hairId: CharacterCreationHairId
  readonly outfitId: CharacterCreationOutfitId
  readonly wuXing: number
  readonly fuYuan: number
}

const WUXIA_SURNAMES = [
  'Thẩm',
  'Lục',
  'Mộ',
  'Tô',
  'Yến',
  'Cố',
  'Vân',
  'Bạch',
  'Lăng',
  'Tiêu',
] as const

const MALE_GIVEN_NAMES = [
  'Thanh Phong',
  'Vô Kỵ',
  'Trường Ca',
  'Kiếm Thu',
  'Mặc Trần',
  'Tử Hàn',
  'Huyền Vũ',
  'Lãng Khách',
] as const

const FEMALE_GIVEN_NAMES = [
  'Thanh Tuyết',
  'Mộng Dao',
  'Yên Vũ',
  'Ngưng Sương',
  'Linh Lung',
  'Tử Yên',
  'Tố Tâm',
  'Nguyệt Ảnh',
] as const

export function resolveSpritePackIdForGender(
  gender: CharacterGender,
): 'vo_mon_nam_ba026' | 'vo_mon_nu_dd001' {
  return gender === 'female' ? 'vo_mon_nu_dd001' : 'vo_mon_nam_ba026'
}

export function pickRandomWuxiaName(
  gender: CharacterGender = 'male',
  rng: () => number = Math.random,
): string {
  const sIdx = Math.min(
    WUXIA_SURNAMES.length - 1,
    Math.max(0, Math.floor(rng() * WUXIA_SURNAMES.length)),
  )
  const pool = gender === 'female' ? FEMALE_GIVEN_NAMES : MALE_GIVEN_NAMES
  const gIdx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))
  return `${WUXIA_SURNAMES[sIdx]!} ${pool[gIdx]!}`
}

export function rollCharacterCreationFate(
  rng: () => number = Math.random,
  previousWuXing?: number,
): { readonly wuXing: number; readonly fuYuan: number } {
  return rollCreationWuXingFuYuan(rng, previousWuXing)
}

function buildOriginStarterXinfaState(kit: OriginStarterKit): XinfaPersistedState {
  return {
    ownedScrollIds: [kit.heartMethodId],
    xinfaDeck: {
      mainScrollId: kit.heartMethodId,
      subScrollIds: [],
    },
    scrollGraphsById: {
      [kit.heartMethodId]: {
        nodeLevels: {
          [kit.rootNodeId]: 1,
        },
        netPaidInsight: 0,
        netPaidCombatExp: 0,
        spellJingjieLevels: {},
      },
    },
    learnedSkillIds: [kit.autoSkillId],
    skillCastCountsById: { [kit.autoSkillId]: 0 },
    basicSkillCastCountsById: { [kit.autoSkillId]: 0 },
    equippedSkillLoadout: {
      slot1: kit.autoSkillId,
      slot2: null,
      slot3: null,
      slot4: null,
      slotQ: null,
    },
    unlockedPassiveIds: [],
    activeLearningJobs: [],
  }
}

export function applyCharacterCreationToSlices(
  slices: SaveV1SlicesBundle,
  rawDraft: CharacterCreationDraft,
  rng: () => number = Math.random,
): ResolvedCharacterCreationDraft {
  const draft = characterCreationDraftSchema.parse(rawDraft)
  const originId: OriginId = draft.originId
  const origin = getOriginById(originId)
  const originMod = getOriginPassiveModifiers(originId)
  const starterKit = getOriginStarterKit(originId)
  const fixedWardrobe = origin.wardrobe[draft.gender]
  const resolvedHairId: CharacterCreationHairId = fixedWardrobe.hairId
  const resolvedOutfitId: CharacterCreationOutfitId = fixedWardrobe.outfitId
  // Silent post-creation Ngo Tinh + Phuc Duyen = 10 roll whenever omitted (zero toast/notification).
  const rolledFate =
    draft.wuXing === undefined || draft.fuYuan === undefined
      ? rollCreationWuXingFuYuan(rng)
      : { wuXing: draft.wuXing, fuYuan: draft.fuYuan }

  slices.player.characterName = normalizeCharacterName(draft.characterName)
  slices.player.gender = draft.gender
  slices.player.spritePackId = DEFAULT_HERO_SPRITE_PACK_ID
  slices.player.hairId = resolvedHairId
  slices.player.outfitId = resolvedOutfitId
  slices.player.originId = originId
  delete slices.player.starterWeaponType
  slices.player.characterCreated = true

  if (!slices.progression) slices.progression = createDefaultProgressionSlice()
  if (!slices.equipment) slices.equipment = createDefaultEquipmentSlice()
  if (!slices.wuxiaContent) slices.wuxiaContent = createDefaultWuxiaContentSlice(slices.clock.lastSavedWallMs)

  if (!slices.progression.ownedCombatHeartMethodIds.includes(VO_MON_BASIC_KIT_ID)) {
    slices.progression.ownedCombatHeartMethodIds.push(VO_MON_BASIC_KIT_ID)
  }
  if (!slices.progression.combatTechniqueProgress[VO_MON_BASIC_KIT_ID]) {
    slices.progression.combatTechniqueProgress[VO_MON_BASIC_KIT_ID] = { level: 1, nodeLevels: {} }
  }
  slices.combat.equippedCombatKitId = VO_MON_BASIC_KIT_ID
  slices.combat.skillLevels = {
    [starterKit.autoSkillId]: 1,
  }

  // Equip Postnatal starter weapon matching Origin starterKit and mirror onto Chien Bao Pho page 0.
  slices.equipment.equipped.weapon = createEquipmentItemInstance({
    instanceId: `starter_weapon_${originId}`,
    templateId: starterKit.starterWeaponTemplateId,
    nameKey: starterKit.starterWeaponNameKey,
    slotId: 'weapon',
    weaponType: starterKit.weaponQualification,
    tierIndex: 0,
    rarity: 'common',
    origin: 'merchant',
    v3SubAffixes: [],
  })
  syncActivePageMirror(slices.equipment)

  if (originMod.starterSilverBonus > 0) {
    slices.equipment.silver = Math.max(0, Math.round(slices.equipment.silver + originMod.starterSilverBonus))
  }

  // Reset progression/realm/body fields cleanly so re-applying character creation yields a fresh Postnatal state.
  slices.player.realmId = 'postnatal'
  slices.player.insightCurrent = 0
  slices.player.combatExp = 0
  slices.player.totalInsightGained = 0
  slices.player.realmRecalibratedV35 = true
  slices.bodyChaptersV3 = createInitialBodyChaptersV3State()

  // Initialize V3 Layer-0 stats from 0/0/0/0/0/0 + Origin fixed Luc Can + silent (wuXing + fuYuan = 10).
  const unitStats = createInitialUnitStatsLayer0State()
  unitStats.originId = originId
  unitStats.layer0BaseStats = buildCreationLayer0Stats(originId, rolledFate.wuXing, rolledFate.fuYuan)
  unitStats.layer0WeaponMasteries = createInitialWeaponMasteries()
  unitStats.silverBalance = Math.max(0, Math.round(slices.equipment.silver))
  slices.unitStatsV3 = unitStats

  // Starter Heart Method state: co_ban_noi_cong (cbnc_root=1, Main) + ONLY Origin's basic skill in [1].
  slices.xinfaV3 = buildOriginStarterXinfaState(starterKit)

  const starterCosmeticId =
    draft.gender === 'female' ? FEMALE_STARTER_OUTFIT_ID : DEFAULT_STARTER_OUTFIT_ID
  const gacha = slices.wuxiaContent.cosmeticGacha
  if (!gacha.ownedOutfitIds.includes(starterCosmeticId)) {
    gacha.ownedOutfitIds.push(starterCosmeticId)
  }
  gacha.equippedOutfitId = starterCosmeticId

  // No starter random Thien Phu roll at character creation in v3.3.
  slices.progression.selectedTalentIds = []
  slices.progression.ordinaryAptitudeStarterSeedRolled = true
  slices.progression.pendingBreakthroughTalentChoices = []

  return {
    ...draft,
    hairId: resolvedHairId,
    outfitId: resolvedOutfitId,
    wuXing: rolledFate.wuXing,
    fuYuan: rolledFate.fuYuan,
  }
}
