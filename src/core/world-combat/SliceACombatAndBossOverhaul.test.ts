// Comprehensive regression & edge-case tests for Slice A:
// Core combat bugfixes, 13 bespoke 1-of-1 boss skill kits, dodge telegraphs, aim lock,
// hollow expanding rings, dungeons, Sect Exit formations, NPC Spar, snapshots, and locale parity.

import { describe, expect, it, vi } from 'vitest'
import viLocale from '../../locales/vi.json'
import enLocale from '../../locales/en.json'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { CombatHitPipeline, type CombatPipelineEventMap } from '../combat/CombatHitPipeline'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { buildFallbackPlayerAssembledStats, resolveWuxiaAuxBonusHit } from '../combat/assembledCombatAdapter'
import { resolveWuxiaDamageHit } from '../combat/WuxiaDamagePipeline'
import { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import { elementToPianxiang } from '../combat/weaponKeyBridge'
import type { CombatSkillDef, ElementOrPhysical } from '../contracts/combat'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { DUNGEON_ARENA_BLUEPRINTS, DungeonArenaRuntime } from '../dungeon/DungeonArenaRuntime'
import { EventBus } from '../foundation/eventBus'
import { buildDungeonArenaDynamicSpecs, buildNpcSparDynamicSpec, buildSectExitDynamicSpecs } from '../orchestration/SessionActivityBridgeHelpers'
import { SectExitTrialRuntime } from '../sect/SectExitTrialRuntime'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import {
  BOSS_SKILL_KITS_BY_ID,
  CANONICAL_13_BOSS_TEMPLATE_IDS,
  resolveSkillKitV34,
} from './BossSkillKitsV34'
import {
  BOSS_PHASE2_SHOCKWAVE_RADIUS_PX,
  BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC,
  createEnemyCombatAiState,
  resolveDefaultJx1AurasForTier,
} from './EnemySkillAndPhaseAi'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { WorldCombatActivityBridge } from './WorldCombatActivityBridge'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { stepWorldEnemyAiWithHooks } from './WorldCombatEnemyHooksHelper'
import { WorldCombatHitResolver } from './WorldCombatHitResolver'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { WorldCombatSettlement } from './WorldCombatSettlement'
import { buildDetachedWorldCombatSnapshot } from './WorldCombatSnapshot'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { WorldMartialSkillEffectsV34 } from './WorldMartialSkillEffectsV34'
import { WorldProjectileSystem } from './WorldProjectileSystem'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { mapElementToPianxiangV34 } from './WorldXinfaPassiveHelper'

function makePlayerSlice(): PlayerSlice {
  return {
    name: 'TestHero',
    originId: 'giang_ho_lang_tu',
    appearanceId: 'm_01',
    realmId: 'postnatal',
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 30, dexterity: 25, intelligence: 25, attunement: 25, vitality: 30 },
    combatExp: 0,
    unspentStatPoints: 0,
    isCultivatingChuThien: false,
    cultivationTicksTotal: 0,
    lastCultivationTickMs: 0,
    silver: 0,
    comprehension: 10,
    fortune: 10,
    unlockedAchievements: [],
    discoveredZones: ['du_tien_dao'],
    claimedFirstDiscoveryZones: [],
    discoveredRelays: [],
    activeTitleId: null,
    equippedWeaponKey: 'sword',
  } as unknown as PlayerSlice
}

function makeWorldSlice(): WorldSlice {
  return {
    currentZoneId: 'rung_truc_tieu_lam',
    playerPosition: { x: 1000, y: 1000 },
    respawnZoneId: 'du_tien_dao',
    respawnPosition: { x: 800, y: 800 },
    defeatedSpawnTimers: {},
    unlockedRelays: [],
  } as unknown as WorldSlice
}

function makePlayerActor(x = 1000, y = 1000, hp = 2000): PlayerActorState {
  const entity = createInitialCombatEntity({
    id: 'player',
    templateId: 'vo_mon_nam',
    name: 'Hero',
    type: 'player',
    baseStats: { strength: 35, dexterity: 30, intelligence: 30, attunement: 30, vitality: 35 },
    zoneTierIndex: 0,
    realmIndex: 0,
  })
  entity.maxHp = hp
  entity.currentHp = hp
  entity.maxMp = 500
  entity.currentMp = 500
  return {
    id: 'player',
    kind: 'player_actor',
    position: { x, y },
    bodyRadiusPx: 14,
    facing: 'east',
    aimAngleRad: 0,
    actorState: 'idle',
    combatEntity: entity,
    moveDirX: 0,
    moveDirY: 0,
    autoWalkTarget: null,
    isMoving: false,
    isResting: false,
    currentMoveSpeedPxPerSec: 0,
    attackPoseRemainingSec: 0,
    attackCommitRemainingSec: 0,
    uninterruptibleAnimRemainingSec: 0,
    combatStanceRemainingSec: 0,
    activeAnimClip: null,
    activeAnimSeq: 0,
    activeAnimStartOffsetSec: 0,
    hurtFlashRemainingMs: 0,
    iFrameRemainingSec: 0,
    activeChannel: null,
    activeMobileLoop: null,
    pendingReturnToOrigin: null,
    cooldownBySlot: new Map(),
    chargesBySlot: new Map(),
    slotCooldowns: { auto: 0, special: 0, agile: 0, ultimate: 0 },
    slotCharges: { auto: 1, special: 1, agile: 2, ultimate: 1 },
    slotMaxCharges: { auto: 1, special: 1, agile: 2, ultimate: 1 },
    slotChargeTimers: { auto: 0, special: 0, agile: 0, ultimate: 0 },
    battleStamina: 100,
    maxBattleStamina: 100,
    battleStaminaRegenPerSec: 12,
    autoAttackStaminaCost: 0,
    lastCombatTimestampMs: 0,
  } as unknown as PlayerActorState
}

