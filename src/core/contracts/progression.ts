// Pure TypeScript and Zod contracts for M2 Milestone Pillar 1-3 progression:
// cultivation sub-tiers, 3 Heart Method slots, unified Node Tree, shared Passive Pool,
// 4 Body Refinement chapters + Quan The + Ngu Can training, and 34+1 Talents.

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'
import { REALM_IDS } from '../foundation/realm'
import {
  combatSkillDefSchema,
  heroStanceVisualModeSchema,
  skillSlotIdSchema,
  type CombatSkillDef,
} from './combat'
import { qualificationProfileSchema, weaponQualificationKeySchema } from './qualifications'
import { statModifierSchema, type StatModifier } from './stats'

export const HEART_METHOD_SLOT_KINDS = ['cultivation', 'combat', 'profession'] as const
export type HeartMethodSlotKind = (typeof HEART_METHOD_SLOT_KINDS)[number]

export const HEART_METHOD_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
export type HeartMethodRarity = (typeof HEART_METHOD_RARITIES)[number]

export const COMBAT_BOX_ARCHETYPES = [
  'unarmed',
  'sword',
  'body',
  'palm',
  'saber',
  'spear_staff',
  'dual_dagger',
  'hidden_flute',
] as const
export type CombatBoxArchetype = (typeof COMBAT_BOX_ARCHETYPES)[number]

export const HEART_METHOD_NODE_KINDS = ['direct_enhancement', 'passive_unlock'] as const
export type HeartMethodNodeKind = (typeof HEART_METHOD_NODE_KINDS)[number]

export const BODY_CHAPTER_IDS = [
  'body_refinement',
  'meridians',
  'nine_turns_qi',
  'five_organs',
] as const
export type BodyChapterId = (typeof BODY_CHAPTER_IDS)[number]

export const NGU_CAN_TRAINING_GAME_IDS = [
  'strength_stone',
  'dexterity_agility',
  'intelligence_comprehension',
  'attunement_elemental',
  'vitality_breath',
] as const
export type NguCanTrainingGameId = (typeof NGU_CAN_TRAINING_GAME_IDS)[number]

export const NGU_CAN_TRAINING_STATUSES = [
  'awarded',
  'practice',
  'capped',
  'failed',
  'expired',
] as const
export type NguCanTrainingStatus = (typeof NGU_CAN_TRAINING_STATUSES)[number]

export const TALENT_CATEGORIES = [
  'combat_offense',
  'combat_defense',
  'cultivation',
  'jianghu',
  'profession',
  'hidden_easter_egg',
] as const
export type TalentCategory = (typeof TALENT_CATEGORIES)[number]

export const MAX_EQUIPPED_TALENTS = 4
export const TRAINING_DAILY_SUCCESS_CAP = 5

export const heartMethodNodeDefSchema = z
  .object({
    nodeId: z.string().min(1),
    kind: z.enum(HEART_METHOD_NODE_KINDS),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    maxLevel: z.number().int().min(1).max(10),
    insightCostByLevel: z.array(z.number().int().nonnegative()).min(1),
    prerequisiteNodeIds: z.array(z.string().min(1)),
    statModifiers: z.array(statModifierSchema),
    skillSlotTarget: skillSlotIdSchema.optional(),
    skillDamageBonusPercent: z.number().finite().optional(),
    cooldownDeltaSec: z.number().finite().optional(),
    unlocksPassiveId: z.string().min(1).optional(),
    branchOnly: z.string().min(1).optional(),
    conditionalAffixIds: z.array(z.string().min(1)).max(4).optional(),
  })
  .strict()
  .superRefine((node, ctx) => {
    if (node.kind === 'passive_unlock' && !node.unlocksPassiveId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unlocksPassiveId'],
        message: 'passive_unlock node must specify unlocksPassiveId',
      })
    }
    if (node.insightCostByLevel.length !== node.maxLevel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['insightCostByLevel'],
        message: 'insightCostByLevel length must match maxLevel',
      })
    }
  })

export type HeartMethodNodeDef = z.infer<typeof heartMethodNodeDefSchema>

export const sharedPassiveDefSchema = z
  .object({
    passiveId: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    tags: z.array(z.string().min(1)).min(1),
    modifiers: z.array(statModifierSchema),
    sectExclusive: z.boolean().optional(),
    requiredSectId: z.string().min(1).nullable().optional(),
    passiveWeight: z.number().int().min(0).max(5).optional(),
    conditionalAffixIds: z.array(z.string().min(1)).max(4).optional(),
  })
  .strict()

