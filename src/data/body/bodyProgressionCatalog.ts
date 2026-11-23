// Data-driven M2 Body Progression catalog (Ch. #6):
// 4 Body Chapters (6-tier refinement, 8 Meridians at sub-tiers 1,2,4,5,7,8,10,12,
// 36 Nine-Turns Qi steps, 5x3 Five Organs), Hidden Extreme Trials, and 5 Ngu Can minigames.

import type { NguCanTrainingGameId } from '../../core/contracts/progression'
import type { FiveBaseStatKey, StatKey, StatModifier } from '../../core/contracts/stats'
import type { RealmId } from '../../core/foundation/realm'

export interface BodyRefinementTierDef {
  readonly tier: number
  readonly nameKey: string
  readonly insightCost: number
  readonly modifiers: readonly StatModifier[]
}

export interface MeridianNodeDef {
  readonly meridianId: string
  readonly nameKey: string
  readonly requiredSubTier: number
  readonly materialCost: number
  readonly insightCost: number
  readonly modifiers: readonly StatModifier[]
}

export interface FiveOrganDef {
  readonly organId: string
  readonly nameKey: string
  readonly statKey: StatKey
  readonly flatPerGrade: number
}

export interface NguCanTrainingSpec {
  readonly gameId: NguCanTrainingGameId
  readonly nameKey: string
  readonly statKey: FiveBaseStatKey
  readonly staminaCostOnAwarded: number
  readonly baseGainAtPostnatal: number
}

export const TINH_HOA_BAO_THE_MATERIAL_ID = 'tinh_hoa_bao_the'

export const BODY_REFINEMENT_TIERS: readonly BodyRefinementTierDef[] = [
  {
    tier: 1,
    nameKey: 'body.refinement.skin',
    insightCost: 60,
    modifiers: [{ id: 'body_ref_1', sourceId: 'body_refinement', sourceType: 'realm', stat: 'maxHp', flat: 25 }],
  },
  {
    tier: 2,
    nameKey: 'body.refinement.flesh',
    insightCost: 120,
    modifiers: [{ id: 'body_ref_2', sourceId: 'body_refinement', sourceType: 'realm', stat: 'defense', flat: 8 }],
  },
  {
    tier: 3,
    nameKey: 'body.refinement.tendon',
    insightCost: 220,
    modifiers: [{ id: 'body_ref_3', sourceId: 'body_refinement', sourceType: 'realm', stat: 'might', flat: 10 }],
  },
  {
    tier: 4,
    nameKey: 'body.refinement.bone',
    insightCost: 360,
    modifiers: [{ id: 'body_ref_4', sourceId: 'body_refinement', sourceType: 'realm', stat: 'armorRating', flat: 45 }],
  },
  {
    tier: 5,
    nameKey: 'body.refinement.marrow',
    insightCost: 540,
    modifiers: [{ id: 'body_ref_5', sourceId: 'body_refinement', sourceType: 'realm', stat: 'hpRegenPerSecond', flat: 2.5 }],
  },
  {
    tier: 6,
    nameKey: 'body.refinement.blood_exchange',
    insightCost: 800,
    modifiers: [{ id: 'body_ref_6', sourceId: 'body_refinement', sourceType: 'realm', stat: 'maxHp', flat: 90 }],
  },
]

