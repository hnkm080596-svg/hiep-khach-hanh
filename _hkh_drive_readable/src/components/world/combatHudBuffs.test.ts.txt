// Unit tests for Concept B combatHudBuffs newest-first 6/row x 3-row (18 cap) partitioning.
import { describe, expect, it } from 'vitest'
import {
  buildCombatHudMedallions,
  formatCompactBuffDuration,
  HUD_BUFF_MAX_ROWS,
  HUD_BUFF_ROW_MAX,
  HUD_BUFF_TOTAL_CAP,
  partitionMedallionRows,
  sortAndCapHudMedallions,
  type HudStatusMedallion,
} from './combatHudBuffs'

function makeMedallion(
  index: number,
  activatedAtMs: number,
  appliedOrder = index,
  kind: 'buff' | 'debuff' = 'buff',
): HudStatusMedallion {
  return {
    id: `m-${index}`,
    testId: `buff-chip-${index}`,
    kind,
    category: kind === 'debuff' ? 'poison' : 'wine',
    iconUrl: '/assets/ui/wuxia-ui/hud-v3/medallion-buff-wine@2x.png',
    label: `Effect ${index}`,
    tooltip: `Effect ${index}`,
    remainingText: '1m',
    activatedAtMs,
    appliedOrder,
  }
}

describe('combatHudBuffs', () => {
  it('formats minutes and seconds compactly', () => {
    expect(formatCompactBuffDuration(1799)).toBe('29m')
    expect(formatCompactBuffDuration(60)).toBe('1m')
    expect(formatCompactBuffDuration(14)).toBe('14s')
    expect(formatCompactBuffDuration(0.2)).toBe('1s')
  })

  it('sorts newest-first and drops oldest items past 18', () => {
    const items = Array.from({ length: 24 }, (_, idx) =>
      makeMedallion(idx + 1, 10_000 + (idx + 1) * 1_000, idx + 1),
    )
    const sorted = sortAndCapHudMedallions(items)
    expect(sorted).toHaveLength(HUD_BUFF_TOTAL_CAP)
    expect(sorted[0]?.id).toBe('m-24')
    expect(sorted[17]?.id).toBe('m-7')
    expect(sorted.some((item) => item.id === 'm-1' || item.id === 'm-6')).toBe(false)
  })

  it('breaks equal timestamp ties using appliedOrder newest-first', () => {
    const a = makeMedallion(1, 50_000, 2)
    const b = makeMedallion(2, 50_000, 9)
    const c = makeMedallion(3, 50_000, 5)
    const sorted = sortAndCapHudMedallions([a, b, c])
    expect(sorted.map((item) => item.id)).toEqual(['m-2', 'm-3', 'm-1'])
  })

  it('partitions into at most 6 medallions per row across 3 rows (18 max)', () => {
    const items = Array.from({ length: 22 }, (_, idx) =>
      makeMedallion(idx + 1, 20_000 + idx * 500, idx),
    )
    const rows = partitionMedallionRows(items)
    expect(rows).toHaveLength(HUD_BUFF_MAX_ROWS)
    expect(rows[0]).toHaveLength(HUD_BUFF_ROW_MAX)
    expect(rows[1]).toHaveLength(HUD_BUFF_ROW_MAX)
    expect(rows[2]).toHaveLength(HUD_BUFF_ROW_MAX)
    expect(rows[0]?.[0]?.id).toBe('m-22')
    expect(rows[2]?.[5]?.id).toBe('m-5')
  })

  it('builds debuffs, consumables, song and xinfa passives and clears when dead', () => {
    const nowMs = 1_000_000
    const medallions = buildCombatHudMedallions({
      alive: true,
      nowMs,
      poisonedRemainingSec: 12.2,
      internalInjuryRemainingSec: 4.1,
      activeConsumableBuffs: [
        {
          consumableId: 'ruou_hau_nhi',
          nameKey: 'item.ruou_hau_nhi',
          isAlcohol: true,
          expiresAtMs: nowMs + 1_790_000,
          insightBonusMultiplier: 1.15,
          statModifiers: [],
        },
        {
          consumableId: 'tra_long_tinh',
          nameKey: 'item.tra_long_tinh',
          isAlcohol: false,
          expiresAtMs: nowMs + 300_000,
          insightBonusMultiplier: 1.12,
          statModifiers: [],
        },
      ],
      activeSongBuffId: 'thanh_tam_pho',
      activeSongExpiresAtMs: nowMs + 240_000,
      selectedBgmTrackId: 'thanh_tam_pho',
      activeXinfaPassiveIds: ['p1', 'p2'],
      translate: (key) => key,
      hasKey: () => false,
    })

    expect(medallions.map((item) => item.testId)).toEqual([
      'player-poisoned-chip',
      'player-internal-injury-chip',
      'buff-chip-wine-ruou_hau_nhi',
      'buff-chip-song-thanh_tam_pho',
      'buff-chip-wine-tra_long_tinh',
      'buff-chip-xinfa-active',
    ])
    expect(medallions.find((item) => item.id === 'tea-tra_long_tinh')?.iconUrl).toContain('medallion-buff-tea@2x.png')

    const deadMedallions = buildCombatHudMedallions({
      alive: false,
      nowMs,
      poisonedRemainingSec: 12,
      internalInjuryRemainingSec: 5,
      activeConsumableBuffs: [],
      activeSongBuffId: 'thanh_tam_pho',
      activeSongExpiresAtMs: nowMs + 240_000,
      activeXinfaPassiveIds: ['p1'],
      translate: (key) => key,
      hasKey: () => false,
    })
    expect(deadMedallions).toHaveLength(0)
  })
})