export type SharedPassiveDef = z.infer<typeof sharedPassiveDefSchema>

const nguCanBonusPerHourSchema = z
  .object({
    strength: z.number().finite().nonnegative(),
    dexterity: z.number().finite().nonnegative(),
    intelligence: z.number().finite().nonnegative(),
    attunement: z.number().finite().nonnegative(),
    vitality: z.number().finite().nonnegative(),
  })
  .strict()

export const cultivationHeartMethodDefSchema = z
  .object({
    id: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    rarity: z.enum(HEART_METHOD_RARITIES),
    sectExclusive: z.boolean(),
    requiredSectId: z.string().min(1).nullable(),
    insightPerSecond: z.number().finite().nonnegative(),
    nguCanBonusPerMajorChuThien: nguCanBonusPerHourSchema,
  })
  .strict()

export type CultivationHeartMethodDef = z.infer<typeof cultivationHeartMethodDefSchema>

export const combatHeartMethodDefSchema = z
  .object({
    id: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    rarity: z.enum(HEART_METHOD_RARITIES),
    archetype: z.enum(COMBAT_BOX_ARCHETYPES),
    weaponQualification: weaponQualificationKeySchema,
    stanceVisualMode: heroStanceVisualModeSchema.optional(),
    sectExclusive: z.boolean(),
    requiredSectId: z.string().min(1).nullable(),
    maxLevel: z.number().int().min(1).max(30),
    lockedSlots: z.array(skillSlotIdSchema).optional(),
    skills: z.array(combatSkillDefSchema).length(4),
    empoweredSkills: z.array(combatSkillDefSchema).optional(),
    nodes: z.array(heartMethodNodeDefSchema),
  })
  .strict()

export type CombatHeartMethodDef = z.infer<typeof combatHeartMethodDefSchema>

export const professionHeartMethodDefSchema = z
  .object({
    id: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    rarity: z.enum(HEART_METHOD_RARITIES),
    element: z.enum(ELEMENTS),
    maxLevel: z.number().int().min(1).max(30),
    nodes: z.array(heartMethodNodeDefSchema),
  })
  .strict()

export type ProfessionHeartMethodDef = z.infer<typeof professionHeartMethodDefSchema>

export interface CombatBoxExecutorPort {
  readonly archetype: CombatBoxArchetype
  resolveActiveSkills(
    kit: CombatHeartMethodDef,
    nodeLevels: Readonly<Record<string, number>>,
    equippedPassives: readonly SharedPassiveDef[],
  ): readonly CombatSkillDef[]
  aggregateNodeStatModifiers(
    kit: CombatHeartMethodDef,
    nodeLevels: Readonly<Record<string, number>>,
  ): readonly StatModifier[]
}

export const talentDefSchema = z
  .object({
    talentId: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    category: z.enum(TALENT_CATEGORIES),
    weight: z.literal(1),
    isEasterEgg: z.boolean().optional(),
    transformsToTalentId: z.string().min(1).optional(),
    professionElement: z.enum(ELEMENTS).optional(),
    statModifiers: z.array(statModifierSchema),
    combatEffectId: z.string().min(1).optional(),
  })
  .strict()

export type TalentDef = z.infer<typeof talentDefSchema>

export const TECHNIQUE_PROGRESS_RECORD_SCHEMA = z
  .object({
    level: z.number().int().min(1).max(30),
    nodeLevels: z.record(z.string().min(1), z.number().int().min(0).max(10)),
  })
  .strict()

export const bodyChaptersProgressSchema = z
  .object({
    refinementTier: z.number().int().min(0).max(6),
    unlockedMeridianIds: z.array(z.string().min(1)).max(8),
    nineTurnsSteps: z.number().int().min(0).max(36),
    fiveOrgansProgress: z.record(z.string().min(1), z.number().int().min(0).max(3)),
    quanTheEnabled: z.boolean(),
    quanTheProgress: z.number().finite().nonnegative(),
    hiddenExtremeProgress: z.partialRecord(z.enum(REALM_IDS), z.number().int().nonnegative()),
  })
  .strict()

export type BodyChaptersProgress = z.infer<typeof bodyChaptersProgressSchema>

export const nguCanTrainingDailySchema = z
  .object({
    utcDayBucket: z.number().int().nonnegative(),
    successesToday: z.number().int().min(0).max(TRAINING_DAILY_SUCCESS_CAP),
  })
  .strict()

