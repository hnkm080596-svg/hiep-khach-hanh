// Unit tests for EnemySkillAndPhaseAi & WorldCombatEnemyAi integration:
// Normal melee/ranged attacks (zero telegraph spam), Elite JX1 auras + Gold/Red telegraphs,
// and 2-Phase Boss AI (<50% HP Bao Khi shockwave + Phase 2 ultimate skills + break interrupt).

import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import { EventBus } from '../foundation/eventBus'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { WorldMovementSystem } from '../world/WorldMovementSystem'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '../../data/maps/starterZoneManifest'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  BOSS_PHASE2_SHOCKWAVE_RADIUS_PX,
  BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC,
  createEnemyCombatAiState,
  resolveTelegraphThreatTier,
  type BossPhase2ShockwaveEvent,
  type BossPhaseTransitionEvent,
  type EnemyAuraPulseEvent,
  type EnemyFireProjectileEvent,
  type EnemySkillHitEvent,
  type EnemyTelegraphEmitEvent,
} from './EnemySkillAndPhaseAi'
import { tickEnemyActorsAi, type WorldEnemyActor } from './WorldCombatEnemyAi'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeCollisionWorld(): WorldCollisionWorld {
  const cw = new WorldCollisionWorld(new WorldMovementSystem())
  cw.rebuildZone(STARTER_ZONE_DEF, {})
  return cw
}

function makePlayerActor(x: number, y: number) {
  return {
    id: 'player',
    kind: 'player' as const,
    position: { x, y },
    facing: 'east' as const,
    aimAngleRad: 0,
    bodyRadiusPx: 16,
    actorState: 'idle' as const,
    combatEntity: createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 100 }, zoneTierIndex: 0, realmIndex: 1,
    }),
  }
}

function makeEnemyActor(input: {
  readonly id: string
  readonly tier: 'normal' | 'elite' | 'boss'
  readonly templateId: string
  readonly attackStyle: 'melee' | 'ranged'
  readonly x: number
  readonly y: number
  readonly attackRangePx: number
  readonly jx1Auras?: readonly ('phan_chan' | 'tat_phong' | 'thiet_huyet' | 'doc_vu' | 'ho_khang' | 'cuong_bao')[]
  readonly element?: 'metal' | 'wood' | 'water' | 'fire' | 'earth'
  readonly skillKitId?: string
}): WorldEnemyActor {
  const spec: WorldEnemySpawnSpec = {
    spawnId: `sp_${input.id}`,
    zoneId: STARTER_ZONE_DEF.id,
    templateId: input.templateId,
    spritePackId: 'mob_son_tac_bc003',
    nameKey: `enemies.${input.templateId}.name`,
    tier: input.tier,
    realmId: 'innate',
    zoneTierIndex: 1,
    element: input.element ?? 'metal',
    behaviorType: input.tier === 'boss' ? 'boss' : 'aggressive',
    position: { x: input.x, y: input.y },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 300,
    attackRangePx: input.attackRangePx,
    leashRadiusPx: 500,
    respawnMs: 10_000,
    isImmortalDummy: false,
  }
  const combatEntity = createInitialCombatEntity({
    id: input.id, templateId: input.templateId, name: input.templateId, type: 'enemy',
    baseStats: DEFAULT_FIVE_BASE_STATS, zoneTierIndex: 1, realmIndex: 1, realmId: 'innate',
    tier: input.tier, element: input.element ?? 'metal', jx1Auras: input.jx1Auras,
    isElite: input.tier === 'elite', isBoss: input.tier === 'boss',
  })
  return {
    id: input.id,
    kind: 'enemy_actor',
    spawnSpec: spec,
    attackStyle: input.attackStyle,
    jx1Auras: input.jx1Auras,
    homePosition: { x: input.x, y: input.y },
    position: { x: input.x, y: input.y },
    patrolWaypoints: [],
    displayName: input.templateId,
    bodyRadiusPx: 16,
    facing: 'west',
    aimAngleRad: Math.PI,
    actorState: 'chase',
    combatEntity,
    patrolWaypointIndex: 0,
    patrolWaitUntilMs: 0,
    basicCooldownRemainingSec: 0,
    windupElapsedSec: 0,
    windupDurationSec: 0.35,
    attackRecoverySec: 0,
    lastPathProgressAtMs: 0,
    lastProgressDistPx: 0,
    lastCombatTimestampMs: 0,
    hitFlashRemainingMs: 0,
    maxBreakGauge: input.tier === 'boss' ? 300 : input.tier === 'elite' ? 180 : 100,
    breakGauge: input.tier === 'boss' ? 300 : input.tier === 'elite' ? 180 : 100,
    aiState: createEnemyCombatAiState({
      tier: input.tier,
      templateId: input.templateId,
      attackStyle: input.attackStyle,
      jx1Auras: input.jx1Auras,
      skillKitId: input.skillKitId,
      element: input.element ?? 'metal',
    }),
  }
}

