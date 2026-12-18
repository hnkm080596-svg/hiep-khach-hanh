// Comprehensive Wave 3 core runtime tests for all 9 Thieu Lam skill redesigns:
// - Phuc Ma Dao, La Han Phuc Ho (1-stage + Van Tu onHit), Vi Da (ground_target forwardGroundOffsetPx=92)
// - Thien Truc Tuyet Dao (slash first -> delayed blade-qi wave scaled by attackSpeed)
// - Dai Luc Kim Cang Chuong (ground_target sky palm), Phong Ma Toan Truong (3 sequential repeat hits)
// - Tam Gioi Quy Thien (anchored cast origin + 3 angled slashes & delayed waves + maxStacksPerCast=1)
// - La Han Ban Nhuoc Chuong (Rule A13 Phat Phap 0/45/100 -> 2/4/7 palms, overlap diminishing, 1v1 +20%)
// - Phuc Ma Thap Bat Con (continuous spin channel: 4%/s MP drain, OOC stop >=0.50s, [Space] cancel,
//   mobile WASD, attackSpeed tick scaling, 112px projectile deflection, legacy 3.0s Dat Ma intact).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { resolveSectGaugeBarrageCount } from './WorldSectGaugeBarrageHelper'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: overrides.spawnId ?? 'w3_mob_1',
    tier: overrides.tier ?? 'normal',
    realmId: overrides.realmId ?? base.realmId,
    zoneTierIndex: overrides.zoneTierIndex ?? base.zoneTierIndex,
    element: overrides.element ?? 'physical',
    behaviorType: overrides.behaviorType ?? 'passive',
    position: overrides.position ?? { x: STARTER_ZONE_DEF.safeSpawn.x + 84, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: overrides.aggroRadiusPx ?? 180,
    leashRadiusPx: 420,
    attackRangePx: overrides.attackRangePx ?? 58,
    isImmortalDummy: overrides.isImmortalDummy,
  }
}

