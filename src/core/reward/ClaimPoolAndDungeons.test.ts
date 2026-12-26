import { describe, expect, it } from 'vitest'
import { CLAIM_OFFER_TTL_MS } from '../contracts/dungeonReward'
import { createDefaultSaveV1Slices } from '../../services/save/SaveCoordinator'
import { createDefaultEquipmentSlice } from '../../services/save/slices/equipmentSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { GOLDEN_WORLD_BOSSES, JX1_AURAS_CATALOG, WUXIA_DUNGEONS_CATALOG, resolveRealmIdFromZoneTier } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator, type SessionSaveStoragePort } from '../orchestration/SessionCoordinator'
import { caiBangModule } from '../sect/modules/cai_bang/caiBangModule'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import {
  acceptAssassinContract,
  completeAssassinContract,
  completeDungeonRun,
  createDefaultDungeonRewardSlice,
  enterDungeon,
  recordGoldenBossContribution,
} from '../dungeon/DungeonSystem'
import {
  FULL_REFILL_SECONDS,
  claimPendingRewardOffer,
  dismissPendingRewardOffer,
  getStaminaMaxFromSelfGenGu,
  refillClaimPool,
} from './ClaimResourcePool'

function createMemoryPort(): SessionSaveStoragePort & { raw: unknown | null } {
  return {
    raw: null,
    loadRaw() {
      return this.raw
    },
    saveRaw(env) {
      this.raw = structuredClone(env)
    },
  }
}

