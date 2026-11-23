// Comprehensive Vitest suite for Milestone M7 Core:
// Shard capacities (40-50 town / 15-20 wilderness-road), 0 pathwayId/legacy stances,
// 1v1 Non-Lethal Duel (1 HP floor, 60s cooldown), 3-player Co-op (24h ClaimResourcePool, 0 tickets),
// Manual Convoy fast-travel lock & 0-PvP starter road vs PvP robbery (3s warmup, 55% contraband, +100 satKhi),
// Rule A13 Vo Dang taoHeartShattered, Level A Wanted Capture, online-only satKhi decay, and Save v1 roundtrip.

import { describe, expect, it } from 'vitest'
import { VO_MON_BASIC_KIT_ID } from '../../data/martial-arts/voMonBasicKit'
import { getWorldSpawnsForZone } from '../../data/enemies/wave1Mobs'
import { GIA_HUNG_TOWN_DEF } from '../../data/maps/giaHungZoneManifest'
import { ROAD_HIEM_DIA_ZONE_DEF } from '../../data/maps/roadHiemDiaZoneManifest'
import { ROAD_SO_CAP_ZONE_DEF } from '../../data/maps/roadSoCapZoneManifest'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import {
  COOP_RECONNECT_GRACE_MS,
  DUEL_COOLDOWN_MS,
  DUEL_HP_FLOOR,
  HIEM_DIA_CONVOY_ROAD_ZONE_ID,
  MAX_COOP_PARTY_SIZE,
  NOVICE_CONVOY_ROAD_ZONE_ID,
  PK_WARMUP_TELEGRAPH_SEC,
  PRISON_DEBUFF_DURATION_MS,
  REMOTE_PLAYER_STANCES,
  SHARD_LEASE_TTL_MS,
  WORLD_CHAT_MAX_MESSAGES,
  createDefaultMultiplayerSlice,
} from '../contracts/multiplayer'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { parseAndValidateRestoreBundle } from '../orchestration/SessionRestoreHelper'
import { claimPendingRewardOffer } from '../reward/ClaimResourcePool'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { WorldZoneDef } from '../world/WorldMapContract'
import {
  markCoopMemberDisconnected,
  reconnectCoopMember,
} from './CoopArenaSessionContract'
import {
  initiateConvoyPkTelegraph,
  isZoneConvoyPvpEnabled,
  triggerConvoyPkRobbery,
} from './ConvoyEscortPvpSystem'
import { applyDuelStrike } from './DuelSessionStateMachine'
import { LocalAuthoritativeShardHub } from './LocalAuthoritativeShardHub'
import { assignZoneShard, buildDefaultZoneShards } from './WorldShardAssigner'

const HIGHER_CONVOY_ZONE_DEF: WorldZoneDef = {
  ...ROAD_HIEM_DIA_ZONE_DEF,
  portals: [],
  relayStations: [],
}

const NON_CONVOY_WILD_ZONE_DEF: WorldZoneDef = {
  ...ROAD_SO_CAP_ZONE_DEF,
  id: 'wild_synthetic_canyon',
  name: 'Synthetic Wild Canyon',
  isSafeZone: false,
  zoneTierIndex: 1,
  regionCategory: 'wilderness',
  portals: [],
  relayStations: [],
}

function createClockControl(initialMs = 1_000_000) {
  let nowMs = initialMs
  return {
    getNow: () => nowMs,
    advanceMs: (deltaMs: number) => {
      nowMs += deltaMs
    },
    timeAuthority: new TimeAuthority({
      wallNow: () => nowMs,
      monotonicNow: () => nowMs,
    }),
  }
}

function createMemoryStorage() {
  let saved: unknown = null
  return {
    loadRaw: () => (saved ? structuredClone(saved) : null),
    saveRaw: (env: unknown) => {
      saved = structuredClone(env)
    },
    peekRaw: () => saved,
  }
}

