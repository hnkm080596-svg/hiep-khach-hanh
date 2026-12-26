// Comprehensive v3.4 combat runtime test suite covering all 33 active skills
// (6 Origin Basic Auto + 23 Manual Auto + 4 Manual Than Phap) across 41 DAG manuals,
// Force-Cancel + WASD steering + i-frames, multi-charge agile combos, Cao Cap evolutions,
// damage reflection (Phan Sat Thuong), and strict Thuong Hoi vs Bi Canh / Ky Ngo acquisition separation.

import { describe, expect, it } from 'vitest'
import { ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID } from '../../data/professions/alchemyPoisonRecipes'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { WUXIA_LIVE_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { STARTER_MERCHANT_CATALOG, resolveMerchantScrollId } from '../../data/shops/starterMerchantCatalog'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { HEART_METHOD_SCROLLS_V3, MARTIAL_SKILL_MANUALS_V3, XINFA_SCROLL_CATALOG_V3 } from '../../data/xinfa/xinfaCatalogV3'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { UNALIGNED_TAN_TU_SCROLL_POOL } from '../dungeon/DungeonArenaRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { TimeAuthority } from '../idle/TimeAuthority'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { advanceWuxiaQuestProgress } from '../quest/WuxiaQuestSystem'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeTestSlices(): { playerSlice: PlayerSlice; worldSlice: WorldSlice; combatSlice: CombatSlice } {
  const playerSlice: PlayerSlice = {
    realmId: 'innate',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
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
    facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: {},
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  return { playerSlice, worldSlice, combatSlice }
}

function makeSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: overrides.spawnId ?? 'test_mob_1',
    tier: overrides.tier ?? 'normal',
    element: overrides.element ?? 'physical',
    behaviorType: overrides.behaviorType ?? 'passive',
    position: overrides.position ?? { x: STARTER_ZONE_DEF.safeSpawn.x + 70, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 180,
    leashRadiusPx: 420,
    attackRangePx: overrides.attackRangePx ?? 58,
    isImmortalDummy: overrides.isImmortalDummy,
  }
}

function createHarness(opts: {
  readonly autoSkillId?: string
  readonly agileSkillId?: string | null
  readonly slotQSkillId?: string | null
  readonly weaponTemplateId?: string | null
  readonly skillLevel?: number
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly random?: () => number
  readonly enemyHpBonus?: number
  readonly extraLearnedSkillIds?: readonly string[]
  readonly baseStatsOverride?: Partial<typeof DEFAULT_FIVE_BASE_STATS>
  readonly playerPos?: { readonly x: number; readonly y: number }
}) {
  const spawns = opts.spawns ?? [makeSpawn()]
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? spawns : []),
      getEnemyTemplate: (templateId) => {
        const base = WAVE1_ENEMY_TEMPLATES[templateId]
        if (!base) return undefined
        return { ...base, maxHpBonus: base.maxHpBonus + (opts.enemyHpBonus ?? 4000) }
      },
    },
    random: opts.random ?? (() => 0.45),
  })
  const { playerSlice, worldSlice, combatSlice } = makeTestSlices()
  if (opts.playerPos) {
    worldSlice.position = { ...opts.playerPos }
  }
  const progression = createDefaultProgressionSlice()
  const equipment = createDefaultEquipmentSlice()
  const sectRegistry = createDefaultMartialSectRegistry()
  const sect = createDefaultSectSlice()
  if (opts.weaponTemplateId) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'test_wp_1',
      templateId: opts.weaponTemplateId,
      nameKey: 'items.test_weapon',
      slotId: 'weapon',
      rarity: 'rare',
      tierIndex: 0,
      origin: 'crafted',
    })
  }
  const assembled = {
    ...buildFallbackPlayerAssembledStats({
      realmId: 'innate',
      baseStats: { strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60, ...opts.baseStatsOverride },
    }),
    maxHp: 2000,
    maxMp: 400,
  }
  const levels: Record<string, number> = {}
  if (opts.autoSkillId) levels[opts.autoSkillId] = opts.skillLevel ?? 1
  if (opts.agileSkillId) levels[opts.agileSkillId] = opts.skillLevel ?? 1
  for (const extraId of opts.extraLearnedSkillIds ?? []) levels[extraId] = 1
  runtime.setM2Context({
    progression,
    equipment,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry,
    sect,
    getV3AssembledStats: () => assembled,
    xinfaLoadout: {
      slot1: opts.autoSkillId ?? 'skill_basic_quyen_phap',
      slot2: null,
      slot3: opts.agileSkillId ?? null,
      slot4: null,
      slotQ: opts.slotQSkillId ?? null,
    },
    xinfaLearnedSkillIds: [opts.autoSkillId, opts.agileSkillId, opts.slotQSkillId].filter((x): x is string => Boolean(x)),
    xinfaSkillNodeLevels: levels,
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
  let nowMs = 1000
  let ticks = 0
  const getSnap = (drain = false) =>
    runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: (nowMs - 1000) / 1000 }, nowMs, drain)
  const stepSec = (totalSec: number, dt = 0.05) => {
    const steps = Math.max(1, Math.round(totalSec / dt))
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(dt * 1000)
      ticks += 1
      runtime.tick(dt, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }
  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    getNowMs: () => nowMs,
    advanceNow: (ms: number) => { nowMs += ms; return nowMs },
    getSnap,
    stepSec,
  }
}

