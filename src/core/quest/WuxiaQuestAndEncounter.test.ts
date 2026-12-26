import { enrollReturningSectMemberForTest } from '../orchestration/sectEnrollmentTestFixture'
// Unit and integration tests for M5 5-Tier Wuxia Quests, ProgressReceiptLedger,
// UTC+0 Recurring Schedule, and Random Encounter Director (RQ-COM / RQ-LEG).

import { describe, expect, it } from 'vitest'
import { WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS } from '../contracts/wuxiaContent'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { getQuestReceipt, hasQuestReceipt } from './ProgressReceiptLedger'
import {
  resolveActiveRandomEncounter,
  triggerOnlineRandomEncounter,
  triggerScheduledRandomEncounter,
} from './RandomEncounterDirector'
import {
  evaluateServerWideEncounterSchedule,
  SERVER_ENCOUNTER_ACTIVE_MS,
  SERVER_ENCOUNTER_BASE_SLOT_MS,
  SERVER_ENCOUNTER_MAX_GAP_MS,
  SERVER_ENCOUNTER_MIN_GAP_MS,
  SERVER_ENCOUNTER_RUMOR_MS,
} from './ServerWideEncounterScheduler'
import { acceptWuxiaQuest, advanceWuxiaQuestProgress, claimWuxiaQuest, createDefaultWuxiaContentSlice } from './WuxiaQuestSystem'

