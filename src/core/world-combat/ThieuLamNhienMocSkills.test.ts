// Dedicated unit tests for Thieu Lam #3: Nhien Moc Tu Bi Dao (shaolin_nhien_moc_tu_bi, saber, Metal+Fire):
// saber weapon gate + Cuu Hoan Gioi Dao merchant equip, [1] Tu Bi Dao Phap 1B tight cadence,
// [2] Nhien Moc Dao Khi W2-2A piercing projectile, [3] Tu Bi Nhat Thiem vanish + 2x X-cross + reappear cleave
// + [Q] Parry Force-Cancel, [4] Tu Bi Phap Tuong 12s transform buff (1.85x damage, dynamic [1]/[2] HUD & skill
// swap to Phach Tuyet Kim Dao & Khai Thien Xich Viem Hoang Kim, golden_flame_blade aura, and strict >= 1 HP
// non-lethal floor across direct hits, Wu Xing reactions, and burning DoTs until buff expires).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { buyFromStarterMerchant, createDefaultEquipmentSlice, equipItemFromBag } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { NHIEN_MOC_EMPOWERED_SKILLS, NHIEN_MOC_TU_BI_SKILLS } from '../sect/modules/thieu_lam/nhienMocTuBiSkills'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const NHIEN_MOC_BOX_ID = 'shaolin_nhien_moc_tu_bi'

interface MobSpecInput {
  readonly id: string
  readonly dx: number
  readonly dy: number
  readonly tier?: 'normal' | 'boss'
  readonly maxHpBonus?: number
  readonly attackRangePx?: number
  readonly isImmortalDummy?: boolean
}

function createNhienMocHarness(options?: {
  readonly equipSaber?: boolean
  readonly mobs?: readonly MobSpecInput[]
  readonly defaultMaxHpBonus?: number
  readonly enemyStrength?: number
  readonly enemyAilmentResistPercent?: number
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.sectId = 'thieu_lam'
  playerSlice.baseStats = { strength: 130, dexterity: 90, intelligence: 120, attunement: 110, vitality: 120 }

  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const origin = { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...origin }

  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = NHIEN_MOC_BOX_ID
  combatSlice.autoCombatEnabled = false

  const progression = createDefaultProgressionSlice()
  progression.ownedCombatHeartMethodIds.push(NHIEN_MOC_BOX_ID)
  const equipment = createDefaultEquipmentSlice()
  equipment.silver = 500
  if (options?.equipSaber !== false) {
    const buyRes = buyFromStarterMerchant({
      slice: equipment,
      entryId: 'shop_postnatal_weapon_cuu_hoan_saber',
      playerRealmId: 'postnatal',
      instanceId: 'saber_inst_1',
    })
    expect(buyRes.ok).toBe(true)
    expect(buyRes.item?.weaponType).toBe('saber')
    expect(equipItemFromBag(equipment, 'saber_inst_1').ok).toBe(true)
  }

  const sect = createDefaultSectSlice()
  sect.activeSectId = 'thieu_lam'
  const sectRegistry = createDefaultMartialSectRegistry()

  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const mobs = options?.mobs ?? [{ id: 'mob_east', dx: 76, dy: 0, tier: 'normal' }]

  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      reactionDefs: CANONICAL_REACTIONS,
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
          attackRangePx: m.attackRangePx ?? 1,
          leashRadiusPx: 500,
          respawnMs: 10_000,
          isImmortalDummy: m.isImmortalDummy ?? false,
        })),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        if (!base) return undefined
        return {
          ...base,
          baseStats: options?.enemyStrength
            ? { ...base.baseStats, strength: options.enemyStrength, dexterity: 400 }
            : base.baseStats,
          maxHpBonus: options?.defaultMaxHpBonus ?? 12_000,
          speed: 5,
        }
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
    getSnap: (includeEvents = false) =>
      runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: elapsedSec }, nowMs, includeEvents),
  }
}

