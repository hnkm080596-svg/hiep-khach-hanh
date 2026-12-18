// Dedicated unit tests for Vo Dang #1: Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu, sword, Earth):
//   - Chan Vo Co Kiem (shop_postnatal_weapon_chan_vo_sword) weapon qualification gate
//   - [1] Auto Nhieu Chi Nhu Kiem: 2-stage grounded Dam -> Hat mui kiem len swordplay with ZERO swing slash VFX,
//     ground Taiji open on Hit 1, and upward Taiji elevation on Hit 2
//   - [2] Special W Luu Van Ho Than Khi: passive slot (cannot manually cast), permanent 22% MaxHP Ward shield +
//     continuous regen via EntityVitalsSystem + bodyAuraKind === 'luu_van_cloud_ribbons'
//   - [3] Agile E Luu Van: 3-charge free-directional pass-through cloud glide (succeeds with 0 target selected),
//     per-enemy vd_luu_van_foot_tai_chi bloom, and charge recharge timer
//   - [4] Ultimate R Pha Chieu Vo Nga: strict 0.66-rad Fiora-style directional Vitals (0 pop & 0 rotation when
//     striking from unexposed side, 240px out-of-range reset + guaranteed new quadrant on re-engage <= 185px,
//     3 single pops -> Tu Phuong Hu Thuc vitalMask=0b1111 -> 4 sides -> Thai Cuc Quy Nhat)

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
import { THAI_CUC_VO_CHIEU_SKILLS } from '../sect/modules/vo_dang/thaiCucVoChieuSkills'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { VITAL_ENGAGE_RANGE_PX, VITAL_HIT_MAX_ANGLE_DIFF_RAD, VITAL_RESET_DISTANCE_PX } from './WorldDirectionalVitalTracker'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const THAI_CUC_BOX_ID = 'wudang_thai_cuc_vo_chieu'

interface MobSpecInput {
  readonly id: string
  readonly dx: number
  readonly dy: number
  readonly isImmortalDummy?: boolean
}

interface InternalPlayerHandle {
  position: { x: number; y: number }
  cooldownBySlot: Map<string, number>
}

function getInternalPlayer(runtime: WorldCombatRuntime): InternalPlayerHandle {
  return (runtime as unknown as { playerActor: InternalPlayerHandle }).playerActor
}