describe('M5 Sandbox Wuxia Quests, Receipts, UTC+0 Recurring & Encounters', () => {
  it('removes main_story WQ quests, covers 7 sandbox tiers, enforces receipt idempotency, branching, and 0 Stamina', () => {
    let nowMs = 1_700_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
      random: () => 0.5,
    })

    const tiers = new Set(WUXIA_QUEST_CATALOG.map((q) => q.tier))
    expect(tiers.size).toBe(7)
    expect(WUXIA_QUEST_CATALOG.some((q) => q.questId.startsWith('WQ-'))).toBe(false)

    // Unique Side Quest UQ-01 supports branching rewards, records permanent receipt, and grants 0 Stamina cost.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-01' }).ok).toBe(true)
    expect(
      coord.performM5Action({ kind: 'quest_claim', questId: 'UQ-01', branchId: 'duel_honor' }).ok,
    ).toBe(true)
    const afterUq = coord.getM5Snapshot()
    expect(hasQuestReceipt(afterUq.wuxiaContent.questReceipts, 'UQ-01')).toBe(true)
    expect(getQuestReceipt(afterUq.wuxiaContent.questReceipts, 'UQ-01')?.claimedAtMs).toBe(nowMs)
    expect(getQuestReceipt(afterUq.wuxiaContent.questReceipts, 'UQ-01')?.branchChoiceId).toBe('duel_honor')
    expect(afterUq.wuxiaContent.unlockedTitleIds).toContain('title_doc_hanh_hiep')
    expect(coord.getDetachedSlices().player.staminaCurrent).toBe(480)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-01' })).toEqual({
      ok: false,
      reason: 'quest_already_claimed',
    })

    // UQ-02 branching choice stays independent and locks permanently after 1 claim.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-02' }).ok).toBe(true)
    expect(
      coord.performM5Action({ kind: 'quest_claim', questId: 'UQ-02', branchId: 'deliver_direct' }).ok,
    ).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'UQ-02' }).reason).toBe('quest_already_claimed')

    // Sect & Profession tier quests enforce sect/element requirements declaratively without sectId switches.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'SQ-SECT-VO_DANG' })).toEqual({
      ok: false,
      reason: 'sect_requirement_unmet',
    })
    const atVoDang = coord.getDetachedSlices()
    atVoDang.world.currentZoneId = 'sect_vo_dang'
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: atVoDang }, nowMs)
    expect(enrollReturningSectMemberForTest(coord, 'vo_dang').ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'SQ-SECT-VO_DANG' }).ok).toBe(true)
    const beforeSectQuest = coord.getDetachedSlices()
    advanceWuxiaQuestProgress({ wuxiaSlice: beforeSectQuest.wuxiaContent!, questId: 'SQ-SECT-VO_DANG', delta: 1 })
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: beforeSectQuest }, nowMs)
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'SQ-SECT-VO_DANG' }).ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.unlockedTitleIds).toContain('title_vo_dang_that_hiep')

    // UTC+0 Daily & Weekly reset check (DQ-01 is auto-activated under v3.2 #6).
    const beforeDq1 = coord.getDetachedSlices()
    advanceWuxiaQuestProgress({ wuxiaSlice: beforeDq1.wuxiaContent!, questId: 'DQ-01', delta: 5 })
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: beforeDq1 }, nowMs)
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'DQ-01' }).ok).toBe(true)
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'DQ-01' }).reason).toBe('quest_already_claimed')

    nowMs += 86_400_000
    // Next UTC day automatically resets and re-activates DQ-01 for immediate progress & claim.
    expect(coord.performM5Action({ kind: 'quest_accept', questId: 'DQ-01' }).reason).toBe('quest_already_active')
    const nextDaySlices = coord.getDetachedSlices()
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: nextDaySlices.wuxiaContent!, questId: 'DQ-01', delta: 5 }).ok).toBe(true)
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: nextDaySlices }, nowMs)
    expect(coord.performM5Action({ kind: 'quest_claim', questId: 'DQ-01' }).ok).toBe(true)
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

    // Verify genuine trigger RNG: roll=0.5 does NOT guarantee a 100% popup on first boot travel.
    const missedBootRoll = triggerOnlineRandomEncounter({
      wuxiaSlice: createDefaultWuxiaContentSlice(baseMs),
      nowMs: baseMs,
      activitySource: 'zone_transition',
      roll01: () => 0.5,
    })
    expect(missedBootRoll).toEqual({ ok: false, reason: 'encounter_roll_missed' })

    // Zone-hop within >= 2h cooldown blocked cleanly; low roll (0.15) hits common encounter.
    const t1 = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs,
      activitySource: 'zone_transition',
      roll01: () => 0.15,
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
      roll01: () => 0.15,
    })
    expect(blockedHop).toEqual({ ok: false, reason: 'encounter_zone_cooldown' })

    // Expiration after TTL clears activeEncounter automatically once >= 2h cooldown elapsed.
    const t2StartMs = baseMs + ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS + 10_000
    const t2 = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: t2StartMs,
      activitySource: 'combat_or_profession',
      roll01: () => 0.15,
      ttlMs: 15 * 60_000,
    })
    expect(t2.ok).toBe(true)
    expect(
      resolveActiveRandomEncounter({ action: 'claim', rewardCtx: makeCtx(t2StartMs + 16 * 60_000) }),
    ).toEqual({ ok: false, reason: 'no_active_encounter' })

    // Claim 2 common encounters on same UTC day across >= 2h gaps -> hits cap of 2 cleanly.
    for (let i = 0; i < 2; i += 1) {
      const trigMs = t2StartMs + (i + 1) * (ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS + 10_000)
      const trig = triggerOnlineRandomEncounter({
        wuxiaSlice,
        nowMs: trigMs,
        activitySource: 'combat_or_profession',
        roll01: () => 0.15,
      })
      expect(trig.ok).toBe(true)
      expect(
        resolveActiveRandomEncounter({
          action: 'claim',
          rewardCtx: makeCtx(trigMs + 60_000),
        }).ok,
      ).toBe(true)
    }
    expect(wuxiaSlice.randomEncounters.commonClaimedToday).toBe(2)

    // With pityScore pushed to >= 100 across prior online rolls, next trigger guarantees a legendary 1-time encounter.
    const legMs = t2StartMs + 3 * (ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS + 10_000)
    wuxiaSlice.randomEncounters.legendaryPityScore = 90
    const leg = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: legMs,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
    })
    expect(leg.ok).toBe(true)
    expect(leg.tier).toBe('random_legendary')
    expect(
      resolveActiveRandomEncounter({ action: 'claim', rewardCtx: makeCtx(legMs + 60_000) }).ok,
    ).toBe(true)
    expect(hasQuestReceipt(wuxiaSlice.questReceipts, leg.encounterId!)).toBe(true)

    // Verify travel quest UQ-03 accepts & auto-completes when at town_lac_duong.
    const acceptUq3 = acceptWuxiaQuest({
      questId: 'UQ-03',
      nowMs: baseMs,
      rewardCtx: makeCtx(baseMs),
      activeSectId: null,
    })
    expect(acceptUq3.ok).toBe(true)
    expect(claimWuxiaQuest({ questId: 'UQ-03', currentZoneId: 'town_lac_duong', rewardCtx: makeCtx(baseMs) }).ok).toBe(true)
  })

  it('blocks RQ-LEG dismiss-and-reroll cherry-picking and ignores backwards clock rollback on daily buckets', () => {
    const baseMs = 19_680 * 86_400_000 + 3_600_000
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

    // Consume common cap first, then trigger a legendary encounter via pity.
    wuxiaSlice.randomEncounters.commonClaimedToday = 2
    wuxiaSlice.randomEncounters.legendaryPityScore = 95
    const spawned = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
    })
    expect(spawned.ok).toBe(true)
    expect(spawned.tier).toBe('random_legendary')
    expect(wuxiaSlice.randomEncounters.legendaryPityScore).toBe(0)

    // Dismissing legendary encounter must NOT allow immediate re-roll (blocked by 2h roll & 2h legendary CD).
    expect(resolveActiveRandomEncounter({ action: 'dismiss', rewardCtx: makeCtx(baseMs + 10_000) }).ok).toBe(true)
    const spamReroll = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs + 20_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.0,
    })
    expect(spamReroll).toEqual({ ok: false, reason: 'encounter_zone_cooldown' })

    const postSpamReroll = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs + 70_000,
      activitySource: 'low_hp_survival',
      roll01: () => 0.0,
    })
    expect(postSpamReroll).toEqual({ ok: false, reason: 'no_eligible_encounter' })

    // triggerScheduledRandomEncounter refuses to overwrite an active encounter.
    const sched1 = triggerScheduledRandomEncounter({
      wuxiaSlice,
      encounterId: 'RQ-LEG-01',
      zoneId: 'sect_vo_dang',
      timeOfDayOverride: 'night',
      nowMs: baseMs + 3 * 60 * 60_000,
    })
    // Wait: RQ-LEG-* is not in SCHEDULED_3D_ENCOUNTER_SPOTS, test scheduled RQ-COM-01 double-trigger guard cleanly!
    expect(sched1).toEqual({ ok: false, reason: 'encounter_not_found' })
    wuxiaSlice.randomEncounters.commonClaimedToday = 0
    const schedCom1 = triggerScheduledRandomEncounter({
      wuxiaSlice,
      encounterId: 'RQ-COM-01',
      zoneId: 'town_gia_hung',
      timeOfDayOverride: 'night',
      nowMs: baseMs + 3 * 60 * 60_000,
    })
    expect(schedCom1.ok).toBe(true)
    expect(wuxiaSlice.randomEncounters.activeEncounter?.zoneId).toBe('town_gia_hung')
    const schedOverwriteAttempt = triggerScheduledRandomEncounter({
      wuxiaSlice,
      encounterId: 'RQ-COM-01',
      zoneId: 'town_gia_hung',
      timeOfDayOverride: 'night',
      nowMs: baseMs + 3 * 60 * 60_000 + 1_000,
    })
    expect(schedOverwriteAttempt).toEqual({ ok: false, reason: 'encounter_already_active' })
    expect(resolveActiveRandomEncounter({ action: 'dismiss', rewardCtx: makeCtx(baseMs + 3 * 60 * 60_000 + 2_000) }).ok).toBe(true)
    wuxiaSlice.randomEncounters.commonClaimedToday = 2

    // Backwards wall-clock jump must NOT reset daily common cap or roll watermark.
    const rollbackTrigger = triggerOnlineRandomEncounter({
      wuxiaSlice,
      nowMs: baseMs - 86_400_000,
      activitySource: 'combat_or_profession',
      roll01: () => 0.5,
    })
    expect(rollbackTrigger).toEqual({ ok: false, reason: 'encounter_zone_cooldown' })
    expect(wuxiaSlice.randomEncounters.commonClaimedToday).toBe(2)
  })

  it('schedules ServerWideEncounterScheduler in >= 2h UTC slots (120-180m) with 2m rumor, 12m active window, and 1-at-a-time global lock', () => {
    expect(SERVER_ENCOUNTER_MIN_GAP_MS).toBeGreaterThanOrEqual(2 * 60 * 60_000)
    const startSlot = Math.floor(1_700_000_000_000 / SERVER_ENCOUNTER_BASE_SLOT_MS)
    let prevActiveStart: number | null = null
    for (let i = 0; i < 48; i += 1) {
      const slot = startSlot + i
      const probeMs = slot * SERVER_ENCOUNTER_BASE_SLOT_MS
      const snap = evaluateServerWideEncounterSchedule(probeMs, [], {})
      expect(snap.expiresAtMs - snap.activeStartsAtMs).toBe(SERVER_ENCOUNTER_ACTIVE_MS)
      expect(snap.activeStartsAtMs - snap.rumorStartsAtMs).toBe(SERVER_ENCOUNTER_RUMOR_MS)
      if (prevActiveStart !== null) {
        const gapMs = snap.activeStartsAtMs - prevActiveStart
        expect(gapMs).toBeGreaterThanOrEqual(SERVER_ENCOUNTER_MIN_GAP_MS)
        expect(gapMs).toBeLessThanOrEqual(SERVER_ENCOUNTER_MAX_GAP_MS)
      }
      prevActiveStart = snap.activeStartsAtMs
    }

    const baseSlotStart = startSlot * SERVER_ENCOUNTER_BASE_SLOT_MS
    const slotInfo = evaluateServerWideEncounterSchedule(baseSlotStart, [], {})
    // Two independent evaluations yield identical UTC schedule windowId & targetZoneId.
    expect(evaluateServerWideEncounterSchedule(baseSlotStart + 1000, [], {})).toEqual(slotInfo)

    // Idle -> Rumor (2m) -> Active (12m) -> Next Idle transition checks.
    const rumorSnap = evaluateServerWideEncounterSchedule(slotInfo.rumorStartsAtMs + 10_000, [], {})
    expect(rumorSnap.phase).toBe('rumor')
    expect(rumorSnap.windowId).toBe(slotInfo.windowId)

    const activeMs = slotInfo.activeStartsAtMs + 5_000
    const activeSnap = evaluateServerWideEncounterSchedule(activeMs, [], {})
    expect(activeSnap.phase).toBe('active')

    const afterExpireSnap = evaluateServerWideEncounterSchedule(slotInfo.expiresAtMs + 1000, [], {})
    expect(afterExpireSnap.windowId).not.toBe(slotInfo.windowId)
    expect(afterExpireSnap.phase).toBe('idle')

    let wallMs = slotInfo.rumorStartsAtMs + 5_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    // Before activeStartsAtMs -> blocked as not active.
    expect(coord.performM5Action({ kind: 'server_encounter_claim' })).toEqual({
      ok: false,
      reason: 'server_encounter_not_active',
    })

    // Wrong zone during active window -> blocked.
    wallMs = activeMs
    if (coord.getDetachedSlices().world.currentZoneId !== activeSnap.targetZoneId) {
      expect(coord.performM5Action({ kind: 'server_encounter_claim' })).toEqual({
        ok: false,
        reason: 'server_encounter_wrong_zone',
      })
    }

    // Move player into announced anomaly zone via test slice restore -> claim succeeds once and persists.
    const moved = coord.saveNow()
    const movedWorld = moved.slices.world as { currentZoneId: string; unlockedZoneIds: string[] }
    movedWorld.currentZoneId = activeSnap.targetZoneId
    if (!movedWorld.unlockedZoneIds.includes(activeSnap.targetZoneId)) {
      movedWorld.unlockedZoneIds.push(activeSnap.targetZoneId)
    }
    const onlineCoord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    expect(onlineCoord.restoreAndSettle(moved, wallMs).restored).toBe(true)
    const claimRes = onlineCoord.performM5Action({ kind: 'server_encounter_claim' })
    expect(claimRes.ok).toBe(true)
    expect(claimRes.details?.windowId).toBe(activeSnap.windowId)
    expect(onlineCoord.getM5Snapshot().serverWideEncounter.claimedByPlayer).toBe(true)
    expect(onlineCoord.performM5Action({ kind: 'server_encounter_claim' })).toEqual({
      ok: false,
      reason: 'server_encounter_already_claimed',
    })

    // Claiming a legendary server-wide anomaly preserves its windowId & claimedByPlayer=true instead of re-rolling mid-slot.
    let legSlotMs = baseSlotStart
    let legSlotSnap = evaluateServerWideEncounterSchedule(legSlotMs, [], {})
    for (let i = 0; i < 60 && legSlotSnap.tier !== 'random_legendary'; i += 1) {
      legSlotMs += SERVER_ENCOUNTER_BASE_SLOT_MS
      legSlotSnap = evaluateServerWideEncounterSchedule(legSlotMs, [], {})
    }
    expect(legSlotSnap.tier).toBe('random_legendary')
    const afterLegClaim = evaluateServerWideEncounterSchedule(
      legSlotSnap.activeStartsAtMs + 5_000,
      [legSlotSnap.windowId],
      {
        [legSlotSnap.encounterId]: {
          claimedAtMs: legSlotSnap.activeStartsAtMs + 1_000,
        },
      },
    )
    expect(afterLegClaim.windowId).toBe(legSlotSnap.windowId)
    expect(afterLegClaim.claimedByPlayer).toBe(true)

    // Global 1-at-a-time lock: when Wave 6A Ky Ngo activeSpawn is live, M5 serverWideEncounter suppresses to idle and triggers block.
    const lockSave = coord.saveNow()
    const lockWorld = lockSave.slices.world as { currentZoneId: string; unlockedZoneIds: string[] }
    lockWorld.currentZoneId = 'town_gia_hung'
    if (!lockWorld.unlockedZoneIds.includes('town_gia_hung')) {
      lockWorld.unlockedZoneIds.push('town_gia_hung')
    }
    const lockedCoord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.05,
    })
    expect(lockedCoord.restoreAndSettle(lockSave, wallMs).restored).toBe(true)
    expect(lockedCoord.forceSpawnKyNgoStepForTesting('kn_01', { zoneId: 'town_gia_hung' })).not.toBeNull()
    expect(lockedCoord.getM5Snapshot().serverWideEncounter.phase).toBe('idle')
    expect(lockedCoord.performM5Action({ kind: 'encounter_trigger_online', activitySource: 'zone_transition' })).toEqual({
      ok: false,
      reason: 'encounter_already_active',
    })
    expect(
      lockedCoord.performM5Action({
        kind: 'encounter_trigger_scheduled',
        encounterId: 'RQ-COM-01',
        timeOfDayOverride: 'night',
      }),
    ).toEqual({
      ok: false,
      reason: 'encounter_already_active',
    })
  })
})
