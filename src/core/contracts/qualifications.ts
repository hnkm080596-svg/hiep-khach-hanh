// Pure TypeScript and Zod contracts for Tier 1 Weapon (6) x Wu Xing (5) Qualifications.
// Additive optional progression slice field keeping legacy Save v1 payloads 100% compatible.

import { z } from 'zod'
import { ELEMENTS, type ElementType } from '../foundation/element'
import type { RealmId } from '../foundation/realm'

export const WEAPON_QUALIFICATION_KEYS = [
  'fist',
  'sword',
  'saber',
  'spear_staff',
  'dual_dagger',
  'hidden_flute',
] as const

export const weaponQualificationKeySchema = z.enum(WEAPON_QUALIFICATION_KEYS)
export type WeaponQualificationKey = z.infer<typeof weaponQualificationKeySchema>

export const ELEMENT_QUALIFICATION_KEYS = ELEMENTS
export type ElementQualificationKey = ElementType

const MAX_QUALIFICATION_VALUE = 5_000

export const QUALIFICATION_CAP_BY_REALM: Readonly<Record<RealmId, number>> = {
  postnatal: 50,
  innate: 150,
  grandmaster: 400,
  great_grandmaster: 1_000,
  martial_sovereign: 2_500,
  martial_monarch: 5_000,
}

const qualificationValueSchema = z.number().finite().min(0).max(MAX_QUALIFICATION_VALUE)

const weaponQualificationsSchema = z
  .object({
    fist: qualificationValueSchema,
    sword: qualificationValueSchema,
    saber: qualificationValueSchema,
    spear_staff: qualificationValueSchema,
    dual_dagger: qualificationValueSchema,
    hidden_flute: qualificationValueSchema,
  })
  .strict()

const elementQualificationsSchema = z
  .object({
    wood: qualificationValueSchema,
    fire: qualificationValueSchema,
    earth: qualificationValueSchema,
    metal: qualificationValueSchema,
    water: qualificationValueSchema,
  })
  .strict()

export const qualificationProfileSchema = z
  .object({
    weapons: weaponQualificationsSchema,
    elements: elementQualificationsSchema,
  })
  .strict()

export type QualificationProfile = z.infer<typeof qualificationProfileSchema>

export const qualificationRequirementSchema = z
  .object({
    weapon: weaponQualificationKeySchema.optional(),
    minWeapon: qualificationValueSchema.optional(),
    element: z.enum(ELEMENTS).optional(),
    minElement: qualificationValueSchema.optional(),
  })
  .strict()

export type QualificationRequirement = z.infer<typeof qualificationRequirementSchema>

export function createDefaultQualificationProfile(): QualificationProfile {
  return {
    weapons: {
      fist: 0,
      sword: 0,
      saber: 0,
      spear_staff: 0,
      dual_dagger: 0,
      hidden_flute: 0,
    },
    elements: {
      wood: 0,
      fire: 0,
      earth: 0,
      metal: 0,
      water: 0,
    },
  }
}

export function resolveQualificationProfile(
  profile?: QualificationProfile,
): QualificationProfile {
  if (!profile) return createDefaultQualificationProfile()
  return {
    weapons: { ...profile.weapons },
    elements: { ...profile.elements },
  }
}
