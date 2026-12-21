// Unit tests for declarative Big Dipper (Bac Dau That Tinh Do) falling sky-sword barrage
// scheduler and executor (WorldSkySwordBarrageHelper).

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { buildFallbackPlayerAssembledStats } from '../combat/assembledCombatAdapter'
import type { CombatSkillDef, SkillSkyConstellationBarrageSpec } from '../contracts/combat'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent, WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { Z_FORESHORTEN_RATIO, worldGroundDistanceMeters, worldGroundDistancePx46 } from './spatial/worldCombatMeters'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import {
  buildSkyConstellationBarragePending,
  computeSkySwordDiminishingMultiplier,
  executeSkyConstellationSwordImpact,
  resolveConstellationStarWorldPoints,
  resolveRandomScatterStarPoints,
  resolveSkySwordCount,
} from './WorldSkySwordBarrageHelper'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const CHAN_VO_SPEC: SkillSkyConstellationBarrageSpec =
  V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.stages[0]!.skyConstellationBarrageSpec!

function makeMinimalRuntime(spawns: readonly WorldEnemySpawnSpec[]) {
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
  const assembled = {
    ...buildFallbackPlayerAssembledStats({ realmId: 'innate', baseStats: { strength: 60, dexterity: 60, intelligence: 60, attunement: 60, vitality: 60 } }),
    maxHp: 2000, maxMp: 400,
  }
  runtime.setM2Context({
    progression: createDefaultProgressionSlice(),
    equipment: createDefaultEquipmentSlice(),
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    sectRegistry: createDefaultMartialSectRegistry(),
    sect: createDefaultSectSlice(),
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: 'vd_chan_vo_that_tiet_kiem', slot2: null, slot3: null, slot4: null, slotQ: null },
    xinfaLearnedSkillIds: ['vd_chan_vo_that_tiet_kiem'],
    xinfaSkillNodeLevels: { vd_chan_vo_that_tiet_kiem: 1 },
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1_000)
  return { runtime, playerSlice, worldSlice, combatSlice }
}

