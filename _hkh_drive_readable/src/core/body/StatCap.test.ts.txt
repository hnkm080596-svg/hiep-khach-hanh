import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS, FIVE_BASE_STAT_EXTREME_MAX } from '../contracts/stats'
import {
  applyCappedNguCanGains,
  getEffectiveMainStatCap,
  roundStat2Decimal,
} from './StatCap'

describe('StatCap: global safety ceiling (Phuong An 2, zero per-realm caps)', () => {
  it('uses unified global safety ceiling regardless of realmId', () => {
    expect(getEffectiveMainStatCap('postnatal', 0)).toBe(FIVE_BASE_STAT_EXTREME_MAX)
    expect(getEffectiveMainStatCap('innate', 2)).toBe(FIVE_BASE_STAT_EXTREME_MAX)
    expect(getEffectiveMainStatCap('great_grandmaster', 99)).toBe(FIVE_BASE_STAT_EXTREME_MAX)
  })

  it('preserves 2-decimal precision without intermediate realm walls when applying Ngu Can gains', () => {
    expect(roundStat2Decimal(12.345)).toBe(12.35)
    const { nextStats, appliedDelta } = applyCappedNguCanGains(
      { ...DEFAULT_FIVE_BASE_STATS, strength: 19.75 },
      { strength: 0.6, dexterity: 0.15 },
      'postnatal',
      0,
    )
    expect(nextStats.strength).toBe(20.35)
    expect(appliedDelta.strength).toBe(0.6)
    expect(nextStats.dexterity).toBe(10.15)
    expect(appliedDelta.dexterity).toBe(0.15)
  })
})