function makeEnemyActor(opts: {
  readonly id: string
  readonly templateId?: string
  readonly tier?: 'normal' | 'elite' | 'boss'
  readonly element?: ElementOrPhysical
  readonly x?: number
  readonly y?: number
  readonly hp?: number
  readonly dynamicTag?: string
  readonly delegateDamageToActivityBridge?: boolean
  readonly nonLethalMinHp?: number
  readonly skillKitId?: string
  readonly phase2TelegraphKey?: string
  readonly formationSyncGroupId?: string
  readonly jx1Auras?: readonly ('thiet_huyet' | 'cuong_bao' | 'tat_phong' | 'phan_chan' | 'doc_vu' | 'ho_khang')[]
  readonly attackRangePx?: number
}): WorldEnemyActor {
  const tier = opts.tier ?? 'normal'
  const templateId = opts.templateId ?? 'son_tac_bc003'
  const element = opts.element ?? 'metal'
  const x = opts.x ?? 1080
  const y = opts.y ?? 1000
  const entity = createInitialCombatEntity({
    id: opts.id,
    templateId,
    name: templateId,
    type: 'enemy',
    baseStats: { strength: 22, dexterity: 18, intelligence: 18, attunement: 18, vitality: 24 },
    zoneTierIndex: 0,
    realmIndex: 0,
    realmId: 'postnatal',
    tier,
    element,
    jx1Auras: opts.jx1Auras,
    isBoss: tier === 'boss',
    isElite: tier === 'elite',
  })
  if (opts.hp !== undefined) {
    entity.maxHp = opts.hp
    entity.currentHp = opts.hp
  }
  const aiState = createEnemyCombatAiState({
    tier,
    templateId,
    attackStyle: 'melee',
    jx1Auras: opts.jx1Auras,
    skillKitId: opts.skillKitId,
    element,
  })
  return {
    id: opts.id,
    kind: 'enemy_actor',
    spawnSpec: {
      spawnId: `sp_${opts.id}`,
      zoneId: 'rung_truc_tieu_lam',
      templateId,
      spritePackId: templateId,
      nameKey: `enemies.${templateId}`,
      tier,
      realmId: 'postnatal',
      zoneTierIndex: 0,
      element,
      behaviorType: tier === 'boss' ? 'boss' : 'aggressive',
      position: { x, y },
      count: 1,
      spawnRadiusPx: 0,
      aggroRadiusPx: 600,
      attackRangePx: opts.attackRangePx ?? 90,
      leashRadiusPx: 1400,
      respawnMs: 5000,
      isImmortalDummy: false,
    },
    weaponQualification: 'sword',
    attackStyle: 'melee',
    jx1Auras: aiState.jx1Auras,
    homePosition: { x, y },
    position: { x, y },
    patrolWaypoints: [],
    displayName: `enemies.${templateId}`,
    bodyRadiusPx: tier === 'boss' ? 20 : 16,
    facing: 'west',
    aimAngleRad: Math.PI,
    actorState: 'chase',
    combatEntity: entity,
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.4,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    breakGauge: tier === 'boss' ? 160 : 100,
    maxBreakGauge: tier === 'boss' ? 160 : 100,
    breakRegenDelayRemainingSec: 0,
    brokenRemainingSec: 0,
    aiState,
    activeTelegraphKind: null,
    activeSkillId: null,
    ...(opts.skillKitId ? { skillKitId: opts.skillKitId } : {}),
    ...(opts.phase2TelegraphKey ? { phase2TelegraphKey: opts.phase2TelegraphKey } : {}),
    ...(opts.formationSyncGroupId ? { formationSyncGroupId: opts.formationSyncGroupId } : {}),
    ...(opts.dynamicTag ? { dynamicTag: opts.dynamicTag } : {}),
    ...(opts.delegateDamageToActivityBridge ? { delegateDamageToActivityBridge: true } : {}),
    ...(opts.nonLethalMinHp !== undefined ? { nonLethalMinHp: opts.nonLethalMinHp } : {}),
  }
}

function collectLeafKeys(obj: unknown, prefix = '', out: string[] = []): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    if (prefix) out.push(prefix)
    return out
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    collectLeafKeys(v, prefix ? `${prefix}.${k}` : k, out)
  }
  return out
}

