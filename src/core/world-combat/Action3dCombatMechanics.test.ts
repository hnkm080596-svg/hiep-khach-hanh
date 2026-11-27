// Comprehensive unit and runtime integration tests for 3D Action Combat mechanics,
// 4-tier stat fixes, projectile/ground-zone physics, 0-CD stamina parry, Posture Break,
// Backstab, Glancing no-proc rule, force-cancel + I-frames, and 10 Wu Xing payoffs.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { createEquipmentItemInstance, WU_XING_GEM_CATALOG } from '../../data/equipment/gemsAndItemsCatalog'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { CANONICAL_REACTIONS } from '../../data/reaction/ReactionDefinitions'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import {
  basicAttackIntervalSeconds,
  FIXED_WEAPON_AUTO_CADENCE_SEC,
  MIN_BASIC_ATTACK_INTERVAL_SEC,
  resolvePlayerAutoCadenceSec,
} from '../combat/CombatTiming'
import type { CombatEntity, CombatSkillDef, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import { resolveQualificationProfile } from '../contracts/qualifications'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS, type StatModifier } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import {
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  equipItemFromBag,
  resolveEquippedSets,
  resolveEquippedWeaponQualification,
  unequipSlotToBag,
  washEquipmentSubAffixes,
} from '../equipment/EquipmentSystem'
import { UNARMED_MOVE_SPEED_BONUS, UNARMED_PARRY_STAMINA_COST_MULT } from '../equipment/UnarmedMastery'
import { EventBus } from '../foundation/eventBus'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { getMaxPassiveQiBudget } from '../nodes/NodeSystem'
import { createDefaultProfessionEconomySlice, executeManualProfessionCraft } from '../profession/WuXingProfessionSystem'
import { ALL_WUXING_REACTION_CAPABILITY } from '../reaction/ReactionCapabilities'
import { createDefaultSealProvenance } from '../reaction/ReactionProvenance'
import { RealtimeReactionAdapter } from '../reaction/RealtimeReactionAdapter'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { daoHoaModule } from '../sect/modules/dao_hoa_dao/daoHoaModule'
import { resolveCombatStats } from '../stats/StatCalculator'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  MAX_COMBAT_STAMINA,
  PARRY_STAMINA_COST,
  PARRY_SUCCESS_REFUND_RATIO,
} from './WorldCombatActionRules'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import type { PlayerVisualSource } from './WorldCombatSnapshot'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { WorldGroundZoneSystem } from './WorldGroundZoneSystem'
import {
  MAX_ACTIVE_PROJECTILES,
  SHOTGUN_SUBSEQUENT_DAMAGE_SCALE,
  WorldProjectileSystem,
} from './WorldProjectileSystem'
import { executeWuXingReactionPayoff } from './WorldReactionPayoffExecutor'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const BASE_STAGE_VFX: SkillStageDeliverySpec['vfx'] = {
  burstKind: 'sword_slash',
  vfxPackId: 'vfx_slash_basic',
  vfxFps: 24,
  vfxStartFrame: 0,
  vfxEndFrame: 8,
  vfxPeakFrame: 3,
  anchorPlane: 'body_25d',
  verticalOffsetPx: -14,
  worldScale: 1,
  audioId: 'q_punch',
}

function makeSlices() {
  const playerSlice: PlayerSlice = {
    realmId: 'postnatal',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 45, dexterity: 35, intelligence: 35, attunement: 35, vitality: 65 },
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
    facing: 'south',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: { vo_mon_tam_bo_quyen: 1 },
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  return { playerSlice, worldSlice, combatSlice }
}

function makeCustomSpawn(overrides: Partial<WorldEnemySpawnSpec> = {}): WorldEnemySpawnSpec {
  const base = STARTER_ZONE_SPAWNS[0]!
  return {
    ...base,
    spawnId: 'spawn_test_duel',
    position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 180,
    attackRangePx: 90,
    leashRadiusPx: 300,
    ...overrides,
  }
}

function makeEntityWithMods(
  id: string,
  type: 'player' | 'enemy',
  baseStats = DEFAULT_FIVE_BASE_STATS,
  extraModifiers: readonly StatModifier[] = [],
): CombatEntity {
  const entity = createInitialCombatEntity({ id, templateId: id, name: id, type, baseStats, zoneTierIndex: 0, realmIndex: 0 })
  if (extraModifiers.length > 0) {
    const nextStats = resolveCombatStats(baseStats, extraModifiers, { zoneTierIndex: 0 })
    entity.stats = nextStats
    entity.baseStats = nextStats
    entity.maxHp = nextStats.maxHp
    entity.currentHp = nextStats.maxHp
    entity.maxMp = nextStats.maxMp
    entity.currentMp = nextStats.maxMp
    entity.maxEarthArmor = nextStats.maxEarthArmor
  }
  return entity
}

function makeRuntime(opts?: {
  readonly skillsBySlot?: Readonly<Record<SkillSlotId, CombatSkillDef>>
  readonly spawns?: readonly WorldEnemySpawnSpec[]
  readonly random?: () => number
  readonly enemyHpBonus?: number
}): WorldCombatRuntime {
  let simClock = 1
  return new WorldCombatRuntime({
    random: opts?.random ?? (() => 0.5),
    clockSeconds: () => simClock++,
    catalog: {
      skillsBySlot: opts?.skillsBySlot ?? VO_MON_SKILL_BY_SLOT,
      reactionDefs: CANONICAL_REACTIONS,
      getSpawnsForZone: (zoneId) => (zoneId === STARTER_ZONE_ID ? (opts?.spawns ?? [makeCustomSpawn()]) : []),
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        if (!base) return undefined
        return opts?.enemyHpBonus ? { ...base, maxHpBonus: base.maxHpBonus + opts.enemyHpBonus } : base
      },
    },
  })
}

