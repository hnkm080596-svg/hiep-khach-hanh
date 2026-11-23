// Unit tests for all 10 Wu Xing reactions (5 Sinh + 5 Khac), hitGroupId anti-recursion,
// residual provenance isolation, and seal field timers without pathway locks.

import { describe, expect, it } from 'vitest'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import type { ElementType } from '../foundation/element'
import { asCombatEntityId } from '../foundation/ids'
import { ReactionFieldSystem } from './ReactionFieldSystem'
import { createDefaultSealProvenance } from './ReactionProvenance'
import { RealtimeReactionAdapter } from './RealtimeReactionAdapter'

describe('Wu Xing 10 Reactions (5 Sinh + 5 Khac) and anti-recursion', () => {
  it('unlocks all 10 canonical sinh/khac pairs without pathway restrictions', () => {
    const expectedPairs: readonly [ElementType, ElementType, string, 'sinh' | 'khac'][] = [
      ['wood', 'fire', 'duong_viem', 'sinh'],
      ['fire', 'earth', 'luyen_tho', 'sinh'],
      ['earth', 'metal', 'duong_kim', 'sinh'],
      ['metal', 'water', 'tu_thuy', 'sinh'],
      ['water', 'wood', 'nhuan_moc', 'sinh'],
      ['water', 'fire', 'tuc_viem', 'khac'],
      ['fire', 'metal', 'dung_kim', 'khac'],
      ['metal', 'wood', 'doan_moc', 'khac'],
      ['wood', 'earth', 'xuyen_tho', 'khac'],
      ['earth', 'water', 'tran_thuy', 'khac'],
    ]

    expect(CANONICAL_REACTIONS).toHaveLength(10)

    const sourceId = asCombatEntityId('player')
    const prov = createDefaultSealProvenance(sourceId, 'skill_vo_mon')

    for (const [first, second, expectedId, expectedRelation] of expectedPairs) {
      const adapter = new RealtimeReactionAdapter({ reactions: CANONICAL_REACTIONS })
      adapter.applySeal({ targetId: 'mob_1', element: first, stacks: 2, provenance: prov })

      const res = adapter.resolveHitPhase({
        targetId: 'mob_1',
        appliedStacks: 2,
        provenance: prov,
        phase: {
          hitGroupId: `hg_${expectedId}`,
          phaseIndex: 0,
          element: second,
          sourceId,
        },
      })

      expect(res.triggeredReaction?.reactionId).toBe(expectedId)
      expect(res.triggeredReaction?.relation).toBe(expectedRelation)
      if (expectedRelation === 'khac') {
        expect(res.triggeredReaction?.payoff.reactionDamageCoefficient).toBeGreaterThan(0)
      }
    }
  })

  it('enforces max 1 reaction per (hitGroupId, targetId) and blocks residual self-detonation', () => {
    const sourceId = asCombatEntityId('player')
    const prov = createDefaultSealProvenance(sourceId, 'multi_hit')
    const adapter = new RealtimeReactionAdapter({ reactions: CANONICAL_REACTIONS })

    adapter.applySeal({ targetId: 'mob_1', element: 'wood', stacks: 2, provenance: prov })

    const phase1 = adapter.resolveHitPhase({
      targetId: 'mob_1',
      appliedStacks: 2,
      provenance: prov,
      phase: {
        hitGroupId: 'hg_shared',
        phaseIndex: 0,
        element: 'fire',
        sourceId,
      },
    })
    expect(phase1.triggeredReaction?.reactionId).toBe('duong_viem')

    // Second phase inside same hitGroupId must be blocked by hit_group_reaction_limit.
    const phase2 = adapter.resolveHitPhase({
      targetId: 'mob_1',
      appliedStacks: 1,
      provenance: prov,
      phase: {
        hitGroupId: 'hg_shared',
        phaseIndex: 1,
        element: 'water',
        sourceId,
      },
    })
    expect(phase2.triggeredReaction).toBeUndefined()
    expect(phase2.skipReason).toBe('hit_group_reaction_limit')

    // A fresh hitGroupId sees the converted fire seals and can trigger Tuc Viem.
    const nextCast = adapter.resolveHitPhase({
      targetId: 'mob_1',
      appliedStacks: 1,
      provenance: prov,
      phase: {
        hitGroupId: 'hg_next',
        phaseIndex: 0,
        element: 'water',
        sourceId,
      },
    })
    expect(nextCast.triggeredReaction?.reactionId).toBe('tuc_viem')
  })

  it('manages seal expiry and ReactionFieldSystem delayed bursts & anti-lotus recursion', () => {
    const adapter = new RealtimeReactionAdapter({ reactions: CANONICAL_REACTIONS })
    const prov = createDefaultSealProvenance(asCombatEntityId('player'))
    adapter.applySeal({ targetId: 'mob_1', element: 'fire', stacks: 3, durationSeconds: 2, provenance: prov })
    expect(adapter.getActiveSealBadges('mob_1')).toHaveLength(1)
    adapter.tick(2.1)
    expect(adapter.getActiveSealBadges('mob_1')).toHaveLength(0)

    const fields = new ReactionFieldSystem()
    expect(
      fields.trySpawnHoaLien({
        ownerId: 'player',
        targetId: 'mob_1',
        x: 100,
        y: 100,
        nowSeconds: 1,
        isLotusSourced: true,
      }),
    ).toEqual({ spawned: false, reason: 'lotus_sourced_blocked' })

    const spawned = fields.trySpawnHoaLien({
      ownerId: 'player',
      targetId: 'mob_1',
      x: 100,
      y: 100,
      nowSeconds: 1,
    })
    expect(spawned.spawned).toBe(true)
    expect(fields.tick(1.6)).toHaveLength(1)
  })
})