function createThaiCucHarness(options?: {
  readonly equipSword?: boolean
  readonly mobs?: readonly MobSpecInput[]
  readonly selectInitialTarget?: boolean
  readonly origin?: { readonly x: number; readonly y: number }
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.sectId = 'vo_dang'
  playerSlice.baseStats = { strength: 95, dexterity: 115, intelligence: 135, attunement: 120, vitality: 140 }

  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const origin = options?.origin ? { ...options.origin } : { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...origin }

  const combatSlice = createDefaultCombatSlice()
  combatSlice.equippedCombatKitId = THAI_CUC_BOX_ID
  combatSlice.autoCombatEnabled = false
  combatSlice.autoCastBySlot.auto = false

  const progression = createDefaultProgressionSlice()
  progression.ownedCombatHeartMethodIds.push(THAI_CUC_BOX_ID)
  const equipment = createDefaultEquipmentSlice()
  equipment.silver = 500
  if (options?.equipSword !== false) {
    const buyRes = buyFromStarterMerchant({
      slice: equipment,
      entryId: 'shop_postnatal_weapon_chan_vo_sword',
      playerRealmId: 'postnatal',
      instanceId: 'sword_inst_1',
    })
    expect(buyRes.ok).toBe(true)
    expect(buyRes.item?.weaponType).toBe('sword')
    expect(equipItemFromBag(equipment, 'sword_inst_1').ok).toBe(true)
  }

  const sect = createDefaultSectSlice()
  sect.activeSectId = 'vo_dang'
  const sectRegistry = createDefaultMartialSectRegistry()

  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const mobs = options?.mobs ?? [{ id: 'mob_east', dx: 68, dy: 0 }]

  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () =>
        mobs.map((m) => ({
          ...baseSpawn,
          spawnId: m.id,
          tier: 'normal' as const,
          element: 'metal' as const,
          position: { x: origin.x + m.dx, y: origin.y + m.dy },
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: 400,
          attackRangePx: 1,
          leashRadiusPx: 500,
          respawnMs: 10_000,
          isImmortalDummy: m.isImmortalDummy ?? false,
        })),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        if (!base) return undefined
        return { ...base, maxHpBonus: 15_000, speed: 5 }
      },
    },
    random: () => 0.1,
  })
  runtime.setM2Context({ progression, equipment, sect, sectRegistry })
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

  if (options?.selectInitialTarget !== false) {
    const snap0 = getSnap(false)
    if (snap0.enemies[0]) {
      runtime.dispatchCommand({ kind: 'select_target', actorId: snap0.enemies[0].id }, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }

  const stepSec = (totalSec: number, stepSizeSec = 0.05) => {
    let rem = totalSec
    const collectedVfx: ReturnType<typeof getSnap>['vfxEvents'][number][] = []
    let last = getSnap(false)
    while (rem > 1e-6) {
      const dt = Math.min(stepSizeSec, rem)
      rem -= dt
      nowMs += Math.round(dt * 1000)
      ticks += 1
      elapsedSec += dt
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      last = getSnap(true)
      collectedVfx.push(...last.vfxEvents)
    }
    return { snap: last, vfxEvents: collectedVfx }
  }

  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    origin,
    stepSec,
    getSnap,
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
    castSlot: (slotId: 'auto' | 'special' | 'agile' | 'ultimate', aimPoint?: { x: number; y: number }) =>
      runtime.dispatchCommand(
        { kind: 'cast_skill', slotId, ...(aimPoint ? { aimPoint } : {}) },
        playerSlice,
        worldSlice,
        combatSlice,
        nowMs,
      ),
  }
}

