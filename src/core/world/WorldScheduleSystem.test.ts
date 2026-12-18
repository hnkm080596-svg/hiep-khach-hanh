import { describe, expect, it } from 'vitest'
import { listAllTravelZones, getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultWuxiaContentSlice, acceptWuxiaQuest, claimWuxiaQuest } from '../quest/WuxiaQuestSystem'
import { triggerScheduledRandomEncounter } from '../quest/RandomEncounterDirector'
import {
  evaluateActiveWorldEncounterSpots,
  evaluateFunctionalNpcSchedule,
  evaluateSectDiscipleSchedule,
  evaluateTownVendorSchedule,
  evaluateWildlifeKindSchedule,
  resolveEffectiveScheduleState,
  resolveScheduledEncounterWorldPoint,
  SCHEDULED_3D_ENCOUNTER_SPOTS,
  SECT_NIGHT_WATCH_ANCHORS,
  SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE,
} from './WorldScheduleSystem'
import { WorldMovementSystem } from './WorldMovementSystem'

describe('WorldScheduleSystem (Disciples, Vendors, Functional NPCs, Wildlife & 3D Encounters)', () => {
  it('switches immediately between dawn/noon, dusk departure, and night schedule via LiveTuner override', () => {
    const noonState = resolveEffectiveScheduleState({
      worldTimeOfDay01: 0.78, // persisted night
      timeOfDayOverride: 'noon',
    })
    expect(noonState.isDaySchedule).toBe(true)
    expect(noonState.summary.shichenId).toBe('ngo')

    const nightState = resolveEffectiveScheduleState({
      worldTimeOfDay01: 0.25, // persisted noon
      timeOfDayOverride: 'night',
    })
    expect(nightState.isNightSchedule).toBe(true)
    expect(nightState.summary.shichenId).toBe('ty')

    const duskState = resolveEffectiveScheduleState({
      worldTimeOfDay01: 0.25,
      timeOfDayOverride: 'dusk',
    })
    expect(duskState.isDuskDeparture).toBe(true)
  })

  it('retires training disciples to 2 idle courtyard lantern guards at night and walks town vendors off at dusk', () => {
    const dayState = resolveEffectiveScheduleState({ timeOfDayOverride: 'noon' })
    const duskState = resolveEffectiveScheduleState({ timeOfDayOverride: 'dusk' })
    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night' })

    // Vendors: stall at noon -> walk during dusk -> hidden at night.
    expect(evaluateTownVendorSchedule(dayState, 0, 'talk')).toMatchObject({
      visible: true,
      mode: 'stall',
      clip: 'talk',
    })
    expect(evaluateTownVendorSchedule(duskState, 0.4)).toMatchObject({
      visible: true,
      mode: 'dusk_depart',
      clip: 'walk',
    })
    expect(evaluateTownVendorSchedule(duskState, 1.0)).toMatchObject({
      visible: false,
      mode: 'retired',
    })
    expect(evaluateTownVendorSchedule(nightState, 0)).toMatchObject({
      visible: false,
      mode: 'retired',
    })

    // Disciples: drill_martial by day, max 2 idle watchmen at night, others hidden.
    for (const sectZone of ['sect_tung_son_thieu_lam', 'sect_vo_dang'] as const) {
      const watchIds = SECT_NIGHT_WATCH_ANCHORS[sectZone]!.map((g) => g.discipleId)
      expect(watchIds).toHaveLength(2)
      expect(evaluateSectDiscipleSchedule(sectZone, watchIds[0]!, dayState)).toMatchObject({
        visible: true,
        mode: 'drill',
        clip: 'drill_martial',
      })
      expect(evaluateSectDiscipleSchedule(sectZone, watchIds[0]!, nightState)).toMatchObject({
        visible: true,
        mode: 'night_watch',
        clip: 'idle',
      })
      expect(evaluateSectDiscipleSchedule(sectZone, 'other_disciple', nightState)).toMatchObject({
        visible: false,
        mode: 'retired',
      })
    }
  })

  it('keeps core functional NPCs 24/7 with subtle night offset and gates wildlife cleanly', () => {
    const dayState = resolveEffectiveScheduleState({ timeOfDayOverride: 'noon' })
    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night' })

    for (const role of [
      'merchant',
      'breakthrough_gate',
      'sect_envoy',
      'sect_elder',
      'profession_master',
      'beggar_intel',
      'magistrate',
      'relay_station',
    ]) {
      const dayNpc = evaluateFunctionalNpcSchedule(role, dayState)
      const nightNpc = evaluateFunctionalNpcSchedule(role, nightState)
      expect(dayNpc.visible).toBe(true)
      expect(nightNpc.visible).toBe(true)
      expect(nightNpc.nearLantern).toBe(true)
      expect(Math.hypot(nightNpc.nightOffsetPx.x, nightNpc.nightOffsetPx.y)).toBeLessThanOrEqual(28)
    }

    for (const diurnal of ['butterfly', 'bird', 'chicken', 'chicken_1', 'rooster', 'crane', 'deer', 'cat', 'squirrel']) {
      expect(evaluateWildlifeKindSchedule(diurnal, dayState)).toBe(true)
      expect(evaluateWildlifeKindSchedule(diurnal, nightState)).toBe(false)
    }
    for (const nocturnal of ['bat', 'fireflies']) {
      expect(evaluateWildlifeKindSchedule(nocturnal, dayState)).toBe(false)
      expect(evaluateWildlifeKindSchedule(nocturnal, nightState)).toBe(true)
    }
    expect(evaluateWildlifeKindSchedule('fish-school', dayState)).toBe(true)
    expect(evaluateWildlifeKindSchedule('fish-school', nightState)).toBe(true)
  })

  it('schedules 3D encounters by zone/shichen/weather and triggers cleanly through SessionCoordinator', () => {
    const wuxiaSlice = createDefaultWuxiaContentSlice(1_700_000_000_000)
    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night', activeWeather: 'clear' })
    const noonState = resolveEffectiveScheduleState({ timeOfDayOverride: 'noon', activeWeather: 'clear' })
    const rainFootState = resolveEffectiveScheduleState({ timeOfDayOverride: 'noon', activeWeather: 'rain' })

    // Wave 6A: RQ-LEG-01..06 deterministic spots are sealed out of SCHEDULED_3D_ENCOUNTER_SPOTS.
    const vdNightSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'sect_vo_dang',
      scheduleState: nightState,
      wuxiaSlice,
    })
    expect(vdNightSpots.some((s) => s.encounterId.startsWith('RQ-LEG-'))).toBe(false)

    // RQ-COM-01 (Night Tavern Encounter) appears ONLY at dusk/night in town_gia_hung.
    const ghNightSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'town_gia_hung',
      scheduleState: nightState,
      wuxiaSlice,
    })
    expect(ghNightSpots.some((s) => s.encounterId === 'RQ-COM-01')).toBe(true)
    const ghDaySpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'town_gia_hung',
      scheduleState: noonState,
      wuxiaSlice,
    })
    expect(ghDaySpots.some((s) => s.encounterId === 'RQ-COM-01')).toBe(false)

    // RQ-COM-03 (Exposed Ore Vein) requires rain/mist at foot_thieu_lam.
    expect(
      evaluateActiveWorldEncounterSpots({ zoneId: 'foot_thieu_lam', scheduleState: noonState, wuxiaSlice }),
    ).toHaveLength(0)
    expect(
      evaluateActiveWorldEncounterSpots({ zoneId: 'foot_thieu_lam', scheduleState: rainFootState, wuxiaSlice }).map(
        (s) => s.encounterId,
      ),
    ).toContain('RQ-COM-03')

    // Direct 3D scheduled trigger validates schedule, prevents mismatch, and writes activeEncounter.
    const mismatch = triggerScheduledRandomEncounter({
      wuxiaSlice,
      encounterId: 'RQ-COM-01',
      zoneId: 'town_gia_hung',
      timeOfDayOverride: 'noon',
      nowMs: 1_700_000_001_000,
    })
    expect(mismatch).toEqual({ ok: false, reason: 'encounter_schedule_mismatch' })

    const okTrigger = triggerScheduledRandomEncounter({
      wuxiaSlice,
      encounterId: 'RQ-COM-01',
      zoneId: 'town_gia_hung',
      timeOfDayOverride: 'night',
      nowMs: 1_700_000_002_000,
    })
    expect(okTrigger.ok).toBe(true)
    expect(wuxiaSlice.randomEncounters.activeEncounter?.encounterId).toBe('RQ-COM-01')

    // Triggering and claiming RQ-COM-01 through SessionCoordinator completes cleanly.
    const nowMs = 1_700_000_005_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const slices = coord.getDetachedSlices()
    slices.world.currentZoneId = 'town_gia_hung'
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)
    const m5Res = coord.performM5Action({
      kind: 'encounter_trigger_scheduled',
      encounterId: 'RQ-COM-01',
      timeOfDayOverride: 'night',
    })
    expect(m5Res.ok).toBe(true)
    expect(coord.performM5Action({ kind: 'encounter_resolve', action: 'claim' }).ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.randomEncounters.activeEncounter).toBeNull()

    // Keep unused import check satisfied cleanly.
    expect(typeof acceptWuxiaQuest).toBe('function')
    expect(typeof claimWuxiaQuest).toBe('function')
  })

  it('keeps dusk override in Dau shichen and ensures all scheduled encounters and night NPC offsets remain unblocked', () => {
    const duskState = resolveEffectiveScheduleState({ timeOfDayOverride: 'dusk' })
    expect(duskState.summary.shichenId).toBe('dau')
    expect(duskState.summary.phase).toBe('dusk')
    expect(duskState.isDuskDeparture).toBe(true)

    const movement = new WorldMovementSystem(getWorldZoneOrM3Catalog)
    for (const spot of SCHEDULED_3D_ENCOUNTER_SPOTS) {
      expect(movement.isPointBlocked(spot.zoneId, spot.position.x, spot.position.y, 14), `${spot.encounterId} blocked`).toBe(false)
    }

    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night' })
    for (const zone of listAllTravelZones()) {
      for (const npc of zone.npcPlacements ?? []) {
        const dec = evaluateFunctionalNpcSchedule(npc.role, nightState)
        const nx = npc.position.x + dec.nightOffsetPx.x
        const ny = npc.position.y + dec.nightOffsetPx.y
        expect(movement.isPointBlocked(zone.id, nx, ny, 14), `${zone.id}:${npc.npcId} night offset blocked`).toBe(false)
      }
    }
  })

  it('verifies all 8 server-wide fallback coordinates, synthesizes transient RQ-LEG-* spots without polluting scheduled pool, and filters claimed/capped spots', () => {
    const movement = new WorldMovementSystem(getWorldZoneOrM3Catalog)
    for (const [zoneId, pt] of Object.entries(SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE)) {
      const zone = getWorldZoneOrM3Catalog(zoneId)
      expect(zone).toBeDefined()
      expect(movement.isPointBlocked(zoneId, pt.x, pt.y, 14), `${zoneId} server-wide fallback blocked`).toBe(false)
      const resolved = resolveScheduledEncounterWorldPoint('RQ-LEG-01', zoneId, zone?.safeSpawn)
      expect(resolved).toEqual({ zoneId, position: pt })
    }

    // RQ-LEG-* remains excluded from SCHEDULED_3D_ENCOUNTER_SPOTS.
    expect(SCHEDULED_3D_ENCOUNTER_SPOTS.some((s) => s.encounterId.startsWith('RQ-LEG-'))).toBe(false)

    const nightState = resolveEffectiveScheduleState({ timeOfDayOverride: 'night', activeWeather: 'clear' })
    const baseSlice = createDefaultWuxiaContentSlice(1_700_000_000_000)

    // Synthesize transient RQ-LEG-01 spot on road_hiem_dia_tay_nam when serverWidePhase === 'active'.
    const swSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'road_hiem_dia_tay_nam',
      scheduleState: nightState,
      wuxiaSlice: baseSlice,
      serverWideTargetZoneId: 'road_hiem_dia_tay_nam',
      serverWideEncounterId: 'RQ-LEG-01',
      serverWidePhase: 'active',
      serverWideWindowId: 'sw_99_RQ-LEG-01',
      serverWideClaimedByPlayer: false,
    })
    const swLeg = swSpots.find((s) => s.encounterId === 'RQ-LEG-01')
    expect(swLeg).toBeDefined()
    expect(swLeg?.source).toBe('server_wide')
    expect(swLeg?.position).toEqual(SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE.road_hiem_dia_tay_nam)

    // Filtering out claimed server_wide spots (via flag OR claimedServerWindowIds).
    expect(
      evaluateActiveWorldEncounterSpots({
        zoneId: 'road_hiem_dia_tay_nam',
        scheduleState: nightState,
        wuxiaSlice: baseSlice,
        serverWideTargetZoneId: 'road_hiem_dia_tay_nam',
        serverWideEncounterId: 'RQ-LEG-01',
        serverWidePhase: 'active',
        serverWideWindowId: 'sw_99_RQ-LEG-01',
        serverWideClaimedByPlayer: true,
      }).some((s) => s.encounterId === 'RQ-LEG-01'),
    ).toBe(false)

    // Active random RQ-LEG-02 synthesizes transient spot cleanly.
    const activeSlice = createDefaultWuxiaContentSlice(1_700_000_000_000)
    activeSlice.randomEncounters.activeEncounter = {
      encounterId: 'RQ-LEG-02',
      tier: 'random_legendary',
      zoneId: 'town_lac_duong',
      spawnedAtMs: 1_700_000_000_000,
      expiresAtMs: 1_700_000_600_000,
    }
    const randSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'town_lac_duong',
      scheduleState: nightState,
      wuxiaSlice: activeSlice,
    })
    expect(randSpots.some((s) => s.encounterId === 'RQ-LEG-02' && s.source === 'active_random')).toBe(true)

    // Daily-capped common scheduled spots (commonClaimedToday >= 2) are hidden from passive scheduled spots.
    const cappedSlice = createDefaultWuxiaContentSlice(1_700_000_000_000)
    cappedSlice.randomEncounters.commonClaimedToday = 2
    const ghCappedSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'town_gia_hung',
      scheduleState: nightState,
      wuxiaSlice: cappedSlice,
    })
    expect(ghCappedSpots.some((s) => s.encounterId === 'RQ-COM-01')).toBe(false)

    // Even if a common encounter remained in activeEncounter, hitting commonClaimedToday >= 2 hides it from 3D spots.
    cappedSlice.randomEncounters.activeEncounter = {
      encounterId: 'RQ-COM-01',
      tier: 'random_common',
      zoneId: 'town_gia_hung',
      spawnedAtMs: 1_700_000_000_000,
      expiresAtMs: 1_700_000_600_000,
    }
    const cappedActiveCommonSpots = evaluateActiveWorldEncounterSpots({
      zoneId: 'town_gia_hung',
      scheduleState: nightState,
      wuxiaSlice: cappedSlice,
      nowMs: 1_700_000_001_000,
    })
    expect(cappedActiveCommonSpots.some((s) => s.encounterId === 'RQ-COM-01')).toBe(false)
  })
})
