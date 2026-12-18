// Unit tests for Wave 36 hero locomotion: injured idle (< 30% HP), relaxed idle pool hygiene, and flute/dagger weapon mapping.

import { describe, expect, it } from 'vitest'
import {
  HERO_DAGGER_WEAPON_ID,
  HERO_FLUTE_WEAPON_ID,
  HERO_INJURED_IDLE_CLIP,
  isHeroLowHpInjured,
  RELAXED_IDLE_CLIPS,
  resolveHeroVisualState,
  Ws3dHeroRelaxedIdleRoller,
} from './ws3dHeroLocomotion'

describe('ws3dHeroLocomotion injured idle and flute/dagger weapon mapping', () => {
  it('excludes idle_relaxed_03 (hunched injured clip) and duplicate idle_relaxed_02 from RELAXED_IDLE_CLIPS', () => {
    expect(HERO_INJURED_IDLE_CLIP).toBe('idle_relaxed_03')
    expect((RELAXED_IDLE_CLIPS as readonly string[]).includes('idle_relaxed_03')).toBe(false)
    expect((RELAXED_IDLE_CLIPS as readonly string[]).includes('idle_relaxed_02')).toBe(false)
    expect(new Set(RELAXED_IDLE_CLIPS).size).toBe(RELAXED_IDLE_CLIPS.length)

    let seed = 0
    const roller = new Ws3dHeroRelaxedIdleRoller(() => {
      seed = (seed + 0.17) % 1
      return seed
    })
    for (let t = 0; t < 30; t += 1) {
      const clip = roller.step(true, t * 8)
      expect(clip).not.toBe('idle_relaxed_03')
      expect(clip).not.toBe('idle_relaxed_02')
    }
  })

  it('activates HERO_INJURED_IDLE_CLIP strictly when alive and hp / maxHp < 0.30 while idle (never during walk/run/rest)', () => {
    expect(isHeroLowHpInjured(29, 100, true)).toBe(true)
    expect(isHeroLowHpInjured(30, 100, true)).toBe(false)
    expect(isHeroLowHpInjured(0, 100, true)).toBe(false)
    expect(isHeroLowHpInjured(15, 100, false)).toBe(false)
    expect(isHeroLowHpInjured(10, 0, true)).toBe(false)

    // Out-of-combat injured idle plays idle_relaxed_03, while walking/running/resting keep normal locomotion.
    expect(
      resolveHeroVisualState('idle', 'sword', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
        inCombat: false,
        relaxedIdleClip: 'idle_relaxed_01',
        lowHpInjured: true,
      }).heroCelPose,
    ).toBe(HERO_INJURED_IDLE_CLIP)

    expect(
      resolveHeroVisualState('walk', 'sword', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
        inCombat: false,
        lowHpInjured: true,
      }).heroCelPose,
    ).toBe('walk_relaxed')

    expect(
      resolveHeroVisualState('rest', 'sword', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
        inCombat: false,
        lowHpInjured: true,
      }).heroCelPose,
    ).toBe('drill_noi_cong')

    // In-combat idle when low HP also defaults to HERO_INJURED_IDLE_CLIP.
    expect(
      resolveHeroVisualState('idle', 'saber', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
        inCombat: true,
        battleStanceId: 'saber_shoulder',
        lowHpInjured: true,
      }).heroCelPose,
    ).toBe(HERO_INJURED_IDLE_CLIP)
  })

  it('equips wp_flute (single hand) for hidden_flute and keeps dual_dagger/hidden_weapon hands concealed', () => {
    const flute = resolveHeroVisualState('idle', 'hidden_flute', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
      inCombat: true,
    })
    expect(flute.activeModularWeaponId).toBe(HERO_FLUTE_WEAPON_ID)
    expect(flute.offhandSwordVisible).toBe(false)
    expect(flute.offhandModularWeaponId).toBeNull()

    const dagger = resolveHeroVisualState('idle', 'dual_dagger', 'wp4002a_staff', 'wp3001a_saber', 'wp2001a_sword', undefined, {
      inCombat: true,
    })
    expect(dagger.activeModularWeaponId).toBeNull()
    expect(dagger.offhandSwordVisible).toBe(false)
    expect(dagger.offhandModularWeaponId).toBeNull()
    expect(dagger.weaponVisible).toBe(false)
    expect(HERO_DAGGER_WEAPON_ID).toBe('wp_dagger')
  })
})