describe('Vo Dang #1: Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu)', () => {
  it('validates all 4 handcrafted skills with 1-stage Lac Anh Auto, passive W & R slots, and 3-charge free-dash E', () => {
    expect(THAI_CUC_VO_CHIEU_SKILLS).toHaveLength(4)
    const [auto, special, agile, ultimate] = THAI_CUC_VO_CHIEU_SKILLS
    expect(auto?.skillId).toBe('nhieu_chi_nhu_kiem')
    expect(auto?.stages).toHaveLength(1)
    const [stage1] = auto!.stages
    expect(stage1?.stageId).toBe('vd_lac_anh_auto')
    expect(stage1?.animClipOverride).toBe('attack_vd_lac_anh_022')
    expect(stage1?.animFrames).toBe(36)
    expect(stage1?.animFps).toBe(24)
    const clipDurationSec = stage1!.animFrames / stage1!.animFps
    expect(clipDurationSec).toBeCloseTo(1.5, 4)
    expect(auto?.fixedCadenceSec).toBe(1.56)
    expect(auto?.fixedCadenceSec).toBeGreaterThanOrEqual(clipDurationSec)
    expect(stage1?.stageCadenceSec).toBe(1.56)
    expect(stage1?.stageCadenceSec).toBeGreaterThanOrEqual(clipDurationSec)
    expect(stage1?.preContactFootVisualSpec).toEqual({ presetId: 'vd_lac_anh_open_taiji', frame: 7 })
    expect(stage1?.contactFrame).toBe(21)
    expect(stage1?.onHitBurstKind).toBe('vd_lac_anh_cleave_taiji')
    expect(stage1?.onHitVfx3d?.presetId).toBe('vd_lac_anh_cleave_taiji')
    expect(stage1?.vfx.burstKind).toBe('vd_thai_cuc_auto_silent')
    expect(stage1?.vfx.vfxPackId).toBeNull()
    expect(stage1?.vfx.vfx3d).toBeUndefined()

    expect(special?.isPassiveSlot).toBe(true)
    expect(special?.passiveWardAuraSpec?.bodyAuraKind).toBe('luu_van_cloud_ribbons')
    expect(agile?.maxCharges).toBe(3)
    expect(agile?.stages[0]?.freeDirectionalDash).toBe(true)
    expect(ultimate?.isPassiveSlot).toBe(true)
    expect(ultimate?.passiveDirectionalVitalSpec?.visualKind).toBe('tai_chi_vital')
    expect(VITAL_HIT_MAX_ANGLE_DIFF_RAD).toBeCloseTo(0.66, 4)
    expect(VITAL_ENGAGE_RANGE_PX).toBe(185)
    expect(VITAL_RESET_DISTANCE_PX).toBe(240)
  })

  it('sustains passive [2] W Luu Van Ho Than Khi Ward shield + cloud-ribbon bodyAuraKind and blocks manual cast', () => {
    const h = createThaiCucHarness()
    const { snap: s0 } = h.stepSec(0.1)
    expect(s0.player.bodyAuraKind).toBe('luu_van_cloud_ribbons')
    expect(s0.player.ward).toBeGreaterThan(0)
    const wSlot = s0.skillSlots.find((sl) => sl.slotId === 'special')
    const rSlot = s0.skillSlots.find((sl) => sl.slotId === 'ultimate')
    expect(wSlot?.isPassive).toBe(true)
    expect(rSlot?.isPassive).toBe(true)

    h.castSlot('special')
    h.castSlot('ultimate')
    expect(h.getSnap().player.pose).toBe('idle')
  })

  it('executes [1] Auto Lac Anh with f07 vd_lac_anh_open_taiji (0 damage), f21 vd_lac_anh_cleave_taiji cleave, and [Q] Parry pre-contact cancel', () => {
    const h = createThaiCucHarness()
    const target0 = h.getSnap().enemies[0]!
    const hp0 = target0.hp

    // Before f07 (< 0.2917s): 0 damage and 0 3D slash/seal bursts!
    h.castSlot('auto')
    const { snap: preF07Snap, vfxEvents: preF07Vfx } = h.stepSec(0.2)
    expect(preF07Snap.enemies[0]!.hp).toBe(hp0)
    expect(preF07Vfx.every((e) => e.vfx3d === undefined && e.vfxPackId === null)).toBe(true)

    // Across f07 (~0.2917s, still before f21 = 0.875s): emits vd_lac_anh_open_taiji with 0 damage!
    const { snap: midSnap, vfxEvents: midVfx } = h.stepSec(0.15)
    expect(midSnap.enemies[0]!.hp).toBe(hp0)
    const openEvt = midVfx.find((e) => e.burstKind === 'vd_lac_anh_open_taiji')
    expect(openEvt).toBeDefined()
    expect(Math.hypot(openEvt!.x - midSnap.enemies[0]!.x, openEvt!.y - midSnap.enemies[0]!.y)).toBeLessThan(6)

    // Across f21 (~0.875s): downward cleave deals full stage damage and cleaves upright Taiji!
    const { snap: cleaveSnap, vfxEvents: cleaveVfx } = h.stepSec(0.65)
    expect(cleaveSnap.enemies[0]!.hp).toBeLessThan(hp0)
    expect(cleaveVfx.some((e) => e.burstKind === 'vd_lac_anh_cleave_taiji')).toBe(true)

    // Casting [Space] Agile before f07 Force-Cancels pending vd_lac_anh_open_taiji & vd_lac_anh_cleave_taiji cleanly!
    h.stepSec(0.6)
    h.castSlot('auto')
    h.stepSec(0.1)
    expect(h.getSnap().player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    h.castSlot('agile')
    const { vfxEvents: afterCancelVfx } = h.stepSec(0.95)
    expect(afterCancelVfx.some((e) => e.burstKind === 'vd_lac_anh_open_taiji')).toBe(false)
    expect(afterCancelVfx.some((e) => e.burstKind === 'vd_lac_anh_cleave_taiji')).toBe(false)
  })

  it('guarantees nhieu_chi_nhu_kiem cadence >= 1.50s clip duration so Cast #2 replays full sword-raise animation from f00', () => {
    const h = createThaiCucHarness({ mobs: [{ id: 'cadence_dummy', dx: 70, dy: 0, isImmortalDummy: true }] })
    h.castSlot('auto')
    const { snap: cast1Start } = h.stepSec(0.05)
    expect(cast1Start.player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    expect(cast1Start.player.activeAnimStartOffsetSec).toBe(0)

    // At t = 1.20s (< 1.50s clip duration), Cast #1 is still finishing its recovery and auto slot is still on cooldown.
    const { snap: midRecovery } = h.stepSec(1.15)
    expect(midRecovery.player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    expect(midRecovery.skillSlots.find((sl) => sl.slotId === 'auto')?.isReady).toBe(false)

    // At t = 1.52s (past 1.50s 36f@24fps clip, right before 1.56s cadence), activeAnimClip completes cleanly to stance.
    const { snap: stanceRecovery } = h.stepSec(0.32)
    expect(stanceRecovery.player.activeAnimClip).toBeUndefined()

    // At t = 1.57s (>= 1.56s cadence), Cast #2 is ready and replays attack_vd_lac_anh_022 cleanly from f00 (offset 0).
    h.stepSec(0.05)
    expect(h.getSnap().skillSlots.find((sl) => sl.slotId === 'auto')?.isReady).toBe(true)
    h.castSlot('auto')
    const { snap: cast2Start } = h.stepSec(0.05)
    expect(cast2Start.player.activeAnimClip).toBe('attack_vd_lac_anh_022')
    expect(cast2Start.player.activeAnimStartOffsetSec).toBe(0)
    if ((cast1Start.player.activeAnimSeq ?? 0) > 0 && cast2Start.player.activeAnimSeq !== undefined) {
      expect(cast2Start.player.activeAnimSeq).toBeGreaterThan(cast1Start.player.activeAnimSeq!)
    }
    const { vfxEvents: cast2Vfx } = h.stepSec(0.9)
    expect(cast2Vfx.some((e) => e.burstKind === 'vd_lac_anh_open_taiji')).toBe(true)
    expect(cast2Vfx.some((e) => e.burstKind === 'vd_lac_anh_cleave_taiji')).toBe(true)
  })

  it('allows [3] E Luu Van free-directional multi-charge dashes with 0 selected target and blooms foot Taiji on enemies glided past', () => {
    const h = createThaiCucHarness({
      origin: { x: 2050, y: 1440 },
      mobs: [
        { id: 'mob_1', dx: 62, dy: 0 },
        { id: 'mob_2', dx: 118, dy: 0 },
      ],
      selectInitialTarget: false,
    })
    const s0 = h.getSnap()
    expect(s0.selectedTargetId).toBeNull()
    const eSlot0 = s0.skillSlots.find((sl) => sl.slotId === 'agile')!
    expect(eSlot0.charges).toBe(3)
    expect(eSlot0.maxCharges).toBe(3)

    h.castSlot('agile', { x: h.origin.x + 220, y: h.origin.y })
    const { snap: sAfterDash1, vfxEvents } = h.stepSec(0.45)
    // 156px @46 = 3.39m E/W glide in STARTER_ZONE_DEF (46.0 px/m).
    expect(sAfterDash1.player.x).toBeGreaterThan(h.origin.x + 135)
    expect(sAfterDash1.skillSlots.find((sl) => sl.slotId === 'agile')!.charges).toBe(2)

    const footTaiChiEvents = vfxEvents.filter((e) => e.burstKind === 'vd_luu_van_foot_tai_chi')
    expect(footTaiChiEvents.length).toBeGreaterThanOrEqual(2)

    h.castSlot('agile', { x: sAfterDash1.player.x, y: sAfterDash1.player.y + 200 })
    const { snap: sAfterDash2 } = h.stepSec(0.45)
    // 156px @46 = 3.39m -> 96.7px N/S in STARTER_ZONE_DEF (46.0 * 0.62 px/m).
    expect(sAfterDash2.player.y).toBeGreaterThan(sAfterDash1.player.y + 80)
    expect(sAfterDash2.skillSlots.find((sl) => sl.slotId === 'agile')!.charges).toBe(1)

    const { snap: sRecharged } = h.stepSec(10.0)
    expect(sRecharged.skillSlots.find((sl) => sl.slotId === 'agile')!.charges).toBe(3)
  })

  it('triggers 0 Vital pops and 0 Vital rotation across 8 stationary unexposed Auto hits, and resets Vital to a new quadrant after walking > 240px away', () => {
    // Dummy at dx = +70, dy = 0 -> Hero at origin stands strictly West (angle = pi, bit 8) while initial Vital is South (bit 1).
    const h = createThaiCucHarness({ mobs: [{ id: 'stationary_dummy', dx: 70, dy: 0, isImmortalDummy: true }] })
    const { snap: s0 } = h.stepSec(0.1)
    const dummy0 = s0.enemies[0]!
    const vital0 = dummy0.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')
    expect(vital0).toBeDefined()
    const initialMask = vital0!.vitalMask!
    expect(initialMask & 8).toBe(0)

    const player = getInternalPlayer(h.runtime)
    const allHitVfx: ReturnType<typeof h.getSnap>['vfxEvents'][number][] = []
    let landedHits = 0
    for (let k = 0; k < 8; k += 1) {
      player.position.x = dummy0.x - 70
      player.position.y = dummy0.y
      player.cooldownBySlot.set('auto', 0)
      h.castSlot('auto', { x: dummy0.x, y: dummy0.y })
      const res = h.stepSec(1.0)
      allHitVfx.push(...res.vfxEvents)
      if (res.vfxEvents.some((e) => e.burstKind === 'damage' || e.burstKind === 'crit')) landedHits += 1
      const curVital = res.snap.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')
      expect(curVital?.vitalMask).toBe(initialMask)
    }
    expect(landedHits).toBe(8)
    expect(allHitVfx.filter((e) => e.burstKind === 'vd_pha_chieu_vital_hit')).toHaveLength(0)

    // Walking far away (dist = 260px > 240px) clears the Vital even while selectedTargetId remains on the dummy!
    player.position.x = dummy0.x - 260
    player.position.y = dummy0.y
    const { snap: sFar } = h.stepSec(0.1)
    expect(sFar.selectedTargetId).toBe(dummy0.id)
    expect(sFar.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')).toBeUndefined()

    // Remaining at dist = 205px (> 185px engage range) keeps Vital unspawned until Hero steps <= 185px!
    player.position.x = dummy0.x - 205
    player.position.y = dummy0.y
    const { snap: sMid } = h.stepSec(0.1)
    expect(sMid.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')).toBeUndefined()

    // Walking back into engage range (dist = 150px <= 185px) spawns a guaranteed DIFFERENT Vital quadrant!
    player.position.x = dummy0.x - 150
    player.position.y = dummy0.y
    const { snap: sReengaged } = h.stepSec(0.1)
    const reengagedVital = sReengaged.enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')
    expect(reengagedVital).toBeDefined()
    expect(reengagedVital!.vitalMask).not.toBe(initialMask)
  })

  it('pops [4] R Pha Chieu Vo Nga directional Vitals via repositioning & E dash, opens Tu Phuong Hu Thuc (0b1111), and detonates Thai Cuc Quy Nhat', () => {
    const h = createThaiCucHarness({ mobs: [{ id: 'boss_dummy', dx: 80, dy: 0, isImmortalDummy: true }] })
    const { snap: s0 } = h.stepSec(0.1)
    const enemy0 = s0.enemies[0]!
    const initialVital = enemy0.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')
    expect(initialVital).toBeDefined()
    expect(initialVital!.vitalMask).toBeGreaterThan(0)

    const player = getInternalPlayer(h.runtime)
    // bit0(1)=South(+y), bit1(2)=East(+x), bit2(4)=North(-y), bit3(8)=West(-x)
    const dirs: readonly [number, number, number][] = [
      [1, 0, 62],
      [2, 62, 0],
      [4, 0, -62],
      [8, -62, 0],
    ]

    const popExposedViaAuto = (vitalMask: number) => {
      h.stepSec(0.35)
      const curEnemy = h.getSnap().enemies[0]!
      const chosen = dirs.find(([bit]) => (vitalMask & bit) !== 0)!
      player.position.x = curEnemy.x + chosen[1]
      player.position.y = curEnemy.y + chosen[2]
      player.cooldownBySlot.set('auto', 0)
      h.castSlot('auto', { x: curEnemy.x, y: curEnemy.y })
      return h.stepSec(1.0)
    }

    // Pop #1 via E Luu Van glide crossing the exposed Vital side!
    const mask1 = s0.enemies[0]!.activeDebuffs!.find((d) => d.visualKind === 'tai_chi_vital')!.vitalMask!
    const dir1 = dirs.find(([bit]) => (mask1 & bit) !== 0)!
    player.position.x = enemy0.x + dir1[1] * 1.1
    player.position.y = enemy0.y + dir1[2] * 1.1
    h.castSlot('agile', { x: enemy0.x - dir1[1] * 1.2, y: enemy0.y - dir1[2] * 1.2 })
    const dashPopRes = h.stepSec(0.45)
    expect(dashPopRes.vfxEvents.filter((e) => e.burstKind === 'vd_pha_chieu_vital_hit')).toHaveLength(1)

    // Pop #2 and #3 via repositioning Auto -> opens 4-quadrant Grand Array (Tu Phuong Hu Thuc: vitalMask === 0b1111, completed === true)!
    const allVfx = [...dashPopRes.vfxEvents]
    for (let i = 0; i < 2; i += 1) {
      const mask = h.getSnap().enemies[0]!.activeDebuffs!.find((d) => d.visualKind === 'tai_chi_vital')!.vitalMask!
      const res = popExposedViaAuto(mask)
      allVfx.push(...res.vfxEvents)
    }
    expect(allVfx.filter((e) => e.burstKind === 'vd_pha_chieu_vital_hit')).toHaveLength(3)

    const grandVital = h.getSnap().enemies[0]!.activeDebuffs?.find((d) => d.visualKind === 'tai_chi_vital')
    expect(grandVital?.completed).toBe(true)
    expect(grandVital?.vitalMask).toBe(0b1111)

    // Pop all 4 quadrants of Tu Phuong Hu Thuc -> triggers vd_thai_cuc_quy_nhat detonation!
    const detonateVfx: ReturnType<typeof h.getSnap>['vfxEvents'][number][] = []
    for (let i = 0; i < 4; i += 1) {
      const mask = h.getSnap().enemies[0]!.activeDebuffs!.find((d) => d.visualKind === 'tai_chi_vital')!.vitalMask!
      const res = popExposedViaAuto(mask)
      detonateVfx.push(...res.vfxEvents)
    }
    expect(detonateVfx.some((e) => e.burstKind === 'vd_thai_cuc_quy_nhat')).toBe(true)
  })

  it('auto-combat approaches a North target on [1] nhieu_chi_nhu_kiem into 3D circular standoff (0.62x Y) and lands hits without stalling', () => {
    const h = createThaiCucHarness({
      mobs: [{ id: 'north_dummy', dx: 0, dy: -115, isImmortalDummy: true }],
      selectInitialTarget: true,
    })
    h.combatSlice.autoCombatEnabled = true
    h.combatSlice.autoCastBySlot = { auto: true, special: false, agile: false, ultimate: false }
    const dummy0 = h.getSnap().enemies[0]!
    const startDist = Math.abs(dummy0.y - h.getSnap().player.y)
    expect(startDist).toBe(115)

    const { snap, vfxEvents } = h.stepSec(3.2)
    const endDy = Math.abs(snap.enemies[0]!.y - snap.player.y)
    // In zone_starter_courtyard (pxPerMeter = 46.0, WORLD_25D_GROUND_Y_RATIO = 0.62):
    // 1.76m * 0.96 * 46.0 * 0.62 = 48.20px N/S standoff.
    expect(endDy).toBeGreaterThanOrEqual(38)
    expect(endDy).toBeLessThanOrEqual(56)
    expect(vfxEvents.some((e) => e.burstKind === 'vd_lac_anh_cleave_taiji')).toBe(true)
    expect(vfxEvents.some((e) => e.burstKind === 'damage' || e.burstKind === 'crit')).toBe(true)
  })
})
