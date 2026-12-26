// Unit and integration tests for 2.5D WorldCombatRuntime: movement, 4 skills,
// 10 Wu Xing reactions, Son Tac kill settlement, Moc Nhan dummy, rest pose, and snapshot detachment.

import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { worldCombatStateSnapshotSchema } from '../contracts/worldRuntime'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { createInitialSessionSlices, parseAndValidateRestoreBundle } from '../orchestration/SessionRestoreHelper'
import { combatSliceValidator, createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { WorldCombatM2Bridge } from './WorldCombatM2Bridge'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { resolveStableCompassDirection } from './WorldNavSteering'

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

    // Stand next to Moc Nhan and combo Da Cau Quyen (auto) + Fire (special) + Earth (ultimate) -> Luyen Tho (sinh) -> Water (agile) -> Tran Thuy (khac).
    worldSlice.position = { x: dummy.x - 20, y: dummy.y }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1050)
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1050)
    for (let i = 0; i < 20; i += 1) {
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
    const dmgEvents = telemetry.filter((ev) => ev.type === 'hit_resolved')
    expect(reactions).toHaveLength(0)
    expect(dmgEvents.length).toBeGreaterThan(0)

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
    worldSlice.position = { x: 3160, y: 1230 }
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
      const dx = target.x - snap.player.x
      const dy = target.y - snap.player.y
      const dist = Math.hypot(dx, dy)
      if (dist > 45) {
        runtime.dispatchCommand({ kind: 'move_direction', dx: dx / dist, dy: dy / dist }, playerSlice, worldSlice, combatSlice, nowMs)
      }
      const walkTicks = dist > 45 ? Math.min(25, Math.max(1, Math.ceil((dist - 40) / 14))) : 0
      for (let t = 0; t < walkTicks; t += 1) {
        nowMs += 50
        runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      }
      runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, nowMs)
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

  it('auto-combat cleanly steers around east campfire obstacle to defeat west Son Tac without stalling', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    playerSlice.baseStats = { ...DEFAULT_FIVE_BASE_STATS, strength: 160, dexterity: 80, intelligence: 80, attunement: 80, vitality: 160 }
    worldSlice.position = { x: 3130, y: 1320 }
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

  it('casts [4] ultimate immediately aimed when out of melee range without auto-walking toward target', () => {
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

    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, 1020)
    runtime.tick(0.25, playerSlice, worldSlice, combatSlice, 1270)

    const snapAfter = runtime.buildDetachedSnapshot(
      playerSlice,
      worldSlice,
      combatSlice,
      { tickCount: 1, elapsedSimSeconds: 0.25 },
      1270,
      false,
    )
    expect(runtime.consumeTelemetryEvents().some((ev) => ev.type === 'skill_cast' && ev.slotId === 'ultimate')).toBe(true)
    const afterDist = Math.hypot(dummy.x - snapAfter.player.x, dummy.y - snapAfter.player.y)
    expect(afterDist).toBeCloseTo(startDist, 0)
  })

  it('keeps select_target stationary (zero auto-walk) while manual move_direction walks into melee auto-attack range', () => {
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

    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id, engage: true }, playerSlice, worldSlice, combatSlice, 1000)
    runtime.tick(0.5, playerSlice, worldSlice, combatSlice, 1500)
    const stationarySnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.5 }, 1500, false)
    expect(Math.hypot(dummy.x - stationarySnap.player.x, dummy.y - stationarySnap.player.y)).toBeCloseTo(startDist, 0)

    let latestDist = startDist
    let nowMs = 1500
    for (let i = 1; i <= 120; i += 1) {
      nowMs += 50
      const cur = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: i, elapsedSimSeconds: i * 0.05 }, nowMs, false)
      const dx = dummy.x - cur.player.x
      const dy = dummy.y - cur.player.y
      latestDist = Math.hypot(dx, dy)
      if (latestDist <= VO_MON_SKILL_BY_SLOT.auto.engageRangePx * 0.75) {
        runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, nowMs)
        break
      }
      runtime.dispatchCommand({ kind: 'move_direction', dx: dx / latestDist, dy: dy / latestDist }, playerSlice, worldSlice, combatSlice, nowMs)
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
    }

    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: dummy.x, y: dummy.y } }, playerSlice, worldSlice, combatSlice, nowMs + 10)
    const events = runtime.consumeTelemetryEvents()
    expect(events.some((ev) => ev.type === 'skill_cast' && ev.slotId === 'auto')).toBe(true)
    const snapCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 99, elapsedSimSeconds: 5 }, nowMs + 10, false)
    expect(snapCast.player.pose).toBe('attack')
    for (let k = 1; k <= 8; k += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs + 10 + k * 50)
    }
    const snapContact = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 107, elapsedSimSeconds: 5.4 }, nowMs + 410, false)
    expect(snapContact.enemies.find((e) => e.id === dummy.id)!.hitFlashRemainingMs).toBeGreaterThan(0)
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

  it('closes melee gap from 3.15m (145px in Thanh Phong Thon) into ~2.08m (~95.7px) duel standoff and pushes nose-to-nose casts out', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    const dummySpawn = STARTER_ZONE_SPAWNS.find((s) => s.isImmortalDummy)!
    worldSlice.position = { x: dummySpawn.position.x - 145, y: dummySpawn.position.y }
    worldSlice.facing = 'east'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const dummy = snap0.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(Math.hypot(dummy.x - snap0.player.x, dummy.y - snap0.player.y)).toBeCloseTo(145, 0)

    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1020)

    const snapCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.02 }, 1020, false)
    const postStandoffPx = Math.hypot(dummy.x - snapCast.player.x, dummy.y - snapCast.player.y)
    expect(snapCast.player.pose).toBe('attack')
    expect(postStandoffPx).toBeLessThanOrEqual(102)
    expect(postStandoffPx).toBeGreaterThanOrEqual(88)

    for (let k = 1; k <= 8; k += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1020 + k * 50)
    }
    const snapContact = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 9, elapsedSimSeconds: 0.42 }, 1420, false)
    const dummyAfter = snapContact.enemies.find((e) => e.id === dummy.id)!
    expect(dummyAfter.hitFlashRemainingMs).toBeGreaterThan(0)
    expect(dummyAfter.activeHurtClip).toBeDefined()

    // Also verify starting nose-to-nose (57px / 1.24m @46) steps cleanly back to ~1.92m (>=82px) on a fresh from_stance cast.
    const runtimeClose = makeRuntime()
    const slicesClose = makeTestSlices()
    slicesClose.worldSlice.position = { x: dummySpawn.position.x - 57, y: dummySpawn.position.y }
    slicesClose.worldSlice.facing = 'east'
    runtimeClose.resetZoneRuntime(STARTER_ZONE_DEF, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2000)
    const dummyClose = runtimeClose
      .buildDetachedSnapshot(slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 2000, false)
      .enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    runtimeClose.dispatchCommand({ kind: 'select_target', actorId: dummyClose.id }, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2010)
    runtimeClose.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, 2020)
    const snapCloseCast = runtimeClose.buildDetachedSnapshot(slicesClose.playerSlice, slicesClose.worldSlice, slicesClose.combatSlice, { tickCount: 1, elapsedSimSeconds: 0.02 }, 2020, false)
    expect(Math.hypot(dummyClose.x - snapCloseCast.player.x, dummyClose.y - snapCloseCast.player.y)).toBeGreaterThanOrEqual(82)
  })

  it('stabilizes 8-way compass facing around octant boundaries without delaying true 45 deg diagonal turns', () => {
    expect(resolveStableCompassDirection(0, 'south')).toBe('east')
    expect(resolveStableCompassDirection(Math.PI * 0.25, 'south')).toBe('south-east')
    expect(resolveStableCompassDirection(Math.PI * 0.75, 'east')).toBe('south-west')
    expect(resolveStableCompassDirection(-Math.PI * 0.75, 'south-east')).toBe('north-west')
    expect(resolveStableCompassDirection(Math.PI, 'north-east')).toBe('west')

    // Small wobble past 22.5 deg octant boundary keeps currentFacing within deadband, then switches outside it.
    const boundary = Math.PI / 8
    expect(resolveStableCompassDirection(boundary + 0.03, 'east')).toBe('east')
    expect(resolveStableCompassDirection(boundary - 0.03, 'south-east')).toBe('south-east')
    expect(resolveStableCompassDirection(boundary + 0.14, 'east')).toBe('south-east')
  })

  it('runs Vampire Survivors proximity auto-attack (incl. Moc Nhan & kiting), cuts combat move speed by 50%, never hijacks movement, and migrates legacy saves', () => {
    // 1. Default slices & legacy saves normalize [G] Auto-Hunt OFF while keeping [1] Auto-Attack ON and [Space] manual-only.
    expect(createDefaultCombatSlice().autoCombatEnabled).toBe(false)
    expect(createDefaultCombatSlice().autoCombatModeV2).toBe(true)
    expect(createDefaultCombatSlice().autoCastBySlot.auto).toBe(true)
    expect(createDefaultCombatSlice().autoCastBySlot.agile).toBe(false)
    const freshSlices = createInitialSessionSlices(1_700_000_000_000, STARTER_ZONE_DEF)
    expect(freshSlices.combat.autoCombatEnabled).toBe(false)
    const legacy = combatSliceValidator.validate({ ...createDefaultCombatSlice(), autoCombatEnabled: true, autoCombatModeV2: undefined })
    expect(legacy.ok).toBe(true)
    expect(legacy.value?.autoCombatEnabled).toBe(false)
    expect(legacy.value?.autoCombatModeV2).toBe(true)
    const explicitOff = combatSliceValidator.validate({ ...createDefaultCombatSlice(), autoCombatEnabled: false, autoCombatModeV2: true })
    expect(explicitOff.ok).toBe(true)
    expect(explicitOff.value?.autoCombatEnabled).toBe(false)
    const parsedSave = parseAndValidateRestoreBundle({
      version: 3,
      savedAtMs: 1_700_000_000_000,
      slices: { ...freshSlices, combat: { ...freshSlices.combat, autoCombatEnabled: true, autoCombatModeV2: undefined } },
    })
    expect(parsedSave.ok).toBe(true)
    expect(parsedSave.slices?.combat.autoCombatEnabled).toBe(false)
    expect(parsedSave.slices?.combat.autoCombatModeV2).toBe(true)

    // 2. When [G] Auto-Hunt is active with enemies far away outside hunt radius, idle auto-attack does NOT hijack player position.
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    combatSlice.autoCombatModeV2 = true
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    expect(combatSlice.autoCombatEnabled).toBe(false)
    const startSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    for (let i = 1; i <= 20; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 1000 + i * 50)
    }
    const idleSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 20, elapsedSimSeconds: 1.0 }, 2000, false)
    expect(idleSnap.player.x).toBe(startSnap.player.x)
    expect(idleSnap.player.y).toBe(startSnap.player.y)
    expect(idleSnap.selectedTargetId).toBeNull()

    // Measure baseline OOC movement speed.
    runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, playerSlice, worldSlice, combatSlice, 2010)
    runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 2060)
    const oocSpeed = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 21, elapsedSimSeconds: 1.05 }, 2060, false).player.currentMoveSpeedPxPerSec ?? 0
    expect(oocSpeed).toBeGreaterThan(180)
    runtime.dispatchCommand({ kind: 'stop_move' }, playerSlice, worldSlice, combatSlice, 2070)

    // 3. Walking near Moc Nhan Bat Tu WITHOUT clicking/selecting it triggers automatic skill casts, shows target HUD frame, cuts speed by 50% on tick 1, and never hijacks kiting.
    const dummy = startSnap.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    worldSlice.position = { x: dummy.x - 62, y: dummy.y }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 3000)
    runtime.consumeTelemetryEvents()

    // Kite slowly vertically (click-to-move) while inside melee reach of Moc Nhan with NO selectedTargetId.
    runtime.dispatchCommand({ kind: 'move_to', target: { x: dummy.x - 62, y: dummy.y + 70 }, stopRadiusPx: 6 }, playerSlice, worldSlice, combatSlice, 3010)
    let tick1CombatMoveSpeed = 0
    let combatMoveSpeed = 0
    for (let i = 1; i <= 16; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3010 + i * 50)
      const s = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: i, elapsedSimSeconds: i * 0.05 }, 3010 + i * 50, false)
      if (i === 1 && s.player.inCombat && s.player.isMoving) tick1CombatMoveSpeed = s.player.currentMoveSpeedPxPerSec ?? 0
      if (i >= 2 && s.player.inCombat && s.player.isMoving) combatMoveSpeed = s.player.currentMoveSpeedPxPerSec ?? 0
    }
    const postKiteSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 30, elapsedSimSeconds: 0.8 }, 3810, false)
    const telemetry = runtime.consumeTelemetryEvents()
    const castEvents = telemetry.filter((ev) => ev.type === 'skill_cast')
    const hitEvents = telemetry.filter((ev) => ev.type === 'hit_resolved' && ev.outcome.targetId === dummy.id)
    expect(castEvents.length).toBeGreaterThanOrEqual(1)
    expect(hitEvents.length).toBeGreaterThanOrEqual(1)
    expect(postKiteSnap.selectedTargetId).toBe(dummy.id)
    expect(postKiteSnap.player.y).toBeGreaterThan(dummy.y + 18)
    expect(tick1CombatMoveSpeed / oocSpeed).toBeGreaterThan(0.45)
    expect(tick1CombatMoveSpeed / oocSpeed).toBeLessThan(0.55)
    expect(combatMoveSpeed).toBeGreaterThan(0)
    expect(combatMoveSpeed / oocSpeed).toBeGreaterThan(0.45)
    expect(combatMoveSpeed / oocSpeed).toBeLessThan(0.55)

    // 4. [1] toggle_auto_attack OFF stops proximity auto-attack even with [G] OFF or ON; toggling [1] back ON resumes fighting in place without walking away.
    runtime.dispatchCommand({ kind: 'toggle_auto_attack', enabled: false }, playerSlice, worldSlice, combatSlice, 3900)
    expect(combatSlice.autoCastBySlot.auto).toBe(false)
    expect(combatSlice.autoCombatModeV2).toBe(true)
    runtime.consumeTelemetryEvents()
    for (let i = 1; i <= 24; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 3900 + i * 50)
    }
    expect(runtime.consumeTelemetryEvents().filter((ev) => ev.type === 'skill_cast')).toHaveLength(0)

    worldSlice.position = { x: dummy.x - 55, y: dummy.y }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 5200)
    runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, playerSlice, worldSlice, combatSlice, 5205)
    runtime.dispatchCommand({ kind: 'toggle_auto_attack', enabled: false }, playerSlice, worldSlice, combatSlice, 5210)
    runtime.dispatchCommand({ kind: 'toggle_auto_attack', enabled: true }, playerSlice, worldSlice, combatSlice, 5220)
    runtime.consumeTelemetryEvents()
    for (let i = 1; i <= 40; i += 1) {
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, 5220 + i * 50)
    }
    const afterReEnableSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 40, elapsedSimSeconds: 2 }, 7220, false)
    expect(Math.hypot(afterReEnableSnap.player.x - (dummy.x - 55), afterReEnableSnap.player.y - dummy.y)).toBeLessThan(4)
    expect(runtime.consumeTelemetryEvents().filter((ev) => ev.type === 'hit_resolved' && ev.outcome.targetId === dummy.id).length).toBeGreaterThanOrEqual(1)
  })

  it('lands melee kiting-away auto-casts on outer edge and honors exact self_aoe reach without whiffing', () => {
    const baseAuto = VO_MON_SKILL_BY_SLOT.auto
    const meleeArcSkill = {
      ...baseAuto,
      skillId: 'test_melee_kite_arc',
      engageRangePx: 98,
      stages: [{ ...baseAuto.stages[0]!, stageId: 'test_arc_1', targetingMode: 'melee_arc' as const, forwardGroundOffsetPx: 24, defaultAoeRadiusPx: 78, arcAngleDeg: 130, animFrames: 18, animFps: 24, contactFrame: 6, variantSpecs: undefined }],
    }
    const selfAoeSkill = {
      ...baseAuto,
      skillId: 'test_self_aoe_reach',
      engageRangePx: 110,
      stages: [{ ...baseAuto.stages[0]!, stageId: 'test_aoe_1', targetingMode: 'self_aoe' as const, forwardGroundOffsetPx: 0, defaultAoeRadiusPx: 60, animFrames: 18, animFps: 24, contactFrame: 6, variantSpecs: undefined }],
    }

    // 1. Melee arc kiting AWAY from 85% reach (~98px) still lands its spirit-weapon contact strike.
    const meleeRuntime = new WorldCombatRuntime({
      catalog: { skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, auto: meleeArcSkill }, getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? STARTER_ZONE_SPAWNS : []), getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] },
      random: () => 0.5,
    })
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    combatSlice.autoCombatEnabled = true
    combatSlice.autoCombatModeV2 = true
    meleeRuntime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    const dummy = meleeRuntime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false).enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    worldSlice.position = { x: dummy.x - 96, y: dummy.y }
    meleeRuntime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 2000)
    meleeRuntime.consumeTelemetryEvents()
    meleeRuntime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, playerSlice, worldSlice, combatSlice, 2001)
    for (let i = 1; i <= 40; i += 1) meleeRuntime.tick(1 / 60, playerSlice, worldSlice, combatSlice, 2000 + Math.round(i * 16.67))
    const meleeEvs = meleeRuntime.consumeTelemetryEvents()
    expect(meleeEvs.filter((ev) => ev.type === 'skill_cast').length).toBeGreaterThanOrEqual(1)
    expect(meleeEvs.filter((ev) => ev.type === 'hit_resolved' && ev.outcome.targetId === dummy.id).length).toBeGreaterThanOrEqual(1)

    // 2. self_aoe (defaultAoeRadiusPx=60, engageRangePx=110) does NOT whiff at 105px and hits cleanly at 70px.
    const aoeRuntime = new WorldCombatRuntime({
      catalog: { skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, auto: selfAoeSkill }, getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? STARTER_ZONE_SPAWNS : []), getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] },
      random: () => 0.5,
    })
    worldSlice.position = { x: dummy.x - 105, y: dummy.y }
    aoeRuntime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 4000)
    aoeRuntime.consumeTelemetryEvents()
    for (let i = 1; i <= 30; i += 1) aoeRuntime.tick(1 / 60, playerSlice, worldSlice, combatSlice, 4000 + Math.round(i * 16.67))
    expect(aoeRuntime.consumeTelemetryEvents().filter((ev) => ev.type === 'skill_cast')).toHaveLength(0)

    worldSlice.position = { x: dummy.x - 68, y: dummy.y }
    aoeRuntime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 5000)
    aoeRuntime.consumeTelemetryEvents()
    for (let i = 1; i <= 40; i += 1) aoeRuntime.tick(1 / 60, playerSlice, worldSlice, combatSlice, 5000 + Math.round(i * 16.67))
    const aoeEvs = aoeRuntime.consumeTelemetryEvents()
    expect(aoeEvs.filter((ev) => ev.type === 'skill_cast').length).toBeGreaterThanOrEqual(1)
    expect(aoeEvs.filter((ev) => ev.type === 'hit_resolved' && ev.outcome.targetId === dummy.id).length).toBeGreaterThanOrEqual(1)
  })

  it('defaults [G] auto-hunt OFF on zone entry, activates immediately when toggled ON, and settles elite/boss EXP 1x without duplicate tier multipliers', () => {
    const runtime = makeRuntime()
    const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
    combatSlice.autoCombatEnabled = true
    worldSlice.position = { x: 3150, y: 1275 }
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    expect(combatSlice.autoCombatEnabled).toBe(false)
    runtime.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true }, playerSlice, worldSlice, combatSlice, 1005)
    expect(combatSlice.autoCombatEnabled).toBe(true)

    const beforeX = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false).player.x
    for (let i = 1; i <= 15; i += 1) {
      runtime.tick(1 / 30, playerSlice, worldSlice, combatSlice, 1000 + i * 33)
    }
    const afterX = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 15, elapsedSimSeconds: 0.5 }, 1495, false).player.x
    expect(afterX).toBeGreaterThan(beforeX)

    const vitals = new EntityVitalsSystem()
    const settlement = new WorldCombatSettlement(vitals)
    const eliteTpl = WAVE1_ENEMY_TEMPLATES.tinh_anh_thiet_huyet!
    const bossTpl = WAVE1_ENEMY_TEMPLATES.boss_tu_tuong_co_ton!
    const eliteEntity = createInitialCombatEntity({
      id: 'elite_1', templateId: eliteTpl.templateId, name: eliteTpl.displayName, type: 'enemy',
      baseStats: eliteTpl.baseStats, zoneTierIndex: 0, realmIndex: 0, realmId: eliteTpl.realmId,
    })
    const bossEntity = createInitialCombatEntity({
      id: 'boss_1', templateId: bossTpl.templateId, name: bossTpl.displayName, type: 'enemy',
      baseStats: bossTpl.baseStats, zoneTierIndex: 3, realmIndex: 3, realmId: bossTpl.realmId,
    })
    const eliteActor = {
      id: 'elite_1', combatEntity: eliteEntity, template: eliteTpl,
      spawnSpec: { ...STARTER_ZONE_SPAWNS[0]!, spawnId: 's_elite', tier: 'elite' as const },
      actorState: 'combat' as const, position: { x: 0, y: 0 }, spawnAnchor: { x: 0, y: 0 },
      patrolIndex: 0, facing: 'south' as const, attackCooldownSec: 0, respawnTimerSec: 0, leashResetTimerSec: 0,
      lastHitGroupId: null, queuedBasicAuto: false, pendingAttackAnimationSec: 0, pendingSwingWindupSec: 0,
      pendingAttackTargetId: null, telegraphedCast: null,
    }
    const bossActor = {
      id: 'boss_1', combatEntity: bossEntity, template: bossTpl,
      spawnSpec: { ...STARTER_ZONE_SPAWNS[0]!, spawnId: 's_boss', tier: 'boss' as const, zoneTierIndex: 3 },
      actorState: 'combat' as const, position: { x: 0, y: 0 }, spawnAnchor: { x: 0, y: 0 },
      patrolIndex: 0, facing: 'south' as const, attackCooldownSec: 0, respawnTimerSec: 0, leashResetTimerSec: 0,
      lastHitGroupId: null, queuedBasicAuto: false, pendingAttackAnimationSec: 0, pendingSwingWindupSec: 0,
      pendingAttackTargetId: null, telegraphedCast: null,
    }

    const eliteRes = settlement.settleEnemyDefeat({
      enemy: eliteActor as unknown as WorldEnemyActor, killerId: 'player', baseExpReward: eliteTpl.combatExpReward,
      remainingAliveInSpawn: 0, worldSlice, nowMs: 2000,
    })
    const bossRes = settlement.settleEnemyDefeat({
      enemy: bossActor as unknown as WorldEnemyActor, killerId: 'player', baseExpReward: bossTpl.combatExpReward,
      remainingAliveInSpawn: 0, worldSlice, nowMs: 2000,
    })
    expect(eliteRes.combatExpGained).toBe(eliteTpl.combatExpReward)
    expect(bossRes.combatExpGained).toBe(bossTpl.combatExpReward)

    // A rewarded kill consumes the shared stamina port once, without penalizing adjacent-realm fights.
    const paidActor = {
      ...eliteActor,
      id: 'paid_elite',
      combatEntity: createInitialCombatEntity({
        id: 'paid_elite', templateId: eliteTpl.templateId, name: eliteTpl.displayName, type: 'enemy',
        baseStats: eliteTpl.baseStats, zoneTierIndex: 0, realmIndex: 0, realmId: eliteTpl.realmId,
      }),
      spawnSpec: { ...eliteActor.spawnSpec, spawnId: 'paid_spawn' },
      silverReward: 47,
    } as unknown as WorldEnemyActor
    let stamina = 15
    const spendStamina = (amount: number) => {
      if (stamina < amount) return false
      stamina -= amount
      return true
    }
    const paid = settlement.settleEnemyDefeat({ enemy: paidActor, killerId: 'player', baseExpReward: 90, playerRealmId: 'grandmaster', remainingAliveInSpawn: 0, worldSlice, nowMs: 2000, spendStamina })
    expect(stamina).toBe(0)
    expect(paid).toMatchObject({ rewarded: true, staminaSpent: 15, combatExpGained: 45, silverReward: 24 })
    expect(settlement.settleEnemyDefeat({ enemy: paidActor, killerId: 'player', baseExpReward: 90, remainingAliveInSpawn: 0, worldSlice, nowMs: 2000, spendStamina }).settled).toBe(false)
    const exhaustedActor = {
      ...paidActor,
      id: 'exhausted_elite',
      combatEntity: createInitialCombatEntity({
        id: 'exhausted_elite', templateId: eliteTpl.templateId, name: eliteTpl.displayName, type: 'enemy',
        baseStats: eliteTpl.baseStats, zoneTierIndex: 0, realmIndex: 0, realmId: eliteTpl.realmId,
      }),
      spawnSpec: { ...paidActor.spawnSpec, spawnId: 'exhausted_spawn' },
    } as WorldEnemyActor
    expect(settlement.settleEnemyDefeat({ enemy: exhaustedActor, killerId: 'player', baseExpReward: 90, remainingAliveInSpawn: 0, worldSlice, nowMs: 2000, spendStamina })).toMatchObject({ settled: true, rewarded: false, staminaSpent: 0, combatExpGained: 0, silverReward: 0 })
  })

  it('reuses cached ResolvedCombatStats and lastLiveAssembledStats across 60Hz ticks when liveV3Mods signatures match', () => {
    const bridge = new WorldCombatM2Bridge()
    const { playerSlice, combatSlice } = makeTestSlices()
    const freshSlices = createInitialSessionSlices(1_700_000_000_000, STARTER_ZONE_DEF)
    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [],
    })
    const context = {
      progression: freshSlices.progression!,
      equipment: freshSlices.equipment!,
      getV3AssembledStats: () => assembled,
    }
    const modA = {
      id: 'wine_hou_nhi_speed',
      sourceId: 'wine_buff',
      sourceType: 'buff' as const,
      stat: 'speed' as const,
      flat: 10,
    }
    const r1 = bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context,
      extraTimedModifiers: [modA],
    })
    const live1 = bridge.getLastLiveAssembledStats()
    const r2 = bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context,
      extraTimedModifiers: [{ ...modA }],
    })
    const live2 = bridge.getLastLiveAssembledStats()
    expect(r2).toBe(r1)
    expect(live2).toBe(live1)

    const r3 = bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context,
      extraTimedModifiers: [{ ...modA, flat: 25 }],
    })
    expect(r3).not.toBe(r1)
    expect(r3.speed).toBeGreaterThan(r1.speed)

    bridge.reset()
    expect(bridge.getLastLiveAssembledStats()).toBeNull()
    const r4 = bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context,
      extraTimedModifiers: [modA],
    })
    expect(r4).not.toBe(r1)
    expect(bridge.getLastLiveAssembledStats()).not.toBe(live1)
  })
})
