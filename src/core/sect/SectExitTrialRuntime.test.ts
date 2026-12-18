// Unit tests for 3D Sect Exit Formations verifying:
// 1. Shaolin thap_bat_dong_nhan: 3 waves x 6 Bronze Monks (18 total) with 25% Damage Reflect.
// 2. Wudang chan_vo_that_tiet: 7 linked swordsmen with 7-way Shared Damage Split + 10% Reflect.
// 3. EntityVitalsSystem.applySharedGroupDamage exact even split & zero-penalty defeat/retreat.

import { describe, expect, it } from 'vitest'
import { buildFallbackPlayerAssembledStats, buildResolvedCombatStatsFromAssembled } from '../combat/assembledCombatAdapter'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { asCombatEntityId } from '../foundation/ids'
import {
  resolveSectExitFormationId,
  SECT_EXIT_FORMATIONS,
  SectExitTrialRuntime,
} from './SectExitTrialRuntime'

function makeTestPlayer(maxHp = 50_000): CombatEntity {
  const assembled = buildFallbackPlayerAssembledStats({ realmId: 'grandmaster', baseStats: DEFAULT_FIVE_BASE_STATS })
  const stats = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 2 })
  return {
    id: asCombatEntityId('player_disciple'),
    name: 'Disciple',
    type: 'player',
    baseStats: stats,
    stats,
    currentHp: maxHp,
    maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 99,
    realmIndex: 2,
    zoneTierIndex: 2,
    alive: true,
  }
}

