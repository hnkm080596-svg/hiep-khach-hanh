// Unit tests for Wuxia Combat V3 Bridge: 9-step hit resolution, Weapon Lock,
// -MP <= 50% clamp, mid-cast weapon swap, and auto-combat filter.

import { describe, expect, it } from 'vitest'
import { EventBus } from '../foundation/eventBus'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'
import type { MutableActionPlayer } from '../world-combat/WorldCombatSnapshot'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import {
  evaluateRuntimeSkillCast,
  filterRuntimeAutoCombatSlots,
  resolveV3PlayerActionHit,
  shouldCancelActiveCastOnWeaponChange,
} from './wuxiaCombatBridge'
import { createInitialWeaponMasteries, type Layer0BaseStats } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'

describe('wuxiaCombatBridge (V3 9-Step + WeaponCastValidator integration)', () => {
  it('enforces Weapon Lock, -MP <= 50% clamp, and low_mp guard in evaluateRuntimeSkillCast', () => {
    const blocked = evaluateRuntimeSkillCast({
      slotId: 'special',
      skill: VO_MON_SKILL_BY_SLOT.special,
      requiredWeapon: 'sword',
      equippedWeapon: 'saber',
      isSkillLearned: true,
      activeSectId: null,
      currentMp: 100,
      mpCostReductionRate: 0.9,
      talentMpMultiplier: 1,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(blocked.allowed).toBe(false)
    expect(blocked.blockReason).toBe('wrong_weapon')

    const clamped = evaluateRuntimeSkillCast({
      slotId: 'special',
      skill: { ...VO_MON_SKILL_BY_SLOT.special, mpCost: 40 },
      requiredWeapon: 'sword',
      equippedWeapon: 'sword',
      isSkillLearned: true,
      activeSectId: null,
      currentMp: 30,
      mpCostReductionRate: 0.9,
      talentMpMultiplier: 1,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(clamped.allowed).toBe(true)
    expect(clamped.effectiveMpCost).toBe(20)
  })

  it('enforces hard MP gate and silence/cooldown locks in evaluateRuntimeSkillCast', () => {
    const lowMp = evaluateRuntimeSkillCast({
      slotId: 'auto',
      skill: { ...VO_MON_SKILL_BY_SLOT.auto, mpCost: 12 },
      requiredWeapon: 'sword',
      equippedWeapon: 'sword',
      isSkillLearned: true,
      activeSectId: null,
      currentMp: 11,
      mpCostReductionRate: 0,
      talentMpMultiplier: 1,
      cooldownRemainingSec: 0,
      isSilenced: false,
    })
    expect(lowMp.allowed).toBe(false)
    expect(lowMp.blockReason).toBe('low_mp')

    const silenced = evaluateRuntimeSkillCast({
      slotId: 'auto',
      skill: { ...VO_MON_SKILL_BY_SLOT.auto, mpCost: 6 },
      requiredWeapon: 'sword',
      equippedWeapon: 'sword',
      isSkillLearned: true,
      activeSectId: null,
      currentMp: 100,
      mpCostReductionRate: 0,
      talentMpMultiplier: 1,
      cooldownRemainingSec: 0,
      isSilenced: true,
    })
    expect(silenced.allowed).toBe(false)
    expect(silenced.blockReason).toBe('silenced')
  })

  it('filters incompatible slots in auto-combat and flags incompatible mid-cast weapon swaps', () => {
    const entries = [
      { slotId: 'ultimate' as const, skill: VO_MON_SKILL_BY_SLOT.ultimate, requiredWeapon: 'sword' as const },
      { slotId: 'special' as const, skill: VO_MON_SKILL_BY_SLOT.special, requiredWeapon: 'saber' as const },
      { slotId: 'auto' as const, skill: VO_MON_SKILL_BY_SLOT.auto, requiredWeapon: 'saber' as const },
    ]
    expect(filterRuntimeAutoCombatSlots(entries, 'saber')).toEqual(['special', 'auto'])
    expect(shouldCancelActiveCastOnWeaponChange('sword', 'saber')).toBe(true)
    expect(shouldCancelActiveCastOnWeaponChange('sword', 'sword')).toBe(false)
  })

  it('routes resolveV3PlayerActionHit through WuxiaDamagePipeline and mutates HP solely via EntityVitalsSystem', () => {
    const vitals = new EntityVitalsSystem(new EventBus(), () => 1)
    const baseStats: Layer0BaseStats = {
      tiLi: 50, shenFa: 45, genGu: 40, neiLi: 55, zhiJue: 50, jingJue: 45, wuXing: 80, fuYuan: 25,
    }
    const attacker = assembleUnitStats({
      realmId: 'innate',
      layer0BaseStats: baseStats,
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      mainScrollPrimaryPianxiang: 'yang',
    })
    const playerEntity = createInitialCombatEntity({
      id: 'player', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS }, zoneTierIndex: 0, realmIndex: 1,
    })
    const player: MutableActionPlayer = {
      id: 'player',
      kind: 'player',
      position: { x: 100, y: 100 },
      facing: 'east',
      aimAngleRad: 0,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: playerEntity,
      isMoving: false,
      isResting: false,
      attackPoseRemainingSec: 0,
      hurtFlashRemainingMs: 0,
      cooldownBySlot: new Map(),
      iFrameRemainingSec: 0,
      battleStamina: 100,
      maxBattleStamina: 100,
    }
    const enemyEntity = createInitialCombatEntity({
      id: 'enemy_1', templateId: 'son_tac_bc003', name: 'Son Tac', type: 'enemy',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS }, zoneTierIndex: 0, realmIndex: 0,
    })
    const hpBefore = enemyEntity.currentHp
    const enemy: WorldEnemyActor = {
      id: 'enemy_1',
      kind: 'enemy_actor',
      displayName: 'Son Tac',
      homePosition: { x: 140, y: 100 },
      position: { x: 140, y: 100 },
      facing: 'west',
      aimAngleRad: Math.PI,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: enemyEntity,
      spawnSpec: {
        spawnId: 'sp_1',
        zoneId: 'hac_thuy_town',
        templateId: 'son_tac_bc003',
        spritePackId: 'son_tac_bc003',
        nameKey: 'enemy.sonTac',
        tier: 'normal',
        realmId: 'postnatal',
        zoneTierIndex: 0,
        element: 'metal',
        behaviorType: 'aggressive',
        position: { x: 140, y: 100 },
        count: 1,
        spawnRadiusPx: 32,
        aggroRadiusPx: 200,
        leashRadiusPx: 400,
        attackRangePx: 60,
        respawnMs: 10_000,
      },
      patrolWaypoints: [{ x: 140, y: 100 }],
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
      breakGauge: 100,
      maxBreakGauge: 100,
      brokenRemainingSec: 0,
      hurtAnimRemainingSec: 0,
      dummyOutOfCombatSec: 0,
      isMoving: false,
      currentMoveSpeedPxPerSec: 0,
    }

    const res = resolveV3PlayerActionHit({
      attacker,
      player,
      target: enemy,
      zoneTierIndex: 0,
      skill: VO_MON_SKILL_BY_SLOT.auto,
      isBackstab: true,
      extraDamageMultiplier: 1.2,
      defenderIsStunned: false,
      hitGroupId: 'hg_v3_test',
      minTargetHp: 0,
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.01, critTier01: 0.5 },
      vitals,
    })

    expect(res.v3Result.outcome).toBe('hit')
    expect(res.v3Result.finalDamage).toBeGreaterThan(0)
    expect(enemy.combatEntity.currentHp).toBeLessThan(hpBefore)
  })
})
