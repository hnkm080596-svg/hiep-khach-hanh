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

    // With Cuu Hoan Gioi Dao saber equipped, [1] chains 3 stages tightly.
    const h = createNhienMocHarness({ equipSaber: true })
    expect(h.getSnap().player.equippedWeaponType).toBe('saber')

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s1 = h.getSnap(true)
    expect(s1.player.activeAnimClip).toBe('attack_nm_tu_bi_1')
    expect(s1.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_1')).toBe(true)
    expect(s1.enemies[0]!.breakGauge).toBe(100 - 12)

    h.stepSec(0.5, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s2 = h.getSnap(true)
    expect(s2.player.activeAnimClip).toBe('attack_nm_tu_bi_2')
    expect(s2.player.comboEntryMode).toBe('chained')
    expect(s2.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_2')).toBe(true)
    expect(s2.enemies[0]!.breakGauge).toBe(100 - 12 - 14)

    h.stepSec(0.4, 0.05)
    const enemyXBeforeHit3 = h.getSnap().enemies[0]!.x
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s3 = h.getSnap(true)
    expect(s3.player.activeAnimClip).toBe('attack_nm_tu_bi_3')
    expect(s3.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_slash_3')).toBe(true)
    expect(s3.enemies[0]!.breakGauge).toBe(100 - 12 - 14 - 22)
    expect(s3.enemies[0]!.x).toBeGreaterThan(enemyXBeforeHit3 + 12)
    expect(s3.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeGreaterThan(1.5)
  })

  it('executes Normal [2] Nhien Moc Dao Khi as ONE single slash (75% melee cleave) releasing 25% piercing wave at delaySec=0.22', () => {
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

    // Single-stage cast (t=0): immediate 75% melee cleave hits front_mob; wave waits for delaySec=0.22 peak!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const meleeSnap = h.getSnap(true)
    expect(meleeSnap.player.activeAnimClip).toBe('skill_nm_nhat_thiem_reappear')
    expect(meleeSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_melee_cleave')).toBe(true)
    expect(meleeSnap.activeProjectiles?.length).toBe(0)
    const frontMeleeDmg = frontHp0 - meleeSnap.enemies.find((e) => e.id === frontId)!.hp
    expect(frontMeleeDmg).toBeGreaterThan(0)
    expect(meleeSnap.enemies.find((e) => e.id === frontId)!.breakGauge).toBe(100 - 24)
    expect(meleeSnap.enemies.find((e) => e.id === backId)!.hp).toBe(backHp0)

    // At t=0.15s (< 0.22s): wave has NOT spawned yet.
    h.stepSec(0.15, 0.05)
    expect(h.getSnap().activeProjectiles?.length).toBe(0)

    // Step to t=0.25s (>= 0.22s): same single slash clip releases 1 piercing crescent wave without restarting animation!
    h.stepSec(0.1, 0.05)
    const releaseSnap = h.getSnap(true)
    expect(releaseSnap.player.activeAnimClip).toBe('skill_nm_nhat_thiem_reappear')
    expect(releaseSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_bat_phuong_wave')).toBe(true)
    expect(releaseSnap.activeProjectiles?.length).toBe(1)

    // Step 0.85s so the 360 px/s piercing wave slices through BOTH front_mob and back_mob.
    h.stepSec(0.85, 0.05)
    const afterSnap = h.getSnap()
    const backWaveDmg = backHp0 - afterSnap.enemies.find((e) => e.id === backId)!.hp
    expect(backWaveDmg).toBeGreaterThan(0)
    expect(frontMeleeDmg).toBeGreaterThan(backWaveDmg * 2.0)
    expect(afterSnap.enemies.find((e) => e.id === backId)!.activeSeals.some((seal) => seal.element === 'fire')).toBe(true)
  })

  it('executes [3] Tu Bi Nhat Thiem (0.50s I-frame, 2x X-cross, reappear cleave, return-to-origin after 0.72s) and cancels cleanly on [Q] Parry', () => {
    const h = createNhienMocHarness({ mobs: [{ id: 'target_east', dx: 155, dy: 0 }] })
    const startPlayerX = h.getSnap().player.x
    const startPlayerY = h.getSnap().player.y
    const startEnemyHp = h.getSnap().enemies[0]!.hp
    const playerHpBefore = h.getSnap().player.hp

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const s1 = h.getSnap(true)
    expect(s1.player.activeAnimClip).toBe('skill_nm_nhat_thiem_dash')
    expect(s1.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_x_cross')).toBe(true)
    expect(s1.player.iFrameRemainingSec).toBeCloseTo(0.5, 2)
    expect(s1.player.x).toBeGreaterThan(startPlayerX + 70)
    expect(s1.player.x).toBeLessThan(s1.enemies[0]!.x)
    const hpAfterFirstX = s1.enemies[0]!.hp
    expect(hpAfterFirstX).toBeLessThan(startEnemyHp)

    // Hostile bolt during 0.50s I-frame deals 0 damage.
    h.runtime.projectiles.spawnHostileProjectile({
      ownerId: s1.enemies[0]!.id,
      origin: { x: s1.player.x + 20, y: s1.player.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 600,
      radiusPx: 18,
      baseDamage: 200,
    })
    h.stepSec(0.38, 0.05)
    const afterSecondX = h.getSnap()
    expect(afterSecondX.player.hp).toBe(playerHpBefore)
    expect(afterSecondX.enemies[0]!.hp).toBeLessThan(hpAfterFirstX)

    // Step past Stage 1 duration (24/24 = 1.00s) -> Stage 2 reappear horizontal cleave detonates and arms 0.72s return-to-origin!
    const hpBeforeDetonate = afterSecondX.enemies[0]!.hp
    h.stepSec(0.68, 0.05)
    const s2 = h.getSnap(true)
    expect(s2.player.activeAnimClip).toBe('skill_nm_nhat_thiem_reappear')
    expect(s2.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_detonate')).toBe(true)
    expect(s2.enemies[0]!.hp).toBeLessThan(hpBeforeDetonate)
    expect(s2.player.x).toBeGreaterThan(startPlayerX + 70)

    // Step 0.50s (< 0.72s) -> Hero is still at the struck target; step 0.30s (total 0.80s > 0.72s) -> Hero returns to pre-cast origin!
    h.stepSec(0.5, 0.05)
    expect(h.getSnap().player.x).toBeGreaterThan(startPlayerX + 70)
    h.stepSec(0.3, 0.05)
    const returnedSnap = h.getSnap(true)
    expect(Math.hypot(returnedSnap.player.x - startPlayerX, returnedSnap.player.y - startPlayerY)).toBeLessThan(2)
    expect(
      returnedSnap.vfxEvents.some(
        (ev) => ev.burstKind === 'nm_nhat_thiem_return' && (ev.fromX ?? 0) > startPlayerX + 70,
      ),
    ).toBe(true)

    // Cancel harness A: [Q] Parry mid-Stage 1 cancels Stage 2 cleave AND return-to-origin!
    const hCancel = createNhienMocHarness({ mobs: [{ id: 'target_east', dx: 145, dy: 0 }] })
    hCancel.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hCancel.playerSlice, hCancel.worldSlice, hCancel.combatSlice, hCancel.getNowMs())
    hCancel.stepSec(0.1, 0.05)
    hCancel.runtime.dispatchCommand({ kind: 'parry' }, hCancel.playerSlice, hCancel.worldSlice, hCancel.combatSlice, hCancel.getNowMs())
    const parrySnap = hCancel.getSnap(true)
    expect(parrySnap.player.activeAnimClip).toBeUndefined()
    hCancel.stepSec(1.9, 0.05)
    const cancelEvs = hCancel.getSnap(true).vfxEvents
    expect(cancelEvs.some((ev) => ev.vfx3d?.presetId === 'nm_nhat_thiem_detonate')).toBe(false)
    expect(cancelEvs.some((ev) => ev.burstKind === 'nm_nhat_thiem_return')).toBe(false)

    // Cancel harness B: [Q] Parry AFTER Stage 2 lands cancels pending 0.72s return-to-origin cleanly!
    const hCancelReturn = createNhienMocHarness({ mobs: [{ id: 'target_east', dx: 155, dy: 0 }] })
    const startX2 = hCancelReturn.getSnap().player.x
    hCancelReturn.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hCancelReturn.playerSlice, hCancelReturn.worldSlice, hCancelReturn.combatSlice, hCancelReturn.getNowMs())
    hCancelReturn.stepSec(1.1, 0.05)
    expect(hCancelReturn.getSnap().player.x).toBeGreaterThan(startX2 + 70)
    hCancelReturn.runtime.dispatchCommand({ kind: 'parry' }, hCancelReturn.playerSlice, hCancelReturn.worldSlice, hCancelReturn.combatSlice, hCancelReturn.getNowMs())
    hCancelReturn.stepSec(0.9, 0.05)
    const stayedSnap = hCancelReturn.getSnap(true)
    expect(stayedSnap.player.x).toBeGreaterThan(startX2 + 70)
    expect(stayedSnap.vfxEvents.some((ev) => ev.burstKind === 'nm_nhat_thiem_return')).toBe(false)
  })

  it('activates [4] Tu Bi Phap Tuong (50f/f24 roar, 1.85x amp, blistering 0.28/0.26/0.36s Phach Tuyet flurry, dynamic [1]/[2]/[3]) and reverts after 12s', () => {
    const roarStage = NHIEN_MOC_TU_BI_SKILLS.find((s) => s.skillId === 'nhien_moc_phan_thien_dao')!.stages[0]!
    expect(roarStage.animFrames).toBe(50)
    expect(roarStage.contactFrame).toBe(24)

    const h = createNhienMocHarness({ mobs: [{ id: 'boss_east', dx: 82, dy: 0, tier: 'boss' }] })

    // Baseline unbuffed [1] damage sample & normal HUD skill slots.
    const beforeSnap = h.getSnap()
    expect(beforeSnap.player.weaponAuraKind).toBeUndefined()
    expect(beforeSnap.player.activeTransformBuffId).toBeUndefined()
    expect(beforeSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('tu_bi_dao_phap')
    expect(beforeSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('phuc_ma_lien_hoan_tram')

    const bossHp0 = beforeSnap.enemies[0]!.hp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const unbuffedDmg = bossHp0 - h.getSnap().enemies[0]!.hp
    expect(unbuffedDmg).toBeGreaterThan(0)

    // Cast [4] Ultimate -> transforms [1] & [2], enables golden_flame_blade aura & 1.85x multiplier!
    h.stepSec(1.2, 0.1)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const ultSnap = h.getSnap(true)
    expect(ultSnap.player.activeAnimClip).toBe('skill_nm_tu_bi_roar')
    expect(ultSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_tu_bi_phap_tuong_roar')).toBe(true)
    expect(ultSnap.player.weaponAuraKind).toBe('golden_flame_blade')
    expect(ultSnap.player.groundAuraKind).toBe('swastika_golden')
    expect(ultSnap.player.activeTransformBuffId).toBe('nhien_moc_tu_bi_phap_tuong')
    expect(ultSnap.player.activeTransformBuffRemainingSec).toBeCloseTo(12.0, 1)
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('phach_tuyet_kim_dao')
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'auto')?.nameKey).toBe('skills.phach_tuyet_kim_dao.name')
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('khai_thien_xich_viem_hoang_kim')
    expect(ultSnap.skillSlots.find((s) => s.slotId === 'special')?.nameKey).toBe('skills.khai_thien_xich_viem_hoang_kim.name')
    const passiveSlot = ultSnap.skillSlots.find((s) => s.slotId === 'agile')
    expect(passiveSlot?.skillId).toBe('kim_sat_thien_lien')
    expect(passiveSlot?.isPassive).toBe(true)
    expect(passiveSlot?.isReady).toBe(false)

    // Attempting to cast Passive [3] kim_sat_thien_lien is a clean no-op (0 MP spent, no dash anim).
    const mpBeforePassive = ultSnap.player.mp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const afterPassiveAttempt = h.getSnap()
    expect(afterPassiveAttempt.player.mp).toBe(mpBeforePassive)
    expect(afterPassiveAttempt.player.activeAnimClip).toBe('skill_nm_tu_bi_roar')

    // Cast Empowered [1] Phach Tuyet Kim Dao -> blistering 0.28s -> 0.26s -> 0.66s cycle + 0.10s 2-hit flurry + 1.85x amp!
    const hpBeforeEmpAuto = h.getSnap().enemies[0]!.hp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp1Snap = h.getSnap(true)
    expect(emp1Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_1')
    expect(emp1Snap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_phach_tuyet_1')).toBe(true)
    expect(emp1Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeLessThanOrEqual(0.3)
    const hpAfterPulse1 = emp1Snap.enemies[0]!.hp
    h.stepSec(0.15, 0.05)
    const hpAfterPulse2 = h.getSnap().enemies[0]!.hp
    expect(hpAfterPulse2).toBeLessThan(hpAfterPulse1)
    expect(hpBeforeEmpAuto - hpAfterPulse2).toBeGreaterThan(unbuffedDmg * 1.8)

    // Chain Stage 2 after 0.15s more (total 0.30s >= 0.28s) and Stage 3 after 0.28s (>= 0.26s)!
    h.stepSec(0.15, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp2Snap = h.getSnap(true)
    expect(emp2Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_2')
    expect(emp2Snap.player.comboEntryMode).toBe('chained')
    expect(emp2Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec).toBeLessThanOrEqual(0.28)

    h.stepSec(0.28, 0.04)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const emp3Snap = h.getSnap(true)
    expect(emp3Snap.player.activeAnimClip).toBe('attack_nm_phach_tuyet_3')
    expect(emp3Snap.player.comboEntryMode).toBe('chained')
    const stage3Cd = emp3Snap.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec ?? 99
    expect(stage3Cd).toBeGreaterThan(0.5)
    expect(stage3Cd).toBeLessThan(0.75)

    // Cast Empowered [2] Khai Thien Xich Viem Hoang Kim -> sky-cleave + ground_zone fissure!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const empSpecSnap = h.getSnap(true)
    expect(empSpecSnap.player.activeAnimClip).toBe('skill_nm_khai_thien')
    expect(empSpecSnap.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'nm_khai_thien_cleave')).toBe(true)
    expect(empSpecSnap.activeGroundZones?.some((z) => z.zoneVisualId === 'nm_khai_thien_fissure')).toBe(true)

    // Step past 12.0s buff expiry -> aura clears and [1]/[2]/[3] revert cleanly to normal skills.
    h.stepSec(12.1, 0.2)
    const expiredSnap = h.getSnap()
    expect(expiredSnap.player.weaponAuraKind).toBeUndefined()
    expect(expiredSnap.player.groundAuraKind).toBeUndefined()
    expect(expiredSnap.player.activeTransformBuffId).toBeUndefined()
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'auto')?.skillId).toBe('tu_bi_dao_phap')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'special')?.skillId).toBe('phuc_ma_lien_hoan_tram')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'agile')?.skillId).toBe('bat_dao_tram_anh')
    expect(expiredSnap.skillSlots.find((s) => s.slotId === 'agile')?.isPassive).toBeUndefined()
  })

  it('enforces strict >= 1 HP non-lethal floor (Tu Bi Bat Sat) on direct hits, reactions, and DoTs while buff is active, then kills cleanly after expiry', () => {
    // Low-HP mob that would normally die in a single strike.
    const h = createNhienMocHarness({
      mobs: [{ id: 'fragile_mob', dx: 74, dy: 0, tier: 'normal' }],
      defaultMaxHpBonus: 1,
    })
    const mobId = h.getSnap().enemies[0]!.id

    // Activate [4] Tu Bi Phap Tuong (nonLethalFloorHp = 1 for 12.0s).
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'ultimate' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())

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

    // Advance past 12.0s buff expiration (elapsed ~3.4s so far -> step 9.0s).
    h.stepSec(9.0, 0.2)
    expect(h.getSnap().player.activeTransformBuffId).toBeUndefined()
    expect(h.getSnap().enemies.find((e) => e.id === mobId)?.hp).toBe(1)

    // Now that Tu Bi Phap Tuong has ended, the very next basic strike kills the 1 HP mob cleanly!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    const afterKillSnap = h.getSnap()
    expect(afterKillSnap.enemies.find((e) => e.id === mobId)).toBeUndefined()
  })

  it('enforces Lap Dia self-immortality, Khai Thien 5-wave cone proportional Kim Sat (1..5 stacks + completed/maxHpReductionPercent), 75% resist bypass, and OOC restore', () => {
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

    // Part B: 5-wave cone proportional Kim Sat (point-blank=5, mid=3, far=1) + completed & maxHpReductionPercent + OOC restore!
    const dummyHarness = createNhienMocHarness({
      mobs: [
        { id: 'near_dummy', dx: 48, dy: 0, tier: 'normal', isImmortalDummy: true },
        { id: 'mid_dummy', dx: 165, dy: 0, tier: 'normal', isImmortalDummy: true },
        { id: 'far_dummy', dx: 260, dy: 0, tier: 'normal', isImmortalDummy: true },
      ],
      defaultMaxHpBonus: 10_000,
    })
    const initEnemies = dummyHarness.getSnap().enemies
    const nearId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 48)) < 4)!.id
    const midId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 165)) < 4)!.id
    const farId = initEnemies.find((e) => Math.abs(e.x - (dummyHarness.origin.x + 260)) < 4)!.id
    const baseMaxHp = initEnemies.find((e) => e.id === nearId)!.maxHp
    dummyHarness.runtime.dispatchCommand(
      { kind: 'select_target', actorId: nearId },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )

    // Activate [4] -> roar lands 1 stack on near_dummy (r=155), 0 stacks on mid/far dummies!
    dummyHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate' },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )
    const afterRoarNear = dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!
    expect(afterRoarNear.activeDebuffs).toEqual([
      { debuffId: 'kim_sat', visualKind: 'lotus_five_petal', stacks: 1, maxStacks: 5, completed: false, maxHpReductionPercent: 5 },
    ])
    expect(afterRoarNear.maxHp).toBe(Math.round(baseMaxHp * 0.95))
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === midId)!.activeDebuffs).toBeUndefined()
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === farId)!.activeDebuffs).toBeUndefined()

    // Cast Empowered [2] Khai Thien -> suppressPrimaryMaxHpShred keeps near_dummy at 1 stack until delaySec=1.58s cone launch!
    dummyHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'special' },
      dummyHarness.playerSlice, dummyHarness.worldSlice, dummyHarness.combatSlice, dummyHarness.getNowMs(),
    )
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs?.[0]?.stacks).toBe(1)
    expect(dummyHarness.getSnap().activeProjectiles?.length).toBe(0)

    // Step 1.45s (< 1.58s): ground-zone ticks also suppress Kim Sat shred; still 0 cone projectiles.
    dummyHarness.stepSec(1.45, 0.05)
    expect(dummyHarness.getSnap().activeProjectiles?.length).toBe(0)
    expect(dummyHarness.getSnap().enemies.find((e) => e.id === nearId)!.activeDebuffs?.[0]?.stacks).toBe(1)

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

    // Part C: Unresistable 5-wave point-blank Khai Thien bypasses 75% ailmentResistPercent -> instant 5/5 (-25%)!
    const resistHarness = createNhienMocHarness({
      mobs: [{ id: 'high_resist_dummy', dx: 48, dy: 0, tier: 'boss', isImmortalDummy: true }],
      defaultMaxHpBonus: 10_000,
    })
    const highResistEnemy = (resistHarness.runtime as unknown as { enemies: Array<{ combatEntity: { stats: { ailmentResistPercent: number }; maxHp: number } }> }).enemies[0]!
    highResistEnemy.combatEntity.stats.ailmentResistPercent = 0.75
    const resistBaseMaxHp = highResistEnemy.combatEntity.maxHp
    resistHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'ultimate' },
      resistHarness.playerSlice, resistHarness.worldSlice, resistHarness.combatSlice, resistHarness.getNowMs(),
    )
    resistHarness.runtime.dispatchCommand(
      { kind: 'cast_skill', slotId: 'special' },
      resistHarness.playerSlice, resistHarness.worldSlice, resistHarness.combatSlice, resistHarness.getNowMs(),
    )
    resistHarness.stepSec(2.1, 0.05)
    expect(highResistEnemy.combatEntity.maxHp).toBe(Math.round(resistBaseMaxHp * 0.75))
    expect(resistHarness.getSnap().enemies[0]!.activeDebuffs?.[0]?.completed).toBe(true)
  })
})
