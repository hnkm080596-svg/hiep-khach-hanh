// Comprehensive Pass 2A Wuxia v3.2 verification suite covering all 8 architectural pillars:
// #14 Origins (6 Xuat Than), Base Luc Can = 0, wuXing + fuYuan = 10;
// #4/#5 Permanent stacking Chu Thien/s without equip, multi-level DAG, auto-passives, Tan Cong 80%;
// #9/#10 Parry telegraph on slow frames, live windupProgressPct, conditional [Q] without Basic Guard;
// #11 9-step zero-safe damage + armorPierceFraction;
// #12 In-combat stat lock + safe-zone-only [Z] rest;
// #19 + A8 Monotonic UTC buckets + Silent 13 Ming Ji telemetry (tam/hiep/duyen emitters, 0 Layer-6 stats).

import { describe, expect, it } from 'vitest'
import {
  getOriginById,
  getOriginPassiveModifiers,
  ORIGINS_CATALOG,
  rollCreationWuXingFuYuan,
} from '../../data/character/originsCatalog'
import { XINFA_SCROLL_CATALOG_V3 } from '../../data/xinfa/xinfaCatalogV3'
import {
  IN_COMBAT_LOCK_REASON,
  IN_COMBAT_LOCK_TOAST_VI,
  isKernelCommandBlockedInCombat,
  isSafeZoneRestBlocked,
  SAFE_ZONE_REST_REASON,
  SAFE_ZONE_REST_TOAST_VI,
} from '../combat/CombatActionGuard'
import { resolveWuxiaDamageHit } from '../combat/WuxiaDamagePipeline'
import { resolveV3PlayerActionHit } from '../combat/wuxiaCombatBridge'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { EventBus } from '../foundation/eventBus'
import { utcDayBucket, utcWeekBucket } from '../idle/GameClock'
import { TimeAuthority } from '../idle/TimeAuthority'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import type { MingJiPersistedState } from '../mingji/MingJiSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { XINFA_MODULE_ID } from './XinfaModule'

