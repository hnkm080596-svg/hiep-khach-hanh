// Unit and integration tests for 2.5D WorldCombatRuntime: movement, 4 skills,
// 10 Wu Xing reactions, Son Tac kill settlement, Moc Nhan dummy, rest pose, and snapshot detachment.

import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { worldCombatStateSnapshotSchema } from '../contracts/worldRuntime'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeTestSlices() {
  const playerSlice: PlayerSlice = {
    realmId: 'postnatal',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 45, dexterity: 25, intelligence: 25, attunement: 25, vitality: 30 },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    insightPerSecondBase: 1,
    staminaCurrent: 480,
    staminaMax: 480,
    staminaLastRefillMs: 0,
    spritePackId: 'vo_mon_nam_ba026',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'south',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: { vo_mon_tam_bo_quyen: 1 },
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  return { playerSlice, worldSlice, combatSlice }
}

function makeRuntime(): WorldCombatRuntime {
  return new WorldCombatRuntime({
    random: () => 0.5,
    clockSeconds: () => 1,
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      reactionDefs: CANONICAL_REACTIONS,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? STARTER_ZONE_SPAWNS : []),
      getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
    },
  })
}

describe('WorldCombatRuntime 2.5D simulation', () => {
  it('moves player within Thanh Phong Thon collision bounds, handles rest pose, and detaches snapshots', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, playerSlice, worldSlice, combatSlice, 1016)
    runtime.tick(0.25, playerSlice, worldSlice, combatSlice, 1266)
    const movedSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.25 }, 1266, true)

    expect(worldCombatStateSnapshotSchema.safeParse(movedSnap).success).toBe(true)
    expect(movedSnap.player.x).toBeGreaterThan(STARTER_ZONE_DEF.safeSpawn.x)
    expect(movedSnap.player.pose).toBe('run')

    // Mutating detached snapshot must never affect subsequent runtime snapshot.
    ;(movedSnap.player as { x: number }).x = -9999
    const freshSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.26 }, 1282, false)
    expect(freshSnap.player.x).toBeGreaterThan(STARTER_ZONE_DEF.safeSpawn.x)
    expect(freshSnap.vfxEvents).toEqual([])

    runtime.dispatchCommand({ kind: 'toggle_rest', active: true }, playerSlice, worldSlice, combatSlice, 1300)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1350)
    const restSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.31 }, 1350, false)
    expect(restSnap.isResting).toBe(true)
    expect(restSnap.player.pose).toBe('rest')
  })

  it('executes 4 unlocked skills against Moc Nhan dummy and triggers Wu Xing reactions without granting dummy exp', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    // Equip a full 4-skill kit to test multi-element Wu Xing reaction chains (starter Tattered Page locks [2]/[3]/[4]).
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const initial = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const dummy = initial.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    const sonTac = initial.enemies.find((e) => e.templateId === 'son_tac_bc003')!
    expect(dummy).toBeDefined()
    expect(sonTac).toBeDefined()

    // Move next to Moc Nhan and combo Da Cau Quyen (auto) + Fire (special) + Earth (ultimate) -> Luyen Tho (sinh) -> Water (agile) -> Tran Thuy (khac).
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1050)
    runtime.dispatchCommand({ kind: 'move_to_point', point: { x: dummy.x - 20, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 1050)
    for (let i = 0; i < 120; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1100 + i * 50)
    }

    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 7200)
    runtime.tick(0.35, playerSlice, worldSlice, combatSlice, 7550)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 7560)
    runtime.tick(0.35, playerSlice, worldSlice, combatSlice, 7910)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 7920)
    runtime.tick(0.35, playerSlice, worldSlice, combatSlice, 8270)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 8280)
    runtime.tick(0.35, playerSlice, worldSlice, combatSlice, 8630)

    const telemetry = runtime.consumeTelemetryEvents()
    const reactions = telemetry.filter((ev) => ev.type === 'reaction_triggered')
    expect(reactions.length).toBeGreaterThanOrEqual(2)
    expect(reactions.some((r) => r.type === 'reaction_triggered' && r.reactionId === 'luyen_tho')).toBe(true)
    expect(reactions.some((r) => r.type === 'reaction_triggered' && r.reactionId === 'tran_thuy')).toBe(true)

    // Dummy remains undefeatable and grants 0 combatExp.
    const postDummySnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 61, elapsedSimSeconds: 3 }, 4600, true)
    const dummyAfter = postDummySnap.enemies.find((e) => e.id === dummy.id)!
    expect(dummyAfter.alive).toBe(true)
    expect(dummyAfter.hp).toBeGreaterThanOrEqual(1)
    expect(playerSlice.combatExp).toBe(0)
  })

  it('defeats a Son Tac pack and settles combatExp, spawnKillCounts, defeatedSpawns, and actor_defeated telemetry', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    playerSlice.baseStats = { ...DEFAULT_FIVE_BASE_STATS, strength: 300, dexterity: 100, intelligence: 100, attunement: 100, vitality: 200 }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const initial = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetSonTac = initial.enemies.find((e) => e.templateId === 'son_tac_bc003')!
    expect(targetSonTac).toBeDefined()
    const targetSpawnId = targetSonTac.id.slice(0, targetSonTac.id.lastIndexOf('__'))

    let nowMs = 1000
    for (let step = 0; step < 30; step += 1) {
      const snap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: step, elapsedSimSeconds: step * 0.5 }, nowMs, false)
      const alivePackMembers = snap.enemies.filter((e) => e.id.startsWith(`${targetSpawnId}__`) && e.alive)
      if (alivePackMembers.length === 0) break

      const target = alivePackMembers[0]!
      runtime.dispatchCommand({ kind: 'select_target', actorId: target.id }, playerSlice, worldSlice, combatSlice, nowMs)
      runtime.dispatchCommand({ kind: 'move_to_point', point: { x: target.x - 24, y: target.y } }, playerSlice, worldSlice, combatSlice, nowMs)
      for (let t = 0; t < 25; t += 1) {
        nowMs += 50
        runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      }
      const postMoveSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: step, elapsedSimSeconds: step }, nowMs, false)
      const updatedTarget = postMoveSnap.enemies.find((e) => e.id === target.id)
      if (updatedTarget && updatedTarget.alive) {
        runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate', aimPoint: { x: updatedTarget.x, y: updatedTarget.y } }, playerSlice, worldSlice, combatSlice, nowMs)
        runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special', aimPoint: { x: updatedTarget.x, y: updatedTarget.y } }, playerSlice, worldSlice, combatSlice, nowMs + 50)
        runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: updatedTarget.x, y: updatedTarget.y } }, playerSlice, worldSlice, combatSlice, nowMs + 100)
      }
      for (let t = 0; t < 15; t += 1) {
        nowMs += 100
        runtime.tick(0.1, playerSlice, worldSlice, combatSlice, nowMs)
      }
    }

    const finalSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 100, elapsedSimSeconds: 100 }, nowMs, false)
    const remainingPack = finalSnap.enemies.filter((e) => e.id.startsWith(`${targetSpawnId}__`) && e.alive)
    expect(remainingPack).toHaveLength(0)
    expect(playerSlice.combatExp).toBeGreaterThan(0)
    expect(worldSlice.spawnKillCounts[targetSpawnId]).toBe(1)
    expect(worldSlice.defeatedSpawns[targetSpawnId]).toBeGreaterThan(nowMs)

    const telemetry = runtime.consumeTelemetryEvents()
    const defeatedEvents = telemetry.filter((ev) => ev.type === 'actor_defeated')
    expect(defeatedEvents.length).toBeGreaterThanOrEqual(1)
  })

  it('prevents restore dead soft-lock at tiny lastHpRatio and handles interact_relay', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    combatSlice.lastHpRatio = 0.0001
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const restoredSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    expect(restoredSnap.player.alive).toBe(true)
    expect(restoredSnap.player.hp).toBeGreaterThanOrEqual(1)

    const relay = STARTER_ZONE_DEF.relayStations[0]!
    // Place player within 180px of the East Bank relay station and verify unlock.
    worldSlice.position = { x: relay.position.x - 40, y: relay.position.y }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1100)
    runtime.dispatchCommand({ kind: 'interact_relay', relayId: relay.id }, playerSlice, worldSlice, combatSlice, 1150)
    expect(worldSlice.unlockedRelayStationIds).toContain(relay.id)
  })

  it('auto-combat cleanly steers around occ_central_well from safeSpawn to defeat west Son Tac without stalling', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    playerSlice.baseStats = { ...DEFAULT_FIVE_BASE_STATS, strength: 160, dexterity: 80, intelligence: 80, attunement: 80, vitality: 160 }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const initial = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const westSonTac = initial.enemies.find((e) => e.id.startsWith('spawn_thanh_phong_son_tac_west__'))!
    expect(westSonTac).toBeDefined()
    runtime.dispatchCommand({ kind: 'select_target', actorId: westSonTac.id }, playerSlice, worldSlice, combatSlice, 1000)
    runtime.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true }, playerSlice, worldSlice, combatSlice, 1000)

    // Run 60Hz ticks for 8s to simulate real Phaser WorldScene cadence.
    for (let i = 1; i <= 480; i += 1) {
      runtime.tick(1 / 60, playerSlice, worldSlice, combatSlice, 1000 + Math.round((i * 1000) / 60))
      if (playerSlice.combatExp > 0) break
    }
    expect(playerSlice.combatExp).toBeGreaterThan(0)
  })

  it('keeps the two West Son Tac patrol actors separated by >= 36px across 20s idle/patrol simulation', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    for (let i = 1; i <= 1200; i += 1) {
      const nowMs = 1000 + Math.round((i * 1000) / 60)
      runtime.tick(1 / 60, playerSlice, worldSlice, combatSlice, nowMs)
      const snap = runtime.buildDetachedSnapshot(
        playerSlice,
        worldSlice,
        combatSlice,
        { tickCount: i, elapsedSimSeconds: i / 60 },
        nowMs,
        false,
      )
      const westPair = snap.enemies.filter((e) => e.id.startsWith('spawn_thanh_phong_son_tac_west__'))
      expect(westPair).toHaveLength(2)
      const dist = Math.hypot(westPair[0]!.x - westPair[1]!.x, westPair[0]!.y - westPair[1]!.y)
      expect(dist).toBeGreaterThanOrEqual(36)
    }
  })

  it('does not spend MP or cooldown when casting non-dash [4] ultimate out of range, walking toward lockedTarget instead', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(
      playerSlice,
      worldSlice,
      combatSlice,
      { tickCount: 0, elapsedSimSeconds: 0 },
      1000,
      false,
    )
    const dummy = snap0.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(dummy).toBeDefined()
    const startDist = Math.hypot(dummy.x - snap0.player.x, dummy.y - snap0.player.y)
    expect(startDist).toBeGreaterThan(220)

    const mpBefore = snap0.player.mp
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, playerSlice, worldSlice, combatSlice, 1020)
    runtime.tick(0.25, playerSlice, worldSlice, combatSlice, 1270)

    const snapAfter = runtime.buildDetachedSnapshot(
      playerSlice,
      worldSlice,
      combatSlice,
      { tickCount: 1, elapsedSimSeconds: 0.25 },
      1270,
      false,
    )
    const ultimateSkill = snapAfter.skillSlots.find((s) => s.slotId === 'ultimate')!
    expect(snapAfter.player.mp).toBeGreaterThanOrEqual(mpBefore)
    expect(ultimateSkill.remainingCooldownSec).toBe(0)
    expect(runtime.consumeTelemetryEvents().some((ev) => ev.type === 'skill_cast')).toBe(false)
    const afterDist = Math.hypot(dummy.x - snapAfter.player.x, dummy.y - snapAfter.player.y)
    expect(afterDist).toBeLessThan(startDist)
  })

  it('select_target with engage: true walks into melee range and fires basic auto attack', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(
      playerSlice,
      worldSlice,
      combatSlice,
      { tickCount: 0, elapsedSimSeconds: 0 },
      1000,
      false,
    )
    const dummy = snap0.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    const startDist = Math.hypot(dummy.x - snap0.player.x, dummy.y - snap0.player.y)
    expect(startDist).toBeGreaterThan(200)

    runtime.dispatchCommand(
      { kind: 'select_target', actorId: dummy.id, engage: true },
      playerSlice,
      worldSlice,
      combatSlice,
      1000,
    )

    let autoCastObserved = false
    let latestDist = startDist
    for (let i = 1; i <= 180; i += 1) {
      const nowMs = 1000 + i * 50
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      const events = runtime.consumeTelemetryEvents()
      if (events.some((ev) => ev.type === 'skill_cast' && ev.slotId === 'auto')) {
        autoCastObserved = true
        const snap = runtime.buildDetachedSnapshot(
          playerSlice,
          worldSlice,
          combatSlice,
          { tickCount: i, elapsedSimSeconds: i * 0.05 },
          nowMs,
          false,
        )
        latestDist = Math.hypot(dummy.x - snap.player.x, dummy.y - snap.player.y)
        expect(snap.player.pose).toBe('attack')
        expect(snap.enemies.find((e) => e.id === dummy.id)!.hitFlashRemainingMs).toBe(0)
        for (let k = 1; k <= 8; k += 1) {
          runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs + k * 50)
        }
        const snapContact = runtime.buildDetachedSnapshot(
          playerSlice,
          worldSlice,
          combatSlice,
          { tickCount: i + 8, elapsedSimSeconds: (i + 8) * 0.05 },
          nowMs + 400,
          false,
        )
        expect(snapContact.enemies.find((e) => e.id === dummy.id)!.hitFlashRemainingMs).toBeGreaterThan(0)
        break
      }
    }

    expect(autoCastObserved).toBe(true)
    expect(latestDist).toBeLessThanOrEqual(VO_MON_SKILL_BY_SLOT.auto.engageRangePx)
  })

  it('locks slots [2]/[3]/[4] on starter Tattered Martial Page (vo_mon_basic_kit) and unlocks all 4 slots on a full kit', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const starterSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'auto')?.locked).toBe(false)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'special')?.locked).toBe(true)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'agile')?.locked).toBe(true)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.locked).toBe(true)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'special')?.isReady).toBe(false)

    // Trying to cast locked [2] special refuses without spending MP/CD and emits throttled slot_locked callout.
    const mpBefore = starterSnap.player.mp
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, playerSlice, worldSlice, combatSlice, 1010)
    const afterLockedCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1010, true)
    expect(afterLockedCast.player.mp).toBe(mpBefore)
    expect(afterLockedCast.vfxEvents.some((ev) => ev.burstKind === 'slot_locked')).toBe(true)

    // Equipping a full Combat Heart Method unlocks all 4 slots cleanly.
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    const unlockedSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.02 }, 1020, false)
    expect(unlockedSnap.skillSlots.every((s) => s.locked === false)).toBe(true)
  })

  it('closes melee gap from 3.16m (92px in Thanh Phong Thon) into ~2.08m (~60.5px) duel standoff and pushes nose-to-nose casts out', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    const dummySpawn = STARTER_ZONE_SPAWNS.find((s) => s.isImmortalDummy)!
    worldSlice.position = { x: dummySpawn.position.x - 92, y: dummySpawn.position.y }
    worldSlice.facing = 'east'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const dummy = snap0.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(Math.hypot(dummy.x - snap0.player.x, dummy.y - snap0.player.y)).toBeCloseTo(92, 0)

    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1020)

    const snapCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.02 }, 1020, false)
    const postStandoffPx = Math.hypot(dummy.x - snapCast.player.x, dummy.y - snapCast.player.y)
    expect(snapCast.player.pose).toBe('attack')
    expect(postStandoffPx).toBeLessThanOrEqual(64)
    expect(postStandoffPx).toBeGreaterThanOrEqual(57)

    for (let k = 1; k <= 8; k += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1020 + k * 50)
    }
    const snapContact = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 9, elapsedSimSeconds: 0.42 }, 1420, false)
    const dummyAfter = snapContact.enemies.find((e) => e.id === dummy.id)!
    expect(dummyAfter.hitFlashRemainingMs).toBeGreaterThan(0)
    expect(dummyAfter.activeHurtClip).toBeDefined()

    // Also verify starting nose-to-nose (36px / 1.24m) steps cleanly back to ~1.92m (>=53px) on a fresh from_stance cast.
    const runtimeClose = makeRuntime()
    const slicesClose = makeTestSlices()
    slicesClose.worldSlice.position = { x: dummySpawn.position.x - 36, y: dummySpawn.position.y }
    slicesClose.worldSlice.facing = 'east'
    runtimeClose.resetZoneRuntime(STARTER_ZONE_DEF, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2000)
    const dummyClose = runtimeClose
      .buildDetachedSnapshot(slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 2000, false)
      .enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    runtimeClose.dispatchCommand({ kind: 'select_target', actorId: dummyClose.id }, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2010)
    runtimeClose.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2020)
    const snapCloseCast = runtimeClose.buildDetachedSnapshot(slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, { tickCount: 1, elapsedSimSeconds: 0.02 }, 2020, false)
    expect(Math.hypot(dummyClose.x - snapCloseCast.player.x, dummyClose.y - snapCloseCast.player.y)).toBeGreaterThanOrEqual(53)
  })
})
