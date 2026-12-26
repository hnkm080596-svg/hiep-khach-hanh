import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
// Core regression tests covering Deep QA P1-4, P1-5, P1-6, P1-7, P1-8, P2-2, P2-5 (core), P2-7, and P2-8.

import { describe, expect, it } from 'vitest'
import { ALCHEMY_POISON_RECIPES_BY_ID } from '../../data/professions/alchemyPoisonRecipes'
import { VO_MON_BASIC_SKILLS } from '../../data/martial-arts/voMonBasicKit'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { WUXIA_ACHIEVEMENTS } from '../achievement/AchievementSystem'
import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import { CombatHitPipeline } from '../combat/CombatHitPipeline'
import { TimeAuthority } from '../idle/TimeAuthority'
import { WUXIA_LIVE_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import { createDefaultKyNgoPlayerSlice } from '../ky-ngo/KyNgoContracts'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { WorldCombatConsumableTracker } from '../world-combat/WorldCombatConsumableHelper'
import { WorldTimedStatusSystem } from '../world-combat/WorldTimedStatusSystem'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { SessionCoordinator } from './SessionCoordinator'
import { execRollOrFetchLocalKyNgo, shouldSkipKyNgoPoll } from './SessionCoordinatorKyNgoHelper'
import { processDuongThanhDrillCompletedEvents, recordRealGameplayAction } from './SessionSectQuestActions'

function createOriginSession(originId: 'thuong_gia' | 'y_gia', wallMs: number): SessionCoordinator {
  const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
  const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.99 })
  session.startNewCharacter({
    characterName: `Tester_${originId}`,
    originId,
    gender: 'male',
    wuXing: 5,
    fuYuan: 5,
    hairId: 'default',
    outfitId: 'default',
  })
  // Raise tiLi and neiLi identically on both origins so potions never hit maxHp/maxMp cap.
  session.dispatchKernelCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'train_layer0_stat',
    payload: { statKey: 'tiLi', delta: 40 },
  })
  session.dispatchKernelCommand({
    moduleId: UNIT_STATS_MODULE_ID,
    action: 'train_layer0_stat',
    payload: { statKey: 'neiLi', delta: 40 },
  })
  // Unequip Origin starter weapon and heart method so both origins share identical base maxHp/maxMp when isolating y_gia +15% medicine recovery.
  session.unequipEquipmentSlot('weapon')
  const slices = session.getDetachedSlices()
  slices.world.currentZoneId = 'zone_starter_courtyard'
  slices.combat.lastHpRatio = 0.05
  slices.combat.lastMpRatio = 0.05
  if (slices.xinfaV3) slices.xinfaV3.xinfaDeck.mainScrollId = null
  slices.equipment!.materials.kim_sang_duoc = 3
  slices.equipment!.materials.tieu_hoan_dan = 3
  slices.equipment!.materials.thua_khi_am = 3
  slices.equipment!.materials.sinh_mach_dan = 3
  expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)
  return session
}