function createWave3Harness(opts: {
  readonly autoSkillId: string
  readonly agileSkillId?: string | null
  readonly weaponTemplateId?: string | null
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly sectMode?: 'none' | 'vo_dang' | 'tl_tuc_gia_45' | 'tl_xuat_gia_100'
  readonly attackSpeedOverride?: number
  readonly maxMpOverride?: number
  readonly random?: () => number
}) {
  const playerSlice: PlayerSlice = {
    realmId: 'innate',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
    insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0,
    chuThienRemainderSeconds: 0, insightPerSecondBase: 1,
    staminaCurrent: 480, staminaMax: 480, staminaLastRefillMs: 0,
    spritePackId: 'hero_mortal_auth',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: {}, autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1, lastMpRatio: 1,
  }
  const equipment = createDefaultEquipmentSlice()
  if (opts.weaponTemplateId) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'test_wp_w3',
      templateId: opts.weaponTemplateId,
      nameKey: 'items.test_weapon',
      slotId: 'weapon',
      rarity: 'rare',
      tierIndex: 0,
      origin: 'crafted',
    })
  }
  const progression = createDefaultProgressionSlice()
  const sectRegistry = createDefaultMartialSectRegistry()
  const sect = createDefaultSectSlice()
  if (opts.sectMode === 'vo_dang') {
    sect.activeSectId = 'vo_dang'
  } else if (opts.sectMode === 'tl_tuc_gia_45') {
    sect.activeSectId = 'thieu_lam'
    const baseState = sectRegistry.get('thieu_lam')!.createDefaultState({ branch: 'tuc_gia' }) as Record<string, unknown>
    sect.sectStateById.thieu_lam = { ...baseState, branch: 'tuc_gia', phatPhapPoints: 45 }
  } else if (opts.sectMode === 'tl_xuat_gia_100') {
    sect.activeSectId = 'thieu_lam'
    const baseState = sectRegistry.get('thieu_lam')!.createDefaultState({ branch: 'xuat_gia' }) as Record<string, unknown>
    sect.sectStateById.thieu_lam = { ...baseState, branch: 'xuat_gia', phatPhapPoints: 100 }
  }
  const spawns = opts.spawns ?? [makeSpawn({ isImmortalDummy: true })]
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] ?? Object.values(WAVE1_ENEMY_TEMPLATES)[0]!,
      getSpawnsForZone: () => spawns,
    },
    random: opts.random ?? (() => 0.42),
  })
  const baseAssembled = buildFallbackPlayerAssembledStats({ realmId: playerSlice.realmId, baseStats: playerSlice.baseStats })
  const assembled = {
    ...baseAssembled,
    ...(opts.attackSpeedOverride !== undefined
      ? {
          attackSpeed: opts.attackSpeedOverride,
          maxAttackSpeed: Math.max(baseAssembled.maxAttackSpeed, opts.attackSpeedOverride),
        }
      : {}),
    ...(opts.maxMpOverride !== undefined ? { maxMp: opts.maxMpOverride } : {}),
  }
  runtime.setM2Context({
    progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sect, sectRegistry,
    xinfaLoadout: {
      slot1: opts.autoSkillId,
      slot2: null,
      slot3: opts.agileSkillId ?? 'tl_nhat_vi_do_giang',
      slot4: null,
    },
    xinfaLearnedSkillIds: [opts.autoSkillId, opts.agileSkillId ?? 'tl_nhat_vi_do_giang'],
    xinfaSkillNodeLevels: { [opts.autoSkillId]: 1 },
    getV3AssembledStats: () => assembled,
  })

  let nowMs = 10_000
  let tickCount = 0
  let elapsed = 0
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, nowMs)
  const collectedVfx: ReturnType<WorldCombatRuntime['buildDetachedSnapshot']>['vfxEvents'][number][] = []
  const collectedAudio: ReturnType<WorldCombatRuntime['buildDetachedSnapshot']>['audioEvents'][number][] = []

  const stepSec = (totalSec: number, dt = 0.02): ReturnType<WorldCombatRuntime['buildDetachedSnapshot']> => {
    const steps = Math.max(1, Math.round(totalSec / dt))
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(dt * 1000)
      tickCount += 1
      elapsed += dt
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      const s = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount, elapsedSimSeconds: elapsed }, nowMs, true)
      collectedVfx.push(...s.vfxEvents)
      collectedAudio.push(...s.audioEvents)
    }
    return runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount, elapsedSimSeconds: elapsed }, nowMs, false)
  }

  return {
    runtime, playerSlice, worldSlice, combatSlice, equipment, collectedVfx, collectedAudio,
    advanceNow: (ms: number) => { nowMs += ms; return nowMs },
    stepSec,
    getSnap: () => runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount, elapsedSimSeconds: elapsed }, nowMs, false),
  }
}

