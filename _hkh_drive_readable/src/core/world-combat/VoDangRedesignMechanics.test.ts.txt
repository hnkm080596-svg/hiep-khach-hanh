// End-to-end core mechanics verification for all 6 Wave 4 Vo Dang skill redesigns
// (A1 Nhieu Nhu Chi Kiem, A2 Vo Dang Mien Chuong, A3 Bat Quai Du Than Chuong,
// A4 Chan Vo That Tiet Kiem, A5 Thai Cuc Kiem, A6 Thai Cuc Quyen) plus zero-leak display rename checks.

import { describe, expect, it } from 'vitest'
import viLocale from '../../locales/vi.json'
import enLocale from '../../locales/en.json'
import portedXinfaDataset from '../../data/xinfa/portedXinfaDataset.json'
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
import { deriveSkillStageTiming } from '../combat/CombatTiming'
import { worldGroundDistanceMeters } from './spatial/worldCombatMeters'
import { WorldCombatRuntime } from './WorldCombatRuntime'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: overrides.spawnId ?? 'vd_test_mob',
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

function createHarness(input: {
  readonly autoSkillId: string
  readonly weaponTemplateId?: string | null
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly attackSpeed?: number
  readonly extraLearnedSkillIds?: readonly string[]
}) {
  const spawns = input.spawns ?? [makeSpawn()]
  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? spawns : []),
      getEnemyTemplate: (templateId) => {
        const base = WAVE1_ENEMY_TEMPLATES[templateId]
        return base ? { ...base, maxHpBonus: base.maxHpBonus + 4000 } : undefined
      },
    },
    random: () => 0.45,
  })
  const playerSlice: PlayerSlice = {
    realmId: 'innate', sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 },
    insightCurrent: 0, totalInsightGained: 0, combatExp: 0, professionExp: 0,
    chuThienRemainderSeconds: 0, insightPerSecondBase: 1,
    staminaCurrent: 480, staminaMax: 480, staminaLastRefillMs: 0, spritePackId: 'vo_mon_nam_ba026',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID, position: { ...STARTER_ZONE_DEF.safeSpawn }, facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID], unlockedRelayStationIds: [],
    storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID, skillLevels: {}, autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true }, lastHpRatio: 1, lastMpRatio: 1,
  }
  const equipment = createDefaultEquipmentSlice()
  if (input.weaponTemplateId) {
    equipment.equipped.weapon = createEquipmentItemInstance({
      instanceId: 'vd_redesign_wp',
      templateId: input.weaponTemplateId,
      nameKey: 'items.test_weapon',
      slotId: 'weapon',
      rarity: 'rare',
      tierIndex: 0,
      origin: 'crafted',
    })
  }
  const assembled = {
    ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: { strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 } }),
    maxHp: 2000, maxMp: 400,
    ...(input.attackSpeed !== undefined ? { attackSpeed: input.attackSpeed } : {}),
  }
  runtime.setM2Context({
    progression: createDefaultProgressionSlice(),
    equipment,
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry: createDefaultMartialSectRegistry(),
    sect: createDefaultSectSlice(),
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: input.autoSkillId, slot2: null, slot3: null, slot4: null, slotQ: null },
    xinfaLearnedSkillIds: [input.autoSkillId, ...(input.extraLearnedSkillIds ?? [])],
    xinfaSkillNodeLevels: { [input.autoSkillId]: 1 },
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1_000)
  let nowMs = 1_000
  let ticks = 0
  const stepSec = (totalSec: number, step = 0.05) => {
    const steps = Math.max(1, Math.round(totalSec / step))
    for (let i = 0; i < steps; i += 1) {
      nowMs += Math.round(step * 1000)
      ticks += 1
      runtime.tick(step, playerSlice, worldSlice, combatSlice, nowMs)
    }
  }
  const advanceNow = (deltaMs = 50) => { nowMs += deltaMs; return nowMs }
  const getSnap = (drain = false) =>
    runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: (nowMs - 1_000) / 1000 }, nowMs, drain)
  return { runtime, playerSlice, worldSlice, combatSlice, stepSec, advanceNow, getSnap }
}

