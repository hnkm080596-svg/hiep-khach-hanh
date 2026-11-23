// Pure TypeScript and Zod contracts for Martial Sect System (Sectless + Betrayal + Save v1 sectSlice).

import { z } from 'zod'

const sectTrialProgressSchema = z
  .object({
    stepsCompleted: z.number().int().nonnegative(),
    completed: z.boolean(),
    selectedBranch: z.string().min(1).optional(),
  })
  .strict()

const sectBetrayalRecordSchema = z
  .object({
    sectId: z.string().min(1),
    betrayedAtMs: z.number().finite().nonnegative(),
    reason: z.enum(['voluntary', 'expelled']),
    revokedHeartMethodIds: z.array(z.string().min(1)),
    revokedPassiveIds: z.array(z.string().min(1)),
  })
  .strict()

function assertUniqueStrings(values: readonly string[], field: string, ctx: z.RefinementCtx): void {
  if (new Set(values).size !== values.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must not contain duplicate identifiers`,
    })
  }
}

export const sectSliceSchema = z
  .object({
    activeSectId: z.string().min(1).nullable(),
    satKhi: z.number().finite().nonnegative(),
    contribution: z.number().finite().nonnegative(),
    rankId: z.string().min(1).nullable(),
    trialProgressBySect: z.record(z.string().min(1), sectTrialProgressSchema),
    betrayalRecords: z.array(sectBetrayalRecordSchema),
    rejoinCooldownUntilMs: z.number().finite().nonnegative(),
    sectStateById: z.record(z.string().min(1), z.record(z.string().min(1), z.unknown())),
    lockedSectHeartMethodIds: z.array(z.string().min(1)),
    lockedSectPassiveIds: z.array(z.string().min(1)),
  })
  .strict()
  .superRefine((slice, ctx) => {
    assertUniqueStrings(slice.lockedSectHeartMethodIds, 'lockedSectHeartMethodIds', ctx)
    assertUniqueStrings(slice.lockedSectPassiveIds, 'lockedSectPassiveIds', ctx)
    if (slice.activeSectId === null && slice.rankId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rankId'],
        message: 'Sectless character (activeSectId = null) must have rankId = null',
      })
    }
  })

export type SectSlice = z.infer<typeof sectSliceSchema>

export interface SectCombatGaugeSnapshot {
  readonly sectId: string | null
  readonly gaugeNameKey: string
  readonly stateId: string
  readonly primaryValue: number
  readonly secondaryValue: number
  readonly capValue: number
  readonly marginValue: number
  readonly damageReductionFraction: number
  readonly healingEffectivenessMultiplier: number
  readonly critDamagePenaltyFraction: number
  readonly skillHpDrainFraction: number
  readonly blocksAlcoholConsumables: boolean
  readonly blocksConvoyPk: boolean
}

export interface SectActionOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly sectId?: string | null
  readonly rankId?: string | null
  readonly contribution?: number
  readonly revokedIds?: readonly string[]
  readonly gauge?: SectCombatGaugeSnapshot
}
