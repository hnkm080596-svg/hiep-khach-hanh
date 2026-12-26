import { describe, expect, it } from 'vitest'
import { SHARED_WORLD_RESOURCE_NODES } from '../../data/professions/wuXingWorldNodes'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultProfessionEconomySlice } from '../profession/WuXingProfessionSystem'
import { LocalSharedResourceWorld } from '../profession/SharedResourceWorld'
import { creditSilver } from '../economy/SilverLedger'
import { createDefaultWuxiaContentSlice, ensureActiveRecurringQuests, advanceWuxiaQuestProgress, claimWuxiaQuest } from '../quest/WuxiaQuestSystem'
import { completeDungeonRun, createDefaultDungeonRewardSlice, enterDungeon, acceptAssassinContract } from '../dungeon/DungeonSystem'
import { claimPendingRewardOffer, createPendingRewardOffer } from '../reward/ClaimResourcePool'
import { dungeonRewardSliceSchema, MAX_PENDING_REWARD_OFFERS } from '../contracts/dungeonReward'
import { UNALIGNED_TAN_TU_SCROLL_POOL, rollUnalignedTanTuScrollsForClaim } from '../dungeon/DungeonArenaRuntime'
import { SessionCoordinator } from './SessionCoordinator'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createInitialSixArtsProgress, gainSixArtExp } from '../six-arts/SixArtsSystem'

const base = 20_000 * 86_400_000