describe('Wave 4 Vo Dang 6-skill core redesign mechanics', () => {
  it('A1: Nhieu Nhu Chi Kiem syncs contactFrame=8 with vfxDelayMs=0, emits onHitBurstKind ONLY on hit, and has zero Than Mon display leaks', () => {
    const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('than_mon_thap_tam_kiem')!
    expect(spec.stages).toHaveLength(2)
    for (const st of spec.stages) {
      expect(st.stageCadenceSec).toBeCloseTo(0.82, 2)
      expect(st.animFrames).toBe(18)
      expect(st.animFps).toBe(24)
      expect(st.contactFrame).toBe(8)
      expect(st.vfx.vfxPeakFrame).toBe(8)
      expect(st.onHitBurstKind).toBe('vd_sword_than_mon_hit')
      const timing = deriveSkillStageTiming(st, 1.0)
      expect(timing.vfxDelayMs).toBe(0)
      expect(timing.contactDelayMs).toBe(333)
    }

    const hWhiff = createHarness({
      autoSkillId: 'than_mon_thap_tam_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 260, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hWhiff.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hWhiff.playerSlice, hWhiff.worldSlice, hWhiff.combatSlice, hWhiff.advanceNow(10))
    hWhiff.stepSec(0.5, 0.05)
    const whiffEvs = hWhiff.getSnap(true).vfxEvents
    const castEv = whiffEvs.find((ev) => ev.burstKind === 'vd_than_mon_slash')
    expect(castEv).toBeDefined()
    expect(castEv!.delayMs).toBe(0)
    expect(castEv!.contactDelayMs).toBe(Math.round(333 / (castEv!.attackSpeedScale ?? 1)))
    expect(whiffEvs.some((ev) => ev.burstKind === 'vd_sword_than_mon_hit')).toBe(false)

    const hHit = createHarness({
      autoSkillId: 'than_mon_thap_tam_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 68, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const mob0 = hHit.getSnap().enemies[0]!
    hHit.runtime.dispatchCommand({ kind: 'select_target', actorId: mob0.id }, hHit.playerSlice, hHit.worldSlice, hHit.combatSlice, hHit.advanceNow(10))
    hHit.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hHit.playerSlice, hHit.worldSlice, hHit.combatSlice, hHit.advanceNow(10))
    hHit.stepSec(0.15, 0.05)
    expect(hHit.getSnap().enemies[0]!.hp).toBe(mob0.hp)
    hHit.stepSec(0.3, 0.05)
    const afterHit = hHit.getSnap(true)
    expect(afterHit.enemies[0]!.hp).toBeLessThan(mob0.hp)
    expect(afterHit.vfxEvents.some((ev) => ev.burstKind === 'vd_sword_than_mon_hit')).toBe(true)

    const vi = JSON.stringify(viLocale)
    const en = JSON.stringify(enLocale)
    const dataset = JSON.stringify(portedXinfaDataset)
    expect(vi, 'vi.json must not leak legacy display name').not.toContain('Th\u1ea7n M\u00f4n')
    expect(en, 'en.json must not leak legacy display name').not.toContain('Th\u1ea7n M\u00f4n')
    expect(dataset, 'portedXinfaDataset.json must not leak legacy display name').not.toContain('Th\u1ea7n M\u00f4n')
    expect(vi).toContain('Nhi\u1ec5u Nhu Ch\u1ec9 Ki\u1ebfm')
    expect(en).toContain('Winding Soft-Finger Sword')
  })

  it('A2 & A3: Vo Dang Mien Chuong uses 0.78s cadence + Taiji on-hit imprint; Bat Quai preserves 2-hit Luong Nghi Chan + 2% MaxHP heal', () => {
    const mien = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_mien_chuong')!
    expect(mien.stages[0]!.stageCadenceSec).toBeCloseTo(0.78, 2)
    expect(mien.stages[0]!.contactFrame).toBe(6)
    expect(mien.stages[0]!.onHitBurstKind).toBe('vd_mien_taiji_imprint_hit')
    expect(mien.stages[0]!.vfx.vfx3d?.meshKind).not.toBe('thrust_cone')

    const hMien = createHarness({
      autoSkillId: 'vo_dang_mien_chuong',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 60, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    hMien.runtime.dispatchCommand({ kind: 'select_target', actorId: hMien.getSnap().enemies[0]!.id }, hMien.playerSlice, hMien.worldSlice, hMien.combatSlice, hMien.advanceNow(10))
    hMien.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hMien.playerSlice, hMien.worldSlice, hMien.combatSlice, hMien.advanceNow(10))
    hMien.stepSec(0.45, 0.05)
    const mienEvs = hMien.getSnap(true).vfxEvents
    expect(mienEvs.some((ev) => ev.burstKind === 'vd_quyen_mien_palm')).toBe(true)
    expect(mienEvs.some((ev) => ev.burstKind === 'vd_mien_taiji_imprint_hit')).toBe(true)

    const batQuai = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_bat_quai_du_than_chuong')!
    expect(batQuai.stages[0]!.vfx.vfx3d?.groundConform).toBe(true)
    expect(batQuai.effects?.targetStackDetonation?.healMaxHpFraction).toBeCloseTo(0.02, 3)
    const hBq = createHarness({
      autoSkillId: 'vd_bat_quai_du_than_chuong',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 56, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pActor = (hBq.runtime as unknown as { playerActor: { combatEntity: { currentHp: number; maxHp: number } } }).playerActor
    pActor.combatEntity.currentHp = Math.floor(pActor.combatEntity.maxHp * 0.6)
    const hpBefore = pActor.combatEntity.currentHp
    hBq.runtime.dispatchCommand({ kind: 'select_target', actorId: hBq.getSnap().enemies[0]!.id }, hBq.playerSlice, hBq.worldSlice, hBq.combatSlice, hBq.advanceNow(10))
    for (let c = 0; c < 2; c += 1) {
      hBq.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hBq.playerSlice, hBq.worldSlice, hBq.combatSlice, hBq.advanceNow(10))
      hBq.stepSec(1.0, 0.05)
    }
    const bqSnap = hBq.getSnap(true)
    expect(bqSnap.vfxEvents.some((ev) => ev.burstKind === 'vd_bat_quai_yinyang_burst')).toBe(true)
    expect(pActor.combatEntity.currentHp).toBeGreaterThan(hpBefore)
  })

  it('A4: Chan Vo That Tiet Kiem drops 1 sword at low MP and 7 scattered swords with 1.38x 7th-beam bonus at full MP (zero vd_that_tinh_lien_chau)', () => {
    const hLow = createHarness({
      autoSkillId: 'vd_chan_vo_that_tiet_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pLow = (hLow.runtime as unknown as { playerActor: { combatEntity: { currentMp: number; maxMp: number } } }).playerActor
    pLow.combatEntity.currentMp = Math.max(12, Math.floor(pLow.combatEntity.maxMp * 0.12))
    hLow.runtime.dispatchCommand({ kind: 'select_target', actorId: hLow.getSnap().enemies[0]!.id }, hLow.playerSlice, hLow.worldSlice, hLow.combatSlice, hLow.advanceNow(10))
    hLow.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hLow.playerSlice, hLow.worldSlice, hLow.combatSlice, hLow.advanceNow(10))
    hLow.stepSec(0.8, 0.05)
    const lowEvs = hLow.getSnap(true).vfxEvents
    const lowDrops = lowEvs.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')
    expect(lowDrops.length).toBeGreaterThanOrEqual(1)
    expect(lowDrops.length).toBeLessThanOrEqual(2)
    expect(lowEvs.some((ev) => ev.burstKind === 'vd_that_tinh_lien_chau')).toBe(false)

    const targetPos = { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y }
    const hFull = createHarness({
      autoSkillId: 'vd_chan_vo_that_tiet_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ isImmortalDummy: true, position: targetPos })],
    })
    hFull.runtime.dispatchCommand({ kind: 'select_target', actorId: hFull.getSnap().enemies[0]!.id }, hFull.playerSlice, hFull.worldSlice, hFull.combatSlice, hFull.advanceNow(10))
    hFull.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hFull.playerSlice, hFull.worldSlice, hFull.combatSlice, hFull.advanceNow(10))
    hFull.stepSec(1.15, 0.05)
    const fullSnap = hFull.getSnap(true)
    const fullDrops = fullSnap.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')
    const fullImpacts = fullSnap.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_impact')
    expect(fullDrops).toHaveLength(7)
    expect(fullImpacts).toHaveLength(7)
    for (const drop of fullDrops) {
      expect(worldGroundDistanceMeters(targetPos, { x: drop.x, y: drop.y })).toBeLessThanOrEqual(0.68 + 0.05)
    }
    expect(fullImpacts[6]!.worldScale).toBeCloseTo(1.38, 3)
    expect(fullSnap.vfxEvents.some((ev) => ev.burstKind === 'vd_that_tinh_lien_chau')).toBe(false)
    expect(fullSnap.audioEvents.some((ev) => ev.id === 'sfx_climax_bac_dau')).toBe(true)
  })

  it('A5: Thai Cuc Kiem expands Bagua cone 26px -> 92px, skips Chan Vo beam when unlearned, and summons 1 matching Chan Vo beam per hit ONLY when learned', () => {
    const hUnlearned = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [
        makeSpawn({ spawnId: 'tck_center', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 85, y: STARTER_ZONE_DEF.safeSpawn.y } }),
        makeSpawn({ spawnId: 'tck_flank', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 175, y: STARTER_ZONE_DEF.safeSpawn.y + 44 } }),
      ],
    })
    const [centerMob, flankMob] = hUnlearned.getSnap().enemies
    hUnlearned.runtime.dispatchCommand({ kind: 'select_target', actorId: centerMob!.id }, hUnlearned.playerSlice, hUnlearned.worldSlice, hUnlearned.combatSlice, hUnlearned.advanceNow(10))
    hUnlearned.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hUnlearned.playerSlice, hUnlearned.worldSlice, hUnlearned.combatSlice, hUnlearned.advanceNow(10))
    const observedRadii: number[] = []
    for (let i = 0; i < 16; i += 1) {
      hUnlearned.stepSec(0.05, 0.05)
      const proj = hUnlearned.getSnap().activeProjectiles?.[0]
      if (proj) observedRadii.push(proj.radiusPx)
    }
    hUnlearned.stepSec(0.6, 0.05)
    expect(observedRadii.length).toBeGreaterThanOrEqual(4)
    expect(observedRadii[observedRadii.length - 1]!).toBeGreaterThan(observedRadii[0]! + 25)
    const snapUnlearned = hUnlearned.getSnap(true)
    const unlearnedCenterDmg = centerMob!.hp - snapUnlearned.enemies.find((e) => e.id === centerMob!.id)!.hp
    expect(unlearnedCenterDmg).toBeGreaterThan(0)
    expect(snapUnlearned.enemies.find((e) => e.id === flankMob!.id)!.hp).toBeLessThan(flankMob!.hp)
    expect(snapUnlearned.vfxEvents.filter((ev) => ev.burstKind === 'vd_thai_cuc_kiem_bagua_hit')).toHaveLength(0)
    expect(snapUnlearned.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')).toHaveLength(0)
    expect(snapUnlearned.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_impact')).toHaveLength(0)
    expect(snapUnlearned.player.ward).toBeGreaterThan(0)

    // With Chan Vo learned: hits summon 1 Chan Vo sky beam per struck target dealing exact 1-beam Chan Vo damage!
    const hLearned = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_kiem',
      extraLearnedSkillIds: ['vd_chan_vo_that_tiet_kiem'],
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ spawnId: 'tck_single', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 85, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const singleStart = hLearned.getSnap().enemies[0]!
    hLearned.runtime.dispatchCommand({ kind: 'select_target', actorId: singleStart.id }, hLearned.playerSlice, hLearned.worldSlice, hLearned.combatSlice, hLearned.advanceNow(10))
    hLearned.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hLearned.playerSlice, hLearned.worldSlice, hLearned.combatSlice, hLearned.advanceNow(10))
    hLearned.stepSec(1.2, 0.05)
    const snapLearned = hLearned.getSnap(true)
    const learnedTotalDmg = singleStart.hp - snapLearned.enemies[0]!.hp
    expect(snapLearned.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_drop')).toHaveLength(1)
    expect(snapLearned.vfxEvents.filter((ev) => ev.burstKind === 'vd_cv_sky_sword_impact')).toHaveLength(1)
    expect(snapLearned.vfxEvents.some((ev) => ev.burstKind === 'vd_thai_cuc_kiem_bagua_hit')).toBe(false)

    // Compare bonus beam damage against a standalone 1-beam Chan Vo cast at low MP.
    const hRef = createHarness({
      autoSkillId: 'vd_chan_vo_that_tiet_kiem',
      weaponTemplateId: 'wp_sword_tier1_iron',
      spawns: [makeSpawn({ spawnId: 'cv_ref', isImmortalDummy: true, position: { x: STARTER_ZONE_DEF.safeSpawn.x + 85, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const pRef = (hRef.runtime as unknown as { playerActor: { combatEntity: { currentMp: number; maxMp: number } } }).playerActor
    pRef.combatEntity.currentMp = Math.max(12, Math.floor(pRef.combatEntity.maxMp * 0.12))
    const refStart = hRef.getSnap().enemies[0]!
    hRef.runtime.dispatchCommand({ kind: 'select_target', actorId: refStart.id }, hRef.playerSlice, hRef.worldSlice, hRef.combatSlice, hRef.advanceNow(10))
    hRef.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hRef.playerSlice, hRef.worldSlice, hRef.combatSlice, hRef.advanceNow(10))
    hRef.stepSec(1.0, 0.05)
    const refSingleBeamDmg = refStart.hp - hRef.getSnap(true).enemies[0]!.hp
    expect(refSingleBeamDmg).toBeGreaterThan(0)
    expect(learnedTotalDmg - unlearnedCenterDmg).toBe(refSingleBeamDmg)
  })

  it('A6: Thai Cuc Quyen pulls normal mobs inward (Elite 0.5x, Boss & Dummy immune) in Phase 1, then detonates 3 rising Taiji pulses (low->mid->high) with radial push strictly on Tier 3', () => {
    const tcqSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_thai_cuc_quyen')!
    const rep = tcqSpec.stages[0]!.repeatHitSpec!
    expect(rep.hitCount).toBe(3)
    expect(rep.perHitPowerRatios).toEqual([0.30, 0.30, 0.40])
    expect(rep.perHitPowerRatios!.reduce((a, b) => a + b, 0)).toBeCloseTo(1.0, 4)
    expect(rep.perHitBreakDamages).toEqual([6, 6, 10])
    expect(rep.finalPulseOnlyKnockback).toBe(true)

    const center = { x: STARTER_ZONE_DEF.safeSpawn.x + 115, y: STARTER_ZONE_DEF.safeSpawn.y }
    const hTcq = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_quyen',
      spawns: [
        makeSpawn({ spawnId: 'tcq_anchor_dummy', isImmortalDummy: true, position: center }),
        makeSpawn({ spawnId: 'tcq_normal_east', tier: 'normal', position: { x: center.x + 90, y: center.y } }),
        makeSpawn({ spawnId: 'tcq_elite_west', tier: 'elite', position: { x: center.x - 90, y: center.y } }),
        makeSpawn({ spawnId: 'tcq_boss_south', tier: 'boss', position: { x: center.x, y: center.y + 52 } }),
      ],
    })
    const init = hTcq.getSnap().enemies
    const dummy0 = init.find((e) => Math.abs(e.x - center.x) < 2 && Math.abs(e.y - center.y) < 2)!
    const norm0 = init.find((e) => e.x > center.x + 60)!
    const elite0 = init.find((e) => e.x < center.x - 60)!
    const boss0 = init.find((e) => e.y > center.y + 30)!

    hTcq.runtime.dispatchCommand({ kind: 'select_target', actorId: dummy0.id }, hTcq.playerSlice, hTcq.worldSlice, hTcq.combatSlice, hTcq.advanceNow(10))
    hTcq.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hTcq.playerSlice, hTcq.worldSlice, hTcq.combatSlice, hTcq.advanceNow(10))

    // Phase 1 pull runs through ~0.366s (scaled by player AS ~1.024 -> 0.375/as); sample just before Tier 1.
    hTcq.stepSec(0.32, 0.02)
    const mid = hTcq.getSnap().enemies
    const dummyMid = mid.find((e) => e.id === dummy0.id)!
    const normMid = mid.find((e) => e.id === norm0.id)!
    const eliteMid = mid.find((e) => e.id === elite0.id)!
    const bossMid = mid.find((e) => e.id === boss0.id)!

    const normPullDist = Math.abs(norm0.x - center.x) - Math.abs(normMid.x - center.x)
    const elitePullDist = Math.abs(elite0.x - center.x) - Math.abs(eliteMid.x - center.x)
    expect(normPullDist).toBeGreaterThan(20)
    expect(elitePullDist).toBeGreaterThan(5)
    expect(elitePullDist).toBeLessThan(normPullDist * 0.75)
    expect(dummyMid.x).toBe(dummy0.x)
    expect(Math.abs(bossMid.y - center.y)).toBeGreaterThanOrEqual(Math.abs(boss0.y - center.y) - 0.5)

    // Tier 1 (LOW) at ~0.366s: deals first damage pulse with NO outward radial push yet!
    hTcq.stepSec(0.08, 0.02)
    const tier1Snap = hTcq.getSnap(true)
    expect(tier1Snap.vfxEvents.some((ev) => ev.burstKind === 'vd_quyen_thai_cuc_palm')).toBe(true)
    expect(tier1Snap.vfxEvents.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_1')).toBe(true)
    const dummyAfterT1 = tier1Snap.enemies.find((e) => e.id === dummy0.id)!
    const normAfterT1 = tier1Snap.enemies.find((e) => e.id === norm0.id)!
    expect(dummyAfterT1.hp).toBeLessThan(dummy0.hp)
    expect(normAfterT1.x).toBeLessThanOrEqual(normMid.x + 2)

    // Tier 2 (MID) at ~0.49s: deals second damage pulse, STILL zero outward East knockback!
    hTcq.stepSec(0.14, 0.02)
    const tier2Snap = hTcq.getSnap(true)
    expect(tier2Snap.vfxEvents.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_2')).toBe(true)
    const dummyAfterT2 = tier2Snap.enemies.find((e) => e.id === dummy0.id)!
    const normBeforeT3 = tier2Snap.enemies.find((e) => e.id === norm0.id)!
    const bossBeforeT3 = tier2Snap.enemies.find((e) => e.id === boss0.id)!
    expect(dummyAfterT2.hp).toBeLessThan(dummyAfterT1.hp)
    expect(normBeforeT3.x).toBeLessThanOrEqual(normAfterT1.x + 2)

    // Tier 3 (HIGH) at ~0.62s: deals third damage pulse AND radial-pushes normal mob outward (Boss immune)!
    hTcq.stepSec(0.14, 0.02)
    const tier3Snap = hTcq.getSnap(true)
    expect(tier3Snap.vfxEvents.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_3')).toBe(true)
    const dummyAfterT3 = tier3Snap.enemies.find((e) => e.id === dummy0.id)!
    const normEnd = tier3Snap.enemies.find((e) => e.id === norm0.id)!
    const bossEnd = tier3Snap.enemies.find((e) => e.id === boss0.id)!
    expect(dummyAfterT3.hp).toBeLessThan(dummyAfterT2.hp)
    expect(normEnd.x).toBeGreaterThan(normBeforeT3.x + 12)
    // Boss is immune to radial South push on Tier 3 (only allowed to walk North toward player, never pushed +Y South).
    expect(bossEnd.y).toBeLessThanOrEqual(bossBeforeT3.y + 1)
  })

  it('A6 regressions: scales Phase 1 vortex & 3 rising tiers by 1.8x AS, locks ALL 3 tiers on vortex center, emits Cast 3 climax audio at Tier 3, and knocks back in circular meter space', () => {
    const center = { x: STARTER_ZONE_DEF.safeSpawn.x + 110, y: STARTER_ZONE_DEF.safeSpawn.y }
    const hFast = createHarness({
      autoSkillId: 'vo_dang_thai_cuc_quyen',
      attackSpeed: 1.8,
      spawns: [
        makeSpawn({ spawnId: 'tcq_boss_anchor', tier: 'boss', position: center }),
        makeSpawn({ spawnId: 'tcq_east_mob', tier: 'normal', position: { x: center.x + 56, y: center.y } }),
        makeSpawn({ spawnId: 'tcq_south_mob', tier: 'normal', position: { x: center.x, y: center.y + 34.72 } }),
      ],
    })
    const initEnemies = hFast.getSnap().enemies
    const boss0 = initEnemies.find((e) => e.tier === 'boss')!
    const east0 = initEnemies.find((e) => e.x > center.x + 30)!
    const south0 = initEnemies.find((e) => e.y > center.y + 20)!

    hFast.runtime.dispatchCommand({ kind: 'select_target', actorId: boss0.id }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))

    // Move pull-immune Boss far away mid-gather; ALL 3 Phase 2 tiers must stay anchored on Phase 1 vortex center!
    hFast.stepSec(0.18, 0.02)
    const runtimeInternals = hFast.runtime as unknown as { enemies: { id: string; position: { x: number; y: number } }[] }
    const bossActor = runtimeInternals.enemies.find((e) => e.id === boss0.id)!
    bossActor.position.x = center.x + 260

    // Step across Tier 1 (0.208s) and Tier 2 (0.280s) -> still grouped at center, zero premature knockback!
    hFast.stepSec(0.14, 0.02)
    const snapT12 = hFast.getSnap(true)
    const t1Evt = snapT12.vfxEvents.find((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_1')
    const t2Evt = snapT12.vfxEvents.find((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_2')
    expect(t1Evt).toBeDefined()
    expect(t2Evt).toBeDefined()
    expect(Math.hypot(t1Evt!.x - center.x, t1Evt!.y - center.y)).toBeLessThan(4)
    expect(Math.hypot(t2Evt!.x - center.x, t2Evt!.y - center.y)).toBeLessThan(4)
    const eastPrePush = snapT12.enemies.find((e) => e.id === east0.id)!
    const southPrePush = snapT12.enemies.find((e) => e.id === south0.id)!

    // Step across Tier 3 (0.353s) -> circular meter-space radial knockback from exact vortex center!
    hFast.stepSec(0.06, 0.02)
    const snapAtPush = hFast.getSnap(true)
    const t3Evt = snapAtPush.vfxEvents.find((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_3')
    expect(t3Evt).toBeDefined()
    expect(Math.hypot(t3Evt!.x - center.x, t3Evt!.y - center.y)).toBeLessThan(4)
    const eastPostPush = snapAtPush.enemies.find((e) => e.id === east0.id)!
    const southPostPush = snapAtPush.enemies.find((e) => e.id === south0.id)!
    const eastDeltaM = worldGroundDistanceMeters(eastPrePush, eastPostPush, 46)
    const southDeltaM = worldGroundDistanceMeters(southPrePush, southPostPush, 46)
    expect(eastDeltaM).toBeGreaterThan(0.35)
    expect(southDeltaM).toBeGreaterThan(0.35)
    expect(Math.abs(southDeltaM - eastDeltaM)).toBeLessThan(0.16)

    // Cast 2 + Cast 3 Climax: sfx_climax_taiji_chime must play strictly at Tier 3 climax (NOT t=0) and burst carries worldScale 1.08.
    hFast.stepSec(0.7, 0.05)
    hFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: center }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.stepSec(0.8, 0.05)
    hFast.getSnap(true)
    hFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: center }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    const phase1Snap = hFast.getSnap(true)
    expect(phase1Snap.audioEvents.some((a) => a.id === 'sfx_climax_taiji_chime')).toBe(false)
    hFast.stepSec(0.42, 0.02)
    const phase2Snap = hFast.getSnap(true)
    expect(phase2Snap.audioEvents.some((a) => a.id === 'sfx_climax_taiji_chime')).toBe(true)
    const climaxVfx = phase2Snap.vfxEvents.find((ev) => ev.burstKind === 'vd_thai_cuc_quyen_climax')
    expect(climaxVfx).toBeDefined()
    expect(climaxVfx!.id.startsWith('vfx_v34_fpc_')).toBe(true)
    expect(climaxVfx!.worldScale).toBeCloseTo(1.08, 2)

    // Switching target mid-Phase 1 MUST NOT orphan/drop Tier 1 while letting Tier 2 & 3 fire!
    hFast.stepSec(0.7, 0.05)
    hFast.getSnap(true)
    hFast.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: center }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.stepSec(0.08, 0.02)
    hFast.runtime.dispatchCommand({ kind: 'select_target', actorId: east0.id }, hFast.playerSlice, hFast.worldSlice, hFast.combatSlice, hFast.advanceNow(10))
    hFast.stepSec(0.45, 0.02)
    const afterRetarget = hFast.getSnap(true).vfxEvents
    expect(afterRetarget.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_1')).toBe(true)
    expect(afterRetarget.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_2')).toBe(true)
    expect(afterRetarget.some((ev) => ev.burstKind === 'vd_thai_cuc_quyen_tier_3')).toBe(true)
  })
})