describe('SectExitTrialRuntime & EntityVitalsSystem.applySharedGroupDamage', () => {
  it('splits shared group damage evenly across all living linked targets in EntityVitalsSystem', () => {
    const vitals = new EntityVitalsSystem()
    const targets = Array.from({ length: 7 }, () => makeTestPlayer(1_000))
    targets.forEach((t, idx) => {
      t.id = asCombatEntityId(`linked_${idx}`)
    })

    const res = vitals.applySharedGroupDamage(targets, 700, 'damage', 'player_disciple')
    expect(res.livingCount).toBe(7)
    expect(res.perTargetDamage).toBe(100)
    expect(res.totalHpDamage).toBe(700)
    for (const target of targets) {
      expect(target.currentHp).toBe(900)
    }

    // Mark 2 targets defeated through EntityVitalsSystem -> subsequent hit splits across remaining 5 living targets.
    vitals.markDefeated(targets[0]!, 'test')
    vitals.markDefeated(targets[1]!, 'test')
    const res5 = vitals.applySharedGroupDamage(targets, 500, 'damage', 'player_disciple')
    expect(res5.livingCount).toBe(5)
    expect(res5.perTargetDamage).toBe(100)
    expect(targets[0]!.currentHp).toBe(0)
    expect(targets[2]!.currentHp).toBe(800)
  })

  it('runs Shaolin thap_bat_dong_nhan with 3x6=18 Bronze Monks, 25% Damage Reflect, and sets lawfulExitCleared on victory', () => {
    expect(resolveSectExitFormationId('thieu_lam')).toBe('thap_bat_dong_nhan')
    expect(SECT_EXIT_FORMATIONS.thap_bat_dong_nhan.reflectRate).toBe(0.25)
    expect(SECT_EXIT_FORMATIONS.thap_bat_dong_nhan.sharedDamageLink).toBe(false)

    const vitals = new EntityVitalsSystem()
    const runtime = new SectExitTrialRuntime(vitals)
    const player = makeTestPlayer(50_000)
    const sectState: Record<string, unknown> = { lawfulExitCleared: false }

    expect(
      runtime.startTrial({
        formationId: 'thap_bat_dong_nhan',
        playerEntity: player,
        previousZoneId: 'sect_tung_son_thieu_lam',
        realmId: 'innate',
        nowMs: 1_000,
        sectStateRecord: sectState,
      }).ok,
    ).toBe(true)

    const startSnap = runtime.getSnapshot()
    expect(startSnap.totalWaves).toBe(3)
    expect(startSnap.enemies.length).toBe(6)
    expect(startSnap.totalFormationEnemies).toBe(18)

    // Single hit on 1 Bronze Monk deals direct (non-split) damage and reflects exact 25% to player.
    const firstMonk = runtime.getActiveWaveEntities()[0]!
    const secondMonk = runtime.getActiveWaveEntities()[1]!
    const playerHpBefore = player.currentHp
    const hit = runtime.applyPlayerHitToFormation(firstMonk.id, 400, 'player_disciple', 1_100)
    expect(hit.ok).toBe(true)
    expect(hit.sharedSplitApplied).toBe(false)
    expect(hit.affectedEntityIds).toEqual([firstMonk.id])
    expect(hit.reflectedDamage).toBe(100)
    expect(player.currentHp).toBe(playerHpBefore - 100)
    expect(secondMonk.currentHp).toBe(secondMonk.maxHp)

    // Clear all 3 waves (18 Bronze Monks total).
    for (let wave = 1; wave <= 3; wave += 1) {
      expect(runtime.getSnapshot().currentWave).toBe(wave)
      for (const monk of runtime.getActiveWaveEntities()) {
        if (!monk.alive) continue
        runtime.applyPlayerHitToFormation(monk.id, monk.maxHp + 100, 'player_disciple', 2_000 + wave * 100)
      }
    }

    const endSnap = runtime.getSnapshot()
    expect(endSnap.status).toBe('victory')
    expect(endSnap.totalEnemiesDefeated).toBe(18)
    expect(endSnap.lawfulExitCleared).toBe(true)
    expect(sectState.lawfulExitCleared).toBe(true)
  })

  it('runs Wudang chan_vo_that_tiet with 7 linked swordsmen (7-way shared damage split + 10% Reflect) and sets lawfulExitCleared', () => {
    expect(resolveSectExitFormationId('vo_dang')).toBe('chan_vo_that_tiet')
    expect(SECT_EXIT_FORMATIONS.chan_vo_that_tiet.reflectRate).toBe(0.1)
    expect(SECT_EXIT_FORMATIONS.chan_vo_that_tiet.sharedDamageLink).toBe(true)
    expect(SECT_EXIT_FORMATIONS.chan_vo_that_tiet.reflectRate).toBeLessThan(
      SECT_EXIT_FORMATIONS.thap_bat_dong_nhan.reflectRate,
    )

    const vitals = new EntityVitalsSystem()
    const runtime = new SectExitTrialRuntime(vitals)
    const player = makeTestPlayer(50_000)
    const sectState: Record<string, unknown> = { lawfulExitCleared: false }

    expect(
      runtime.startTrial({
        formationId: 'chan_vo_that_tiet',
        playerEntity: player,
        previousZoneId: 'sect_vo_dang',
        realmId: 'innate',
        nowMs: 5_000,
        sectStateRecord: sectState,
      }).ok,
    ).toBe(true)

    const units = runtime.getActiveWaveEntities()
    expect(units.length).toBe(7)

    // Hitting 1 swordsman for 700 splits 100 HP damage across all 7 living disciples AND reflects 10% (70 HP) to player!
    const playerHpBefore = player.currentHp
    const splitHit = runtime.applyPlayerHitToFormation(units[0]!.id, 700, 'player_disciple', 5_200)
    expect(splitHit.ok).toBe(true)
    expect(splitHit.sharedSplitApplied).toBe(true)
    expect(splitHit.affectedEntityIds.length).toBe(7)
    expect(splitHit.perTargetDamage).toBe(100)
    expect(splitHit.reflectedDamage).toBe(70)
    expect(player.currentHp).toBe(playerHpBefore - 70)
    for (const swordsman of units) {
      expect(swordsman.currentHp).toBe(swordsman.maxHp - 100)
    }

    // Deliver decisive shared damage wiping all 7 linked swordsmen -> victory & lawfulExitCleared = true.
    const killAll = runtime.applyPlayerHitToFormation(units[0]!.id, units[0]!.maxHp * 7 + 700, 'player_disciple', 6_000)
    expect(killAll.status).toBe('victory')
    expect(killAll.lawfulExitCleared).toBe(true)
    expect(runtime.getSnapshot().totalEnemiesDefeated).toBe(7)
    expect(sectState.lawfulExitCleared).toBe(true)
  })

  it('imposes zero penalty on defeat or retreat and never marks lawfulExitCleared', () => {
    const runtimeDefeat = new SectExitTrialRuntime()
    const fragile = makeTestPlayer(50)
    const sectState: Record<string, unknown> = { lawfulExitCleared: false }
    runtimeDefeat.startTrial({
      formationId: 'thap_bat_dong_nhan',
      playerEntity: fragile,
      previousZoneId: 'sect_tung_son_thieu_lam',
      sectStateRecord: sectState,
    })
    const monk = runtimeDefeat.getActiveWaveEntities()[0]!
    // 25% reflect of 400 = 100 lethal damage to 50 HP player -> defeat with 0 penalty & 0 lingering units.
    const lethalHit = runtimeDefeat.applyPlayerHitToFormation(monk.id, 400)
    expect(lethalHit.status).toBe('defeat')
    expect(lethalHit.lawfulExitCleared).toBe(false)
    expect(sectState.lawfulExitCleared).toBe(false)
    expect(runtimeDefeat.getSnapshot().penaltySilver).toBe(0)
    expect(runtimeDefeat.getSnapshot().staminaLost).toBe(0)
    expect(runtimeDefeat.getActiveWaveUnits()).toEqual([])
    expect(runtimeDefeat.getSnapshot().enemies).toEqual([])
    expect(runtimeDefeat.retreat(8_500).ok).toBe(true)
    expect(runtimeDefeat.getSnapshot().status).toBe('retreated')

    const runtimeRetreat = new SectExitTrialRuntime()
    runtimeRetreat.startTrial({
      formationId: 'chan_vo_that_tiet',
      playerEntity: makeTestPlayer(5_000),
      previousZoneId: 'sect_vo_dang',
      sectStateRecord: sectState,
    })
    const retreated = runtimeRetreat.retreat(9_000)
    expect(retreated).toEqual({ ok: true, returnZoneId: 'sect_vo_dang', penaltySilver: 0 })
    expect(runtimeRetreat.getSnapshot().status).toBe('retreated')
    expect(runtimeRetreat.getActiveWaveUnits()).toEqual([])
    expect(runtimeRetreat.getSnapshot().enemies).toEqual([])
    expect(sectState.lawfulExitCleared).toBe(false)

    // Direct enemy attack defeat also clears activeWaveUnits immediately.
    const runtimeEnemyKill = new SectExitTrialRuntime()
    runtimeEnemyKill.startTrial({
      formationId: 'thap_bat_dong_nhan',
      playerEntity: makeTestPlayer(80),
      previousZoneId: 'sect_tung_son_thieu_lam',
    })
    const attacker = runtimeEnemyKill.getActiveWaveUnits()[0]!
    const enemyKill = runtimeEnemyKill.applyEnemyAttackOnPlayer(attacker.id, 500, 9_500)
    expect(enemyKill.status).toBe('defeat')
    expect(runtimeEnemyKill.getActiveWaveUnits()).toEqual([])
    expect(runtimeEnemyKill.getSnapshot().enemies).toEqual([])

    // recordZoneChanged locks trial to origin returnZoneId even if player moves to static arenaZoneId.
    const runtimeZoneGuard = new SectExitTrialRuntime()
    runtimeZoneGuard.startTrial({
      formationId: 'thap_bat_dong_nhan',
      playerEntity: makeTestPlayer(5_000),
      previousZoneId: 'town_gia_hung',
      nowMs: 10_000,
    })
    expect(runtimeZoneGuard.recordZoneChanged('town_gia_hung', 10_100).ok).toBe(false)
    expect(runtimeZoneGuard.getSnapshot().status).toBe('active')
    expect(runtimeZoneGuard.recordZoneChanged('sect_tung_son_thieu_lam', 10_200)).toEqual({
      ok: true,
      returnZoneId: 'town_gia_hung',
      penaltySilver: 0,
    })
    expect(runtimeZoneGuard.getSnapshot().status).toBe('retreated')
    expect(runtimeZoneGuard.getActiveWaveUnits()).toEqual([])
  })
})