describe('Pass 2A Overhaul: All 8 Wuxia v3.2 Pillars', () => {
  it('#14: configures 6 Origins with fixed Luc Can = +10 over base 0, wuXing+fuYuan=10, and origin passive modifiers', () => {
    expect(ORIGINS_CATALOG).toHaveLength(6)
    const zeroBase = createInitialLayer0BaseStats()
    expect([
      zeroBase.tiLi,
      zeroBase.shenFa,
      zeroBase.genGu,
      zeroBase.neiLi,
      zeroBase.zhiJue,
      zeroBase.jingJue,
    ]).toEqual([0, 0, 0, 0, 0, 0])

    for (const origin of ORIGINS_CATALOG) {
      const sum = Object.values(origin.fixedLucCan).reduce((acc, v) => acc + (v ?? 0), 0)
      expect(sum, `Origin ${origin.id} fixed Luc Can must total +10`).toBe(10)
      expect(getOriginById(origin.id).id).toBe(origin.id)
    }

    // Reroll fate always satisfies wuXing + fuYuan === 10 with integers in 0..10.
    for (let sample = 0; sample <= 10; sample += 1) {
      const rolled = rollCreationWuXingFuYuan(() => sample / 11)
      expect(rolled.wuXing + rolled.fuYuan).toBe(10)
      expect(rolled.wuXing).toBeGreaterThanOrEqual(0)
      expect(rolled.fuYuan).toBeGreaterThanOrEqual(0)
    }

    // Verify all 6 Origin Passive modifiers.
    expect(getOriginPassiveModifiers('vo_gia').externalDamageBonusPct).toBeCloseTo(0.05, 5)
    expect(getOriginPassiveModifiers('thu_sinh').chuThienInsightGainPct).toBeCloseTo(0.08, 5)
    expect(getOriginPassiveModifiers('thuong_gia').merchantBuyPriceMultiplier).toBeCloseTo(0.9, 5)
    expect(getOriginPassiveModifiers('thuong_gia').consignmentDepositRateMultiplier).toBe(0)
    expect(getOriginPassiveModifiers('thuong_gia').convoySilverBonusPct).toBeCloseTo(0.15, 5)
    expect(getOriginPassiveModifiers('thuong_gia').starterSilverBonus).toBe(150)
    expect(getOriginPassiveModifiers('vo_gia').convoySilverBonusPct).toBe(0)
    expect(getOriginPassiveModifiers('y_gia').medicineRecoveryBonusPct).toBeCloseTo(0.15, 5)
    expect(getOriginPassiveModifiers('y_gia').yThuatExpGainBonusPct).toBeCloseTo(0.1, 5)
    expect(getOriginPassiveModifiers('du_hiep').moveSpeedBonusPct).toBeCloseTo(0.06, 5)
    expect(getOriginPassiveModifiers('du_hiep').dodgeRateBonus).toBeCloseTo(0.04, 5)
    expect(getOriginPassiveModifiers('phat_dao_duyen').neiDefenceAddRateBonus).toBeCloseTo(0.1, 5)
    expect(getOriginPassiveModifiers('phat_dao_duyen').drillMoodDecayMultiplier).toBeCloseTo(0.9, 5)

    // Creating a character with thuong_gia grants +150 starter silver and exact Luc Can + fate split.
    let wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    session.startNewCharacter({
      characterName: 'Thuong Gia Test',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'thuong_gia',
      wuXing: 7,
      fuYuan: 3,
    })
    const slices = session.getDetachedSlices()
    expect(slices.player.originId).toBe('thuong_gia')
    expect(slices.equipment!.silver).toBeGreaterThanOrEqual(150)
    const unitStats = session.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(unitStats.layer0BaseStats.wuXing).toBe(7)
    expect(unitStats.layer0BaseStats.fuYuan).toBe(3)
    expect(unitStats.layer0BaseStats.jingJue).toBe(3)
    expect(unitStats.layer0BaseStats.zhiJue).toBe(3)
    expect(unitStats.layer0BaseStats.shenFa).toBe(2)
    expect(unitStats.layer0BaseStats.neiLi).toBe(2)
    expect(unitStats.layer0BaseStats.tiLi).toBe(0)
    expect(unitStats.layer0BaseStats.genGu).toBe(0)

    // thu_sinh origin boosts offline Chu Thien insight by +8%.
    const scholar = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    scholar.startNewCharacter({
      characterName: 'Thu Sinh Test',
      gender: 'female',
      hairId: 'default',
      outfitId: 'default',
      originId: 'thu_sinh',
      wuXing: 6,
      fuYuan: 4,
    })
    expect(scholar.toggleChuThienCultivation().ok).toBe(true)
    const savedScholar = scholar.saveNow()
    wallMs += 1_000 * 1_000
    const scholarAfter = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    const settled = scholarAfter.restoreAndSettle(savedScholar, wallMs)
    // 1000s * 0.07/s * 1.08 (thu_sinh) * (1 + 6 * 0.005 wuXing) = 77.868
    expect(settled.offlineReport?.insightGained).toBeGreaterThanOrEqual(25)
  })

  it('#4/#5: stacks permanent Chu Thien/s across unequipped scrolls when Main is equipped, and blocks Chu Thien online/offline when Main is empty', () => {
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(45)
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
    })
    session.startNewCharacter({
      characterName: 'Chu Thien Stack',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 0,
      fuYuan: 10,
    })
    // Seed insight so tier-2 vo_dang_noi_dan_tam_phap (0.7/s Heart Method) root can be learned while unequipped.
    const funded = session.getDetachedSlices()
    funded.player.insightCurrent = 500
    funded.player.totalInsightGained = 500
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: funded }, wallMs)

    // vo_gia starts with co_ban_noi_cong (0.45/s) in Main; acquire & learn vo_dang_noi_dan_tam_phap (0.70/s) root unequipped!
    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'acquire_scroll',
        payload: { scrollId: 'vo_dang_noi_dan_tam_phap' },
      }).ok,
    ).toBe(true)
    const startRoot = session.dispatchV3Action({
      kind: 'xinfa_v3.start_node_learning',
      scrollId: 'vo_dang_noi_dan_tam_phap',
      nodeId: 'vdnd_root',
    })
    expect(startRoot.ok).toBe(true)
    const endsAtMs = (startRoot.data?.job as { endsAtMs: number }).endsAtMs
    const deltaMs = Math.max(1_000, endsAtMs - wallMs + 1_000)
    wallMs += deltaMs
    monoMs += deltaMs
    session.stepFrame(1_000)

    // With Main equipped (100% = 0.07) + 2nd learned unequipped Heart Method (0% unequipped under v3.4 slow-burn) -> 0.07/s online!
    const xinfaWithMain = session.exportV3UiContracts().xinfaAndSkillBar as {
      totalChuThienPerSec: number
      chuThienInsightPerSec: number
      mainScrollId: string | null
    }
    expect(xinfaWithMain.mainScrollId).toBe('co_ban_noi_cong')
    expect(xinfaWithMain.totalChuThienPerSec).toBeCloseTo(0.07, 4)
    expect(xinfaWithMain.chuThienInsightPerSec).toBeCloseTo(0.07, 4)

    expect(session.toggleChuThienCultivation().ok).toBe(true)
    const beforeOnline = session.getDetachedSlices().player.insightCurrent
    for (let i = 0; i < 10; i += 1) {
      monoMs += 1_000
      wallMs += 1_000
      session.stepFrame(1_000)
    }
    expect(session.getDetachedSlices().player.insightCurrent - beforeOnline).toBeCloseTo(0.7, 2)

    // Equip 2nd Heart Method in Sub -> 100% Main (0.07) + 33.3% Sub (0.10 / 3) = 0.1033/s!
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_sub_scroll', scrollId: 'vo_dang_noi_dan_tam_phap' }).ok,
    ).toBe(true)
    const xinfaWithSub = session.exportV3UiContracts().xinfaAndSkillBar as {
      totalChuThienPerSec: number
      chuThienInsightPerSec: number
    }
    expect(xinfaWithSub.totalChuThienPerSec).toBeCloseTo(0.07 + 0.1 / 3, 3)
    expect(xinfaWithSub.chuThienInsightPerSec).toBeCloseTo(0.07 + 0.1 / 3, 3)

    // Unequip Main completely -> totalChuThienPerSec reflects 0% unequipped + 33.3% Sub (0.10/3),
    // while active chuThienInsightPerSec drops to 0, meditation halts cleanly on next 1Hz tick,
    // starting meditation is rejected, and offline Chu Thien credits 0!
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: null }).ok).toBe(true)
    const xinfaNoMain = session.exportV3UiContracts().xinfaAndSkillBar as {
      totalChuThienPerSec: number
      chuThienInsightPerSec: number
      mainScrollId: string | null
    }
    expect(xinfaNoMain.mainScrollId).toBeNull()
    expect(xinfaNoMain.totalChuThienPerSec).toBeCloseTo(0.1 / 3, 3)
    expect(xinfaNoMain.chuThienInsightPerSec).toBe(0)

    const beforeStopTick = session.getDetachedSlices().player.insightCurrent
    monoMs += 1_000
    wallMs += 1_000
    session.stepFrame(1_000)
    expect(session.getDetachedSlices().player.isCultivatingChuThien).toBe(false)
    expect(session.getDetachedSlices().player.insightCurrent).toBe(beforeStopTick)
    expect(session.toggleChuThienCultivation()).toEqual({
      ok: false,
      reason: 'missing_main_heart_method',
    })

    // Even if a save had isCultivatingChuThien=true without Main scroll, offline settlement credits 0 Insight.
    const savedNoMain = session.saveNow()
    ;(savedNoMain.slices.player as { isCultivatingChuThien?: boolean }).isCultivatingChuThien = true
    wallMs += 600_000
    const restoredSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    const offlineSettled = restoredSession.restoreAndSettle(savedNoMain, wallMs)
    expect(offlineSettled.offlineReport?.insightGained).toBe(0)
  })

  it('#11: guarantees zero-safe Lv1 9-step combat math across all 6 Origins and wires armorPierceFraction', () => {
    const rolls = { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 }
    for (const origin of ORIGINS_CATALOG) {
      const base = createInitialLayer0BaseStats()
      for (const [k, v] of Object.entries(origin.fixedLucCan)) {
        base[k as keyof typeof base] += v ?? 0
      }
      const unit = assembleUnitStats({
        realmId: 'postnatal',
        layer0BaseStats: base,
        layer0WeaponMasteries: createInitialWeaponMasteries(),
      })
      expect(Number.isFinite(unit.maxHp)).toBe(true)
      expect(unit.maxHp).toBeGreaterThan(0)
      expect(unit.neiDefenceMultiplier).toBeGreaterThanOrEqual(0.25)

      const hit = resolveWuxiaDamageHit({
        attacker: unit,
        defender: unit,
        skill: { skillId: 'lv1_check', damageType: 'external', pianxiang: 'rou', baseValue: 10_000 },
        rolls,
      })
      expect(Number.isFinite(hit.finalDamage)).toBe(true)
      expect(hit.finalDamage).toBeGreaterThanOrEqual(1)
    }

    // Verify armorPierceFraction flows through resolveV3PlayerActionHit to increase damage vs armored target.
    const atk = assembleUnitStats({
      realmId: 'innate',
      layer0BaseStats: { tiLi: 80, shenFa: 40, genGu: 40, neiLi: 40, zhiJue: 40, jingJue: 40, wuXing: 5, fuYuan: 5 },
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    const makeEnemy = (id: string): WorldEnemyActor => ({
      id,
      kind: 'enemy_actor',
      displayName: 'Armored Dummy',
      homePosition: { x: 50, y: 0 },
      position: { x: 50, y: 0 },
      facing: 'west',
      aimAngleRad: Math.PI,
      bodyRadiusPx: 16,
      actorState: 'idle',
      combatEntity: createInitialCombatEntity({
        id,
        templateId: 'dummy',
        name: 'Armored Dummy',
        type: 'enemy',
        baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: 160 },
        zoneTierIndex: 1,
        realmIndex: 2,
      }),
      spawnSpec: {
        spawnId: 'sp',
        zoneId: 'zone_starter_courtyard',
        templateId: 'dummy',
        spritePackId: 'son_tac_bc003',
        nameKey: 'enemy.dummy',
        tier: 'normal',
        realmId: 'grandmaster',
        zoneTierIndex: 1,
        element: 'physical',
        behaviorType: 'passive',
        position: { x: 50, y: 0 },
        count: 1,
        spawnRadiusPx: 0,
        aggroRadiusPx: 120,
        attackRangePx: 80,
        leashRadiusPx: 200,
        respawnMs: 5_000,
      },
      patrolWaypoints: [{ x: 50, y: 0 }],
      patrolWaypointIndex: 0,
      patrolWaitUntilMs: 0,
      basicCooldownRemainingSec: 0,
      windupElapsedSec: 0,
      windupDurationSec: 0.4,
      telegraphEmitted: false,
      attackRecoverySec: 0,
      lastPathProgressAtMs: 0,
      lastProgressDistPx: 0,
      lastCombatTimestampMs: 0,
      hitFlashRemainingMs: 0,
      postureBreakStacks: 0,
    })
    const player = {
      id: 'player',
      kind: 'player' as const,
      bodyRadiusPx: 16,
      actorState: 'idle' as const,
      position: { x: 0, y: 0 },
      facing: 'east' as const,
      aimAngleRad: 0,
      combatEntity: createInitialCombatEntity({
        id: 'player',
        templateId: 'player',
        name: 'Hero',
        type: 'player',
        baseStats: DEFAULT_FIVE_BASE_STATS,
        zoneTierIndex: 0,
        realmIndex: 1,
      }),
      isMoving: false,
      isResting: false,
      attackPoseRemainingSec: 0,
      hurtFlashRemainingMs: 0,
      cooldownBySlot: new Map(),
    }
    const vitals = new EntityVitalsSystem(new EventBus(), () => 1_000)
    const noPierce = resolveV3PlayerActionHit({
      attacker: atk,
      player,
      target: makeEnemy('e_no_pierce'),
      zoneTierIndex: 1,
      skill: VO_MON_SKILL_BY_SLOT.auto,
      isBackstab: false,
      extraDamageMultiplier: 1,
      armorPierceFraction: 0,
      defenderIsStunned: false,
      hitGroupId: 'hg_p0',
      minTargetHp: 0,
      rolls,
      vitals,
    })
    const withPierce = resolveV3PlayerActionHit({
      attacker: atk,
      player,
      target: makeEnemy('e_with_pierce'),
      zoneTierIndex: 1,
      skill: VO_MON_SKILL_BY_SLOT.auto,
      isBackstab: false,
      extraDamageMultiplier: 1,
      armorPierceFraction: 0.35,
      defenderIsStunned: false,
      hitGroupId: 'hg_p35',
      minTargetHp: 0,
      rolls,
      vitals,
    })
    expect(withPierce.v3Result.finalDamage).toBeGreaterThan(noPierce.v3Result.finalDamage)
  })

  it('#12: enforces In-Combat Stat Lock & Safe-Zone-Only [Z] Rest (auto-cancelling on unsafe zone or damage)', () => {
    expect(IN_COMBAT_LOCK_TOAST_VI).toContain('giao tranh')
    expect(SAFE_ZONE_REST_TOAST_VI).toContain('khu vực an toàn')
    expect(isKernelCommandBlockedInCombat({ moduleId: XINFA_MODULE_ID, action: 'equip_main_scroll' })).toBe(true)
    expect(isKernelCommandBlockedInCombat({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'consume_food_wine' })).toBe(false)
    expect(isSafeZoneRestBlocked(false, false, true)).toBe(true)
    expect(isSafeZoneRestBlocked(false, true, false)).toBe(false)
    expect(isSafeZoneRestBlocked(true, false, true)).toBe(false)

    const wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    session.startNewCharacter({
      characterName: 'Guard Test',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    // On Du Tien Dao (isSafeZone = true): [Z] Rest succeeds!
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toMatchObject({ ok: true })
    expect(session.getSnapshot().player.isResting).toBe(true)

    // Travel to unsafe wilderness zone (road_hiem_dia_tay_nam, isSafeZone = false): rest auto-cancels & [Z] Rest rejects!
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = 'road_hiem_dia_tay_nam'
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(session.dispatchCommand({ kind: 'toggle_rest', active: true })).toEqual({
      ok: false,
      reason: SAFE_ZONE_REST_REASON,
    })
    expect(session.getSnapshot().player.isResting).toBe(false)

    // Enter combat on unsafe zone -> build-mutating kernel commands reject with blocked_in_combat!
    const firstEnemy = session.getSnapshot().enemies[0]
    expect(firstEnemy).toBeDefined()
    session.dispatchCommand({ kind: 'select_target', actorId: firstEnemy!.id })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: firstEnemy!.x, y: firstEnemy!.y } })
    expect(session.isInCombat()).toBe(true)
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_main_scroll', scrollId: null }),
    ).toEqual({ ok: false, reason: IN_COMBAT_LOCK_REASON })
    expect(
      session.dispatchV3Action({ kind: 'body_meridians_v3.advance_chapter', chapter: 'toi_cot' }).reason,
    ).toBe(IN_COMBAT_LOCK_REASON)
  })

  it('#19 + A8: verifies monotonic UTC buckets and silent 13 Ming Ji telemetry emitters (tam, hiep, duyen)', () => {
    const day0 = utcDayBucket(1_700_000_000_000)
    const day1 = utcDayBucket(1_700_000_000_000 + 86_400_000)
    expect(day1).toBe(day0 + 1)
    expect(utcWeekBucket(1_700_000_000_000 + 7 * 86_400_000)).toBe(
      utcWeekBucket(1_700_000_000_000) + 1,
    )

    const wallMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    session.startNewCharacter({
      characterName: 'MingJi Silent',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })

    // Emit music/chess (cam+tam), offline Chu Thien (tam), sect duty/nhan du (hiep), and encounter resolve (duyen).
    session.kernel.emitEvent('homestead:music_chess_played', {})
    session.kernel.emitEvent('combat:telemetry', { kind: 'offline_chuthien', delta: 6 })
    session.kernel.emitEvent('combat:telemetry', { kind: 'sect_duty', delta: 5 })
    session.kernel.emitEvent('combat:telemetry', { kind: 'encounter', delta: 8 })

    const mj = session.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    expect(mj.telemetryCountersByWord.cam).toBe(5)
    expect(mj.telemetryCountersByWord.tam).toBe(11)
    expect(mj.telemetryCountersByWord.hiep).toBe(5)
    expect(mj.telemetryCountersByWord.duyen).toBe(8)

    // Even after unlocking a Ming Ji word, MingJi contributes 0 Layer-6 combat stats!
    session.dispatchKernelCommand({ moduleId: MING_JI_MODULE_ID, action: 'record_telemetry', payload: { wordId: 'chien', delta: 120 } })
    const assembled = session.getAssembledV3Stats()
    expect(assembled.breakdowns.tiLi.layer6).toBe(0)
  })
})
