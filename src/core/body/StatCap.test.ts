import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import {
  applyCappedNguCanGains,
  getBaseStatCapForRealm,
  getEffectiveMainStatCap,
  roundStat2Decimal,
} from './StatCap'

describe('StatCap: per-realm x10 caps, hidden extreme bonus, and 2-decimal precision', () => {
  it('enforces 20/100/1000/10000 base caps and +10% per hidden extreme realm up to 14000', () => {
    expect(getBaseStatCapForRealm('postnatal')).toBe(20)
    expect(getBaseStatCapForRealm('innate')).toBe(100)
    expect(getBaseStatCapForRealm('grandmaster')).toBe(1_000)
    expect(getBaseStatCapForRealm('great_grandmaster')).toBe(10_000)

    expect(getEffectiveMainStatCap('postnatal', 1)).toBe(22)
    expect(getEffectiveMainStatCap('innate', 2)).toBe(120)
    expect(getEffectiveMainStatCap('grandmaster', 3)).toBe(1_300)
    expect(getEffectiveMainStatCap('great_grandmaster', 4)).toBe(14_000)
    expect(getEffectiveMainStatCap('great_grandmaster', 99)).toBe(14_000)
  })

  it('preserves 2-decimal precision without integer truncation when capping Ngu Can gains', () => {
    expect(roundStat2Decimal(12.345)).toBe(12.35)
    const { nextStats, appliedDelta } = applyCappedNguCanGains(
      { ...DEFAULT_FIVE_BASE_STATS, strength: 19.75 },
      { strength: 0.6, dexterity: 0.15 },
      'postnatal',
      0,
    )
    expect(nextStats.strength).toBe(20)
    expect(appliedDelta.strength).toBe(0.25)
    expect(nextStats.dexterity).toBe(10.15)
    expect(appliedDelta.dexterity).toBe(0.15)
  })
})