describe('WorldCombat: EnemySkillAndPhaseAi & WorldCombatEnemyAi', () => {
  it('fires basic hostile projectiles for normal ranged mobs with ZERO telegraph spam', () => {
    const cw = makeCollisionWorld()
    const player = makePlayerActor(1932, 1107)
    const archer = makeEnemyActor({
      id: 'archer_1', tier: 'normal', templateId: 'cung_thu_luc_lam',
      attackStyle: 'ranged', x: 2110, y: 1107, attackRangePx: 230, element: 'wood',
    })
    const projectiles: EnemyFireProjectileEvent[] = []
    let windupTelegraphs = 0
    let skillTelegraphs = 0

    for (let i = 0; i < 15; i += 1) {
      tickEnemyActorsAi({
        dtSeconds: 0.05,
        nowMs: 1000 + i * 50,
        playerActor: player,
        enemies: [archer],
        collisionWorld: cw,
        onEnemyStrikePlayer: () => {},
        onRefillDummy: () => {},
        onEmitWindupTelegraph: () => { windupTelegraphs += 1 },
        onEmitSkillTelegraph: () => { skillTelegraphs += 1 },
        onEnemyFireProjectile: (ev) => { projectiles.push(ev) },
      })
    }

    expect(archer.aiState?.skills).toHaveLength(0)
    expect(archer.aiState?.jx1Auras).toHaveLength(0)
    expect(projectiles.length).toBeGreaterThanOrEqual(1)
    expect(projectiles[0]!.parryable).toBe(false)
    expect(projectiles[0]!.element).toBe('wood')
    expect(windupTelegraphs).toBe(0)
    expect(skillTelegraphs).toBe(0)
  })

  it('runs Elite JX1 Auras (doc_vu pulse, cuong_bao enrage) plus 1 signature dodge telegraph', () => {
    const cw = makeCollisionWorld()
    const vitals = new EntityVitalsSystem(new EventBus())
    const player = makePlayerActor(1932, 1107)
    const elite = makeEnemyActor({
      id: 'elite_1', tier: 'elite', templateId: 'tinh_anh_doc_vu',
      attackStyle: 'melee', x: 1995, y: 1107, attackRangePx: 75,
      jx1Auras: ['doc_vu', 'cuong_bao'], element: 'wood',
    })

    // Drop HP below 40% via EntityVitalsSystem to verify cuong_bao enrage without direct mutation.
    const dmgToEnrage = Math.round(elite.combatEntity.maxHp * 0.65)
    vitals.applyDirectDamage(elite.combatEntity, dmgToEnrage, 'damage', 'player')

    const skillTelegraphs: EnemyTelegraphEmitEvent[] = []
    const skillHits: EnemySkillHitEvent[] = []
    const auraPulses: EnemyAuraPulseEvent[] = []

    for (let i = 0; i < 140; i += 1) {
      tickEnemyActorsAi({
        dtSeconds: 0.1,
        nowMs: 1000 + i * 100,
        playerActor: player,
        enemies: [elite],
        collisionWorld: cw,
        onEnemyStrikePlayer: () => {},
        onRefillDummy: () => {},
        onEmitWindupTelegraph: () => {},
        onEmitSkillTelegraph: (ev) => { skillTelegraphs.push(ev) },
        onEnemySkillHit: (ev) => { skillHits.push(ev) },
        onEnemyAuraPulse: (ev) => { auraPulses.push(ev) },
      })
    }

    expect(elite.aiState?.skills).toHaveLength(1)
    expect(elite.aiState?.enragedActive).toBe(true)
    expect(auraPulses.length).toBeGreaterThanOrEqual(2)
    expect(auraPulses[0]!.auraId).toBe('doc_vu')

    expect(skillHits.some((h) => h.telegraphKind === 'crimson_heavy' && h.skillId === 'elite_red_venom_burst')).toBe(true)
    expect(skillHits[0]!.parryable).toBe(false)
    expect(skillTelegraphs.some((t) => t.telegraphKind === 'crimson_heavy')).toBe(true)

    expect(resolveTelegraphThreatTier('amber_directional')).toEqual({ dodgeTier: 'directional', heavyWarning: false })
    expect(resolveTelegraphThreatTier('crimson_heavy')).toEqual({ dodgeTier: 'heavy', heavyWarning: true })
  })

  it('triggers Boss Phase 2 (<50% HP telegraphed 0.85s 150px Bao Khi shockwave), unlocks bespoke Phase 2 ultimates, and interrupts windup on posture break', () => {
    const cw = makeCollisionWorld()
    const vitals = new EntityVitalsSystem(new EventBus())
    const player = makePlayerActor(1932, 1107)
    const boss = makeEnemyActor({
      id: 'boss_1', tier: 'boss', templateId: 'boss_gold_fire',
      attackStyle: 'melee', x: 2010, y: 1107, attackRangePx: 86,
      jx1Auras: ['cuong_bao', 'phan_chan'], element: 'fire', skillKitId: 'kit_boss_gold_fire',
    })

    const transitions: BossPhaseTransitionEvent[] = []
    const shockwaves: BossPhase2ShockwaveEvent[] = []
    const skillHits: EnemySkillHitEvent[] = []

    // Phase 1 ticks above 50% HP: no transition yet.
    for (let i = 0; i < 12; i += 1) {
      tickEnemyActorsAi({
        dtSeconds: 0.1, nowMs: 1000 + i * 100, playerActor: player, enemies: [boss], collisionWorld: cw,
        onEnemyStrikePlayer: () => {}, onRefillDummy: () => {}, onEmitWindupTelegraph: () => {},
        onBossPhaseTransition: (ev) => { transitions.push(ev) },
        onBossPhase2ShockwaveDetonate: (ev) => { shockwaves.push(ev) },
        onEnemySkillHit: (ev) => { skillHits.push(ev) },
      })
    }
    expect(boss.aiState?.bossPhase).toBe(1)
    expect(transitions).toHaveLength(0)
    expect(shockwaves).toHaveLength(0)

    // Drop Boss HP below 50% via EntityVitalsSystem -> telegraphs Phase 2 Bao Khi shockwave (0.85s) then detonates at 150px!
    vitals.applyDirectDamage(boss.combatEntity, Math.round(boss.combatEntity.maxHp * 0.55), 'damage', 'player')

    for (let i = 0; i < 120; i += 1) {
      tickEnemyActorsAi({
        dtSeconds: 0.1, nowMs: 3000 + i * 100, playerActor: player, enemies: [boss], collisionWorld: cw,
        onEnemyStrikePlayer: () => {}, onRefillDummy: () => {}, onEmitWindupTelegraph: () => {},
        onBossPhaseTransition: (ev) => { transitions.push(ev) },
        onBossPhase2ShockwaveDetonate: (ev) => { shockwaves.push(ev) },
        onEnemySkillHit: (ev) => { skillHits.push(ev) },
      })
    }

    expect(boss.aiState?.bossPhase).toBe(2)
    expect(transitions).toHaveLength(1)
    expect(transitions[0]!.fromPhase).toBe(1)
    expect(transitions[0]!.toPhase).toBe(2)
    expect(transitions[0]!.shockwaveRadiusPx).toBe(BOSS_PHASE2_SHOCKWAVE_RADIUS_PX)
    expect(transitions[0]!.windupSec).toBe(BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC)
    expect(transitions[0]!.unlockedSkillIds).toEqual(['gf_liet_hoa_phan_thien', 'gf_hoa_vong_no_phat'])
    expect(shockwaves).toHaveLength(1)
    expect(shockwaves[0]!.radiusPx).toBe(150)
    expect(skillHits.some((h) => h.skillId === 'gf_hoa_vong_no_phat' && h.phase === 2 && h.innerRadiusPx === 78)).toBe(true)
    expect(skillHits.some((h) => h.skillId === 'gf_liet_hoa_phan_thien' && h.phase === 2)).toBe(true)

    // Verify 3.5s Stagger (brokenRemainingSec) interrupts an active boss windup cleanly.
    boss.actorState = 'windup'
    boss.activeTelegraphKind = 'crimson_heavy'
    boss.brokenRemainingSec = 3.5
    tickEnemyActorsAi({
      dtSeconds: 0.1, nowMs: 20_000, playerActor: player, enemies: [boss], collisionWorld: cw,
      onEnemyStrikePlayer: () => {}, onRefillDummy: () => {}, onEmitWindupTelegraph: () => {},
    })
    expect(boss.actorState).toBe('chase')
    expect(boss.activeTelegraphKind).toBeNull()
    expect(boss.brokenRemainingSec).toBeCloseTo(3.4, 2)
  })
})