describe('M6 ClaimResourcePool (24h), 7 Dungeons, JX1 Bestiary & Golden Bosses', () => {
  it('enforces 24h full stamina refill, smooth self-GenGu caps (480..840), 1x/2x/3x claims, 72h expiry, and 0 equipment drops', () => {
    expect(FULL_REFILL_SECONDS).toBe(86_400)
    expect(getStaminaMaxFromSelfGenGu(0)).toBe(480)
    expect(getStaminaMaxFromSelfGenGu(90)).toBe(600)
    expect(getStaminaMaxFromSelfGenGu(170)).toBe(720)
    expect(getStaminaMaxFromSelfGenGu(250)).toBe(840)

    const player = createDefaultPlayerSlice(0)
    const equipment = createDefaultEquipmentSlice()
    const economy = createDefaultProfessionEconomySlice(0)
    const wuxia = createDefaultWuxiaContentSlice(0)
    const dungeonSlice = createDefaultDungeonRewardSlice(0)

    player.staminaCurrent = 0
    const halfway = refillClaimPool(player, 12 * 3_600_000, 1, 0)
    expect(halfway.recovered).toBeCloseTo(240, 2)
    expect(halfway.staminaCurrent).toBeCloseTo(240, 2)

    const full = refillClaimPool(player, 24 * 3_600_000, 1, 90)
    expect(full.staminaMax).toBe(600)
    expect(full.staminaCurrent).toBeCloseTo(540, 2)

    player.staminaCurrent = 0
    player.staminaLastRefillMs = 0
    const fullWith90GenGu = refillClaimPool(player, 24 * 3_600_000, 1, 90)
    expect(fullWith90GenGu.staminaCurrent).toBeCloseTo(600, 2)

    // Unlimited dungeon entries cost 0 stamina and 0 daily cap.
    for (let i = 0; i < 4; i += 1) {
      expect(
        enterDungeon({
          dungeonId: 'dungeon_tang_kinh_cac',
          playerSlice: player,
          dungeonSlice,
          nowMs: 24 * 3_600_000,
        }).ok,
      ).toBe(true)
      expect(
        completeDungeonRun({
          dungeonId: 'dungeon_tang_kinh_cac',
          dungeonSlice,
          nowMs: 24 * 3_600_000 + i,
        }).ok,
      ).toBe(true)
    }
    expect(player.staminaCurrent).toBeCloseTo(600, 2)
    expect(dungeonSlice.dungeonClearCounts.dungeon_tang_kinh_cac).toBe(4)

    // Claiming 2x deducts baseCost * 2, grants combatExp/materials/silver, and adds 0 completed gear.
    const firstOfferId = dungeonSlice.pendingOffers[0]!.offerId
    const claimRes = claimPendingRewardOffer({
      offerId: firstOfferId,
      tier: 2,
      nowMs: 24 * 3_600_000 + 100,
      playerSlice: player,
      equipmentSlice: equipment,
      economySlice: economy,
      dungeonSlice,
      wuxiaSlice: wuxia,
    })
    expect(claimRes).toMatchObject({ ok: true, staminaSpent: 80, silverCredited: 120 })
    expect(player.staminaCurrent).toBeCloseTo(520, 2)
    expect(player.combatExp).toBe(360)
    expect(equipment.bag).toHaveLength(0)

    // Dismissing costs 0 stamina; 72h expiry prunes stale offers.
    const secondOfferId = dungeonSlice.pendingOffers[1]!.offerId
    expect(dismissPendingRewardOffer(dungeonSlice, secondOfferId)).toEqual({ ok: true })
    expect(player.staminaCurrent).toBeCloseTo(520, 2)

    const staleOfferId = dungeonSlice.pendingOffers[0]!.offerId
    expect(
      claimPendingRewardOffer({
        offerId: staleOfferId,
        tier: 1,
        nowMs: 24 * 3_600_000 + CLAIM_OFFER_TTL_MS + 10,
        playerSlice: player,
        equipmentSlice: equipment,
        economySlice: economy,
        dungeonSlice,
      }),
    ).toEqual({ ok: false, reason: 'offer_expired' })
  })

  it('tracks 7 dungeons, 6 JX1 auras, 5 Golden World Bosses, 3/day assassin cap, Cai Bang intel, and Save v1 omit parity', () => {
    expect(WUXIA_DUNGEONS_CATALOG).toHaveLength(7)
    expect(JX1_AURAS_CATALOG).toHaveLength(6)
    expect(GOLDEN_WORLD_BOSSES).toHaveLength(5)
    expect(resolveRealmIdFromZoneTier(0)).toBe('postnatal')
    expect(resolveRealmIdFromZoneTier(3)).toBe('great_grandmaster')

    let wallMs = 1_700_000_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
    const storage = createMemoryPort()
    const session = new SessionCoordinator({ timeAuthority: clock, storage })

    // Verify M1-M5 omit parity (bundle lacking dungeonReward restores cleanly).
    const m1Bundle = createDefaultSaveV1Slices(wallMs)
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: m1Bundle }, wallMs).restored).toBe(true)
    expect(session.getM6Snapshot().canAccessBeggarIntel).toBe(false)

    // Cai Bang enrollment is locked in live v3.2; preserved dormant MarketIntelHook still reports true on legacy/hydrated Cai Bang saves.
    expect(session.enrollSect('cai_bang', 'tinh_y')).toEqual({ ok: false, reason: 'sect_not_open_yet' })
    const hydratedCaiBang = session.getDetachedSlices()
    hydratedCaiBang.player.sectId = 'cai_bang'
    hydratedCaiBang.sect!.activeSectId = 'cai_bang'
    hydratedCaiBang.sect!.rankId = caiBangModule.ranksAndDuties[0]!.rankId
    hydratedCaiBang.sect!.sectStateById.cai_bang = caiBangModule.createDefaultState({
      branch: 'tinh_y',
    }) as unknown as Record<string, unknown>
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: hydratedCaiBang }, wallMs).restored).toBe(true)
    expect(session.getM6Snapshot().canAccessBeggarIntel).toBe(true)

    // Assassin contracts capped at 3 per UTC day; Golden World Boss contribution awards offer.
    const state = session.getDetachedSlices()
    const dungeonSlice = state.dungeonReward!
    for (let i = 0; i < 3; i += 1) {
      expect(acceptAssassinContract({ dungeonSlice, nowMs: wallMs, zoneTierIndex: 1 }).ok).toBe(true)
      expect(completeAssassinContract({ dungeonSlice, nowMs: wallMs }).ok).toBe(true)
    }
    expect(acceptAssassinContract({ dungeonSlice, nowMs: wallMs, zoneTierIndex: 1 })).toEqual({
      ok: false,
      reason: 'daily_assassin_cap_reached',
    })

    expect(
      recordGoldenBossContribution({
        dungeonSlice, nowMs: wallMs,
        bossId: 'boss_gold_metal',
        damageDealt: 12_500,
      }).ok,
    ).toBe(true)

    expect(session.restoreAndSettle({version: 3, savedAtMs: wallMs, slices: state}, wallMs).restored).toBe(true)
    const m6Snap = session.getM6Snapshot()
    expect(m6Snap.dungeonReward.weeklyWorldBossDamage).toBe(12_500)
    expect(m6Snap.dungeonReward.pendingOffers).toHaveLength(4)

    // Direct DungeonSystem calls stay consistent across UTC day reset.
    const rawDungeon = m6Snap.dungeonReward
    wallMs += 86_400_000
    expect(acceptAssassinContract({ dungeonSlice: rawDungeon, zoneTierIndex: 2, nowMs: wallMs }).ok).toBe(true)
    expect(completeAssassinContract({ dungeonSlice: rawDungeon, nowMs: wallMs }).ok).toBe(true)
    expect(
      recordGoldenBossContribution({
        bossId: 'boss_gold_wood',
        damageDealt: 9_000,
        dungeonSlice: rawDungeon,
        nowMs: wallMs,
      }).ok,
    ).toBe(true)

    // Verify F5 Save v1 roundtrip preserves M6 offers and weekly damage.
    session.saveNow()
    const reloaded = new SessionCoordinator({ timeAuthority: clock, storage })
    expect(reloaded.bootOrRestore(wallMs).restored).toBe(true)
    expect(reloaded.getM6Snapshot().dungeonReward.weeklyWorldBossDamage).toBe(12_500)
    expect(reloaded.getM6Snapshot().canAccessBeggarIntel).toBe(true)
  })
})
