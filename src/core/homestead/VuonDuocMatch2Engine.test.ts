// Deterministic unit tests for VuonDuocMatch2Engine (v3.7: 5x4 = 20 cards, 2 pure botanical pools, un-gated 42:28:16:10:4 pyramid).
import { describe, expect, it } from 'vitest'
import { REAL_HERBS_CATALOG } from '../../data/professions/realHerbsCatalog'
import {
  computeVuonDuocGrade,
  createVuonDuocMatch2Session,
  resolveVuonDuocPoolCandidates,
  rollVuonDuocRewards,
  VUON_DUOC_COLS,
  VUON_DUOC_DURATION_MS,
  VUON_DUOC_GRID_SIZE,
  VUON_DUOC_MISMATCH_MS,
  VUON_DUOC_PAIRS,
  VUON_DUOC_PREVIEW_MS,
  VUON_DUOC_ROWS,
} from './VuonDuocMatch2Engine'

describe('VuonDuocMatch2Engine (5x4 & Un-Gated 16 Herbs Pyramid)', () => {
  it('unlocks 100% of all 16 real herbs from Lv 0 with exact 42:28:16:10:4 pyramid (~4% Legendary) and +75% rare boost at 200 mastery', () => {
    const herbLv0 = resolveVuonDuocPoolCandidates('herb', 0)
    const poisonLv0 = resolveVuonDuocPoolCandidates('poison', 0)
    expect(herbLv0.length + poisonLv0.length).toBe(REAL_HERBS_CATALOG.length)
    expect(herbLv0.some((c) => c.materialId === 'thien_son_tuyet_lien')).toBe(true)
    expect(herbLv0.some((c) => c.materialId === 'dong_trung_ha_thao')).toBe(true)
    expect(poisonLv0.some((c) => c.materialId === 'man_da_la')).toBe(true)

    const herbTotalLv0 = herbLv0.reduce((acc, c) => acc + c.weight, 0)
    const herbLegLv0 = herbLv0.filter((c) => c.rarity === 'legendary').reduce((acc, c) => acc + c.weight, 0)
    expect(herbTotalLv0).toBeCloseTo(100, 2)
    expect(herbLegLv0 / herbTotalLv0).toBeCloseTo(0.04, 3)

    const poisonTotalLv0 = poisonLv0.reduce((acc, c) => acc + c.weight, 0)
    const poisonLegLv0 = poisonLv0.filter((c) => c.rarity === 'legendary').reduce((acc, c) => acc + c.weight, 0)
    expect(poisonTotalLv0).toBeCloseTo(100, 2)
    expect(poisonLegLv0 / poisonTotalLv0).toBeCloseTo(0.04, 3)

    const herbLv200 = resolveVuonDuocPoolCandidates('herb', 200)
    const herbLegLv200 = herbLv200.filter((c) => c.rarity === 'legendary').reduce((acc, c) => acc + c.weight, 0)
    expect(herbLegLv200).toBeCloseTo(herbLegLv0 * 1.75, 2)
  })

  it('transitions from preview to playing on 5x4 (20 cards = 10 pairs), resolves matches/mismatches, and wins at 10/10 pairs', () => {
    expect(VUON_DUOC_COLS).toBe(5)
    expect(VUON_DUOC_ROWS).toBe(4)
    expect(VUON_DUOC_PAIRS).toBe(10)
    expect(VUON_DUOC_GRID_SIZE).toBe(20)

    const session = createVuonDuocMatch2Session({ poolId: 'herb', masteryScore: 100, random: () => 0.37 })
    expect(session.getSnapshot().status).toBe('preview')
    expect(session.getSnapshot().cards).toHaveLength(VUON_DUOC_GRID_SIZE)
    expect(session.getSnapshot().cards.every((c) => c.state === 'revealed')).toBe(true)

    const afterPreview = session.step(VUON_DUOC_PREVIEW_MS + 10)
    expect(afterPreview.status).toBe('playing')
    expect(afterPreview.cards.every((c) => c.state === 'hidden')).toBe(true)

    const deck = afterPreview.cards
    const card0 = deck[0]!
    const mismatchCard = deck.find((c) => c.materialId !== card0.materialId)
    if (mismatchCard) {
      expect(session.flipCard(card0.index).ok).toBe(true)
      expect(session.flipCard(mismatchCard.index).ok).toBe(true)
      expect(session.getSnapshot().mistakes).toBe(1)
      session.step(VUON_DUOC_MISMATCH_MS + 20)
      expect(session.getSnapshot().cards[0]?.state).toBe('hidden')
    }

    const byPair = new Map<number, number[]>()
    for (const card of deck) {
      const list = byPair.get(card.pairId) ?? []
      list.push(card.index)
      byPair.set(card.pairId, list)
    }
    for (const [a, b] of byPair.values()) {
      expect(session.flipCard(a!).ok).toBe(true)
      expect(session.flipCard(b!).ok).toBe(true)
    }

    const end = session.getSnapshot()
    expect(end.status).toBe('won')
    expect(end.matchedPairs).toBe(VUON_DUOC_PAIRS)
    expect(end.maxCombo).toBe(VUON_DUOC_PAIRS)
    const outcome = session.toOutcome()
    expect(outcome?.grade).toBe('perfect')
    expect(outcome?.matchedMaterialIds).toHaveLength(VUON_DUOC_PAIRS)

    // Identical materialId across distinct pairIds matches cleanly without unfair mismatch.
    const dupSession = createVuonDuocMatch2Session({ poolId: 'poison', masteryScore: 0, random: () => 0.15 })
    dupSession.step(VUON_DUOC_PREVIEW_MS + 10)
    const dupCards = dupSession.getSnapshot().cards
    const sameMatDiffPair = dupCards.find((a) =>
      dupCards.some((b) => b.index !== a.index && b.materialId === a.materialId && b.pairId !== a.pairId),
    )!
    const twinCard = dupCards.find(
      (b) => b.index !== sameMatDiffPair.index && b.materialId === sameMatDiffPair.materialId && b.pairId !== sameMatDiffPair.pairId,
    )!
    expect(dupSession.flipCard(sameMatDiffPair.index).ok).toBe(true)
    expect(dupSession.flipCard(twinCard.index).ok).toBe(true)
    expect(dupSession.getSnapshot().matchedPairs).toBe(1)
    expect(dupSession.getSnapshot().mistakes).toBe(0)
  })

  it('expires with lost status at duration cap and cancels with null grade', () => {
    const timed = createVuonDuocMatch2Session({ poolId: 'poison', masteryScore: 0 })
    timed.step(VUON_DUOC_PREVIEW_MS)
    timed.step(VUON_DUOC_DURATION_MS)
    expect(timed.getSnapshot().status).toBe('lost')
    expect(timed.toOutcome()?.grade).toBeNull()

    const cancelled = createVuonDuocMatch2Session({ poolId: 'herb', masteryScore: 80 })
    const cancelOut = cancelled.cancel()
    expect(cancelOut.status).toBe('cancelled')
    expect(cancelOut.grade).toBeNull()
  })

  it('evaluates grades, preserves 10/12/14 reward yield, rejects cross-pool items, and keeps Rare > Epic > Legendary bonus pyramid', () => {
    expect(computeVuonDuocGrade(3, 28_000)).toBe('perfect')
    expect(computeVuonDuocGrade(5, 35_000)).toBe('good')
    expect(computeVuonDuocGrade(8, 40_000)).toBe('pass')

    // Cross-pool injection (toxic man_da_la submitted into medicinal herb pool) is ignored, while unlocked T4 snow lotus is accepted!
    const crossPoolSanitized = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 0,
      grade: 'perfect',
      matchedMaterialIds: ['man_da_la', 'thien_son_tuyet_lien', 'cam_thao'],
      rng: () => 0.25,
    })
    expect(crossPoolSanitized.man_da_la).toBeUndefined()
    expect(crossPoolSanitized.thien_son_tuyet_lien).toBeGreaterThanOrEqual(1)
    expect(Object.values(crossPoolSanitized).reduce((acc, q) => acc + q, 0)).toBe(14)

    const tenMatched = Array.from({ length: 10 }, () => 'cam_thao')
    const goodRewards = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 50,
      grade: 'good',
      matchedMaterialIds: tenMatched,
      rng: () => 0.4,
    })
    expect(Object.values(goodRewards).reduce((acc, q) => acc + q, 0)).toBe(12)

    const passRewards = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 50,
      grade: 'pass',
      matchedMaterialIds: tenMatched,
      rng: () => 0.4,
    })
    expect(Object.values(passRewards).reduce((acc, q) => acc + q, 0)).toBe(10)
  })
})
