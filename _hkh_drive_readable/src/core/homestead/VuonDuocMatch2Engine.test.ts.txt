// Deterministic unit tests for VuonDuocMatch2Engine (Herb Garden Match-2 replacing 6 timed plots).
import { describe, expect, it } from 'vitest'
import {
  computeVuonDuocGrade,
  createVuonDuocMatch2Session,
  resolveVuonDuocPoolCandidates,
  rollVuonDuocRewards,
  VUON_DUOC_DURATION_MS,
  VUON_DUOC_GRID_SIZE,
  VUON_DUOC_MISMATCH_MS,
  VUON_DUOC_PAIRS,
  VUON_DUOC_PREVIEW_MS,
} from './VuonDuocMatch2Engine'

describe('VuonDuocMatch2Engine', () => {
  it('scales unlocked herb, poison, and crop_silk candidates across 0 / 50 / 100 / 150 mastery tiers', () => {
    const herbT1 = resolveVuonDuocPoolCandidates('herb', 10)
    const herbT4 = resolveVuonDuocPoolCandidates('herb', 160)
    expect(herbT1.some((c) => c.materialId === 'cam_thao')).toBe(true)
    expect(herbT1.some((c) => c.materialId === 'thien_son_tuyet_lien')).toBe(false)
    expect(herbT4.some((c) => c.materialId === 'thien_son_tuyet_lien')).toBe(true)

    const poisonT1 = resolveVuonDuocPoolCandidates('poison', 0)
    const poisonT4 = resolveVuonDuocPoolCandidates('poison', 150)
    expect(poisonT1.some((c) => c.materialId === 'phu_tu')).toBe(true)
    expect(poisonT4.some((c) => c.materialId === 'man_da_la')).toBe(true)

    const cropT1 = resolveVuonDuocPoolCandidates('crop_silk', 0)
    const cropT2 = resolveVuonDuocPoolCandidates('crop_silk', 50)
    expect(cropT1.some((c) => c.materialId === 'cao_luong')).toBe(true)
    expect(cropT1.some((c) => c.materialId === 'to_tam')).toBe(true)
    expect(cropT1.some((c) => c.materialId === 'lua_tuyet')).toBe(false)
    expect(cropT2.some((c) => c.materialId === 'lua_tuyet')).toBe(true)
  })

  it('transitions from preview to playing, resolves matches and mismatches cleanly, and wins at 6/6 pairs', () => {
    expect(VUON_DUOC_PAIRS).toBe(6)
    expect(VUON_DUOC_GRID_SIZE).toBe(12)
    const session = createVuonDuocMatch2Session({ poolId: 'herb', masteryScore: 100, random: () => 0.37 })
    expect(session.getSnapshot().status).toBe('preview')
    expect(session.getSnapshot().cards).toHaveLength(VUON_DUOC_GRID_SIZE)
    expect(session.getSnapshot().cards.every((c) => c.state === 'revealed')).toBe(true)

    const afterPreview = session.step(VUON_DUOC_PREVIEW_MS + 10)
    expect(afterPreview.status).toBe('playing')
    expect(afterPreview.cards.every((c) => c.state === 'hidden')).toBe(true)

    // Trigger one deliberate mismatch then step past mismatch cooldown.
    const deck = afterPreview.cards
    const card0 = deck[0]!
    const mismatchCard = deck.find((c) => c.materialId !== card0.materialId)!
    expect(session.flipCard(card0.index).ok).toBe(true)
    expect(session.flipCard(mismatchCard.index).ok).toBe(true)
    expect(session.getSnapshot().mistakes).toBe(1)
    session.step(VUON_DUOC_MISMATCH_MS + 20)
    expect(session.getSnapshot().cards[0]?.state).toBe('hidden')

    // Match all 6 pairs cleanly by pairId.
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

    // Identical materialId across distinct pairIds must also match cleanly (no unfair mismatch on duplicate crops/herbs).
    const dupSession = createVuonDuocMatch2Session({ poolId: 'crop_silk', masteryScore: 0, random: () => 0.25 })
    dupSession.step(VUON_DUOC_PREVIEW_MS + 10)
    const dupCards = dupSession.getSnapshot().cards
    const sameMatDiffPair = dupCards.find((a) =>
      dupCards.some((b) => b.index !== a.index && b.materialId === a.materialId && b.pairId !== a.pairId),
    )
    expect(sameMatDiffPair).toBeDefined()
    const twinCard = dupCards.find(
      (b) => b.index !== sameMatDiffPair!.index && b.materialId === sameMatDiffPair!.materialId && b.pairId !== sameMatDiffPair!.pairId,
    )!
    expect(dupSession.flipCard(sameMatDiffPair!.index).ok).toBe(true)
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

    const cancelled = createVuonDuocMatch2Session({ poolId: 'crop_silk', masteryScore: 80 })
    const cancelOut = cancelled.cancel()
    expect(cancelOut.status).toBe('cancelled')
    expect(cancelOut.grade).toBeNull()
  })

  it('evaluates grades and preserves 8/10/12 reward yield while sanitizing against unlocked pool items', () => {
    expect(computeVuonDuocGrade(2, 18_000)).toBe('perfect')
    expect(computeVuonDuocGrade(2, 20_000)).toBe('perfect')
    expect(computeVuonDuocGrade(3, 18_000)).toBe('good')
    expect(computeVuonDuocGrade(5, 25_000)).toBe('good')
    expect(computeVuonDuocGrade(6, 25_000)).toBe('pass')

    // Injecting an illicit locked T4 item into matchedMaterialIds must be rejected/ignored, while preserving 8/10/12 yield.
    const perfectRewards = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 0,
      grade: 'perfect',
      matchedMaterialIds: ['thien_son_tuyet_lien', 'cam_thao', 'cam_thao'],
      rng: () => 0.25,
    })
    expect(perfectRewards.thien_son_tuyet_lien).toBeUndefined()
    expect(Object.values(perfectRewards).reduce((acc, q) => acc + q, 0)).toBe(12)

    const fullMatchedPerfect = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 0,
      grade: 'perfect',
      matchedMaterialIds: ['cam_thao', 'cam_thao', 'duong_quy', 'duong_quy', 'cam_thao', 'duong_quy'],
      rng: () => 0.25,
    })
    expect(Object.values(fullMatchedPerfect).reduce((acc, q) => acc + q, 0)).toBe(12)

    const goodRewards = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 0,
      grade: 'good',
      matchedMaterialIds: ['cam_thao', 'cam_thao', 'duong_quy', 'duong_quy', 'cam_thao', 'duong_quy'],
      rng: () => 0.25,
    })
    expect(Object.values(goodRewards).reduce((acc, q) => acc + q, 0)).toBe(10)

    const passRewards = rollVuonDuocRewards({
      poolId: 'herb',
      masteryScore: 0,
      grade: 'pass',
      matchedMaterialIds: ['cam_thao', 'cam_thao', 'duong_quy', 'duong_quy', 'cam_thao', 'duong_quy'],
      rng: () => 0.25,
    })
    expect(Object.values(passRewards).reduce((acc, q) => acc + q, 0)).toBe(8)
  })
})
