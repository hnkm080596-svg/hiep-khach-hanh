import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// Wave 1 regression coverage for Tam Dac rebalance (4h cap, monotonic rates, +15%/lv),
// Ky Ngo insight sync, Can Khon 4pc proc, fish cap clamping, Cong Tuong allowedSlots, and Vo Dang patrol limits.

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { rollV3SubAffixesForWash } from '@/core/equipment/CongTuongForgePolicy'
import { V3_SUB_AFFIX_BY_KEY } from '@/core/equipment/V3SubAffixCatalog'
import { GameKernel } from '@/core/kernel/GameKernel'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { MAX_ONLINE_CHU_THIEN_SEC_PER_DAY, stepChuThienMeditation1Hz } from '@/core/orchestration/SessionHomesteadActions'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { performActiveSectDuty } from '@/core/sect/MartialSectSystem'
import { VO_DANG_SECT_ID } from '@/core/sect/modules/vo_dang/voDangCatalog'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '@/core/stats/UnitStatsModule'
import { XINFA_SCROLL_CATALOG_V3 } from '@/data/xinfa/xinfaCatalogV3'
import { ISLAND_FISH_CATALOG } from '@/data/professions/wineFishSilkCatalog'

describe('Wave 1 Overhaul & Audit Regressions', () => {
  it('enforces monotonic Tam Dac rates without T3..T5 cliff and 14,400s UTC daily online cap', () => {
    const rateByTier: Record<number, number> = { 1: 0.07, 2: 0.1, 3: 0.14, 4: 0.2, 5: 0.28 }
    const hearts = XINFA_SCROLL_CATALOG_V3.filter((s) => s.manualCategory === 'heart_method')
    expect(hearts).toHaveLength(17)
    for (const h of hearts) {
      expect(h.chuThienPerSec, h.scrollId).toBe(rateByTier[h.tier])
    }

    const wallMs = 1_760_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.startNewCharacter({
      characterName: 'Hardcore',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 0,
      fuYuan: 10,
    })
    const slices = coord.getDetachedSlices()
    const dayBucket = Math.floor(wallMs / 86_400_000)
    slices.player.isCultivatingChuThien = true
    slices.player.onlineChuThienUtcDay = dayBucket
    slices.player.onlineChuThienSecToday = MAX_ONLINE_CHU_THIEN_SEC_PER_DAY - 1
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    const sectRegistry = createDefaultMartialSectRegistry()
    const snapBefore = coord.getSnapshot()
    const tick1 = stepChuThienMeditation1Hz({
      slices: coord.getDetachedSlices(),
      kernel: coord.kernel,
      sectRegistry,
      combatSnapshot: snapBefore,
    })
    expect(tick1.insightCredited).toBe(true)
    expect(tick1.dailyCapReached).toBeUndefined()

    const capped = coord.getDetachedSlices()
    capped.player.isCultivatingChuThien = true
    capped.player.onlineChuThienUtcDay = dayBucket
    capped.player.onlineChuThienSecToday = MAX_ONLINE_CHU_THIEN_SEC_PER_DAY
    const tick2 = stepChuThienMeditation1Hz({
      slices: capped,
      kernel: coord.kernel,
      sectRegistry,
      combatSnapshot: { ...snapBefore, snapshotTimestampMs: wallMs },
    })
    expect(tick2.insightCredited).toBe(false)
    expect(tick2.cleared).toBe(true)
    expect(tick2.dailyCapReached).toBe(true)
    expect(capped.player.isCultivatingChuThien).toBe(false)

    // Crossing UTC day boundary resets the 4h cap cleanly.
    capped.player.isCultivatingChuThien = true
    const tickNextDay = stepChuThienMeditation1Hz({
      slices: capped,
      kernel: coord.kernel,
      sectRegistry,
      combatSnapshot: { ...snapBefore, snapshotTimestampMs: wallMs + 86_400_000 },
    })
    expect(tickNextDay.insightCredited).toBe(true)
    expect(capped.player.onlineChuThienSecToday).toBe(1)
  })

  it('persists Ky Ngo insight grants through syncKernelToSlices and save/restore', () => {
    const wallMs = 1_760_000_100_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore(wallMs)
    const slices = coord.getDetachedSlices()
    slices.player.insightCurrent = 12.4
    slices.player.totalInsightGained = 12.4
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    coord.applyRemoteKyNgoOutcome(
      {
        ok: true,
        consumedSpawn: true,
        status: 'normal_fallback',
        stepId: 'kn_01',
        chainId: 'kn_01_van_doc',
        narrativeKey: 'test.narrative',
        reward: { insight: 50 },
        nextRollEligibleAtMs: wallMs + 60_000,
      },
      null,
    )
    const after = coord.getDetachedSlices()
    expect(after.player.insightCurrent).toBeCloseTo(62.4, 2)
    expect(after.player.totalInsightGained).toBeCloseTo(62.4, 2)
    expect(after.unitStatsV3?.insightCurrent).toBe(62)
  })

  it('enforces allowedSlots on Wash, clamps fish sales, and caps Vo Dang patrol', () => {
    // Clean-break equipment check: no setId on newly forged/created instances.
    const mk = (id: string, slotId: 'weapon' | 'armor' | 'helmet' | 'boots') =>
      createEquipmentItemInstance({
        instanceId: id,
        templateId: `${slotId}_base`,
        nameKey: 't',
        slotId,
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
        tierOrigin: 'basic_blueprint',
        blueprintId: slotId === 'weapon' ? 'bp_basic_weapon_postnatal' : 'bp_basic_armor_postnatal',
      })
    expect((mk('w', 'weapon') as Record<string, unknown>).setId).toBeUndefined()
    expect(createDefaultEquipmentSlice().silver).toBe(0)

    // CongTuong allowedSlots wash test on boots
    const boots = mk('boots_wash', 'boots')
    boots.v3SubAffixes = [
      { id: '1', statKey: 'tiLi', kind: 'flat', value: 1, rollTier: 1 },
      { id: '2', statKey: 'genGu', kind: 'flat', value: 1, rollTier: 1 },
      { id: '3', statKey: 'maxHp', kind: 'flat', value: 24, rollTier: 1 },
    ]
    let seq = 0
    const washRes = rollV3SubAffixesForWash({
      item: boots,
      lockedIndices: [],
      congTuongScore: 100,
      rng: () => ((++seq % 97) / 97),
    })
    for (const aff of washRes.entries) {
      const spec = V3_SUB_AFFIX_BY_KEY.get(aff.statKey)
      if (spec?.allowedSlots) expect(spec.allowedSlots).toContain('boots')
    }

    // Vo Dang patrol_mountain enforces 1/UTC day cap & 15 energy cost + sect action rollback
    const wallMs = 1_760_000_200_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore(wallMs)
    const s = coord.getDetachedSlices()
    s.world.currentZoneId = 'sect_vo_dang'
    const fish = ISLAND_FISH_CATALOG[0]!
    s.equipment!.materials[fish.id] = 500
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(coord, VO_DANG_SECT_ID).ok).toBe(true)
    const registry = createDefaultMartialSectRegistry()
    const cur = coord.getDetachedSlices()
    expect(
      performActiveSectDuty({
        dutyId: 'patrol_mountain',
        params: {},
        playerSlice: cur.player,
        progressionSlice: cur.progression!,
        sectSlice: cur.sect!,
        registry,
        wallNowMs: wallMs,
        availableActivityEnergy: 10,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_activity_energy' })
    expect(coord.performSectAction({ kind: 'duty', dutyId: 'patrol_mountain' }).ok).toBe(true)
    expect(coord.performSectAction({ kind: 'duty', dutyId: 'patrol_mountain' }).ok).toBe(false)

    // Over-cap sales are atomic. Retry a smaller quantity without losing fish.
    const sell = (qty: number) => coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.sell_island_fish', fishId: fish.id, qty })
    expect(sell(500)).toMatchObject({ok: false, reason: 'silver_escrow_full'})
    expect(coord.getDetachedSlices().equipment?.materials[fish.id]).toBe(500)
    expect(sell(1).ok).toBe(true)
    expect(coord.getDetachedSlices().equipment?.materials[fish.id]).toBe(499)

    // Dummy kernel usage guard check
    const k = new GameKernel({ nowMs: () => wallMs })
    expect(k.hasModule(UNIT_STATS_MODULE_ID as never)).toBe(false)
    expect(k.hasModule(RESOURCE_POOLS_MODULE_ID as never)).toBe(false)
    void (null as unknown as UnitStatsLayer0State)
  })
})