describe('Thieu Lam #3 Nhien Moc Tu Bi Dao (saber, Metal+Fire, Transform Buff & Non-Lethal Floor)', () => {
  it('enforces saber weapon gate and chains [1] Tu Bi Dao Phap with tight 1B cadence and knockback', () => {
    expect(NHIEN_MOC_TU_BI_SKILLS).toHaveLength(4)
    expect(NHIEN_MOC_EMPOWERED_SKILLS).toHaveLength(3)
    for (const sk of [...NHIEN_MOC_TU_BI_SKILLS, ...NHIEN_MOC_EMPOWERED_SKILLS]) {
      expect(sk.weaponQualification).toBe('saber')
    }

    // Bare-handed (fist) must refuse all 4 saber skills with wrong_weapon callout and 0 MP spent.
    const unarmed = createNhienMocHarness({ equipSaber: false })
    const mpBefore = unarmed.getSnap().player.mp
    for (const slotId of ['auto', 'special', 'agile', 'ultimate'] as const) {
      unarmed.runtime.dispatchCommand({ kind: 'cast_skill', slotId }, unarmed.playerSlice, unarmed.worldSlice, unarmed.combatSlice, unarmed.getNowMs())
    }
    const afterUnarmed = unarmed.getSnap(true)
    expect(afterUnarmed.player.mp).toBe(mpBefore)
    expect(afterUnarmed.vfxEvents.some((ev) => ev.burstKind === 'wrong_weapon')).toBe(true)

    // With Cuu Hoan Gioi Dao saber equipped, [1] chains 3 stages tightly and honors contactFrame (7/24 = 0.292s).
    const h = createNhienMocHarness({ equipSaber: true })
    expect(h.getSnap().player.equippedWeaponType).toBe('saber')
    const hp0 = h.getSnap().enemies[0]!.hp

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s1Cast = h.getSnap(true)
    expect(s1Cast.player.activeAnimClip).toBe('attack_nm_tu_bi_1')
    expect(s1Cast.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_1')).toBe(true)
    expect(s1Cast.enemies[0]!.hp).toBe(hp0)
    expect(s1Cast.enemies[0]!.breakGauge).toBe(100)

    // Before contactFrame (t = 0.10s < 7/24 = 0.292s): 0 damage and 0 Break dealt!
    h.stepSec(0.1, 0.05)
    expect(h.getSnap().enemies[0]!.hp).toBe(hp0)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100)

    // At contactFrame (t = 0.32s >= 0.292s): Stage 1 slash deals damage and 12 Break!
    h.stepSec(0.22, 0.02)
    expect(h.getSnap().enemies[0]!.hp).toBeLessThan(hp0)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 12)

    h.stepSec(0.18, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s2 = h.getSnap(true)
    expect(s2.player.activeAnimClip).toBe('attack_nm_tu_bi_2')
    expect(s2.player.comboEntryMode).toBe('chained')
    expect(s2.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_2')).toBe(true)

    h.stepSec(0.4, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 12 - 14)
    const enemyXBeforeHit3 = h.getSnap().enemies[0]!.x
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s3 = h.getSnap(true)
    expect(s3.player.activeAnimClip).toBe('attack_nm_tu_bi_3')
    expect(s3.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_3')).toBe(true)
    expect(s3.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeGreaterThan(1.5)

    // Stage 3 chained at f2, contactFrame f8 -> (8 - 2)/24 = 0.25s contact delay for Break + knockback.
    h.stepSec(0.3, 0.05)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(100 - 12 - 14 - 22)
    expect(h.getSnap().enemies[0]!.x).toBeGreaterThan(enemyXBeforeHit3 + 12)
  })

  it('executes Normal [2] Nhien Moc Dao Khi Twin-Wave: Tu Khi -> Slash #1 + Wave #1 (~0.65s) -> Slash #2 + Wave #2 (~1.00s) with 2 travel-delayed hits on back_mob', () => {
    const h = createNhienMocHarness({
      mobs: [
        { id: 'front_mob', dx: 82, dy: 0 },
        { id: 'back_mob', dx: 215, dy: 0 },
      ],
    })
    const frontId = h.getSnap().enemies.find((e) => e.x < h.origin.x + 140)!.id
    const backId = h.getSnap().enemies.find((e) => e.x >= h.origin.x + 140)!.id
    const frontHp0 = h.getSnap().enemies.find((e) => e.id === frontId)!.hp
    const backHp0 = h.getSnap().enemies.find((e) => e.id === backId)!.hp

    // Stage 1 cast (t=0): Tu Khi gather at waist plays skill_nm_bat_phuong with 0 immediate damage!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const chargeSnap = h.getSnap(true)
    expect(chargeSnap.player.activeAnimClip).toBe('skill_nm_bat_phuong')
    expect(chargeSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_charge_slash_1')).toBe(true)
    expect(chargeSnap.activeProjectiles?.length).toBe(0)
    expect(chargeSnap.enemies.find((e) => e.id === frontId)!.hp).toBe(frontHp0)
    expect(chargeSnap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100)

    // At t=0.55s (< 0.65s): still gathering Qi, 0 hits and 0 waves launched.
    h.stepSec(0.55, 0.05)
    expect(h.getSnap().enemies.find((e) => e.id === frontId)!.hp).toBe(frontHp0)
    expect(h.getSnap().activeProjectiles?.length).toBe(0)

    // Step to t=0.67s: Slash #1 melee strike (f16 = 0.667s, 12 Break) + Wave #1 (0.65s, 6 Break, tight 24px radius) hit front_mob!
    h.stepSec(0.12, 0.02)
    const slash1Snap = h.getSnap(true)
    expect(slash1Snap.vfxEvents.filter((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_wave')).toHaveLength(1)
    expect(slash1Snap.activeProjectiles?.length).toBe(1)
    const hpAfterSlash1 = slash1Snap.enemies.find((e) => e.id === frontId)!.hp
    expect(hpAfterSlash1).toBeLessThan(frontHp0)
    expect(slash1Snap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100 - 12 - 6)
    // Tight 24px wave is still mid-flight and has NOT reached back_mob at dx=215 yet!
    expect(slash1Snap.enemies.find((e) => e.id === backId)!.hp).toBe(backHp0)

    // Step to t=0.81s: Stage 2 chains attack_nm_tu_bi_3 at f2; Wave #1 pierced front_mob (+6 Break) and is still mid-flight toward back_mob!
    h.stepSec(0.14, 0.02)
    const stage2StartSnap = h.getSnap(true)
    expect(stage2StartSnap.player.activeAnimClip).toBe('attack_nm_tu_bi_3')
    expect(stage2StartSnap.player.comboEntryMode).toBe('chained')
    expect(stage2StartSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_melee_cleave')).toBe(true)
    expect(stage2StartSnap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100 - 12 - 6)
    expect(stage2StartSnap.enemies.find((e) => e.id === backId)!.hp).toBe(backHp0)

    // Step to t=1.00s: Wave #1 has crossed the gap to land Hit #1 on back_mob, AND Wave #2 launches at caster (~0.992s, 2 waves active, Wave #2 has NOT hit back_mob yet)!
    h.stepSec(0.19, 0.01)
    const wave2LaunchSnap = h.getSnap(true)
    expect(wave2LaunchSnap.vfxEvents.filter((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_wave')).toHaveLength(1)
    expect(wave2LaunchSnap.activeProjectiles?.length).toBe(2)
    const backHpAfterWave1 = wave2LaunchSnap.enemies.find((e) => e.id === backId)!.hp
    const wave1BackDmg = backHp0 - backHpAfterWave1
    expect(wave1BackDmg).toBeGreaterThan(0)

    // Step to t=1.05s: Slash #2 melee hit (~1.018s, +14 Break) has landed on front_mob while Wave #2 is still mid-flight toward back_mob!
    h.stepSec(0.05, 0.025)
    const midWave2Snap = h.getSnap()
    const hpAfterSlash2 = midWave2Snap.enemies.find((e) => e.id === frontId)!.hp
    expect(hpAfterSlash2).toBeLessThan(hpAfterSlash1)
    expect(midWave2Snap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100 - 12 - 6 - 14 - 6)
    expect(midWave2Snap.enemies.find((e) => e.id === backId)!.hp).toBe(backHpAfterWave1)

    // Step to t=1.55s: Wave #2 finishes traveling across 215px and lands Hit #2 on back_mob (2 distinct wave hits total)!
    h.stepSec(0.5, 0.05)
    const afterWave2BackSnap = h.getSnap()
    const backHpAfterWave2 = afterWave2BackSnap.enemies.find((e) => e.id === backId)!.hp
    const wave2BackDmg = backHpAfterWave1 - backHpAfterWave2
    expect(wave2BackDmg).toBeGreaterThan(0)
    expect(afterWave2BackSnap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100 - 12 - 6 - 14 - 6)
    expect(afterWave2BackSnap.enemies.find((e) => e.id === backId)!.activeSeals.some((seal) => seal.element === 'fire')).toBe(true)
  })

  it('executes [3] Tu Bi Nhat Thiem (stationary at origin, 0.50s I-frame, 2x X-slash at 0.38s/0.70s, reappear 24px wave detonating X on impact) and cancels cleanly on [Q] Parry', () => {
    const h = createNhienMocHarness({ mobs: [{ id: 'target_east', dx: 175, dy: 0 }] })
    const startPlayerX = h.getSnap().player.x
    const startPlayerY = h.getSnap().player.y
    const startEnemyHp = h.getSnap().enemies[0]!.hp
    const playerHpBefore = h.getSnap().player.hp

    // t=0: Hero vanishes in place (0 dash, 0 premature damage) with 0.50s I-frame!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s0 = h.getSnap(true)
    expect(s0.player.activeAnimClip).toBe('skill_nm_nhat_thiem_dash')
    expect(s0.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_x_cross')).toBe(true)
    expect(s0.player.iFrameRemainingSec).toBeCloseTo(0.5, 2)
    expect(s0.player.x).toBe(startPlayerX)
    expect(s0.player.y).toBe(startPlayerY)
    expect(s0.enemies[0]!.hp).toBe(startEnemyHp)

    // Hostile bolt during 0.50s I-frame deals 0 damage; X-slash #1 lands at ~0.38s.
    h.runtime.projectiles.spawnHostileProjectile({
      ownerId: s0.enemies[0]!.id,
      origin: { x: s0.player.x + 20, y: s0.player.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 600,
      radiusPx: 18,
      baseDamage: 200,
    })
    h.stepSec(0.4, 0.05)
    const afterX1 = h.getSnap(true)
    expect(afterX1.player.hp).toBe(playerHpBefore)
    expect(afterX1.player.x).toBe(startPlayerX)
    expect(afterX1.player.y).toBe(startPlayerY)
    const hpAfterX1 = afterX1.enemies[0]!.hp
    expect(hpAfterX1).toBeLessThan(startEnemyHp)

    // Step to t=0.72s (>= 0.70s): X-slash #2 lands; Hero remains at castOrigin.
    h.stepSec(0.32, 0.04)
    const afterX2 = h.getSnap(true)
    expect(afterX2.player.x).toBe(startPlayerX)
    expect(afterX2.player.y).toBe(startPlayerY)
    const hpAfterX2 = afterX2.enemies[0]!.hp
    expect(hpAfterX2).toBeLessThan(hpAfterX1)

    // Step to t=0.92s (~0.88s): Hero reappears AT startPlayerX playing skill_nm_nhat_thiem_reappear with 0 melee damage!
    h.stepSec(0.2, 0.04)
    const reappearSnap = h.getSnap(true)
    expect(reappearSnap.player.x).toBe(startPlayerX)
    expect(reappearSnap.player.y).toBe(startPlayerY)
    expect(reappearSnap.player.activeAnimClip).toBe('skill_nm_nhat_thiem_reappear')
    expect(reappearSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_reappear_slash')).toBe(true)
    expect(reappearSnap.enemies[0]!.hp).toBe(hpAfterX2)
    expect(reappearSnap.activeProjectiles?.length).toBe(0)
    expect(reappearSnap.vfxEvents.some((ev) => ev.burstKind === 'nm_nhat_thiem_detonate')).toBe(false)

    // Step to t=1.12s (~1.08s): golden 24px blade-wave launches from startPlayerX; detonate has NOT fired while wave is mid-air!
    h.stepSec(0.2, 0.05)
    const midAirSnap = h.getSnap(true)
    expect(midAirSnap.player.x).toBe(startPlayerX)
    expect(midAirSnap.player.y).toBe(startPlayerY)
    expect(midAirSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_wave')).toBe(true)
    expect(midAirSnap.activeProjectiles?.length).toBe(1)
    expect(midAirSnap.enemies[0]!.hp).toBe(hpAfterX2)
    expect(midAirSnap.vfxEvents.some((ev) => ev.burstKind === 'nm_nhat_thiem_detonate')).toBe(false)

    // Step to t=1.47s (~1.40s): 420 px/s wave impacts target_east -> 3rd finisher hit + knockback + nm_nhat_thiem_detonate at target!
    const enemyXBeforeWaveHit = midAirSnap.enemies[0]!.x
    h.stepSec(0.35, 0.05)
    const impactSnap = h.getSnap(true)
    expect(impactSnap.player.x).toBe(startPlayerX)
    expect(impactSnap.player.y).toBe(startPlayerY)
    expect(impactSnap.enemies[0]!.hp).toBeLessThan(hpAfterX2)
    expect(impactSnap.enemies[0]!.x).toBeGreaterThan(enemyXBeforeWaveHit + 20)
    const detonateEv = impactSnap.vfxEvents.find((ev) => ev.burstKind === 'nm_nhat_thiem_detonate')
    expect(detonateEv).toBeDefined()
    expect(detonateEv?.vfx3d?.presetId).toBe('nm_nhat_thiem_detonate')
    expect(Math.hypot(detonateEv!.x - impactSnap.enemies[0]!.x, detonateEv!.y - impactSnap.enemies[0]!.y)).toBeLessThan(5)

    // Cancel harness: [Q] Parry mid-Stage 1 cancels Stage 2 wave launch and prevents nm_nhat_thiem_detonate!
    const hCancel = createNhienMocHarness({ mobs: [{ id: 'target_east', dx: 175, dy: 0 }] })
    hCancel.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hCancel.playerSlice, hCancel.worldSlice, hCancel.combatSlice, hCancel.getNowMs())
    hCancel.stepSec(0.1, 0.05)
    hCancel.runtime.dispatchCommand({ kind: 'parry' }, hCancel.playerSlice, hCancel.worldSlice, hCancel.combatSlice, hCancel.getNowMs())
    const parrySnap = hCancel.getSnap(true)
    expect(parrySnap.player.activeAnimClip).toBeUndefined()
    hCancel.stepSec(1.9, 0.05)
    const cancelFinal = hCancel.getSnap(true)
    expect(cancelFinal.activeProjectiles?.length).toBe(0)
    expect(cancelFinal.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_wave')).toBe(false)
    expect(cancelFinal.vfxEvents.some((ev) => ev.burstKind === 'nm_nhat_thiem_detonate')).toBe(false)
  })

  it('locks uninterruptibleAnim (~2.08s) on [4] Tu Bi Phap Tuong, lands all 6 distinct Phach Tuyet hits, syncs Khai Thien slam/fissure to f39 (1.625s), and reverts after 12s', () => {
    const roarStage = NHIEN_MOC_TU_BI_SKILLS.find((s) => s.skillId === 'nhien_moc_phan_thien_dao')!.stages[0]!
    expect(roarStage.animFrames).toBe(50)
    expect(roarStage.contactFrame).toBe(24)
    expect(roarStage.uninterruptibleAnim).toBe(true)

    const h = createNhienMocHarness({ mobs: [{ id: 'boss_east', dx: 82, dy: 0, tier: 'boss' }] })

    // Baseline unbuffed [1] damage sample (advancing past contactFrame 7/24 = 0.292s) & normal HUD skill slots.
    const beforeSnap = h.getSnap()
    expect(beforeSnap.player.weaponAuraKind).toBeUndefined()
    expect(beforeSnap.player.activeTransformBuffId).toBeUndefined()
    expect(beforeSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('tu_bi_dao_phap')
    expect(beforeSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('phuc_ma_lien_hoan_tram')

    const bossHp0 = beforeSnap.enemies[0]!.hp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.35, 0.05)
    const unbuffedDmg = bossHp0 - h.getSnap().enemies[0]!.hp
    expect(unbuffedDmg).toBeGreaterThan(0)

    // Cast [4] Ultimate -> locks full 50f/24fps (~2.083s) roar animation, enables golden_flame_blade & 1.85x amp!
    h.stepSec(0.85, 0.05)
    const castX = h.getSnap().player.x
    const castY = h.getSnap().player.y
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const ultSnap = h.getSnap(true)
    expect(ultSnap.player.activeAnimClip).toBe('skill_nm_tu_bi_roar')
    expect(ultSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_phap_tuong_roar')).toBe(true)
    expect(ultSnap.player.weaponAuraKind).toBe('golden_flame_blade')
    expect(ultSnap.player.groundAuraKind).toBe('swastika_golden')
    expect(ultSnap.player.activeTransformBuffId).toBe('nhien_moc_tu_bi_phap_tuong')
    expect(ultSnap.player.activeTransformBuffRemainingSec).toBeCloseTo(12.0, 1)
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('phach_tuyet_kim_dao')
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('khai_thien_xich_viem_hoang_kim')
    const passiveSlot = ultSnap.skillSlots.find((s) => s.slotId === 'agile')
    expect(passiveSlot?.skillId).toBe('kim_sat_thien_lien')
    expect(passiveSlot?.isPassive).toBe(true)
    expect(passiveSlot?.isReady).toBe(false)

    // At t=0.50s (< 2.083s): attempting [1] cast, movement, rest, or [Q] Parry MUST be ignored without interrupting skill_nm_tu_bi_roar!
    h.stepSec(0.5, 0.05)
    const staminaBeforeInterruptTry = h.getSnap().player.combatStamina
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.runtime.dispatchCommand({ kind: 'move_to_point', point: { x: castX + 180, y: castY } }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.runtime.dispatchCommand({ kind: 'toggle_rest', active: true }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.runtime.dispatchCommand({ kind: 'parry' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.1, 0.05)
    const midRoarSnap = h.getSnap()
    expect(midRoarSnap.player.activeAnimClip).toBe('skill_nm_tu_bi_roar')
    expect(midRoarSnap.player.x).toBe(castX)
    expect(midRoarSnap.player.y).toBe(castY)
    expect(midRoarSnap.player.combatStamina ?? 0).toBeGreaterThanOrEqual(staminaBeforeInterruptTry ?? 0)
    expect(midRoarSnap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBe(0)

    // Step 1.55s more (total 2.15s > 2.083s): roar animation completes cleanly; Passive [3] remains a no-op.
    h.stepSec(1.55, 0.05)
    const mpBeforePassive = h.getSnap().player.mp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(h.getSnap().player.mp).toBe(mpBeforePassive)

    // Cast Empowered [1] Phach Tuyet Kim Dao across all 3 stages -> verify 6 distinct hits at (0.16, 0.38 | 0.68, 0.90 | 1.20, 1.42s)!
    h.runtime.consumeTelemetryEvents()
    const flurryStartMs = h.getNowMs()
    const hpBeforeEmpAuto = h.getSnap().enemies[0]!.hp

    // Stage 1 at t=0.00s (0 immediate hit; pulses at 0.16s and 0.38s)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp1Snap = h.getSnap(true)
    expect(emp1Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_1')
    expect(emp1Snap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_phach_tuyet_1')).toBe(true)
    expect(emp1Snap.enemies[0]!.hp).toBe(hpBeforeEmpAuto)
    expect(emp1Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(0.52, 2)
    h.stepSec(0.52, 0.02)
    expect(hpBeforeEmpAuto - h.getSnap().enemies[0]!.hp).toBeGreaterThan(unbuffedDmg * 1.8)

    // Stage 2 at t=0.52s (pulses at 0.68s and 0.90s)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp2Snap = h.getSnap(true)
    expect(emp2Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_2')
    expect(emp2Snap.player.comboEntryMode).toBe('chained')
    expect(emp2Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(0.52, 2)
    h.stepSec(0.52, 0.02)

    // Stage 3 at t=1.04s (pulses at 1.20s and 1.42s; cycle cooldown 0.60 + 0.36 = 0.96s)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp3Snap = h.getSnap(true)
    expect(emp3Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_3')
    expect(emp3Snap.player.comboEntryMode).toBe('chained')
    expect(emp3Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeCloseTo(0.96, 2)
    h.stepSec(0.46, 0.02)

    const empFlurryHitTimesSec = h.runtime
      .consumeTelemetryEvents()
      .filter((ev) => ev.type === 'hit_resolved')
      .map((ev) => (ev.timestampMs - flurryStartMs) / 1000)
    expect(empFlurryHitTimesSec).toHaveLength(6)
    const expectedTimesSec = [0.16, 0.38, 0.68, 0.9, 1.2, 1.42]
    for (let i = 0; i < expectedTimesSec.length; i += 1) {
      expect(Math.abs(empFlurryHitTimesSec[i]! - expectedTimesSec[i]!)).toBeLessThanOrEqual(0.03)
    }

    // Cast Empowered [2] Khai Thien Xich Viem Hoang Kim -> 0 slam/ground-zone damage before f39 (1.625s), then slam + fissure right at 1.625s!
    const hpBeforeKhaiThien = h.getSnap().enemies[0]!.hp
    const breakBeforeKhaiThien = h.getSnap().enemies[0]!.breakGauge!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const empSpecCastSnap = h.getSnap(true)
    expect(empSpecCastSnap.player.activeAnimClip).toBe('skill_nm_khai_thien')
    expect(empSpecCastSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_khai_thien_cleave')).toBe(true)
    expect(empSpecCastSnap.activeGroundZones ?? []).toHaveLength(0)
    expect(empSpecCastSnap.enemies[0]!.hp).toBe(hpBeforeKhaiThien)

    // At 1.50s (< 1.58s wave launch & < 1.625s f39 slam): still 0 slam/fissure damage and 0 ground zones!
    h.stepSec(1.5, 0.05)
    expect(h.getSnap().activeGroundZones ?? []).toHaveLength(0)
    expect(h.getSnap().enemies[0]!.hp).toBe(hpBeforeKhaiThien)
    expect(h.getSnap().enemies[0]!.breakGauge).toBe(breakBeforeKhaiThien)

    // Step +0.14s (1.64s >= 39/24 = 1.625s): sky-cleave slam lands AND nm_khai_thien_fissure ground_zone spawns!
    h.stepSec(0.14, 0.02)
    const empSpecLandSnap = h.getSnap()
    expect(empSpecLandSnap.activeGroundZones?.some((z) => z.zoneVisualId === 'nm_khai_thien_fissure')).toBe(true)
    expect(empSpecLandSnap.enemies[0]!.hp).toBeLessThan(hpBeforeKhaiThien)
    expect(empSpecLandSnap.enemies[0]!.breakGauge).toBeLessThan(breakBeforeKhaiThien)

    // Step past 12.0s buff expiry -> aura clears and [1]/[2]/[3] revert cleanly to normal skills.
    h.stepSec(7.5, 0.2)
    const expiredSnap = h.getSnap()
    expect(expiredSnap.player.weaponAuraKind).toBeUndefined()
    expect(expiredSnap.player.groundAuraKind).toBeUndefined()
    expect(expiredSnap.player.activeTransformBuffId).toBeUndefined()
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('tu_bi_dao_phap')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('phuc_ma_lien_hoan_tram')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'agile')?.skillId).toBe('bat_dao_tram_anh')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'agile')?.isPassive).toBeUndefined()
  })

  it('pulls surrounding non-boss enemies inward on [4] Tu Bi Phap Tuong while strictly ignoring Bosses, and applies Stage 3 knockback only on the 6th hit', () => {
    const h = createNhienMocHarness({
      mobs: [
        { id: 'mob_west', dx: -210, dy: 0, tier: 'normal' },
        { id: 'mob_east', dx: 220, dy: 0, tier: 'normal' },
        { id: 'boss_east', dx: 190, dy: 0, tier: 'boss' },
      ],
    })
    const initEnemies = h.getSnap().enemies
    const westId = initEnemies.find((e) => e.x < h.origin.x - 100)!.id
    const eastMobId = initEnemies.find((e) => e.x > h.origin.x + 205)!.id
    const bossId = initEnemies.find((e) => e.tier === 'boss')!.id

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.72, 0.04)

    const pulledSnap = h.getSnap()
    const westAfter = pulledSnap.enemies.find((e) => e.id === westId)!
    const eastAfter = pulledSnap.enemies.find((e) => e.id === eastMobId)!
    const bossAfter = pulledSnap.enemies.find((e) => e.id === bossId)!
    expect(Math.hypot(westAfter.x - pulledSnap.player.x, westAfter.y - pulledSnap.player.y)).toBeLessThanOrEqual(75)
    expect(Math.hypot(eastAfter.x - pulledSnap.player.x, eastAfter.y - pulledSnap.player.y)).toBeLessThanOrEqual(75)
    expect(Math.hypot(bossAfter.x - pulledSnap.player.x, bossAfter.y - pulledSnap.player.y)).toBeGreaterThanOrEqual(160)

    // Finish 2.083s roar lock, select eastAfter, and verify Stage 3 applies knockback ONLY on Pulse 2 (6th hit)!
    h.stepSec(1.45, 0.05)
    h.runtime.dispatchCommand({ kind: 'select_target', actorId: eastMobId }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.52, 0.02)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.52, 0.02)
    const distToHero = (id: string) => {
      const s = h.getSnap()
      const e = s.enemies.find((m) => m.id === id)!
      return Math.hypot(e.x - s.player.x, e.y - s.player.y)
    }
    const distBeforeStage3 = distToHero(eastMobId)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.22, 0.02)
    const distAfterHit5 = distToHero(eastMobId)
    expect(Math.abs(distAfterHit5 - distBeforeStage3)).toBeLessThan(8)
    h.stepSec(0.24, 0.02)
    const distAfterHit6 = distToHero(eastMobId)
    expect(distAfterHit6).toBeGreaterThan(distAfterHit5 + 16)
  })

  it('enforces strict >= 1 HP non-lethal floor (Tu Bi Bat Sat) on direct hits, reactions, and DoTs while buff is active, then kills cleanly after expiry', () => {
    // Low-HP mob that would normally die in a single strike.
    const h = createNhienMocHarness({
      mobs: [{ id: 'fragile_mob', dx: 74, dy: 0, tier: 'normal' }],
      defaultMaxHpBonus: 1,
    })
    const mobId = h.getSnap().enemies[0]!.id

    // Activate [4] Tu Bi Phap Tuong (nonLethalFloorHp = 1 for 12.0s) and finish 2.083s uninterruptible roar.
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(2.15, 0.05)

    // Repeatedly blast with Empowered [2] (direct cleave + burning ground_zone + nm_khai_thien_burn DoT)
    // and Empowered [1] (triggers Metal+Fire hits & Hoa Khac Kim reactions!).
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.6, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(0.8, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    h.stepSec(2.0, 0.1)

    // Despite massive direct damage, ground-zone ticks, DoT ticks, and reactions, mob MUST survive at exact 1 HP!
    const midBuffSnap = h.getSnap()
    const survivor = midBuffSnap.enemies.find((e) => e.id === mobId)
    expect(survivor).toBeDefined()
    expect(survivor!.alive).toBe(true)
    expect(survivor!.hp).toBe(1)

    // Advance past 12.0s buff expiration (elapsed ~5.55s so far -> step 6.8s).
    h.stepSec(6.8, 0.2)
    expect(h.getSnap().player.activeTransformBuffId).toBeUndefined()
    expect(h.getSnap().enemies.find((e) => e.id === mobId)?.hp).toBe(1)

    // Now that Tu Bi Phap Tuong has ended, the very next basic strike kills the 1 HP mob cleanly at contactFrame!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(h.getSnap().enemies.find((e) => e.id === mobId)?.hp).toBe(1)
    h.stepSec(0.35, 0.05)
    const afterKillSnap = h.getSnap()
    expect(afterKillSnap.enemies.find((e) => e.id === mobId)).toBeUndefined()
  })

  it('enforces Lap Dia self-immortality, Khai Thien 5-wave cone proportional Kim Sat (1..5 stacks at dx=58/165/260), 75% resist bypass, and OOC restore', () => {
    // Part A: Lap Dia self-immortality vs lethal 9999-dmg enemy melee strike + hostile projectile!
    const lethalHarness = createNhienMocHarness({
      mobs: [{ id: 'lethal_boss', dx: 64, dy: 0, tier: 'boss', attackRangePx: 120 }],
      enemyStrength: 2800,
    })
    lethalHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate' },
      lethalHarness.playerSlice, lethalHarness.worldSlice, lethalHarness.combatSlice, lethalHarness.getNowMs(),
    )
    const bossId = lethalHarness.getSnap().enemies[0]!.id
    lethalHarness.runtime.projectiles.spawnHostileProjectile({
      ownerId: bossId, origin: { x: lethalHarness.origin.x + 20, y: lethalHarness.origin.y },
      aimAngleRad: Math.PI, speedPxPerSec: 600, radiusPx: 22, baseDamage: 9999,
    })
    lethalHarness.stepSec(1.2, 0.05)
    const lapDiaSnap = lethalHarness.getSnap()
    expect(lapDiaSnap.player.alive).toBe(true)
    expect(lapDiaSnap.player.hp).toBe(1)

    // Part B: 5-wave cone (radiusPx=26) proportional Kim Sat (close dx=58 -> 5, mid dx=165 -> 3, far dx=260 -> 1) + OOC restore!
    const dummyHarness = createNhienMocHarness({
      mobs: [
        { id: 'near_dummy', dx: 58, dy: 0, tier: 'normal', isImmortalDummy: true },
        { id: 'mid_dummy', dx: 165, dy: 0, tier: 'normal', isImmortalDummy: true },
        { id: 'far_dummy', dx: 260, dy: 0, tier: 'normal', isImmortalDummy: true },
      ],
      defaultMaxHpBonus: 10_000,
    })
    const initEnemies = dummyHarness.getSnap().enemies
    const nearId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 58)) < 4)!.id
    const midId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 165)) < 4)!.id
    const farId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 260)) < 4)!.id
    const baseMaxHp = initEnemies.find((e) => e.id === nearId)!.maxHp
    dummyHarness.runtime.dispatchCommand(
      { kind: 'select_target', actorId: nearId },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )

    // Activate [4] (contactFrame=24 -> 1.00s roar wave hits all 3 dummies with 1 stack),
    // then step 3.6s so roar lock finishes AND dummy 3.5s OOC clears the roar stack while 7.35s of Phap Tuong remains!
    dummyHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate' },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs).toBeUndefined()
    dummyHarness.stepSec(1.05, 0.05)
    const afterRoarNear = dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!
    expect(afterRoarNear.activeDebuffs).toEqual([
      { debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks: 1, maxStacks: 5, completed: false, maxHpReductionPercent: 5 },
    ])
    expect(afterRoarNear.maxHp).toBe(Math.round(baseMaxHp * 0.95))
    dummyHarness.stepSec(3.6, 0.1)
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs).toBeUndefined()
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === midId)!.activeDebuffs).toBeUndefined()
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === farId)!.activeDebuffs).toBeUndefined()

    // Cast Empowered [2] Khai Thien -> suppressPrimaryMaxHpShred keeps all dummies at 0 stacks until delaySec=1.58s cone launch!
    dummyHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'special' },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs).toBeUndefined()
    expect(dummyHarness.getSnap().activeProjectiles?.length).toBe(0)

    // Step 1.45s (< 1.58s): still 0 cone projectiles and 0 stacks.
    dummyHarness.stepSec(1.45, 0.05)
    expect(dummyHarness.getSnap().activeProjectiles?.length).toBe(0)
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs).toBeUndefined()

    // Step 0.20s (total 1.65s > 1.58s): 5 vertical blade waves launch in a 52-deg cone!
    dummyHarness.stepSec(0.2, 0.05)
    const launchSnap = dummyHarness.getSnap(true)
    const verticalWaves = (launchSnap.activeProjectiles ?? []).filter(
      (p) => p.vfx3d?.presetId === 'nm_khai_thien_vertical_wave',
    )
    expect(verticalWaves).toHaveLength(5)

    // Step 0.85s so all 5 waves cross the entire 360px cone!
    dummyHarness.stepSec(0.85, 0.05)
    const afterWavesSnap = dummyHarness.getSnap()
    const nearAfter = afterWavesSnap.enemies.find((e) => e.id === nearId)!
    const midAfter = afterWavesSnap.enemies.find((e) => e.id === midId)!
    const farAfter = afterWavesSnap.enemies.find((e) => e.id === farId)!
    expect(nearAfter.activeDebuffs?.[0]).toEqual({
      debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks: 5, maxStacks: 5, completed: true, maxHpReductionPercent: 25,
    })
    expect(nearAfter.maxHp).toBe(Math.round(baseMaxHp * 0.75))
    expect(midAfter.activeDebuffs?.[0]).toEqual({
      debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks: 3, maxStacks: 5, completed: false, maxHpReductionPercent: 15,
    })
    expect(midAfter.maxHp).toBe(Math.round(baseMaxHp * 0.85))
    expect(farAfter.activeDebuffs?.[0]).toEqual({
      debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks: 1, maxStacks: 5, completed: false, maxHpReductionPercent: 5,
    })
    expect(farAfter.maxHp).toBe(Math.round(baseMaxHp * 0.95))

    // Law #3 guard: jumping wall-clock nowMs by +10s during a 0.05s sim tick MUST NOT clear Kim Sat prematurely!
    dummyHarness.runtime.tick(0.05, dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs() + 10_000)
    const afterWallJump = dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!
    expect(afterWallJump.activeDebuffs?.[0]?.stacks).toBe(5)
    expect(afterWallJump.maxHp).toBe(Math.round(baseMaxHp * 0.75))

    // Step 8s of sim time with no attacks (fissure ends at 3.0s, then >= 3.5s OOC) -> dummy clears Kim Sat and restores 100% Max HP!
    dummyHarness.stepSec(8.0, 0.2)
    const restored = dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!
    expect(restored.activeDebuffs).toBeUndefined()
    expect(restored.maxHp).toBe(baseMaxHp)
    expect(restored.hp).toBe(baseMaxHp)

    // Part C: Unresistable 5-wave close-range (dx=58) Khai Thien bypasses 75% ailmentResistPercent -> instant 5/5 (-25%)!
    const resistHarness = createNhienMocHarness({
      mobs: [{ id: 'high_resist_dummy', dx: 58, dy: 0, tier: 'boss', isImmortalDummy: true }],
      defaultMaxHpBonus: 10_000,
    })
    const highResistEnemy = (resistHarness.runtime as unknown as { enemies: Array<{ combatEntity: { stats: { ailmentResistPercent: number }; maxHp: number } }> }).enemies[0]!
    highResistEnemy.combatEntity.stats.ailmentResistPercent = 0.75
    const resistBaseMaxHp = highResistEnemy.combatEntity.maxHp
    resistHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate' },
      resistHarness.playerSlice, resistHarness.worldSlice, resistHarness.combatSlice, resistHarness.getNowMs(),
    )
    resistHarness.stepSec(2.15, 0.05)
    resistHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'special' },
      resistHarness.playerSlice, resistHarness.worldSlice, resistHarness.combatSlice, resistHarness.getNowMs(),
    )
    resistHarness.stepSec(2.1, 0.05)
    expect(highResistEnemy.combatEntity.maxHp).toBe(Math.round(resistBaseMaxHp * 0.75))
    expect(resistHarness.getSnap().enemies[0]!.activeDebuffs?.[0]?.completed).toBe(true)
  })
})