function assertUniqueIds(
  values: readonly string[],
  field: string,
  ctx: z.RefinementCtx,
): void {
  if (new Set(values).size !== values.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must not contain duplicate identifiers`,
    })
  }
}

export const daCauQuyenProgressSchema = z
  .object({
    punchCount: z.number().int().nonnegative(),
    tatteredPageForfeited: z.boolean(),
    thaiHuyenQuestHookUnlocked: z.boolean(),
  })
  .strict()

export type DaCauQuyenProgress = z.infer<typeof daCauQuyenProgressSchema>

export const progressionSliceSchema = z
  .object({
    // Equipped combat kit ID lives exclusively in combatSlice.equippedCombatKitId (single authority).
    equippedHeartMethods: z
      .object({
        cultivationId: z.string().min(1),
        professionId: z.string().min(1).nullable(),
      })
      .strict(),
    ownedCultivationHeartMethodIds: z.array(z.string().min(1)).min(1),
    ownedCombatHeartMethodIds: z.array(z.string().min(1)).min(1),
    ownedProfessionHeartMethodIds: z.array(z.string().min(1)),
    combatTechniqueProgress: z.record(z.string().min(1), TECHNIQUE_PROGRESS_RECORD_SCHEMA),
    professionTechniqueProgress: z.record(z.string().min(1), TECHNIQUE_PROGRESS_RECORD_SCHEMA),
    unlockedPassiveIds: z.array(z.string().min(1)),
    equippedPassiveIds: z.array(z.string().min(1)).max(10),
    lastProfessionSwitchWeekBucket: z.number().int().min(-1),
    completedHiddenBodyRealms: z.array(z.enum(REALM_IDS)).max(6),
    bodyChapters: bodyChaptersProgressSchema,
    nguCanTrainingDaily: nguCanTrainingDailySchema,
    selectedTalentIds: z.array(z.string().min(1)).max(MAX_EQUIPPED_TALENTS),
    pendingBreakthroughTalentChoices: z.array(z.string().min(1)).max(3),
    ordinaryAptitudeStarterSeedRolled: z.boolean(),
    breakthroughHistory: z.partialRecord(
      z.enum(REALM_IDS),
      z
        .object({
          quality: z.enum(['pham', 'huyen', 'dia', 'thien', 'vo_song']),
          equipmentSuppressedCleared: z.boolean(),
        })
        .strict(),
    ),
    activeBreakthroughCheckpoint: z
      .object({
        targetRealmId: z.enum(REALM_IDS),
        phase: z.enum(['mind_demon', 'inner_fire', 'grandmaster_phantom']),
        waveIndex: z.number().int().min(1).max(9),
        equipmentSuppressed: z.boolean(),
      })
      .strict()
      .optional(),
    qualifications: qualificationProfileSchema.optional(),
    daCauQuyen: daCauQuyenProgressSchema.optional(),
  })
  .strict()
  .superRefine((slice, ctx) => {
    assertUniqueIds(slice.ownedCultivationHeartMethodIds, 'ownedCultivationHeartMethodIds', ctx)
    assertUniqueIds(slice.ownedCombatHeartMethodIds, 'ownedCombatHeartMethodIds', ctx)
    assertUniqueIds(slice.ownedProfessionHeartMethodIds, 'ownedProfessionHeartMethodIds', ctx)
    assertUniqueIds(slice.unlockedPassiveIds, 'unlockedPassiveIds', ctx)
    assertUniqueIds(slice.equippedPassiveIds, 'equippedPassiveIds', ctx)
    assertUniqueIds(slice.selectedTalentIds, 'selectedTalentIds', ctx)
    assertUniqueIds(slice.completedHiddenBodyRealms, 'completedHiddenBodyRealms', ctx)

    if (!slice.ownedCultivationHeartMethodIds.includes(slice.equippedHeartMethods.cultivationId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['equippedHeartMethods', 'cultivationId'],
        message: 'Equipped cultivation heart method must be owned',
      })
    }
    if (
      slice.equippedHeartMethods.professionId !== null &&
      !slice.ownedProfessionHeartMethodIds.includes(slice.equippedHeartMethods.professionId)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['equippedHeartMethods', 'professionId'],
        message: 'Equipped profession heart method must be owned',
      })
    }
    const unlockedSet = new Set(slice.unlockedPassiveIds)
    for (let i = 0; i < slice.equippedPassiveIds.length; i += 1) {
      if (!unlockedSet.has(slice.equippedPassiveIds[i]!)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['equippedPassiveIds', i],
          message: `Equipped passive '${slice.equippedPassiveIds[i]!}' is not unlocked`,
        })
      }
    }
  })

export type ProgressionSlice = z.infer<typeof progressionSliceSchema>