function getNestedValue(obj: unknown, path: string): unknown {
  let cur: unknown = obj
  for (const part of path.split('.')) {
    if (!cur || typeof cur !== 'object') return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

describe('Slice A: Core Combat, 13 Bespoke Boss Kits, Formations & Locale Overhaul', () => {
  it('routes delegated v3.4 AoE splashes through activityBridge and protects nonLethalMinHp', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    const hitPipeline = new CombatHitPipeline(bus)
    const settlement = new WorldCombatSettlement(hitPipeline.vitals)
    const timedStatuses = new WorldTimedStatusSystem()
    const v34Effects = new WorldMartialSkillEffectsV34()
    const activityBridge = new WorldCombatActivityBridge()
    const delegatedCalls: Array<{ id: string; dmg: number }> = []
    activityBridge.setCallbacks({
      onDynamicActorDamaged: ({ target, hpDamage }) => {
        delegatedCalls.push({ id: target.id, dmg: hpDamage })
        const applied = hitPipeline.vitals.applyDirectDamage(target.combatEntity, hpDamage, 'damage', 'player', target.nonLethalMinHp ?? 0)
        return { appliedHpDamage: applied, targetKilled: !target.combatEntity.alive }
      },
    })
    let seq = 0
    const resolver = new WorldCombatHitResolver({
      hitPipeline, settlement, timedStatuses, v34Effects, activityBridge,
      getEnemyTemplate: () => undefined, nextSeq: () => ++seq,
      pushVfx: () => {}, pushAudio: () => {}, pushTelemetry: () => {},
      random: () => 0.1,
    })

    const player = makePlayerActor(1000, 1000)
    const primary = makeEnemyActor({ id: 'd_1', x: 1050, y: 1000, hp: 5000, dynamicTag: 'dungeon_arena', delegateDamageToActivityBridge: true })
    const secondary = makeEnemyActor({ id: 'd_2', x: 1085, y: 1000, hp: 5000, dynamicTag: 'dungeon_arena', delegateDamageToActivityBridge: true })
    const sparAlly = makeEnemyActor({ id: 'spar_1', x: 1065, y: 1010, hp: 5, dynamicTag: 'npc_spar', nonLethalMinHp: 1 })
    const allEnemies = [primary, secondary, sparAlly]

    const huyenAmSpec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_huyen_am_tieu_phap')!
    const skill: CombatSkillDef = {
      skillId: 'skill_gh_huyen_am_tieu_phap', slotId: 'auto', nameKey: 'test', descriptionKey: 'test',
      element: 'water', damageType: 'elemental', damageComponents: [{ kind: 'element', element: 'water', ratio: 1 }],
      powerMultiplier: 1.5, mpCost: 0, cooldownSec: 0, engageRangePx: 140, canTriggerReactions: false,
      comboExecutionMode: 'per_cast_cycle', stages: [...huyenAmSpec.stages],
    }

    const landed = resolver.resolvePlayerHitOnTarget({
      player, target: primary, allEnemies, skill, stage: huyenAmSpec.stages[0],
      hitGroupId: 'hg_1', castGroupId: 'cg_1', playerSlice: makePlayerSlice(), worldSlice: makeWorldSlice(), nowMs: 1000,
    })

    expect(landed).toBe(true)
    expect(delegatedCalls.some((c) => c.id === 'd_1' && c.dmg > 0)).toBe(true)
    expect(delegatedCalls.some((c) => c.id === 'd_2' && c.dmg > 0)).toBe(true)
    expect(secondary.combatEntity.currentHp).toBeLessThan(5000)
    expect(sparAlly.combatEntity.currentHp).toBe(1)
    expect(sparAlly.combatEntity.alive).toBe(true)
  })

  it('fixes wood <-> earth Nature/Poison mapping across bridges, skill specs, aux hits, and ground hazards', () => {
    expect(elementToPianxiang('wood')).toBe('du')
    expect(elementToPianxiang('earth')).toBe('rou')
    expect(mapElementToPianxiangV34('wood')).toBe('du')
    expect(mapElementToPianxiangV34('earth')).toBe('rou')

    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('vd_bat_quai_du_than_chuong')?.elementOverride).toBe('fire')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_thai_cuc_kiem')?.elementOverride).toBe('earth')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_thai_cuc_quyen')?.elementOverride).toBe('earth')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('vo_dang_mien_chuong')?.elementOverride).toBe('earth')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_kim_nhan_cong')?.elementOverride).toBe('earth')
    expect(V34_MARTIAL_SKILL_SPECS_BY_ID.get('skill_gh_kim_nhan_cong')?.combatDamageType).toBe('physical')

    const allCatalogSkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()]
    const duSkills = allCatalogSkills.filter((s) => s.pianxiangType === 'du')
    const rouSkills = allCatalogSkills.filter((s) => s.pianxiangType === 'rou')
    expect(duSkills.length).toBeGreaterThan(0)
    expect(rouSkills.length).toBeGreaterThan(0)
    for (const s of duSkills) {
      if (s.combatSkillDef && s.combatSkillDef.element !== 'physical') expect(s.combatSkillDef.element).toBe('wood')
    }

    const vitals = new EntityVitalsSystem()
    const attackerStats = buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: DEFAULT_FIVE_BASE_STATS })
    const attackerEntity = makePlayerActor().combatEntity
    const enemyDu = makeEnemyActor({ id: 'e_du', element: 'wood', hp: 3000 })
    const duAttacker = {
      ...attackerStats,
      mainPianxiang: 'du' as const,
      pianxiang: { ...attackerStats.pianxiang, du: 180, rou: 0 },
    }
    const duOut = resolveWuxiaAuxBonusHit({
      attacker: duAttacker,
      attackerEntity, targetEntity: enemyDu.combatEntity, targetElement: 'wood',
      hitGroupId: 'hg_du', element: 'earth', pianxiangOverride: 'du', skipVitalsApply: true,
      skillId: 'test_du', powerMultiplier: 1.0, minTargetHp: 0, vitals,
    })
    const rouOut = resolveWuxiaAuxBonusHit({
      attacker: duAttacker,
      attackerEntity, targetEntity: enemyDu.combatEntity, targetElement: 'wood',
      hitGroupId: 'hg_rou', element: 'earth', pianxiangOverride: 'rou', skipVitalsApply: true,
      skillId: 'test_rou', powerMultiplier: 1.0, minTargetHp: 0, vitals,
    })
    expect(duOut.finalDamage).toBeGreaterThan(rouOut.finalDamage)

    // Ground hazards: fire zone hits even if isPoisonImmune=true; wood/venom zone is blocked by isPoisonImmune
    const bridge = new WorldCombatActivityBridge()
    const player = makePlayerActor(1000, 1000, 1000)
    const timedStatuses = new WorldTimedStatusSystem()
    const vfx: SkillVfxEvent[] = []
    let seq = 0
    bridge.registerHostileGroundZone({
      enemyId: 'b_wood', templateId: 'boss_gold_wood', skillId: 'gw_van_xa_doc_vuc',
      origin: { x: 1000, y: 1000 }, radiusPx: 120, durationSec: 3, tickIntervalSec: 0.5, tickRawDamage: 80, element: 'wood',
    })
    bridge.registerHostileGroundZone({
      enemyId: 'b_fire', templateId: 'boss_gold_fire', skillId: 'gf_liet_hoa_phan_thien',
      origin: { x: 1000, y: 1000 }, radiusPx: 120, durationSec: 3, tickIntervalSec: 0.5, tickRawDamage: 80, element: 'fire',
    })
    const xinfaRuntime = new XinfaPassiveRuntimeV34()
    bridge.tickHostileGroundZones({
      dtSeconds: 0.55, player, worldSlice: makeWorldSlice(), vitals, timedStatuses,
      xinfaRuntime, activePassiveIds: [], isPoisonImmune: true,
      nextSeq: () => ++seq, pushVfx: (ev) => vfx.push(ev), nowMs: 2000,
    })
    // Poison/wood hazard was ignored (immune), fire hazard now passes P3 hazard mitigation (drMult * neiDefMult),
    // and ZERO duplicate enemy_poison_zone VFX burst
    expect(player.combatEntity.currentHp).toBe(925)
    expect(vfx.some((e) => e.burstKind === 'enemy_poison_zone')).toBe(false)
  })

  it('enforces per-cast dedup, 8s refreshable decay, clearTarget, and snapshot visuals on v3.4 target stacks', () => {
    const v34 = new WorldMartialSkillEffectsV34()
    const vitals = new EntityVitalsSystem()
    const projectiles = new WorldProjectileSystem()
    const player = makePlayerActor(1000, 1000)
    const target = makeEnemyActor({ id: 'boss_1', tier: 'boss', hp: 10000 })
    const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get('tl_tam_gioi_quy_thien')!
    const skill: CombatSkillDef = {
      skillId: 'tl_tam_gioi_quy_thien', slotId: 'auto', nameKey: 'test', descriptionKey: 'test',
      element: 'fire', damageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1.2, mpCost: 0, cooldownSec: 0, engageRangePx: 120, canTriggerReactions: false,
      comboExecutionMode: 'per_cast_cycle', stages: [...spec.stages],
    }
    const vfx: SkillVfxEvent[] = []
    let seq = 0
    const hitInput = (castGroupId: string) => ({
      skill, skillLevel: 1, castGroupId, player, target, allEnemies: [target], isCrit: false, aimAngleRad: 0,
      vitals, minTargetHp: 0, nextSeq: () => ++seq, pushVfx: (ev: SkillVfxEvent) => vfx.push(ev), onExtraEnemyDamaged: () => {},
    })

    // 1 cast with primary melee + 3 secondary projectiles -> STILL max 1 stack (no insta-detonation)
    v34.onPlayerHitLanded(hitInput('cg_1'))
    v34.onPlayerHitLanded(hitInput(`cg_1_${spec.stages[0]!.stageId}_sec_proj`))
    v34.onPlayerHitLanded(hitInput(`cg_1_${spec.stages[0]!.stageId}_sec_proj`))
    expect(v34.getTargetStackCount(target.id, 'tam_gioi_tinh_viem')).toBe(1)

    // Visuals exposed with ~8s remaining
    const visuals1 = v34.getTargetStackDebuffVisuals(target.id)
    expect(visuals1).toHaveLength(1)
    expect(visuals1[0]).toMatchObject({ debuffId: 'tam_gioi_tinh_viem', visualKind: 'v34_target_stack', stacks: 1, maxStacks: 3 })
    expect(visuals1[0]!.remainingSec).toBeCloseTo(8, 1)

    // Advance 5s -> stack drops to 3s; 2nd cast refreshes back to 8s and reaches 2 stacks
    v34.step({ dtSeconds: 5.0, player, projectiles, vitals, nextSeq: () => ++seq, pushVfx: () => {} })
    expect(v34.getTargetStackVisuals(target.id)[0]!.remainingSec).toBeCloseTo(3, 1)
    v34.onPlayerHitLanded(hitInput('cg_2'))
    expect(v34.getTargetStackCount(target.id, 'tam_gioi_tinh_viem')).toBe(2)
    expect(v34.getTargetStackVisuals(target.id)[0]!.remainingSec).toBeCloseTo(8, 1)

    // Advance 8.1s without hitting -> stacks decay cleanly to 0
    v34.step({ dtSeconds: 8.1, player, projectiles, vitals, nextSeq: () => ++seq, pushVfx: () => {} })
    expect(v34.getTargetStackCount(target.id, 'tam_gioi_tinh_viem')).toBe(0)
    expect(v34.getTargetStackVisuals(target.id)).toHaveLength(0)

    // clearTarget wipes active stacks immediately
    v34.onPlayerHitLanded(hitInput('cg_3'))
    expect(v34.getTargetStackCount(target.id, 'tam_gioi_tinh_viem')).toBe(1)
    v34.clearTarget(target.id)
    expect(v34.getTargetStackCount(target.id, 'tam_gioi_tinh_viem')).toBe(0)
  })

  it('validates all 13 bespoke 1-of-1 boss skill kits, baked anim clips, hollow ring specs, normal mobs, and locales', () => {
    expect(CANONICAL_13_BOSS_TEMPLATE_IDS).toHaveLength(13)
    const seenKitIds = new Set<string>()
    const seenSkillIds = new Set<string>()
    const allowedBakedClipBosses = new Set([
      'boss_gold_wood', 'boss_huyet_cot_ma_quan', 'boss_tam_ma_tong_su', 'boss_tu_bao_trang_chu', 'boss_vo_lam_loi_chu',
    ])

    for (const templateId of CANONICAL_13_BOSS_TEMPLATE_IDS) {
      expect(WAVE1_ENEMY_TEMPLATES[templateId], `template ${templateId} missing in wave1Mobs.ts`).toBeDefined()
      const resolved = resolveSkillKitV34({ tier: 'boss', templateId, attackStyle: 'melee' })
      expect(seenKitIds.has(resolved.skillKitId), `duplicate kit ${resolved.skillKitId}`).toBe(false)
      seenKitIds.add(resolved.skillKitId)

      const p1 = resolved.skills.filter((s) => s.phaseMin === 1)
      const p2 = resolved.skills.filter((s) => s.phaseMin === 2)
      expect(p1.length).toBeGreaterThanOrEqual(2)
      expect(p2.length).toBeGreaterThanOrEqual(2)

      for (const sk of resolved.skills) {
        expect(seenSkillIds.has(sk.skillId), `duplicate skill ${sk.skillId} across 13 bosses`).toBe(false)
        seenSkillIds.add(sk.skillId)
        expect(['amber_directional', 'crimson_heavy']).toContain(sk.telegraphKind)
        if (sk.shape === 'expanding_ring') {
          expect((sk.innerRadiusPx ?? 0)).toBeGreaterThan(0)
          expect(sk.innerRadiusPx!).toBeLessThan(sk.radiusPx)
        }
        if (sk.animClip === 'attack_2' || sk.animClip === 'attack_3') {
          expect(allowedBakedClipBosses.has(templateId), `${templateId} uses ${sk.animClip} without baked clip`).toBe(true)
        }
      }
    }

    // Every skill in BOSS_SKILL_KITS_BY_ID must have localized vi.json & en.json entries
    for (const skills of Object.values(BOSS_SKILL_KITS_BY_ID)) {
      for (const sk of skills) {
        expect(typeof getNestedValue(viLocale, sk.nameKey), `vi missing ${sk.nameKey}`).toBe('string')
        expect(typeof getNestedValue(enLocale, sk.nameKey), `en missing ${sk.nameKey}`).toBe('string')
      }
    }

    // Normal mobs strictly have 0 skills and 0 auras
    expect(resolveSkillKitV34({ tier: 'normal', templateId: 'son_tac_bc003', attackStyle: 'melee' }).skills).toEqual([])
    expect(resolveDefaultJx1AurasForTier('normal', 'son_tac_bc003')).toEqual([])
  })

  it('locks boss directional aim at windup start so sidestepping dodges cones/thrusts, and respects hollow expanding_ring safe center', () => {
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    const vitals = new EntityVitalsSystem()
    const projectiles = new WorldProjectileSystem()
    const timedStatuses = new WorldTimedStatusSystem()
    const player = makePlayerActor(1100, 1000, 2000) // East of boss
    const boss = makeEnemyActor({ id: 'b_aim', templateId: 'boss_gold_metal', tier: 'boss', element: 'metal', x: 1000, y: 1000, hp: 5000 })
    // Put all other skills on cooldown except cleave so cleave triggers immediately at t=0
    boss.aiState!.skillCooldowns['gm_kim_mao_cuong_tram'] = 0
    boss.aiState!.skillCooldowns['gm_su_tu_hong_chan'] = 99
    let strikeCount = 0

    const stepHooks = (dt: number, nowMs: number) =>
      stepWorldEnemyAiWithHooks({
        dtSeconds: dt, nowMs, zone: null, player, enemies: [boss], collisionWorld, projectiles, timedStatuses, vitals,
        playerSlice: makePlayerSlice(), worldSlice: makeWorldSlice(), nextSeq: () => 1, pushVfx: () => {}, pushAudio: () => {},
        onClearEnemyCombatState: () => {},
        onResolveEnemyStrike: () => { strikeCount += 1 },
      })

    // Tick 1: boss starts windup locked East (0 rad)
    stepHooks(0.05, 100)
    expect(boss.actorState).toBe('windup')
    expect(boss.aiState?.aimLocked).toBe(true)
    expect(boss.aimAngleRad).toBeCloseTo(0, 2)

    // Player sidesteps directly North (outside the East cleave cone, still within range)
    player.position.x = 1000
    player.position.y = 910
    for (let i = 0; i < 20; i += 1) stepHooks(0.05, 150 + i * 50)
    // Aim stayed locked East, so sidestepping North dodged the strike!
    expect(strikeCount).toBe(0)

    // Now test hollow expanding_ring: innerRadiusPx=75, radiusPx=215 (gm_kim_cang_hoanh_thien_tram in Phase 2)
    const ringBoss = makeEnemyActor({ id: 'b_ring', templateId: 'boss_gold_metal', tier: 'boss', element: 'metal', x: 1000, y: 1000, hp: 5000 })
    ringBoss.aiState!.bossPhase = 2
    ringBoss.aiState!.enragedActive = true
    ringBoss.aiState!.skillCooldowns = { gm_kim_mao_cuong_tram: 99, gm_su_tu_hong_chan: 99, gm_kim_dao_lien_hoan: 99, gm_kim_cang_hoanh_thien_tram: 0 }
    let ringHits = 0
    const runRingAt = (px: number, py: number): number => {
      ringHits = 0
      ringBoss.actorState = 'chase'
      ringBoss.basicCooldownRemainingSec = 0
      ringBoss.aiState!.activeSkill = null
      ringBoss.aiState!.skillCooldowns['gm_kim_cang_hoanh_thien_tram'] = 0
      player.position.x = px
      player.position.y = py
      for (let i = 0; i < 30; i += 1) {
        stepWorldEnemyAiWithHooks({
          dtSeconds: 0.05, nowMs: 1000 + i * 50, zone: null, player, enemies: [ringBoss], collisionWorld, projectiles, timedStatuses, vitals,
          playerSlice: makePlayerSlice(), worldSlice: makeWorldSlice(), nextSeq: () => 1, pushVfx: () => {}, pushAudio: () => {},
          onClearEnemyCombatState: () => {},
          onResolveEnemyStrike: (ev) => { if (ev.sourceSkillIdOverride === 'gm_kim_cang_hoanh_thien_tram') ringHits += 1 },
        })
      }
      return ringHits
    }
    expect(runRingAt(1020, 1000)).toBe(0) // dist 20px < innerSafePx -> SAFE inside hollow center
    expect(runRingAt(1140, 1000)).toBe(1) // dist 140px in [75..215] -> HIT in ring band
    expect(runRingAt(1260, 1000)).toBe(0) // dist 260px > outer radius -> SAFE outside ring
  })

  it('telegraphs Boss Phase 2 shockwave for 0.85s at 150px before detonating and exposes full snapshot fields', () => {
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    const vitals = new EntityVitalsSystem()
    const projectiles = new WorldProjectileSystem()
    const timedStatuses = new WorldTimedStatusSystem()
    const player = makePlayerActor(1100, 1000, 2000)
    const boss = makeEnemyActor({
      id: 'b_p2', templateId: 'boss_vo_lam_loi_chu', tier: 'boss', element: 'earth', x: 1000, y: 1000, hp: 4000,
      phase2TelegraphKey: 'dungeonArena.phase2.grandmaster_aura', jx1Auras: ['tat_phong', 'cuong_bao'],
    })
    boss.combatEntity.currentHp = 1200 // < 50% HP triggers Phase 2 AND <= 35% triggers cuong_bao enrage
    boss.basicCooldownRemainingSec = 5
    const vfx: SkillVfxEvent[] = []
    let seq = 0

    const step = (dt: number, nowMs: number) =>
      stepWorldEnemyAiWithHooks({
        dtSeconds: dt, nowMs, zone: null, player, enemies: [boss], collisionWorld, projectiles, timedStatuses, vitals,
        playerSlice: makePlayerSlice(), worldSlice: makeWorldSlice(), nextSeq: () => ++seq, pushVfx: (e) => vfx.push(e), pushAudio: () => {},
        onClearEnemyCombatState: () => {}, onResolveEnemyStrike: () => {},
      })

    step(0.05, 100)
    // Zero instant damage at transition; emits crimson_heavy telegraph at 150px & localized banner key
    expect(player.combatEntity.currentHp).toBe(2000)
    const p2Tele = vfx.find((e) => e.kind === 'telegraph' && e.burstKind === 'enemy_telegraph_crimson')
    expect(p2Tele?.radiusPx).toBe(BOSS_PHASE2_SHOCKWAVE_RADIUS_PX)
    expect(p2Tele?.telegraphDurationMs).toBe(Math.round(BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC * 1000))
    expect(vfx.some((e) => e.labelText === 'dungeonArena.phase2.grandmaster_aura')).toBe(true)

    // Snapshot exposes all Slice B boss/telegraph metadata
    const dummySkill: CombatSkillDef = {
      skillId: 'dummy', slotId: 'auto', nameKey: 'dummy', descriptionKey: 'dummy',
      element: 'physical', damageType: 'physical', damageComponents: [{ kind: 'physical', ratio: 1 }],
      powerMultiplier: 1, mpCost: 0, cooldownSec: 0, engageRangePx: 90, canTriggerReactions: false,
      comboExecutionMode: 'per_cast_cycle', stages: [],
    }
    const snap = buildDetachedWorldCombatSnapshot({
      zone: { id: 'rung_truc_tieu_lam', pxPerMeter: 46 } as unknown as Parameters<typeof buildDetachedWorldCombatSnapshot>[0]['zone'],
      player, enemies: [boss], selectedTargetId: boss.id, activeGroundZones: [], activeProjectiles: [],
      playerSlice: makePlayerSlice(), worldSlice: makeWorldSlice(),
      combatSlice: { autoCombatEnabled: false, equippedCombatKitId: 'kit_default' } as unknown as Parameters<typeof buildDetachedWorldCombatSnapshot>[0]['combatSlice'],
      skillsBySlot: {
        auto: dummySkill,
        special: { ...dummySkill, slotId: 'special' },
        agile: { ...dummySkill, slotId: 'agile' },
        ultimate: { ...dummySkill, slotId: 'ultimate' },
      },
      getSeals: () => [],
      getDebuffs: () => [],
      tickerSnap: { tickCount: 1, elapsedSimSeconds: 0.05 },
      eventSeq: 1,
      lockedSlots: new Set(), vfxEvents: vfx, audioEvents: [], nowMs: 100,
    })
    const enemySnap = snap.enemies[0]!
    expect(enemySnap.nameKey).toBe('enemies.boss_vo_lam_loi_chu')
    expect(enemySnap.bossPhase).toBe(2)
    expect(enemySnap.enragedActive).toBe(true)
    expect(enemySnap.jx1Auras).toEqual(['tat_phong', 'cuong_bao'])
    expect(enemySnap.activeTelegraphKind).toBe('crimson_heavy')
    expect(enemySnap.activeSkillId).toBe('boss_phase2_shockwave')
    expect(enemySnap.telegraphShape).toBe('circle_aoe')
    expect(enemySnap.telegraphDurationMs).toBe(Math.round(BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC * 1000))

    // Detonates after 0.85s and hits player inside 150px
    for (let i = 0; i < 18; i += 1) step(0.05, 150 + i * 50)
    expect(player.combatEntity.currentHp).toBeLessThan(2000)
  })

  it('wires all 7 Bi Canh dungeons with true bosses, 1-elite waves, Sect Exit mitigated reflect + sync telegraph, and NPC Spar visuals', () => {
    const bpEntries = Object.values(DUNGEON_ARENA_BLUEPRINTS)
    expect(bpEntries).toHaveLength(7)
    const seenBossTemplates = new Set<string>()
    for (const bp of bpEntries) {
      expect(bp.bossTemplateId).not.toBe('boss_tam_ma_tong_su')
      expect(seenBossTemplates.has(bp.bossTemplateId)).toBe(false)
      seenBossTemplates.add(bp.bossTemplateId)
      if (bp.dungeonId === 'dungeon_tang_kinh_cac') {
        expect(bp.wave1EliteCount).toBe(0)
        expect(bp.wave1NormalCount).toBe(2)
        expect(bp.wave2EliteCount).toBe(1)
        expect(bp.wave2NormalCount).toBe(2)
      } else {
        expect(bp.wave1EliteCount).toBe(1)
        expect(bp.wave1NormalCount).toBe(3)
        expect(bp.wave2EliteCount).toBe(1)
        expect(bp.wave2NormalCount).toBe(4)
      }
    }

    const arena = new DungeonArenaRuntime()
    const pEntity = makePlayerActor().combatEntity
    const start = arena.enterArena({
      dungeonId: 'dungeon_duoc_vuong_coc', playerEntity: pEntity, playerRealmId: 'innate', previousZoneId: 'du_tien_dao',
      dungeonSlice: {
        activeDungeonId: null, pendingOffers: [], dungeonClearCounts: {}, weeklyWorldBossDamage: 0,
        weeklyDamageUtcWeekBucket: 0, dailyAssassinContractsUsed: 0, dailyAssassinUtcDayBucket: 0,
        activeAssassinContract: null, offerSeqCounter: 0,
      },
      nowMs: 1000,
    })
    expect(start.ok).toBe(true)
    const w1Specs = buildDungeonArenaDynamicSpecs(arena, 'du_tien_dao', { x: 1000, y: 1000 })
    expect(w1Specs).toHaveLength(4)
    expect(w1Specs.filter((s) => s.tier === 'elite')).toHaveLength(1)
    expect(w1Specs.filter((s) => s.tier === 'normal')).toHaveLength(3)
    expect(w1Specs.find((s) => s.tier === 'elite')?.element).toBe('wood')

    // Clear Wave 1 -> Wave 2 (1 Elite + 4 Normals) -> Wave 3 Boss (boss_van_doc_duoc_vuong) + Phase 2 banner
    for (const u of [...arena.getActiveUnits()]) arena.applyPlayerDamageToEnemy(u.id, 999_999, 'player', 1100)
    const w2Specs = buildDungeonArenaDynamicSpecs(arena, 'du_tien_dao', { x: 1000, y: 1000 })
    expect(w2Specs).toHaveLength(5)
    expect(w2Specs.filter((s) => s.tier === 'elite')).toHaveLength(1)
    expect(w2Specs.filter((s) => s.tier === 'normal')).toHaveLength(4)
    for (const u of [...arena.getActiveUnits()]) arena.applyPlayerDamageToEnemy(u.id, 999_999, 'player', 1200)
    const bossSpecs = buildDungeonArenaDynamicSpecs(arena, 'du_tien_dao', { x: 1000, y: 1000 })
    expect(bossSpecs).toHaveLength(1)
    expect(bossSpecs[0]!.templateId).toBe('boss_van_doc_duoc_vuong')
    expect(bossSpecs[0]!.element).toBe('wood')
    expect(bossSpecs[0]!.skillKitId).toBe('kit_boss_van_doc_duoc_vuong')
    expect(bossSpecs[0]!.jx1Auras).toEqual(['doc_vu'])
    const bossUnit = arena.getActiveUnits()[0]!
    const p2Out = arena.applyPlayerDamageToEnemy(bossUnit.id, Math.round(bossUnit.entity.maxHp * 0.6), 'player', 1300)
    expect(p2Out.bossPhaseTransitioned).toBe(true)
    expect(p2Out.bossPhase2TelegraphKey).toBe('dungeonArena.phase2.miasma_surge')

    // Sect Exit Trial: mitigated reflection (ward absorb, i-frame negate, lethal guard) + 1 synchronized telegraph
    const vitals = new EntityVitalsSystem()
    const trial = new SectExitTrialRuntime(vitals)
    const hero = makePlayerActor(1000, 1000, 100)
    vitals.grantExternalWard(hero.combatEntity, 80, 'test_ward')
    expect(trial.startTrial({ formationId: 'thap_bat_dong_nhan', playerEntity: hero.combatEntity, previousZoneId: 'du_tien_dao', nowMs: 1000 }).ok).toBe(true)
    const firstId = trial.getActiveWaveUnits()[0]!.id
    // Check full 6-member formation specs before damaging any unit
    const sectSpecs = buildSectExitDynamicSpecs(trial, 'sect_tung_son_thieu_lam', { x: 1000, y: 1000 })
    expect(sectSpecs).toHaveLength(6)
    expect(sectSpecs.every((s) => (s.jx1Auras?.length ?? 0) === 0)).toBe(true)
    expect(sectSpecs.every((s) => s.formationSyncGroupId === 'thap_bat_dong_nhan')).toBe(true)

    // Reflect absorbed by Ward (60% maxHp cap -> 60 ward; 25% of 200 = 50 -> 10 ward left, 0 HP damage)
    const hit1 = trial.applyPlayerHitToFormation(firstId, 200, 'player', 1100)
    expect(hit1.ok).toBe(true)
    expect(hit1.reflectedDamage).toBe(0)
    expect(hero.combatEntity.currentHp).toBe(100)
    expect(hero.combatEntity.externalWard?.amount).toBe(10)

    // i-frames negate reflect completely
    const hit2 = trial.applyPlayerHitToFormation(firstId, 400, 'player', 1200, { isPlayerInvulnerable: true })
    expect(hit2.reflectedDamage).toBe(0)
    expect(hero.combatEntity.externalWard?.amount).toBe(10)

    // Lethal guard rescues player from fatal reflect
    const guardSpy = vi.fn((e) => { vitals.reviveFromLethalGuard(e, 1, 'guard'); return true })
    const hit3 = trial.applyPlayerHitToFormation(firstId, 2000, 'player', 1300, { tryTriggerLethalGuard: guardSpy })
    expect(guardSpy).toHaveBeenCalledTimes(1)
    expect(hit3.status).toBe('active')
    expect(hero.combatEntity.alive).toBe(true)

    // Synchronized Formation Telegraph: 6 members share formationSyncGroupId -> at most 1 telegraphs in a 7s window
    const collisionWorld = new WorldCollisionWorld(new WorldMovementSystem())
    const formEnemies = sectSpecs.map((s) => {
      const e = makeEnemyActor({
        id: s.id, templateId: s.templateId, tier: 'elite', element: s.element,
        x: 1050, y: 1000, hp: 2000, jx1Auras: [], skillKitId: s.skillKitId, formationSyncGroupId: s.formationSyncGroupId,
      })
      e.aiState!.skillCooldowns['form_thap_bat_dong_nhan_tran'] = 0
      return e
    })
    const telegraphedEnemyIds = new Set<string>()
    for (let tick = 0; tick < 40; tick += 1) {
      tickEnemyActorsAi({
        dtSeconds: 0.05, nowMs: 10_000 + tick * 50, playerActor: makePlayerActor(1000, 1000), enemies: formEnemies, collisionWorld,
        onEnemyStrikePlayer: () => {}, onRefillDummy: () => {}, onEmitWindupTelegraph: () => {},
        onEmitSkillTelegraph: (ev) => { telegraphedEnemyIds.add(ev.enemyId) },
      })
    }
    expect(telegraphedEnemyIds.size).toBe(1)

    // 1-HP NPC Spar uses NPC's actual spritePackId & 0 random auras
    const sparSpec = buildNpcSparDynamicSpec({
      sparRequest: { kind: 'request_npc_spar', npcId: 'npc_thieu_lam_huyen_tu', opponentId: 'spar_huyen_tu', stopAtHp: 1, recommendedRealm: 'postnatal' },
      profile: {
        npcId: 'npc_thieu_lam_huyen_tu', nameKey: 'npc.huyenTu', titleKey: 'npc.title', realmId: 'postnatal',
        entryNodeId: 'root', dialogueNodes: [], impartOffers: [], serviceKind: null, sparConfig: null,
        giftPreferences: { enabled: false, favoriteCategories: [], likedCategories: [], reactions: { favoriteKey: '', likedKey: '', neutralKey: '' } },
      },
      zoneId: 'sect_tung_son_thieu_lam', anchorPos: { x: 1000, y: 1000 },
    })
    expect(sparSpec.spritePackId).toBe('npc_thieu_lam_phuong_truong_bb022')
    expect(sparSpec.jx1Auras).toEqual([])
    expect(sparSpec.skillKitId).toBe('kit_npc_spar_duelist')
    expect(sparSpec.nonLethalMinHp).toBe(1)
  })

  it('wires passive counterRate reflection in WuxiaDamagePipeline and maintains exact vi/en locale parity without dead [Q] leaves', () => {
    const base = buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: DEFAULT_FIVE_BASE_STATS })
    const res = resolveWuxiaDamageHit({
      attacker: base,
      defender: { ...base, counterRate: 0.25 },
      skill: { skillId: 'test', damageType: 'external', pianxiang: 'gang', baseValue: 10_000, addValue: 0 },
      rolls: { hit01: 0.05, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.99 },
    })
    expect(res.outcome).toBe('hit')
    expect(res.reflectedDamage).toBeGreaterThan(0)
    expect(res.reflectedDamage).toBe(Math.max(1, Math.round(res.finalDamage * 0.25)))

    // Cap at 50% even with excessive counterRate
    const capped = resolveWuxiaDamageHit({
      attacker: base,
      defender: { ...base, counterRate: 0.95 },
      skill: { skillId: 'test', damageType: 'external', pianxiang: 'gang', baseValue: 10_000, addValue: 0 },
      rolls: { hit01: 0.05, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.99 },
    })
    expect(capped.reflectedDamage).toBe(Math.max(1, Math.round(capped.finalDamage * 0.5)))

    // Exact 1:1 vi.json <-> en.json leaf parity, 0 pipe separators, and dead [Q] leaves removed
    const viKeys = collectLeafKeys(viLocale).sort()
    const enKeys = collectLeafKeys(enLocale).sort()
    expect(viKeys).toEqual(enKeys)
    for (const k of viKeys) {
      const vv = getNestedValue(viLocale, k)
      const ev = getNestedValue(enLocale, k)
      if (typeof vv === 'string') expect(vv.includes('|'), `pipe in vi:${k}`).toBe(false)
      if (typeof ev === 'string') expect(ev.includes('|'), `pipe in en:${k}`).toBe(false)
    }
    expect(getNestedValue(viLocale, 'worldPanel.parryControl')).toBeUndefined()
    expect(getNestedValue(enLocale, 'worldPanel.parryControl')).toBeUndefined()
    expect(getNestedValue(viLocale, 'enemyTelegraph.amberDirectional')).toBeDefined()
    expect(getNestedValue(enLocale, 'enemyTelegraph.crimsonHeavy')).toBeDefined()
  })
})
