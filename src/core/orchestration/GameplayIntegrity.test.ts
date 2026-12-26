import { describe, expect, it } from 'vitest'
import { SessionCoordinator } from './SessionCoordinator'
import { TimeAuthority } from '../idle/TimeAuthority'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'
import { worldGroundDistanceMeters } from '../world-combat/spatial/worldCombatMeters'
import { ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID } from '../../data/professions/alchemyPoisonRecipes'
import { resolvePlayerSlotEffectiveMpCost } from '../world-combat/WorldXinfaPassiveHelper'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { resolveV3MartialSkill } from '../xinfa/V3SkillAndPassiveRegistry'

function fixture() {
  let now = 1760500000000
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => now }),
    random: () => 0.99,
  })
  session.startNewCharacter({
    characterName: 'Audit Tester',
    originId: 'vo_gia',
    gender: 'male',
    wuXing: 5,
    fuYuan: 5,
    hairId: 'default',
    outfitId: 'default',
  })
  const slices = session.getDetachedSlices()
  slices.equipment!.silver = 500
  slices.equipment!.materials.kim_sang_duoc = 10
  slices.equipment!.materials.dai_hoan_dan = 10
  slices.world.currentZoneId = 'town_gia_hung'
  slices.world.position = { x: 2208, y: 1200 }
  expect(session.restoreAndSettle({ version: 3, savedAtMs: now, slices }, now).restored).toBe(true)
  return {
    session,
    advance: (ms: number) => {
      now += ms
      session.stepFrame(ms)
    },
    now: () => now,
  }
}
function consume(session: SessionCoordinator, itemId: string) {
  return session.dispatchV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId })
}
describe('Round 2 gameplay regressions', () => {
  it('counts only a completed uninterrupted safe-rest cycle, not rest toggle spam', () => {
    const { session, advance } = fixture()
    const progress = () => session.getM5Snapshot().wuxiaContent.activeQuests.find(q => q.questId === 'WK-04')?.progressCount ?? 0
    for (let i = 0; i < 3; i += 1) {
      expect(session.dispatchCommand({ kind: 'toggle_rest', active: true }).ok).toBe(true)
      expect(session.dispatchCommand({ kind: 'toggle_rest', active: false }).ok).toBe(true)
      advance(10_000)
    }
    expect(progress()).toBe(0)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true }).ok).toBe(true)
    for (let i = 0; i < 9; i += 1) advance(1_000)
    expect(progress()).toBe(0)
    advance(1_000)
    expect(progress()).toBe(1)
    advance(20_000)
    expect(progress()).toBe(1)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: false }).ok).toBe(true)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true }).ok).toBe(true)
    advance(10_000)
    expect(progress()).toBe(2)
  })

  it('preserves medicine cooldown across entering and exiting an arena', () => {
    const { session, now, advance } = fixture()
    expect(consume(session, 'kim_sang_duoc').ok).toBe(true)
    expect(consume(session, 'kim_sang_duoc').ok).toBe(false)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    const r = consume(session, 'kim_sang_duoc')
    expect(r.ok).toBe(false)
    advance(5000)
    expect(session.retreatDungeonArena().ok).toBe(true)
    expect(session.combatRuntime.consumables.getCooldownRemainingSec('kim_sang_duoc', now())).toBe(
      7,
    )
    expect(consume(session, 'kim_sang_duoc').ok).toBe(false)
    advance(7000)
    expect(consume(session, 'kim_sang_duoc').ok).toBe(true)
  })
  it('restores a discarded dungeon defeat without charging silver', () => {
    const { session, now, advance } = fixture()
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    expect(session.triggerScriptedDefeat('dungeon_test', 'combat.defeatDock.subtitle')).toBe(true)
    advance(17)
    expect(session.getSnapshot().player.alive).toBe(false)
    expect(session.restoreAndSettle(session.saveNow(), now()).restored).toBe(true)
    expect(session.getSnapshot().player.alive).toBe(true)
    expect(session.getActiveDungeonArena()).toBeNull()
    expect(session.getDetachedSlices().equipment!.silver).toBe(500)
  })
  it('preserves death cost on save and reload', () => {
    const { session, advance, now } = fixture()
    const e = session.combatRuntime.getPlayerCombatEntity()!
    session.combatRuntime.hitPipeline.vitals.applyDirectDamage(e, e.maxHp + 1, 'damage', 'audit')
    advance(17)
    expect(session.getSnapshot().player.alive).toBe(false)
    const saved = session.saveNow()
    expect(session.restoreAndSettle(saved, now()).restored).toBe(true)
    expect(session.restoreAndSettle(session.saveNow(), now()).restored).toBe(true)
    const after = session.getSnapshot()
    expect(after.player.alive).toBe(false)
    expect(session.respawnPlayer().ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.silver).toBe(450)
    expect(session.restoreAndSettle(session.saveNow(), now()).restored).toBe(true)
    expect(session.getSnapshot().player.alive).toBe(true)
    expect(session.respawnPlayer().ok).toBe(true)
    expect(session.getDetachedSlices().equipment!.silver).toBe(450)
  })
  it('honors Dai Hoan Dan live 10 percent MP discount in shared MP cost resolver', () => {
    const { session, advance } = fixture()
    advance(17)
    const liveBefore = session.combatRuntime.m2Bridge.getLastLiveAssembledStats()!
    expect(consume(session, 'dai_hoan_dan').ok).toBe(true)
    advance(17)
    const liveAfter = session.combatRuntime.m2Bridge.getLastLiveAssembledStats()!
    expect(liveAfter.mpCostReductionRate - liveBefore.mpCostReductionRate).toBeCloseTo(0.1, 4)
    // Use a representative expensive skill to avoid the rounding of 3 MP on the starter basic.
    const skill = resolveV3MartialSkill(
      'vo_dang_thai_cuc_kiem',
      createDefaultMartialSectRegistry(),
    )?.combatSkillDef
    expect(skill).toBeTruthy()
    const context = (
      session.combatRuntime as unknown as {
        m2Context: Parameters<typeof resolvePlayerSlotEffectiveMpCost>[0]['m2Context']
      }
    ).m2Context
    const cost = () =>
      resolvePlayerSlotEffectiveMpCost({
        runtime: session.combatRuntime.xinfaRuntime,
        m2Bridge: session.combatRuntime.m2Bridge,
        m2Context: context,
        slotId: 'auto',
        skill: skill!,
      })
    expect(cost()).toBe(20)
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    advance(17)
    expect(cost()).toBe(20)
    expect(session.retreatDungeonArena().ok).toBe(true)
    for (let i = 0; i < 105; i++) advance(100)
    expect(
      session.combatRuntime.timedStatuses.getCasterBuffRemainingSec(
        'player',
        'consumable_dai_hoan_dan',
      ),
    ).toBe(0)
    expect(cost()).toBe(22)
  })
})

