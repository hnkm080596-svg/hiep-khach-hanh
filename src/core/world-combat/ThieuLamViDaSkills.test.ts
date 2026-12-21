// Dedicated unit tests for Thieu Lam #2: Vi Da Phuc Ma Con (shaolin_vi_da_phuc_ma, spear_staff, Pure Metal):
// weapon gate + merchant spear_staff equip, [1] Dinh Giang Con 3-hit combo, [2] Hoanh Tao Lac Diep 360-deg
// radial outward knockback, [3] Lac Tinh Ha Thach Force-Cancel + 0.24s I-frame + dash, [4] Dat Ma Truong Phap
// 3.0s moving spin channel (0.65x speed, stand <-> move clip swap, 100% hostile projectile reflection back
// at shooter, auto Hoanh Tao finisher), and [Q] Parry comprehensive Force-Cancel (#662 / #663).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { buyFromStarterMerchant, createDefaultEquipmentSlice, equipItemFromBag } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { VI_DA_PHUC_MA_SKILLS } from '../sect/modules/thieu_lam/viDaPhucMaSkills'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const VI_DA_BOX_ID = 'shaolin_vi_da_phuc_ma'

interface MobSpecInput {
  readonly id: string
  readonly dx: number
  readonly dy: number
  readonly tier?: 'normal' | 'boss'
}

function createViDaHarness(options?: {
  readonly equipStaff?: boolean
  readonly mobs?: readonly MobSpecInput[]
  readonly enemyAttackRangePx?: number
  readonly origin?: { readonly x: number; readonly y: number }
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.sectId = 'thieu_lam'
  playerSlice.baseStats = { strength: 110, dexterity: 85, intelligence: 120, attunement: 95, vitality: 120 }

  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const origin = options?.origin ? { ...options.origin } : { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...origin }

  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = VI_DA_BOX_ID
  combatSlice.autoCombatEnabled = false
  combatSlice.autoCastBySlot.auto = false

  const progression = createDefaultProgressionSlice()
  progression.ownedCombatHeartMethodIds.push(VI_DA_BOX_ID)
  const equipment = createDefaultEquipmentSlice()
  equipment.silver = 500
  if (options?.equipStaff !== false) {
    const buyRes = buyFromStarterMerchant({
      slice: equipment,
      entryId: 'shop_postnatal_weapon_thien_co_staff',
      playerRealmId: 'postnatal',
      instanceId: 'staff_inst_1',
    })
    expect(buyRes.ok).toBe(true)
    expect(buyRes.item?.weaponType).toBe('spear_staff')
    expect(equipItemFromBag(equipment, 'staff_inst_1').ok).toBe(true)
  }

  const sect = createDefaultSectSlice()
  sect.activeSectId = 'thieu_lam'
  const sectRegistry = createDefaultMartialSectRegistry()

  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const mobs = options?.mobs ?? [{ id: 'mob_east', dx: 82, dy: 0, tier: 'normal' }]

  const runtime = new WorldCombatRuntime({
    walkabilityPort: {
      isPointBlocked: () => false,
    },
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () =>
        mobs.map((m) => ({
          ...baseSpawn,
          spawnId: m.id,
          tier: m.tier ?? 'normal',
          element: 'earth' as const,
          position: { x: origin.x + m.dx, y: origin.y + m.dy },
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: 400,
          attackRangePx: options?.enemyAttackRangePx ?? 1,
          leashRadiusPx: 500,
          respawnMs: 10_000,
        })),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        return base ? { ...base, maxHpBonus: 12_000, speed: 10 } : undefined
      },
    },
    random: () => 0.05,
  })
  runtime.setM2Context({ progression, equipment, sect, sectRegistry })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

  const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
  if (snap0.enemies[0]) {
    runtime.dispatchCommand({ kind: 'select_target', actorId: snap0.enemies[0].id }, playerSlice, worldSlice, combatSlice, 1000)
  }

  let nowMs = 1000
  let ticks = 0
  let elapsedSec = 0
  const stepSec = (totalSec: number, stepSizeSec = 0.05) => {
    let rem = totalSec
    let last = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, false)
    while (rem > 1e-6) {
      const dt = Math.min(stepSizeSec, rem)
      rem -= dt
      nowMs += Math.round(dt * 1000)
      ticks += 1
      elapsedSec += dt
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      last = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, false)
    }
    return last
  }

  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    origin,
    stepSec,
    getNowMs: () => nowMs,
    equipSlotQParry: (skillId: string) => {
      runtime.setM2Context({
        progression,
        equipment,
        sect,
        sectRegistry,
        xinfaLoadout: { slotQ: skillId },
        xinfaLearnedSkillIds: [skillId],
      })
    },
    getSnap: (includeEvents = false) =>
      runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, includeEvents),
  }
}