function makeDummyEnemyActor(id: string, x: number, y: number, tier: 'normal' | 'elite' | 'boss' = 'normal'): WorldEnemyActor {
  const spawnSpec = makeCustomSpawn({ spawnId: `sp_${id}`, tier, position: { x, y } })
  const combatEntity = createInitialCombatEntity({
    id, templateId: 'son_tac_bc003', name: 'Test Mob', type: 'enemy',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 180, strength: 30 },
    zoneTierIndex: 0, realmIndex: 0, isElite: tier === 'elite', isBoss: tier === 'boss',
  })
  return {
    id,
    kind: 'enemy_actor',
    bodyRadiusPx: 16,
    spawnSpec,
    combatEntity,
    position: { x, y },
    homePosition: { x, y },
    patrolWaypoints: [{ x, y }],
    displayName: 'Test Mob',
    facing: 'west',
    aimAngleRad: Math.PI,
    actorState: 'idle',
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.45,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    postureBreakStacks: 0,
  }
}

describe('Action 3D Combat Mechanics & 4-Tier Stat Runtime Wiring', () => {
  it('mitigates physical hits using armorRating and armorShredFraction rather than defense', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipeline = new CombatHitPipeline(bus, () => 1)
    pipeline.setRandomSource(() => 0.99)

    const attacker = makeEntityWithMods('att', 'player', { ...DEFAULT_FIVE_BASE_STATS, strength: 120 })
    const lowArmor = makeEntityWithMods('def_low', 'enemy')
    const highArmor = makeEntityWithMods('def_high', 'enemy', DEFAULT_FIVE_BASE_STATS, [
      { id: 'm_armor', sourceId: 'gear', sourceType: 'equipment', stat: 'armorRating', flat: 300 },
    ])

    const dmgLow = pipeline.resolveActionHit(attacker, lowArmor, {
      hitGroupId: 'h1', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed',
    })
    const dmgHigh = pipeline.resolveActionHit(attacker, highArmor, {
      hitGroupId: 'h2', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed',
    })
    const dmgShred = pipeline.resolveActionHit(attacker, highArmor, {
      hitGroupId: 'h3', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed', armorShredFraction: 0.25,
    })

    expect(dmgHigh.hpDamage).toBeLessThan(dmgLow.hpDamage)
    expect(dmgShred.hpDamage).toBeGreaterThan(dmgHigh.hpDamage)
  })

  it('enforces delivery-aware hit modes: melee glancing skips ALL on-hit procs/debuffs/seals, projectile can miss, aoe guarantees hit', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipeline = new CombatHitPipeline(bus, () => 1)
    pipeline.setRandomSource(() => 0.99)

    const lowAcc = makeEntityWithMods('att', 'player')
    const highEva = makeEntityWithMods('def', 'enemy', { ...DEFAULT_FIVE_BASE_STATS, dexterity: 300, vitality: 150 }, [
      { id: 'm_eva', sourceId: 't', sourceType: 'heart_method', stat: 'evasionRating', flat: 600 },
    ])

    const meleeGlance = pipeline.resolveActionHit(lowAcc, highEva, {
      hitGroupId: 'g1', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'melee_glancing',
    })
    expect(meleeGlance.outcome).toBe('taken')
    expect(meleeGlance.glancing).toBe(true)
    expect(meleeGlance.critical).toBe(false)

    const projMiss = pipeline.resolveActionHit(lowAcc, highEva, {
      hitGroupId: 'g2', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'projectile_evadable',
    })
    expect(projMiss.outcome).toBe('miss')
    expect(projMiss.hpDamage).toBe(0)

    const aoeHit = pipeline.resolveActionHit(lowAcc, highEva, {
      hitGroupId: 'g3', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed',
    })
    expect(aoeHit.outcome).toBe('taken')
    expect(aoeHit.glancing).toBeFalsy()
    expect(aoeHit.hpDamage).toBeGreaterThan(meleeGlance.hpDamage)

    // Runtime verification: glancing melee skill must NOT apply DoT, slow, or elemental seals.
    const poisonMeleeSkill: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.special,
      skillId: 'test_glancing_melee',
      slotId: 'special',
      element: 'wood',
      damageType: 'elemental',
      damageComponents: [{ kind: 'element', element: 'wood', ratio: 1 }],
      sealElement: 'wood',
      sealStacksToAdd: 2,
      canTriggerReactions: true,
      mpCost: 0,
      cooldownSec: 1,
      stages: [{
        ...VO_MON_SKILL_BY_SLOT.special.stages[0]!,
        targetingMode: 'melee_arc',
        dotOnHitSpec: { effectId: 'test_poison', dpsMightRatio: 0.25, durationSec: 4, maxStacks: 3 },
        selfBuffSpec: { slowOnHitFraction: 0.3, durationSec: 3 },
      }],
    }
    const runtime = makeRuntime({
      random: () => 0.99,
      enemyHpBonus: 2000,
      skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, special: poisonMeleeSkill },
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    const snapBefore = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snapBefore.enemies[0]!.id
    const breakBefore = snapBefore.enemies[0]!.breakGauge ?? 100
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, playerSlice, worldSlice, combatSlice, 1020)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1020, false).enemies[0]!.hp).toBe(snapBefore.enemies[0]!.hp)

    runtime.tick(0.25, playerSlice, worldSlice, combatSlice, 1270)
    const snapAfter = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.25 }, 1270, true)
    expect(snapAfter.vfxEvents.some((ev) => ev.burstKind === 'glancing')).toBe(true)
    expect(snapAfter.enemies[0]!.breakGauge).toBe(breakBefore) // Glancing deals 0 Break damage.
    expect(runtime.reactionAdapter.getActiveSealBadges(targetId)).toEqual([])
    expect(runtime.timedStatuses.getSlowFraction(targetId)).toBe(0)
    // Advancing 1.0s must not apply any DoT damage from a glancing strike.
    const hpRightAfterGlance = snapAfter.enemies[0]!.hp
    runtime.tick(1.0, playerSlice, worldSlice, combatSlice, 2270)
    const hpAfterTick = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 1.25 }, 2270, false).enemies[0]!.hp
    expect(hpAfterTick).toBe(hpRightAfterGlance)
  })

  it('uses fixed weapon auto cadence (unaffected by speed) and never tier-scales speed on equipment wash', () => {
    expect(basicAttackIntervalSeconds(9999)).toBeGreaterThanOrEqual(MIN_BASIC_ATTACK_INTERVAL_SEC)
    const noFixedOverride: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.auto, fixedCadenceSec: undefined }
    expect(resolvePlayerAutoCadenceSec(noFixedOverride, 'sword')).toBe(FIXED_WEAPON_AUTO_CADENCE_SEC.sword)
    expect(resolvePlayerAutoCadenceSec(noFixedOverride, 'saber')).toBe(FIXED_WEAPON_AUTO_CADENCE_SEC.saber)
    expect(resolvePlayerAutoCadenceSec(VO_MON_SKILL_BY_SLOT.auto, 'fist')).toBe(1.17)

    const customFixedSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.auto, fixedCadenceSec: 0.68 }
    expect(resolvePlayerAutoCadenceSec(customFixedSkill, 'fist')).toBe(0.68)

    const eq = createDefaultEquipmentSlice()
    eq.silver = 100_000
    const tier3Weapon = createEquipmentItemInstance({
      instanceId: 'eq_t3_sword',
      templateId: 'tpl_t3_sword',
      nameKey: 'items.test',
      slotId: 'weapon',
      rarity: 'epic',
      tierIndex: 3,
      origin: 'crafted',
    })
    eq.bag.push(tier3Weapon)
    const washed = washEquipmentSubAffixes(eq, 'eq_t3_sword', () => 0.4)
    expect(washed.ok).toBe(true)
    for (const sub of tier3Weapon.subAffixes) {
      expect(sub.stat).not.toBe('speed')
    }
  })

  it('supports force-cancel via [3] agile, per-skill Khinh Cong i-frames, and rear-cone Backstab (+15%)', () => {
    const multiHitSpecial: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.special,
      skillId: 'test_3hit',
      mpCost: 0,
      cooldownSec: 2,
      comboExecutionMode: 'multi_hit_sequence',
      stages: [
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h1', stagePowerRatio: 0.3, animFrames: 12, animFps: 24 },
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h2', stagePowerRatio: 0.3, animFrames: 12, animFps: 24 },
        { ...VO_MON_SKILL_BY_SLOT.special.stages[0]!, stageId: 'h3', stagePowerRatio: 0.4, animFrames: 12, animFps: 24 },
      ],
    }
    const iframeAgile: CombatSkillDef = {
      ...VO_MON_SKILL_BY_SLOT.agile,
      mpCost: 0,
      cooldownSec: 2,
      stages: [{ ...VO_MON_SKILL_BY_SLOT.agile.stages[0]!, iFrameDurationSec: 0.35 }],
    }
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 3000,
      skillsBySlot: { ...VO_MON_SKILL_BY_SLOT, special: multiHitSpecial, agile: iframeAgile },
      spawns: [makeCustomSpawn({ position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    combatSlice.equippedCombatKitId = 'kim_cang_ban_thach_cong'
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)
    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snap0.enemies[0]!.id
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'special' }, playerSlice, worldSlice, combatSlice, 1020)

    // Force-cancel queued stages 1..3 of special with [3] agile.
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, playerSlice, worldSlice, combatSlice, 1030)
    const snapAgileCast = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.03 }, 1030, false)
    expect(snapAgileCast.player.iFrameRemainingSec).toBeGreaterThan(0.2)
    expect(snapAgileCast.enemies[0]!.hp).toBe(snap0.enemies[0]!.hp)

    // Step 0.2s so agile's own contactFrame (3/20 = 0.15s) resolves its single dash strike.
    runtime.tick(0.2, playerSlice, worldSlice, combatSlice, 1230)
    const hpAfterAgileContact = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.23 }, 1230, false).enemies[0]!.hp
    expect(hpAfterAgileContact).toBeLessThan(snap0.enemies[0]!.hp)

    // Advance 1.2s past stage 2 & 3 delays: canceled trailing stages must NOT land extra damage.
    runtime.tick(1.2, playerSlice, worldSlice, combatSlice, 2430)
    const hpAfterCancel = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 1.43 }, 2430, false).enemies[0]!.hp
    expect(hpAfterCancel).toBe(hpAfterAgileContact)

    // Backstab check in CombatHitPipeline (+15% & backstab=true).
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipe = new CombatHitPipeline(bus, () => 1)
    pipe.setRandomSource(() => 0.99)
    const src = makeEntityWithMods('p', 'player', { ...DEFAULT_FIVE_BASE_STATS, strength: 100 })
    const dst = makeEntityWithMods('e', 'enemy', { ...DEFAULT_FIVE_BASE_STATS, vitality: 200 })
    const front = pipe.resolveActionHit(src, dst, { hitGroupId: 'b1', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }], powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed', isBackstab: false })
    const back = pipe.resolveActionHit(src, dst, { hitGroupId: 'b2', damageType: 'physical', components: [{ kind: 'physical', ratio: 1 }], powerMultiplier: 1, hitResolutionMode: 'aoe_guaranteed', isBackstab: true })
    expect(back.backstab).toBe(true)
    expect(back.hpDamage).toBeGreaterThan(front.hpDamage)
  })

  it('runs 0-CD Combat Stamina Melee Parry ([Q]) with 75% stamina refund, Riposte, Posture Break, and hidden_flute block', () => {
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 3000,
      spawns: [makeCustomSpawn({ tier: 'boss', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 36, y: STARTER_ZONE_DEF.safeSpawn.y } })],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const initialStaminaPool = playerSlice.staminaCurrent
    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    expect(snap0.player.parryAvailable).toBe(true)
    expect(snap0.player.combatStamina).toBe(MAX_COMBAT_STAMINA)

    // Switch to hidden_flute kit (daohoa_bich_hai_trieu_sinh): melee parry must be unavailable.
    combatSlice.equippedCombatKitId = 'daohoa_bich_hai_trieu_sinh'
    const snapFlute = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1010, false)
    expect(snapFlute.player.parryAvailable).toBe(false)
    runtime.dispatchCommand({ kind: 'parry' }, playerSlice, worldSlice, combatSlice, 1020)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.02 }, 1020, false).player.combatStamina).toBe(MAX_COMBAT_STAMINA)

    // Switch back to melee fist kit (bare-handed -> Vo Khi Quyen Y -25% Parry stamina cost = 18.75).
    combatSlice.equippedCombatKitId = VO_MON_BASIC_KIT_ID
    const bareParryCost = PARRY_STAMINA_COST * UNARMED_PARRY_STAMINA_COST_MULT
    runtime.dispatchCommand({ kind: 'parry' }, playerSlice, worldSlice, combatSlice, 1030)
    const snapParrying = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 0.03 }, 1030, false)
    expect(snapParrying.player.combatStamina).toBeCloseTo(MAX_COMBAT_STAMINA - bareParryCost, 1)
    expect(snapParrying.player.parryCooldownSec).toBe(0)
    // ClaimResourcePool 24h stamina is strictly untouched.
    expect(playerSlice.staminaCurrent).toBe(initialStaminaPool)

    let sawParryClash = false
    let bossAutoExecuted = false
    let bossBreakAfterParry = 300
    let nowMs = 1030
    for (let i = 0; i < 40; i += 1) {
      nowMs += 50
      runtime.dispatchCommand({ kind: 'parry' }, playerSlice, worldSlice, combatSlice, nowMs)
      const staminaBeforeStrike = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: i + 4, elapsedSimSeconds: (i + 4) * 0.05 }, nowMs, false).player.combatStamina ?? 0
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      const snap = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: i + 4, elapsedSimSeconds: (i + 4) * 0.05 }, nowMs, true)
      if (snap.vfxEvents.some((ev) => ev.kind === 'parry_clash')) {
        sawParryClash = true
        bossAutoExecuted = snap.vfxEvents.some((ev) => ev.burstKind === 'parry_riposte_finisher')
        bossBreakAfterParry = snap.enemies[0]?.breakGauge ?? 300
        const refund = (snap.player.combatStamina ?? 0) - staminaBeforeStrike
        expect(refund).toBeGreaterThanOrEqual(bareParryCost * 0.5 - 0.5)
        expect(refund).toBeLessThanOrEqual(bareParryCost * PARRY_SUCCESS_REFUND_RATIO + 2)
        break
      }
    }
    expect(sawParryClash).toBe(true)
    // Boss Break Bar drains on Parry and Boss is NEVER executed.
    expect(bossBreakAfterParry).toBeLessThan(300)
    expect(bossAutoExecuted).toBe(false)
  })

  it('simulates WorldProjectileSystem flight, obstacle stop, cap 32, and 100%/35% shotgun falloff', () => {
    const projectiles = new WorldProjectileSystem()
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})

    const spreadStage: SkillStageDeliverySpec = {
      stageId: 'proj_fan',
      animKey: 'attack',
      animFrames: 8,
      animFps: 24,
      contactFrame: 3,
      targetingMode: 'projectile',
      forwardGroundOffsetPx: 20,
      defaultAoeRadiusPx: 30,
      stagePowerRatio: 1,
      projectileSpec: {
        speedPxPerSec: 600,
        radiusPx: 22,
        maxRangePx: 300,
        pierceCount: 0,
        spreadCount: 3,
        spreadAngleDeg: 0,
        stopsAtObstacle: true,
      },
      vfx: BASE_STAGE_VFX,
    }
    const projSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.special, stages: [spreadStage] }
    const origin = { ...STARTER_ZONE_DEF.safeSpawn }
    const mob = makeDummyEnemyActor('m1', origin.x + 60, origin.y)

    projectiles.spawnFromStage({
      ownerId: 'player', skill: projSkill, stage: spreadStage,
      origin, aimAngleRad: 0, castGroupId: 'cg_fan_1',
    })
    expect(projectiles.getActiveCount()).toBe(3)

    const hitEvents: Array<{ scale: number; allowSeal: boolean }> = []
    projectiles.tick({
      dtSeconds: 0.15, collisionWorld, enemies: [mob],
      onHitTarget: (ev) => hitEvents.push({ scale: ev.shotgunDamageScale, allowSeal: ev.allowSealApplication }),
    })
    expect(hitEvents.length).toBe(3)
    expect(hitEvents[0]).toEqual({ scale: 1, allowSeal: true })
    expect(hitEvents[1]).toEqual({ scale: SHOTGUN_SUBSEQUENT_DAMAGE_SCALE, allowSeal: false })
    expect(hitEvents[2]).toEqual({ scale: SHOTGUN_SUBSEQUENT_DAMAGE_SCALE, allowSeal: false })

    // Verify hard cap of MAX_ACTIVE_PROJECTILES (32).
    for (let i = 0; i < 15; i += 1) {
      projectiles.spawnFromStage({
        ownerId: 'player', skill: projSkill, stage: spreadStage,
        origin, aimAngleRad: 0, castGroupId: `cg_cap_${i}`,
      })
    }
    expect(projectiles.getActiveCount()).toBeLessThanOrEqual(MAX_ACTIVE_PROJECTILES)
  })

  it('simulates WorldGroundZoneSystem maxActivePerCaster, clock ticks, DoT, slow/shred caps, and caster Ward regen', () => {
    const zones = new WorldGroundZoneSystem()
    const timed = new WorldTimedStatusSystem()
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipe = new CombatHitPipeline(bus, () => 1)
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    collisionWorld.rebuildZone(STARTER_ZONE_DEF, {})

    const caster = makeEntityWithMods('player', 'player', { ...DEFAULT_FIVE_BASE_STATS, vitality: 120, strength: 100 }, [
      { id: 'wmax', sourceId: 'g', sourceType: 'heart_method', stat: 'wardMax', flat: 200 },
    ])
    caster.currentWard = 50
    const center = { ...STARTER_ZONE_DEF.safeSpawn }
    const mob = makeDummyEnemyActor('m_gz', center.x + 20, center.y)
    const gzStage: SkillStageDeliverySpec = {
      stageId: 'gz_1',
      animKey: 'attack',
      animFrames: 8,
      animFps: 24,
      contactFrame: 3,
      targetingMode: 'ground_zone',
      forwardGroundOffsetPx: 0,
      defaultAoeRadiusPx: 120,
      stagePowerRatio: 1,
      groundZoneSpec: {
        zoneVisualId: 'bagua_test',
        radiusPx: 120,
        durationSec: 4,
        tickIntervalSec: 0.5,
        tickPowerMultiplier: 0.25,
        applySealEveryNTicks: 2,
        dotSpec: { effectId: 'gz_burn', dpsMightRatio: 0.2, durationSec: 3, maxStacks: 2 },
        slowFraction: 0.4,
        armorShredFraction: 0.25,
        wardRegenFraction: 0.05,
        maxActivePerCaster: 1,
      },
      vfx: BASE_STAGE_VFX,
    }
    const gzSkill: CombatSkillDef = { ...VO_MON_SKILL_BY_SLOT.ultimate, element: 'fire', stages: [gzStage] }

    zones.spawnZone({ ownerId: 'player', skill: gzSkill, stage: gzStage, center })
    zones.spawnZone({ ownerId: 'player', skill: gzSkill, stage: gzStage, center })
    expect(zones.getActiveCount()).toBe(1)

    let ticksFired = 0
    zones.tick({
      dtSeconds: 0.5, collisionWorld, casterPos: center, casterEntity: caster,
      enemies: [mob], vitals: pipe.vitals, timedStatuses: timed, combatContext: 'pvp_duel',
      onZoneHitEnemy: () => { ticksFired += 1 },
    })
    expect(ticksFired).toBe(1)
    expect(caster.currentWard).toBeGreaterThan(50)
    expect(timed.getSlowFraction(mob.id)).toBe(0.35)
    expect(timed.getArmorShredFraction(mob.id)).toBe(0.25)

    // Stepping timed statuses applies DoT damage through CombatHitPipeline.
    const hpBeforeDot = mob.combatEntity.currentHp
    timed.tick({ dtSeconds: 1.0, enemies: [mob], playerEntity: caster, hitPipeline: pipe })
    expect(mob.combatEntity.currentHp).toBeLessThan(hpBeforeDot)
  })

  it('wires 4-tier stats: liet_tam single-application, Dao Hoa elementChannelHook, Gem Seal Injection (4s ICD), craft elementDeltas, and all 10 Wu Xing payoffs', () => {
    const runtime = makeRuntime()
    const { playerSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    const sect = createDefaultSectSlice()

    // 1) Dao Hoa elementChannelHook via MartialSectRegistry port reverses water -> earth when masteredProfessionCount >= 1.
    sect.activeSectId = 'dao_hoa_dao'
    sect.sectStateById.dao_hoa_dao = { ...daoHoaModule.createDefaultState(), masteredProfessionCount: 1 }
    combatSlice.equippedCombatKitId = 'daohoa_bich_hai_trieu_sinh'
    const skills = runtime.m2Bridge.resolveEquippedSkills(combatSlice, progression, equipment, false, sectRegistry, sect)
    expect(skills.special.element).toBe('earth')

    // 2) liet_tam must NOT double-dip baseStats (applied once via aggregateStaticTalentStatModifiers).
    progression.selectedTalentIds = ['liet_tam']
    const withLietTam = runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0, playerSlice, combatSlice,
      context: { progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry },
    })
    const baseline = resolveCombatStats(playerSlice.baseStats, [], { zoneTierIndex: 0 })
    expect(withLietTam.criticalRate - baseline.criticalRate).toBeLessThan(0.15)

    // 3) Gem Elemental Seal Injection on special with 4.0s ICD.
    const fireGem = WU_XING_GEM_CATALOG.find((g) => g.element === 'fire')!
    const gemWeapon = createEquipmentItemInstance({
      instanceId: 'w_gem', templateId: 'tpl_w', nameKey: 'items.w',
      slotId: 'weapon', rarity: 'rare', tierIndex: 0, origin: 'crafted',
    })
    gemWeapon.socketedGemId = fireGem.gemId
    equipment.equipped.weapon = gemWeapon
    expect(runtime.m2Bridge.tryConsumeGemSealInjection('special', equipment, false)).toBe('fire')
    expect(runtime.m2Bridge.tryConsumeGemSealInjection('special', equipment, false)).toBeNull()
    runtime.m2Bridge.tick(4.1, withLietTam, false)
    expect(runtime.m2Bridge.tryConsumeGemSealInjection('special', equipment, false)).toBe('fire')

    // 4) Profession craft grants elementDeltas on progression.qualifications.
    const profEcon = createDefaultProfessionEconomySlice()
    progression.equippedHeartMethods.professionId = 'profession_kim_thiet_tuong'
    equipment.materials.quang_sat = 20
    equipment.materials.than_cui = 20
    const beforeMetal = resolveQualificationProfile(progression.qualifications).elements.metal
    const craftRes = executeManualProfessionCraft({
      recipeId: 'metal_smelt_iron_ingot',
      minigameScore01: 0.9,
      instanceIdPrefix: 'test_craft',
      nowMs: 5000,
      playerSlice,
      progressionSlice: progression,
      equipmentSlice: equipment,
      economySlice: profEcon,
    })
    expect(craftRes.ok).toBe(true)
    expect(resolveQualificationProfile(progression.qualifications).elements.metal).toBeGreaterThan(beforeMetal)

    // 5) All 10 Wu Xing reactions execute payoffs cleanly via RealtimeReactionAdapter + executeWuXingReactionPayoff.
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipe = new CombatHitPipeline(bus, () => 1)
    const timed = new WorldTimedStatusSystem()
    const adapter = new RealtimeReactionAdapter({ reactions: CANONICAL_REACTIONS })
    const pEnt = makeEntityWithMods('p_rx', 'player', { ...DEFAULT_FIVE_BASE_STATS, strength: 100, vitality: 100, attunement: 100 }, [
      { id: 'wmax_rx', sourceId: 't', sourceType: 'heart_method', stat: 'wardMax', flat: 300 },
      { id: 'ea_rx', sourceId: 't', sourceType: 'heart_method', stat: 'maxEarthArmor', flat: 300 },
    ])
    pEnt.currentHp = Math.round(pEnt.maxHp * 0.5)
    pEnt.currentMp = Math.round(pEnt.maxMp * 0.5)
    const playerSrc: PlayerVisualSource = {
      id: 'p_rx', kind: 'player', bodyRadiusPx: 16, actorState: 'idle',
      combatEntity: pEnt, position: { x: 1000, y: 746 }, facing: 'east',
      aimAngleRad: 0, isMoving: false, isResting: false,
      attackPoseRemainingSec: 0, hurtFlashRemainingMs: 0, cooldownBySlot: new Map<SkillSlotId, number>(),
    }
    const mob = makeDummyEnemyActor('m_rx', 1050, 746)
    let hitCounter = 0
    for (const def of CANONICAL_REACTIONS) {
      adapter.reset()
      const firstElem = def.relation === 'sinh' ? def.elements.parent! : def.elements.defender!
      const triggerElem = def.relation === 'sinh' ? def.elements.child! : def.elements.attacker!
      const prov = createDefaultSealProvenance(pEnt.id, `rx_test_${hitCounter}`)
      adapter.applySeal({ targetId: mob.id, element: firstElem, stacks: 3, provenance: prov })
      const res = adapter.resolveHitPhase({
        targetId: mob.id,
        appliedStacks: 3,
        provenance: prov,
        phase: {
          hitGroupId: `hg_rx_${++hitCounter}`,
          phaseIndex: 0,
          element: triggerElem,
          sourceId: pEnt.id,
          capability: ALL_WUXING_REACTION_CAPABILITY,
        },
      })
      expect(res.triggeredReaction?.reactionId).toBe(def.id)
      const dmg = executeWuXingReactionPayoff({
        rx: res.triggeredReaction!,
        player: playerSrc,
        target: mob,
        hitPipeline: pipe,
        timedStatuses: timed,
        attackerElementQualification: 90,
      })
      if (def.relation === 'khac') expect(dmg).toBeGreaterThan(0)
    }
    expect(pEnt.currentHp).toBeGreaterThan(Math.round(pEnt.maxHp * 0.5))
    expect(pEnt.currentMp).toBeGreaterThan(Math.round(pEnt.maxMp * 0.5))
    expect(pEnt.currentEarthArmor).toBeGreaterThan(0)
    expect(timed.getActiveCasterStatModifiers(pEnt.id).some((m) => m.stat === 'metalPenetration')).toBe(true)
    expect(timed.getArmorShredFraction(mob.id)).toBeGreaterThan(0)
    expect(timed.getAttackSlowFraction(mob.id)).toBeGreaterThan(0)
    expect(timed.isStaggered(mob.id)).toBe(true)
    const hpBeforeBleedTick = mob.combatEntity.currentHp
    timed.tick({ dtSeconds: 1.0, enemies: [mob], playerEntity: pEnt, hitPipeline: pipe })
    expect(mob.combatEntity.currentHp).toBeLessThan(hpBeforeBleedTick)
  })

  it('enforces bare-handed Vo Khi Quyen Y (all 6 pillars), strict weapon gate, and 3-stage Da Cau Quyen', () => {
    const runtime = makeRuntime({
      random: () => 0.1,
      enemyHpBonus: 20_000,
      spawns: [
        makeCustomSpawn({
          behaviorType: 'passive',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
        }),
      ],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    equipment.silver = 5000
    equipment.slotEnhanceLevels.weapon = 5
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    const snap0 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 0, elapsedSimSeconds: 0 }, 1000, false)
    const targetId = snap0.enemies[0]!.id
    expect(snap0.player.equippedWeaponType).toBe('fist')
    runtime.dispatchCommand({ kind: 'select_target', actorId: targetId }, playerSlice, worldSlice, combatSlice, 1010)

    // Pillar 1 & 3: Bare-handed Vo Khi Quyen Y grants realm-scaled unarmed might (with weapon slot enhance + 0.2*(str+vit)) and +8% moveSpeed.
    const bareStats = runtime.m2Bridge.resolvePlayerStats({
      zoneTierIndex: 0, playerSlice, combatSlice,
      context: { progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry },
    })
    const rawBaseline = resolveCombatStats(playerSlice.baseStats, [], { zoneTierIndex: 0 })
    const expectedUnarmedMight = Math.round(45 * 1.5) + Math.round(0.2 * (playerSlice.baseStats.strength + playerSlice.baseStats.vitality))
    expect(bareStats.might).toBeGreaterThanOrEqual(rawBaseline.might + expectedUnarmedMight)
    expect(bareStats.moveSpeedMultiplier - rawBaseline.moveSpeedMultiplier).toBeCloseTo(UNARMED_MOVE_SPEED_BONUS, 3)

    // Pillar 5: Bare-handed grants +1 Passive Qi Budget.
    expect(getMaxPassiveQiBudget('postnatal', 'pham', true)).toBe(getMaxPassiveQiBudget('postnatal', 'pham', false) + 1)

    // Pillar 6: 5 non-weapon set pieces activate 6-piece set bonus when bare-handed, but revert to 4pc once any weapon is equipped.
    const nonWeaponSlots = ['helmet', 'armor', 'boots', 'ring', 'necklace'] as const
    for (const s of nonWeaponSlots) {
      equipment.equipped[s] = createEquipmentItemInstance({
        instanceId: `set5_${s}`, templateId: `tpl_${s}`, nameKey: 'n',
        slotId: s, tierIndex: 0, rarity: 'rare', origin: 'crafted', setId: 'huyen_thiet',
      })
    }
    const bareSetSummary = resolveEquippedSets(equipment)
    expect(bareSetSummary.activeSets[0]!.unlockedBonuses.some((b) => b.threshold === 6)).toBe(true)

    // 1) Equip starter saber (iron_dao_t0) -> blocks fist skills (Da Cau Quyen & special) without spending MP/CD, and disables 5->6 set bonus.
    const buyDao = buyFromStarterMerchant({
      slice: equipment, entryId: 'shop_postnatal_weapon_iron_blade', playerRealmId: 'postnatal', instanceId: 'dao_1',
    })
    expect(buyDao.ok).toBe(true)
    expect(buyDao.item?.weaponType).toBe('saber')
    expect(equipItemFromBag(equipment, 'dao_1').ok).toBe(true)
    expect(resolveEquippedWeaponQualification(equipment, false)).toBe('saber')
    expect(resolveEquippedWeaponQualification(equipment, true)).toBe('fist')
    expect(resolveEquippedSets(equipment).activeSets[0]!.unlockedBonuses.some((b) => b.threshold === 6)).toBe(false)

    const mpBeforeBlocked = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 0.01 }, 1015, false).player.mp
    // On starter Tattered Page, [1] auto is unlocked but blocked by saber (wrong_weapon); second rapid attempt is throttled.
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1020)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 1050)
    const snapBlocked = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 2, elapsedSimSeconds: 0.05 }, 1050, true)
    expect(snapBlocked.player.equippedWeaponType).toBe('saber')
    expect(snapBlocked.player.mp).toBe(mpBeforeBlocked)
    expect(snapBlocked.skillSlots.find((s) => s.slotId === 'special')!.locked).toBe(true)
    expect(snapBlocked.vfxEvents.filter((ev) => ev.burstKind === 'wrong_weapon')).toHaveLength(1)

    // 2) Unequip saber back to bare-handed -> unlocks Da Cau Quyen!
    expect(unequipSlotToBag(equipment, 'weapon').ok).toBe(true)
    expect(resolveEquippedWeaponQualification(equipment, false)).toBe('fist')

    // At Tier 6 (60,000 punches), all 3 stages unlock at full 1:1 Co Long durations (28f/29f/41f @ 24fps) with target hurt clips & +1 punch per cast!
    progression.daCauQuyen = { punchCount: 60_000, tatteredPageForfeited: false, thaiHuyenQuestHookUnlocked: true }
    const enemyXBefore = snapBlocked.enemies[0]!.x
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 2000)
    const snapHit1 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 3, elapsedSimSeconds: 1.0 }, 2000, true)
    expect(snapHit1.player.equippedWeaponType).toBe('fist')
    expect(['attack_dc_chinh_kich_l', 'attack_dc_chinh_kich_r', 'attack_dc_cau_quyen_l', 'attack_dc_cau_quyen_r']).toContain(snapHit1.player.activeAnimClip)
    expect(snapHit1.vfxEvents.some((ev) => ['colong_133_chinh_kich_l', 'colong_133_chinh_kich_r', 'colong_134_cau_quyen_l', 'colong_134_cau_quyen_r'].includes(ev.vfx3d?.presetId ?? ''))).toBe(true)

    // At t=+0.50s (after f9=0.375s contact): contact landed with Co Long target hurt, Hero still finishing full 1:1 recovery.
    runtime.tick(0.5, playerSlice, worldSlice, combatSlice, 2500)
    const snapMid1 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 4, elapsedSimSeconds: 1.5 }, 2500, false)
    expect(snapMid1.player.activeAnimClip).toBe(snapHit1.player.activeAnimClip)
    expect(snapMid1.enemies[0]!.pose).toBe('hurt')
    expect(snapMid1.enemies[0]!.hurtAnimSeq).toBe(1)
    expect(['hurt_colong_l1', 'hurt_colong_r1', 'hurt_colong_t1']).toContain(snapMid1.enemies[0]!.activeHurtClip)
    expect(progression.daCauQuyen.punchCount).toBe(60_001)

    // Finish full 1.167-1.208s clip duration -> clean idle transition.
    runtime.tick(0.8, playerSlice, worldSlice, combatSlice, 3300)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 5, elapsedSimSeconds: 2.3 }, 3300, false).player.activeAnimClip).toBeUndefined()

    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 3310)
    const snapHit2 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 6, elapsedSimSeconds: 2.31 }, 3310, true)
    expect(['attack_dc_chinh_kich_l', 'attack_dc_chinh_kich_r', 'attack_dc_cau_quyen_l', 'attack_dc_cau_quyen_r']).toContain(snapHit2.player.activeAnimClip)
    // Opposite hand alternation: if Hit 1 ended with _l then Hit 2 ends with _r (and vice versa)
    expect(snapHit2.player.activeAnimClip!.slice(-2)).not.toBe(snapHit1.player.activeAnimClip!.slice(-2))

    runtime.tick(1.3, playerSlice, worldSlice, combatSlice, 4610)
    expect(progression.daCauQuyen.punchCount).toBe(60_002)

    // Cast Stage 3: 1:1 Co Long 091 Tan Phach Hoi Sinh (full 41f / 1.708s, Hit 1 @ 0.667s, Hit 2 @ 0.917s, total +1 punch count).
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, 4620)
    const snapHit3 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 7, elapsedSimSeconds: 3.62 }, 4620, true)
    expect(snapHit3.player.activeAnimClip).toBe('attack_dc_tan_phach_3')
    expect(snapHit3.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'colong_091_tan_phach_cast')).toBe(true)
    expect(snapHit3.enemies[0]!.x).toBe(enemyXBefore)

    runtime.tick(0.5, playerSlice, worldSlice, combatSlice, 5120)
    runtime.tick(0.22, playerSlice, worldSlice, combatSlice, 5340)
    const snapAfterHit3Phase1 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 8, elapsedSimSeconds: 4.34 }, 5340, true)
    expect(snapAfterHit3Phase1.player.activeAnimClip).toBe('attack_dc_tan_phach_3')
    expect(snapAfterHit3Phase1.enemies[0]!.pose).toBe('hurt')
    expect(snapAfterHit3Phase1.enemies[0]!.hurtAnimSeq).toBe(3)
    expect(snapAfterHit3Phase1.enemies[0]!.activeHurtClip).toBe('hurt_colong_l1')
    expect(progression.daCauQuyen.punchCount).toBe(60_003)

    runtime.tick(0.15, playerSlice, worldSlice, combatSlice, 5490)
    runtime.tick(0.15, playerSlice, worldSlice, combatSlice, 5640)
    const snapAfterHit3Phase2 = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 9, elapsedSimSeconds: 4.64 }, 5640, true)
    expect(snapAfterHit3Phase2.vfxEvents.some((ev) => ev.vfx3d?.presetId === 'colong_091_tan_phach_hit2')).toBe(true)
    expect(snapAfterHit3Phase2.enemies[0]!.hurtAnimSeq).toBe(4)
    expect(['hurt_colong_t1', 'hurt_colong_bighurt']).toContain(snapAfterHit3Phase2.enemies[0]!.activeHurtClip)
    expect(snapAfterHit3Phase2.enemies[0]!.x).toBeGreaterThan(enemyXBefore + 8)
    // 2-hit 091 cast still counts as +1 Da Cau Quyen punch per cast, not +2.
    expect(progression.daCauQuyen.punchCount).toBe(60_003)

    runtime.tick(0.85, playerSlice, worldSlice, combatSlice, 6490)
    expect(runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 10, elapsedSimSeconds: 5.49 }, 6490, false).player.activeAnimClip).toBeUndefined()
  })

  it('preserves unbroken Boss windup super-armor when hit before playing Co Long bighurt on Posture Break', () => {
    const runtime = makeRuntime({
      random: () => 0.99,
      enemyHpBonus: 50_000,
      spawns: [
        makeCustomSpawn({
          tier: 'boss',
          behaviorType: 'boss',
          templateId: 'boss_tam_ma_tong_su',
          spritePackId: 'boss_tam_ma_tong_su',
          position: { x: STARTER_ZONE_DEF.safeSpawn.x + 42, y: STARTER_ZONE_DEF.safeSpawn.y },
        }),
      ],
    })
    const { playerSlice, worldSlice, combatSlice } = makeSlices()
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    runtime.setM2Context({ progression, equipment, equippedCombatKitId: VO_MON_BASIC_KIT_ID, sectRegistry })
    runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1000)

    // Step at 0.02s ticks until boss emits windup telegraph (entered 0.55s windup), then land punch inside windup.
    let windupTimeMs = 1000
    let sawTelegraph = false
    for (let t = 1; t <= 60; t += 1) {
      windupTimeMs += 20
      runtime.tick(0.02, playerSlice, worldSlice, combatSlice, windupTimeMs)
      const snapTick = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: t, elapsedSimSeconds: t * 0.02 }, windupTimeMs, true)
      if (snapTick.vfxEvents.some((ev) => ev.kind === 'telegraph')) {
        sawTelegraph = true
        break
      }
    }
    expect(sawTelegraph).toBe(true)
    const boss = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 61, elapsedSimSeconds: 1.0 }, windupTimeMs, false).enemies[0]!
    expect(boss.tier).toBe('boss')
    expect(boss.pose).toBe('attack')

    runtime.dispatchCommand({ kind: 'select_target', actorId: boss.id }, playerSlice, worldSlice, combatSlice, windupTimeMs + 5)
    runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, playerSlice, worldSlice, combatSlice, windupTimeMs + 10)
    for (let k = 1; k <= 4; k += 1) runtime.tick(0.1, playerSlice, worldSlice, combatSlice, windupTimeMs + 10 + k * 100)
    const midWindup = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 65, elapsedSimSeconds: 1.4 }, windupTimeMs + 410, false).enemies[0]!
    expect(midWindup.isBroken).toBe(false)
    expect(midWindup.activeHurtClip).toBeUndefined()
  })
})