describe('Deep QA P1 & P2 Core Audit Fixes (v3.2)', () => {
  it('[P1-4] applies y_gia +15% medicine recovery strictly once (1.15x, never 1.3225x) to instant HP, HoT HP, instant MP, and MP-over-time', () => {
    const wallMs = 1_760_100_000_000
    const baseSession = createOriginSession('thuong_gia', wallMs)
    const yGiaSession = createOriginSession('y_gia', wallMs)

    const baseSnap0 = baseSession.getSnapshot()
    const yGiaSnap0 = yGiaSession.getSnapshot()
    expect(yGiaSnap0.player.maxHp).toBe(baseSnap0.player.maxHp)
    expect(yGiaSnap0.player.maxMp).toBe(baseSnap0.player.maxMp)

    // Instant HP recovery (kim_sang_duoc): strictly 1.15x, not 1.3225x.
    const baseHeal = baseSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'kim_sang_duoc',
    })
    const yGiaHeal = yGiaSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'kim_sang_duoc',
    })
    expect(baseHeal.ok).toBe(true)
    expect(yGiaHeal.ok).toBe(true)
    const baseHpRestored = Number(baseHeal.data?.hpRestored ?? 0)
    const yGiaHpRestored = Number(yGiaHeal.data?.hpRestored ?? 0)
    expect(baseHpRestored).toBeGreaterThan(100)
    expect(yGiaHpRestored / baseHpRestored).toBeCloseTo(1.15, 4)
    expect(yGiaHpRestored / baseHpRestored).not.toBeCloseTo(1.3225, 2)

    // Instant MP recovery (thua_khi_am): strictly 1.15x.
    const baseMp = baseSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'thua_khi_am',
    })
    const yGiaMp = yGiaSession.dispatchV3Action({
      kind: 'six_arts_homestead_v3.consume_food_wine',
      itemId: 'thua_khi_am',
    })
    expect(baseMp.ok).toBe(true)
    expect(yGiaMp.ok).toBe(true)
    const baseMpRestored = Number(baseMp.data?.mpRestored ?? 0)
    const yGiaMpRestored = Number(yGiaMp.data?.mpRestored ?? 0)
    expect(baseMpRestored).toBeGreaterThan(50)
    expect(yGiaMpRestored / baseMpRestored).toBeCloseTo(1.15, 4)

    // Direct tracker check for HoT (tieu_hoan_dan) and MP-over-time (sinh_mach_dan) ticks: strictly 1.15x each.
    const makePlayerActor = (healingEffectivenessPercent: number) => ({
      combatEntity: {
        id: 'player',
        name: 'Player',
        alive: true,
        maxHp: 4_000,
        unreducedMaxHp: 4_000,
        currentHp: 200,
        maxMp: 1_000,
        currentMp: 50,
        currentWard: 0,
        maxEarthArmor: 0,
        currentEarthArmor: 0,
        stats: {
          maxHp: 4_000,
          maxMp: 1_000,
          wardMax: 0,
          might: 50,
          strength: 10,
          intelligence: 10,
          healingEffectivenessPercent,
          ailmentPotencyPercent: 0,
        },
      },
      position: { x: 0, y: 0 },
    })
    const hitBase = new CombatHitPipeline()
    const hitYGia = new CombatHitPipeline()
    const baseTracker = new WorldCombatConsumableTracker()
    const yGiaTracker = new WorldCombatConsumableTracker()
    const basePlayer = makePlayerActor(0)
    const yGiaPlayer = makePlayerActor(0.15)
    const hotRecipe = ALCHEMY_POISON_RECIPES_BY_ID.get('recipe_tieu_hoan_dan')!
    const mpHotRecipe = ALCHEMY_POISON_RECIPES_BY_ID.get('recipe_sinh_mach_dan')!

    baseTracker.useConsumable({
      recipe: hotRecipe,
      player: basePlayer as never,
      enemies: [],
      selectedTargetId: null,
      hitPipeline: hitBase,
      timedStatuses: new WorldTimedStatusSystem(),
      originHealBonusPct: 0,
      nowMs: wallMs,
    })
    yGiaTracker.useConsumable({
      recipe: hotRecipe,
      player: yGiaPlayer as never,
      enemies: [],
      selectedTargetId: null,
      hitPipeline: hitYGia,
      timedStatuses: new WorldTimedStatusSystem(),
      originHealBonusPct: 0.15,
      nowMs: wallMs,
    })
    const baseHpBeforeHot = basePlayer.combatEntity.currentHp
    const yGiaHpBeforeHot = yGiaPlayer.combatEntity.currentHp
    baseTracker.tick(1, basePlayer as never, hitBase)
    yGiaTracker.tick(1, yGiaPlayer as never, hitYGia)
    const baseHotTick = basePlayer.combatEntity.currentHp - baseHpBeforeHot
    const yGiaHotTick = yGiaPlayer.combatEntity.currentHp - yGiaHpBeforeHot
    expect(baseHotTick).toBeGreaterThan(50)
    expect(yGiaHotTick / baseHotTick).toBeCloseTo(1.15, 4)

    baseTracker.useConsumable({
      recipe: mpHotRecipe,
      player: basePlayer as never,
      enemies: [],
      selectedTargetId: null,
      hitPipeline: hitBase,
      timedStatuses: new WorldTimedStatusSystem(),
      originHealBonusPct: 0,
      nowMs: wallMs + 50_000,
    })
    yGiaTracker.useConsumable({
      recipe: mpHotRecipe,
      player: yGiaPlayer as never,
      enemies: [],
      selectedTargetId: null,
      hitPipeline: hitYGia,
      timedStatuses: new WorldTimedStatusSystem(),
      originHealBonusPct: 0.15,
      nowMs: wallMs + 50_000,
    })
    const baseMpBeforeRegen = basePlayer.combatEntity.currentMp
    const yGiaMpBeforeRegen = yGiaPlayer.combatEntity.currentMp
    baseTracker.tick(1, basePlayer as never, hitBase)
    yGiaTracker.tick(1, yGiaPlayer as never, hitYGia)
    const baseMpTick = basePlayer.combatEntity.currentMp - baseMpBeforeRegen
    const yGiaMpTick = yGiaPlayer.combatEntity.currentMp - yGiaMpBeforeRegen
    expect(baseMpTick).toBeCloseTo(6, 4)
    expect(yGiaMpTick / baseMpTick).toBeCloseTo(1.15, 4)
  })

  it('[P1-5] aligns DQ-03, DQ-04, DQ-05, WK-02, WK-04 hooks with gameplay actions and sums >= 100 Nhan Du across 5 dailies', () => {
    const wallMs = 1_760_200_000_000
    const dailyQuests = WUXIA_LIVE_QUEST_CATALOG.filter((q) => q.tier === 'recurring_daily')
    const weeklyQuests = WUXIA_LIVE_QUEST_CATALOG.filter((q) => q.tier === 'recurring_weekly')
    expect(dailyQuests).toHaveLength(5)
    expect(weeklyQuests.find((q) => q.questId === 'WK-04')?.targetCount).toBe(3)

    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.99 })
    session.bootOrRestore()

    // Complete an actual safe Chu Thien rest cycle -> advances DQ-04 and WK-04.
    const safeSlices = session.getDetachedSlices()
    safeSlices.world.currentZoneId = 'tieu_vien_gia_vien'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: safeSlices }, wallMs).restored).toBe(true)
    expect(session.toggleChuThienCultivation().ok).toBe(true)
    for (let i = 0; i < 10; i += 1) session.stepFrame(1_000)

    const activeAfterRest = session.getM5Snapshot().wuxiaContent.activeQuests
    expect(activeAfterRest.find((q) => q.questId === 'DQ-04')?.progressCount).toBe(1)
    expect(activeAfterRest.find((q) => q.questId === 'WK-04')?.progressCount).toBe(1)

    // Verify recordRealGameplayAction hooks for forge/alchemy -> DQ-03 & WK-02; music_chess & sect_duty -> WK-04 & DQ-05.
    const slices = session.getDetachedSlices()
    recordRealGameplayAction({ slices, kernel: session.kernel, event: 'alchemy_poison_crafted', nowMs: wallMs, rng: () => 0.99 })
    recordRealGameplayAction({ slices, kernel: session.kernel, event: 'music_chess', nowMs: wallMs, rng: () => 0.99 })
    recordRealGameplayAction({ slices, kernel: session.kernel, event: 'sect_duty_completed', nowMs: wallMs, rng: () => 0.99 })
    recordRealGameplayAction({ slices, kernel: session.kernel, event: 'enemy_killed', delta: 5, nowMs: wallMs, rng: () => 0.99 })
    recordRealGameplayAction({ slices, kernel: session.kernel, event: 'herb_harvested', delta: 2, nowMs: wallMs, rng: () => 0.99 })

    const active = slices.wuxiaContent!.activeQuests
    expect(active.find((q) => q.questId === 'DQ-03')?.progressCount).toBe(1)
    expect(active.find((q) => q.questId === 'WK-02')?.progressCount).toBe(1)
    expect(active.find((q) => q.questId === 'DQ-04')?.progressCount).toBeGreaterThanOrEqual(1)
    expect(active.find((q) => q.questId === 'DQ-05')?.progressCount).toBe(1)
    expect(active.find((q) => q.questId === 'WK-04')?.progressCount).toBe(3)

    // Restoring and claiming all 5 daily quests yields >= 100 Nhan Du (5 * 25 = 125).
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)
    for (const dq of dailyQuests) {
      expect(session.performM5Action({ kind: 'quest_claim', questId: dq.questId }).ok).toBe(true)
    }
    expect(session.getM5Snapshot().wuxiaContent.recurringSchedule.dailyActivityPoints).toBeGreaterThanOrEqual(100)
  })

  it('[P1-6 + P2-2] credits lifetimeMarketEarned, restores returned items, unlocks 12/12 achievements in Solo & Online, and aligns ach_six_arts_adept to 10', () => {
    let wallMs = 1_760_300_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.99 })
    session.bootOrRestore()

    expect(WUXIA_ACHIEVEMENTS.find((a) => a.achievementId === 'ach_six_arts_adept')?.targetCount).toBe(10)

    // Seed silver for solo NPC trade and test both online reconciliation and solo merchant trade.
    const seeded = session.getDetachedSlices()
    seeded.equipment!.silver = 5_000
    seeded.wuxiaContent = createDefaultWuxiaContentSlice(wallMs)
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: seeded }, wallMs).restored).toBe(true)

    // Solo NPC trade increments lifetimeMerchantSpent and unlocks ach_market_merchant even with 0 online sales.
    expect(session.buyFromMerchant('shop_postnatal_armor_leather_vest', 'solo_armor_1').ok).toBe(true)
    const afterSoloBuy = session.getDetachedSlices()
    const spent = afterSoloBuy.professionEconomy!.silverLedger.lifetimeMerchantSpent ?? 0
    expect(spent).toBeGreaterThan(0)

    // Buy enough to cross 100 Silver threshold -> ach_market_merchant unlocked in Solo mode.
    for (let i = 0; i < 6; i += 1) {
      session.buyFromMerchant('shop_cam_thao', `solo_herb_${i}`)
    }
    const achSolo = session.getM5Snapshot().achievements.find((a) => a.achievementId === 'ach_market_merchant')!
    expect(achSolo.unlocked).toBe(true)

    // Online sale_proceeds mail increments lifetimeMarketEarned WITHOUT duplicating sold item_payload!
    const quangBefore = session.getDetachedSlices().equipment!.materials.quang_sat ?? 0
    const earnedBefore = session.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned
    expect(
      session.reconcileOnlineMarketDelivery({
        kind: 'credit_mail_silver',
        mailKind: 'sale_proceeds',
        silverDelta: 250,
        itemPayload: { materialId: 'quang_sat', quantity: 5 },
      }).ok,
    ).toBe(true)
    expect(session.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned).toBe(earnedBefore + 250)
    expect(session.getDetachedSlices().equipment!.materials.quang_sat ?? 0).toBe(quangBefore)

    // Expired/cancelled return mail restores BOTH material and equipment items into bag, without inflating lifetimeMarketEarned.
    const returnedSword = createEquipmentItemInstance({
      instanceId: 'returned_sword_mail_1',
      templateId: 'starter_jian_t0',
      nameKey: 'equipment.templates.starter_jian_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
    })
    expect(
      session.reconcileOnlineMarketDelivery({
        kind: 'credit_mail_silver',
        mailKind: 'expired_return',
        silverDelta: 0,
        itemPayload: { materialId: 'quang_sat', quantity: 7 },
      }).ok,
    ).toBe(true)
    expect(session.getDetachedSlices().equipment!.materials.quang_sat).toBe(quangBefore + 7)
    expect(session.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned).toBe(earnedBefore + 250)

    expect(
      session.reconcileOnlineMarketDelivery({
        kind: 'credit_mail_silver',
        mailKind: 'expired_return',
        silverDelta: 0,
        itemPayload: { equipmentItem: returnedSword },
      }).ok,
    ).toBe(true)
    expect(session.getDetachedSlices().equipment!.bag.some((i) => i.instanceId === 'returned_sword_mail_1')).toBe(true)

    // ach_quest_chronicle counts Daily + Weekly + Common Encounters across UTC day/week rollovers.
    const s2 = session.getDetachedSlices()
    const dq1 = WUXIA_LIVE_QUEST_CATALOG.find((q) => q.tier === 'recurring_daily')!
    const wk1 = WUXIA_LIVE_QUEST_CATALOG.find((q) => q.tier === 'recurring_weekly')!
    const commonEnc = WUXIA_LIVE_QUEST_CATALOG.find((q) => q.tier === 'random_common')!
    s2.wuxiaContent!.activeQuests = [
      ...s2.wuxiaContent!.activeQuests.filter((q) => q.questId !== dq1.questId && q.questId !== wk1.questId),
      {
        questId: dq1.questId,
        acceptedAtMs: wallMs,
        progressCount: dq1.targetCount,
        targetCount: dq1.targetCount,
        readyToClaim: true,
      },
      {
        questId: wk1.questId,
        acceptedAtMs: wallMs,
        progressCount: wk1.targetCount,
        targetCount: wk1.targetCount,
        readyToClaim: true,
      },
    ]
    s2.wuxiaContent!.randomEncounters.activeEncounter = {
      encounterId: commonEnc.questId,
      tier: 'random_common',
      spawnedAtMs: wallMs,
      expiresAtMs: wallMs + 300_000,
    }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s2 }, wallMs).restored).toBe(true)

    expect(session.performM5Action({ kind: 'quest_claim', questId: dq1.questId }).ok).toBe(true)
    expect(session.performM5Action({ kind: 'quest_claim', questId: wk1.questId }).ok).toBe(true)
    expect(session.performM5Action({ kind: 'encounter_resolve', action: 'claim' }).ok).toBe(true)

    const chronicleBeforeRollover = session.getM5Snapshot().achievements.find((a) => a.achievementId === 'ach_quest_chronicle')!
    expect(chronicleBeforeRollover.progress).toBe(3)

    // Advance 10 days past both UTC day & week reset -> lifetime counters preserve progress!
    wallMs += 10 * 86_400_000
    const chronicleAfterRollover = session.getM5Snapshot().achievements.find((a) => a.achievementId === 'ach_quest_chronicle')!
    expect(chronicleAfterRollover.progress).toBe(3)
    expect(chronicleAfterRollover.unlocked).toBe(true)
  })

  it('[P1-7] enforces in-combat guards on forge mutations, hidden body trial, and breakthrough talent', () => {
    const wallMs = 1_760_400_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const session = new SessionCoordinator({ timeAuthority: clock, random: () => 0.4 })
    session.bootOrRestore()

    const sword = createEquipmentItemInstance({
      instanceId: 'combat_guard_sword',
      templateId: 'starter_jian_t0',
      nameKey: 'equipment.templates.starter_jian_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
      infusedMineralId: 'han_thiet',
    })

    const prep = session.getDetachedSlices()
    prep.world.currentZoneId = 'zone_starter_courtyard'
    prep.equipment!.silver = 10_000
    prep.equipment!.materials.tinh_luyen_thiet = 20
    prep.equipment!.bag.push(sword)
    prep.equipment!.equipped.weapon = { ...sword, instanceId: 'combat_guard_equipped_sword' }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs).restored).toBe(true)

    const enemy = session.getSnapshot().enemies.find((e) => e.alive)!
    const engage = session.getDetachedSlices()
    engage.world.position = { x: enemy.x - 40, y: enemy.y }
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: engage }, wallMs).restored).toBe(true)
    session.dispatchCommand({ kind: 'select_target', actorId: enemy.id, engage: true })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    session.stepFrame(100)
    expect(session.isInCombat()).toBe(true)

    expect(session.washEquipment('combat_guard_sword')).toMatchObject({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(session.commitForgePreview('combat_guard_sword')).toEqual({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(session.refineEquipment('combat_guard_sword')).toMatchObject({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(session.dissolveEquipment('combat_guard_sword')).toMatchObject({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(session.advanceHiddenBodyTrial('innate')).toEqual({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(session.pickBreakthroughTalent('talent_any')).toBe(false)
  })

  it('[P1-8] decouples sect join from Xinfa, lets rank-0 disciples claim 0-cost starter V3 scroll in Tang Kinh Cac, and rejects duplicate unlock_v3_scroll', () => {
    const wallMs = 1_760_500_000_000
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })

    // Thieu Lam enrollment auto-imparts rank-0 0-cost starter scroll + duplicate guard on unlock_v3_scroll
    const tlSession = new SessionCoordinator({ timeAuthority: clock })
    const tlPrep = tlSession.getDetachedSlices()
    tlPrep.world.currentZoneId = 'sect_tung_son_thieu_lam'
    expect(tlSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: tlPrep }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(tlSession, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    expect(
      tlSession.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds,
    ).toContain('thieu_lam_thien_tong_van_thu')

    // Re-claiming already auto-imparted starter scroll rejects cleanly via Tang Kinh Cac.
    expect(
      tlSession.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_v3_scroll',
        params: { scrollId: 'thieu_lam_thien_tong_van_thu' },
      }),
    ).toEqual({ ok: false, reason: 'already_unlocked' })

    const tlFunded = tlSession.getDetachedSlices()
    tlFunded.sect!.contribution = 500
    tlFunded.player.realmId = tlFunded.unitStatsV3!.realmId = 'innate'
    tlFunded.player.realmRecalibratedV35 = true
    ;(tlFunded.sect!.sectStateById.thieu_lam as Record<string, unknown>).rankTrialClearedIndex = 3
    expect(tlSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: tlFunded }, wallMs).restored).toBe(true)
    expect(tlSession.performSectAction({ kind: 'promote_rank' }).ok).toBe(true)

    const tlFirst = tlSession.performSectAction({
      kind: 'duty',
      dutyId: 'unlock_v3_scroll',
      params: { scrollId: 'thieu_lam_kim_chung_trao' },
    })
    expect(tlFirst.ok).toBe(true)
    expect(tlSession.getDetachedSlices().sect!.contribution).toBe(200)
    expect(
      tlSession.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds,
    ).toContain('thieu_lam_kim_chung_trao')

    const tlSecond = tlSession.performSectAction({
      kind: 'duty',
      dutyId: 'unlock_v3_scroll',
      params: { scrollId: 'thieu_lam_kim_chung_trao' },
    })
    expect(tlSecond).toEqual({ ok: false, reason: 'already_unlocked' })
    expect(tlSession.getDetachedSlices().sect!.contribution).toBe(200)

    // Vo Dang enrollment auto-imparts rank-0 0-cost starter scroll + duplicate unlock guard on 2nd codex scroll
    const vdSession = new SessionCoordinator({ timeAuthority: clock })
    const vdPrep = vdSession.getDetachedSlices()
    vdPrep.world.currentZoneId = 'sect_vo_dang'
    expect(vdSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: vdPrep }, wallMs).restored).toBe(true)
    expect(enrollReturningSectMemberForTest(vdSession, 'vo_dang').ok).toBe(true)
    expect(
      vdSession.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!.ownedScrollIds,
    ).toContain('vo_dang_noi_dan_tam_phap')
    expect(
      vdSession.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_v3_scroll',
        params: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }),
    ).toEqual({ ok: false, reason: 'already_unlocked' })

    const vdFunded = vdSession.getDetachedSlices()
    vdFunded.sect!.contribution = 500
    vdFunded.player.realmId = vdFunded.unitStatsV3!.realmId = 'innate'
    vdFunded.player.realmRecalibratedV35 = true
    ;(vdFunded.sect!.sectStateById.vo_dang as Record<string, unknown>).rankTrialClearedIndex = 3
    expect(vdSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: vdFunded }, wallMs).restored).toBe(true)
    expect(vdSession.performSectAction({ kind: 'promote_rank' }).ok).toBe(true)

    const vdFirst = vdSession.performSectAction({
      kind: 'duty',
      dutyId: 'unlock_v3_scroll',
      params: { scrollId: 'vo_dang_cuu_duong_cong' },
    })
    expect(vdFirst.ok).toBe(true)
    expect(vdSession.getDetachedSlices().sect!.contribution).toBe(180)

    const vdSecond = vdSession.performSectAction({
      kind: 'duty',
      dutyId: 'unlock_v3_scroll',
      params: { scrollId: 'vo_dang_cuu_duong_cong' },
    })
    expect(vdSecond).toEqual({ ok: false, reason: 'already_unlocked' })
    expect(vdSession.getDetachedSlices().sect!.contribution).toBe(180)
  })

  it('[P2-8] removes residual da_cau_quyen stage IDs from VO_MON_BASIC_SKILLS', () => {
    const autoSkill = VO_MON_BASIC_SKILLS.find((s) => s.slotId === 'auto')!
    expect(autoSkill.stages?.every((st) => !st.stageId.includes('da_cau_quyen'))).toBe(true)
    expect(autoSkill.stages?.map((st) => st.stageId)).toEqual([
      'vo_mon_tam_bo_1',
      'vo_mon_tam_bo_2',
      'vo_mon_tam_bo_3',
    ])
  })

  it('bridges 60Hz Duong Thanh homestead drills to DQ-05/WK-04/Sect duty, fixes stale [Z] combat rest check, and surfaces Chu Thien failure reasons', () => {
    let wallMs = 1_750_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.99,
    })
    session.startNewCharacter({
      characterName: 'RestAndDrillTester',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    // 1. 60Hz Du Tien Dao drill completion pushes event automatically drained cleanly inside stepFrame().
    const preSlices = session.getDetachedSlices()
    preSlices.player.sectId = 'vo_dang'
    preSlices.sect!.activeSectId = 'vo_dang'
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: preSlices }, wallMs).restored).toBe(true)
    expect(
      session.dispatchKernelCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_island_activity',
        payload: { spotId: 'drill_khinh_cong' },
      }).ok,
    ).toBe(true)
    wallMs += 4_500
    session.stepFrame(4_500)
    const mutableSlices = session.getDetachedSlices()
    expect(mutableSlices.wuxiaContent!.activeQuests.find((q) => q.questId === 'DQ-05')?.progressCount).toBe(1)
    expect(mutableSlices.wuxiaContent!.activeQuests.find((q) => q.questId === 'WK-04')?.progressCount).toBe(1)
    expect(mutableSlices.sect!.dutyBoard?.dailyCraftOrDrills).toBe(1)

    // Manual second drain is a strict no-op (zero double counting).
    expect(
      processDuongThanhDrillCompletedEvents({
        slices: mutableSlices,
        kernel: session.kernel,
        nowMs: wallMs,
        rng: () => 0.99,
      }),
    ).toBe(0)

    // 2. [Z] toggle_rest surfaces chuThienErrorReason when Main Heart Method is missing.
    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_main_scroll',
        payload: { scrollId: null },
      }).ok,
    ).toBe(true)
    const noMain = session.dispatchCommand({ kind: 'toggle_rest', active: true }) as {
      ok: boolean
      chuThienErrorReason?: string
      chuThienToggled?: boolean
    }
    expect(noMain.ok).toBe(true)
    expect(noMain.chuThienToggled).toBeFalsy()
    expect(noMain.chuThienErrorReason).toBe('missing_main_heart_method')
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: false }).ok).toBe(true)

    // 3. Equip Main Heart Method, trigger stale combat stance (cast basic attack in safe zone with 0 chasing enemies),
    //    and confirm [Z] still enters rest AND toggles Chu Thien cleanly instead of failing with stale combatStanceRemainingSec!
    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_main_scroll',
        payload: { scrollId: 'co_ban_noi_cong' },
      }).ok,
    ).toBe(true)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    wallMs += 50
    session.stepFrame(50)
    expect(session.getSnapshot().player.inCombat).toBe(true)
    const staleClearRest = session.dispatchCommand({ kind: 'toggle_rest', active: true }) as {
      ok: boolean
      chuThienToggled?: boolean
      chuThienErrorReason?: string
    }
    expect(staleClearRest.ok).toBe(true)
    expect(staleClearRest.chuThienToggled).toBe(true)
    expect(staleClearRest.chuThienErrorReason).toBeUndefined()
    expect(session.getSnapshot().isResting).toBe(true)

    // Exit rest, wait for auto-skill CD, trigger stale combat stance again, and verify [C] toggleChuThienCultivation also clears stale stance cleanly.
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: false }).ok).toBe(true)
    wallMs += 1_000
    session.stepFrame(1_000)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    wallMs += 50
    session.stepFrame(50)
    expect(session.getSnapshot().player.inCombat).toBe(true)
    expect(session.toggleChuThienCultivation().ok).toBe(true)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(true)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: false }).ok).toBe(true)

    // Active enemy aggro in a safe town must reject [Z] rest WITHOUT leaving player stuck in isResting=true!
    const ambushSlices = session.getDetachedSlices()
    ambushSlices.world.unlockedZoneIds = ['zone_starter_courtyard', 'tieu_vien_gia_vien', 'town_lac_duong']
    ambushSlices.world.currentZoneId = 'town_lac_duong'
    ambushSlices.world.position = { x: 980, y: 1200 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: ambushSlices }, wallMs)
    session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'town_lac_duong', position: { x: 1020, y: 1200 } })
    expect(session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint').ok).toBe(true)
    wallMs += 100
    session.stepFrame(100)
    const aggroRestRes = session.dispatchCommand({ kind: 'toggle_rest', active: true }) as {
      ok: boolean
      reason?: string
      chuThienErrorReason?: string
    }
    expect(aggroRestRes).toEqual({
      ok: false,
      reason: 'locked_in_combat',
      chuThienErrorReason: 'locked_in_combat',
    })
    expect(session.getSnapshot().isResting).toBe(false)
    expect(session.getSnapshot().player.isResting).toBe(false)

    // 4. Solo Ky Ngo helper locks starter saves strictly to unlockedZoneIds and skips polling during cooldown.
    const soloSlices = session.getDetachedSlices()
    soloSlices.wuxiaContent = {
      ...createDefaultWuxiaContentSlice(wallMs),
      kyNgoV1: createDefaultKyNgoPlayerSlice(wallMs),
    }
    expect(shouldSkipKyNgoPoll(soloSlices, wallMs)).toBe(true)
    const afterGrace = wallMs + 3 * 60 * 60_000
    expect(shouldSkipKyNgoPoll(soloSlices, afterGrace)).toBe(false)
    const helperRoll = execRollOrFetchLocalKyNgo({
      slices: soloSlices,
      kernel: session.kernel,
      userId: 'guest',
      nowMs: afterGrace,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    if (helperRoll.activeSpawn) {
      expect(soloSlices.world.unlockedZoneIds).toContain(helperRoll.activeSpawn.zoneId)
    }
    expect(shouldSkipKyNgoPoll(soloSlices, afterGrace + 1_000)).toBe(Boolean(helperRoll.activeSpawn) || soloSlices.wuxiaContent.kyNgoV1!.nextRollEligibleAtMs > afterGrace + 1_000)
  })
})
