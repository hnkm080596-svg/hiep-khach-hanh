// @vitest-environment jsdom
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { createApp, nextTick, h } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import vi from '@/locales/vi.json'
import Panel from '@/components/jianghu/JiangHuChroniclePanel.vue'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { it, expect } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createKyBanGomokuSession } from '@/core/homestead/KyBanGomokuEngine'
import { completeDungeonRun } from '@/core/dungeon/DungeonSystem'
import { computeDailySilverCapFromLucCanSum } from '@/core/contracts/professionEconomy'
import { resolveSessionSelfCultivatedStats } from '@/core/orchestration/SessionM2Actions'
let now = 1766000000000
function make() {
  const s = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => now }),
    random: () => 0.4,
  })
  s.startNewCharacter({
    characterName: 'Audit',
    originId: 'vo_gia',
    gender: 'male',
    wuXing: 5,
    fuYuan: 5,
    hairId: 'default',
    outfitId: 'default',
  })
  return s
}

type Slices = ReturnType<SessionCoordinator['getDetachedSlices']>
function restore(session: SessionCoordinator, slices: Slices) {
  expect(session.restoreAndSettle({ version: 3, savedAtMs: now, slices }, now).restored).toBe(true)
}
function defeat(session: SessionCoordinator) {
  const state = session.getDetachedSlices()
  state.world.currentZoneId = 'zone_starter_courtyard'
  state.world.position = { x: 2208, y: 1200 }
  restore(session, state)
  const target = session.getSnapshot().enemies.find((e) => e.templateId === 'son_tac_bc003')!
  expect(target).toBeDefined()
  state.world.position = { x: target.x - 20, y: target.y }
  restore(session, state)
  const actors = (
    session.combatRuntime as unknown as {
      enemies: { id: string; combatEntity: { currentHp: number } }[]
    }
  ).enemies
  actors.find((e) => e.id === target.id)!.combatEntity.currentHp = 1
  const before = session.getDetachedSlices().world.enemyKillsTotal ?? 0
  session.dispatchCommand({ kind: 'select_target', actorId: target.id })
  for (let i = 0; i < 32; i++) {
    session.dispatchCommand({
      kind: 'cast_skill',
      slotId: 'auto',
      aimPoint: { x: target.x, y: target.y },
    })
    now += 250
    session.stepFrame(250)
    if ((session.getDetachedSlices().world.enemyKillsTotal ?? 0) > before) break
  }
  expect(session.getDetachedSlices().world.enemyKillsTotal).toBe(before + 1)
  expect(session.getSnapshot().enemies.some((e) => e.id === target.id && e.alive)).toBe(false)
}
async function panel(session: SessionCoordinator, status: 'active' | 'ready' | 'claimed') {
  const slices = session.getDetachedSlices()
  const pinia = createPinia()
  const store = useWorldHudStore(pinia)
  store.syncWorldTelemetry(slices.world)
  const host = document.createElement('div')
  const app = createApp({
    render: () =>
      h(Panel, {
        m5Snapshot: session.getM5Snapshot(),
        currentZoneId: slices.world.currentZoneId,
        playerRealmId: slices.player.realmId,
        playerSectId: null,
        nowMs: now,
        v3Contracts: session.exportV3UiContracts(),
        enemiesDefeatedCount: store.enemyKillsTotal,
        visitedZoneIds: slices.world.unlockedZoneIds,
        onClaimPrologueStep: ({ stepId }: { stepId: string }) => {
          expect(session.claimPrologueMilestone(stepId).ok).toBe(true)
        },
      }),
  })
  app
    .use(pinia)
    .use(createI18n({ legacy: false, locale: 'vi', messages: { vi } }))
    .mount(host)
  try {
    host.querySelector<HTMLButtonElement>('[data-testid="m5-tab-prologue"]')!.click()
    await nextTick()
    const claim = host.querySelector<HTMLButtonElement>(
      '[data-testid="btn-prologue-claim-PROLOGUE_04"]',
    )
    expect(Boolean(claim)).toBe(status === 'ready')
    if (status !== 'ready')
      expect(
        host
          .querySelector('[data-testid="prologue-status-PROLOGUE_04"]')
          ?.classList.contains('is-' + status),
      ).toBe(true)
    claim?.click()
    await nextTick()
  } finally {
    app.unmount()
  }
}
it('travel XP leaves first fight active until actual combat, then the UI pays once across reload', async () => {
  const s = make()
  expect(s.teleportToZone('town_gia_hung').ok).toBe(true)
  expect(s.claimPrologueMilestone('PROLOGUE_03').ok).toBe(true)
  expect(s.getDetachedSlices().player.combatExp).toBe(60)
  await panel(s, 'active')
  expect(s.claimPrologueMilestone('PROLOGUE_04').reason).toBe('prologue_step_not_ready')
  defeat(s)
  await panel(s, 'ready')
  const saved = s.saveNow()
  const next = make()
  expect(next.restoreAndSettle(saved, now).restored).toBe(true)
  await panel(next, 'claimed')
  expect(next.claimPrologueMilestone('PROLOGUE_04').reason).toBe('prologue_step_already_claimed')
  const prior = next.getDetachedSlices()
  prior.world.spawnKillCounts = {}
  prior.world.enemyKillsTotal = 0
  prior.natalWeapon!.telemetry.killsTotal = 0
  restore(next, prior)
  await panel(next, 'claimed')
})
it.each([
  [1200, 900],
  [900, 1200],
  [0, 0],
])('restores overlapping totals %i and %i without freezing or double counting', (old, world) => {
  const s = make(),
    state = s.getDetachedSlices()
  state.natalWeapon!.telemetry.killsTotal = old
  delete state.world.enemyKillsTotal
  state.world.spawnKillCounts = { legacy: world }
  const earnedAt = now
  state.wuxiaContent!.achievementReceipts.earned = earnedAt
  restore(s, state)
  const baseline = Math.max(old, world)
  expect(s.getDetachedSlices().world.enemyKillsTotal).toBe(baseline)
  defeat(s)
  const next = make()
  expect(next.restoreAndSettle(s.saveNow(), now).restored).toBe(true)
  expect(next.restoreAndSettle(next.saveNow(), now).restored).toBe(true)
  const after = next.getDetachedSlices()
  expect(after.world.enemyKillsTotal).toBe(baseline + 1)
  expect(after.world.spawnKillCounts.legacy).toBe(world)
  expect(after.wuxiaContent!.achievementReceipts.earned).toBe(earnedAt)
})
it('rejects forged settlements, unverified professions, NPC grants and empty concessions without debit', () => {
  const s = make(),
    before = s.getDetachedSlices()
  for (const cmd of [
    { kind: 'dungeon_complete', dungeonId: 'dungeon_tu_tuong_dai_boss' },
    { kind: 'assassin_complete' },
    { kind: 'golden_boss_contribute', bossId: 'boss_gold_metal', damageDealt: 2000000 },
  ] as const)
    expect(s.performM6Action(cmd).ok).toBe(false)
  const game = createKyBanGomokuSession()
  game.concede()
  expect(game.toOutcome()).toBeNull()
  for (const action of [
    'complete_six_art_craft',
    'catch_island_fish',
    'complete_garden_match2',
    'chop_world_tree',
    'play_ky_ban',
    'brew_island_wine',
    'craft_alchemy_poison',
  ]) {
    expect(
      s.dispatchKernelCommand({
        moduleId: 'six_arts_homestead_v3',
        action,
        payload: {
          artKey: 'cong_tuong',
          status: 'awarded',
          baseExpGain: 1000000,
          activityEnergyCost: 0,
          treeId: 'fake',
          grade: 'perfect',
          poolId: 'herb',
          matchedMaterialIds: Array(10).fill('dong_trung_ha_thao'),
          dockId: 'dock_gia_hung_nam_ho',
          movesCount: 0,
        },
      }).ok,
    ).toBe(false)
  }
  for (const action of ['gift_npc', 'complete_npc_quest'])
    expect(
      s.dispatchKernelCommand({
        moduleId: 'duong_thanh_v3',
        action,
        payload: { npcId: 'fake', giftTier: 5 },
      }).reason,
    ).toBe('feature_not_open_yet')
  const after = s.getDetachedSlices()
  expect(after.resourcePools).toEqual(before.resourcePools)
  expect(after.equipment).toEqual(before.equipment)
  expect(after.sixArtsHomestead).toEqual(before.sixArtsHomestead)
  expect(after.dungeonReward!.pendingOffers).toHaveLength(0)
})
it('keeps a paid x3 offer and every resource intact when FIFO has no room', () => {
  const s = make(),
    state = s.getDetachedSlices(),
    sum = resolveSessionSelfCultivatedStats(state).lucCanSum,
    cap = computeDailySilverCapFromLucCanSum(sum)
  const ledger = state.professionEconomy!.silverLedger
  ledger.dailyGeneralEarned = cap
  ledger.pendingEscrowSilver = cap * 5
  ledger.escrowBatches = [{ amount: cap * 5, createdAtMs: now }]
  const offer = completeDungeonRun({
    dungeonId: 'dungeon_tang_kinh_cac',
    dungeonSlice: state.dungeonReward!,
    nowMs: now,
  }).offer!
  expect(s.restoreAndSettle({ version: 3, savedAtMs: now, slices: state }, now).restored).toBe(true)

  const before = s.getDetachedSlices()
  expect(
    s.performM6Action({ kind: 'reward_claim', offerId: offer.offerId, tier: 3 }),
  ).toMatchObject({ ok: false, reason: 'silver_escrow_full' })
  const after = s.getDetachedSlices()
  expect(after.resourcePools).toEqual(before.resourcePools)
  expect(after.player.combatExp).toBe(before.player.combatExp)
  expect(after.equipment).toEqual(before.equipment)
  expect(after.professionEconomy).toEqual(before.professionEconomy)
  expect(after.dungeonReward!.pendingOffers).toEqual(before.dungeonReward!.pendingOffers)
})

