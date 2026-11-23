// Pure TypeScript and Zod contracts for Milestone M4 Natal Weapon (4 stages, 5 grades)
// and 13-character Ming Ji ("Nhat Sinh Nhat Tu") telemetry + inscription.

import { z } from 'zod'
import type { RealmId } from '../foundation/realm'
import type { StatModifier } from './stats'

export const NATAL_WEAPON_TYPES = ['sword', 'blade', 'gauntlet', 'staff', 'seal'] as const
export type NatalWeaponType = (typeof NATAL_WEAPON_TYPES)[number]

export const NATAL_WEAPON_GRADES = ['pham', 'linh', 'dia', 'thien', 'tien'] as const
export type NatalWeaponGrade = (typeof NATAL_WEAPON_GRADES)[number]

export const NATAL_WEAPON_PATHS = ['attack', 'defense', 'control'] as const
export type NatalWeaponPath = (typeof NATAL_WEAPON_PATHS)[number]

export const MING_JI_CHARACTER_IDS = [
  'chien',
  'kiem',
  'the',
  'tam',
  'tinh',
  'khi',
  'khoang',
  'lam',
  'thao',
  'dan',
  'tuu',
  'tieu',
  'hiep',
] as const
export type MingJiCharacterId = (typeof MING_JI_CHARACTER_IDS)[number]

export const MING_JI_CATEGORIES = ['combat', 'profession', 'jianghu'] as const
export type MingJiCategory = (typeof MING_JI_CATEGORIES)[number]

export const MAX_NATAL_WEAPON_STAGE = 4
export const MAX_NATAL_WEAPON_LEVEL = 12

export const mingJiTelemetryCountersSchema = z
  .object({
    damageByElement: z
      .object({
        physical: z.number().finite().nonnegative(),
        metal: z.number().finite().nonnegative(),
        wood: z.number().finite().nonnegative(),
        water: z.number().finite().nonnegative(),
        fire: z.number().finite().nonnegative(),
        earth: z.number().finite().nonnegative(),
      })
      .strict(),
    reactionsTriggered: z.number().int().nonnegative(),
    wardAbsorbed: z.number().finite().nonnegative(),
    directHpLost: z.number().finite().nonnegative(),
    effectiveHeal: z.number().finite().nonnegative(),
    killsTotal: z.number().int().nonnegative(),
    professionCraftsByElement: z
      .object({
        metal: z.number().int().nonnegative(),
        wood: z.number().int().nonnegative(),
        water: z.number().int().nonnegative(),
        fire: z.number().int().nonnegative(),
        earth: z.number().int().nonnegative(),
      })
      .strict(),
    convoysCompleted: z.number().int().nonnegative(),
    sectDutiesCompleted: z.number().int().nonnegative(),
    lethalGuardsTriggered: z.number().int().nonnegative(),
  })
  .strict()

export type MingJiTelemetryCounters = z.infer<typeof mingJiTelemetryCountersSchema>

export const natalWeaponSliceSchema = z
  .object({
    weaponType: z.enum(NATAL_WEAPON_TYPES),
    selectedPath: z.enum(NATAL_WEAPON_PATHS),
    stage: z.number().int().min(1).max(MAX_NATAL_WEAPON_STAGE),
    level: z.number().int().min(1).max(MAX_NATAL_WEAPON_LEVEL),
    exp: z.number().finite().nonnegative(),
    grade: z.enum(NATAL_WEAPON_GRADES),
    inscribedCharacterId: z.enum(MING_JI_CHARACTER_IDS).nullable(),
    inscribedAtMs: z.number().finite().nonnegative().nullable(),
    telemetry: mingJiTelemetryCountersSchema,
  })
  .strict()
  .superRefine((slice, ctx) => {
    if (slice.stage < 3 && slice.inscribedCharacterId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['inscribedCharacterId'],
        message: 'Permanent Ming Ji inscription requires Natal Weapon stage >= 3',
      })
    }
    if (slice.inscribedCharacterId !== null && slice.inscribedAtMs === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['inscribedAtMs'],
        message: 'Inscribed Natal Weapon must record inscribedAtMs timestamp',
      })
    }
  })

export type NatalWeaponSlice = z.infer<typeof natalWeaponSliceSchema>

export const natalWeaponVisualSchema = z
  .object({
    weaponType: z.enum(NATAL_WEAPON_TYPES),
    stage: z.number().int().min(1).max(MAX_NATAL_WEAPON_STAGE),
  })
  .strict()

export interface NatalWeaponArchetypeDef {
  readonly weaponType: NatalWeaponType
  readonly nameKey: string
  readonly descriptionKey: string
  readonly biasStat: StatModifier['stat']
}

export interface NatalWeaponStageSpec {
  readonly stage: 1 | 2 | 3 | 4
  readonly nameKey: string
  readonly minRealmId: RealmId
  readonly minLevel: number
  readonly materialCosts: Readonly<Record<string, number>>
  readonly unlocksLethalGuard: boolean
  readonly unlocksFollowVisual: boolean
  readonly unlocksSpiritStrike: boolean
  readonly mingJiPreviewFraction: number
}

export interface NatalWeaponGradeSpec {
  readonly grade: NatalWeaponGrade
  readonly nameKey: string
  readonly statMultiplier: number
  readonly upgradeStoneId: 'doan_bao_thach'
  readonly upgradeStoneCost: number | null
}

export interface MingJiInscriptionDef {
  readonly characterId: MingJiCharacterId
  readonly glyph: string
  readonly category: MingJiCategory
  readonly nameKey: string
  readonly descriptionKey: string
  readonly statModifiers: readonly StatModifier[]
}

export interface MingJiCandidateScore {
  readonly characterId: MingJiCharacterId
  readonly score: number
  readonly category: MingJiCategory
}
