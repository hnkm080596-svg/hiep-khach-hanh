import { describe, expect, it } from 'vitest'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'
import { utcWeekBucket } from '@/core/idle/GameClock'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  COMBAT_HEART_METHODS,
  PROFESSION_HEART_METHODS,
} from '@/data/heart-methods/heartMethodsCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import {
  collectAvailablePassives,
  computeProfessionCooldownDaysLeft,
  executeM2PanelAction,
} from './dispatchM2Action'

describe('dispatchM2Action', () => {
  it('routes starter talent draft, body progression, and merchant buy cleanly through SessionCoordinator', () => {
    const timeAuthority = new TimeAuthority({
      wallNow: () => 1_760_000_000_000,
      monotonicNow: () => 0,
    })
    const coordinator = new SessionCoordinator({ timeAuthority, random: () => 0.5 })
    coordinator.bootOrRestore()

    // Breakthrough starter talent rolling is purged in v3.2.
    expect(executeM2PanelAction(coordinator, { kind: 'roll_starter_talent' }, 1)).toBe(false)
    expect(coordinator.getDetachedSlices().progression?.selectedTalentIds).toEqual([])

    const starterEntry = STARTER_MERCHANT_CATALOG.find((e) => e.minRealmId === 'postnatal')
    expect(starterEntry).toBeDefined()
    if (starterEntry) {
      const initialSilver = coordinator.getDetachedSlices().equipment?.silver ?? 0
      const bought = executeM2PanelAction(
        coordinator,
        { kind: 'buy_merchant_entry', entryId: starterEntry.entryId },
        3,
      )
      expect(bought).toBe(initialSilver >= starterEntry.silverPrice)
    }

    const passives = collectAvailablePassives(
      coordinator.getDetachedSlices().progression,
      COMBAT_HEART_METHODS,
      PROFESSION_HEART_METHODS,
    )
    expect(passives.length).toBeGreaterThan(0)
  })

  it('computes Monday-UTC profession switch cooldown days left consistently across full 1..7 week span', () => {
    const prof = PROFESSION_HEART_METHODS[0]
    expect(prof).toBeDefined()
    if (prof) {
      const baseProg = createDefaultProgressionSlice()
      // Monday 2026-11-30 00:00:00 UTC -> exactly 7 days until next Monday 2026-12-07 00:00:00 UTC.
      const mondayStartMs = Date.UTC(2026, 10, 30, 0, 0, 0)
      const mondayBucket = utcWeekBucket(mondayStartMs)
      const lockedProg = {
        ...baseProg,
        equippedHeartMethods: { ...baseProg.equippedHeartMethods, professionId: prof.id },
        lastProfessionSwitchWeekBucket: mondayBucket,
      }
      expect(computeProfessionCooldownDaysLeft(lockedProg, mondayStartMs)).toBe(7)
      // Wednesday 2026-12-02 12:00:00 UTC -> 4.5 days -> ceil = 5 days left.
      expect(computeProfessionCooldownDaysLeft(lockedProg, Date.UTC(2026, 11, 2, 12, 0, 0))).toBe(5)
      // Sunday 2026-12-06 12:00:00 UTC -> 0.5 days -> ceil = 1 day left.
      expect(computeProfessionCooldownDaysLeft(lockedProg, Date.UTC(2026, 11, 6, 12, 0, 0))).toBe(1)
      // Next Monday 2026-12-07 00:00:00 UTC -> new week bucket -> 0 days left.
      expect(computeProfessionCooldownDaysLeft(lockedProg, Date.UTC(2026, 11, 7, 0, 0, 0))).toBe(0)
    }
  })
})
