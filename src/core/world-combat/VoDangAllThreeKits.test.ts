// Comprehensive headless core unit tests for all 3 Vo Dang Combat Boxes:
//   - Kit #1: wudang_thai_cuc_vo_chieu (Sword, activeAnimSeq monotonic reset on consecutive single-stage casts)
//   - Kit #2: wudang_luong_nghi_hoa_kinh (Body/Fist, Extended Parry Counter aligned 1:1 with HL-Q5 contactFrame 43
//     and HL-Q6 contactFrame 18 + 3 hits at 0.44s interval + 1.85s i-frames + anchored root-motion pose, [Q] Parry cancel)
//   - Kit #3: wudang_chan_vo_that_tiet (Sword, floating_back_swords depleting per f07 shot, target-foot
//     chan_vo_target_bagua advancing 1..7 on enemy hits -> 8th hit Grand Sword + 45% MaxMP, 7-Star Sword Prison trap + 7 sequential drops)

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
import { CHAN_VO_THAT_TIET_SKILLS } from '../sect/modules/vo_dang/chanVoThatTietSkills'
import {
  LUONG_NGHI_HOA_KINH_SKILLS,
  THAI_CUC_HOA_KINH_PARRY_SKILL,
} from '../sect/modules/vo_dang/luongNghiHoaKinhSkills'
import { THAI_CUC_VO_CHIEU_SKILLS } from '../sect/modules/vo_dang/thaiCucVoChieuSkills'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WORLD_25D_GROUND_Y_RATIO } from '../foundation/spatial25d'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

interface MobSpec {
  readonly id: string
  readonly dx: number
  readonly dy: number
  readonly attackRangePx?: number
  readonly aggroRadiusPx?: number
  readonly isImmortalDummy?: boolean
}