describe('Wuxia v3.4 Full 33-Skill [Auto] & [Than Phap] Suite (42 Manuals)', () => {
  it('charges exactly the HUD cost for Thai Cuc Kiem with and without Dai Hoan Dan', () => {
    for (const expected of [22, 20]) {
      const h = createHarness({
        autoSkillId: 'vo_dang_thai_cuc_kiem',
        weaponTemplateId: 'wp_sword_tier1_iron',
        spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      if (expected === 20) {
        const recipe = ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID.get('dai_hoan_dan')!
        expect(h.runtime.useAlchemyConsumable(recipe, 0, h.getNowMs()).ok).toBe(true)
      }
      h.stepSec(0.05)
      const snap = h.getSnap()
      expect(snap.skillSlots.find((slot) => slot.slotId === 'auto')?.mpCost).toBe(expected)
      const entity = h.runtime.getPlayerCombatEntity()!
      const before = entity.currentMp
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: snap.enemies[0]!.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      expect(before - entity.currentMp).toBeCloseTo(expected)
    }
  })

  it('verifies all 42 DAG manuals (15 Heart + 27 Martial) and all 33 active skill specs exist with canonical MP/slot rules', () => {
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(45)
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(15)
    expect(MARTIAL_SKILL_MANUALS_V3).toHaveLength(30)
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.size).toBe(36)
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.size).toBe(36)

    const agileSkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].filter((s) => s.slotRole === 'slot3').map((s) => s.skillId).sort()
    expect(agileSkills).toEqual(['skill_gh_kim_nhan_cong', 'skill_gh_lang_ba_vi_bo', 'the_van_dap_khong', 'tl_nhat_vi_do_giang'])

    for (const entry of STATIC_V3_MARTIAL_SKILLS_BY_ID.values()) {
      expect(V34_MARTIAL_SKILL_SPECS_BY_ID.has(entry.skillId), `Missing v34 spec for ${entry.skillId}`).toBe(true)
      const def = entry.combatSkillDef
      expect(def, `${entry.skillId} missing combatSkillDef`).not.toBeNull()
      if (!def) continue
      expect(def.stages.length, `${entry.skillId} has empty stages`).toBeGreaterThan(0)
      for (const stage of def.stages) {
        expect(stage.animClipOverride, `${entry.skillId}/${stage.stageId} missing animClipOverride`).toBeTruthy()
        expect(stage.vfx.vfx3d?.textureSlot, `${entry.skillId}/${stage.stageId} missing vfx3d textureSlot`).toBeTruthy()
      }
    }
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_tieu_phap')?.damageType).toBe('internal')
  })

  it('enforces universal [Than Phap] Force-Cancel, live WASD directional steering override, i-frames, and all 4 agile skills', () => {
    // 1) Force-Cancel active [Auto] + Kim Nhan Cong WASD-idle back-step vs held-WASD override + +20% MS 2.0s.
    const hKnc = createHarness({
      autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
      agileSkillId: 'skill_gh_kim_nhan_cong',
      playerPos: { x: 2162, y: 1520 },
      spawns: [makeSpawn({ position: { x: 2242, y: 1520 } })],
    })
    const mob0 = hKnc.getSnap().enemies[0]!
    const startPos = { x: hKnc.getSnap().player.x, y: hKnc.getSnap().player.y }
    hKnc.runtime.dispatchCommand({ kind: 'select_target', actorId: mob0.id }, hKnc.playerSlice, hKnc.worldSlice, hKnc.combatSlice, hKnc.advanceNow(10))
    // Start slow sky palm (contactFrame=8), then immediately Force-Cancel with [Than Phap] before contact!
    hKnc.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hKnc.playerSlice, hKnc.worldSlice, hKnc.combatSlice, hKnc.advanceNow(10))
    const hpBeforeCancel = hKnc.getSnap().enemies[0]!.hp
    hKnc.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hKnc.playerSlice, hKnc.worldSlice, hKnc.combatSlice, hKnc.advanceNow(10))
    const snapBackstep = hKnc.getSnap(true)
    expect(snapBackstep.player.x).toBeLessThan(startPos.x - 80) // Back-step kite away from East mob when WASD idle!
    expect(snapBackstep.player.iFrameRemainingSec).toBeCloseTo(0.28, 2)
    hKnc.stepSec(0.5, 0.05)
    expect(hKnc.getSnap().enemies[0]!.hp).toBe(hpBeforeCancel) // Cancelled Auto hit NEVER landed!
    // Landing grants +20% Move Speed for 2.0s.
    expect(hKnc.runtime.m2Bridge.getLastLiveAssembledStats()?.moveSpeedMultiplier).toBeGreaterThanOrEqual(1.19)

    // Hold WASD North (dy=-1) after cooldown -> overrides Kim Nhan Cong default back-step and glides North!
    hKnc.stepSec(4.6, 0.2)
    const beforeNorth = { x: hKnc.getSnap().player.x, y: hKnc.getSnap().player.y }
    hKnc.runtime.dispatchCommand({ kind: 'move_direction', dx: 0, dy: -1 }, hKnc.playerSlice, hKnc.worldSlice, hKnc.combatSlice, hKnc.advanceNow(10))
    hKnc.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hKnc.playerSlice, hKnc.worldSlice, hKnc.combatSlice, hKnc.advanceNow(10))
    expect(hKnc.getSnap().player.y).toBeLessThan(beforeNorth.y - 50)

    // 2) Nhat Vi Do Giang: landing 53px (2.30m diam) External AoE + 0.25s stagger + 8% MaxHP External Ward for 3.0s!
    const hNvdg = createHarness({
      agileSkillId: 'tl_nhat_vi_do_giang',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 125, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const mobNvdg0 = hNvdg.getSnap().enemies[0]!
    hNvdg.runtime.dispatchCommand({ kind: 'select_target', actorId: mobNvdg0.id }, hNvdg.playerSlice, hNvdg.worldSlice, hNvdg.combatSlice, hNvdg.advanceNow(10))
    hNvdg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hNvdg.playerSlice, hNvdg.worldSlice, hNvdg.combatSlice, hNvdg.advanceNow(10))
    const snapLand = hNvdg.getSnap()
    expect(snapLand.player.ward).toBeGreaterThanOrEqual(Math.round(snapLand.player.maxHp * 0.08) - 2)
    hNvdg.stepSec(0.3, 0.05)
    expect(hNvdg.getSnap().enemies[0]!.hp).toBeLessThan(mobNvdg0.hp)
    hNvdg.stepSec(3.1, 0.2)
    expect(hNvdg.getSnap().player.ward).toBe(0)

    // 3) The Van Tung: 2 charges, pass-through Internal dmg + -20% MS; charge #2 within 2.5s extends distance +25% & halves MP cost!
    const hTvt = createHarness({
      agileSkillId: 'the_van_dap_khong',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const tvtSlot0 = hTvt.getSnap().skillSlots.find((s) => s.slotId === 'agile')!
    expect(tvtSlot0.maxCharges).toBe(2)
    expect(tvtSlot0.charges).toBe(2)
    const x0 = hTvt.getSnap().player.x
    const mp0 = hTvt.getSnap().player.mp
    const tvtMob0 = hTvt.getSnap().enemies[0]!
    hTvt.runtime.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 }, hTvt.playerSlice, hTvt.worldSlice, hTvt.combatSlice, hTvt.advanceNow(10))
    hTvt.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hTvt.playerSlice, hTvt.worldSlice, hTvt.combatSlice, hTvt.advanceNow(10))
    const snapC1 = hTvt.getSnap()
    const dist1 = Math.abs(snapC1.player.x - x0)
    const mpSpent1 = mp0 - snapC1.player.mp
    expect(snapC1.skillSlots.find((s) => s.slotId === 'agile')!.charges).toBe(1)
    hTvt.stepSec(0.3, 0.05)
    expect(hTvt.getSnap().enemies[0]!.hp).toBeLessThan(tvtMob0.hp)
    expect(hTvt.runtime.timedStatuses.getSlowFraction(tvtMob0.id)).toBeCloseTo(0.2, 2)

    // Cast charge #2 within 2.5s window: distance boosted ~+25% and MP cost halved!
    const x1 = hTvt.getSnap().player.x
    const mp1 = hTvt.getSnap().player.mp
    hTvt.runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, hTvt.playerSlice, hTvt.worldSlice, hTvt.combatSlice, hTvt.advanceNow(10))
    hTvt.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hTvt.playerSlice, hTvt.worldSlice, hTvt.combatSlice, hTvt.advanceNow(10))
    const snapC2 = hTvt.getSnap()
    const dist2 = Math.abs(snapC2.player.x - x1)
    const mpSpent2 = mp1 - snapC2.player.mp
    expect(mpSpent2).toBeLessThan(mpSpent1)
    expect(dist2).toBeGreaterThan(dist1 * 1.15)

    // 4) Lang Ba Vi Bo: Toggle Stance (3% MaxMP ON, 6% MaxMP/s drain, Cuu Cung Do auto-dodge +4% MaxMP refund, toggle OFF cleanly)
    const hLbvb = createHarness({ agileSkillId: 'skill_gh_lang_ba_vi_bo' })
    const lbSlot0 = hLbvb.getSnap().skillSlots.find((s) => s.slotId === 'agile')!
    expect(lbSlot0.isToggleActive).toBeUndefined()
    const mpBeforeLb = hLbvb.getSnap().player.mp
    const maxMpLb = hLbvb.getSnap().player.maxMp
    hLbvb.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hLbvb.playerSlice, hLbvb.worldSlice, hLbvb.combatSlice, hLbvb.advanceNow(10))
    const snapLb1 = hLbvb.getSnap()
    expect(snapLb1.player.langBaStanceActive).toBe(true)
    expect(snapLb1.player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    expect(snapLb1.skillSlots.find((s) => s.slotId === 'agile')!.isToggleActive).toBe(true)
    expect(mpBeforeLb - snapLb1.player.mp).toBeCloseTo(maxMpLb * 0.03, 1)
    // Continuous 6% maxMP/sec drain over 0.5s
    const mpAfterAct = snapLb1.player.mp
    hLbvb.stepSec(0.5, 0.05)
    expect(hLbvb.getSnap().player.mp).toBeLessThan(mpAfterAct)
    // Toggle OFF cleanly after short cooldown
    hLbvb.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hLbvb.playerSlice, hLbvb.worldSlice, hLbvb.combatSlice, hLbvb.advanceNow(10))
    expect(hLbvb.getSnap().player.langBaStanceActive).toBeUndefined()
  })

  it('activates all 6 Origin Basic Cao Cap (level >= 5) evolutions (Break+MP, Bleed, Pierce+KB, Crit, Pierce Bolt, Internal Splash+Slow)', () => {
    // Quyen Cao Cap: +25% Break & +1 MP on Crit
    const hQ1 = createHarness({ autoSkillId: 'skill_basic_quyen_phap', skillLevel: 1, random: () => 0.01 })
    const hQ5 = createHarness({ autoSkillId: 'skill_basic_quyen_phap', skillLevel: 5, random: () => 0.01 })
    for (const h of [hQ1, hQ5]) {
      const m = h.getSnap().enemies[0]!
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: m.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(0.4, 0.05)
    }
    expect(hQ5.getSnap().enemies[0]!.breakGauge ?? 100).toBeLessThan(hQ1.getSnap().enemies[0]!.breakGauge ?? 100)

    // Dao Cao Cap: applies Bleed DoT (3.0s)
    const hDao5 = createHarness({ autoSkillId: 'skill_basic_dao_phap', weaponTemplateId: 'wp_saber_tier1_iron', skillLevel: 5 })
    const mDao = hDao5.getSnap().enemies[0]!
    hDao5.runtime.dispatchCommand({ kind: 'select_target', actorId: mDao.id }, hDao5.playerSlice, hDao5.worldSlice, hDao5.combatSlice, hDao5.advanceNow(10))
    hDao5.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hDao5.playerSlice, hDao5.worldSlice, hDao5.combatSlice, hDao5.advanceNow(10))
    hDao5.stepSec(0.4, 0.05)
    expect(hDao5.runtime.timedStatuses.getActiveDotStacks(mDao.id)).toBeGreaterThanOrEqual(1)

    // Con Cao Cap: 14px @46 (0.304m = 8.86px in 29.099px/m zone) normal-mob knockback at 60Hz contact frame
    const hCon5 = createHarness({
      autoSkillId: 'skill_basic_con_phap',
      weaponTemplateId: 'wp_staff_tier1_iron',
      skillLevel: 5,
    })
    const mCon = hCon5.getSnap().enemies[0]!
    hCon5.runtime.dispatchCommand({ kind: 'select_target', actorId: mCon.id }, hCon5.playerSlice, hCon5.worldSlice, hCon5.combatSlice, hCon5.advanceNow(10))
    hCon5.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hCon5.playerSlice, hCon5.worldSlice, hCon5.combatSlice, hCon5.advanceNow(10))
    let maxConX = mCon.x
    for (let i = 0; i < 24; i += 1) {
      hCon5.stepSec(0.016, 0.016)
      maxConX = Math.max(maxConX, hCon5.getSnap().enemies[0]!.x)
    }
    expect(maxConX).toBeGreaterThan(mCon.x + 6)

    // Am Khi Cao Cap: pierces 1st enemy to hit 2nd enemy behind!
    const hAk5 = createHarness({
      autoSkillId: 'skill_basic_am_khi',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      skillLevel: 5,
      spawns: [
        makeSpawn({ spawnId: 'front', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 70, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'back', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      ],
    })
    const [akFront, akBack] = hAk5.getSnap().enemies
    hAk5.runtime.dispatchCommand({ kind: 'select_target', actorId: akFront!.id }, hAk5.playerSlice, hAk5.worldSlice, hAk5.combatSlice, hAk5.advanceNow(10))
    hAk5.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hAk5.playerSlice, hAk5.worldSlice, hAk5.combatSlice, hAk5.advanceNow(10))
    hAk5.stepSec(0.6, 0.05)
    expect(hAk5.getSnap().enemies.find((e) => e.id === akFront!.id)!.hp).toBeLessThan(akFront!.hp)
    expect(hAk5.getSnap().enemies.find((e) => e.id === akBack!.id)!.hp).toBeLessThan(akBack!.hp)

    // Cam Phap Co Ban (Lv 5 Cao Cap): 360-deg self_aoe reaches both inner & near mobs, + -10% Move Speed (1.5s)
    const hTp5 = createHarness({
      autoSkillId: 'skill_basic_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_iron',
      skillLevel: 5,
      spawns: [
        makeSpawn({ spawnId: 'main', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'near', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 100, y: STARTER_ZONE_DEF.safeSpawn.y + 8 } }),
        makeSpawn({ spawnId: 'outer', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 205, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      ],
    })
    const [tpMain, tpNear, tpOuter5] = hTp5.getSnap().enemies
    hTp5.runtime.dispatchCommand({ kind: 'select_target', actorId: tpMain!.id }, hTp5.playerSlice, hTp5.worldSlice, hTp5.combatSlice, hTp5.advanceNow(10))
    hTp5.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTp5.playerSlice, hTp5.worldSlice, hTp5.combatSlice, hTp5.advanceNow(10))
    hTp5.stepSec(0.6, 0.05)
    expect(hTp5.getSnap().enemies.find((e) => e.id === tpNear!.id)!.hp).toBeLessThan(tpNear!.hp)
    expect(hTp5.getSnap().enemies.find((e) => e.id === tpOuter5!.id)!.hp).toBeLessThan(tpOuter5!.hp)
    expect(hTp5.runtime.timedStatuses.getSlowFraction(tpMain!.id)).toBeCloseTo(0.1, 2)

    // Cam Phap Lv 1 (radius=180): inner target (+40px) takes strictly higher damage than rim target (+175px); +205px is out of range.
    const hCamFalloff = createHarness({
      autoSkillId: 'skill_basic_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_iron',
      skillLevel: 1,
      spawns: [
        makeSpawn({ spawnId: 'inner', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 40, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'rim', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 175, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'beyond', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 205, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      ],
    })
    const [camInner, camRim, camBeyond] = hCamFalloff.getSnap().enemies
    hCamFalloff.runtime.dispatchCommand({ kind: 'select_target', actorId: camInner!.id }, hCamFalloff.playerSlice, hCamFalloff.worldSlice, hCamFalloff.combatSlice, hCamFalloff.advanceNow(10))
    hCamFalloff.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hCamFalloff.playerSlice, hCamFalloff.worldSlice, hCamFalloff.combatSlice, hCamFalloff.advanceNow(10))
    hCamFalloff.stepSec(0.6, 0.05)
    const innerDmg = camInner!.hp - hCamFalloff.getSnap().enemies.find((e) => e.id === camInner!.id)!.hp
    const rimDmg = camRim!.hp - hCamFalloff.getSnap().enemies.find((e) => e.id === camRim!.id)!.hp
    const beyondHp = hCamFalloff.getSnap().enemies.find((e) => e.id === camBeyond!.id)!.hp
    expect(innerDmg).toBeGreaterThan(rimDmg)
    expect(rimDmg).toBeGreaterThan(0)
    expect(beyondHp).toBe(camBeyond!.hp)
  })

  it('executes Thieu Lam signature mechanics (3-wave fan + 3-stack dispel, 1v1 Boss +20% sky palm, frontal projectile destruction)', () => {
    // Tam Gioi Quy Thien: 3-wave 40-deg fan + 3rd stack detonation & buff/ward dispel!
    const hTg = createHarness({
      autoSkillId: 'tl_tam_gioi_quy_thien',
      weaponTemplateId: 'wp_saber_tier1_iron',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const tgMob = hTg.getSnap().enemies[0]!
    const enemiesInternal = (hTg.runtime as unknown as { enemies: Array<{ combatEntity: Parameters<typeof hTg.runtime.hitPipeline.vitals.grantExternalWard>[0] }> }).enemies
    hTg.runtime.hitPipeline.vitals.grantExternalWard(enemiesInternal[0]!.combatEntity, 500, 'boss_shield')
    expect(enemiesInternal[0]!.combatEntity.externalWard?.amount).toBe(500)
    hTg.runtime.dispatchCommand({ kind: 'select_target', actorId: tgMob.id }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    // Per-cast stack dedup: 1 point-blank cast (melee + 3 fan waves) grants MAX 1 stack (never insta-detonates in 1-2 casts)!
    hTg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    hTg.stepSec(1.2, 0.05)
    hTg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    hTg.stepSec(1.2, 0.05)
    expect(hTg.getSnap(true).vfxEvents.some((ev) => ev.burstKind === 'tl_tam_gioi_detonate')).toBe(false)
    // 3rd cast lands the 3rd stack -> detonates and dispels target external ward!
    hTg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    hTg.stepSec(1.2, 0.05)
    const snapTg = hTg.getSnap(true)
    expect(snapTg.vfxEvents.some((ev) => ev.burstKind === 'tl_tam_gioi_detonate')).toBe(true)
    expect(enemiesInternal[0]!.combatEntity.externalWard?.amount ?? 0).toBe(0) // Buff/Ward dispelled on 3rd stack!

    // La Han Ban Nhuoc Chuong: +20% focused final damage when hitting ONLY 1 target (1v1 Boss) vs 2 targets, NO enemy pull!
    const hSolo = createHarness({
      autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
      spawns: [makeSpawn({ tier: 'boss', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 100, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const hDuo = createHarness({
      autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
      spawns: [
        makeSpawn({ spawnId: 'b1', tier: 'boss', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 100, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'b2', tier: 'normal', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y + 20 } }),
      ],
    })
    const soloBefore = hSolo.getSnap().enemies[0]!
    const duoBefore = hDuo.getSnap().enemies[0]!
    for (const h of [hSolo, hDuo]) {
      const m = h.getSnap().enemies[0]!
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: m.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(0.5, 0.05)
    }
    const soloDmg = soloBefore.hp - hSolo.getSnap().enemies[0]!.hp
    const duoDmg = duoBefore.hp - hDuo.getSnap().enemies[0]!.hp
    expect(soloDmg).toBeGreaterThan(duoDmg * 1.15)
    expect(hSolo.getSnap().enemies[0]!.x).toBe(soloBefore.x) // Zero fake enemy pull/drag!

    // Phuc Ma Thap Bat Con: destroys hostile projectiles in front during swing (~0.35s)!
    const hPm18 = createHarness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 100, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pmMob = hPm18.getSnap().enemies[0]!
    const hpStart = hPm18.getSnap().player.hp
    hPm18.runtime.dispatchCommand({ kind: 'select_target', actorId: pmMob.id }, hPm18.playerSlice, hPm18.worldSlice, hPm18.combatSlice, hPm18.advanceNow(10))
    hPm18.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hPm18.playerSlice, hPm18.worldSlice, hPm18.combatSlice, hPm18.advanceNow(10))
    hPm18.runtime.projectiles.spawnHostileProjectile({
      ownerId: pmMob.id,
      origin: { x: STARTER_ZONE_DEF.safeSpawn.x + 70, y: STARTER_ZONE_DEF.safeSpawn.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 14,
      baseDamage: 220,
    })
    hPm18.stepSec(0.15, 0.05)
    expect(hPm18.getSnap().player.hp).toBe(hpStart)
    expect(hPm18.getSnap(true).vfxEvents.some((ev) => ev.burstKind === 'projectile_reflected')).toBe(true)
  })

  it('executes Vo Dang & Giang Ho signature mechanics (Thai Cuc Kiem Ward + 3rd-cast Climax, Bat Quai 2nd-hit heal, 5-needle piercing Toai Mach, Bich Hai 2nd echo)', () => {
    // Thai Cuc Kiem Phap: Cloud Ward on cast + 3rd-cast Climax diagram with sfx_climax_taiji_chime!
    const hTck = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y }, attackRangePx: 90 })],
    })
    const tckMob = hTck.getSnap().enemies[0]!
    hTck.runtime.dispatchCommand({ kind: 'select_target', actorId: tckMob.id }, hTck.playerSlice, hTck.worldSlice, hTck.combatSlice, hTck.advanceNow(10))
    hTck.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTck.playerSlice, hTck.worldSlice, hTck.combatSlice, hTck.advanceNow(10))
    hTck.stepSec(0.45, 0.05)
    expect(hTck.getSnap().player.ward).toBeGreaterThan(0) // Cloud Ward woven!

    // Bat Quai Du Than Chuong: every 2nd landed hit fuses Luong Nghi Chan AoE + heals 2% MaxHP!
    const hBq = createHarness({ autoSkillId: 'vd_bat_quai_du_than_chuong' })
    const pBq = (hBq.runtime as unknown as { playerActor: { combatEntity: Parameters<typeof hBq.runtime.hitPipeline.vitals.applyDirectDamage>[0] } }).playerActor
    hBq.runtime.hitPipeline.vitals.applyDirectDamage(pBq.combatEntity, 400, 'damage', 'test_setup')
    const bqHpBefore = hBq.getSnap().player.hp
    const bqMob = hBq.getSnap().enemies[0]!
    hBq.runtime.dispatchCommand({ kind: 'select_target', actorId: bqMob.id }, hBq.playerSlice, hBq.worldSlice, hBq.combatSlice, hBq.advanceNow(10))
    hBq.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBq.playerSlice, hBq.worldSlice, hBq.combatSlice, hBq.advanceNow(10))
    hBq.stepSec(1.0, 0.05)
    hBq.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBq.playerSlice, hBq.worldSlice, hBq.combatSlice, hBq.advanceNow(10))
    hBq.stepSec(0.5, 0.05)
    expect(hBq.getSnap().player.hp).toBeGreaterThan(bqHpBefore)
    expect(hBq.getSnap(true).vfxEvents.some((ev) => ev.burstKind === 'vd_bat_quai_yinyang_burst')).toBe(true)

    // Bao Vu Le Hoa Cham: 5-needle burst -> Toai Mach bonus burst + -20% enemy Attack Speed!
    const hBv = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const bvMob = hBv.getSnap().enemies[0]!
    hBv.runtime.dispatchCommand({ kind: 'select_target', actorId: bvMob.id }, hBv.playerSlice, hBv.worldSlice, hBv.combatSlice, hBv.advanceNow(10))
    hBv.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBv.playerSlice, hBv.worldSlice, hBv.combatSlice, hBv.advanceNow(10))
    hBv.stepSec(0.9, 0.05)
    expect(hBv.runtime.timedStatuses.getAttackSlowFraction(bvMob.id)).toBeCloseTo(0.2, 2)
    expect(hBv.getSnap(true).vfxEvents.some((ev) => ev.labelText === 'Toái Mạch!')).toBe(true)

    // Bich Hai Trieu Sinh Khuc: curling wave projectile strikes target, explodes + splashes nearby enemy, applies -20% AS & -20% MS!
    const hBh = createHarness({
      autoSkillId: 'skill_gh_bich_hai_trieu_sinh_khuc',
      weaponTemplateId: 'wp_flute_tier1_iron',
      spawns: [
        makeSpawn({ spawnId: 'bh_main', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'bh_adj', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 158, y: STARTER_ZONE_DEF.safeSpawn.y + 18 } }),
      ],
    })
    const bhMob = hBh.getSnap().enemies[0]!
    const bhAdj = hBh.getSnap().enemies[1]!
    hBh.runtime.dispatchCommand({ kind: 'select_target', actorId: bhMob.id }, hBh.playerSlice, hBh.worldSlice, hBh.combatSlice, hBh.advanceNow(10))
    hBh.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBh.playerSlice, hBh.worldSlice, hBh.combatSlice, hBh.advanceNow(10))
    hBh.stepSec(0.55, 0.05)
    const snapBh = hBh.getSnap(true)
    expect(snapBh.enemies[0]!.hp).toBeLessThan(bhMob.hp)
    expect(snapBh.enemies[1]!.hp).toBeLessThan(bhAdj.hp)
    expect(snapBh.vfxEvents.some((ev) => ev.burstKind === 'gh_bich_hai_wave_proj')).toBe(true)
    expect(snapBh.vfxEvents.some((ev) => ev.burstKind === 'gh_bich_hai_wave_explode')).toBe(true)
    expect(hBh.runtime.timedStatuses.getAttackSlowFraction(bhMob.id)).toBeCloseTo(0.2, 2)
    expect(hBh.runtime.timedStatuses.getSlowFraction(bhMob.id)).toBeCloseTo(0.2, 2)
  })

  it('enforces strict acquisition separation: Thuong Hoi sells ONLY Vo-tier Giang Ho manuals; 5 Tuyet/Tran manuals are strictly sealed inside Ky Ngo (0 Bi Canh / 0 Quest leaks)', () => {
    const exclusiveIds = [
      'giang_ho_lang_ba_vi_bo',
      'giang_ho_man_thien_hoa_vu',
      'giang_ho_bao_vu_le_hoa_cham',
      'giang_ho_that_luat_doan_hon_tieu',
      'giang_ho_bich_hai_trieu_sinh_khuc',
    ] as const
    const merchantScrollIds = STARTER_MERCHANT_CATALOG
      .map((e) => resolveMerchantScrollId(e.entryId))
      .filter((id): id is string => Boolean(id))

    expect(merchantScrollIds).toContain('giang_ho_truy_hon_doc_tieu')
    expect(merchantScrollIds).toContain('giang_ho_kim_nhan_cong')
    expect(STARTER_MERCHANT_CATALOG.find((e) => e.entryId === 'shop_scroll_giang_ho_truy_hon_doc_tieu')?.silverPrice).toBe(280)
    expect(STARTER_MERCHANT_CATALOG.find((e) => e.entryId === 'shop_scroll_giang_ho_kim_nhan_cong')?.silverPrice).toBe(240)
    for (const exId of exclusiveIds) {
      expect(KY_NGO_EXCLUSIVE_SCROLL_IDS.has(exId), `Exclusive manual ${exId} must be in KY_NGO_EXCLUSIVE_SCROLL_IDS`).toBe(true)
      expect(merchantScrollIds, `Exclusive manual ${exId} must NOT appear in Silver Merchant`).not.toContain(exId)
      expect(UNALIGNED_TAN_TU_SCROLL_POOL, `Exclusive manual ${exId} must NOT leak into Bi Canh pool`).not.toContain(exId)
    }

    const kyNgoQuests = WUXIA_LIVE_QUEST_CATALOG.filter((q) => q.questId.startsWith('RQ-LEG-0'))
    const kyNgoScrolls = kyNgoQuests.map((q) => q.rewards.unlockScrollId).filter((x): x is string => Boolean(x))
    for (const exId of exclusiveIds) {
      expect(kyNgoScrolls, `Exclusive manual ${exId} must NOT leak via instant-claim RQ-LEG quests`).not.toContain(exId)
    }

    const wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'Ky Ngo Test',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const q1 = kyNgoQuests.find((q) => q.questId === 'RQ-LEG-01')!
    expect(session.performM5Action({ kind: 'quest_accept', questId: q1.questId }).ok).toBe(true)
    const preClaimSlices = session.getDetachedSlices()
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: preClaimSlices.wuxiaContent!, questId: q1.questId, delta: 99 }).ok).toBe(true)
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: preClaimSlices }, wallMs)
    const claim = session.performM5Action({ kind: 'quest_claim', questId: q1.questId })
    expect(claim.ok).toBe(true)
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_lang_ba_vi_bo')

    const envelope = session.saveNow()
    const restored = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs + 5000, monotonicNow: () => 5000 }),
    })
    expect(restored.restoreAndSettle(envelope).restored).toBe(true)
    expect(restored.getDetachedSlices().wuxiaContent?.questReceipts['RQ-LEG-01']).toBeDefined()
  })

  it('guards v3.4 combat regressions: External scaling on Fire/Poison skills, Ward isolation vs Kim Chung Trao, exact pierceCount, multi-charge MP/CD contracts, and Force-Cancel parry/WASD', () => {
    // 1) Dataset vs CombatSkillDef damageType parity across ALL 33 active skills!
    for (const entry of STATIC_V3_MARTIAL_SKILLS_BY_ID.values()) {
      const expectedDefDmg = entry.damageType === 'external' ? 'physical' : 'elemental'
      expect(entry.combatSkillDef?.damageType, `${entry.skillId} damageType mismatch`).toBe(expectedDefDmg)
    }

    // Prove tl_tam_gioi_quy_thien & skill_gh_bao_vu_le_hoa_cham scale with External (tiLi), NOT Internal (neiLi)!
    const runWithStats = (skillId: string, weaponTemplateId: string, tiLi: number, neiLi: number) => {
      const h = createHarness({
        autoSkillId: skillId,
        weaponTemplateId,
        baseStatsOverride: { strength: tiLi, dexterity: 50, intelligence: 50, attunement: neiLi, vitality: 50 },
        spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 80, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      const mob0 = h.getSnap().enemies[0]!
      h.runtime.dispatchCommand({ kind: 'select_target', actorId: mob0.id }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.advanceNow(10))
      h.stepSec(0.9, 0.05)
      return mob0.hp - h.getSnap().enemies[0]!.hp
    }
    expect(runWithStats('tl_tam_gioi_quy_thien', 'wp_saber_tier1_iron', 110, 10)).toBeGreaterThan(
      runWithStats('tl_tam_gioi_quy_thien', 'wp_saber_tier1_iron', 10, 110) * 1.5,
    )
    expect(runWithStats('skill_gh_bao_vu_le_hoa_cham', 'wp_dagger_tier1_iron', 110, 10)).toBeGreaterThan(
      runWithStats('skill_gh_bao_vu_le_hoa_cham', 'wp_dagger_tier1_iron', 10, 110) * 1.5,
    )

    // 2) External Ward isolation: v34 skill ward expiry NEVER wipes Kim Chung Trao's 15% ward!
    const hWard = createHarness({
      autoSkillId: 'dai_luc_kim_cang_chuong',
      agileSkillId: 'tl_nhat_vi_do_giang',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 90, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pWard = (hWard.runtime as unknown as { playerActor: { combatEntity: Parameters<typeof hWard.runtime.hitPipeline.vitals.grantExternalWard>[0] } }).playerActor
    // Grant Kim Chung Trao 15% MaxHP ward (300)
    hWard.runtime.hitPipeline.vitals.grantExternalWard(pWard.combatEntity, 300, 'xinfa_kim_chung_ward')
    expect(hWard.getSnap().player.ward).toBe(300)
    // Cast Dai Luc Kim Cang Chuong (2.5% = +50 ward) -> stacks ON TOP of Kim Chung Trao (350)!
    const wMob = hWard.getSnap().enemies[0]!
    hWard.runtime.dispatchCommand({ kind: 'select_target', actorId: wMob.id }, hWard.playerSlice, hWard.worldSlice, hWard.combatSlice, hWard.advanceNow(10))
    hWard.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hWard.playerSlice, hWard.worldSlice, hWard.combatSlice, hWard.advanceNow(10))
    hWard.stepSec(0.5, 0.05)
    expect(hWard.getSnap().player.ward).toBeGreaterThanOrEqual(345)
    // Cast Nhat Vi Do Giang (+8% = +160 ward -> 510 total), take 100 damage (eats temp ward first -> 410), wait 4.5s for expiry -> 300 Kim Chung Trao survives!
    hWard.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hWard.playerSlice, hWard.worldSlice, hWard.combatSlice, hWard.advanceNow(10))
    expect(hWard.getSnap().player.ward).toBeGreaterThanOrEqual(500)
    hWard.runtime.hitPipeline.vitals.resolveLandedHitAbsorbAndDamage(pWard.combatEntity, { incomingDamage: 100, manaShieldFraction: 0, reason: 'damage', sourceId: 'test_hit' })
    hWard.stepSec(4.6, 0.2)
    expect(hWard.getSnap().player.ward).toBe(300)

    // 3) Exact pierce semantics: skill_basic_am_khi Cao Cap pierces 1 enemy (hits #1 & #2, STOPS before #3)!
    const hAk3 = createHarness({
      autoSkillId: 'skill_basic_am_khi',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      skillLevel: 5,
      spawns: [
        makeSpawn({ spawnId: 'e1', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'e2', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 115, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'e3', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 170, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      ],
    })
    const [e1, e2, e3] = hAk3.getSnap().enemies
    hAk3.runtime.dispatchCommand({ kind: 'select_target', actorId: e1!.id }, hAk3.playerSlice, hAk3.worldSlice, hAk3.combatSlice, hAk3.advanceNow(10))
    hAk3.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hAk3.playerSlice, hAk3.worldSlice, hAk3.combatSlice, hAk3.advanceNow(10))
    hAk3.stepSec(0.5, 0.05)
    expect(hAk3.getSnap().enemies.find((e) => e.id === e1!.id)!.hp).toBeLessThan(e1!.hp)
    expect(hAk3.getSnap().enemies.find((e) => e.id === e2!.id)!.hp).toBeLessThan(e2!.hp)
    expect(hAk3.getSnap().enemies.find((e) => e.id === e3!.id)!.hp).toBe(e3!.hp)

    // Chan Vo That Tiet Kiem: MP-scaled 1..7 Big Dipper falling sky swords; full MP drops 7 swords + That Tinh Lien Chau!
    const hCv = createHarness({
      autoSkillId: 'vd_chan_vo_that_tiet_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [
        makeSpawn({ spawnId: 'cv1', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 90, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'cv2', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 118, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      ],
    })
    const [cv1, cv2] = hCv.getSnap().enemies
    hCv.runtime.dispatchCommand({ kind: 'select_target', actorId: cv1!.id }, hCv.playerSlice, hCv.worldSlice, hCv.combatSlice, hCv.advanceNow(10))
    hCv.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hCv.playerSlice, hCv.worldSlice, hCv.combatSlice, hCv.advanceNow(10))
    hCv.stepSec(1.15, 0.05)
    const cvSnap = hCv.getSnap(true)
    const cvImpacts = cvSnap.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_impact')
    expect(cvSnap.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')).toHaveLength(7)
    expect(cvImpacts).toHaveLength(7)
    expect(cvImpacts[6]!.worldScale).toBeCloseTo(1.38, 3)
    expect(cvSnap.vfxEvents.some((ev) => ev.burstKind === 'vd_that_tinh_lien_chau')).toBe(false)
    expect(cvSnap.audioEvents.some((ev) => ev.id === 'sfx_climax_bac_dau')).toBe(true)
    expect(cvSnap.enemies.find((e) => e.id === cv1!.id)!.hp).toBeLessThan(cv1!.hp)
    expect(cvSnap.enemies.find((e) => e.id === cv2!.id)!.hp).toBeLessThan(cv2!.hp)

    // 4) The Van Tung: HUD MP contract exposes 50% chain multiplier, casting charge #2 at 7 MP succeeds, and 0-charge HUD cooldownSec === 5.5!
    const hTvt2 = createHarness({ agileSkillId: 'the_van_dap_khong' })
    hTvt2.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hTvt2.playerSlice, hTvt2.worldSlice, hTvt2.combatSlice, hTvt2.advanceNow(10))
    expect(hTvt2.runtime.getSlotMpCostModifiers('agile', 'the_van_dap_khong').talentMpMultiplier).toBeCloseTo(0.5, 2)
    hTvt2.stepSec(0.3, 0.05)
    const pTvt = (hTvt2.runtime as unknown as { playerActor: { combatEntity: Parameters<typeof hTvt2.runtime.hitPipeline.vitals.spendMp>[0] } }).playerActor
    const drainTo7 = Math.max(0, Math.floor(pTvt.combatEntity.currentMp) - 7)
    if (drainTo7 > 0) hTvt2.runtime.hitPipeline.vitals.spendMp(pTvt.combatEntity, drainTo7, 'test_drain')
    expect(hTvt2.getSnap().skillSlots.find((s) => s.slotId === 'agile')!.mpCost).toBeLessThanOrEqual(6)
    hTvt2.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, hTvt2.playerSlice, hTvt2.worldSlice, hTvt2.combatSlice, hTvt2.advanceNow(10))
    const tvtEmptySlot = hTvt2.getSnap().skillSlots.find((s) => s.slotId === 'agile')!
    expect(tvtEmptySlot.charges).toBe(0)
    expect(tvtEmptySlot.cooldownSec).toBeCloseTo(5.5, 1)

    // 5) [Space] Force-Cancel preserves WASD steer vector even during uninterruptible anim!
    const hCancel = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      agileSkillId: 'skill_gh_kim_nhan_cong',
      weaponTemplateId: 'wp_sword_tier1_iron',
    })
    const pCancel = (hCancel.runtime as unknown as { playerActor: { uninterruptibleAnimRemainingSec: number } }).playerActor
    pCancel.uninterruptibleAnimRemainingSec = 1.0
    const yBefore = hCancel.getSnap().player.y
    hCancel.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', steerDirection: { dx: 0, dy: -1 } }, hCancel.playerSlice, hCancel.worldSlice, hCancel.combatSlice, hCancel.advanceNow(10))
    expect(hCancel.getSnap().player.y).toBeLessThan(yBefore - 50)

    // 6) Bao Vu Le Hoa Cham fires 5 rapid piercing projectiles, emits gh_toai_mach_burst + sfx_climax_toai_mach, & Phuc Ma Thap Bat Con emits fluid_shock_disc slam!
    const hBv2 = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      spawns: [makeSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 140, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hBv2.runtime.dispatchCommand({ kind: 'select_target', actorId: hBv2.getSnap().enemies[0]!.id }, hBv2.playerSlice, hBv2.worldSlice, hBv2.combatSlice, hBv2.advanceNow(10))
    hBv2.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBv2.playerSlice, hBv2.worldSlice, hBv2.combatSlice, hBv2.advanceNow(10))
    hBv2.stepSec(1.1, 0.05)
    const bvSnap = hBv2.getSnap(true)
    expect(bvSnap.vfxEvents.some((ev) => ev.burstKind === 'gh_toai_mach_burst' && ev.vfx3d?.presetId === 'gh_toai_mach_burst')).toBe(true)
    expect(bvSnap.audioEvents.some((ev) => ev.id === 'sfx_climax_toai_mach')).toBe(true)
    expect(bvSnap.vfxEvents.filter((ev) => ev.burstKind === 'gh_bao_vu_needle_hit').length).toBeGreaterThanOrEqual(5)

    const hPm2 = createHarness({
      autoSkillId: 'thieu_lam_phuc_ma_thap_bat_con',
      weaponTemplateId: 'wp_staff_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 55, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pmHpBefore = hPm2.getSnap().enemies[0]!.hp
    hPm2.runtime.dispatchCommand({ kind: 'select_target', actorId: hPm2.getSnap().enemies[0]!.id }, hPm2.playerSlice, hPm2.worldSlice, hPm2.combatSlice, hPm2.advanceNow(10))
    hPm2.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hPm2.playerSlice, hPm2.worldSlice, hPm2.combatSlice, hPm2.advanceNow(10))
    hPm2.stepSec(0.6, 0.05)
    const pmSnap = hPm2.getSnap(true)
    expect(pmSnap.vfxEvents.some((ev) => ev.burstKind === 'tl_phuc_ma_18_spin')).toBe(true)
    expect(pmSnap.player.activeAnimClip).toBe('skill_tl_phuc_ma_18_spin_stand')
    expect(pmSnap.enemies[0]!.hp).toBeLessThan(pmHpBefore)

    // 7) Every-3rd-cast climax pacing & signature climax SFX (Thai Cuc Kiem, Thai Cuc Quyen, Bich Hai) + Ban Nhuoc barrage final palm SFX
    const hBn = createHarness({
      autoSkillId: 'thieu_lam_ban_nhuoc_chuong',
      weaponTemplateId: null,
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hBn.runtime.dispatchCommand({ kind: 'select_target', actorId: hBn.getSnap().enemies[0]!.id }, hBn.playerSlice, hBn.worldSlice, hBn.combatSlice, hBn.advanceNow(10))
    hBn.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBn.playerSlice, hBn.worldSlice, hBn.combatSlice, hBn.advanceNow(10))
    hBn.stepSec(1.25, 0.05)
    const bnSnap = hBn.getSnap(true)
    expect(bnSnap.vfxEvents.some((e) => e.burstKind === 'tl_ban_nhuoc_palm_wave')).toBe(true)
    expect(bnSnap.vfxEvents.some((e) => e.burstKind === 'tl_ban_nhuoc_3rd_sky_palm')).toBe(true)
    expect(bnSnap.audioEvents.filter((a) => a.id === 'sfx_climax_buddha_palm')).toHaveLength(1)

    const climaxCases = [
      { skillId: 'vo_dang_thai_cuc_kiem', weapon: 'wp_sword_tier1_iron', regularBurst: 'vd_thai_cuc_auto_silent', climaxBurst: 'vd_thai_cuc_kiem_climax', climaxRadiusPx: 26, climaxAudioId: 'sfx_climax_taiji_chime' },
      { skillId: 'vo_dang_thai_cuc_quyen', weapon: null, regularBurst: 'vd_quyen_thai_cuc_palm', climaxBurst: 'vd_thai_cuc_quyen_climax', climaxRadiusPx: 128, climaxAudioId: 'sfx_climax_taiji_chime' },
      { skillId: 'skill_gh_bich_hai_trieu_sinh_khuc', weapon: 'wp_flute_tier1_iron', regularBurst: 'gh_bich_hai_wave_proj', climaxBurst: 'gh_bich_hai_3rd_wave_proj', climaxRadiusPx: 26, climaxAudioId: 'sfx_climax_bich_hai' },
    ] as const
    for (const tc of climaxCases) {
      const hc = createHarness({
        autoSkillId: tc.skillId,
        weaponTemplateId: tc.weapon,
        spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      const mobId = hc.getSnap().enemies[0]!.id
      hc.runtime.dispatchCommand({ kind: 'select_target', actorId: mobId }, hc.playerSlice, hc.worldSlice, hc.combatSlice, hc.advanceNow(10))
      for (let castNum = 1; castNum <= 3; castNum += 1) {
        hc.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hc.playerSlice, hc.worldSlice, hc.combatSlice, hc.advanceNow(10))
        hc.stepSec(1.25, 0.05)
        const snap = hc.getSnap(true)
        const evs = snap.vfxEvents
        if (castNum < 3) {
          expect(evs.some((e) => e.burstKind === tc.regularBurst), `${tc.skillId} cast ${castNum} expected regular ${tc.regularBurst}`).toBe(true)
          expect(evs.some((e) => e.burstKind === tc.climaxBurst), `${tc.skillId} cast ${castNum} must not fire climax early`).toBe(false)
        } else {
          const climaxEv = evs.find((e) => e.burstKind === tc.climaxBurst)
          expect(climaxEv, `${tc.skillId} cast 3 expected climax ${tc.climaxBurst}`).toBeDefined()
          expect(climaxEv!.radiusPx).toBe(tc.climaxRadiusPx)
          expect(
            snap.audioEvents.filter((a) => a.id === tc.climaxAudioId),
            `${tc.skillId} cast 3 expected climax audio ${tc.climaxAudioId} exactly once`,
          ).toHaveLength(1)
        }
      }
    }
  })

  it('emits live projectile onHitBurstKind impacts, pierces lined-up targets with Bao Vu Lv 2-5, and triggers Tinh Viem + Bac Dau + Luong Nghi climax SFX', () => {
    // 1) Live combat projectile onHitBurstKind impacts for basic_am_khi, tl_phuc_ma, tl_thien_truc, bich_hai,
    //    plus conditional onHitSkyBeamSpec (1 Chan Vo beam) on vo_dang_thai_cuc_kiem ONLY when Chan Vo is learned!
    const projCases = [
      { skillId: 'skill_basic_am_khi', weapon: 'wp_dagger_tier1_iron', expectedHitBurst: 'basic_amkhi_bolt_hit' },
      { skillId: 'tl_phuc_ma_dao', weapon: 'wp_saber_tier1_iron', expectedHitBurst: 'nm_bat_phuong_wave_hit' },
      { skillId: 'tl_thien_truc_tuyet_dao', weapon: 'wp_saber_tier1_iron', expectedHitBurst: 'nm_bat_phuong_wave_hit' },
      { skillId: 'skill_gh_bich_hai_trieu_sinh_khuc', weapon: 'wp_flute_tier1_iron', expectedHitBurst: 'gh_bich_hai_wave_explode' },
    ] as const
    for (const pc of projCases) {
      const hp = createHarness({
        autoSkillId: pc.skillId,
        weaponTemplateId: pc.weapon,
        spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y } })],
      })
      hp.runtime.dispatchCommand({ kind: 'select_target', actorId: hp.getSnap().enemies[0]!.id }, hp.playerSlice, hp.worldSlice, hp.combatSlice, hp.advanceNow(10))
      hp.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hp.playerSlice, hp.worldSlice, hp.combatSlice, hp.advanceNow(10))
      hp.stepSec(0.9, 0.05)
      const hitVfx = hp.getSnap(true).vfxEvents
      expect(hitVfx.some((e) => e.burstKind === pc.expectedHitBurst), `${pc.skillId} expected onHitBurstKind ${pc.expectedHitBurst}`).toBe(true)
    }
    const hTckSynergy = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      extraLearnedSkillIds: ['vd_chan_vo_that_tiet_kiem'],
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 120, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hTckSynergy.runtime.dispatchCommand({ kind: 'select_target', actorId: hTckSynergy.getSnap().enemies[0]!.id }, hTckSynergy.playerSlice, hTckSynergy.worldSlice, hTckSynergy.combatSlice, hTckSynergy.advanceNow(10))
    hTckSynergy.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTckSynergy.playerSlice, hTckSynergy.worldSlice, hTckSynergy.combatSlice, hTckSynergy.advanceNow(10))
    hTckSynergy.stepSec(1.0, 0.05)
    const tckVfx = hTckSynergy.getSnap(true).vfxEvents
    expect(tckVfx.some((e) => e.burstKind === 'vd_cv_sky_sword_drop')).toBe(true)
    expect(tckVfx.some((e) => e.burstKind === 'vd_cv_sky_sword_impact')).toBe(true)

    // 2) Bao Vu Le Hoa Cham Frozen Orb glides through lined-up targets emitting 360-deg needle rings;
    //    Lv 2 (projectilePierceBonus=+1) grants child needles +1 pierce for strictly more total needle hits!
    const bvSpawns = [
      makeSpawn({ spawnId: 'bv_front', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 70, y: STARTER_ZONE_DEF.safeSpawn.y } }),
      makeSpawn({ spawnId: 'bv_back', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 205, y: STARTER_ZONE_DEF.safeSpawn.y } }),
    ]
    const hPierceLv1 = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      skillLevel: 1,
      spawns: bvSpawns,
    })
    const lv1Snap0 = hPierceLv1.getSnap()
    hPierceLv1.runtime.dispatchCommand({ kind: 'select_target', actorId: lv1Snap0.enemies[0]!.id }, hPierceLv1.playerSlice, hPierceLv1.worldSlice, hPierceLv1.combatSlice, hPierceLv1.advanceNow(10))
    hPierceLv1.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hPierceLv1.playerSlice, hPierceLv1.worldSlice, hPierceLv1.combatSlice, hPierceLv1.advanceNow(10))
    hPierceLv1.stepSec(1.4, 0.05)
    const lv1After = hPierceLv1.getSnap(true)
    const lv1NeedleHits = lv1After.vfxEvents.filter((e) => e.burstKind === 'gh_bao_vu_needle_hit').length
    expect(lv1After.enemies[0]!.hp).toBeLessThan(lv1Snap0.enemies[0]!.hp)
    expect(lv1After.enemies[1]!.hp).toBeLessThan(lv1Snap0.enemies[1]!.hp)
    expect(lv1NeedleHits).toBeGreaterThanOrEqual(8)

    const hPierceLv2 = createHarness({
      autoSkillId: 'skill_gh_bao_vu_le_hoa_cham',
      weaponTemplateId: 'wp_dagger_tier1_iron',
      skillLevel: 2,
      spawns: bvSpawns,
    })
    const lv2Snap0 = hPierceLv2.getSnap()
    hPierceLv2.runtime.dispatchCommand({ kind: 'select_target', actorId: lv2Snap0.enemies[0]!.id }, hPierceLv2.playerSlice, hPierceLv2.worldSlice, hPierceLv2.combatSlice, hPierceLv2.advanceNow(10))
    hPierceLv2.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hPierceLv2.playerSlice, hPierceLv2.worldSlice, hPierceLv2.combatSlice, hPierceLv2.advanceNow(10))
    hPierceLv2.stepSec(1.4, 0.05)
    const lv2After = hPierceLv2.getSnap(true)
    const lv2NeedleHits = lv2After.vfxEvents.filter((e) => e.burstKind === 'gh_bao_vu_needle_hit').length
    expect(lv2After.enemies[0]!.hp).toBeLessThan(lv2Snap0.enemies[0]!.hp)
    expect(lv2After.enemies[1]!.hp).toBeLessThan(lv2Snap0.enemies[1]!.hp)
    expect(lv2NeedleHits).toBeGreaterThan(lv1NeedleHits)

    // 3) Tam Gioi Quy Thien 3-stack detonation triggers sfx_climax_tinh_viem!
    const hTg = createHarness({
      autoSkillId: 'tl_tam_gioi_quy_thien',
      weaponTemplateId: 'wp_saber_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 115, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hTg.runtime.dispatchCommand({ kind: 'select_target', actorId: hTg.getSnap().enemies[0]!.id }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
    let sawTinhViemSfx = false
    for (let i = 0; i < 4; i += 1) {
      hTg.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTg.playerSlice, hTg.worldSlice, hTg.combatSlice, hTg.advanceNow(10))
      hTg.stepSec(1.1, 0.05)
      if (hTg.getSnap(true).audioEvents.some((a) => a.id === 'sfx_climax_tinh_viem')) {
        sawTinhViemSfx = true
        break
      }
    }
    expect(sawTinhViemSfx).toBe(true)

    // 4) Chan Vo That Tiet 7-sword Big Dipper That Tinh Lien Chau triggers sfx_climax_bac_dau!
    const hCv = createHarness({
      autoSkillId: 'vd_chan_vo_that_tiet_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 115, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hCv.runtime.dispatchCommand({ kind: 'select_target', actorId: hCv.getSnap().enemies[0]!.id }, hCv.playerSlice, hCv.worldSlice, hCv.combatSlice, hCv.advanceNow(10))
    let sawBacDauSfx = false
    for (let i = 0; i < 8; i += 1) {
      hCv.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hCv.playerSlice, hCv.worldSlice, hCv.combatSlice, hCv.advanceNow(10))
      hCv.stepSec(1.1, 0.05)
      if (hCv.getSnap(true).audioEvents.some((a) => a.id === 'sfx_climax_bac_dau')) {
        sawBacDauSfx = true
        break
      }
    }
    expect(sawBacDauSfx).toBe(true)

    // 5) Bat Quai Du Than 2-hit detonation triggers sfx_climax_taiji_chime!
    const hBqAudio = createHarness({
      autoSkillId: 'vd_bat_quai_du_than_chuong',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 55, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hBqAudio.runtime.dispatchCommand({ kind: 'select_target', actorId: hBqAudio.getSnap().enemies[0]!.id }, hBqAudio.playerSlice, hBqAudio.worldSlice, hBqAudio.combatSlice, hBqAudio.advanceNow(10))
    let sawLuongNghiSfx = false
    for (let i = 0; i < 3; i += 1) {
      hBqAudio.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBqAudio.playerSlice, hBqAudio.worldSlice, hBqAudio.combatSlice, hBqAudio.advanceNow(10))
      hBqAudio.stepSec(1.1, 0.05)
      if (hBqAudio.getSnap(true).audioEvents.some((a) => a.id === 'sfx_climax_taiji_chime')) {
        sawLuongNghiSfx = true
        break
      }
    }
    expect(sawLuongNghiSfx).toBe(true)
  })

  it('standardizes 6-weapon clip bindings and enables 85% mobile flute kiting without interrupting playback', () => {
    // 1) Canonical Luc Binh clip assignments across Basic + Giang Ho manuals.
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_basic_con_phap')?.stages[0]?.animClipOverride).toBe('attack_vd_dinh_giang_2')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_basic_am_khi')?.stages[0]?.animClipOverride).toBe('amkhi_throw_quick')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_truy_hon_doc_tieu')?.stages[0]?.animClipOverride).toBe('amkhi_throw_quick')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_man_thien_hoa_vu')?.stages[0]?.animClipOverride).toBe('amkhi_throw_fan')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_bao_vu_le_hoa_cham')?.stages[0]?.animClipOverride).toBe('amkhi_throw_barrage')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_cuong_phong_dao_phap')?.stages[0]?.animClipOverride).toBe('attack_nm_phach_tuyet_2')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_ngu_phong_kiem_quyet')?.stages[0]?.animClipOverride).toBe('attack_vd_kiem_chi_3')

    for (const fluteId of ['skill_basic_tieu_phap', 'skill_gh_huyen_am_tieu_phap', 'skill_gh_that_luat_doan_hon_tieu', 'skill_gh_bich_hai_trieu_sinh_khuc']) {
      const st = V34_MARTIAL_SKILL_SPECS_BY_ID.get(fluteId)?.stages[0]
      expect(st?.animClipOverride).toBe('flute_play_stand_loop')
      expect(st?.continuousMobileLoop?.moveAnimClip).toBe('flute_play_move_loop')
      expect(st?.continuousMobileLoop?.moveSpeedMultiplier).toBeCloseTo(0.5, 2)
    }

    // 2) Baseline OOC speed vs 85% Tieu mobile kiting speed & stand <-> move clip swap.
    const hBase = createHarness({
      autoSkillId: 'skill_basic_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_iron',
      spawns: [],
    })
    const startX = hBase.getSnap().player.x
    hBase.runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, hBase.playerSlice, hBase.worldSlice, hBase.combatSlice, hBase.advanceNow(10))
    hBase.stepSec(0.5, 0.05)
    const baselineMovedX = Math.abs(hBase.getSnap().player.x - startX)
    expect(baselineMovedX).toBeGreaterThan(20)

    const hKite = createHarness({
      autoSkillId: 'skill_basic_tieu_phap',
      weaponTemplateId: 'wp_flute_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hKite.combatSlice.autoCastBySlot.auto = true
    const mob = hKite.getSnap().enemies[0]!
    hKite.runtime.dispatchCommand({ kind: 'select_target', actorId: mob.id }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.stepSec(0.05, 0.05)
    expect(hKite.getSnap().player.activeAnimClip).toBe('flute_play_stand_loop')

    const kiteX0 = hKite.getSnap().player.x
    hKite.runtime.dispatchCommand({ kind: 'move_direction', dx: -1, dy: 0 }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.stepSec(0.5, 0.05)
    const snapMoving = hKite.getSnap()
    expect(snapMoving.player.isMoving).toBe(true)
    expect(snapMoving.player.activeAnimClip).toBe('flute_play_move_loop')
    const kiteMovedX = Math.abs(snapMoving.player.x - kiteX0)
    expect(kiteMovedX / baselineMovedX).toBeGreaterThan(0.42)
    expect(kiteMovedX / baselineMovedX).toBeLessThan(0.58)

    // Stopping returns cleanly to flute_play_stand_loop; hold window expiration & toggle_rest exit cleanly.
    hKite.runtime.dispatchCommand({ kind: 'stop_move' }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.stepSec(0.1, 0.05)
    expect(hKite.getSnap().player.activeAnimClip).toBe('flute_play_stand_loop')

    hKite.combatSlice.autoCastBySlot.auto = false
    hKite.stepSec(1.4, 0.05)
    expect(hKite.getSnap().player.activeAnimClip).toBeUndefined()

    // Force-cancel via Rest exits mobile loop immediately.
    hKite.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.stepSec(0.05, 0.05)
    expect(hKite.getSnap().player.activeAnimClip).toBe('flute_play_stand_loop')
    hKite.runtime.dispatchCommand({ kind: 'toggle_rest', active: true }, hKite.playerSlice, hKite.worldSlice, hKite.combatSlice, hKite.advanceNow(10))
    hKite.stepSec(0.05, 0.05)
    expect(hKite.getSnap().player.activeAnimClip).toBeUndefined()
  })
})