describe('Additional gameplay findings', () => {
  it('throwable poison rejects enemies beyond 6.5 meters equally in both axes', () => {
    const { session, now } = fixture()
    expect(session.enterDungeonArena('dungeon_tang_kinh_cac').ok).toBe(true)
    const runtime = session.combatRuntime
    const origin = runtime.getPlayerWorldPosition()!
    // Reuse the live wave actor with distinct target IDs to control the AoE boundary.
    const internals = runtime as unknown as { enemies: WorldEnemyActor[] }
    const actor = internals.enemies[0]!
    const scale = runtime.collisionWorld.getZonePxPerMeter()
    const point = (x: number, y: number) => ({
      x: origin.x + x * scale,
      y: origin.y + y * scale * 0.62,
    })
    const recipe = ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID.get('ban_bo_thanh_doc')!
    for (const position of [point(0, 8), point(0, -8), point(8, 0), point(-8, 0)]) {
      internals.enemies = [{ ...actor, position }]
      expect(worldGroundDistanceMeters(origin, position, scale)).toBeCloseTo(8)
      expect(runtime.useAlchemyConsumable(recipe, 0, now()).ok).toBe(false)
    }
    internals.enemies = [
      { ...actor, position: point(0, 6) },
      { ...actor, id: 'inside', position: point(0, 8.1) },
      { ...actor, id: 'outside', position: point(0, 8.3) },
    ]
    expect(runtime.useAlchemyConsumable(recipe, 0, now()).affectedEnemyIds).toEqual([
      actor.id,
      'inside',
    ])
  })
  it('ordinary user travel does not revive a dead character for free', () => {
    const { session, advance } = fixture()
    const e = session.combatRuntime.getPlayerCombatEntity()!
    session.combatRuntime.hitPipeline.vitals.applyDirectDamage(e, e.maxHp + 1, 'damage', 'audit')
    advance(17)
    expect(session.getSnapshot().player.alive).toBe(false)
    for (const result of [
      session.canTeleportViaBoat('town_gia_hung'),
      session.canTraversePortal('portal'),
      session.fastTravelRelay('relay'),
      session.teleportViaBoat('town_gia_hung'),
    ]) {
      expect(result).toEqual({ ok: false, reason: 'player_not_alive' })
    }
    const r = session.teleportToZone('tieu_vien_gia_vien')
    expect(r.ok).toBe(false)
    expect(session.getSnapshot().player.alive).toBe(false)
  })
})