describe('M7 Core: Multiplayer Shards, Duel, Co-op, Convoy PK & Level A Bounty', () => {
  it('enforces town 40-50 and road/wilderness 15-20 shard bounds, lease TTL, spillover, and <= 30 chat ring buffer', () => {
    const hub = new LocalAuthoritativeShardHub()
    const nowMs = 500_000

    const townShards = hub.listZoneShards('town_gia_hung', 'town', nowMs)
    expect(townShards[0]?.maxPlayers).toBeGreaterThanOrEqual(40)
    expect(townShards[0]?.maxPlayers).toBeLessThanOrEqual(50)
    expect(townShards[0]?.leaseExpiresAtMs).toBe(nowMs + SHARD_LEASE_TTL_MS)

    const roadShards = hub.listZoneShards(NOVICE_CONVOY_ROAD_ZONE_ID, 'convoy_road', nowMs)
    expect(roadShards[0]?.maxPlayers).toBeGreaterThanOrEqual(15)
    expect(roadShards[0]?.maxPlayers).toBeLessThanOrEqual(20)

    const wildShards = hub.listZoneShards('wild_thanh_phong_nham_coc', 'wilderness', nowMs)
    expect(wildShards[0]?.maxPlayers).toBeGreaterThanOrEqual(15)
    expect(wildShards[0]?.maxPlayers).toBeLessThanOrEqual(20)

    const sectShards = hub.listZoneShards('sect_thieu_lam', 'sect_hub', nowMs)
    expect(sectShards[0]?.maxPlayers).toBe(40)

    const fullSeed = buildDefaultZoneShards('wild_thanh_phong_nham_coc', 'wilderness', nowMs)
    fullSeed[0]!.activePlayers = fullSeed[0]!.maxPlayers
    const spilled = assignZoneShard({
      zoneId: 'wild_thanh_phong_nham_coc',
      regionCategory: 'wilderness',
      preferredShardId: fullSeed[0]!.shardId,
      shards: fullSeed,
      nowMs: nowMs + 5_000,
    })
    expect(spilled.shardId).toBe('wild_thanh_phong_nham_coc#2')
    expect(spilled.activePlayers).toBe(1)
    expect(spilled.leaseExpiresAtMs).toBe(nowMs + 5_000 + SHARD_LEASE_TTL_MS)

    let history = createDefaultMultiplayerSlice().worldChatHistory
    for (let i = 1; i <= 35; i += 1) {
      history = hub.postChatMessage({
        history,
        senderName: 'HiepKhach',
        sectId: null,
        channel: 'world',
        text: `Tin nhan thu ${i}`,
        nowMs: nowMs + i * 100,
      })
    }
    expect(history).toHaveLength(WORLD_CHAT_MAX_MESSAGES)
    expect(history[0]?.text).toBe('Tin nhan thu 6')
    expect(history[history.length - 1]?.text).toBe('Tin nhan thu 35')
  })

  it('builds Wuxia-only peer inspect cards with canonical stances, vo_mon_* packs, and zero pathwayId', () => {
    expect(REMOTE_PLAYER_STANCES).toEqual(['walk', 'mount', 'peaceful', 'combat'])
    const clock = createClockControl(2_000_000)
    const session = new SessionCoordinator({ timeAuthority: clock.timeAuthority })
    session.bootOrRestore()

    const snap = session.getM7Snapshot()
    expect(snap.nearbyPeers.length).toBeGreaterThanOrEqual(2)
    for (const card of snap.nearbyPeers) {
      expect(card.zoneId).toBe(STARTER_ZONE_DEF.id)
      expect(card.spritePackId).toMatch(/^vo_mon_/)
      expect(card.equippedCombatKitId).toBe(VO_MON_BASIC_KIT_ID)
      expect(REMOTE_PLAYER_STANCES).toContain(card.stance)
      expect(Object.keys(card)).not.toContain('pathwayId')
    }
  })

  it('runs 1v1 Non-Lethal Duel with DUEL_HP_FLOOR = 1, vitals restore, +1 win, and 60s cooldown', () => {
    const clock = createClockControl(3_000_000)
    const session = new SessionCoordinator({ timeAuthority: clock.timeAuthority })
    session.bootOrRestore()

    const preSlices = session.getDetachedSlices()
    expect(preSlices.combat.lastHpRatio).toBe(1)

    const invite = session.performM7Action({
      kind: 'duel_invite',
      opponentId: 'peer_vo_mon_1',
      opponentName: 'Tieu Su Muoi',
      challengerMaxHp: 600,
      opponentMaxHp: 500,
    })
    expect(invite.ok).toBe(true)
    expect(session.getM7Snapshot().activeDuel?.status).toBe('invite')

    const accept = session.performM7Action({ kind: 'duel_accept' })
    expect(accept.ok).toBe(true)
    expect(session.getM7Snapshot().activeDuel?.status).toBe('countdown')

    clock.advanceMs(3_200)
    session.stepFrame(3_200)
    expect(session.getM7Snapshot().activeDuel?.status).toBe('active')

    // Overkill strike must clamp strictly to DUEL_HP_FLOOR = 1 and finish cleanly.
    const strike = session.performM7Action({
      kind: 'duel_strike',
      target: 'opponent',
      rawDamage: 99_999,
    })
    expect(strike.ok).toBe(true)
    const afterDuel = session.getM7Snapshot()
    expect(afterDuel.activeDuel?.status).toBe('finished')
    expect(afterDuel.activeDuel?.opponentHp).toBe(DUEL_HP_FLOOR)
    expect(afterDuel.duelWins).toBe(1)
    expect(afterDuel.duelCooldownUntilMs).toBe(clock.getNow() + DUEL_COOLDOWN_MS)
    expect(afterDuel.satKhi).toBe(0)

    const slicesAfter = session.getDetachedSlices()
    expect(slicesAfter.combat.lastHpRatio).toBe(1)
    expect(slicesAfter.combat.lastMpRatio).toBe(1)

    // Verify applyDuelStrike floor directly on challenger as well.
    const directSlice = createDefaultMultiplayerSlice()
    const directHub = new LocalAuthoritativeShardHub()
    const combatClone = structuredClone(slicesAfter.combat)
    combatClone.lastHpRatio = 0.72
    combatClone.lastMpRatio = 0.45
    directHub.sendDuelInvite({
      multiplayer: directSlice,
      combat: combatClone,
      challengerId: 'hero',
      challengerMaxHp: 300,
      opponentId: 'rival',
      opponentName: 'Luu Khach',
      opponentMaxHp: 400,
      nowMs: 100_000,
    })
    directHub.acceptDuelInvite({ multiplayer: directSlice, nowMs: 100_500 })
    directHub.stepDuelSession({ multiplayer: directSlice, combat: combatClone, dtSeconds: 3.5, nowMs: 104_000 })
    const challengerHit = applyDuelStrike({
      multiplayer: directSlice,
      combat: combatClone,
      target: 'challenger',
      rawDamage: 50_000,
      nowMs: 105_000,
    })
    expect(challengerHit.completed).toBe(true)
    expect(challengerHit.winnerId).toBe('rival')
    expect(challengerHit.activeDuel?.challengerHp).toBe(DUEL_HP_FLOOR)
    expect(combatClone.lastHpRatio).toBe(0.72)
    expect(combatClone.lastMpRatio).toBe(0.45)

    // Cooldown rejects immediate re-invite until 60s expires.
    const blocked = session.performM7Action({
      kind: 'duel_invite',
      opponentId: 'peer_vo_mon_2',
      opponentName: 'Luu Lang Tieu Su',
    })
    expect(blocked).toEqual({ ok: false, reason: 'duel_on_cooldown' })
  })

  it('manages 3-player Co-op lifecycle (forming -> starting -> active -> cleared) with 0 tickets and 24h ClaimResourcePool', () => {
    const clock = createClockControl(4_000_000)
    const session = new SessionCoordinator({ timeAuthority: clock.timeAuthority })
    session.bootOrRestore()

    // Starter solo dungeon must reject co-op.
    expect(
      session.performM7Action({ kind: 'coop_create', dungeonId: 'dungeon_tang_kinh_cac' }),
    ).toEqual({ ok: false, reason: 'coop_not_supported_for_dungeon' })

    expect(
      session.performM7Action({ kind: 'coop_create', dungeonId: 'dungeon_co_lo_ren' }).ok,
    ).toBe(true)
    expect(session.performM7Action({ kind: 'coop_join', memberId: 'ally_2' }).ok).toBe(true)
    expect(session.performM7Action({ kind: 'coop_join', memberId: 'ally_3' }).ok).toBe(true)
    expect(session.performM7Action({ kind: 'coop_join', memberId: 'ally_4' })).toEqual({
      ok: false,
      reason: 'coop_party_full',
    })

    const formingSnap = session.getM7Snapshot()
    expect(formingSnap.activeCoop?.memberIds).toHaveLength(MAX_COOP_PARTY_SIZE)
    expect(formingSnap.activeCoop?.status).toBe('forming')

    // Entry does NOT consume stamina and has zero tickets; complete before active fails.
    expect(session.performM7Action({ kind: 'coop_complete' })).toEqual({
      ok: false,
      reason: 'coop_not_active',
    })
    expect(session.getM6Snapshot().staminaCurrent).toBe(480)

    const startRes = session.performM7Action({ kind: 'coop_begin_starting', baseBossHp: 4_000 })
    expect(startRes.ok).toBe(true)
    const startingSnap = session.getM7Snapshot()
    expect(startingSnap.activeCoop?.status).toBe('starting')
    expect(startingSnap.activeCoop?.lockedBossMaxHp).toBeGreaterThan(4_000)

    expect(session.performM7Action({ kind: 'coop_activate' }).ok).toBe(true)
    const sliceRef = session.getDetachedSlices().multiplayer!
    markCoopMemberDisconnected({ multiplayer: sliceRef, memberId: 'ally_2', nowMs: clock.getNow() })
    expect(
      reconnectCoopMember({
        multiplayer: sliceRef,
        memberId: 'ally_2',
        nowMs: clock.getNow() + COOP_RECONNECT_GRACE_MS + 1,
      }),
    ).toEqual({ ok: false, reason: 'reconnect_grace_expired' })

    const cleared = session.performM7Action({ kind: 'coop_complete' })
    expect(cleared.ok).toBe(true)
    expect(session.getM6Snapshot().staminaCurrent).toBe(480)
    expect(session.getM7Snapshot().coopClears).toBe(1)

    const offers = session.getM6Snapshot().dungeonReward.pendingOffers
    expect(offers).toHaveLength(1)
    expect(offers[0]?.sourceId).toBe('dungeon_co_lo_ren')

    // Claiming uses ClaimResourcePool (24h stamina) cleanly ONLY after clear.
    const postClearSlices = session.getDetachedSlices()
    const claimRes = claimPendingRewardOffer({
      offerId: offers[0]!.offerId,
      tier: 1,
      nowMs: clock.getNow(),
      playerSlice: postClearSlices.player,
      equipmentSlice: postClearSlices.equipment!,
      economySlice: postClearSlices.professionEconomy!,
      dungeonSlice: postClearSlices.dungeonReward!,
      wuxiaSlice: postClearSlices.wuxiaContent,
    })
    expect(claimRes.ok).toBe(true)
    expect(postClearSlices.player.staminaCurrent).toBe(480 - 60)
  })

  it('locks Fast Travel during manual convoy, isolates 0-PvP starter road, enforces 3s PK warmup & Rule A13 Vo Dang shatter', () => {
    const clock = createClockControl(5_000_000)
    const session = new SessionCoordinator({ timeAuthority: clock.timeAuthority })
    session.bootOrRestore()

    // Seed silver and unlock starter relay so relay travel is eligible before convoy.
    const seeded = session.getDetachedSlices()
    seeded.equipment!.silver = 1_000
    seeded.world.unlockedRelayStationIds = ['relay_thanh_phong_nam_mon', 'relay_town_gia_hung']
    seeded.world.unlockedZoneIds.push(GIA_HUNG_TOWN_DEF.id, ROAD_SO_CAP_ZONE_DEF.id)
    const settled = session.restoreAndSettle({ version: 1, savedAtMs: clock.getNow(), slices: seeded })
    expect(settled.restored).toBe(true)

    const startedStarterRoad = session.performM7Action({
      kind: 'convoy_start',
      routeZoneId: NOVICE_CONVOY_ROAD_ZONE_ID,
      depositSilver: 100,
      cargoValueSilver: 300,
    })
    expect(startedStarterRoad.ok).toBe(true)
    expect(session.getM7Snapshot().activeConvoy?.pvpEnabled).toBe(false)
    expect(session.getM7Snapshot().fastTravelLockedByConvoy).toBe(true)
    expect(session.fastTravelRelay('relay_town_gia_hung')).toEqual({
      ok: false,
      reason: 'convoy_blocks_fast_travel',
    })

    const delivered = session.performM7Action({ kind: 'convoy_deliver' })
    expect(delivered.ok).toBe(true)
    expect(delivered.details?.depositRefunded).toBe(100)
    // Postnatal UTC+0 SilverLedger cap is 200/day, capping 300 -> 200 cleanly.
    expect(delivered.details?.creditedRewardSilver).toBe(200)
    expect(session.getM7Snapshot().activeConvoy).toBeNull()
    expect(session.getDetachedSlices().equipment?.silver).toBe(1_200)

    // Test PK constraints across Safe Zone, 0-PvP road, Shaolin vow, and Vo Dang Rule A13 robbery.
    const hub = new LocalAuthoritativeShardHub()
    const sectRegistry = createDefaultMartialSectRegistry()
    const slices = session.getDetachedSlices()
    const m = slices.multiplayer!
    const sect = slices.sect!

    expect(
      hub.triggerConvoyPkRobbery({
        multiplayer: m,
        sect,
        sectRegistry,
        zone: GIA_HUNG_TOWN_DEF,
        targetConvoyCargoSilver: 1_000,
        elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
      }).reason,
    ).toBe('safe_zone_blocks_pk')

    expect(
      hub.triggerConvoyPkRobbery({
        multiplayer: m,
        sect,
        sectRegistry,
        zone: ROAD_SO_CAP_ZONE_DEF,
        targetConvoyCargoSilver: 1_000,
        elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
      }).reason,
    ).toBe('novice_convoy_road_no_pvp')

    expect(
      hub.triggerConvoyPkRobbery({
        multiplayer: m,
        sect,
        sectRegistry,
        zone: HIGHER_CONVOY_ZONE_DEF,
        targetConvoyCargoSilver: 1_000,
        elapsedTelegraphSec: 1.5,
      }).reason,
    ).toBe('pk_warmup_telegraph_incomplete')

    // Orthodox Shaolin xuat_gia blocks convoy PK via MartialSectKit gauge port (Rule A13).
    const shaolin = sectRegistry.get('thieu_lam')!
    const shaolinSlice = structuredClone(sect)
    shaolinSlice.activeSectId = 'thieu_lam'
    shaolinSlice.rankId = 'tl_sa_di'
    shaolinSlice.sectStateById.thieu_lam = shaolin.createDefaultState()
    expect(
      hub.triggerConvoyPkRobbery({
        multiplayer: m,
        sect: shaolinSlice,
        sectRegistry,
        zone: HIGHER_CONVOY_ZONE_DEF,
        targetConvoyCargoSilver: 1_000,
        elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
      }).reason,
    ).toBe('sect_vow_blocks_convoy_pk')

    // Enroll Vo Dang and trigger robbery -> +100 satKhi automatically shatters Vo Dang Tao Heart via Rule A13!
    const vodang = sectRegistry.get('vo_dang')!
    sect.activeSectId = 'vo_dang'
    sect.rankId = 'wd_ngoai_son_de_tu'
    sect.sectStateById.vo_dang = vodang.createDefaultState()
    const robbed = hub.triggerConvoyPkRobbery({
      multiplayer: m,
      sect,
      sectRegistry,
      zone: HIGHER_CONVOY_ZONE_DEF,
      targetConvoyCargoSilver: 1_000,
      elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
    })
    expect(robbed.ok).toBe(true)
    expect(robbed.stolenSilver).toBe(550)
    expect(robbed.satKhiAfter).toBe(100)
    expect(m.stolenContrabandSilver).toBe(550)
    expect(m.wantedBountySilver).toBeGreaterThanOrEqual(550)
    expect((sect.sectStateById.vo_dang as { taoHeartShattered?: boolean }).taoHeartShattered).toBe(true)

    // Level A Wanted Capture: confiscate 100% contraband, deduct clamped fine, 300s prison debuff, 0 char delete!
    slices.equipment!.silver = 400
    const capture = hub.settleWantedCaptureLevelA({
      multiplayer: m,
      equipment: slices.equipment!,
      sect,
      sectRegistry,
      fineSilver: 500,
      nowMs: 6_000_000,
    })
    expect(capture.ok).toBe(true)
    expect(capture.confiscatedContrabandSilver).toBe(550)
    expect(capture.finePaidSilver).toBe(400)
    expect(slices.equipment!.silver).toBe(0)
    expect(capture.prisonDebuffUntilMs).toBe(6_000_000 + PRISON_DEBUFF_DURATION_MS)
    expect(capture.satKhiAfter).toBe(0)
    expect(m.stolenContrabandSilver).toBe(0)
    expect(m.wantedBountySilver).toBe(0)

    // Verify official live PvP highway (road_hiem_dia_tay_nam) with default production registry (no defaultZone override).
    expect(HIEM_DIA_CONVOY_ROAD_ZONE_ID).toBe('road_hiem_dia_tay_nam')
    expect(isZoneConvoyPvpEnabled(HIEM_DIA_CONVOY_ROAD_ZONE_ID, ROAD_HIEM_DIA_ZONE_DEF)).toBe(true)
    expect(isZoneConvoyPvpEnabled(NOVICE_CONVOY_ROAD_ZONE_ID, ROAD_SO_CAP_ZONE_DEF)).toBe(false)
    expect(isZoneConvoyPvpEnabled(NON_CONVOY_WILD_ZONE_DEF.id, NON_CONVOY_WILD_ZONE_DEF)).toBe(false)
    const livePvpSession = new SessionCoordinator({ timeAuthority: clock.timeAuthority })
    livePvpSession.bootOrRestore()
    const pvpSeed = livePvpSession.getDetachedSlices()
    pvpSeed.equipment!.silver = 800
    pvpSeed.world.currentZoneId = HIEM_DIA_CONVOY_ROAD_ZONE_ID
    pvpSeed.world.position = { ...ROAD_HIEM_DIA_ZONE_DEF.safeSpawn }
    expect(livePvpSession.restoreAndSettle({ version: 1, savedAtMs: clock.getNow(), slices: pvpSeed }).restored).toBe(true)

    const liveConvoy = livePvpSession.performM7Action({
      kind: 'convoy_start',
      routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
      depositSilver: 150,
      cargoValueSilver: 1_000,
    })
    expect(liveConvoy.ok).toBe(true)
    expect(livePvpSession.getM7Snapshot().activeConvoy?.pvpEnabled).toBe(true)
    expect(livePvpSession.getM7Snapshot().pvpEnabledInCurrentZone).toBe(true)
    expect(livePvpSession.performM7Action({ kind: 'convoy_pk_telegraph' }).ok).toBe(true)

    const liveRobbery = livePvpSession.performM7Action({
      kind: 'convoy_pk_robbery',
      targetConvoyCargoSilver: 1_000,
      elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
    })
    expect(liveRobbery.ok).toBe(true)
    expect(livePvpSession.getM7Snapshot().satKhi).toBe(100)
    expect(livePvpSession.getM7Snapshot().stolenContrabandSilver).toBeGreaterThan(0)

    const liveCapture = livePvpSession.performM7Action({
      kind: 'wanted_capture_level_a',
      fineSilver: 200,
    })
    expect(liveCapture.ok).toBe(true)
    expect(livePvpSession.getM7Snapshot().stolenContrabandSilver).toBe(0)
    expect(livePvpSession.getM7Snapshot().satKhi).toBe(0)
    expect(livePvpSession.getM7Snapshot().prisonDebuffUntilMs).toBe(clock.getNow() + PRISON_DEBUFF_DURATION_MS)

    const wildSlices = livePvpSession.getDetachedSlices()
    expect(
      initiateConvoyPkTelegraph({
        multiplayer: wildSlices.multiplayer!,
        sect: wildSlices.sect!,
        sectRegistry,
        zone: NON_CONVOY_WILD_ZONE_DEF,
      }),
    ).toEqual({ ok: false, reason: 'not_convoy_road_no_pvp' })
    const wildRobbery = triggerConvoyPkRobbery({
      multiplayer: wildSlices.multiplayer!,
      sect: wildSlices.sect!,
      sectRegistry,
      zone: NON_CONVOY_WILD_ZONE_DEF,
      targetConvoyCargoSilver: 1_000,
      elapsedTelegraphSec: PK_WARMUP_TELEGRAPH_SEC,
    })
    expect(wildRobbery.ok).toBe(false)
    expect(wildRobbery.reason).toBe('not_convoy_road_no_pvp')
    expect(wildRobbery.satKhiAfter).toBe(0)
    expect(getWorldSpawnsForZone(NOVICE_CONVOY_ROAD_ZONE_ID).length).toBeGreaterThanOrEqual(3)
    expect(getWorldSpawnsForZone(HIEM_DIA_CONVOY_ROAD_ZONE_ID).length).toBeGreaterThanOrEqual(3)
    expect(getWorldSpawnsForZone(HIEM_DIA_CONVOY_ROAD_ZONE_ID).some((s) => s.tier === 'boss')).toBe(true)
  })

  it('decays -10 Sat Khi per 600s strictly online outside safe zones (never in safe zone, never offline), and roundtrips Save v1', () => {
    const clock = createClockControl(7_000_000)
    const storage = createMemoryStorage()
    const hub = new LocalAuthoritativeShardHub()
    const sectRegistry = createDefaultMartialSectRegistry()
    const session = new SessionCoordinator({
      timeAuthority: clock.timeAuthority,
      storage,
      autosaveIntervalSeconds: 3600,
    })
    session.bootOrRestore()

    // Direct decay proof: 20 min (2 x 600s) decays -20 outside Safe Zone vs 0 inside Safe Zone.
    const direct = session.getDetachedSlices()
    direct.sect!.satKhi = 50
    expect(
      hub.tickOnlineSatKhiDecay({
        multiplayer: direct.multiplayer!,
        sect: direct.sect!,
        sectRegistry,
        zone: GIA_HUNG_TOWN_DEF,
        dtSeconds: 1_200,
      }),
    ).toBe(0)
    expect(direct.sect!.satKhi).toBe(50)
    expect(
      hub.tickOnlineSatKhiDecay({
        multiplayer: direct.multiplayer!,
        sect: direct.sect!,
        sectRegistry,
        zone: ROAD_SO_CAP_ZONE_DEF,
        dtSeconds: 1_200,
      }),
    ).toBe(20)
    expect(direct.sect!.satKhi).toBe(30)

    // Safe Zone (starter zone) online stepFrame must NOT accumulate or decay satKhi.
    const safeSeed = session.getDetachedSlices()
    safeSeed.sect!.satKhi = 50
    safeSeed.multiplayer!.satKhiDecayAccumSec = 590
    safeSeed.multiplayer!.duelWins = 4
    safeSeed.multiplayer!.coopClears = 2
    session.restoreAndSettle({ version: 1, savedAtMs: clock.getNow(), slices: safeSeed })
    clock.advanceMs(30_000)
    session.stepFrame(30_000)
    expect(session.getM7Snapshot().satKhi).toBe(50)

    // Move to non-safe road_so_cap_giang_nam and confirm 8h offline still leaves satKhi = 50.
    const roadSeed = session.getDetachedSlices()
    roadSeed.world.currentZoneId = ROAD_SO_CAP_ZONE_DEF.id
    roadSeed.world.position = { ...ROAD_SO_CAP_ZONE_DEF.safeSpawn }
    clock.advanceMs(8 * 3_600_000)
    session.restoreAndSettle({
      version: 1,
      savedAtMs: clock.getNow() - 8 * 3_600_000,
      slices: roadSeed,
    })
    expect(session.getM7Snapshot().satKhi).toBe(50)

    // Online outside safe zone: crossing 600s (590 + 30s) via SessionCoordinator.stepFrame decays -10 (50 -> 40).
    clock.advanceMs(30_000)
    session.stepFrame(30_000)
    expect(session.getM7Snapshot().satKhi).toBe(40)

    // Save v1 roundtrip & M1-M6 omit parity check.
    const saved = session.saveNow()
    const restored = new SessionCoordinator({
      timeAuthority: clock.timeAuthority,
      storage,
      autosaveIntervalSeconds: 3600,
    })
    const bootRes = restored.bootOrRestore()
    expect(bootRes.restored).toBe(true)
    expect(restored.getM7Snapshot().duelWins).toBe(4)
    expect(restored.getM7Snapshot().coopClears).toBe(2)
    expect(restored.getM7Snapshot().satKhi).toBe(40)

    const omitM7 = structuredClone(saved)
    delete omitM7.slices.multiplayer
    const omitRes = parseAndValidateRestoreBundle(omitM7)
    expect(omitRes.ok).toBe(true)
  })
})
