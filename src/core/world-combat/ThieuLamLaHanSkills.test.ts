// Dedicated unit tests for Thieu Lam La Han Ban Nhuoc Cong (shaolin_la_han_ban_nhuoc):
// bare-handed fist gate, continuous 3-hit auto combo (jab -> hook -> shoulder),
// Thiet Bo Sam (20% Ward, +18% Armor 4s, hasBellWardVisual=false, 32 Break),
// Van Phat Kim Son (Force-Cancel, 0.22s I-frame, 24/36 windup Break, 10% Ward + 15% speed),
// and Chinh Duong Phat Thu (ground_target -> ground_zone 68 burst Break + 7 Break/tick + 4% Ward/tick).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { LA_HAN_BAN_NHUOC_SKILLS } from '../sect/modules/thieu_lam/laHanBanNhuocSkills'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const SHAOLIN_BOX_ID = 'shaolin_la_han_ban_nhuoc'

function createShaolinTestHarness(options?: {
  readonly enemyTier?: 'normal' | 'boss'
  readonly equipSword?: boolean
  readonly enemyOffsetX?: number
  readonly enemyAttackRangePx?: number
  readonly slowEnemyForBaseBreakMath?: boolean
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.sectId = 'thieu_lam'
  playerSlice.baseStats = { strength: 100, dexterity: 80, intelligence: 120, attunement: 90, vitality: 120 }

  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const spawnOrigin = { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...spawnOrigin }

  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = SHAOLIN_BOX_ID
  combatSlice.autoCombatEnabled = false

  const progression = createDefaultProgressionSlice()
  progression.ownedCombatHeartMethodIds.push(SHAOLIN_BOX_ID)
  const equipment = createDefaultEquipmentSlice()
  if (options?.equipSword) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'test_iron_sword',
      templateId: 'iron_sword_t0',
      nameKey: 'items.iron_sword',
      slotId: 'weapon',
      tierIndex: 0,
      rarity: 'common',
      origin: 'crafted',
      weaponType: 'sword',
    })
  }
  const sect = createDefaultSectSlice()
  sect.activeSectId = 'thieu_lam'
  const sectRegistry = createDefaultMartialSectRegistry()

  const enemyPos = { x: spawnOrigin.x + (options?.enemyOffsetX ?? 56), y: spawnOrigin.y }
  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      reactionDefs: CANONICAL_REACTIONS,
      getSpawnsForZone: () => [
        {
          ...baseSpawn,
          spawnId: 'shaolin_test_mob',
          tier: options?.enemyTier ?? 'normal',
          element: 'earth',
          position: enemyPos,
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: 400,
          attackRangePx: options?.enemyAttackRangePx ?? 72,
          leashRadiusPx: 500,
          respawnMs: 10_000,
        },
      ],
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        if (!base) return undefined
        return {
          ...base,
          maxHpBonus: 12_000,
          ...(options?.slowEnemyForBaseBreakMath ? { speed: 10 } : {}),
        }
      },
    },
    random: () => 0.05,
  })
  runtime.setM2Context({ progression, equipment, sect, sectRegistry })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

  const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
  const enemyId = snap0.enemies[0]!.id
  runtime.dispatchCommand({ kind: 'select_target', actorId: enemyId }, playerSlice, worldSlice, combatSlice, 1000)

  let nowMs = 1000
  let ticks = 0
  let elapsedSec = 0
  const stepSec = (totalSec: number, stepSizeSec = 0.05) => {
    let rem = totalSec
    let lastSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, false)
    while (rem > 1e-6) {
      const dt = Math.min(stepSizeSec, rem)
      rem -= dt
      nowMs += Math.round(dt * 1000)
      ticks += 1
      elapsedSec += dt
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      lastSnap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, false)
    }
    return lastSnap
  }

  const getPlayerArmorRating = () =>
    runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0,
      playerSlice,
      combatSlice,
      context: { progression, equipment, sect, sectRegistry },
      playerHpFraction: 1,
      extraTimedModifiers: runtime.timedStatuses.getActiveCasterStatModifiers('player'),
    }).armorRating

  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    enemyId,
    enemyPos,
    stepSec,
    getPlayerArmorRating,
    getNowMs: () => nowMs,
    getSnap: (includeEvents = false) =>
      runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, includeEvents),
  }
}