describe('hard-grind economy fairness', () => {
  it('pays 10 Activity Energy per common gather, blocks at zero, and never charges combat or cultivation resources', () => {
    let now = base
    const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => now }), random: () => 0 })
    session.startNewCharacter({ characterName: 'Balance Test', originId: 'vo_gia', gender: 'male', wuXing: 5, fuYuan: 5, hairId: 'default', outfitId: 'default' })
    const node = SHARED_WORLD_RESOURCE_NODES.find(n => n.nodeId === 'node_starter_iron_unlimited')!
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = node.zoneId
    slices.world.position = { ...node.position }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: now, slices }, now).restored).toBe(true)
    for (let i = 0; i < 36; i++) expect(session.performM4Action({ kind: 'world_harvest_node', nodeId: node.nodeId }).ok).toBe(true)
    expect(session.performM4Action({ kind: 'world_harvest_node', nodeId: node.nodeId }).reason).toBe('insufficient_activity_energy')
    const saved = session.saveNow()
    const state = session.getDetachedSlices()
    expect(state.equipment?.materials.quang_sat).toBe(108)
    expect(state.equipment?.materials.huyen_thiet_khoang).toBeUndefined()
    expect(state.player.staminaCurrent).toBe(480)
    expect(state.resourcePools?.cultivationSpirit).toBe(240)
    expect(state.resourcePools?.activityEnergy).toBeCloseTo(0, 3)
    now += 40 * 60_000
    expect(session.restoreAndSettle(saved, now).restored).toBe(true)
    expect(session.performM4Action({ kind: 'world_harvest_node', nodeId: node.nodeId }).ok).toBe(true)
    expect(SHARED_WORLD_RESOURCE_NODES.every(n => n.cooldownSeconds === 0)).toBe(true)
    expect(SHARED_WORLD_RESOURCE_NODES.filter(n => n.availability === 'unlimited').every(n => !n.rareDrops?.length)).toBe(true)
    expect(new LocalSharedResourceWorld().listZoneNodes(node.zoneId)).toContain(node)
  })

  it('guarantees daily and weekly silver independently of farm claim order, without resetting farm caps', () => {
    function run(farmFirst: boolean) {
      const ctx = {
        playerSlice: createDefaultPlayerSlice(base),
        equipmentSlice: createDefaultEquipmentSlice(),
        progressionSlice: createDefaultProgressionSlice(),
        economySlice: createDefaultProfessionEconomySlice(base),
        wuxiaSlice: createDefaultWuxiaContentSlice(base),
        nowMs: base,
      }
      ensureActiveRecurringQuests(ctx.wuxiaSlice, base)
      function farm() { return creditSilver(ctx.equipmentSlice, ctx.economySlice.silverLedger, 550, 'combat', 0, base).credited }
      if (farmFirst) expect(farm()).toBe(550)
      for (const [questId, delta, silver] of [['DQ-01', 5, 90], ['WK-01', 15, 300]] as const) {
        expect(advanceWuxiaQuestProgress({ wuxiaSlice: ctx.wuxiaSlice, questId, delta }).ok).toBe(true)
        expect(claimWuxiaQuest({ questId, currentZoneId: 'zone_starter_courtyard', rewardCtx: ctx }).silverCredited).toBe(silver)
        expect(claimWuxiaQuest({ questId, currentZoneId: 'zone_starter_courtyard', rewardCtx: ctx }).ok).toBe(false)
      }
      if (!farmFirst) expect(farm()).toBe(550)
      expect(ctx.economySlice.silverLedger.dailyGeneralEarned).toBe(550)
      return ctx.equipmentSlice.silver
    }
    expect(run(true)).toBe(run(false))
  })

  it('blocks new activities at the soft admission cap but serializes every legitimately earned reward', () => {
    const dungeonSlice = createDefaultDungeonRewardSlice(base)
    for (let i = 0; i < MAX_PENDING_REWARD_OFFERS; i++) {
      expect(completeDungeonRun({ dungeonId: 'dungeon_tang_kinh_cac', dungeonSlice, nowMs: base }).ok).toBe(true)
    }
    const ids = dungeonSlice.pendingOffers.map(o => o.offerId)
    expect(enterDungeon({ dungeonId: 'dungeon_tang_kinh_cac', dungeonSlice, playerSlice: createDefaultPlayerSlice(base), nowMs: base }).reason).toBe('reward_queue_full')
    expect(acceptAssassinContract({ dungeonSlice, zoneTierIndex: 0, nowMs: base }).reason).toBe('reward_queue_full')
    createPendingRewardOffer({ slice: dungeonSlice, sourceKind: 'golden_world_boss', sourceId: 'earned_boss', titleKey: 'boss', nowMs: base, baseStaminaCost: 40, zoneTierIndex: 0, rewards: { silver: 1, combatExp: 1, outfitTokens: 0, materials: {} } })
    expect(dungeonSlice.pendingOffers.map(o => o.offerId).slice(0, ids.length)).toEqual(ids)
    expect(dungeonRewardSliceSchema.parse(dungeonSlice).pendingOffers).toHaveLength(ids.length + 1)
  })

  it('rolls rare materials only on paid claims and gives x3 the same unique-scroll rolls as three x1s', () => {
    const dungeonSlice = createDefaultDungeonRewardSlice(base)
    const offer = completeDungeonRun({ dungeonId: 'dungeon_tang_kinh_cac', dungeonSlice, nowMs: base, rng: () => { throw Error('must not roll before claim') } }).offer!
    expect(offer.rareRollPending).toBe(true)
    expect(offer.rewards.materials.han_thiet).toBeUndefined()
    const playerSlice = createDefaultPlayerSlice(base)
    playerSlice.staminaCurrent = 480
    const equipmentSlice = createDefaultEquipmentSlice()
    const economySlice = createDefaultProfessionEconomySlice(base)
    expect(claimPendingRewardOffer({ offerId: offer.offerId, tier: 3, playerSlice, equipmentSlice, economySlice, dungeonSlice, nowMs: base, rng: () => 0 }).ok).toBe(true)
    expect(equipmentSlice.materials.han_thiet).toBe(3)
    const opts = { dungeonId: 'dungeon_co_lo_ren', rng: () => 0 }
    const three = rollUnalignedTanTuScrollsForClaim({ ...opts, tier: 3, ownedScrollIds: [] })
    const owned: string[] = []
    for (let i = 0; i < 3; i++) owned.push(...rollUnalignedTanTuScrollsForClaim({ ...opts, tier: 1, ownedScrollIds: owned }))
    expect(three).toEqual(owned)
    expect(three).toHaveLength(Math.min(3, UNALIGNED_TAN_TU_SCROLL_POOL.length))
    expect(new Set(three).size).toBe(three.length)
  })

  it('keeps professions gradual under sustained activity and prevents batch XP bypass', () => {
    const sequential = createInitialSixArtsProgress()
    const batched = createInitialSixArtsProgress()
    for (let i = 0; i < 240; i++) gainSixArtExp({ sixArts: sequential, artKey: 'cam_nghe', baseExp: 75 })
    gainSixArtExp({ sixArts: batched, artKey: 'cam_nghe', baseExp: 18_000 })
    expect(sequential.cam_nghe.score).toBe(batched.cam_nghe.score)
    expect(sequential.cam_nghe.exp).toBeCloseTo(batched.cam_nghe.exp, 1)
    // Ten days spending every Activity point on music is still far from mastery.
    expect(sequential.cam_nghe.score).toBeLessThan(100)
    expect(sequential.cam_nghe.score).toBeGreaterThan(70)
    for (let day = 10; day < 60; day++) gainSixArtExp({ sixArts: sequential, artKey: 'cam_nghe', baseExp: 24 * 75 })
    expect(sequential.cam_nghe.score).toBe(200)
  })

  it('gives the same 24h offline Insight in one or three settlements through production restore', () => {
    function run(hours: readonly number[]) {
      let now = base
      const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => now }), random: () => 0.99 })
      session.startNewCharacter({ characterName: 'Balance Test', originId: 'vo_gia', gender: 'male', wuXing: 5, fuYuan: 5, hairId: 'default', outfitId: 'default' })
      let insight = 0
      for (const h of hours) {
        const env = session.saveNow()
        now += h * 3_600_000
        const res = session.restoreAndSettle(env, now)
        expect(res.restored).toBe(true)
        insight += res.offlineReport!.insightGained
      }
      return insight
    }
    expect(run([24])).toBeCloseTo(2066.4, 2)
    expect(run([8, 8, 8])).toBeCloseTo(run([24]), 2)
    expect(run([48])).toBeCloseTo(run([24]), 2)
  })
})