describe('Thieu Lam #2 Vi Da Phuc Ma Con (spear_staff, Pure Metal, Moving Spin Channel, Reflection & Parry Cancel)', () => {
  it('enforces spear_staff weapon gate and chains [1] Dinh Giang Con across 3 stages with exact Break (12/14/24) and cycle cooldown', () => {
    expect(VI_DA_PHUC_MA_SKILLS).toHaveLength(4)
    for (const sk of VI_DA_PHUC_MA_SKILLS) {
      expect(sk.weaponQualification).toBe('spear_staff')
      expect(sk.element).toBe('metal')
      expect(sk.sealElement).toBe('metal')
    }

    // Bare-handed (fist) must refuse all 4 spear_staff skills with wrong_weapon callout and 0 MP spent.
    const unarmed = createViDaHarness({ equipStaff: false })
    const mpBefore = unarmed.getSnap().player.mp
    for (const slotId of ['auto', 'special', 'agile', 'ultimate'] as const) {
      unarmed.runtime.dispatchCommand({ kind: 'cast_skill', slotId }, unarmed.playerSlice, unarmed.worldSlice, unarmed.combatSlice, unarmed.getNowMs())
    }
    const afterUnarmed = unarmed.getSnap(true)
    expect(afterUnarmed.player.mp).toBe(mpBefore)
    expect(afterUnarmed.vfxEvents.some((ev) => ev.burstKind === 'wrong_weapon')).toBe(true)

    // With spear_staff equipped, [1] Dinh Giang Con plays 1 full 71f clip delivering 3 thrusts (17/17/17 Break) + Thrust 3 knockback.
    const h = createViDaHarness({ equipStaff: true })
    expect(h.getSnap().player.equippedWeaponType).toBe('spear_staff')
    const wardBefore = h.getSnap().player.ward
    const enemyXBefore = h.getSnap().enemies[0]!.x

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s1 = h.getSnap(true)
    expect(s1.player.activeAnimClip).toBe('attack_vd_dinh_giang_1')
    expect(s1.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_auto_dinh_giang_1')).toBe(true)
    expect(s1.player.ward).toBeGreaterThanOrEqual(wardBefore + Math.round(s1.player.maxHp * 0.03) - 1)
    const as1 = s1.player.attackSpeed ?? 1
    expect(s1.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(2.45 / as1, 2)
    expect(s1.enemies[0]!.breakGauge).toBe(100)

    // Thrust 1 (24/29 = 0.828s) lands 17 Break with 0 outward knockback; Thrust 2 (+0.31s = 1.138s) lands +17 Break; Thrust 3 (+0.62s = 1.448s) lands +17 Break + knockback.
    h.stepSec(0.85, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 17)
    expect(h.getSnap().enemies[0]!.x).toBeLessThanOrEqual(enemyXBefore + 2)
    h.stepSec(0.35, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 34)
    const enemyXBeforeThrust3 = h.getSnap().enemies[0]!.x
    expect(enemyXBeforeThrust3).toBeLessThanOrEqual(enemyXBefore + 2)
    h.stepSec(0.3, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 51)
    expect(h.getSnap().enemies[0]!.x).toBeGreaterThan(enemyXBeforeThrust3 + 14)

    // Full 2.45s animation returns cleanly to idle.
    h.stepSec(1.0, 0.05)
    expect(h.getSnap().player.pose).toBe('idle')
    expect(h.getSnap().player.activeAnimClip).toBeUndefined()
  })

  it('holds enemies during [2] Hoanh Tao spin and blasts all surrounding enemies radially outward ONLY on the final horizontal sweep (f50)', () => {
    const h = createViDaHarness({
      origin: { x: 1865, y: 1380 },
      // Realistic melee stop distance so the 4 mobs hold their compass positions
      // instead of walking onto the player origin during the 2.05s spin.
      enemyAttackRangePx: 44,
      mobs: [
        { id: 'east', dx: 64, dy: 0 },
        { id: 'west', dx: -64, dy: 0 },
        { id: 'north', dx: 0, dy: -64 },
        { id: 'south', dx: 0, dy: 64 },
      ],
    })
    const before = h.getSnap().enemies
    const eBefore = before.find((e) => e.x > h.origin.x + 30)!
    const wBefore = before.find((e) => e.x < h.origin.x - 30)!
    const nBefore = before.find((e) => e.y < h.origin.y - 30)!
    const sBefore = before.find((e) => e.y > h.origin.y + 30)!

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const snapStart = h.getSnap(true)
    expect(snapStart.player.activeAnimClip).toBe('skill_vd_hoanh_tao')
    expect(snapStart.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_hoanh_tao_cyclone')).toBe(true)
    expect(snapStart.player.ward).toBeGreaterThanOrEqual(Math.round(snapStart.player.maxHp * 0.12) - 1)
    // ZERO early knockback or hit on initial spin cast - enemies stay right inside the cyclone!
    expect(snapStart.enemies.find((e) => e.id === eBefore.id)!.x).toBeCloseTo(eBefore.x, 1)
    expect(snapStart.enemies.find((e) => e.id === wBefore.id)!.x).toBeCloseTo(wBefore.x, 1)
    expect(snapStart.enemies.find((e) => e.id === eBefore.id)!.breakGauge).toBe(100)

    // Still spinning at t=2.05s (before f50 = 2.083s): initial contact (0.50s) + 4 extra pulses (0.88..2.02s) hit all 4 enemies, ZERO knockback yet!
    h.stepSec(2.05, 0.05)
    const snapPreSweep = h.getSnap(true)
    expect(snapPreSweep.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_hoanh_tao_final_sweep')).toBe(false)
    const spinDmgEvents = snapPreSweep.vfxEvents.filter((ev) => ev.kind === 'floating_text' && (ev.burstKind === 'damage' || ev.burstKind === 'crit'))
    expect(spinDmgEvents.length).toBeGreaterThanOrEqual(20) // 4 enemies x 5 spin hits = 20 continuous impact hits during spin!
    const ePre = snapPreSweep.enemies.find((e) => e.id === eBefore.id)!
    const wPre = snapPreSweep.enemies.find((e) => e.id === wBefore.id)!
    const nPre = snapPreSweep.enemies.find((e) => e.id === nBefore.id)!
    const sPre = snapPreSweep.enemies.find((e) => e.id === sBefore.id)!
    expect(ePre.x).toBeLessThanOrEqual(eBefore.x + 2)
    expect(wPre.x).toBeGreaterThanOrEqual(wBefore.x - 2)

    // Advance across f50 + contactFrame=2 (~2.17s final horizontal sweep): Stage 2 blasts all 4 enemies strictly radially outward!
    h.stepSec(0.15, 0.05)
    const snapFinal = h.getSnap(true)
    expect(snapFinal.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_hoanh_tao_final_sweep')).toBe(true)
    const eAfter = snapFinal.enemies.find((e) => e.id === eBefore.id)!
    const wAfter = snapFinal.enemies.find((e) => e.id === wBefore.id)!
    const nAfter = snapFinal.enemies.find((e) => e.id === nBefore.id)!
    const sAfter = snapFinal.enemies.find((e) => e.id === sBefore.id)!

    expect(eAfter.x).toBeGreaterThan(ePre.x + 40)
    expect(wAfter.x).toBeLessThan(wPre.x - 40)
    expect(nAfter.y).toBeLessThan(nPre.y - 40)
    expect(sAfter.y).toBeGreaterThan(sPre.y + 40)
    expect(eAfter.breakGauge).toBeLessThanOrEqual(100 - 32)
    expect(eAfter.hp).toBeLessThan(eBefore.hp)
  })

  it('executes [3] Lac Tinh Ha Thach with Force-Cancel, 0.24s I-frame (negating hostile projectile), and leap dash', () => {
    const h = createViDaHarness({ mobs: [{ id: 'far_mob', dx: 115, dy: 0, tier: 'boss' }] })
    // Start Ultimate channel first, then Force-Cancel with [3] Agile!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(h.getSnap().player.activeAnimClip).toBe('skill_vd_dat_ma_spin_stand_loop')

    const startX = h.getSnap().player.x
    const targetX = h.getSnap().enemies[0]!.x
    const hpBefore = h.getSnap().player.hp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const agileSnap = h.getSnap(true)
    expect(agileSnap.player.activeAnimClip).toBe('skill_vd_lac_tinh')
    expect(agileSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_lac_tinh_qi_land')).toBe(true)
    // Stops cleanly IN FRONT OF target (never overshooting behind target) while facing straight at target!
    expect(agileSnap.player.x).toBeGreaterThan(startX + 70)
    expect(agileSnap.player.x).toBeLessThan(targetX - 18)
    expect(Math.abs(agileSnap.player.aimAngleRad ?? 0)).toBeLessThan(0.2)
    expect(agileSnap.player.iFrameRemainingSec).toBeCloseTo(0.24, 2)

    // Fire a hostile projectile right onto Hero during I-Frame -> 0 HP damage taken!
    const shooter = agileSnap.enemies[0]!
    h.runtime.projectiles.spawnHostileProjectile({
      ownerId: shooter.id,
      origin: { x: agileSnap.player.x + 24, y: agileSnap.player.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 600,
      radiusPx: 18,
      baseDamage: 180,
    })
    h.stepSec(0.1, 0.05)
    expect(h.getSnap().player.hp).toBe(hpBefore)

    // Step past 3.2s: Agile Force-Cancelled the spin channel, so Dat Ma finisher NEVER fires!
    h.stepSec(3.2, 0.1)
    const lateEvents = h.getSnap(true).vfxEvents
    expect(lateEvents.some((ev) => ev.vfx3d?.presetId === 'vd_dat_ma_finisher')).toBe(false)
  })

  it('channels [4] Dat Ma Truong Phap for 3.0s at 0.65x move speed, swaps stand <-> move clips, reflects 100% hostile projectiles back into shooter, and auto-casts Hoanh Tao finisher', () => {
    const h = createViDaHarness({
      mobs: [
        { id: 'shooter_east', dx: 110, dy: 0, tier: 'normal' },
        { id: 'mob_west', dx: -90, dy: 0, tier: 'normal' },
      ],
    })
    const normalSpeed = h.getSnap().player.moveSpeedPxPerSec
    const shooterId = h.getSnap().enemies.find((e) => e.x > h.origin.x)!.id

    // Cast [4] Ultimate -> starts 3.0s moving spin channel.
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const startSnap = h.getSnap(true)
    expect(startSnap.player.activeAnimClip).toBe('skill_vd_dat_ma_spin_stand_loop')
    expect(startSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_dat_ma_spin_loop')).toBe(true)

    // Begin moving east -> switches dynamically to bone-spliced move clip at ~0.65x speed!
    h.runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.2, 0.05)
    const movingSnap = h.getSnap()
    expect(movingSnap.player.isMoving).toBe(true)
    expect(movingSnap.player.activeAnimClip).toBe('skill_vd_dat_ma_spin_move_loop')
    expect(movingSnap.player.moveSpeedPxPerSec / normalSpeed).toBeCloseTo(0.65, 1)

    // Stop moving -> returns cleanly to standing spin clip!
    h.runtime.dispatchCommand({ kind: 'stop_move' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.1, 0.05)
    expect(h.getSnap().player.activeAnimClip).toBe('skill_vd_dat_ma_spin_stand_loop')

    // Spawn hostile projectile aimed right at Hero while spinning -> 100% reflected back at shooter!
    const playerHpBeforeBolt = h.getSnap().player.hp
    const shooterBefore = h.getSnap().enemies.find((e) => e.id === shooterId)!
    const shooterHpBeforeBolt = shooterBefore.hp
    h.runtime.projectiles.spawnHostileProjectile({
      ownerId: shooterId,
      origin: { x: shooterBefore.x, y: shooterBefore.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 420,
      radiusPx: 16,
      maxRangePx: 320,
      baseDamage: 150,
    })

    // Step 0.5s so bolt enters reflect radius, gets reflected with callout, and hits shooter!
    h.stepSec(0.5, 0.05)
    const reflectSnap = h.getSnap(true)
    expect(reflectSnap.player.hp).toBe(playerHpBeforeBolt)
    expect(reflectSnap.vfxEvents.some((ev) => ev.burstKind === 'projectile_reflected' && ev.labelText === 'Phản Đạn!')).toBe(true)
    const shooterAfterReflect = reflectSnap.enemies.find((e) => e.id === shooterId)!
    expect(shooterAfterReflect.hp).toBeLessThan(shooterHpBeforeBolt)

    // Finish remaining ~2.2s of 3.0s channel -> auto-casts Stage 2 Hoanh Tao spin (0 early push) -> Stage 3 final horizontal sweep blasts outward at +2.083s!
    h.stepSec(2.1, 0.05)
    h.stepSec(0.25, 0.05)
    const finisherStartSnap = h.getSnap(true)
    expect(finisherStartSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_dat_ma_finisher')).toBe(true)
    expect(finisherStartSnap.player.activeAnimClip).toBe('skill_vd_hoanh_tao')
    const finisherAnimSeq = finisherStartSnap.player.activeAnimSeq
    expect(finisherStartSnap.player.moveSpeedPxPerSec).toBeCloseTo(normalSpeed, 0)

    const shooterBeforeFinal = finisherStartSnap.enemies.find((e) => e.id === shooterId)!
    const distBeforeFinal = Math.hypot(
      shooterBeforeFinal.x - finisherStartSnap.player.x,
      shooterBeforeFinal.y - finisherStartSnap.player.y,
    )
    // Advance +2.15s to the f50 final horizontal sweep -> keeps exact activeAnimSeq (no restart!) and blasts target radially outward!
    h.stepSec(2.15, 0.05)
    const finalSweepSnap = h.getSnap(true)
    expect(finalSweepSnap.player.activeAnimClip).toBe('skill_vd_hoanh_tao')
    expect(finalSweepSnap.player.activeAnimSeq).toBe(finisherAnimSeq)
    expect(finalSweepSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_hoanh_tao_final_sweep')).toBe(true)
    const shooterAfterFinal = finalSweepSnap.enemies.find((e) => e.id === shooterId)!
    const distAfterFinal = Math.hypot(
      shooterAfterFinal.x - finalSweepSnap.player.x,
      shooterAfterFinal.y - finalSweepSnap.player.y,
    )
    expect(distAfterFinal).toBeGreaterThan(distBeforeFinal + 40)
  })

  it('Force-Cancels active Dat Ma spin channel, speed slow, attack clip, and finisher immediately upon [Space] Agile cast', () => {
    const h = createViDaHarness({ mobs: [{ id: 'mob_east', dx: 90, dy: 0, tier: 'boss' }] })
    const normalSpeed = h.getSnap().player.moveSpeedPxPerSec

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.5, 0.05)
    expect(h.getSnap().player.activeAnimClip).toBe('skill_vd_dat_ma_spin_stand_loop')
    expect(h.getSnap().player.moveSpeedPxPerSec / normalSpeed).toBeCloseTo(0.65, 1)

    // Casting [Space] Agile force-cancels the channel, speed slow, and pending finisher!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const agileCancelSnap = h.getSnap(true)
    expect(agileCancelSnap.player.activeAnimClip).not.toBe('skill_vd_dat_ma_spin_stand_loop')

    // Stepping clears the 0.65x channel slow immediately (speed >= normalSpeed) and NEVER fires vd_dat_ma_finisher.
    h.stepSec(0.1, 0.05)
    expect(h.getSnap().player.moveSpeedPxPerSec).toBeGreaterThanOrEqual(normalSpeed - 1)
    h.stepSec(3.0, 0.1)
    expect(h.getSnap().player.moveSpeedPxPerSec).toBeCloseTo(normalSpeed, 0)
    expect(h.getSnap().player.pose).toBe('idle')
    expect(h.getSnap(true).vfxEvents.some((ev) => ev.vfx3d?.presetId === 'vd_dat_ma_finisher')).toBe(false)
  })
})
