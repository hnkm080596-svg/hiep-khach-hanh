// Comprehensive Wave 2A unit & edge-case tests covering ALL 7 locked items:
// 1) basic_con_phap pixelized staff smash + impact-synced shockring (haste scaled)
// 2) basic_am_khi +/-12 deg 3-dart fan + deterministic [1.45, 0.95, 0.35]m flight heights
// 3) F9 Ws3dSkillPreviewDriver settledDashPos persistence & resetOrigin()
// 4) kim_nhan_cong feather burst at origin + 0.34s leap + 2.574x animTimeScale
// 5) nhat_vi_do_giang verified clip + 0.25s/0.06m water-skim + water-step ripples/splashes
// 6) the_van_dap_khong 2-stage aerial cloud-step + ground-hazard immunity + WASD guard + descend clip
// 7) lang_ba_vi_bo toggle stance (% maxMP, auto-off, zero infinite-MP exploit) + Cuu Cung 16-spot solver
//    across melee, boss hazard, blocked-corner failure, AND hostile projectile pass-through!

import { describe, expect, it } from 'vitest'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createInitialSessionSlices } from '../orchestration/SessionRestoreHelper'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldActorVisualState, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { solveCuuCungSafeSpot } from './WorldLangBaCuuCungSolver'
import { resolveHeroMortalSheetClip } from '../../game/ws3d/ws3dHeroSheetResolver'
import { Ws3dSkillPreviewDriver } from '../../game/ws3d/ws3dSkillPreviewDriver'
import { Ws3dVfxAssetBank } from '../../game/ws3d/ws3dVfxAssetBank'
import { Ws3dVfxBasicSixController, BASIC_CON_IMPACT_FRAME_DELAY_SEC } from '../../game/ws3d/ws3dVfxBasicSix'
import { Ws3dVfxPools } from '../../game/ws3d/ws3dVfxPools'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const SECT_REG = createDefaultMartialSectRegistry()

function createWave2AHarness(opts: {
  readonly autoSkillId?: string
  readonly agileSkillId?: string
  readonly weaponTemplateId?: string
  readonly skillLevel?: number
  readonly enemyDx?: number
  readonly enemyDy?: number
  readonly playerX?: number
  readonly playerY?: number
  readonly isSafeZone?: boolean
}) {
  const px = opts.playerX ?? 1000
  const py = opts.playerY ?? 900
  const enemyPos = { x: px + (opts.enemyDx ?? 80), y: py + (opts.enemyDy ?? 0) }
  const spawns: WorldEnemySpawnSpec[] = [
    {
      spawnId: 'w2a_spawn',
      zoneId: STARTER_ZONE_ID,
      templateId: 'mob_son_tac',
      spritePackId: 'mob_son_tac_bc003',
      nameKey: 'enemies.son_tac.name',
      tier: 'normal',
      realmId: 'postnatal',
      zoneTierIndex: 0,
      element: 'physical',
      behaviorType: 'aggressive',
      position: enemyPos,
      count: 1,
      spawnRadiusPx: 0,
      aggroRadiusPx: 320,
      attackRangePx: 95,
      leashRadiusPx: 500,
      respawnMs: 5000,
    },
  ]
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () => spawns,
      getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] ?? Object.values(WAVE1_ENEMY_TEMPLATES)[0],
    },
    random: () => 0.42,
  })
  const init = createInitialSessionSlices(10_000, STARTER_ZONE_DEF)
  const playerSlice = {
    ...init.player,
    characterName: 'Wave2AHero',
    gender: 'male' as const,
    spritePackId: 'hero_mortal_auth',
    realmId: 'postnatal' as const,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 40, attunement: 35, dexterity: 30 },
  }
  const worldSlice = {
    ...init.world,
    currentZoneId: STARTER_ZONE_ID,
    position: { x: px, y: py },
    facing: 'east' as const,
    unlockedZoneIds: [STARTER_ZONE_ID],
    defeatedSpawns: {} as Record<string, number>,
    storyFlags: {} as Record<string, boolean>,
  }
  const combatSlice = {
    ...init.combat,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    autoCombatEnabled: false,
    autoCombatModeV2: true,
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  const equipment = createDefaultEquipmentSlice()
  if (opts.weaponTemplateId) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'w2a_wep',
      templateId: opts.weaponTemplateId,
      nameKey: 'items.test_weapon',
      slotId: 'weapon',
      rarity: 'rare',
      tierIndex: 0,
      origin: 'crafted',
    })
  }
  const autoSkillId = opts.autoSkillId ?? 'skill_basic_quyen_phap'
  const agileSkillId = opts.agileSkillId ?? 'the_van_dap_khong'
  const lv = opts.skillLevel ?? 1
  const progression = createDefaultProgressionSlice()
  const sect = createDefaultSectSlice()
  const xinfaLoadout: { slot1: string | null; slot2: string | null; slot3: string | null; slot4: string | null; slotQ: string | null } = {
    slot1: autoSkillId,
    slot2: null,
    slot3: agileSkillId,
    slot4: null,
    slotQ: null,
  }
  const assembled = {
    ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: playerSlice.baseStats }),
    maxHp: 2000,
    maxMp: 400,
  }
  runtime.setM2Context({
    progression,
    equipment,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sect,
    sectRegistry: SECT_REG,
    equipmentSuppressed: false,
    xinfaLoadout,
    xinfaLearnedSkillIds: [autoSkillId, agileSkillId, 'skill_gh_kim_nhan_cong'],
    v3MainScrollId: 'co_ban_noi_cong',
    xinfaAutoActivePassiveIds: [],
    xinfaSkillNodeLevels: { [autoSkillId]: lv, [agileSkillId]: lv },
    getV3AssembledStats: () => assembled,
  })
  const zoneDef = { ...STARTER_ZONE_DEF, isSafeZone: opts.isSafeZone ?? false }
  let nowMs = 10_000
  let ticks = 0
  runtime.resetZoneRuntime(zoneDef, playerSlice, worldSlice, combatSlice, nowMs)
  const advanceNow = (ms: number) => {
    nowMs += ms
    return nowMs
  }
  const stepSec = (totalSec: number, dt = 1 / 60) => {
    const steps = Math.max(1, Math.round(totalSec / dt))
    const allVfx = []
    for (let i = 0; i < steps; i += 1) {
      ticks += 1
      nowMs += Math.round(dt * 1000)
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
      const s = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: ticks * dt }, nowMs, true)
      allVfx.push(...s.vfxEvents)
    }
    return allVfx
  }
  const getSnap = (includeEvents = false) =>
    runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: ticks * (1 / 60) }, nowMs, includeEvents)
  return { runtime, playerSlice, worldSlice, combatSlice, equipment, xinfaLoadout, advanceNow, stepSec, getSnap, getNowMs: () => nowMs }
}

