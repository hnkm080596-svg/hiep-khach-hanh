import { describe, expect, it } from 'vitest'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'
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

    expect(executeM2PanelAction(coordinator, { kind: 'roll_starter_talent' }, 1)).toBe(true)
    expect(coordinator.getDetachedSlices().progression?.selectedTalentIds.length).toBe(1)

    expect(executeM2PanelAction(coordinator, { kind: 'toggle_quan_the', enabled: true }, 2)).toBe(
      true,
    )
    expect(coordinator.getDetachedSlices().progression?.bodyChapters.quanTheEnabled).toBe(true)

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

  it('computes Monday-UTC profession switch cooldown days left consistently', () => {
    const nowMs = 1_760_000_000_000
    const currentBucket = Math.floor((Math.floor(nowMs / 86_400_000) + 3) / 7)
    const prof = PROFESSION_HEART_METHODS[0]
    expect(prof).toBeDefined()
    if (prof) {
      const baseProg = createDefaultProgressionSlice()
      const lockedProg = {
        ...baseProg,
        equippedHeartMethods: { ...baseProg.equippedHeartMethods, professionId: prof.id },
        lastProfessionSwitchWeekBucket: currentBucket,
      }
      const daysLeft = computeProfessionCooldownDaysLeft(lockedProg, nowMs)
      expect(daysLeft).toBeGreaterThanOrEqual(1)
      expect(daysLeft).toBeLessThanOrEqual(7)
    }
  })
})