describe('WorldSkySwordBarrageHelper', () => {
  it('scales sky-sword count strictly from preCastMpRatio across 1..7 and clamps edge inputs', () => {
    expect(resolveSkySwordCount(CHAN_VO_SPEC, undefined)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, Number.NaN)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, -0.5)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.01)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.14)).toBe(1)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.15)).toBe(2)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.5)).toBe(4)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.85)).toBe(6)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 0.86)).toBe(7)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 1.0)).toBe(7)
    expect(resolveSkySwordCount(CHAN_VO_SPEC, 2.5)).toBe(7)
  })

  it('projects random scatter drops within 0.68m around anchor with Beam #0 tight on center in meter space', () => {
    const anchor = { x: 1000, y: 800 }
    let seed = 0.17
    const detRand = () => { seed = (seed * 73 + 0.29) % 1; return seed }
    const pts46 = resolveRandomScatterStarPoints(anchor, 7, CHAN_VO_SPEC.randomScatterRadiusM!, detRand, 46)
    expect(pts46).toHaveLength(7)
    expect(worldGroundDistanceMeters(anchor, pts46[0]!, 46)).toBeLessThanOrEqual(0.22 + 1e-4)
    for (let i = 0; i < 7; i += 1) {
      expect(worldGroundDistanceMeters(anchor, pts46[i]!, 46)).toBeLessThanOrEqual(CHAN_VO_SPEC.randomScatterRadiusM! + 1e-4)
    }

    const sampleOffsets: [number, number][] = [[0, 0], [0.5, 0.25]]
    const pts64 = resolveConstellationStarWorldPoints(anchor, sampleOffsets, 2, 64)
    expect(pts64[0]).toEqual(anchor)
    expect(worldGroundDistanceMeters(anchor, pts64[1]!, 64)).toBeCloseTo(Math.hypot(0.5, 0.25), 4)
    expect(pts64[1]!.y - anchor.y).toBeCloseTo(0.25 * 64 * Z_FORESHORTEN_RATIO, 4)
  })

  it('computes geometric same-target diminishing returns (0.72^k, floor 0.30)', () => {
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 0)).toBe(1)
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 1)).toBeCloseTo(0.72, 5)
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 2)).toBeCloseTo(0.72 * 0.72, 5)
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 3)).toBeCloseTo(Math.pow(0.72, 3), 5)
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 4)).toBeCloseTo(0.3, 5)
    expect(computeSkySwordDiminishingMultiplier(CHAN_VO_SPEC, 10)).toBeCloseTo(0.3, 5)
  })

  it('schedules staggered drops + Attack-Speed scaling and folds maxSwordBonus into the 7th beam cleanly', () => {
    const skill: CombatSkillDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.combatSkillDef!
    const stage = skill.stages[0]!
    const { runtime } = makeMinimalRuntime([])
    const player = (runtime as unknown as { playerActor: Parameters<typeof buildSkyConstellationBarragePending>[0]['player'] }).playerActor

    const vfx4: SkillVfxEvent[] = []
    let seq = 1
    const pending4 = buildSkyConstellationBarragePending({
      skill, stage, player, lockedTarget: null, aimPoint: { x: 1000, y: 800 }, aimAngleRad: 0,
      castGroupId: 'cg_4', preCastMpRatio: 0.5, animTimeScale: 1.0, zonePxPerMeter: 46,
      nextSeq: () => seq++, pushVfx: (ev) => vfx4.push(ev),
    })
    expect(vfx4).toHaveLength(4)
    expect(pending4).toHaveLength(4)
    expect(pending4.every((p) => p.isSkyConstellationSwordImpact)).toBe(true)
    expect(pending4.some((p) => p.isSkyConstellationFullBonus)).toBe(false)
    expect(pending4.some((p) => p.barrageIsFinal)).toBe(false)
    expect(vfx4[0]!.delayMs).toBe(0)
    expect(vfx4[1]!.delayMs).toBe(85)
    expect(vfx4[0]!.contactDelayMs).toBe(280)

    const vfx7: SkillVfxEvent[] = []
    const pending7 = buildSkyConstellationBarragePending({
      skill, stage, player, lockedTarget: null, aimPoint: { x: 1000, y: 800 }, aimAngleRad: 0,
      castGroupId: 'cg_7', preCastMpRatio: 1.0, animTimeScale: 1.6, zonePxPerMeter: 46,
      nextSeq: () => seq++, pushVfx: (ev) => vfx7.push(ev),
    })
    expect(vfx7).toHaveLength(7)
    expect(pending7).toHaveLength(7)
    expect(pending7.some((p) => p.isSkyConstellationFullBonus)).toBe(false)
    const finalBeam = pending7[6]!
    expect(finalBeam.barrageIsFinal).toBe(true)
    expect(finalBeam.barrageVfxScale).toBeCloseTo(1.38, 3)
    expect(finalBeam.barragePowerRatio).toBeCloseTo(0.34 + 0.45, 4)
    expect(finalBeam.barrageBreakDamage).toBeCloseTo(5 + 24, 4)
    expect(vfx7[6]!.worldScale).toBeCloseTo(1.38, 3)
    expect(vfx7[0]!.contactDelayMs).toBe(Math.round((0.28 / 1.6) * 1000))
    expect(vfx7[0]!.attackSpeedScale).toBeCloseTo(1.6, 3)
  })

  it('applies diminishing overlap damage on multi-sword impact and triggers 1.38x landing Bagua + audio on 7th beam', () => {
    const base = STARTER_ZONE_SPAWNS[0]!
    const center = { x: STARTER_ZONE_DEF.safeSpawn.x + 100, y: STARTER_ZONE_DEF.safeSpawn.y }
    const { runtime, playerSlice, worldSlice } = makeMinimalRuntime([
      { ...base, spawnId: 'dummy_overlap', isImmortalDummy: true, behaviorType: 'passive', count: 1, spawnRadiusPx: 0, position: center },
    ])
    const internals = runtime as unknown as {
      playerActor: Parameters<typeof executeSkyConstellationSwordImpact>[0]['player']
      enemies: Parameters<typeof executeSkyConstellationSwordImpact>[0]['enemies']
      collisionWorld: Parameters<typeof executeSkyConstellationSwordImpact>[0]['collisionWorld']
      hitResolver: Parameters<typeof executeSkyConstellationSwordImpact>[0]['hitResolver']
    }
    const skill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.combatSkillDef!
    const stage = skill.stages[0]!
    const overlap = new Map<string, number>()
    const vfx: SkillVfxEvent[] = []
    const audio: string[] = []
    let seq = 1
    const enemy = internals.enemies[0]!

    const hp0 = enemy.combatEntity.currentHp
    executeSkyConstellationSwordImpact({
      item: {
        skill, stage, aimPoint: center, castGroupId: 'cg_ov', remainingDelaySec: 0,
        isSkyConstellationSwordImpact: true, barrageDropPoint: center, barrageRadiusPx: 50,
        barragePowerRatio: 0.34, barrageBreakDamage: 5, barrageOverlapCounts: overlap, skyStarIndex: 0,
      },
      player: internals.playerActor, enemies: internals.enemies, collisionWorld: internals.collisionWorld,
      hitResolver: internals.hitResolver, playerSlice, worldSlice, nowMs: 1_200,
      nextSeq: () => seq++, pushVfx: (ev) => vfx.push(ev), pushAudio: (id) => audio.push(id),
    })
    const dmg1 = hp0 - enemy.combatEntity.currentHp
    const hp1 = enemy.combatEntity.currentHp
    executeSkyConstellationSwordImpact({
      item: {
        skill, stage, aimPoint: center, castGroupId: 'cg_ov', remainingDelaySec: 0,
        isSkyConstellationSwordImpact: true, barrageDropPoint: center, barrageRadiusPx: 50,
        barragePowerRatio: 0.34, barrageBreakDamage: 5, barrageOverlapCounts: overlap, skyStarIndex: 1,
      },
      player: internals.playerActor, enemies: internals.enemies, collisionWorld: internals.collisionWorld,
      hitResolver: internals.hitResolver, playerSlice, worldSlice, nowMs: 1_300,
      nextSeq: () => seq++, pushVfx: (ev) => vfx.push(ev), pushAudio: (id) => audio.push(id),
    })
    const dmg2 = hp1 - enemy.combatEntity.currentHp
    expect(dmg1).toBeGreaterThan(0)
    expect(dmg2).toBeGreaterThan(0)
    expect(dmg2).toBeLessThan(dmg1)
    expect(overlap.get(enemy.id)).toBe(2)

    const hpBeforeFinal = enemy.combatEntity.currentHp
    executeSkyConstellationSwordImpact({
      item: {
        skill, stage, aimPoint: center, castGroupId: 'cg_ov', remainingDelaySec: 0,
        isSkyConstellationSwordImpact: true, barrageDropPoint: center, barrageRadiusPx: 50,
        barragePowerRatio: 0.34 + 0.45, barrageBreakDamage: 5 + 24, barrageVfxScale: 1.38, barrageIsFinal: true,
        barrageOverlapCounts: overlap, skyStarIndex: 6,
      },
      player: internals.playerActor, enemies: internals.enemies, collisionWorld: internals.collisionWorld,
      hitResolver: internals.hitResolver, playerSlice, worldSlice, nowMs: 1_500,
      nextSeq: () => seq++, pushVfx: (ev) => vfx.push(ev), pushAudio: (id) => audio.push(id),
    })
    const finalDmg = hpBeforeFinal - enemy.combatEntity.currentHp
    expect(finalDmg).toBeGreaterThan(0)
    expect(vfx.some((ev) => ev.burstKind === 'vd_that_tinh_lien_chau')).toBe(false)
    expect(vfx[vfx.length - 1]!.worldScale).toBeCloseTo(1.38, 3)
    expect(audio).toContain('sfx_climax_bac_dau')
  })

  it('clamps distant aimPoint and out-of-range lockedTarget strictly to skill.engageRangePx (no global-sniper exploit)', () => {
    const base = STARTER_ZONE_SPAWNS[0]!
    const farTargetPos = { x: STARTER_ZONE_DEF.safeSpawn.x + 700, y: STARTER_ZONE_DEF.safeSpawn.y }
    const { runtime } = makeMinimalRuntime([
      { ...base, spawnId: 'far_dummy', isImmortalDummy: true, behaviorType: 'passive', count: 1, spawnRadiusPx: 0, position: farTargetPos },
    ])
    const internals = runtime as unknown as {
      playerActor: Parameters<typeof buildSkyConstellationBarragePending>[0]['player']
      enemies: readonly NonNullable<Parameters<typeof buildSkyConstellationBarragePending>[0]['lockedTarget']>[]
    }
    const skill: CombatSkillDef = STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_chan_vo_that_tiet_kiem')!.combatSkillDef!
    const stage = skill.stages[0]!
    const beam0ScatterPx = 0.22 * 46 + 1

    const vfxAim: SkillVfxEvent[] = []
    let seq = 1
    buildSkyConstellationBarragePending({
      skill, stage, player: internals.playerActor, lockedTarget: null,
      aimPoint: { x: internals.playerActor.position.x + 800, y: internals.playerActor.position.y },
      aimAngleRad: 0, castGroupId: 'cg_clamp_aim', preCastMpRatio: 1, animTimeScale: 1, zonePxPerMeter: 46,
      nextSeq: () => seq++, pushVfx: (ev) => vfxAim.push(ev),
    })
    const star0Aim = { x: vfxAim[0]!.x, y: vfxAim[0]!.y }
    expect(worldGroundDistancePx46(internals.playerActor.position, star0Aim, 46)).toBeLessThanOrEqual(skill.engageRangePx + beam0ScatterPx)

    const vfxLocked: SkillVfxEvent[] = []
    buildSkyConstellationBarragePending({
      skill, stage, player: internals.playerActor, lockedTarget: internals.enemies[0]!,
      aimPoint: null, aimAngleRad: 0, castGroupId: 'cg_clamp_lock', preCastMpRatio: 1, animTimeScale: 1, zonePxPerMeter: 46,
      nextSeq: () => seq++, pushVfx: (ev) => vfxLocked.push(ev),
    })
    const star0Locked = { x: vfxLocked[0]!.x, y: vfxLocked[0]!.y }
    expect(worldGroundDistancePx46(internals.playerActor.position, star0Locked, 46)).toBeLessThanOrEqual(skill.engageRangePx + beam0ScatterPx)
  })
})