// Exact 8 Qi Jing Ba Mai meridians gated at sub-tiers [1, 2, 4, 5, 7, 8, 10, 12] (Ch. #6).
export const EIGHT_MERIDIANS: readonly MeridianNodeDef[] = [
  {
    meridianId: 'du_mach',
    nameKey: 'body.meridians.du_mach',
    requiredSubTier: 1,
    materialCost: 1,
    insightCost: 120,
    modifiers: [{ id: 'mer_du', sourceId: 'meridians', sourceType: 'realm', stat: 'might', flat: 24 }],
  },
  {
    meridianId: 'nham_mach',
    nameKey: 'body.meridians.nham_mach',
    requiredSubTier: 2,
    materialCost: 1,
    insightCost: 180,
    modifiers: [{ id: 'mer_nham', sourceId: 'meridians', sourceType: 'realm', stat: 'maxMp', flat: 45 }],
  },
  {
    meridianId: 'xung_mach',
    nameKey: 'body.meridians.xung_mach',
    requiredSubTier: 4,
    materialCost: 2,
    insightCost: 260,
    modifiers: [{ id: 'mer_xung', sourceId: 'meridians', sourceType: 'realm', stat: 'critRating', flat: 80 }],
  },
  {
    meridianId: 'doi_mach',
    nameKey: 'body.meridians.doi_mach',
    requiredSubTier: 5,
    materialCost: 2,
    insightCost: 340,
    modifiers: [{ id: 'mer_doi', sourceId: 'meridians', sourceType: 'realm', stat: 'wardMax', flat: 80 }],
  },
  {
    meridianId: 'am_kieu_mach',
    nameKey: 'body.meridians.am_kieu_mach',
    requiredSubTier: 7,
    materialCost: 3,
    insightCost: 440,
    modifiers: [{ id: 'mer_am_kieu', sourceId: 'meridians', sourceType: 'realm', stat: 'evasionRating', flat: 90 }],
  },
  {
    meridianId: 'duong_kieu_mach',
    nameKey: 'body.meridians.duong_kieu_mach',
    requiredSubTier: 8,
    materialCost: 3,
    insightCost: 560,
    modifiers: [{ id: 'mer_duong_kieu', sourceId: 'meridians', sourceType: 'realm', stat: 'accuracyRating', flat: 95 }],
  },
  {
    meridianId: 'am_duy_mach',
    nameKey: 'body.meridians.am_duy_mach',
    requiredSubTier: 10,
    materialCost: 4,
    insightCost: 700,
    modifiers: [{ id: 'mer_am_duy', sourceId: 'meridians', sourceType: 'realm', stat: 'ailmentResistRating', flat: 100 }],
  },
  {
    meridianId: 'duong_duy_mach',
    nameKey: 'body.meridians.duong_duy_mach',
    requiredSubTier: 12,
    materialCost: 5,
    insightCost: 900,
    modifiers: [{ id: 'mer_duong_duy', sourceId: 'meridians', sourceType: 'realm', stat: 'maxHp', flat: 260 }],
  },
]

export const NINE_TURNS_MAX_STEPS = 36
export const NINE_TURNS_INSIGHT_PER_STEP = 180

export const FIVE_ORGANS_LIST: readonly FiveOrganDef[] = [
  { organId: 'organ_heart', nameKey: 'body.organs.heart', statKey: 'firePower', flatPerGrade: 120 },
  { organId: 'organ_liver', nameKey: 'body.organs.liver', statKey: 'woodPower', flatPerGrade: 120 },
  { organId: 'organ_spleen', nameKey: 'body.organs.spleen', statKey: 'earthPower', flatPerGrade: 120 },
  { organId: 'organ_lungs', nameKey: 'body.organs.lungs', statKey: 'metalPower', flatPerGrade: 120 },
  { organId: 'organ_kidneys', nameKey: 'body.organs.kidneys', statKey: 'waterPower', flatPerGrade: 120 },
]

export const FIVE_ORGANS_MAX_GRADE = 3
export const FIVE_ORGANS_INSIGHT_PER_GRADE = 650

export const HIDDEN_BODY_TRIAL_TARGETS: Readonly<Record<RealmId, number>> = {
  postnatal: 3,
  innate: 1,
  grandmaster: 5,
  great_grandmaster: 9,
  martial_sovereign: 9,
  martial_monarch: 9,
}

export const NGU_CAN_TRAINING_SPECS: readonly NguCanTrainingSpec[] = [
  {
    gameId: 'strength_stone',
    nameKey: 'training.strength_stone.name',
    statKey: 'strength',
    staminaCostOnAwarded: 40,
    baseGainAtPostnatal: 0.4,
  },
  {
    gameId: 'dexterity_agility',
    nameKey: 'training.dexterity_agility.name',
    statKey: 'dexterity',
    staminaCostOnAwarded: 40,
    baseGainAtPostnatal: 0.4,
  },
  {
    gameId: 'intelligence_comprehension',
    nameKey: 'training.intelligence_comprehension.name',
    statKey: 'intelligence',
    staminaCostOnAwarded: 40,
    baseGainAtPostnatal: 0.4,
  },
  {
    gameId: 'attunement_elemental',
    nameKey: 'training.attunement_elemental.name',
    statKey: 'attunement',
    staminaCostOnAwarded: 40,
    baseGainAtPostnatal: 0.4,
  },
  {
    gameId: 'vitality_breath',
    nameKey: 'training.vitality_breath.name',
    statKey: 'vitality',
    staminaCostOnAwarded: 40,
    baseGainAtPostnatal: 0.4,
  },
]
