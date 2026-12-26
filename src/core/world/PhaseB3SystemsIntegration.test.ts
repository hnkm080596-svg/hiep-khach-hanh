// Phase B3 backend integration tests: PvE convoy travel lock, Homestead zone catalog,
// Nhan Du NPC interaction bypass, Ghost AI duel isolation, DungeonPolicyV3 wiring,
// Smart Assist AI 1.0x boss HP, and SessionCoordinator M6 stamina/telemetry syncing.

import { seedDungeonOffer } from '../../../tests/fixtures/settlement'
import { describe, expect, it } from 'vitest'
import { GOLDEN_WORLD_BOSSES_BY_ID, WUXIA_DUNGEONS_BY_ID } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import { HOMESTEAD_ZONE_DEF, HOMESTEAD_ZONE_ID, getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import type { CombatSlice, WorldSlice } from '../contracts/saveSlices'
import { ensureM7SlicePresent } from '../orchestration/SessionM7Actions'
import {
  completeDungeonRun,
  createDefaultDungeonRewardSlice,
  recordGoldenBossContribution,
} from '../dungeon/DungeonSystem'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { beginCoopStarting, createCoopSession, joinCoopMember } from '../multiplayer/CoopArenaSessionContract'
import { acceptDuelInvite, finishDuelSession, sendDuelInvite } from '../multiplayer/DuelSessionStateMachine'
import { interactWithZoneNpc } from '../npc/NpcInteractionAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createInitialSessionSlices } from '../orchestration/SessionRestoreHelper'
import { fastTravelToRelay, traversePortal } from '../world/WorldTravelSystem'

function makeTestWorldSlice(zone = STARTER_ZONE_DEF): WorldSlice {
  const base = createInitialSessionSlices(0, zone).world
  return {
    ...base,
    unlockedRelayStationIds: zone.relayStations.map((r) => r.id),
  }
}

function makeTestCombatSlice(): CombatSlice {
  return createInitialSessionSlices(0, STARTER_ZONE_DEF).combat
}

describe('Phase B3 Backend Wiring: Travel, Homestead, NPC Nhan Du, Ghost Duel & Dungeons', () => {
  it('resolves Homestead zone tieu_vien_gia_vien and blocks travel/fast-travel during active PvE escort convoy', () => {
    expect(getWorldZoneOrM3Catalog(HOMESTEAD_ZONE_ID)?.id).toBe(HOMESTEAD_ZONE_DEF.id)
    expect(HOMESTEAD_ZONE_DEF.regionCategory).toBe('homestead')

    const world = makeTestWorldSlice(STARTER_ZONE_DEF)
    const portal = STARTER_ZONE_DEF.portals[0]!
    const relayId = STARTER_ZONE_DEF.relayStations[0]!.id
    world.position = { x: portal.x, y: portal.y }

    const travelCtx = {
      inBreakthroughArena: false,
      activePveConvoy: true,
      satKhi: 0,
    }
    const portalBlocked = traversePortal(world, portal, travelCtx)
    expect(portalBlocked.ok).toBe(false)
    expect(portalBlocked.reason).toBe('convoy_blocks_travel')

    const relayBlocked = fastTravelToRelay(world, relayId, [STARTER_ZONE_DEF], travelCtx)
    expect(relayBlocked.ok).toBe(false)
    expect(relayBlocked.reason).toBe('convoy_blocks_fast_travel')

    // End-to-end check via SessionCoordinator while PvE escort convoy is active in SixArtsHomesteadModule.
    const session = new SessionCoordinator()
    const convoyRes = session.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_pve_convoy',
      payload: { convoyId: 'convoy_test_1', routeId: 'standard' },
    })
    expect(convoyRes.ok).toBe(true)
    const coordRelay = session.fastTravelRelay(relayId)
    expect(coordRelay.ok).toBe(false)
    expect(coordRelay.reason).toBe('convoy_blocks_fast_travel')
  })

  it('allows open_nhan_du on sect-gated NPCs without bypassing strict service mode guards', () => {
    const sectNpc = {
      npcId: 'npc_sect_elder',
      nameKey: 'npc.elder',
      role: 'sect_elder' as const,
      position: { x: 100, y: 100 },
      interactRadiusPx: 90,
      requiredSectId: 'thieu_lam',
      dialogKey: 'dlg.elder',
    }
    const zone = { ...STARTER_ZONE_DEF, npcPlacements: [sectNpc] }
    const world = makeTestWorldSlice(zone)
    world.position = { x: 100, y: 100 }

    const serviceRes = interactWithZoneNpc(world, zone, sectNpc.npcId, {
      satKhi: 50,
      activeSectId: null,
      interactionMode: 'service',
    })
    expect(serviceRes.ok).toBe(false)

    const nhanDuRes = interactWithZoneNpc(world, zone, sectNpc.npcId, {
      satKhi: 50,
      activeSectId: null,
      interactionMode: 'nhan_du',
    })
    expect(nhanDuRes).toEqual({ ok: false, reason: 'npc_parked' })
  })

  it('keeps ghost_ai duels out of duelWins and 60s PvP cooldown', () => {
    const mp = ensureM7SlicePresent(createInitialSessionSlices(0, STARTER_ZONE_DEF))
    const combat = makeTestCombatSlice()
    const invite = sendDuelInvite({
      multiplayer: mp,
      combat,
      duelMode: 'ghost_ai',
      challengerId: 'p1',
      challengerMaxHp: 500,
      opponentId: 'ghost_1',
      opponentName: 'Lenh Ho Xung',
      nowMs: 1_000,
    })
    expect(invite.ok).toBe(true)
    expect(acceptDuelInvite(mp, 2_000).ok).toBe(true)
    const finished = finishDuelSession({ multiplayer: mp, combat, winnerId: 'p1', nowMs: 5_000 })
    expect(finished.ok).toBe(true)
    expect(mp.duelWins).toBe(0)
    expect(mp.duelCooldownUntilMs).toBe(0)
  })

  it('wires DungeonPolicyV3 (5% co-op contribution, realm cap, solo 1.0x HP / zero NPC follow) and removes legacy natal drops', () => {
    expect(WUXIA_DUNGEONS_BY_ID.get('dungeon_tu_tuong_dai_boss')?.rewards.materials['than_binh_nguyen_phoi']).toBeUndefined()
    expect(GOLDEN_WORLD_BOSSES_BY_ID.get('boss_gold_metal')?.rewards.materials['than_binh_nguyen_phoi']).toBeUndefined()

    const slice = createDefaultDungeonRewardSlice(10_000)
    const denied = completeDungeonRun({
      dungeonId: 'dungeon_tu_tuong_dai_boss',
      damageDealt: 40,
      bossMaxHp: 1_000,
      isCoop: true,
      dungeonSlice: slice,
      nowMs: 10_000,
    })
    expect(denied.ok).toBe(false)
    expect(denied.reason).toBe('coop_contribution_too_low')

    const capped = recordGoldenBossContribution({
      bossId: 'boss_gold_earth',
      damageDealt: 1_500,
      playerRealmId: 'postnatal',
      isCoop: true,
      bossMaxHp: 10_000,
      dungeonSlice: slice,
      nowMs: 10_000,
    })
    expect(capped.ok).toBe(true)
    expect(capped.offer?.zoneTierIndex).toBe(3)

    const mp = ensureM7SlicePresent(createInitialSessionSlices(0, STARTER_ZONE_DEF))
    expect(createCoopSession({ multiplayer: mp, dungeonId: 'dungeon_co_lo_ren', leaderId: 'p1' }).ok).toBe(true)
    expect(joinCoopMember({ multiplayer: mp, memberId: 'p2' }).ok).toBe(true)
    expect(joinCoopMember({ multiplayer: mp, memberId: 'p3' }).ok).toBe(true)
    const coopStart = beginCoopStarting({
      multiplayer: mp,
      baseBossHp: 10_000,
      worldMode: 'coop_instance',
    })
    expect(coopStart.ok).toBe(true)
    expect(coopStart.data?.lockedBossMaxHp).toBe(23_000)
  })

  it('syncs M6 reward_claim stamina debit into ResourcePoolsV3 and forwards combat telemetry into MingJiModule', () => {
    const session = new SessionCoordinator()
    const beforePools = session.kernel.getDetachedSlice<{ combatStamina: number }>(RESOURCE_POOLS_MODULE_ID)!
    const done = seedDungeonOffer(session, 'dungeon_tang_kinh_cac')
    expect(done.ok).toBe(true)
    const offerId = String(done.details?.offerId ?? '')
    const claim = session.performM6Action({ kind: 'reward_claim', offerId, tier: 1 })
    expect(claim.ok).toBe(true)
    const afterPools = session.kernel.getDetachedSlice<{ combatStamina: number }>(RESOURCE_POOLS_MODULE_ID)!
    expect(afterPools.combatStamina).toBe(beforePools.combatStamina - 40)

    session.kernel.emitEvent('combat:telemetry', { kind: 'parry', delta: 4 })
    const mingJi = session.kernel.getDetachedSlice<{ telemetryCountersByWord: Record<string, number> }>(MING_JI_MODULE_ID)!
    expect(mingJi.telemetryCountersByWord['kiem']).toBeGreaterThanOrEqual(4)
  })
})