it('settles a played loss exactly once at the board without solving the puzzle', () => {
  const session = make()
  const state = session.getDetachedSlices()
  state.world.position = { x: 1444, y: 1577 }
  restore(session, state)
  const game = createKyBanGomokuSession()
  expect(game.placePlayerStone(112).ok).toBe(true)
  game.concede()
  const play = () =>
    session.dispatchKernelCommand({
      moduleId: 'six_arts_homestead_v3',
      action: 'play_ky_ban',
      payload: { receipt: game.toOutcome(), expGain: 100000, outcome: 'player_won' },
    })
  expect(play()).toMatchObject({ ok: true, data: { sixArtExpGained: 60 } })
  expect(play().ok).toBe(false)
  expect(
    session.getDetachedSlices().sixArtsHomestead!.musicChessPavilion.solvedSteleIds,
  ).not.toContain('tran_lung_ky_cuc')
  expect(session.getDetachedSlices().resourcePools!.activityEnergy).toBe(345)
})
it('refuses salvage without removing the item or adding scrap when the silver ledger is full', () => {
  const s = make(),
    state = s.getDetachedSlices()
  const cap = computeDailySilverCapFromLucCanSum(resolveSessionSelfCultivatedStats(state).lucCanSum)
  const ledger = state.professionEconomy!.silverLedger
  ledger.dailyGeneralEarned = cap
  ledger.pendingEscrowSilver = cap * 5
  ledger.escrowBatches = [{ amount: cap * 5, createdAtMs: now }]
  state.equipment!.bag.push(
    createEquipmentItemInstance({
      instanceId: 'keep',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 0,
      rarity: 'rare',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
      rng: () => 0.3,
    }),
  )
  restore(s, state)
  const before = s.getDetachedSlices()
  expect(s.dissolveEquipment('keep')).toMatchObject({ ok: false, reason: 'silver_escrow_full' })
  expect(s.getDetachedSlices().equipment).toEqual(before.equipment)
  expect(s.getDetachedSlices().professionEconomy).toEqual(before.professionEconomy)
})