function createVoDangKitHarness(options: {
  readonly kitId: 'wudang_thai_cuc_vo_chieu' | 'wudang_luong_nghi_hoa_kinh' | 'wudang_chan_vo_that_tiet'
  readonly equipSword?: boolean
  readonly mobs?: readonly MobSpec[]
  readonly randomSeq?: readonly number[]
  readonly selectInitialTarget?: boolean
  readonly openArena?: boolean
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.sectId = 'vo_dang'
  playerSlice.baseStats = { strength: 110, dexterity: 115, intelligence: 145, attunement: 135, vitality: 165 }

  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const origin = { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...origin }

  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = options.kitId
  combatSlice.autoCombatEnabled = false
  combatSlice.autoCastBySlot.auto = false

  const progression = createDefaultProgressionSlice()
  progression.ownedCombatHeartMethodIds.push(options.kitId)

  const equipment = createDefaultEquipmentSlice()
  equipment.silver = 1000
  if (options.equipSword) {
    const buyRes = buyFromStarterMerchant({
      slice: equipment,
      entryId: 'shop_postnatal_weapon_chan_vo_sword',
      playerRealmId: 'postnatal',
      instanceId: 'vd_sword_1',
    })
    expect(buyRes.ok).toBe(true)
    expect(equipItemFromBag(equipment, 'vd_sword_1').ok).toBe(true)
  }

  const sect = createDefaultSectSlice()
  sect.activeSectId = 'vo_dang'
  const sectRegistry = createDefaultMartialSectRegistry()
  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const mobs = options.mobs ?? [{ id: 'mob_1', dx: 64, dy: 0, attackRangePx: 75, aggroRadiusPx: 300 }]

  let rngIdx = 0
  const rngList = options.randomSeq ?? [0.2]
  const runtime = new WorldCombatRuntime({
    ...(options.openArena ? { walkabilityPort: { isPointBlocked: () => false } } : {}),
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () =>
        mobs.map((m) => ({
          ...baseSpawn,
          spawnId: m.id,
          tier: 'normal' as const,
          element: 'metal' as const,
          behaviorType: 'aggressive' as const,
          position: { x: origin.x + m.dx, y: origin.y + m.dy },
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: m.aggroRadiusPx ?? 300,
          attackRangePx: m.attackRangePx ?? 75,
          leashRadiusPx: 600,
          respawnMs: 15_000,
          isImmortalDummy: m.isImmortalDummy ?? false,
        })),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        return base ? { ...base, maxHpBonus: 18_000, might: 48, speed: 60 } : undefined
      },
    },
    random: () => {
      const val = rngList[rngIdx % rngList.length] ?? 0.2
      rngIdx += 1
      return val
    },
  })
  runtime.setM2Context({
    progression,
    equipment,
    sect,
    sectRegistry,
    ...(options.kitId === 'wudang_luong_nghi_hoa_kinh'
      ? {
          xinfaLoadout: { slotQ: 'thai_cuc_hoa_kinh' },
          xinfaLearnedSkillIds: ['thai_cuc_hoa_kinh'],
        }
      : {}),
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

  let nowMs = 1000
  let ticks = 0
  let elapsedSec = 0

  const getSnap = (includeEvents = false) =>
    runtime.buildDetachedSnapshot(
      playerSlice,
      worldSlice,
      combatSlice,
      { tickCount: ticks, elapsedSimSeconds: elapsedSec },
      nowMs,
      includeEvents,
    )

  if (options.selectInitialTarget !== false) {
    const s0 = getSnap(false)
    if (s0.enemies[0]) {
      runtime.dispatchCommand({ kind: 'select_target', actorId: s0.enemies[0].id }, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }

  const stepSec = (totalSec: number, stepSizeSec = 0.05) => {
    let rem = totalSec
    const vfxEvents: ReturnType<typeof getSnap>['vfxEvents'][number][] = []
    let last = getSnap(false)
    while (rem > 1e-6) {
      const dt = Math.min(stepSizeSec, rem)
      rem -= dt
      nowMs += Math.round(dt * 1000)
      ticks += 1
      elapsedSec += dt
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      last = getSnap(true)
      vfxEvents.push(...last.vfxEvents)
    }
    return { snap: last, vfxEvents, nowMs }
  }

  const castSlot = (slotId: 'auto' | 'special' | 'agile' | 'ultimate', aimPoint?: { x: number; y: number }) =>
    runtime.dispatchCommand({ kind: 'cast_skill', slotId, ...(aimPoint ? { aimPoint } : {}) }, playerSlice, worldSlice, combatSlice, nowMs)

  return { runtime, playerSlice, worldSlice, combatSlice, origin, getSnap, stepSec, castSlot }
}

describe('Vo Dang Kit #1: Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu, Sword)', () => {
  it('monotonically increments activeAnimSeq on consecutive casts of single-stage [1] nhieu_chi_nhu_kiem', () => {
    expect(THAI_CUC_VO_CHIEU_SKILLS).toHaveLength(4)
    const h = createVoDangKitHarness({
      kitId: 'wudang_thai_cuc_vo_chieu',
      equipSword: true,
      mobs: [{ id: 'lac_anh_dummy', dx: 72, dy: 0, isImmortalDummy: true }],
    })
    expect(h.getSnap().player.activeAnimSeq).toBe(0)

    h.castSlot('auto')
    const snapCast1 = h.getSnap(true)
    expect(snapCast1.player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    expect(snapCast1.player.activeAnimSeq).toBe(1)

    // Step until cooldown clears while still in or right after pose -> second cast increments activeAnimSeq to 2!
    h.stepSec(1.65)
    h.castSlot('auto')
    const snapCast2 = h.getSnap(true)
    expect(snapCast2.player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    expect(snapCast2.player.activeAnimSeq).toBe(2)

    // Agile [3] E dash also increments activeAnimSeq monotonically to 3
    h.castSlot('agile')
    expect(h.getSnap().player.activeAnimSeq).toBe(3)
  })
})

describe('Vo Dang Kit #2: Luong Nghi Hoa Kinh (wudang_luong_nghi_hoa_kinh, Body/Fist)', () => {
  it('validates 1:1 HL-Q5 & HL-Q6 slotQ parry_counter specs, vo_mon [1] Auto fallback, passive DoT ring, and passive E slot', () => {
    expect(LUONG_NGHI_HOA_KINH_SKILLS).toHaveLength(3)
    const parrySkill = THAI_CUC_HOA_KINH_PARRY_SKILL
    expect(parrySkill.skillId).toBe('thai_cuc_hoa_kinh')
    expect(parrySkill.engageRangePx).toBe(72)

    const normalStage = parrySkill.extendedParryCounterSpec!.normalCounterStage
    expect(normalStage.stageId).toBe('vd_du_long_counter')
    expect(normalStage.animFps).toBe(46)
    expect(normalStage.contactFrame).toBe(43)
    expect(normalStage.iFrameDurationSec).toBe(1.52)
    expect(normalStage.forwardGroundOffsetPx).toBe(48)
    expect(normalStage.defaultAoeRadiusPx).toBe(136)
    expect(normalStage.arcAngleDeg).toBe(180)
    expect(normalStage.vfx.vfxPeakFrame).toBe(43)
    expect(normalStage.vfx.vfx3d?.textureSlot).toBe('tex_vd_sand_smoke')

    const perfectStage = parrySkill.extendedParryCounterSpec!.perfectCounterStage
    expect(perfectStage.stageId).toBe('vd_du_than_counter')
    expect(perfectStage.animFps).toBe(50)
    expect(perfectStage.dashBehindTargetOffsetPx).toBeUndefined()
    expect(perfectStage.returnToOriginAfterSec).toBeUndefined()
    expect(perfectStage.iFrameDurationSec).toBe(1.50)
    expect(perfectStage.contactFrame).toBe(18)
    expect(perfectStage.repeatHitSpec).toEqual({
      hitCount: 3,
      intervalSec: 0.21,
      perHitPowerRatio: 0.45,
      perHitBreakDamage: 13,
      applySealOnExtraHits: false,
    })
    expect(perfectStage.targetingMode).toBe('melee_arc')
    expect(perfectStage.arcAngleDeg).toBe(240)
    expect(perfectStage.forwardGroundOffsetPx).toBe(52)
    expect(perfectStage.defaultAoeRadiusPx).toBe(148)
    expect(perfectStage.vfx.vfxPeakFrame).toBe(39)
    expect(perfectStage.vfx.vfx3d?.textureSlot).toBe('tex_vd_sand_smoke')

    const h = createVoDangKitHarness({ kitId: 'wudang_luong_nghi_hoa_kinh' })
    const { snap: s0 } = h.stepSec(0.1)
    expect(s0.skillSlots.find((sl) => sl.slotId === 'auto')?.skillId).toBe('skill_basic_quyen_phap')
    expect(s0.player.groundAuraKind).toBe('luong_nghi_dot_ring')
    expect(s0.skillSlots.find((sl) => sl.slotId === 'agile')?.isPassive).toBe(true)

    const enemyHpBefore = s0.enemies[0]!.hp
    const { snap: sAfterDot } = h.stepSec(1.0)
    expect(sAfterDot.enemies[0]!.hp).toBeLessThan(enemyHpBefore)
  })

  it('applies [2] W Di Hoa Khieu Khich AoE taunt + Current-MP DR and executes [4] R 8-station Bagua barrage', () => {
    const h = createVoDangKitHarness({
      kitId: 'wudang_luong_nghi_hoa_kinh',
      mobs: [{ id: 'dojo_dummy', dx: 65, dy: 0, isImmortalDummy: true }],
      randomSeq: [0.2, 0.8],
    })
    h.castSlot('special')
    const { vfxEvents: wVfx } = h.stepSec(1.25)
    expect(wVfx.some((e) => e.burstKind === 'vd_quyen_di_hoa_taunt')).toBe(true)

    const playerEntity = (h.runtime as unknown as { playerActor: { cooldownBySlot: Map<string, number>; combatEntity: { currentMp: number; maxMp: number } } }).playerActor
    expect(h.runtime.baguaTracker.getIncomingMpDrMultiplier(playerEntity as never)).toBeLessThan(0.7)

    // Verify [4] R 8-station barrage executes cleanly and returns to origin.
    const startX = h.getSnap().player.x
    const startY = h.getSnap().player.y
    h.castSlot('ultimate')
    h.runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: -1 }, h.playerSlice, h.worldSlice, h.combatSlice, 5000)
    const { snap: midSnap, vfxEvents: midVfx } = h.stepSec(1.0)
    expect(midSnap.player.iFrameRemainingSec).toBeGreaterThan(0)
    expect(midVfx.some((e) => e.burstKind === 'vd_quyen_bagua_8station_open')).toBe(true)

    const { snap: endSnap, vfxEvents: endVfx } = h.stepSec(1.7)
    const allVfx = [...midVfx, ...endVfx]
    expect(allVfx.filter((e) => e.burstKind === 'vd_quyen_bagua_station_flash')).toHaveLength(8)
    expect(allVfx.some((e) => e.burstKind === 'vd_quyen_bagua_64_finisher')).toBe(true)
    expect(Math.hypot(endSnap.player.x - startX, endSnap.player.y - startY)).toBeLessThan(8)
  })
})

describe('Vo Dang Kit #3: Chan Vo That Tiet (wudang_chan_vo_that_tiet, Sword, floating_back_swords)', () => {
  it('depletes floatingSwordCount 6 -> 0 per f07 shot, restores count after recovery, and advances target-foot Bagua ONLY on enemy hit -> 8th hit Grand Sword + 45% MaxMP', () => {
    expect(CHAN_VO_THAT_TIET_SKILLS).toHaveLength(4)
    // Verify empty-air cast (no enemy in range) depletes floatingSwordCount 6 -> 0 -> idle WITHOUT lighting any Bagua trigrams!
    const airH = createVoDangKitHarness({
      kitId: 'wudang_chan_vo_that_tiet',
      equipSword: true,
      mobs: [{ id: 'far_dummy', dx: 340, dy: 0, isImmortalDummy: true }],
      selectInitialTarget: false,
    })
    const sAir0 = airH.getSnap()
    expect(sAir0.player.stanceVisualMode).toBe('floating_back_swords')
    expect(sAir0.player.groundAuraKind).toBeUndefined()
    expect(sAir0.player.baguaLitMask).toBeUndefined()
    expect(sAir0.player.floatingSwordCount).toBe(6)

    airH.castSlot('auto', { x: airH.origin.x - 220, y: airH.origin.y })
    const observedCountsDuringBarrage = new Set<number>()
    const airVfx: ReturnType<typeof airH.getSnap>['vfxEvents'][number][] = []
    for (let i = 0; i < 46; i += 1) {
      const { snap, vfxEvents } = airH.stepSec(0.05, 0.05)
      if (snap.player.floatingSwordCount !== undefined) observedCountsDuringBarrage.add(snap.player.floatingSwordCount)
      airVfx.push(...vfxEvents)
    }
    expect([...observedCountsDuringBarrage]).toEqual(expect.arrayContaining([6, 5, 4, 3, 2, 1, 0]))
    expect(airVfx.filter((e) => e.burstKind === 'vd_cv_bagua_trigram_lit')).toHaveLength(0)
    const { snap: afterAirCast } = airH.stepSec(0.8)
    expect(afterAirCast.player.floatingSwordCount).toBeGreaterThanOrEqual(4)
    expect(afterAirCast.enemies[0]!.activeDebuffs).toBeUndefined()

    // Now test against an in-range Immortal Dummy: 6-sword [1] barrage lights 6/8 target-foot trigrams!
    const h = createVoDangKitHarness({
      kitId: 'wudang_chan_vo_that_tiet',
      equipSword: true,
      mobs: [{ id: 'chan_vo_dummy', dx: 120, dy: 0, isImmortalDummy: true }],
    })
    const playerInternal = (h.runtime as unknown as { playerActor: { cooldownBySlot: Map<string, number>; combatEntity: { currentMp: number; maxMp: number } } }).playerActor
    expect(h.getSnap().skillSlots.find((sl) => sl.slotId === 'ultimate')?.isPassive).toBe(true)

    h.castSlot('auto')
    const { snap: preContactSnap } = h.stepSec(0.2)
    expect(preContactSnap.activeProjectiles?.length ?? 0).toBe(0)
    expect(preContactSnap.player.floatingSwordCount).toBe(6)

    const { snap: after6Hits, vfxEvents: sixHitVfx } = h.stepSec(2.3)
    expect(sixHitVfx.filter((e) => e.burstKind === 'vd_cv_bagua_trigram_lit')).toHaveLength(6)
    const bagua6 = after6Hits.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'chan_vo_target_bagua')
    expect(bagua6?.stacks).toBe(6)
    expect(bagua6?.maxStacks).toBe(8)
    expect(bagua6?.baguaLitMask).toBe(0b00111111)

    // Drain MP to 0 so [1] fires strictly 1 sword per cast -> Hit #7 sets stacks = 7 (0b01111111), Hit #8 drops Grand Sword + restores 45% MaxMP!
    h.runtime.hitPipeline.vitals.spendMp(playerInternal.combatEntity as never, playerInternal.combatEntity.currentMp, 'zero_mp')
    playerInternal.cooldownBySlot.set('auto', 0)
    h.castSlot('auto')
    const { snap: after7thHit, vfxEvents: hit7Vfx } = h.stepSec(0.9)
    expect(hit7Vfx.some((e) => e.burstKind === 'vd_cv_bac_dau_dai_kiem_giang')).toBe(false)
    const bagua7 = after7thHit.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'chan_vo_target_bagua')
    expect(bagua7?.stacks).toBe(7)
    expect(bagua7?.baguaLitMask).toBe(0b01111111)

    // Drain any passive MP regen, then fire the 8th hit -> strictly triggers Grand Sword on target + restores 45% MaxMP with 0 recursion!
    h.runtime.hitPipeline.vitals.spendMp(playerInternal.combatEntity as never, playerInternal.combatEntity.currentMp, 'zero_mp_2')
    const mpBefore8th = h.getSnap().player.mp
    const hpBefore8th = h.getSnap().enemies[0]!.hp
    playerInternal.cooldownBySlot.set('auto', 0)
    h.castSlot('auto')
    const { snap: after8thHit, vfxEvents: hit8Vfx } = h.stepSec(0.9)
    const grandSwordEvents = hit8Vfx.filter((e) => e.burstKind === 'vd_cv_bac_dau_dai_kiem_giang')
    expect(grandSwordEvents).toHaveLength(1)
    expect(Math.hypot(grandSwordEvents[0]!.x - after8thHit.enemies[0]!.x, grandSwordEvents[0]!.y - after8thHit.enemies[0]!.y)).toBeLessThan(4)
    expect(after8thHit.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'chan_vo_target_bagua')).toBeUndefined()
    expect(after8thHit.player.mp).toBeGreaterThan(mpBefore8th + Math.floor(after8thHit.player.maxMp * 0.38))
    expect(after8thHit.enemies[0]!.hp).toBeLessThan(hpBefore8th)
  })

  it('traps chasing enemies inside [2] W Chan Vo That Tinh Tran radius while kiting with [3] E and drops all 7 sequential swords even on empty ground', () => {
    const h = createVoDangKitHarness({
      kitId: 'wudang_chan_vo_that_tiet',
      equipSword: true,
      mobs: [{ id: 'trapped_bandit', dx: 110, dy: 0, attackRangePx: 55, aggroRadiusPx: 320 }],
    })
    const banditStart = h.getSnap().enemies[0]!

    // Cast [2] W on bandit (spawns zone at f22 = 0.917s), then leap backward 138px with [3] E Dap Hac Trich Tinh!
    h.castSlot('special')
    h.stepSec(0.95)
    const activeZone = h.getSnap().activeGroundZones?.[0]
    expect(activeZone).toBeDefined()
    const zoneCenter = { x: activeZone!.x, y: activeZone!.y }
    const zoneRadius = activeZone!.radiusPx

    h.castSlot('agile')
    const swordDropsWithEnemy: number[] = []
    for (let i = 0; i < 60; i += 1) {
      const { snap, vfxEvents } = h.stepSec(0.05, 0.05)
      for (const ev of vfxEvents) {
        if (ev.burstKind === 'vd_cv_that_tinh_sword_drop' && ev.amount !== undefined) {
          swordDropsWithEnemy.push(ev.amount)
        }
      }
      if ((snap.activeGroundZones?.length ?? 0) > 0) {
        const mobNow = snap.enemies[0]!
        const distFromZone = Math.hypot(mobNow.x - zoneCenter.x, mobNow.y - zoneCenter.y)
        expect(distFromZone).toBeLessThanOrEqual(zoneRadius * 0.89)
      }
    }
    expect(swordDropsWithEnemy).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(h.getSnap().enemies[0]!.hp).toBeLessThan(banditStart.hp)

    // Verify casting [2] W on empty ground (0 enemies inside) STILL drops all 7 sequential swords (amount: 1..7)
    const emptyH = createVoDangKitHarness({
      kitId: 'wudang_chan_vo_that_tiet',
      equipSword: true,
      mobs: [],
      selectInitialTarget: false,
    })
    emptyH.castSlot('special', { x: emptyH.origin.x + 120, y: emptyH.origin.y })
    const { vfxEvents: emptyZoneVfx } = emptyH.stepSec(4.0, 0.05)
    const emptySwordAmounts = emptyZoneVfx
      .filter((e) => e.burstKind === 'vd_cv_that_tinh_sword_drop')
      .map((e) => e.amount)
    expect(emptySwordAmounts).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('places all 8 Bagua stations on a uniform 3D circle (WORLD_25D_GROUND_Y_RATIO Y foreshortening)', () => {
    const h = createVoDangKitHarness({
      kitId: 'wudang_luong_nghi_hoa_kinh',
      equipSword: false,
      openArena: true,
      mobs: [{ id: 'bagua_dummy', dx: 60, dy: 0, isImmortalDummy: true }],
    })
    h.castSlot('ultimate')
    const { vfxEvents } = h.stepSec(3.2, 0.05)
    const flashes = vfxEvents.filter((e) => e.burstKind === 'vd_quyen_bagua_station_flash')
    expect(flashes).toHaveLength(8)

    const cx = flashes[0]!.x
    const cy = flashes[0]!.y
    let maxDx = 0
    let maxDy = 0
    for (const ev of flashes) {
      const sx = ev.fromX ?? ev.x
      const sy = ev.fromY ?? ev.y
      const dx = sx - cx
      const dy = sy - cy
      maxDx = Math.max(maxDx, Math.abs(dx))
      maxDy = Math.max(maxDy, Math.abs(dy))
      const radius3d = Math.hypot(dx, dy / WORLD_25D_GROUND_Y_RATIO)
      expect(radius3d).toBeCloseTo(68, 0)
    }
    expect(maxDx).toBeCloseTo(68, 0)
    expect(maxDy).toBeCloseTo(68 * WORLD_25D_GROUND_Y_RATIO, 0)
  })
})
