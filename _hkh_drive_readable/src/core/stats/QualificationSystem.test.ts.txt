// Unit tests for Tier 1 Weapon (6) x Wu Xing (5) Qualifications:
// realm caps, Specialization Bonus (<= +20%), Hyperbolic Same-Style Dissolve (<= 25%),
// zero skill-swap lock, and Save v1 default fallback.

import { describe, expect, it } from 'vitest'
import {
  ELEMENT_QUALIFICATION_KEYS,
  GLOBAL_QUALIFICATION_CAP,
  WEAPON_QUALIFICATION_KEYS,
  createDefaultQualificationProfile,
  qualificationProfileSchema,
  resolveQualificationProfile,
} from '../contracts/qualifications'
import {
  QUALIFICATION_DISSOLVE_CAP,
  QUALIFICATION_SPECIALIZATION_CAP,
  applyQualificationGains,
  computeSameStyleDissolveReduction,
  computeSpecializationBonus,
  getGlobalQualificationCap,
  meetsQualificationRequirement,
  resolveArchetypeWeaponQualification,
} from './QualificationSystem'

describe('Tier 1: Weapon (6) x Wu Xing (5) Qualifications', () => {
  it('defines exact 6 weapon and 5 Wu Xing canonical keys with unified global cap 2-decimal gains', () => {
    expect(WEAPON_QUALIFICATION_KEYS).toEqual([
      'fist',
      'sword',
      'saber',
      'spear_staff',
      'dual_dagger',
      'hidden_flute',
    ])
    expect(ELEMENT_QUALIFICATION_KEYS).toEqual(['metal', 'wood', 'water', 'fire', 'earth'])

    const fresh = createDefaultQualificationProfile()
    expect(qualificationProfileSchema.safeParse(fresh).success).toBe(true)
    expect(resolveQualificationProfile(undefined)).toEqual(fresh)

    const gained = applyQualificationGains({
      profile: fresh,
      weaponDeltas: { sword: 12.345, fist: 99_999 },
      elementDeltas: { earth: 40.5, metal: 99_999 },
    })
    expect(gained.weapons.sword).toBe(12.35)
    expect(gained.weapons.fist).toBe(GLOBAL_QUALIFICATION_CAP)
    expect(gained.elements.earth).toBe(40.5)
    expect(gained.elements.metal).toBe(getGlobalQualificationCap())

    const moreSword = applyQualificationGains({
      profile: gained,
      weaponDeltas: { sword: 200 },
    })
    expect(moreSword.weapons.sword).toBe(212.35)
  })

  it('computes bounded Specialization Bonus (<= +20%) without locking untrained weapon swaps', () => {
    expect(computeSpecializationBonus({ weaponQualification: 0, elementQualification: 0 })).toBe(0)
    const mid = computeSpecializationBonus({
      weaponQualification: 60,
      elementQualification: 40,
      zoneTierIndex: 1,
    })
    expect(mid).toBeGreaterThan(0)
    expect(mid).toBeLessThan(QUALIFICATION_SPECIALIZATION_CAP)

    const extreme = computeSpecializationBonus({
      weaponQualification: 1_000_000,
      elementQualification: 1_000_000,
      zoneTierIndex: 0,
    })
    expect(extreme).toBeLessThanOrEqual(QUALIFICATION_SPECIALIZATION_CAP)
    expect(extreme).toBeGreaterThan(0.19)

    expect(resolveArchetypeWeaponQualification('sword')).toBe('sword')
    expect(resolveArchetypeWeaponQualification('unarmed')).toBe('fist')
    expect(resolveArchetypeWeaponQualification('unarmed', 'hidden_flute')).toBe('hidden_flute')
  })

  it('computes Hyperbolic Same-Style Dissolve (<= 25%) only when defender outclasses attacker', () => {
    expect(
      computeSameStyleDissolveReduction({ defenderQualification: 80, attackerQualification: 100 }),
    ).toBe(0)
    expect(
      computeSameStyleDissolveReduction({ defenderQualification: 100, attackerQualification: 100 }),
    ).toBe(0)

    const moderate = computeSameStyleDissolveReduction({
      defenderQualification: 160,
      attackerQualification: 60,
      zoneTierIndex: 1,
    })
    expect(moderate).toBeCloseTo(0.25 * (100 / 200), 6)

    const extreme = computeSameStyleDissolveReduction({
      defenderQualification: 100_000,
      attackerQualification: 0,
      zoneTierIndex: 0,
    })
    expect(extreme).toBeLessThanOrEqual(QUALIFICATION_DISSOLVE_CAP)
    expect(extreme).toBeGreaterThan(0.24)
  })

  it('evaluates qualification threshold requirements cleanly for Dual-Seal affixes', () => {
    const profile = applyQualificationGains({
      weaponDeltas: { sword: 120 },
      elementDeltas: { earth: 80 },
    })
    expect(meetsQualificationRequirement(profile, { weapon: 'sword', minWeapon: 120 })).toBe(true)
    expect(meetsQualificationRequirement(profile, { weapon: 'sword', minWeapon: 121 })).toBe(false)
    expect(
      meetsQualificationRequirement(profile, { weapon: 'sword', minWeapon: 120, element: 'earth', minElement: 80 }),
    ).toBe(true)
    expect(meetsQualificationRequirement(undefined, { weapon: 'sword', minWeapon: 1 })).toBe(false)
    expect(meetsQualificationRequirement(undefined, undefined)).toBe(true)
  })
})
