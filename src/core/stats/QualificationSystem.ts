// Pure deterministic Tier 1 Weapon (6) x Wu Xing (5) Qualification scaling helpers.
// Grants bounded Specialization Bonus (<= +20%) and Hyperbolic Same-Style Dissolve (<= 25%)
// while never locking combat heart method or skill swapping.

import type { CombatBoxArchetype } from '../contracts/progression'
import {
  ELEMENT_QUALIFICATION_KEYS,
  QUALIFICATION_CAP_BY_REALM,
  WEAPON_QUALIFICATION_KEYS,
  resolveQualificationProfile,
  type ElementQualificationKey,
  type QualificationProfile,
  type QualificationRequirement,
  type WeaponQualificationKey,
} from '../contracts/qualifications'
import type { RealmId } from '../foundation/realm'
import { computeHyperbolicRate } from './HyperbolicRating'

export const QUALIFICATION_SPECIALIZATION_CAP = 0.2
export const QUALIFICATION_DISSOLVE_CAP = 0.25

const ELEMENT_SPECIALIZATION_WEIGHT = 0.5
const QUALIFICATION_K_BY_TIER: readonly number[] = [30, 100, 300, 800, 2_000, 4_000]

const ARCHETYPE_TO_WEAPON_QUALIFICATION: Readonly<
  Record<CombatBoxArchetype, WeaponQualificationKey>
> = {
  unarmed: 'fist',
  palm: 'fist',
  body: 'fist',
  sword: 'sword',
  saber: 'saber',
  spear_staff: 'spear_staff',
  dual_dagger: 'dual_dagger',
  hidden_flute: 'hidden_flute',
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function clampNonNegativeFinite(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return 0
  }
  return value
}

export function getQualificationCapForRealm(realmId: RealmId): number {
  return QUALIFICATION_CAP_BY_REALM[realmId]
}

function getQualificationScaleK(zoneTierIndex = 0): number {
  const safeIdx = Number.isFinite(zoneTierIndex)
    ? Math.max(0, Math.min(QUALIFICATION_K_BY_TIER.length - 1, Math.trunc(zoneTierIndex)))
    : 0
  return QUALIFICATION_K_BY_TIER[safeIdx] ?? QUALIFICATION_K_BY_TIER[0]!
}

export function resolveArchetypeWeaponQualification(
  archetype: CombatBoxArchetype,
  explicit?: WeaponQualificationKey,
): WeaponQualificationKey {
  return explicit ?? ARCHETYPE_TO_WEAPON_QUALIFICATION[archetype]
}

export function isMeleeWeaponQualification(weaponKey: WeaponQualificationKey): boolean {
  return weaponKey !== 'hidden_flute'
}

export function inferWeaponQualificationFromTemplateId(templateId: string): WeaponQualificationKey {
  const lower = templateId.toLowerCase()
  if (lower.includes('dao') || lower.includes('blade') || lower.includes('saber')) return 'saber'
  if (lower.includes('jian') || lower.includes('kiem') || lower.includes('sword')) return 'sword'
  if (
    lower.includes('bong') ||
    lower.includes('thuong') ||
    lower.includes('staff') ||
    lower.includes('spear')
  ) {
    return 'spear_staff'
  }
  if (lower.includes('chuy') || lower.includes('trao') || lower.includes('dagger')) return 'dual_dagger'
  if (
    lower.includes('tieu') ||
    lower.includes('cham') ||
    lower.includes('flute') ||
    lower.includes('dart')
  ) {
    return 'hidden_flute'
  }
  return 'sword'
}

export function isWeaponCompatibleWithSkill(
  equippedWeapon: WeaponQualificationKey,
  requiredWeapon: WeaponQualificationKey,
): boolean {
  return equippedWeapon === requiredWeapon
}

export function applyQualificationGains(input: {
  readonly profile?: QualificationProfile
  readonly realmId: RealmId
  readonly weaponDeltas?: Partial<Readonly<Record<WeaponQualificationKey, number>>>
  readonly elementDeltas?: Partial<Readonly<Record<ElementQualificationKey, number>>>
}): QualificationProfile {
  const next = resolveQualificationProfile(input.profile)
  const cap = getQualificationCapForRealm(input.realmId)

  if (input.weaponDeltas) {
    for (const key of WEAPON_QUALIFICATION_KEYS) {
      const delta = input.weaponDeltas[key]
      if (delta === undefined || !Number.isFinite(delta) || delta <= 0) continue
      next.weapons[key] = round2(Math.min(cap, Math.max(0, next.weapons[key] + delta)))
    }
  }
  if (input.elementDeltas) {
    for (const key of ELEMENT_QUALIFICATION_KEYS) {
      const delta = input.elementDeltas[key]
      if (delta === undefined || !Number.isFinite(delta) || delta <= 0) continue
      next.elements[key] = round2(Math.min(cap, Math.max(0, next.elements[key] + delta)))
    }
  }
  return next
}

// Computes bounded Specialization Bonus in [0, 0.20]; zero qualification yields 0 bonus (never locks skills).
export function computeSpecializationBonus(input: {
  readonly weaponQualification?: number
  readonly elementQualification?: number
  readonly zoneTierIndex?: number
}): number {
  const weaponVal = clampNonNegativeFinite(input.weaponQualification)
  const elementVal = clampNonNegativeFinite(input.elementQualification)
  const effectiveScore = weaponVal + elementVal * ELEMENT_SPECIALIZATION_WEIGHT
  if (effectiveScore <= 0) return 0
  const kQual = getQualificationScaleK(input.zoneTierIndex)
  const bonus = computeHyperbolicRate(effectiveScore, QUALIFICATION_SPECIALIZATION_CAP, kQual)
  return Math.min(QUALIFICATION_SPECIALIZATION_CAP, Math.max(0, bonus))
}

// Computes bounded Hyperbolic Same-Style Dissolve damage reduction in [0, 0.25] when defender outclasses attacker.
export function computeSameStyleDissolveReduction(input: {
  readonly defenderQualification?: number
  readonly attackerQualification?: number
  readonly zoneTierIndex?: number
}): number {
  const defenderVal = clampNonNegativeFinite(input.defenderQualification)
  const attackerVal = clampNonNegativeFinite(input.attackerQualification)
  const advantage = defenderVal - attackerVal
  if (advantage <= 0) return 0
  const kQual = getQualificationScaleK(input.zoneTierIndex)
  const reduction = computeHyperbolicRate(advantage, QUALIFICATION_DISSOLVE_CAP, kQual)
  return Math.min(QUALIFICATION_DISSOLVE_CAP, Math.max(0, reduction))
}

export function meetsQualificationRequirement(
  profile: QualificationProfile | undefined,
  requirement: QualificationRequirement | undefined,
): boolean {
  if (!requirement) return true
  const resolved = resolveQualificationProfile(profile)
  if (requirement.weapon && requirement.minWeapon !== undefined) {
    if (resolved.weapons[requirement.weapon] < requirement.minWeapon) {
      return false
    }
  }
  if (requirement.element && requirement.minElement !== undefined) {
    if (resolved.elements[requirement.element] < requirement.minElement) {
      return false
    }
  }
  return true
}