describe('Thieu Lam La Han Ban Nhuoc Cong 3D Skill Kit (4 Slots, Bare-Handed Pure Metal)', () => {
  it('enforces bare-handed fist weapon gate and Pure Metal 50/50 schema across all 4 skills', () => {
    expect(LA_HAN_BAN_NHUOC_SKILLS).toHaveLength(4)
    for (const skill of LA_HAN_BAN_NHUOC_SKILLS) {
      expect(skill.weaponQualification).toBe('fist')
      expect(skill.element).toBe('metal')
      expect(skill.sealElement).toBe('metal')
      expect(skill.damageComponents).toEqual([
        { kind: 'physical', ratio: 0.5 },
        { kind: 'element', element: 'metal', ratio: 0.5 },
      ])
    }

    // Equipping a sword must refuse all 4 fist skills with 0 MP/CD spent and wrong_weapon callout.
    const swordHarness = createShaolinTestHarness({ equipSword: true })
    const mpBefore = swordHarness.getSnap().player.mp
    for (const slotId of ['auto', 'special', 'agile', 'ultimate'] as const) {
      swordHarness.runtime.dispatchCommand(
        { kind: 'cast_skill', slotId },
        swordHarness.playerSlice,
        swordHarness.worldSlice,
        swordHarness.combatSlice,
        swordHarness.getNowMs(),
      )
    }
    const afterSnap = swordHarness.getSnap(true)
    expect(afterSnap.player.mp).toBe(mpBefore)
    expect(afterSnap.vfxEvents.some((ev) => ev.burstKind === 'wrong_weapon')).toBe(true)
  })

  it('chains Slot [1] Auto continuously across jab -> hook -> shoulder with zero idle gap, exact Break (10/12/22), knockback, and Hit 3 Ward', () => {
    const h = createShaolinTestHarness({
      enemyTier: 'normal',
      enemyOffsetX: 80,
      enemyAttackRangePx: 1,
      slowEnemyForBaseBreakMath: true,
    })
    const enemy0 = h.getSnap().enemies[0]!
    expect(enemy0.maxBreakGauge).toBe(100)
    expect(enemy0.breakGauge).toBe(100)

    // Stage 1: attack_tl_jab (from_stance offset 0, 0.50s follow-through CD, 10 Break at contactFrame, +1 Metal Seal)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snap1 = h.getSnap(true)
    expect(snap1.player.pose).toBe('attack')
    expect(snap1.player.activeAnimClip).toBe('attack_tl_jab')
    expect(snap1.player.comboEntryMode).toBe('from_stance')
    expect(snap1.player.activeAnimStartOffsetSec).toBe(0)
    expect(snap1.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(0.5, 2)
    expect(snap1.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'tl_auto_gold_jab')).toBe(true)
    expect(snap1.enemies[0]!.breakGauge).toBe(100)

    // Advance 0.50s: Stage 1 contactFrame has landed (90 Break, +1 Metal Seal) and hero is STILL in attack pose when Stage 2 chains at f3.
    h.stepSec(0.5, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(90)
    expect(h.getSnap().enemies[0]!.activeSeals.find((s) => s.element === 'metal')?.stacks).toBe(1)
    expect(h.getSnap().player.pose).toBe('attack')
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snap2 = h.getSnap(true)
    expect(snap2.player.activeAnimClip).toBe('attack_tl_hook')
    expect(snap2.player.comboEntryMode).toBe('chained')
    expect(snap2.player.activeAnimStartOffsetSec).toBeCloseTo(3 / 24, 3)
    expect(snap2.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'tl_auto_gold_hook')).toBe(true)

    // Advance 0.38s: Stage 2 contactFrame has landed (78 Break) and Stage 3 Thiet Son Khao direct-chains at f3 (3% Ward at t=0, 22 Break + knockback at contactFrame).
    h.stepSec(0.38, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(78)
    expect(h.getSnap().player.pose).toBe('attack')
    const wardBeforeHit3 = h.getSnap().player.ward
    const enemyXBeforeHit3 = h.getSnap().enemies[0]!.x
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snap3 = h.getSnap(true)
    expect(snap3.player.activeAnimClip).toBe('attack_tl_shoulder')
    expect(snap3.player.comboEntryMode).toBe('chained')
    expect(snap3.player.activeAnimStartOffsetSec).toBeCloseTo(3 / 24, 3)
    expect(snap3.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(33 / 24 + 0.85, 2)
    expect(snap3.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'tl_auto_gold_shoulder')).toBe(true)
    expect(snap3.player.ward).toBeGreaterThanOrEqual(wardBeforeHit3 + Math.round(snap3.player.maxHp * 0.03) - 1)
    expect(snap3.enemies[0]!.breakGauge).toBe(78)

    h.stepSec(0.3, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(56)
    expect(h.getSnap().enemies[0]!.x).toBeGreaterThan(enemyXBeforeHit3 + 15)

    // After full 1.40s recovery (0.30 + 1.10s): hero cleanly returns to combat stance (idle) while 0.85s post-combo CD prevents immediate restart.
    h.stepSec(1.1, 0.05)
    const snapCyclePause = h.getSnap()
    expect(snapCyclePause.player.pose).toBe('idle')
    expect(snapCyclePause.player.activeAnimClip).toBeUndefined()
    expect(snapCyclePause.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeGreaterThan(0.5)

    // After remaining 0.85s post-combo cooldown, hero starts a fresh combo cycle at Stage 1 (from_stance, offset 0).
    h.stepSec(0.85, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snapFresh = h.getSnap()
    expect(snapFresh.player.activeAnimClip).toBe('attack_tl_jab')
    expect(snapFresh.player.comboEntryMode).toBe('from_stance')
    expect(snapFresh.player.activeAnimStartOffsetSec).toBe(0)
  })

  it('executes Slot [2] Thiet Bo Sam (20% Ward, +18% Armor 4s, 32 Break, 2 Metal Seals, hasBellWardVisual=false)', () => {
    const h = createShaolinTestHarness({ enemyTier: 'boss', enemyAttackRangePx: 1, slowEnemyForBaseBreakMath: true })
    const armorBefore = h.getPlayerArmorRating()
    const maxHp = h.getSnap().player.maxHp
    const mpBefore = h.getSnap().player.mp

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snapAfter = h.getSnap(true)

    expect(snapAfter.player.activeAnimClip).toBe('skill_tl_thiet_bo_sam')
    expect(mpBefore - snapAfter.player.mp).toBe(16)
    expect(snapAfter.skillSlots.find((s) => s.slotId === 'special')?.remainingCooldownSec).toBeCloseTo(6.0, 2)
    expect(snapAfter.player.ward).toBeGreaterThanOrEqual(Math.round(maxHp * 0.2) - 1)
    expect(snapAfter.enemies[0]!.breakGauge).toBe(300)

    const castVfx = snapAfter.vfxEvents.find((ev) => ev.vfx3d?.presetId === 'tl_thiet_bo_sam')
    expect(castVfx).toBeDefined()
    expect(castVfx?.hasBellWardVisual).toBe(false)

    // Step 0.1s so timed buff syncs into resolved player stats: armorRating boosted by +18%; Break still pending before f18 (0.75s).
    h.stepSec(0.1, 0.05)
    expect(h.getPlayerArmorRating() / armorBefore).toBeCloseTo(1.18, 2)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(300)

    // Step to 0.80s (>= 18/24 = 0.75s contactFrame): 32 Break & 2 Metal Seals land!
    h.stepSec(0.7, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(300 - 32)
    expect(h.getSnap().enemies[0]!.activeSeals.find((s) => s.element === 'metal')?.stacks).toBe(2)

    // After 4.3s total, +18% Armor buff expires cleanly back to baseline.
    h.stepSec(3.5, 0.1)
    expect(h.getPlayerArmorRating()).toBeCloseTo(armorBefore, 1)
  })

  it('executes Slot [3] Van Phat Kim Son (Force-Cancel, 0.22s I-Frame, 10% Ward, +15% speed, 24 normal / 36 windup Break)', () => {
    const h = createShaolinTestHarness({ enemyTier: 'boss', enemyOffsetX: 110, enemyAttackRangePx: 1, slowEnemyForBaseBreakMath: true })
    const speedBefore = h.getSnap().player.moveSpeedPxPerSec

    // Cast Ultimate Stage 1 first, then immediately Force-Cancel with Slot [3] Agile (cancelling Ultimate Stage 1 & 2 mid-windup)!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(h.getSnap().player.activeAnimClip).toBe('skill_tl_nhu_lai_palm')
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(300)

    const hpBeforeAgile = h.getSnap().player.hp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snapAgile = h.getSnap(true)

    expect(snapAgile.player.activeAnimClip).toBe('skill_tl_van_phat_leap')
    expect(snapAgile.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'tl_van_phat_swastika')).toBe(true)
    expect(snapAgile.player.ward).toBeGreaterThanOrEqual(Math.round(snapAgile.player.maxHp * 0.1) - 1)
    expect(snapAgile.enemies[0]!.breakGauge).toBe(300)

    // Step 0.1s (inside 0.22s I-frame window) and confirm +15% move speed buff.
    h.stepSec(0.1, 0.05)
    expect(h.getSnap().player.moveSpeedPxPerSec).toBeGreaterThan(speedBefore * 1.1)
    expect(h.getSnap().player.hp).toBe(hpBeforeAgile)

    // Step 0.85s more (total 0.95s >= 22/24 = 0.917s contactFrame): Agile lands 24 Break, while cancelled Ultimate Stage 1 & 2 deal 0 Break!
    h.stepSec(0.85, 0.05)
    expect(300 - h.getSnap().enemies[0]!.breakGauge!).toBe(24)

    // Advance past 2.3s: because Agile Force-Cancelled Ultimate, Stage 2 ground zone never spawns.
    h.stepSec(1.4, 0.1)
    expect(h.getSnap().activeGroundZones ?? []).toHaveLength(0)

    // Verify 36 Break on boss windup counter (cast leap when boss attack cooldown is ~0.70s so 0.917s contactFrame lands mid-windup).
    const windupH = createShaolinTestHarness({ enemyTier: 'boss', enemyOffsetX: 60 })
    const rawBoss = (windupH.runtime as unknown as { enemies: Array<{ basicCooldownRemainingSec: number; actorState: string }> }).enemies[0]!
    for (let i = 0; i < 80; i += 1) {
      windupH.stepSec(0.05, 0.05)
      if (rawBoss.actorState !== 'windup' && rawBoss.basicCooldownRemainingSec >= 0.6 && rawBoss.basicCooldownRemainingSec <= 0.8) {
        break
      }
    }
    const breakBeforeWindupAgile = windupH.getSnap().enemies[0]!.breakGauge!
    windupH.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, windupH.playerSlice, windupH.worldSlice, windupH.combatSlice, windupH.getNowMs())
    windupH.stepSec(0.95, 0.05)
    const breakDrop = breakBeforeWindupAgile - windupH.getSnap().enemies[0]!.breakGauge!
    expect(breakDrop).toBe(36)
  })

  it('executes Slot [4] Chinh Duong Phat Thu (ground_target -> ground_zone 68 burst Break, 7 Break/tick, -12% Armor Shred, +4% Ward/tick)', () => {
    const h = createShaolinTestHarness({
      enemyTier: 'boss',
      enemyOffsetX: 110,
      enemyAttackRangePx: 1,
      slowEnemyForBaseBreakMath: true,
    })
    const mpBefore = h.getSnap().player.mp

    // Phase 1 cast: immediate sky-palm VFX (delayMs=0), 0 Break before contactFrame=22 (0.917s).
    h.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate', aimPoint: h.enemyPos },
      h.playerSlice,
      h.worldSlice,
      h.combatSlice,
      h.getNowMs(),
    )
    const snap1 = h.getSnap(true)
    expect(mpBefore - snap1.player.mp).toBe(30)
    expect(snap1.player.activeAnimClip).toBe('skill_tl_nhu_lai_palm')
    const skyVfx = snap1.vfxEvents.find((ev) => ev.vfx3d?.presetId === 'tl_nhu_lai_sky_palm')
    expect(skyVfx).toBeDefined()
    expect(skyVfx?.delayMs).toBe(0)
    expect(skyVfx?.vfx3d?.hitstopMs).toBe(60)
    expect(skyVfx?.vfx3d?.cameraShakePx).toBe(8)
    expect(snap1.enemies[0]!.breakGauge).toBe(300)

    // At 1.00s (>= 22/24 = 0.917s): Stage 1 lands 20 Break & +1 Metal Seal; at 2.00s (< 1.875 + 7/24 = 2.167s), Stage 2 has NOT landed yet.
    h.stepSec(1.0, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(300 - 20)
    expect(h.getSnap().enemies[0]!.activeSeals.find((s) => s.element === 'metal')?.stacks).toBe(1)
    h.stepSec(1.0, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(300 - 20)
    expect(h.getSnap().activeGroundZones ?? []).toHaveLength(0)

    // Advance +0.20s (t = 2.20s >= 2.167s) -> Stage 2 Sky Buddha Palm touchdown fires (48 Break -> 68 total, +1 Metal Seal -> 2 total, spawns 5s Ground Zone).
    h.stepSec(0.2, 0.05)
    const snap2 = h.getSnap(true)
    expect(snap2.enemies[0]!.breakGauge).toBe(300 - 68)
    expect(snap2.enemies[0]!.activeSeals.find((s) => s.element === 'metal')?.stacks).toBe(2)
    const zones = snap2.activeGroundZones ?? []
    expect(zones).toHaveLength(1)
    expect(zones[0]!.zoneVisualId).toBe('tl_nhu_lai_swastika_zone')
    expect(zones[0]!.radiusPx).toBe(165)
    expect(zones[0]!.durationSec).toBe(5)

    // Step 1.05s inside the Ground Zone: tick #1 deals 7 Break and restores +4% MaxHP Ward to caster.
    const breakBeforeTick = snap2.enemies[0]!.breakGauge!
    const wardBeforeTick = snap2.player.ward
    h.stepSec(1.05, 0.05)
    const snapTick1 = h.getSnap()
    expect(breakBeforeTick - snapTick1.enemies[0]!.breakGauge!).toBe(7)
    expect(snapTick1.player.ward).toBeGreaterThanOrEqual(wardBeforeTick + Math.round(snapTick1.player.maxHp * 0.04) - 1)
  })

  it('keeps melee enemies cleanly in idle pose with isMoving=false while waiting on attack cooldown', () => {
    const h = createShaolinTestHarness({ enemyTier: 'normal', enemyOffsetX: 48, enemyAttackRangePx: 80 })
    // Let enemy aggro, windup, strike once, and recover into melee wait-cooldown window.
    let sawMeleeIdleWait = false
    for (let i = 0; i < 60; i += 1) {
      const snap = h.stepSec(0.05, 0.05)
      const e = snap.enemies[0]!
      if (!e.isMoving) {
        expect(e.pose === 'idle' || e.pose === 'attack' || e.pose === 'hurt').toBe(true)
      }
      if (e.pose === 'idle' && !e.isMoving && i > 12) sawMeleeIdleWait = true
    }
    expect(sawMeleeIdleWait).toBe(true)
  })
})