describe('Wave 3: 9 Thieu Lam Skill Redesigns Core Runtime Suite', () => {
  it('validates single-stage La Han Phuc Ho (Van Tu onHit), Vi Da & Dai Luc ground_target forward offset, and Phong Ma 3 sequential topple hits', () => {
    // 1) La Han Phuc Ho Quyen: 1 stage tl_lh_1, larger AoE (108px, 135 deg), emits golden Van Tu onHitBurstKind + phuc_ho stack
    const lhSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('la_han_phuc_ho_quyen')!
    expect(lhSpec.stages).toHaveLength(1)
    expect(lhSpec.stages[0]!.stageId).toBe('tl_lh_1')
    expect(lhSpec.stages[0]!.defaultAoeRadiusPx).toBe(108)
    expect(lhSpec.stages[0]!.arcAngleDeg).toBe(135)
    expect(lhSpec.stages[0]!.onHitBurstKind).toBe('tl_phuc_ho_van_tu_hit')

    const hLh = createWave3Harness({ autoSkillId: 'la_han_phuc_ho_quyen', weaponTemplateId: 'wp_fist_tier1_iron' })
    const lhTarget = hLh.getSnap().enemies[0]!
    hLh.runtime.dispatchCommand({ kind: 'select_target', actorId: lhTarget.id }, hLh.playerSlice, hLh.worldSlice, hLh.combatSlice, hLh.advanceNow(10))
    hLh.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hLh.playerSlice, hLh.worldSlice, hLh.combatSlice, hLh.advanceNow(10))
    hLh.stepSec(0.5)
    expect(hLh.collectedVfx.some((ev) => ev.burstKind === 'tl_auto_gold_jab')).toBe(true)
    expect(hLh.collectedVfx.some((ev) => ev.burstKind === 'tl_phuc_ho_van_tu_hit')).toBe(true)

    // 2) Vi Da Tao Duong & Dai Luc Kim Cang Chuong: ground_target with forwardGroundOffsetPx=92 avoids empty-air self-slam!
    const vdSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vi_da_tao_duong')!
    expect(vdSpec.stages).toHaveLength(1)
    expect(vdSpec.stages[0]!.targetingMode).toBe('ground_target')
    expect(vdSpec.stages[0]!.forwardGroundOffsetPx).toBe(92)
    const dlSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('dai_luc_kim_cang_chuong')!
    expect(dlSpec.stages[0]!.targetingMode).toBe('ground_target')
    expect(dlSpec.stages[0]!.forwardGroundOffsetPx).toBe(92)

    const hVdEmpty = createWave3Harness({ autoSkillId: 'vi_da_tao_duong', weaponTemplateId: 'wp_staff_tier1_iron', spawns: [] })
    const heroX = hVdEmpty.getSnap().player.x
    hVdEmpty.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hVdEmpty.playerSlice, hVdEmpty.worldSlice, hVdEmpty.combatSlice, hVdEmpty.advanceNow(10))
    hVdEmpty.stepSec(0.2)
    const vdEvt = hVdEmpty.collectedVfx.find((ev) => ev.burstKind === 'vd_auto_dinh_giang_1')
    expect(vdEvt).toBeDefined()
    expect(Math.hypot(vdEvt!.x - heroX, vdEvt!.y - hVdEmpty.getSnap().player.y)).toBeGreaterThan(60)

    // 3) Phong Ma Toan Truong: ground_target + 3 sequential repeat hits emitting tl_phong_ma_staff_slam_hit
    const hPm = createWave3Harness({ autoSkillId: 'phong_ma_toan_truong', weaponTemplateId: 'wp_staff_tier1_iron' })
    hPm.runtime.dispatchCommand({ kind: 'select_target', actorId: hPm.getSnap().enemies[0]!.id }, hPm.playerSlice, hPm.worldSlice, hPm.combatSlice, hPm.advanceNow(10))
    hPm.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hPm.playerSlice, hPm.worldSlice, hPm.combatSlice, hPm.advanceNow(10))
    hPm.stepSec(0.55)
    expect(hPm.collectedVfx.filter((ev) => ev.burstKind === 'tl_phong_ma_staff_slam_hit')).toHaveLength(3)
  })

  it('fires Thien Truc Tuyet Dao 3 sequential saber-wave projectiles (0 melee slash, scaled by attackSpeed)', () => {
    const hSlow = createWave3Harness({ autoSkillId: 'tl_thien_truc_tuyet_dao', weaponTemplateId: 'wp_saber_tier1_iron', attackSpeedOverride: 1.0 })
    const tSlow = hSlow.getSnap().enemies[0]!
    hSlow.runtime.dispatchCommand({ kind: 'select_target', actorId: tSlow.id }, hSlow.playerSlice, hSlow.worldSlice, hSlow.combatSlice, hSlow.advanceNow(10))
    hSlow.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hSlow.playerSlice, hSlow.worldSlice, hSlow.combatSlice, hSlow.advanceNow(10))

    // Zero melee cleave arc spawned; initial stage projectile spawns at contactDelay (~0.167s), followups at +0.16s & +0.32s!
    hSlow.stepSec(0.18)
    expect(hSlow.collectedVfx.some((ev) => ev.burstKind === 'nm_phach_tuyet_1')).toBe(false)
    expect(hSlow.collectedVfx.some((ev) => ev.burstKind === 'tl_thien_truc_wave_proj')).toBe(true)

    hSlow.stepSec(0.55)
    const slowHitBursts = hSlow.collectedVfx.filter((ev) => ev.burstKind === 'nm_bat_phuong_wave_hit')
    expect(slowHitBursts.length).toBeGreaterThanOrEqual(3)

    // At 2.0x attackSpeed, wave delays halve so all 3 saber waves strike within 0.36s!
    const hFast = createWave3Harness({ autoSkillId: 'tl_thien_truc_tuyet_dao', weaponTemplateId: 'wp_saber_tier1_iron', attackSpeedOverride: 2.0 })
    hFast.runtime.dispatchCommand({ kind: 'select_target', actorId: hFast.getSnap().enemies[0]!.id }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.stepSec(0.36)
    expect(hFast.collectedVfx.filter((ev) => ev.burstKind === 'nm_bat_phuong_wave_hit').length).toBeGreaterThanOrEqual(3)
  })

  it('locks Tam Gioi Quy Thien Luc Dao convergence point at cast target even when hero walks away, preserving maxStacksPerCast=1', () => {
    const hTg = createWave3Harness({
      autoSkillId: 'tl_tam_gioi_quy_thien',
      weaponTemplateId: 'wp_saber_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 88, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const castOriginX = hTg.getSnap().player.x
    const dummy = hTg.getSnap().enemies[0]!
    hTg.runtime.dispatchCommand({ kind: 'select_target', actorId: dummy.id }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    hTg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))

    // Hero immediately walks west away from cast origin!
    hTg.runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(20))
    hTg.stepSec(0.95)
    expect(hTg.getSnap().player.x).toBeLessThan(castOriginX - 20)
    expect(hTg.getSnap().enemies[0]!.hp).toBeLessThan(dummy.hp)

    // Cast emits tl_tam_gioi_cleave (triggers 6 inward Luc Dao waves + Hero Phap Tuong), followed by tl_tam_gioi_luc_dao_burst locked near target!
    expect(hTg.collectedVfx.some((ev) => ev.burstKind === 'tl_tam_gioi_cleave')).toBe(true)
    expect(hTg.collectedVfx.some((ev) => ev.burstKind === 'tl_tam_gioi_slash_pulse')).toBe(false)
    const bursts = hTg.collectedVfx.filter((ev) => ev.burstKind === 'tl_tam_gioi_luc_dao_burst')
    expect(bursts).toHaveLength(1)
    expect(Math.abs(bursts[0]!.x - dummy.x)).toBeLessThan(16)
    // maxStacksPerCast=1: 1 cast NEVER triggers 3-stack detonation!
    expect(hTg.collectedVfx.some((ev) => ev.burstKind === 'tl_tam_gioi_detonate')).toBe(false)
  })

  it('scales La Han Ban Nhuoc Chuong falling palm count declaratively by Phat Phap (0/Vo Dang -> 2, 45 Tuc Gia -> 4, 100 Xuat Gia -> 7), applies overlap diminishing damage, and preserves +20% 1v1 bonus', () => {
    const bSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('thieu_lam_ban_nhuoc_chuong')!.stages[0]!.sectGaugeBarrageSpec!
    expect(resolveSectGaugeBarrageCount(bSpec, null)).toBe(2)
    expect(resolveSectGaugeBarrageCount(bSpec, { sectId: 'vo_dang', gaugeNameKey: 'sects.vo_dang.gauge_tai_cuc', stateId: 'ok', primaryValue: 100, secondaryValue: 0, capValue: 100, marginValue: 0, damageReductionFraction: 0, healingEffectivenessMultiplier: 1, critDamagePenaltyFraction: 0, skillHpDrainFraction: 0, blocksAlcoholConsumables: false, blocksConvoyPk: false })).toBe(2)
    expect(resolveSectGaugeBarrageCount(bSpec, { sectId: 'thieu_lam', gaugeNameKey: 'sects.thieu_lam.gauge_phat_phap', stateId: 'dieu_hoa', primaryValue: 45, secondaryValue: 0, capValue: 45, marginValue: 45, damageReductionFraction: 0, healingEffectivenessMultiplier: 1, critDamagePenaltyFraction: 0, skillHpDrainFraction: 0, blocksAlcoholConsumables: false, blocksConvoyPk: false })).toBe(4)
    expect(resolveSectGaugeBarrageCount(bSpec, { sectId: 'thieu_lam', gaugeNameKey: 'sects.thieu_lam.gauge_phat_phap', stateId: 'phat_quang_ho_the', primaryValue: 100, secondaryValue: 0, capValue: 100, marginValue: 100, damageReductionFraction: 0.12, healingEffectivenessMultiplier: 1, critDamagePenaltyFraction: 0.15, skillHpDrainFraction: 0, blocksAlcoholConsumables: true, blocksConvoyPk: true })).toBe(7)

    const cases = [
      { sectMode: 'none' as const, expectedPalms: 2 },
      { sectMode: 'vo_dang' as const, expectedPalms: 2 },
      { sectMode: 'tl_tuc_gia_45' as const, expectedPalms: 4 },
      { sectMode: 'tl_xuat_gia_100' as const, expectedPalms: 7 },
    ]
    const totalDmgByCount = new Map<number, number>()
    for (const tc of cases) {
      const h = createWave3Harness({
        autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
        sectMode: tc.sectMode,
        spawns: [makeSpawn({ tier: 'boss', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y } })],
        random: () => 0.25,
      })
      const beforeHp = h.getSnap().enemies[0]!.hp
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: h.getSnap().enemies[0]!.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(1.2)
      const palmDrops = h.collectedVfx.filter((ev) => ev.burstKind === 'tl_ban_nhuoc_sky_palm_drop' || ev.burstKind === 'tl_ban_nhuoc_3rd_sky_palm')
      expect(palmDrops).toHaveLength(tc.expectedPalms)
      // Final palm is ALWAYS large (tl_ban_nhuoc_3rd_sky_palm) + climax audio
      expect(palmDrops[palmDrops.length - 1]!.burstKind).toBe('tl_ban_nhuoc_3rd_sky_palm')
      expect(h.collectedAudio.filter((a) => a.id === 'sfx_climax_buddha_palm')).toHaveLength(1)
      totalDmgByCount.set(tc.expectedPalms, beforeHp - h.getSnap().enemies[0]!.hp)
    }
    // 7 palms deal more total damage than 2 palms, but sub-linearly due to overlap diminishing curve [1.0, 0.65, 0.45, ...]
    const dmg2 = totalDmgByCount.get(2)!
    const dmg7 = totalDmgByCount.get(7)!
    expect(dmg7).toBeGreaterThan(dmg2 * 1.4)
    expect(dmg7).toBeLessThan(dmg2 * 3.2)
  })

  it('drives Phuc Ma Thap Bat Con continuous spin channel: 4%/s MP drain, OOC auto-stop (>=0.50s), [Space] Force-Cancel, mobile WASD, attackSpeed tick scaling, and 112px projectile deflection', () => {
    // A) MP drain until empty stops channel cleanly
    const hMp = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      maxMpOverride: 100,
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hMp.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hMp.playerSlice, hMp.worldSlice, hMp.combatSlice, hMp.advanceNow(10))
    const mpAfterCast = hMp.getSnap().player.mp
    hMp.stepSec(1.0)
    expect(hMp.getSnap().player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    expect(hMp.getSnap().player.mp).toBeLessThan(mpAfterCast - 1)
    // Drain remaining MP completely -> channel stops cleanly!
    hMp.runtime.getPlayerCombatEntity()!.currentMp = 2
    hMp.stepSec(1.0)
    expect(hMp.getSnap().player.activeAnimClip ?? null).toBeNull()

    // B) Out-of-combat auto-stop after minChannelSec (0.50s) -- zero self-combat deadlock!
    const hOoc = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [],
    })
    hOoc.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hOoc.playerSlice, hOoc.worldSlice, hOoc.combatSlice, hOoc.advanceNow(10))
    hOoc.stepSec(0.3)
    expect(hOoc.getSnap().player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    hOoc.stepSec(0.35)
    expect(hOoc.getSnap().player.activeAnimClip ?? null).toBeNull()

    // C) Mobile WASD during spin keeps channel active & switches clip to spin_move; [Space] Agile cancels immediately!
    const hMove = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hMove.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hMove.playerSlice, hMove.worldSlice, hMove.combatSlice, hMove.advanceNow(10))
    const posAfterCastX = hMove.getSnap().player.x
    hMove.runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, hMove.playerSlice, hMove.worldSlice, hMove.combatSlice, hMove.advanceNow(10))
    hMove.stepSec(0.3)
    expect(hMove.getSnap().player.x).toBeGreaterThan(posAfterCastX + 10)
    expect(hMove.getSnap().player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_move')
    // [Space] Agile Force-Cancel terminates spin immediately!
    hMove.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hMove.playerSlice, hMove.worldSlice, hMove.combatSlice, hMove.advanceNow(10))
    hMove.stepSec(0.05)
    expect(hMove.getSnap().player.activeAnimClip).not.toBe('skill_tl_phuc_ma_18_spin_move')
    expect(hMove.getSnap().player.activeAnimClip).not.toBe('skill_tl_phuc_ma_18_spin_stand')

    // D) Attack-speed tick scaling (2.0x deals substantially more damage over 1.0s than 1.0x)
    const runSpinDmg = (asVal: number): number => {
      const h = createWave3Harness({
        autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
        weaponTemplateId: 'wp_staff_tier1_iron',
        attackSpeedOverride: asVal,
        spawns: [makeSpawn({ tier: 'boss', realmId: 'grandmaster', zoneTierIndex: 2, isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      const hp0 = h.getSnap().enemies[0]!.hp
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(1.0)
      return hp0 - h.getSnap().enemies[0]!.hp
    }
    expect(runSpinDmg(2.0)).toBeGreaterThan(runSpinDmg(1.0) * 1.45)

    // E) Deflects hostile projectiles within 112px circle -> parry_clash + 'Phá Đạn!' + sfx_parry_clang
    const hDefl = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const hp0 = hDefl.getSnap().player.hp
    hDefl.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hDefl.playerSlice, hDefl.worldSlice, hDefl.combatSlice, hDefl.advanceNow(10))
    hDefl.runtime.projectiles.spawnHostileProjectile({
      ownerId: hDefl.getSnap().enemies[0]!.id,
      origin: { x: STARTER_ZONE_DEF.safeSpawn.x - 78, y: STARTER_ZONE_DEF.safeSpawn.y }, // Behind hero too (360-deg circle!)
      aimAngleRad: 0,
      speedPxPerSec: 260,
      radiusPx: 14,
      baseDamage: 200,
    })
    hDefl.stepSec(0.12)
    expect(hDefl.getSnap().player.hp).toBe(hp0)
    expect(hDefl.collectedVfx.some((ev) => ev.kind === 'parry_clash')).toBe(true)
    expect(hDefl.collectedVfx.some((ev) => ev.burstKind === 'projectile_reflected' && ev.labelText === 'Phá Đạn!')).toBe(true)
    expect(hDefl.collectedAudio.some((a) => a.id === 'sfx_parry_clang')).toBe(true)
  })

  it('handles Phuc Ma 18 edge cases (tick-0 weapon swap, [Z] rest cancel, OOC reach boundary, post-[Space] MP regen) and Ban Nhuoc 1v1 +20% bonus vs 2-target overlap', () => {
    // 1) Tick-0 weapon swap before any tick runs MUST cancel incompatible spear_staff spin channel immediately on tick 1!
    const hSwap = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hSwap.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hSwap.playerSlice, hSwap.worldSlice, hSwap.combatSlice, hSwap.advanceNow(10))
    expect(hSwap.getSnap().player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    // Swap equipped weapon to sword BEFORE any tick runs!
    hSwap.equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'test_wp_sword_swap', templateId: 'wp_sword_tier1_iron',
      nameKey: 'items.test_weapon', slotId: 'weapon', rarity: 'rare', tierIndex: 0, origin: 'crafted',
    })
    hSwap.stepSec(0.02, 0.02)
    expect(hSwap.getSnap().player.activeAnimClip ?? null).toBeNull()

    // 2) Pressing [Z] toggle_rest in safe zone cancels spin channel IMMEDIATELY on dispatch and resumes MP regen on next tick!
    const hRest = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      maxMpOverride: 200,
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hRest.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hRest.playerSlice, hRest.worldSlice, hRest.combatSlice, hRest.advanceNow(10))
    hRest.stepSec(0.2)
    hRest.runtime.getPlayerCombatEntity()!.currentMp = 80
    hRest.runtime.dispatchCommand({ kind: 'toggle_rest' }, hRest.playerSlice, hRest.worldSlice, hRest.combatSlice, hRest.advanceNow(10))
    // Cancelled synchronously on toggle_rest command (not lingering until next stepPlayerChannel!)
    expect(hRest.getSnap().player.isResting).toBe(true)
    expect(hRest.getSnap().player.activeAnimClip ?? null).toBeNull()
    const mpAtRestStart = hRest.getSnap().player.mp
    hRest.stepSec(0.2)
    expect(hRest.getSnap().player.mp).toBeGreaterThan(mpAtRestStart)

    // 3) Passive dummy just outside reach boundary (aoeRadiusPx 88 + bodyRadiusPx 18 + 48 = 154px -> placed at +185px) triggers OOC stop after 0.50s
    const hFar = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 185, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hFar.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hFar.playerSlice, hFar.worldSlice, hFar.combatSlice, hFar.advanceNow(10))
    hFar.stepSec(0.3)
    expect(hFar.getSnap().player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    hFar.stepSec(0.35)
    expect(hFar.getSnap().player.activeAnimClip ?? null).toBeNull()

    // 4) [Space] Agile Force-Cancel immediately clears continuous channel (0% further MP drain) and allows OOC [Z] MP regen
    const hSpace = createWave3Harness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      maxMpOverride: 200,
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hSpace.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hSpace.playerSlice, hSpace.worldSlice, hSpace.combatSlice, hSpace.advanceNow(10))
    hSpace.stepSec(0.2)
    hSpace.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hSpace.playerSlice, hSpace.worldSlice, hSpace.combatSlice, hSpace.advanceNow(10))
    hSpace.runtime.getPlayerCombatEntity()!.currentMp = 80
    // In combat with zero Xinfa MP regen: baseline MP regen is disabled during combat, and cleared channel must NOT drain MP.
    hSpace.stepSec(0.2, 0.05)
    expect(hSpace.getSnap().player.activeAnimClip).not.toBe('skill_tl_phuc_ma_18_spin_stand')
    expect(hSpace.getSnap().player.mp).toBe(80)
    // Rest/exit combat resumes baseline OOC MP regen cleanly immediately without lingering channel lock.
    hSpace.runtime.dispatchCommand({ kind: 'toggle_rest' }, hSpace.playerSlice, hSpace.worldSlice, hSpace.combatSlice, hSpace.advanceNow(10))
    hSpace.stepSec(0.1, 0.05)
    expect(hSpace.getSnap().player.mp).toBeGreaterThan(80)

    // 5) Ban Nhuoc single-target +20% bonus: 1 isolated target takes more damage per cast than each of 2 stacked targets inside the exact same palm drop
    const runBanNhuoc = (enemyCount: 1 | 2): number => {
      const basePos = { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y }
      const spawns = enemyCount === 1
        ? [makeSpawn({ spawnId: 'bn_1', tier: 'boss', isImmortalDummy: true, position: basePos })]
        : [
            makeSpawn({ spawnId: 'bn_1', tier: 'boss', isImmortalDummy: true, position: basePos }),
            makeSpawn({ spawnId: 'bn_2', tier: 'boss', isImmortalDummy: true, position: { x: basePos.x + 6, y: basePos.y } }),
          ]
      const h = createWave3Harness({
        autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
        sectMode: 'none',
        spawns,
        random: () => 0.0, // Zero scatter so both enemies sit squarely inside every palm drop!
      })
      const primary = h.getSnap().enemies[0]!
      const hp0 = primary.hp
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: primary.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(1.2)
      return hp0 - h.getSnap().enemies[0]!.hp
    }
    const soloDmg = runBanNhuoc(1)
    const duoPrimaryDmg = runBanNhuoc(2)
    expect(soloDmg).toBeGreaterThan(duoPrimaryDmg * 1.12)
  })
})
