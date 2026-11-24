// Pure TypeScript and Zod contracts for Tier 4 Dual-Seal Conditional Affixes
// (targetSeal x selfStack) with mandatory clock-driven ICD >= 2.0s and zero sectId branching.

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'
import { skillSlotIdSchema } from './combat'
import { qualificationRequirementSchema } from './qualifications'
import { statModifierSchema } from './stats'

export const MIN_DUAL_SEAL_ICD_SECONDS = 2.0

const DUAL_SEAL_TRIGGER_EVENTS = [
  'on_hit',
  'on_crit',
  'on_agile_cast',
  'on_skill_cast',
  'on_reaction_triggered',
  'on_damage_taken',
  'on_ward_break',
] as const

const dualSealTriggerEventSchema = z.enum(DUAL_SEAL_TRIGGER_EVENTS)
export type DualSealTriggerEvent = z.infer<typeof dualSealTriggerEventSchema>

const dualSealPayoffSchema = z
  .object({
    bonusDamageMightRatio: z.number().finite().min(0).max(1.5).optional(),
    bonusDamageElement: z.enum(ELEMENTS).optional(),
    shieldWardMaxHpRatio: z.number().finite().min(0).max(0.25).optional(),
    restoreMpMaxRatio: z.number().finite().min(0).max(0.25).optional(),
    targetMpDrainMaxRatio: z.number().finite().min(0).max(0.15).optional(),
    cooldownReduceSlot: skillSlotIdSchema.optional(),
    cooldownReduceSec: z.number().finite().min(0).max(3).optional(),
    healCutFraction: z.number().finite().min(0).max(0.5).optional(),
    slowFraction: z.number().finite().min(0).max(0.4).optional(),
    buffDurationSec: z.number().finite().min(0).max(8).optional(),
    buffModifiers: z.array(statModifierSchema).max(4).optional(),
  })
  .strict()

export const dualSealAffixDefSchema = z
  .object({
    affixId: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    tags: z.array(z.string().min(1)).min(1),
    buildStackOnEvent: dualSealTriggerEventSchema,
    triggerEvent: dualSealTriggerEventSchema,
    requiredTargetSeal: z.enum(ELEMENTS),
    requiredTargetSealStacks: z.number().int().min(1).max(10),
    selfStackId: z.string().min(1),
    requiredSelfStacks: z.number().int().min(1).max(10),
    maxSelfStacks: z.number().int().min(1).max(10),
    consumeSelfStacks: z.number().int().min(0).max(10),
    selfStackDecaySec: z.number().finite().positive().max(30),
    icdSeconds: z.number().finite().min(MIN_DUAL_SEAL_ICD_SECONDS).max(30),
    qualificationRequirement: qualificationRequirementSchema.optional(),
    maxTargetMpRatio: z.number().finite().min(0).max(1).optional(),
    payoff: dualSealPayoffSchema,
  })
  .strict()
  .superRefine((affix, ctx) => {
    if (affix.requiredSelfStacks > affix.maxSelfStacks) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['requiredSelfStacks'],
        message: 'requiredSelfStacks cannot exceed maxSelfStacks',
      })
    }
    if (affix.consumeSelfStacks > affix.requiredSelfStacks) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['consumeSelfStacks'],
        message: 'consumeSelfStacks cannot exceed requiredSelfStacks',
      })
    }
  })

export type DualSealAffixDef = z.infer<typeof dualSealAffixDefSchema>
