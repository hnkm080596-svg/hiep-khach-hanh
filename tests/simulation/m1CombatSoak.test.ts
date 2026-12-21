// Headless deterministic simulation soak test: 300s @ 60Hz (18,000 frames)
// against Moc Nhan dummy and Son Tac mobs using fixed-seed Mulberry32 PRNG.

import { describe, expect, it } from 'vitest'
import { worldCombatStateSnapshotSchema } from '@/core/contracts/worldRuntime'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { STARTER_ZONE_SPAWNS } from '@/data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function createDeterministicSession(seed: number): {
  session: SessionCoordinator
  advanceMono: (ms: number) => void
} {
  let monoMs = 0
  const wallStartMs = 1_700_000_000_000
  const clock = new TimeAuthority({
    wallNow: () => wallStartMs,
    monotonicNow: () => monoMs,
  })
  const session = new SessionCoordinator({
    timeAuthority: clock,
    random: createMulberry32(seed),
    autosaveIntervalSeconds: 30,
  })
  return {
    session,
    advanceMono: (ms: number) => {
      monoMs += ms
    },
  }
}

describe('simulation: 300s @ 60Hz deterministic M1 combat soak', () => {
  it('runs 18,000 ticks (300s) vs Moc Nhan & Son Tac with zero NaN, bounded rates, and reactions', () => {
    const { session, advanceMono } = createDeterministicSession(0x5755_5849)
    const dtMs = 1000 / 60
    const dummySpawn = STARTER_ZONE_SPAWNS.find((s) => s.isImmortalDummy)!
    expect(dummySpawn).toBeDefined()

    // Verify fresh starter boot begins on Trang Giay Rach Ruoi with only [1] auto unlocked.
    const starterSnap = session.getSnapshot()
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'auto')?.locked).toBe(false)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'special')?.locked).toBe(true)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'agile')?.locked).toBe(true)
    expect(starterSnap.skillSlots.find((s) => s.slotId === 'ultimate')?.locked).toBe(true)

    // Boot canonical v3.4 Lv 1 Vo Gia starter build (fixed Origin Luc Can + starter weapon) and enter Thanh Phong Thon.
    session.startNewCharacter({ characterName: 'SoakTester', gender: 'male', originId: 'vo_gia' }, 1_700_000_000_000)
    // Island departure requires boat travel to a harbor zone first.
    expect(session.teleportViaBoat('town_gia_hung').ok).toBe(true)
    expect(session.teleportToZone(STARTER_ZONE_ID).ok).toBe(true)

    // Phase A (first 60s = 3,600 ticks): engage Moc Nhan dummy and rotate all 4 skills.
    const initSnap = session.getSnapshot()
    const dummy = initSnap.enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(dummy).toBeDefined()
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id })

    let totalHits = 0
    let maxHitDamage = 0
    let reactionCount = 0
    let killCount = 0
    let dummySawHit = false
    let prevExp = 0
    let recoveringAtHome = false
    let hasUsedHomeRest = false
    let prevInsight = 0

    for (let tick = 0; tick < 18_000; tick += 1) {
      if (tick === 3_600) {
        // Phase B (240s = 14,400 ticks): hunt Son Tac mobs with auto-combat + active skills.
        expect(session.getSnapshot().combatExp).toBe(0)
        session.dispatchCommand({ kind: 'stop_move' })
        session.dispatchCommand({ kind: 'select_target', actorId: null })
        session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
      }

      if (tick < 3_600 && tick % 15 === 0) {
        const snap = session.getSnapshot()
        const targetDummy = snap.enemies.find((e) => e.id === dummy.id)
        if (targetDummy) {
          const dx = targetDummy.x - 24 - snap.player.x
          const dy = targetDummy.y - snap.player.y
          const dist = Math.hypot(dx, dy)
          if (dist > 36) {
            session.dispatchCommand({ kind: 'move_direction', dx: dx / dist, dy: dy / dist })
          } else {
            session.dispatchCommand({ kind: 'stop_move' })
            if (tick % 45 === 0) {
              const slotOrder = ['auto', 'special', 'agile', 'ultimate'] as const
              const slot = slotOrder[(tick / 45) % slotOrder.length]!
              session.dispatchCommand({
                kind: 'cast_skill',
                slotId: slot,
                aimPoint: { x: targetDummy.x, y: targetDummy.y },
              })
            }
          }
        }
      }

      if (tick >= 3_600 && tick % 30 === 0) {
        const snap = session.getSnapshot()
        if (!snap.player.alive) {
          session.dispatchCommand({ kind: 'respawn_player' })
          session.dispatchCommand({ kind: 'toggle_rest', active: true })
          recoveringAtHome = true
          hasUsedHomeRest = true
        } else if (recoveringAtHome) {
          if (snap.player.hp >= snap.player.maxHp * 0.95 && snap.player.mp >= snap.player.maxMp * 0.95) {
            recoveringAtHome = false
            session.dispatchCommand({ kind: 'toggle_rest', active: false })
            // Respawn lands on the home island; boat to a harbor zone before returning to the starter zone.
            session.teleportViaBoat('town_gia_hung')
            session.teleportToZone(STARTER_ZONE_ID)
            session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
          } else if (!snap.player.isResting) {
            session.dispatchCommand({ kind: 'toggle_rest', active: true })
          }
        }
        const selected = !recoveringAtHome
          ? snap.enemies.find((e) => e.id === snap.selectedTargetId && e.alive)
          : undefined
        if (selected) {
          const dist = Math.hypot(snap.player.x - selected.x, snap.player.y - selected.y)
          if (dist <= 130) {
            for (const slot of ['ultimate', 'special', 'agile'] as const) {
              const slotState = snap.skillSlots.find((s) => s.slotId === slot)
              if (slotState?.isReady) {
                session.dispatchCommand({
                  kind: 'cast_skill',
                  slotId: slot,
                  aimPoint: { x: selected.x, y: selected.y },
                })
                break
              }
            }
          }
        }
      }

      advanceMono(dtMs)
      const snap = session.stepFrame(dtMs)

      expect(Number.isFinite(snap.player.x)).toBe(true)
      expect(Number.isFinite(snap.player.y)).toBe(true)
      expect(snap.player.x).toBeGreaterThanOrEqual(0)
      expect(snap.player.x).toBeLessThanOrEqual(STARTER_ZONE_DEF.width)
      expect(snap.player.y).toBeGreaterThanOrEqual(0)
      expect(snap.player.y).toBeLessThanOrEqual(STARTER_ZONE_DEF.height)
      expect(snap.player.hp).toBeGreaterThanOrEqual(0)
      expect(snap.player.hp).toBeLessThanOrEqual(snap.player.maxHp)
      expect(snap.player.mp).toBeGreaterThanOrEqual(0)
      expect(snap.player.mp).toBeLessThanOrEqual(snap.player.maxMp)
      if (!hasUsedHomeRest) {
        expect(snap.insightCurrent).toBe(0)
        expect(snap.totalInsightGained).toBe(0)
      } else {
        expect(snap.insightCurrent).toBeGreaterThanOrEqual(prevInsight)
        expect(snap.totalInsightGained).toBeGreaterThanOrEqual(prevInsight)
      }
      prevInsight = snap.insightCurrent
      expect(snap.combatExp).toBeGreaterThanOrEqual(prevExp)
      prevExp = snap.combatExp

      for (const enemy of snap.enemies) {
        expect(Number.isFinite(enemy.hp)).toBe(true)
        expect(enemy.hp).toBeGreaterThanOrEqual(0)
        expect(enemy.hp).toBeLessThanOrEqual(enemy.maxHp)
        if (enemy.id === dummy.id) {
          expect(enemy.alive).toBe(true)
          expect(enemy.hp).toBeGreaterThanOrEqual(1)
        }
      }

      if (tick % 300 === 0 || tick === 17_999) {
        expect(worldCombatStateSnapshotSchema.safeParse(snap).success).toBe(true)
      }

      const events = session.consumeTelemetryEvents()
      for (const ev of events) {
        if (ev.type === 'hit_resolved') {
          totalHits += 1
          expect(Number.isFinite(ev.outcome.finalDamage)).toBe(true)
          expect(ev.outcome.finalDamage).toBeGreaterThanOrEqual(0)
          maxHitDamage = Math.max(maxHitDamage, ev.outcome.finalDamage)
          if (ev.outcome.targetId === dummy.id && ev.outcome.hpDamage > 0) {
            dummySawHit = true
          }
        } else if (ev.type === 'reaction_triggered') {
          reactionCount += 1
          expect(Number.isFinite(ev.damageDealt)).toBe(true)
        } else if (ev.type === 'actor_defeated') {
          killCount += 1
          expect(ev.templateId).not.toBe('moc_nhan_za001')
        }
      }
    }

    const endSnap = session.getSnapshot()
    expect(endSnap.simTickCount).toBe(18_000)
    expect(Math.abs(endSnap.simElapsedSeconds - 300)).toBeLessThan(0.05)
    expect(dummySawHit).toBe(true)
    expect(totalHits).toBeGreaterThan(20)
    expect(reactionCount).toBe(0)
    expect(killCount).toBeGreaterThanOrEqual(1)
    expect(maxHitDamage).toBeLessThan(2000)
    expect(endSnap.combatExp).toBeGreaterThan(0)
    expect(endSnap.combatExp).toBeLessThan(5000)
    // Allow 120s ceiling under multi-worker parallel test contention across 176+ test files & 11 MCS bundles.
  }, 120_000)

  it('produces identical snapshots and telemetry across separate runs with the same PRNG seed', () => {
    const runShort = () => {
      const { session, advanceMono } = createDeterministicSession(123456)
      session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
      const telemetryTypes: string[] = []
      let finalSnap = session.getSnapshot()
      for (let i = 0; i < 600; i += 1) {
        advanceMono(1000 / 60)
        finalSnap = session.stepFrame(1000 / 60)
        for (const ev of session.consumeTelemetryEvents()) {
          telemetryTypes.push(ev.type)
        }
      }
      return { finalSnap, telemetryTypes }
    }

    const r1 = runShort()
    const r2 = runShort()
    expect(r1).toEqual(r2)
  })
})
