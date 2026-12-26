import { describe, expect, it } from 'vitest'
import { createDefaultMultiplayerSlice } from '@/core/contracts/multiplayer'
import { beginCoopStarting, createCoopSession, joinCoopMember } from '@/core/multiplayer/CoopArenaSessionContract'
import { LocalAuthoritativeShardHub } from '@/core/multiplayer/LocalAuthoritativeShardHub'
import { Ws3dPeerSpiritButterflyController } from '@/game/ws3d/ws3dPeerSpiritButterflyVfx'
import { Ws3dTravelRespawnVfxController } from '@/game/ws3d/ws3dTravelRespawnVfx'
import type { PlayerActorState } from '@/core/world-combat/WorldCombatPlayerOps'
import {
  handleManualCommandDuringButterflyOrGrace,
  isActorProtectedByButterflyOrGrace,
  POST_REFORM_GRACE_DEFAULT_SEC,
  setActorSpiritButterflyState,
  shouldSuppressAutoCombatForButterfly,
  tickActorSpiritButterflyGuard,
} from '@/core/world-combat/WorldCombatTravelButterflyGuard'

function makeDummyPlayer(): PlayerActorState {
  return {
    iFrameRemainingSec: 0, travelDepartureImmunitySec: 0, combatStanceRemainingSec: 4,
    moveDirX: 1, moveDirY: 0, autoWalkTarget: { x: 10, y: 20 }, isMoving: true, currentMoveSpeedPxPerSec: 120,
  } as unknown as PlayerActorState
}

describe('Spirit-Butterfly live-world combat guard & Co-op peer butterfly sync', () => {
  it('locks auto-combat & commands during butterfly transit, grants 1.5s grace on reform, and cancels grace immediately on manual move/cast', () => {
    const p = makeDummyPlayer()
    setActorSpiritButterflyState(p, true)
    expect(p.spiritButterflyActive).toBe(true)
    expect(isActorProtectedByButterflyOrGrace(p)).toBe(true)
    expect(shouldSuppressAutoCombatForButterfly(p)).toBe(true)
    expect(p.isMoving).toBe(false)
    expect(handleManualCommandDuringButterflyOrGrace(p, { kind: 'cast_skill', slotId: 'special' })).toBe('blocked')

    tickActorSpiritButterflyGuard(p, 12.0)
    expect(isActorProtectedByButterflyOrGrace(p)).toBe(true)

    setActorSpiritButterflyState(p, false, POST_REFORM_GRACE_DEFAULT_SEC)
    expect(p.spiritButterflyActive).toBe(false)
    expect(p.postReformGraceSec).toBe(1.5)
    expect(isActorProtectedByButterflyOrGrace(p)).toBe(true)
    expect(shouldSuppressAutoCombatForButterfly(p)).toBe(true)

    tickActorSpiritButterflyGuard(p, 0.5)
    expect(p.postReformGraceSec).toBeCloseTo(1.0, 5)
    expect(handleManualCommandDuringButterflyOrGrace(p, { kind: 'move_direction', dx: 1, dy: 0 })).toBe('proceed')
    expect(p.postReformGraceSec).toBe(0)
    expect(isActorProtectedByButterflyOrGrace(p)).toBe(false)
    expect(shouldSuppressAutoCombatForButterfly(p)).toBe(false)
  })

  it('syncs Co-op party butterfly_arriving -> reforming -> active phases and animates 3D peer Spirit Butterfly inside Ws3dTravelRespawnVfxController', () => {
    const mp = createDefaultMultiplayerSlice()
    const dungeonId = 'dungeon_co_lo_ren'
    createCoopSession({ multiplayer: mp, dungeonId, leaderId: 'local_player' })
    joinCoopMember({ multiplayer: mp, memberId: 'peer_2' })
    beginCoopStarting({ multiplayer: mp, baseBossHp: 5000 })
    expect(mp.activeCoop?.memberTransitionPhases).toEqual({
      local_player: 'butterfly_arriving',
      peer_2: 'butterfly_arriving',
    })

    const hub = new LocalAuthoritativeShardHub()
    hub.syncPeerTransitionPhase({ multiplayer: mp, peerId: 'peer_2', phase: 'reforming' })
    expect(mp.activeCoop?.memberTransitionPhases.peer_2).toBe('reforming')

    const travelVfx = new Ws3dTravelRespawnVfxController()
    expect(travelVfx.root.getObjectByName('Ws3dPeerSpiritButterflies')).toBeTruthy()
    travelVfx.syncPeerButterflies([{ peerId: 'peer_2', phase: 'butterfly_arriving', dx: 1.85, dz: -1.15 }])
    expect(travelVfx.getActiveCount()).toBe(1)
    travelVfx.update(0.16, 10, 0, -5, 0)
    travelVfx.syncPeerButterflies([{ peerId: 'peer_2', phase: 'reforming', dx: 1.85, dz: -1.15 }])
    for (let i = 0; i < 6; i += 1) travelVfx.update(0.1, 10, 0, -5, 0)
    expect(travelVfx.getActiveCount()).toBe(1)
    for (let i = 0; i < 10; i += 1) travelVfx.update(0.1, 10, 0, -5, 0)
    expect(travelVfx.getActiveCount()).toBe(0)
    expect(travelVfx.root.visible).toBe(false)
    travelVfx.dispose()

    const vfx = new Ws3dPeerSpiritButterflyController()
    vfx.syncPeers([{ peerId: 'peer_2', phase: 'butterfly_arriving', dx: 1.85, dz: -1.15 }])
    expect(vfx.getActiveCount()).toBe(1)
    vfx.dispose()
  })
})
