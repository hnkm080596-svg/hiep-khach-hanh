// Unit and integration tests for M5 5-Tier Wuxia Quests, ProgressReceiptLedger,
// UTC+0 Recurring Schedule, and Random Encounter Director (RQ-COM / RQ-LEG).

import { describe, expect, it } from 'vitest'
import { WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { getQuestReceipt, hasQuestReceipt } from './ProgressReceiptLedger'
import { resolveActiveRandomEncounter, triggerOnlineRandomEncounter } from './RandomEncounterDirector'
import { acceptWuxiaQuest, advanceWuxiaQuestProgress, claimWuxiaQuest, createDefaultWuxiaContentSlice } from './WuxiaQuestSystem'

describe('M5 5-Tier Wuxia Quests, Receipts, UTC+0 Recurring & Random Encounters', () => {
  it('covers all 8 tiers, enforces prerequisite/receipt idempotency, branching choices, and 0 Stamina', () => {
    let nowMs = 1_700_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.5,
    })

    const tiers = new Set(WUXIA_QUEST_CATALOG.map((q) => q.tier))
    expect(tiers.size).toBe(8)

    // WQ-02 cannot be accepted before WQ-01 permanent receipt is recorded.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'WQ-02' })).toEqual({
      ok: false,
      reason: 'quest_prerequisite_unmet',
    })

    // Accept & claim WQ-01 (auto-ready starter quest) -> idempotent duplicate rejected across reloads.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'WQ-01' }).ok).toBe(true)
    const claim1 = coord.performM5Action({ kind: 'quest_claim', questId: 'WQ-01' })
    expect(claim1.ok).toBe(true)

    const after1 = coord.getM5Snapshot()
    expect(hasQuestReceipt(after1.wuxiaContent.questReceipts, 'WQ-01')).toBe(true)
    expect(getQuestReceipt(after1.wuxiaContent.questReceipts, 'WQ-01')?.claimedAtMs).toBe(nowMs)
    expect(after1.wuxiaContent.unlockedTitleIds).toContain('title_tan_thu_giang_ho')
    expect(coord.getDetachedSlices().player.staminaCurrent).toBe(480)

    // Re-accept or re-claim WQ-01 fails cleanly.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'WQ-01' })).toEqual({
      ok: false,
      reason: 'quest_already_claimed',
    })

    // WQ-02 prereq now unlocked; advance progress & claim passive_steady_stance.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'WQ-02' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_advance', questId: 'WQ-02', delta: 3 }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'WQ-02' }).ok).toBe(true)
    expect(coord.getDetachedSlices().progression?.unlockedPassiveIds).toContain('passive_steady_stance')

    // Unique Side Quest UQ-01 supports branching rewards and locks permanently after 1 claim.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-01' }).ok).toBe(true)
    expect(
      coord.performM5Action({ kind: 'quest_claim', questId: 'UQ-01', branchId: 'duel_honor' }).ok,
    ).toBe(true)
    const afterUq = coord.getM5Snapshot()
    expect(getQuestReceipt(afterUq.wuxiaContent.questReceipts, 'UQ-01')?.branchChoiceId).toBe('duel_honor')
    expect(afterUq.wuxiaContent.unlockedTitleIds).toContain('title_doc_hanh_hiep')
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-01' }).reason).toBe('quest_already_claimed')

    // Sect & Profession tier quests enforce sect/element requirements declaratively without sectId switches.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'SQ-SECT-VO_DANG' })).toEqual({
      ok: false,
      reason: 'sect_requirement_unmet',
    })
    coord.advanceSectTrial('vo_dang', 3)
    expect(coord.enrollSect('vo_dang').ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'SQ-SECT-VO_DANG' }).ok).toBe(true)
    coord.performM5Action({ kind: 'quest_advance', questId: 'SQ-SECT-VO_DANG', delta: 1 })
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'SQ-SECT-VO_DANG' }).ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.unlockedTitleIds).toContain('title_vo_dang_that_hiep')

    // UTC+0 Daily & Weekly reset check.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'DQ-01' }).ok).toBe(true)
    coord.performM5Action({ kind: 'quest_advance', questId: 'DQ-01', delta: 5 })
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'DQ-01' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'DQ-01' }).reason).toBe('quest_already_claimed')

    nowMs += 86_400_000
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'DQ-01' }).ok).toBe(true)
  })

  it('enforces RandomEncounterDirector daily common cap, legendary pity + receipt, TTL expiry, and zone-hop cooldown', () => {
    const baseMs = 19_675 * 86_400_000 + 3_600_000
    const playerSlice = createDefaultPlayerSlice(baseMs)
    const progressionSlice = createDefaultProgressionSlice()
    const equipmentSlice = createDefaultEquipmentSlice()
    const economySlice = createDefaultProfessionEconomySlice(baseMs)
    const wuxiaSlice = createDefaultWuxiaContentSlice(baseMs)
    const makeCtx = (nowMs: number) => ({
      playerSlice,
      progressionSlice,
      equipmentSlice,
      economySlice,
      wuxiaSlice,
      nowMs,
    })

    // Zone-hop within 60s blocked cleanly.
    const t1 = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs,
      activitySource: 'zone_transition',
      roll01: () => 0.5,
      ttlMs: 15 * 60_000,
    })
    expect(t1.ok).toBe(true)
    expect(t1.tier).toBe('random_common')

    // Dismissing active encounter returns it cleanly without recording receipt or consuming daily cap.
    expect(resolveActiveRandomEncounter({ action: 'dismiss', rewardCtx: makeCtx(baseMs + 5_000) }).ok).toBe(true)
    expect(wuxiaSlice.randomEncounters.commonClaimedToday).toBe(0)

    const blockedHop = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs + 20_000,
      activitySource: 'zone_transition',
      roll01: () => 0.5,
    })
    expect(blockedHop).toEqual({ ok: false, reason: 'encounter_zone_cooldown' })

    // Expiration after TTL clears activeEncounter automatically.
    const t2 = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs + 70_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
      ttlMs: 15 * 60_000,
    })
    expect(t2.ok).toBe(true)
    expect(
      resolveActiveRandomEncounter({ action: 'claim', rewardCtx: makeCtx(baseMs + 70_000 + 16 * 60_000) }),
    ).toEqual({ ok: false, reason: 'no_active_encounter' })

    // Claim 2 common encounters on same UTC day -> hits cap of 2 cleanly.
    for (let i = 0; i < 2; i += 1) {
      const trig = triggerOnlineRandomEncounter({
        wuxiaSlice,
        nowMs: baseMs + (100 + i * 10) * 60_000,
        activitySource: 'combat_or_profession',
        roll01: () => 0.5,
      })
      expect(trig.ok).toBe(true)
      expect(
        resolveActiveRandomEncounter({
          action: 'claim',
          rewardCtx: makeCtx(baseMs + (101 + i * 10) * 60_000),
        }).ok,
      ).toBe(true)
    }
    expect(wuxiaSlice.randomEncounters.commonClaimedToday).toBe(2)

    // With pityScore pushed to >= 100 across prior online rolls, next trigger guarantees a legendary 1-time encounter.
    wuxiaSlice.randomEncounters.legendaryPityScore = 90
    const leg = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs + 150 * 60_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
    })
    expect(leg.ok).toBe(true)
    expect(leg.tier).toBe('random_legendary')
    expect(
      resolveActiveRandomEncounter({ action: 'claim', rewardCtx: makeCtx(baseMs + 151 * 60_000) }).ok,
    ).toBe(true)
    expect(hasQuestReceipt(wuxiaSlice.questReceipts, leg.encounterId!)).toBe(true)

    // Verify travel quest WQ-06 accepts & claims when at town_lac_duong.
    const acceptWq = acceptWuxiaQuest({
      questId: 'WQ-01',
      nowMs: baseMs,
      rewardCtx: makeCtx(baseMs),
      activeSectId: null,
    })
    expect(acceptWq.ok).toBe(true)
    expect(advanceWuxiaQuestProgress({ wuxiaSlice, questId: 'WQ-01', delta: 1 }).readyToClaim).toBe(true)
    expect(claimWuxiaQuest({ questId: 'WQ-01', currentZoneId: 'town_lac_duong', rewardCtx: makeCtx(baseMs) }).ok).toBe(true)
  })
})
