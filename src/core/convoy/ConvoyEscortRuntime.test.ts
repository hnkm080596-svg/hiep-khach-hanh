// Unit tests for 3D PvE Ho Tieu ConvoyEscortRuntime: 3 routes, Hoat Luc + 25% deposit spend,
// 5/day cap, 2-3 Son Tac ambush waves, HP-scaled Silver payout, and 0 Silver + deposit forfeit on break/abandon.

import { describe, expect, it } from 'vitest'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { createInitialResourcePoolsState } from '../economy/ResourcePoolsV3'
import {
  computeEscortDepositSilver,
  computeEscortSilverPayout,
  CONVOY_DAILY_CAP,
  CONVOY_ESCORT_ROUTES,
  ConvoyEscortRuntime,
} from './ConvoyEscortRuntime'

describe('ConvoyEscortRuntime (3D PvE Ho Tieu Escort)', () => {
  it('defines 3 routes from Gia Hung / Lac Duong Tieu Cuc with Quan Dao waypoints and 2-3 ambush waves', () => {
    expect(CONVOY_ESCORT_ROUTES.length).toBe(3)
    const ids = CONVOY_ESCORT_ROUTES.map((r) => r.routeId)
    expect(ids).toEqual(['convoy_tier_normal', 'convoy_tier_precious', 'convoy_tier_secret_ledger'])
    for (const route of CONVOY_ESCORT_ROUTES) {
      expect(['town_gia_hung', 'town_lac_duong']).toContain(route.originZoneId)
      expect(route.waypoints.length).toBeGreaterThanOrEqual(4)
      expect(route.ambushTriggers01.length).toBeGreaterThanOrEqual(2)
      expect(route.ambushTriggers01.length).toBeLessThanOrEqual(3)
      expect(route.activityEnergyCost).toBeGreaterThan(0)
      expect(route.baseSilverPayout).toBeGreaterThan(0)
    }
  })

  it('spends Hoat Luc (activityEnergy), opens high-tier route without realm lock, and rejects insufficient energy', () => {
    const pools = createInitialResourcePoolsState(1_000, 0)
    const runtime = new ConvoyEscortRuntime()

    // Insufficient Hoat Luc rejected cleanly.
    pools.activityEnergy = 20
    const lowEnergy = runtime.startEscort({
      routeId: 'convoy_tier_normal',
      playerRealmId: 'postnatal',
      resourcePools: pools,
    })
    expect(lowEnergy).toEqual({ ok: false, reason: 'insufficient_activity_energy' })
    expect(pools.activityEnergy).toBe(20)

    // Grandmaster secret_ledger route is enterable even for postnatal player when Hoat Luc suffices.
    pools.activityEnergy = 120
    const started = runtime.startEscort({
      routeId: 'convoy_tier_secret_ledger',
      playerRealmId: 'postnatal',
      resourcePools: pools,
      nowMs: 1_000,
    })
    expect(started.ok).toBe(true)
    expect(pools.activityEnergy).toBe(50)
    expect(runtime.getSnapshot().activityEnergySpent).toBe(70)
  })

  it('runs ambush waves along Quan Dao and settles lawful Silver scaled by surviving cart HP', () => {
    const vitals = new EntityVitalsSystem()
    const runtime = new ConvoyEscortRuntime(vitals)
    runtime.startEscort({
      routeId: 'convoy_tier_precious',
      playerRealmId: 'innate',
      nowMs: 10_000,
    })

    // Step until all 3 Son Tac ambush waves trigger and clear them via EntityVitalsSystem.
    let ambushesTriggered = 0
    for (let step = 0; step < 80 && runtime.getSnapshot().status === 'in_progress'; step += 1) {
      const tickRes = runtime.tick(1.0, 10_000 + step * 1_000)
      if (tickRes.ambushSpawned) {
        ambushesTriggered += 1
        // Verify cart halts while ambush bandits are alive.
        const posDuringAmbush = runtime.getSnapshot().progress01
        runtime.tick(2.0, 10_000 + step * 1_000)
        expect(runtime.getSnapshot().progress01).toBe(posDuringAmbush)

        // Bandits deal 300 damage to the cart on wave 1 (reducing cart HP from 1800 -> 1500).
        if (ambushesTriggered === 1) {
          runtime.applyBanditDamageToCart(300, 12_000)
        }
        for (const bandit of runtime.getActiveBanditEntities()) {
          runtime.applyPlayerDamageToBandit(bandit.id, bandit.maxHp + 500, 'player')
        }
      }
    }

    const done = runtime.getSnapshot()
    expect(ambushesTriggered).toBe(3)
    expect(done.status).toBe('completed')
    expect(done.progress01).toBe(1)
    expect(done.cartHp).toBe(1500)
    expect(done.depositSilver).toBe(90)
    expect(done.depositReturned).toBe(90)
    expect(done.depositLost).toBe(0)
    expect(done.silverPayout).toBe(computeEscortSilverPayout(360, 1500, 1800))
    expect(done.silverPayout).toBeLessThan(360)
    expect(done.silverPayout).toBeGreaterThan(200)
  })

  it('settles 0 Silver payout and forfeits 25% deposit when cart breaks mid-route', () => {
    const runtime = new ConvoyEscortRuntime()
    let silver = 100
    const start = runtime.startEscort({
      routeId: 'convoy_tier_normal',
      playerRealmId: 'postnatal',
      nowMs: 5_000,
      availableSilver: silver,
      spendDepositSilver: (dep) => {
        if (silver < dep) return false
        silver -= dep
        return true
      },
    })
    expect(start).toEqual({ ok: true })
    expect(silver).toBe(55)
    expect(computeEscortDepositSilver(180)).toBe(45)

    const hit = runtime.applyBanditDamageToCart(2_000, 6_000)
    expect(hit.ok).toBe(true)
    expect(hit.cartHpRemaining).toBe(0)
    expect(hit.status).toBe('cart_broken')
    expect(hit.depositLost).toBe(45)
    expect(hit.silverPayout).toBe(0)
    expect(computeEscortSilverPayout(180, 0, 1200)).toBe(0)
    expect(silver).toBe(55)
  })

  it('forfeits 25% deposit on abandon and enforces 5/day cap + sufficient deposit silver', () => {
    const runtime = new ConvoyEscortRuntime()
    expect(
      runtime.startEscort({
        routeId: 'convoy_tier_normal',
        playerRealmId: 'postnatal',
        dailyConvoyCount: CONVOY_DAILY_CAP,
        availableSilver: 100,
      }),
    ).toEqual({ ok: false, reason: 'daily_convoy_cap_reached' })
    expect(
      runtime.startEscort({
        routeId: 'convoy_tier_normal',
        playerRealmId: 'postnatal',
        dailyConvoyCount: 0,
        availableSilver: 20,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_silver' })

    expect(
      runtime.startEscort({
        routeId: 'convoy_tier_normal',
        playerRealmId: 'postnatal',
        availableSilver: 100,
      }).ok,
    ).toBe(true)
    expect(runtime.abandonEscort(2_000)).toEqual({ ok: true, depositLost: 45 })
    expect(runtime.getSnapshot().status).toBe('abandoned')
  })
})
