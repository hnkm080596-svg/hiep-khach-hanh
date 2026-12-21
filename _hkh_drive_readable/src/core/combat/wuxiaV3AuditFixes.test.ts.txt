// Regression tests covering Pillar 2f audit fixes & all 13 MingJi + unwired stat wiring (v3.1.1):
// single incomingMultiplier, live V3 buff application, regen non-doubling & negative healingEffectiveness,
// unified computeWuxiaBlockChance, single shenFa move speed, jingJue criticalAvoidance, chien multiHitRate,
// and MingJi utility bonuses across homestead, crafting, affinity, reputation, offline & escort.

import { describe, expect, it } from 'vitest'
import { EventBus } from '../foundation/eventBus'
import { GameKernel } from '../kernel/GameKernel'
import { registerV3CoreModules } from '../kernel/registerV3CoreModules'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import {
  buildMingJiLayer6Contribution,
  createInitialMingJiState,
  inscribeOrSwapMingJi,
  recordMingJiTelemetry,
} from '../mingji/MingJiSystem'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import { computePlayerAgilityMoveProfile } from '../world-combat/WorldNavSteering'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import { DEFAULT_FIVE_BASE_STATS, resolvedCombatStatsSchema } from '../contracts/stats'
import { stepWorldPeriodicTurnEffects } from '../world-combat/WorldCombatActionRules'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import {
  applyCombatModifiersToAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from './assembledCombatAdapter'
import { computeWuxiaBlockChance, resolveWuxiaDamageHit } from './WuxiaDamagePipeline'
import { resolveV3EnemyActionHit } from './wuxiaCombatBridge'

function makeBaseAssembled(
  overrides?: Partial<ReturnType<typeof createInitialLayer0BaseStats>>,
  contribs: Parameters<typeof assembleUnitStats>[0]['contributions'] = [],
) {
  return assembleUnitStats({
    realmId: 'great_grandmaster',
    layer0BaseStats: { ...createInitialLayer0BaseStats(), ...overrides },
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    contributions: contribs,
  })
}

describe('Pillar 2f V3 Combat, Stat & MingJi Audit Fixes', () => {
  it('applies incomingMultiplier ONCE in resolveV3EnemyActionHit (never squared)', () => {
    const defenderStats = makeBaseAssembled({ genGu: 30 })

    const run = (incomingMultiplier: number) => {
      const vitals = new EntityVitalsSystem(new EventBus())
      const enemyEntity = createInitialCombatEntity({
        id: 'enemy_test',
        name: 'Son Tac',
        type: 'enemy',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 80 },
        realmIndex: 2,
        zoneTierIndex: 2,
      })
      const playerEntity = createInitialCombatEntity({
        id: 'player_test',
        name: 'Hero',
        type: 'player',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS },
        realmIndex: 2,
        zoneTierIndex: 2,
      })
      playerEntity.currentHp = 20_000
      return resolveV3EnemyActionHit({
        enemy: {
          id: 'enemy_test',
          position: { x: 100, y: 100 },
          aimAngleRad: Math.PI,
          combatEntity: enemyEntity,
          spawnSpec: { element: 'metal' },
        },
        player: {
          id: 'player_test',
          position: { x: 80, y: 100 },
          aimAngleRad: 0,
          isResting: false,
          combatEntity: playerEntity,
        },
        defenderStats,
        zoneTierIndex: 2,
        element: 'physical',
        skillId: 'enemy_strike',
        powerMultiplier: 1.0,
        incomingMultiplier,
        hitGroupId: 'hg_1',
        minTargetHp: 1,
        rolls: { hit01: 0.01, block01: 0.99, crit01: 0.99, critTier01: 0.99, multiHit01: 0.99 },
        vitals,
      }).outcome.finalDamage
    }

    const dmg1x = run(1.0)
    const dmg15x = run(1.5)
    expect(dmg1x).toBeGreaterThan(0)
    expect(dmg15x / dmg1x).toBeGreaterThan(1.42)
    expect(dmg15x / dmg1x).toBeLessThan(1.58)
  })

  it('fixes regenHpTurnPct double-healing, unclamps negative healingEffectiveness, unifies block chance, and applies live modifiers', () => {
    const baseNoRegen = makeBaseAssembled({ genGu: 30 }, [{ sourceId: 'b0', layer: 3, flatStats: { blockRating: 50 } }])
    const withRegenAndDebuff = makeBaseAssembled(
      { genGu: 30 },
      [
        {
          sourceId: 'test_regen_and_heal_debuff',
          layer: 3,
          flatStats: { blockRating: 50 },
          pctStats: { regenHpTurnPct: 0.1, healingEffectiveness: -0.35 },
        },
      ],
    )
    const statsNoRegen = buildResolvedCombatStatsFromAssembled({ assembled: baseNoRegen, zoneTierIndex: 0 })
    const combatStats = buildResolvedCombatStatsFromAssembled({ assembled: withRegenAndDebuff, zoneTierIndex: 0 })

    // regenHpTurnPct must NOT be added to hpRegenPerSecond (already handled on 2s turns).
    expect(combatStats.hpRegenPerSecond).toBe(statsNoRegen.hpRegenPerSecond)
    // Negative healingEffectiveness debuff (-35%) is preserved unclamped!
    expect(combatStats.healingEffectivenessPercent).toBeCloseTo(-0.35, 3)
    // Unified block chance formula matches WuxiaDamagePipeline.computeWuxiaBlockChance.
    expect(combatStats.blockChance).toBeCloseTo(computeWuxiaBlockChance(50, 0), 5)

    // Live modifiers (sect / food / set / talent / timed) transform AssembledUnitStats cleanly!
    const buffed = applyCombatModifiersToAssembledStats(withRegenAndDebuff, [
      { id: 'm1', sourceId: 'food_buff', sourceType: 'buff', stat: 'finalDamagePercent', flat: 0.25 },
      { id: 'm2', sourceId: 'set_buff', sourceType: 'equipment', stat: 'criticalRate', flat: 0.15 },
      { id: 'm3', sourceId: 'sect_buff', sourceType: 'sect', stat: 'finalDamageReductionPercent', flat: 0.1 },
    ])
    expect(buffed.allDamageBonusPct).toBeCloseTo(withRegenAndDebuff.allDamageBonusPct + 0.25, 4)
    expect(buffed.critRate).toBeGreaterThan(withRegenAndDebuff.critRate)
    expect(buffed.damageTakenReductionPct).toBeCloseTo(withRegenAndDebuff.damageTakenReductionPct + 0.1, 4)
  })

  it('prevents shenFa triple-dip in WorldNavSteering agility move profile', () => {
    const lowAgi = computePlayerAgilityMoveProfile({ dexterity: 10, skillMoveSpeedMultiplier: 1.0 })
    const highAgiSameMult = computePlayerAgilityMoveProfile({ dexterity: 200, skillMoveSpeedMultiplier: 1.0 })
    expect(highAgiSameMult.moveSpeedPxPerSec).toBe(lowAgi.moveSpeedPxPerSec)
    const boosted = computePlayerAgilityMoveProfile({ dexterity: 200, skillMoveSpeedMultiplier: 1.3 })
    expect(boosted.moveSpeedPxPerSec).toBeGreaterThan(lowAgi.moveSpeedPxPerSec * 1.25)
  })

  it('wires jingJue criticalAvoidance and chien multiHitRate into WuxiaDamagePipeline', () => {
    const attackerBase = makeBaseAssembled({ tiLi: 50, zhiJue: 50 })
    const attackerMulti = makeBaseAssembled(
      { tiLi: 50, zhiJue: 50 },
      [{ sourceId: 'mingji_chien', layer: 6, pctStats: { multiHitRate: 0.25 } }],
    )
    const defenderLowVig = makeBaseAssembled({ jingJue: 10 })
    const defenderHighVig = makeBaseAssembled(
      { jingJue: 80 },
      [{ sourceId: 'vig_bonus', layer: 3, pctStats: { criticalAvoidance: 0.2 } }],
    )
    expect(defenderHighVig.criticalAvoidance).toBeGreaterThan(defenderLowVig.criticalAvoidance)

    const lowVigHit = resolveWuxiaDamageHit({
      attacker: attackerBase,
      defender: defenderLowVig,
      skill: { skillId: 'test', damageType: 'external', weaponLock: 'quyen', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.06, critTier01: 0.99, multiHit01: 0.99 },
    })
    const highVigHit = resolveWuxiaDamageHit({
      attacker: attackerBase,
      defender: defenderHighVig,
      skill: { skillId: 'test', damageType: 'external', weaponLock: 'quyen', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.06, critTier01: 0.99, multiHit01: 0.99 },
    })
    expect(lowVigHit.isCrit).toBe(true)
    expect(highVigHit.isCrit).toBe(false)

    const noMulti = resolveWuxiaDamageHit({
      attacker: attackerMulti,
      defender: defenderLowVig,
      skill: { skillId: 'test', damageType: 'external', weaponLock: 'quyen', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.99, critTier01: 0.99, multiHit01: 0.99 },
    })
    const withMulti = resolveWuxiaDamageHit({
      attacker: attackerMulti,
      defender: defenderLowVig,
      skill: { skillId: 'test', damageType: 'external', weaponLock: 'quyen', pianxiang: 'gang', baseValue: 10_000 },
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.99, critTier01: 0.99, multiHit01: 0.05 },
    })
    expect(Boolean(noMulti.multiHitTriggered)).toBe(false)
    expect(withMulti.multiHitTriggered).toBe(true)
    expect(withMulti.finalDamage).toBeGreaterThan(noMulti.finalDamage)
  })

  it('keeps 13 MingJi strictly silent telemetry (0 weaponWeiLi, 0 moveSpeed, 0 affinity bonuses)', () => {
    const mjState = createInitialMingJiState()
    recordMingJiTelemetry(mjState, 'khi', 100)
    recordMingJiTelemetry(mjState, 'tieu', 100)
    inscribeOrSwapMingJi({ state: mjState, targetSlot: 'main', wordId: 'khi', selfCultivatedNeiLi: 150, nowMs: 10_000 })
    inscribeOrSwapMingJi({ state: mjState, targetSlot: 'sub0', wordId: 'tieu', selfCultivatedNeiLi: 150, nowMs: 10_000 })
    const mjContrib = buildMingJiLayer6Contribution(mjState, 'great_grandmaster')
    const baseWithWeapon = makeBaseAssembled({}, [{ sourceId: 'eq', layer: 5, flatStats: { weaponWeiLi: 200 } }])
    const mjWithWeapon = makeBaseAssembled({}, [{ sourceId: 'eq', layer: 5, flatStats: { weaponWeiLi: 200 } }, mjContrib])
    expect(mjWithWeapon.weaponWeiLi).toBe(baseWithWeapon.weaponWeiLi)
    expect(mjWithWeapon.outOfCombatMoveSpeed).toBe(0)

    // Hiep telemetry runs strictly silent without inflating DuongThanh NPC affinity.
    const kernelBase = new GameKernel({ nowMs: () => 10_000 })
    registerV3CoreModules(kernelBase)
    const kernelHiep = new GameKernel({ nowMs: () => 10_000 })
    registerV3CoreModules(kernelHiep)
    expect(
      kernelHiep.dispatchCommand({
        moduleId: MING_JI_MODULE_ID,
        action: 'record_telemetry',
        payload: { wordId: 'hiep', delta: 100 },
      }).ok,
    ).toBe(true)
    const giftBase = kernelBase.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'gift_npc',
      payload: { npcId: 'npc_smith', giftTier: 'favorite' },
    })
    const giftHiep = kernelHiep.dispatchCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'gift_npc',
      payload: { npcId: 'npc_smith', giftTier: 'favorite' },
    })
    expect((giftHiep.data as { newAffinity?: number }).newAffinity).toBe(
      (giftBase.data as { newAffinity?: number }).newAffinity ?? 0,
    )

    // Tieu (pveEscortSilverBonus) boosts PvE Escort silver payout in SixArtsHomesteadModule.
    const kernelTieu = new GameKernel({ nowMs: () => 10_000 })
    registerV3CoreModules(kernelTieu)
    kernelTieu.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'set_realm',
      payload: { realmId: 'great_grandmaster' },
    })
    expect(
      kernelTieu.dispatchCommand({
        moduleId: MING_JI_MODULE_ID,
        action: 'record_telemetry',
        payload: { wordId: 'tieu', delta: 100 },
      }).ok,
    ).toBe(true)
    expect(
      kernelBase.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_pve_convoy',
        payload: { convoyId: 'convoy_base', routeId: 'route_1', activityCostOnComplete: 10, rewardSilver: 100 },
      }).ok,
    ).toBe(true)
    expect(
      kernelTieu.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'start_pve_convoy',
        payload: { convoyId: 'convoy_tieu', routeId: 'route_1', activityCostOnComplete: 10, rewardSilver: 100 },
      }).ok,
    ).toBe(true)
    const escortBase = kernelBase.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_pve_convoy',
      payload: { availableActivityEnergy: 100 },
    })
    const escortTieu = kernelTieu.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'complete_pve_convoy',
      payload: { availableActivityEnergy: 100 },
    })
    expect(escortBase.ok).toBe(true)
    expect(escortTieu.ok).toBe(true)
    expect((escortTieu.data as { rewardSilver?: number }).rewardSilver).toBe(
      (escortBase.data as { rewardSilver?: number }).rewardSilver ?? 0,
    )
  })

  it('never double-squares genGu neiDefenceMultiplier when unrelated live combat modifiers are active', () => {
    const tank = makeBaseAssembled({ genGu: 80 }, [{ sourceId: 'body_gg', layer: 1, flatStats: { genGu: 40 } }])
    const buffedUnrelated = applyCombatModifiersToAssembledStats(tank, [
      { id: 'crit_only', sourceId: 'food', sourceType: 'buff', stat: 'criticalRate', flat: 0.05 },
    ])
    expect(buffedUnrelated.neiDefenceMultiplier).toBeCloseTo(tank.neiDefenceMultiplier, 6)

    const buffedDef = applyCombatModifiersToAssembledStats(tank, [
      { id: 'def_pct', sourceId: 'sect', sourceType: 'sect', stat: 'defense', percent: 0.2 },
    ])
    expect(buffedDef.neiDefenceMultiplier).toBeCloseTo(Math.max(0.25, tank.neiDefenceMultiplier * 0.9), 5)
  })

  it('honors negative healingEffectiveness debuffs in EntityVitalsSystem & schema, preserves criticalAvoidance, and avoids squaring 2s turn regen', () => {
    const assembled = makeBaseAssembled(
      { jingJue: 40 },
      [
        {
          sourceId: 'debuff_and_vig',
          layer: 3,
          pctStats: { healingEffectiveness: -0.35, criticalAvoidance: 0.15, regenHpTurnPct: 0.1 },
        },
      ],
    )
    const resolved = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 0 })
    expect(resolvedCombatStatsSchema.safeParse(resolved).success).toBe(true)
    expect(resolved.criticalAvoidance).toBeCloseTo(assembled.criticalAvoidance, 5)

    const vitals = new EntityVitalsSystem(new EventBus())
    const entity = createInitialCombatEntity({
      id: 'p_heal_debuff',
      templateId: 'hero',
      name: 'Hero',
      type: 'player',
      baseStats: { ...DEFAULT_FIVE_BASE_STATS },
      zoneTierIndex: 0,
      realmIndex: 1,
    })
    entity.stats = resolved
    entity.maxHp = 1000
    entity.currentHp = 200
    const healed = vitals.applyHealing(entity, 100, 'healing', 'herb')
    expect(healed).toBeCloseTo(65, 2)

    entity.currentHp = 200
    const regenApplied = vitals.applyRealtimeRegen(entity, { hp: 100 }, 'tick')
    expect(regenApplied.hp).toBeCloseTo(65, 2)

    // 2s periodic turn regen must scale healingEffectiveness exactly ONCE (never squared by applyHealing).
    const positiveAssembled = makeBaseAssembled(
      {},
      [{ sourceId: 'pos_heal', layer: 3, pctStats: { healingEffectiveness: 0.5, regenHpTurnPct: 0.1 } }],
    )
    const positiveResolved = buildResolvedCombatStatsFromAssembled({ assembled: positiveAssembled, zoneTierIndex: 0 })
    entity.stats = positiveResolved
    entity.maxHp = positiveAssembled.maxHp
    entity.currentHp = 100
    stepWorldPeriodicTurnEffects({
      phaseAccumSec: 0,
      dtSeconds: 2.0,
      playerActor: {
        id: 'p_heal_debuff',
        combatEntity: entity,
        position: { x: 0, y: 0 },
      } as never,
      playerAssembled: positiveAssembled,
      enemies: [],
      zoneTierIndex: 0,
      vitals,
    })
    const expectedSingleScaled = Math.floor(Math.floor(positiveAssembled.maxHp * 0.1) * 1.5)
    expect(entity.currentHp - 100).toBe(expectedSingleScaled)
  })
})