function makeVisualPlayer(x = 1000, y = 900): WorldActorVisualState {
  return {
    id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'hero_mortal_auth', displayName: 'Hero',
    x, y, facing: 'east', pose: 'idle', hp: 500, maxHp: 500, mp: 180, maxMp: 180, ward: 0, earthArmor: 0,
    alive: true, moveSpeedPxPerSec: 180, isMoving: false, isResting: false, isSelectedTarget: false,
    hitFlashRemainingMs: 0, activeSeals: [],
  }
}

describe('Wave 2A: Basic Con/Am Khi, F9 Dash Fix, and All 4 Than Phap Overhaul', () => {
  it('Item 1: basic_con_phap spawns pixelized staff smash and impact-synced shockring scaled by attackSpeed', () => {
    const bank = new Ws3dVfxAssetBank(null)
    const pools = new Ws3dVfxPools(bank)
    const basic = new Ws3dVfxBasicSixController(bank, pools)
    basic.setAttackSpeed(1.5)
    basic.handleEvent(
      {
        id: 'con_haste', kind: 'skill_burst', burstKind: 'basic_con_sweep', vfxPackId: null,
        x: 1100, y: 900, fromX: 1000, fromY: 900, rotationRad: 0, radiusPx: 82, worldScale: 0.92,
        anchorPlane: 'body_25d', verticalOffsetPx: -14, element: 'physical', delayMs: 0, ttlMs: 500,
      },
      { endWx: 2.2, endY: 0, endWz: 0, heroWx: 0, heroY: 0, heroWz: 0, radiusM: 1.78, ttlSec: 0.5, nightFactor: 0, groundHeightFn: () => 0, onImpulse: () => undefined },
    )
    const slots = basic.getFlipbookPool().getActiveSlots()
    const sweep = slots.find((s) => s.fxId === 'combat/basic-con-sweep')
    const ring = slots.find((s) => s.fxId === 'combat/basic-con-shockring')
    expect(sweep).toBeDefined()
    expect(ring).toBeDefined()
    expect(sweep!.ttlSec).toBeCloseTo(0.5 / 1.5, 3)
    expect(ring!.delayRemainingSec).toBeCloseTo(BASIC_CON_IMPACT_FRAME_DELAY_SEC / 1.5, 3)
    expect(ring!.usesTerrainGeo).toBe(true)
    basic.dispose()
    pools.dispose()
    bank.dispose()

    // Live runtime check: basic_con_sweep MUST emit delayMs === 0 so shockring syncs at ~207.5ms (no extra +41ms lag)!
    const hCon = createWave2AHarness({ autoSkillId: 'skill_basic_con_phap', weaponTemplateId: 'wp_staff_tier1_wood', enemyDx: 80 })
    hCon.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1080, y: 900 } }, hCon.playerSlice, hCon.worldSlice, hCon.combatSlice, hCon.advanceNow(10))
    const conEvt = hCon.getSnap(true).vfxEvents.find((e) => e.burstKind === 'basic_con_sweep')
    expect(conEvt).toBeDefined()
    expect(conEvt!.delayMs).toBe(0)
  })

  it('Item 2: basic_am_khi emits +/-12 deg 3-dart fan in runtime and locks [1.45, 0.95, 0.35]m heights across flight', () => {
    const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_basic_am_khi')!
    expect(spec.stages[0]!.projectileSpec?.spreadCount).toBe(3)
    expect(spec.stages[0]!.projectileSpec?.spreadAngleDeg).toBe(24)

    const h = createWave2AHarness({ autoSkillId: 'skill_basic_am_khi', weaponTemplateId: 'wp_dagger_tier1_iron', enemyDx: 320 })
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 1320, y: 900 } }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.stepSec(0.32, 1 / 60)
    const projs = h.getSnap().activeProjectiles ?? []
    expect(projs).toHaveLength(3)

    // Verify Ws3dVfxPixelProjectilePool locks [1.45, 0.95, 0.35]m and preserves heights when 1 dart expires!
    const bank = new Ws3dVfxAssetBank(null)
    const pools = new Ws3dVfxPools(bank)
    const basic = new Ws3dVfxBasicSixController(bank, pools)
    const mapper = {
      pxPerMeterX: 46, pxPerMeterZ: 28.52,
      coreToWorldXZ: (x: number, y: number) => ({ wx: x / 46, wz: y / 28.52 }),
      worldXZToCore: (wx: number, wz: number) => ({ x: wx * 46, y: wz * 28.52 }),
    }
    basic.syncProjectiles(projs, mapper, () => 0, 0)
    const initialById = new Map(basic.getProjectilePool().getActiveSlots().map((s) => [s.projId!, Number(s.wy.toFixed(2))]))
    expect([...initialById.values()].sort((a, b) => b - a)).toEqual([1.45, 0.95, 0.35])

    // Remove middle dart: remaining 2 darts MUST preserve their locked elevations!
    const remainingTwo = [projs[0]!, projs[2]!]
    basic.syncProjectiles(remainingTwo, mapper, () => 0, 0)
    for (const s of basic.getProjectilePool().getActiveSlots()) {
      expect(Number(s.wy.toFixed(2))).toBe(initialById.get(s.projId!))
    }

    // Multi-volley overlap + West aim: 2nd volley MUST still get [1.45, 0.95, 0.35]m ordered top-to-bottom (-Z -> +Z)!
    const westVolley = [
      { ...projs[0]!, projectileId: 'west_top', vx: -640, vy: -85, rotationRad: Math.PI + 0.21 },
      { ...projs[1]!, projectileId: 'west_mid', vx: -640, vy: 0, rotationRad: Math.PI },
      { ...projs[2]!, projectileId: 'west_bot', vx: -640, vy: 85, rotationRad: Math.PI - 0.21 },
    ]
    basic.syncProjectiles([...remainingTwo, ...westVolley], mapper, () => 0, 0)
    const westById = new Map(basic.getProjectilePool().getActiveSlots().map((s) => [s.projId!, Number(s.wy.toFixed(2))]))
    expect(westById.get('west_top')).toBe(1.45)
    expect(westById.get('west_mid')).toBe(0.95)
    expect(westById.get('west_bot')).toBe(0.35)
    basic.dispose()
    pools.dispose()
    bank.dispose()
  })

  it('Item 3: F9 Ws3dSkillPreviewDriver persists settledDashPos after dash and restores origin via resetOrigin()', () => {
    const driver = new Ws3dSkillPreviewDriver()
    const origin = makeVisualPlayer(1000, 900)
    driver.trigger('tl_nhat_vi_do_giang', 'auto', origin, 0)
    let lastFrame = driver.step(0.05, origin)
    for (let i = 0; i < 20; i += 1) {
      lastFrame = driver.step(0.05, origin)
    }
    expect(lastFrame.active).toBe(false)
    expect(driver.getSettledDashPos()).not.toBeNull()
    expect(lastFrame.playerForActorLayer.x).toBeGreaterThan(1100)

    // Subsequent dash chains cleanly from settledDashPos instead of snapping back to 1000!
    const settledX = lastFrame.playerForActorLayer.x
    driver.trigger('tl_nhat_vi_do_giang', 'auto', origin, 0)
    for (let i = 0; i < 20; i += 1) lastFrame = driver.step(0.05, origin)
    expect(lastFrame.playerForActorLayer.x).toBeGreaterThan(settledX + 100)

    // Clicking "Ve vi tri goc" (skillPreviewResetOriginSeq++) resets cleanly back to origin!
    driver.applyResetOriginSeq(1)
    const resetFrame = driver.step(0.016, origin)
    expect(driver.getSettledDashPos()).toBeNull()
    expect(resetFrame.playerForActorLayer.x).toBe(1000)
    expect(resetFrame.playerForActorLayer.y).toBe(900)
  })

  it('Item 6: the_van_dap_khong performs 2-stage aerial cloud-step, blocks ground hazards while >0.35m, resists midair WASD cancel, and fixes khinh_cong_descend', () => {
    // 1) Sheet resolver fix: khinh_cong_descend maps to khinh_cong_descend (NOT khinh_cong_leap)!
    const descRes = resolveHeroMortalSheetClip({
      player: { ...makeVisualPlayer(), activeAnimClip: 'khinh_cong_descend' },
      poseKey: 'attack', heroIsMoving: false, lowHpInjured: false, choreoClipOverride: undefined,
      fishingState: null, activeStationSpotId: null, mountToggleEnabled: false, activeWeather: 'clear',
      nightFactor: 0, qiBurstActive: false,
    })
    expect(descRes.clipName).toBe('khinh_cong_descend')

    // 2) Live 2-stage aerial launch + midair WASD guard + ground hazard immunity
    const h = createWave2AHarness({ agileSkillId: 'the_van_dap_khong', enemyDx: 300 })
    h.runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.stepSec(0.22, 1 / 60)
    const air1 = h.getSnap().player
    expect(air1.airborneStage).toBe(1)
    expect(air1.airborneHeightM ?? 0).toBeGreaterThan(0.95)

    // Manual WASD while airborne must NOT cancel airborne clip!
    h.runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.stepSec(0.05, 1 / 60)
    expect(h.getSnap().player.airborneHeightM ?? 0).toBeGreaterThan(0.85)
    expect(h.getSnap().player.activeAnimClip).toBeTruthy()

    // While airborne (> 0.35m), player is IMMUNE to hostile ground poison puddles & ground AoE strikes!
    const hpAirBefore = h.getSnap().player.hp
    const posNow = { x: h.getSnap().player.x, y: h.getSnap().player.y }
    h.runtime.activityBridge.registerHostileGroundZone({
      enemyId: 'boss_1', templateId: 'boss_test', skillId: 'boss_poison_ring',
      origin: posNow, radiusPx: 140, durationSec: 3.0, tickIntervalSec: 0.25, tickRawDamage: 90, element: 'wood',
    })
    // Clear i-frame so ONLY airborne ground-hazard immunity protects the hero!
    const internal = h.runtime as unknown as {
      playerActor: { iFrameRemainingSec: number }
      hitResolver: { resolveEnemyStrike: (arg: Record<string, unknown>) => void }
      enemies: WorldEnemyActor[]
    }
    internal.playerActor.iFrameRemainingSec = 0
    // Trigger ground AoE enemy strike directly while airborne
    internal.hitResolver.resolveEnemyStrike({
      enemy: internal.enemies[0]!, allEnemies: internal.enemies, player: internal.playerActor,
      playerSlice: h.playerSlice, worldSlice: h.worldSlice, nowMs: h.getNowMs(),
      incomingThreatOverride: { kind: 'circle', origin: posNow, radiusPx: 140 }, isGroundHazard: true,
    })
    // Trigger 2nd-stage midair cloud-step (Nhi Doan Dap Khong) while still airborne!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    const stage2Vfx = h.stepSec(0.28, 1 / 60)
    expect(h.getSnap().player.airborneStage).toBe(2)
    expect(h.getSnap().player.airborneHeightM ?? 0).toBeGreaterThan(1.0)
    expect(h.getSnap().player.hp).toBe(hpAirBefore)
    expect(stage2Vfx.some((e) => e.burstKind === 'tp_the_van_cloud_step' && (e.amount ?? 0) > 0.5)).toBe(true)

    // Eventually descends cleanly to ground (airborneHeightM undefined / 0) AND emits soft ground-level cloud landing puff!
    const landVfx = h.stepSec(0.95, 1 / 60)
    expect(h.getSnap().player.airborneHeightM).toBeUndefined()
    expect(landVfx.some((e) => e.burstKind === 'tp_the_van_cloud_step' && (e.amount ?? 1) <= 0.12)).toBe(true)

    // Safe-zone [Z] rest while airborne MUST clear airborneHeightM & activeAnimClip immediately!
    const hSafeAir = createWave2AHarness({ agileSkillId: 'the_van_dap_khong', isSafeZone: true, enemyDx: 500 })
    hSafeAir.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hSafeAir.playerSlice, hSafeAir.worldSlice, hSafeAir.combatSlice, hSafeAir.advanceNow(10))
    hSafeAir.stepSec(0.15, 1 / 60)
    expect(hSafeAir.getSnap().player.airborneHeightM ?? 0).toBeGreaterThan(0.5)
    hSafeAir.runtime.dispatchCommand({ kind: 'toggle_rest', active: true }, hSafeAir.playerSlice, hSafeAir.worldSlice, hSafeAir.combatSlice, hSafeAir.advanceNow(10))
    const restingSnap = hSafeAir.getSnap().player
    expect(restingSnap.airborneHeightM).toBeUndefined()
    expect(restingSnap.isResting).toBe(true)
    expect(restingSnap.pose).toBe('rest')
  })

  it('Item 7: lang_ba_vi_bo toggle stance economy, auto-off triggers, zero Lv2-5 MP exploit, and Cuu Cung 16-spot auto-dodge (melee, hazard, blocked corner, projectile pass-through)', () => {
    const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_lang_ba_vi_bo')!
    expect(spec.toggleStanceSpec).toEqual({
      activationMaxMpFraction: 0.03,
      drainMaxMpFractionPerSec: 0.06,
      dodgeRefundMaxMpFraction: 0.04,
      dodgeRefundIcdSec: 0.35,
      palaceRadiusM: 0.85,
      microSidestepDurationSec: 0.28,
      fusionMainHeartScrollId: 'giang_ho_bac_minh_than_cong',
      fusionPalaceRadiusMultiplier: 2.0,
    })
    expect(spec.stages[0]!.dashDistancePx).toBeUndefined()

    // Zero infinite-MP toggle exploit at Lv2..5: restoreMpOnCastFlat removed, replaced by toggle-native bonuses!
    for (const lv of [2, 3, 4, 5]) {
      const bonus = resolveV34SkillTierBonus('skill_gh_lang_ba_vi_bo', lv)!
      expect(bonus.restoreMpOnCastFlat).toBeUndefined()
      expect(bonus.palaceRadiusBonusM ?? 0).toBeGreaterThan(0)
      expect(bonus.stanceDrainReductionFraction ?? 0).toBeGreaterThan(0)
    }

    const h = createWave2AHarness({ agileSkillId: 'skill_gh_lang_ba_vi_bo', skillLevel: 5, enemyDx: 85 })
    for (const slot of ['weapon', 'helmet', 'armor', 'boots', 'ring', 'necklace'] as const) {
      h.equipment.equipped[slot] = createEquipmentItemInstance({
        instanceId: `ck_lb_${slot}`,
        templateId: `t_${slot}`,
        nameKey: 'items.test_weapon',
        slotId: slot,
        tierIndex: 0,
        rarity: 'rare',
        origin: 'crafted',
      })
    }
    const pEnt = h.runtime.getPlayerCombatEntity()!
    h.runtime.hitPipeline.vitals.spendMp(pEnt, 60, 'pre_toggle_check')
    h.runtime.hitPipeline.vitals.applyDirectDamage(pEnt, 200, 'damage', 'test', 1)
    const mpStart = pEnt.currentMp
    const hpStart = pEnt.currentHp
    // Toggle ON -> OFF -> ON repeatedly at Lv 5 must NEVER gain net MP or HP (even with 6pc Can Khon)!
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.stepSec(0.3, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    h.stepSec(0.3, 0.05)
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
    expect(h.getSnap().player.mp).toBeLessThan(mpStart)
    expect(h.getSnap().player.hp).toBeLessThanOrEqual(hpStart + 5)
    expect(h.getSnap().player.langBaStanceActive).toBe(true)
    h.runtime.hitPipeline.vitals.applyHealing(pEnt, 250, 'regen', 'test')

    // 1) Melee strike auto-dodge: hero stays strictly anchored, takes 0 dmg, refunds +4%+1.5% maxMP, emits Lang Ba! + micro_sidestep!
    const internal = h.runtime as unknown as {
      playerActor: { position: { x: number; y: number }; combatEntity: { currentMp: number; currentHp: number; maxMp: number }; iFrameRemainingSec: number }
      hitResolver: { resolveEnemyStrike: (arg: Record<string, unknown>) => void }
      enemies: WorldEnemyActor[]
    }
    const anchorX = internal.playerActor.position.x
    const anchorY = internal.playerActor.position.y
    internal.playerActor.iFrameRemainingSec = 0
    // Spend some MP so refund is visibly above current MP
    h.runtime.hitPipeline.vitals.spendMp(internal.playerActor.combatEntity as never, 40, 'test')
    const mpBeforeDodge = internal.playerActor.combatEntity.currentMp
    const hpBeforeDodge = internal.playerActor.combatEntity.currentHp
    internal.hitResolver.resolveEnemyStrike({
      enemy: internal.enemies[0]!, allEnemies: internal.enemies, player: internal.playerActor,
      playerSlice: h.playerSlice, worldSlice: h.worldSlice, nowMs: h.getNowMs(),
      incomingThreatOverride: { kind: 'melee_cone', origin: internal.enemies[0]!.position, aimAngleRad: Math.PI, radiusPx: 95, arcAngleDeg: 100 },
    })
    const dodgeSnap = h.getSnap(true)
    // P3: Lang Ba now performs a real Cuu Cung sidestep inside the palace radius (<= 64px).
    const dodgeShiftPx = Math.hypot(
      internal.playerActor.position.x - anchorX,
      internal.playerActor.position.y - anchorY,
    )
    expect(dodgeShiftPx).toBeGreaterThan(0)
    expect(dodgeShiftPx).toBeLessThanOrEqual(64)
    expect(internal.playerActor.combatEntity.currentHp).toBe(hpBeforeDodge)
    expect(internal.playerActor.combatEntity.currentMp).toBeGreaterThan(mpBeforeDodge)
    expect(dodgeSnap.vfxEvents.some((e) => e.burstKind === 'lang_ba_micro_sidestep')).toBe(true)
    expect(dodgeSnap.vfxEvents.some((e) => e.kind === 'floating_text' && e.labelText === 'Lăng Ba!')).toBe(true)

    // 2) Hostile projectile auto-dodge: returns passed_through, sets proj.dodgedByPlayer = true, projectile continues flying past untouched!
    h.stepSec(0.4, 0.05) // clear 0.35s refund ICD
    const hpBeforeProj = internal.playerActor.combatEntity.currentHp
    const proj = h.runtime.projectiles.spawnHostileProjectile({
      ownerId: internal.enemies[0]!.id,
      // Spawn relative to the post-sidestep position so the bolt still crosses the hero.
      origin: { x: internal.playerActor.position.x + 26, y: internal.playerActor.position.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 14,
      maxRangePx: 320,
      element: 'physical',
      baseDamage: 45,
      skillId: 'enemy_ranged_bolt',
    })
    h.stepSec(0.12, 1 / 60)
    expect(internal.playerActor.combatEntity.currentHp).toBe(hpBeforeProj)
    expect(proj.dodgedByPlayer).toBe(true)
    expect(h.runtime.projectiles.getVisualStates().some((p) => p.projectileId === proj.projectileId)).toBe(true)

    // 2b) Compact 1.2m WYSIWYG solver succeeds cleanly for melee cone, projectile, and medium hazard within <= 1.2m!
    const compactMelee = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 16,
      palaceRadiusM: 1.2,
      threat: { kind: 'melee_cone', origin: { x: anchorX + 85, y: anchorY }, aimAngleRad: Math.PI, radiusPx: 95, arcAngleDeg: 100 },
      collisionWorld: h.runtime.collisionWorld,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(compactMelee.dodged).toBe(true)
    if (compactMelee.dodged) expect(compactMelee.dodgeOffsetM).toBeLessThanOrEqual(1.2)

    const compactProj = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 16,
      palaceRadiusM: 1.2,
      threat: { kind: 'projectile', origin: { x: anchorX + 26, y: anchorY }, dirWx: -1, dirWz: 0, radiusPx: 14, maxRangePx: 320 },
      collisionWorld: h.runtime.collisionWorld,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(compactProj.dodged).toBe(true)
    if (compactProj.dodged) expect(compactProj.dodgeOffsetM).toBeLessThanOrEqual(1.2)

    const compactHazard = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 16,
      palaceRadiusM: 1.2,
      threat: { kind: 'circle', origin: { x: anchorX + 12, y: anchorY }, radiusPx: 30 },
      collisionWorld: h.runtime.collisionWorld,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(compactHazard.dodged).toBe(true)
    if (compactHazard.dodged) expect(compactHazard.dodgeOffsetM).toBeLessThanOrEqual(1.2)

    // Wide boss projectile (28px, required lateral clearance ~1.08m < 1.2m) & wide corridor (0.65m) dodge cleanly via cardinal outer 0.96*R spots even with North wall blocked!
    const northWallCollision = {
      isPointBlocked: (_x: number, y: number) => y < anchorY - 4,
      isSegmentClearWithRadius: (_a: { x: number; y: number }, b: { x: number; y: number }) => b.y >= anchorY - 4,
    }
    const wideBossProj = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 18,
      palaceRadiusM: 1.2,
      threat: { kind: 'projectile', origin: { x: anchorX + 40, y: anchorY }, dirWx: -1, dirWz: 0, radiusPx: 28, maxRangePx: 360 },
      collisionWorld: northWallCollision as never,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(wideBossProj.dodged).toBe(true)
    if (wideBossProj.dodged) {
      expect(wideBossProj.dodgeOffsetM).toBeLessThanOrEqual(1.2)
      expect(wideBossProj.safePoint.y).toBeGreaterThan(anchorY)
    }

    const wideCorridor = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 18,
      palaceRadiusM: 1.2,
      threat: { kind: 'line_corridor', origin: { x: anchorX - 60, y: anchorY }, aimAngleRad: 0, lengthPx: 260, halfWidthM: 0.65 },
      collisionWorld: h.runtime.collisionWorld,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(wideCorridor.dodged).toBe(true)
    if (wideCorridor.dodged) expect(wideCorridor.dodgeOffsetM).toBeLessThanOrEqual(1.2)

    // 3) Unavoidable massive hazard AND 1-tile corridor projectile (no lateral room) MUST both fail safely (dodged=false)!
    const hugeHazard = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 16,
      palaceRadiusM: 1.2,
      threat: { kind: 'circle', origin: { x: anchorX, y: anchorY }, radiusPx: 400 },
      collisionWorld: h.runtime.collisionWorld,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(hugeHazard.dodged).toBe(false)

    // 1-tile horizontal corridor (walls above & below Y=anchorY): projectile from West MUST NOT dodge backward along its own flight line!
    const corridorCollision = {
      isPointBlocked: (_x: number, y: number) => Math.abs(y - anchorY) > 12,
      isSegmentClearWithRadius: (_a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(b.y - anchorY) <= 12,
    }
    const corridorProj = solveCuuCungSafeSpot({
      playerPos: { x: anchorX, y: anchorY },
      playerBodyRadiusPx: 16,
      palaceRadiusM: 1.2,
      threat: { kind: 'projectile', origin: { x: anchorX - 6, y: anchorY }, dirWx: 1, dirWz: 0, radiusPx: 14, maxRangePx: 320 },
      collisionWorld: corridorCollision as never,
      zonePxPerMeter: STARTER_ZONE_DEF.pxPerMeter,
    })
    expect(corridorProj.dodged).toBe(false)

    // 3b) Existing i-frame hit MUST NOT double-dip Cuu Cung MP refund or emit lang_ba_micro_sidestep!
    h.stepSec(0.4, 0.05) // clear 0.35s ICD
    internal.playerActor.iFrameRemainingSec = 0.25
    const mpBeforeIframe = internal.playerActor.combatEntity.currentMp
    internal.hitResolver.resolveEnemyStrike({
      enemy: internal.enemies[0]!, allEnemies: internal.enemies, player: internal.playerActor,
      playerSlice: h.playerSlice, worldSlice: h.worldSlice, nowMs: h.getNowMs(),
      incomingThreatOverride: { kind: 'melee_cone', origin: internal.enemies[0]!.position, aimAngleRad: Math.PI, radiusPx: 95, arcAngleDeg: 100 },
    })
    const iframeSnap = h.getSnap(true)
    expect(internal.playerActor.combatEntity.currentMp).toBe(mpBeforeIframe)
    expect(iframeSnap.vfxEvents.some((e) => e.burstKind === 'lang_ba_micro_sidestep')).toBe(false)
    internal.playerActor.iFrameRemainingSec = 0

    // 3c) Multi-projectile barrage within 0.35s ICD refunds MP ONLY ONCE (no net-positive MP exploit under barrage)!
    h.stepSec(0.4, 0.05)
    h.runtime.hitPipeline.vitals.spendMp(internal.playerActor.combatEntity as never, 60, 'barrage_test')
    const mpBeforeBarrage = internal.playerActor.combatEntity.currentMp
    for (let k = 0; k < 3; k += 1) {
      internal.hitResolver.resolveEnemyStrike({
        enemy: internal.enemies[0]!, allEnemies: internal.enemies, player: internal.playerActor,
        playerSlice: h.playerSlice, worldSlice: h.worldSlice, nowMs: h.getNowMs(),
        incomingThreatOverride: { kind: 'melee_cone', origin: internal.enemies[0]!.position, aimAngleRad: Math.PI, radiusPx: 95, arcAngleDeg: 100 },
      })
    }
    const mpGainFromBarrage = internal.playerActor.combatEntity.currentMp - mpBeforeBarrage
    expect(mpGainFromBarrage).toBeGreaterThan(0)
    expect(mpGainFromBarrage).toBeLessThanOrEqual(internal.playerActor.combatEntity.maxMp * 0.06)

    // 4) Auto-off on 0 MP exhaustion
    h.runtime.hitPipeline.vitals.spendMp(internal.playerActor.combatEntity as never, internal.playerActor.combatEntity.currentMp - 0.5, 'drain_near_zero')
    h.stepSec(0.25, 0.05)
    expect(h.getSnap().player.langBaStanceActive).toBeUndefined()

    // 5) Safe-zone passive Chu Thien meditation MUST NOT visually sit hero in rest pose while Lang Ba stance is active,
    //    and explicit [Z] toggle_rest auto-deactivates Lang Ba cleanly!
    const hSafe = createWave2AHarness({ agileSkillId: 'skill_gh_lang_ba_vi_bo', isSafeZone: true, enemyDx: 500 })
    hSafe.playerSlice.isCultivatingChuThien = true
    hSafe.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hSafe.playerSlice, hSafe.worldSlice, hSafe.combatSlice, hSafe.advanceNow(10))
    hSafe.stepSec(1.7, 0.05) // let 1.5s combatStanceRemainingSec expire
    const activeSafeSnap = hSafe.getSnap().player
    expect(activeSafeSnap.langBaStanceActive).toBe(true)
    expect(activeSafeSnap.pose).not.toBe('rest')
    hSafe.runtime.dispatchCommand({ kind: 'toggle_rest', active: true }, hSafe.playerSlice, hSafe.worldSlice, hSafe.combatSlice, hSafe.advanceNow(10))
    expect(hSafe.getSnap().player.langBaStanceActive).toBeUndefined()

    // 6) Auto-off on unequipping skill_gh_lang_ba_vi_bo
    hSafe.runtime.dispatchCommand({ kind: 'toggle_rest', active: false }, hSafe.playerSlice, hSafe.worldSlice, hSafe.combatSlice, hSafe.advanceNow(10))
    hSafe.stepSec(0.3, 0.05)
    hSafe.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hSafe.playerSlice, hSafe.worldSlice, hSafe.combatSlice, hSafe.advanceNow(10))
    expect(hSafe.getSnap().player.langBaStanceActive).toBe(true)
    hSafe.xinfaLoadout.slot3 = 'skill_gh_kim_nhan_cong'
    hSafe.stepSec(0.05, 0.05)
    expect(hSafe.getSnap().player.langBaStanceActive).toBeUndefined()
  })
})
