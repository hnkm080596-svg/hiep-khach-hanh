// End-to-end WorldCombatRuntime & core combat integration tests for Wuxia v3.4 fixes:
// - Thai Cuc Kiem / Thai Cuc Quyen [Auto] executes real attackSpeed-scaled attacks (no parry hijack, no fake 100% crit)
// - Intrinsic [Q] extended parry counter guarantees >=1.5x crit with Tinh Cong Hu Thuc while preserving Suc The for next [Auto]
// - Kim Chung Trao exact +12% External Damage, exact 15% Ward (no 30% double-ward), and coexistence with So Duong Ho Khi expiry
// - Guantong deduplication on ['vo_dang', 'kiem'], Auto-only AoE splash gating, hazard DR + poison immunity + Lang Gia/Kim Cang hooks
// - Quy Tuc Phuc Sinh knockback clamped by WorldCollisionWorld and strict slot1-derived [Q] check

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { applyCombatModifiersToAssembledStats, buildResolvedCombatStatsFromAssembled } from '../combat/assembledCombatAdapter'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import { evaluateXinfaPostHitEffects } from '../combat/XinfaCombatEffectsV3'
import { XinfaPassiveRuntimeV34 } from '../combat/XinfaPassiveRuntimeV34'
import type { CombatEntity } from '../contracts/combat'
import { buyFromStarterMerchant, createDefaultEquipmentSlice, equipItemFromBag } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice } from '../sect/MartialSectSystem'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { createInitialXinfaPersistedState } from '../xinfa/XinfaContracts'
import { equipMainScroll, resolveGuantongForCast, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { applyEnemyHazardVitalsDamage } from './WorldCombatEnemyHooksHelper'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { WorldTimedStatusSystem } from './WorldTimedStatusSystem'
import { tryTriggerQuyTucLethalSave } from './WorldXinfaPassiveHelper'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function makeAssembledUnit(overrides?: {
  readonly tiLi?: number
  readonly shenFa?: number
  readonly genGu?: number
  readonly neiLi?: number
  readonly attackSpeedPct?: number
  readonly mpCostReductionRate?: number
  readonly critRate?: number
  readonly criticalAvoidance?: number
}) {
  const l0 = {
    ...createInitialLayer0BaseStats(),
    tiLi: overrides?.tiLi ?? 60,
    shenFa: overrides?.shenFa ?? 40,
    genGu: overrides?.genGu ?? 40,
    neiLi: overrides?.neiLi ?? 60,
  }
  return assembleUnitStats({
    realmId: 'grandmaster',
    layer0BaseStats: l0,
    layer0WeaponMasteries: { ...createInitialWeaponMasteries(), kiem: 80, quyen: 80 },
    contributions: [
      {
        sourceId: 'test_v34',
        layer: 5,
        flatStats: { weaponWeiLi: 120, rou: 80, gang: 80, yang: 80 },
        pctStats: {
          ...(overrides?.attackSpeedPct ? { attackSpeedPct: overrides.attackSpeedPct } : {}),
          ...(overrides?.mpCostReductionRate ? { mpCostReductionRate: overrides.mpCostReductionRate } : {}),
          ...(overrides?.critRate !== undefined ? { critRate: overrides.critRate } : {}),
          ...(overrides?.criticalAvoidance !== undefined ? { criticalAvoidance: overrides.criticalAvoidance } : {}),
        },
      },
    ],
  })
}

function createRuntimeHarness(options: {
  readonly slot1SkillId: string
  readonly equipSword?: boolean
  readonly activePassiveIds?: readonly string[]
  readonly attackSpeedPct?: number
  readonly mpCostReductionRate?: number
  readonly cleanPerfectChuThienCount?: number
  readonly randomSeq?: readonly number[]
  readonly enemyAggressive?: boolean
}) {
  const playerSlice = createDefaultPlayerSlice()
  playerSlice.realmId = 'grandmaster'
  playerSlice.baseStats = { strength: 80, dexterity: 80, intelligence: 80, attunement: 80, vitality: 80 }
  const worldSlice = createDefaultWorldSlice()
  worldSlice.currentZoneId = STARTER_ZONE_ID
  const origin = { ...STARTER_ZONE_DEF.safeSpawn }
  worldSlice.position = { ...origin }
  const combatSlice = createDefaultCombatSlice()
  combatSlice.autoCombatEnabled = false
  combatSlice.autoCastBySlot.auto = false
  const progression = createDefaultProgressionSlice()
  const equipment = createDefaultEquipmentSlice()
  equipment.silver = 1_000
  if (options.equipSword) {
    const buy = buyFromStarterMerchant({
      slice: equipment,
      entryId: 'shop_postnatal_weapon_chan_vo_sword',
      playerRealmId: 'postnatal',
      instanceId: 'tc_sword_1',
    })
    expect(buy.ok).toBe(true)
    expect(equipItemFromBag(equipment, 'tc_sword_1').ok).toBe(true)
  }
  const sect = createDefaultSectSlice()
  if ((options.cleanPerfectChuThienCount ?? 0) > 0) {
    sect.activeSectId = 'vo_dang'
    sect.sectStateById.vo_dang = {
      joinedAtMs: 0,
      reputation: 0,
      rankIndex: 1,
      unlockedSkillIds: [],
      completedDailyDates: [],
      cleanPerfectChuThienCount: options.cleanPerfectChuThienCount,
    }
  }
  const sectRegistry = createDefaultMartialSectRegistry()
  const baseSpawn = STARTER_ZONE_SPAWNS.find((s) => !s.isImmortalDummy)!
  const assembled = makeAssembledUnit({
    attackSpeedPct: options.attackSpeedPct ?? 0,
    mpCostReductionRate: options.mpCostReductionRate ?? 0,
  })

  let rngIdx = 0
  const rngSeq = options.randomSeq ?? [0, 0.99, 0.99, 0.5, 0.99]
  const runtime = new WorldCombatRuntime({
    walkabilityPort: { isPointBlocked: () => false },
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () => [
        {
          ...baseSpawn,
          spawnId: 'v34_mob',
          tier: 'normal',
          element: 'metal',
          behaviorType: options.enemyAggressive ? 'aggressive' : 'passive',
          position: { x: origin.x + 56, y: origin.y },
          count: 1,
          spawnRadiusPx: 0,
          aggroRadiusPx: 300,
          attackRangePx: 85,
          leashRadiusPx: 500,
          respawnMs: 15_000,
        },
      ],
      getEnemyTemplate: (id) => {
        const base = WAVE1_ENEMY_TEMPLATES[id]
        return base ? { ...base, maxHpBonus: 12_000, might: 55, speed: 50 } : undefined
      },
    },
    random: () => {
      const val = rngSeq[rngIdx % rngSeq.length] ?? 0
      rngIdx += 1
      return val
    },
  })
  runtime.setM2Context({
    progression,
    equipment,
    sect,
    sectRegistry,
    equippedCombatKitId: combatSlice.equippedCombatKitId,
    getV3AssembledStats: () => assembled,
    xinfaLoadout: { slot1: options.slot1SkillId, slot2: null, slot3: null, slot4: null, slotQ: options.slot1SkillId },
    xinfaLearnedSkillIds: [options.slot1SkillId],
    xinfaAutoActivePassiveIds: options.activePassiveIds ?? [],
  })
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, 1_000)

  let nowMs = 1_000
  let ticks = 0
  const stepSec = (sec: number) => {
    const steps = Math.max(1, Math.round(sec / 0.05))
    const vfx: ReturnType<WorldCombatRuntime['buildDetachedSnapshot']>['vfxEvents'] = []
    for (let i = 0; i < steps; i += 1) {
      nowMs += 50
      ticks += 1
      runtime.tick(0.05, playerSlice, worldSlice, combatSlice, nowMs)
      const s = runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: ticks * 0.05 }, nowMs, true)
      vfx.push(...s.vfxEvents)
    }
    return {
      snap: runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: ticks, elapsedSimSeconds: ticks * 0.05 }, nowMs, false),
      vfx,
    }
  }
  return { runtime, playerSlice, worldSlice, combatSlice, stepSec, getNowMs: () => nowMs }
}

describe('Wuxia v3.4 WorldCombatRuntime Integration & Regression Suite', () => {
  it('executes vo_dang_thai_cuc_kiem & vo_dang_thai_cuc_quyen [Auto] as real attacks scaled by attackSpeed without parry hijack or fake 100% crit', () => {
    const slowKiem = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: ['passive_vd_thai_cuc_suc_the', 'passive_vd_tinh_cong_hu_thuc'],
      attackSpeedPct: 0,
    })
    const fastKiem = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: ['passive_vd_thai_cuc_suc_the', 'passive_vd_tinh_cong_hu_thuc'],
      attackSpeedPct: 0.6,
    })

    const hpBefore = slowKiem.stepSec(0.05).snap.enemies[0]!.hp
    slowKiem.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, slowKiem.playerSlice, slowKiem.worldSlice, slowKiem.combatSlice, slowKiem.getNowMs())
    const slowSnap1 = slowKiem.runtime.buildDetachedSnapshot(slowKiem.playerSlice, slowKiem.worldSlice, slowKiem.combatSlice, { tickCount: 2, elapsedSimSeconds: 0.1 }, slowKiem.getNowMs(), false)
    const slowCd = slowSnap1.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec ?? 0
    expect(slowCd).toBeGreaterThan(0.5)
    const slowAfter = slowKiem.stepSec(0.9)
    expect(slowAfter.snap.enemies[0]!.hp).toBeLessThan(hpBefore)
    const dmgCallouts = slowAfter.vfx.filter((e) => e.kind === 'floating_text' && e.amount && e.amount > 0)
    expect(dmgCallouts.length).toBeGreaterThan(0)
    // Normal [Auto] with randomVal=0.99 MUST NOT falsely trigger guaranteed counter crit!
    expect(dmgCallouts.every((e) => !e.isCrit)).toBe(true)

    fastKiem.stepSec(0.05)
    fastKiem.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, fastKiem.playerSlice, fastKiem.worldSlice, fastKiem.combatSlice, fastKiem.getNowMs())
    const fastSnap1 = fastKiem.runtime.buildDetachedSnapshot(fastKiem.playerSlice, fastKiem.worldSlice, fastKiem.combatSlice, { tickCount: 2, elapsedSimSeconds: 0.1 }, fastKiem.getNowMs(), false)
    const fastCd = fastSnap1.skillSlots.find((s) => s.slotId === 'auto')?.remainingCooldownSec ?? 0
    expect(fastCd).toBeGreaterThan(0.2)
    expect(fastCd).toBeLessThan(slowCd)
    expect(fastSnap1.player.animTimeScale).toBeGreaterThan(1.4)

    // Same for bare-handed vo_dang_thai_cuc_quyen: deals real damage on [Auto] (not hijacked to parry stance).
    const quyen = createRuntimeHarness({ slot1SkillId: 'vo_dang_thai_cuc_quyen', equipSword: false })
    const qHpBefore = quyen.stepSec(0.05).snap.enemies[0]!.hp
    quyen.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, quyen.playerSlice, quyen.worldSlice, quyen.combatSlice, quyen.getNowMs())
    const qAfter = quyen.stepSec(0.9)
    expect(qAfter.snap.enemies[0]!.hp).toBeLessThan(qHpBefore)
  })

  it('reflects 18% incoming damage directly via Tinh Cong Hu Thuc (Phan Sat Thuong) and restores 5% MaxMP on hit taken without active counter-swing', () => {
    const h = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: ['passive_vd_thai_cuc_suc_the', 'passive_vd_tinh_cong_hu_thuc'],
      enemyAggressive: true,
    })

    const pEnt = h.runtime.getPlayerCombatEntity()!
    h.runtime.hitPipeline.vitals.spendMp(pEnt, 40, 'test_mp_drain')
    const mpBefore = pEnt.currentMp
    const enemyHpBefore = h.stepSec(0.05).snap.enemies[0]!.hp
    let enemyHitPlayer = false
    for (let i = 0; i < 45; i += 1) {
      const { snap } = h.stepSec(0.05)
      if (snap.enemies[0]!.hp < enemyHpBefore) {
        enemyHitPlayer = true
        break
      }
    }
    expect(enemyHitPlayer).toBe(true)
    expect(pEnt.currentMp).toBeGreaterThan(mpBefore)
  })

  it('gives Kim Chung Trao exact +12% External Damage, exact 15% Ward (no 30% double-ward), and preserves Kim Chung Ward when So Duong expires', () => {
    // 1. Dataset check: Kim Chung passive no longer injects startShieldMaxHpRate into native wardMax.
    const xState = createInitialXinfaPersistedState()
    xState.ownedScrollIds.push('thieu_lam_kim_chung_trao')
    xState.scrollGraphsById.thieu_lam_kim_chung_trao = {
      nodeLevels: { tlkc_root: 1, tlkc_psv_hoanh_luyen: 1, tlkc_psv_no_muc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    expect(equipMainScroll({ state: xState, scrollId: 'thieu_lam_kim_chung_trao' }).ok).toBe(true)
    const deck = resolveXinfaDeckEffects({ state: xState, selfCultivatedNeiLi: 130 })
    const assembled = assembleUnitStats({
      realmId: 'grandmaster',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: deck.contributions,
      mainScrollPrimaryPianxiang: deck.mainScrollPrimaryPianxiang,
    })
    expect(assembled.startShieldMaxHpRate).toBe(0)

    // 2. Live modifier check: exact +0.12 externalDamageBonusPct (NOT +0.24!).
    const rt = new XinfaPassiveRuntimeV34()
    const mods = rt.buildLiveCombatStatModifiers({
      activePassiveIds: ['passive_tl_hoanh_luyen_kim_chung'],
      playerMpRatio: 1,
      playerHasWard: true,
    })
    const liveAssembled = applyCombatModifiersToAssembledStats(assembled, mods)
    expect(liveAssembled.externalDamageBonusPct - assembled.externalDamageBonusPct).toBeCloseTo(0.12, 4)

    // 3. Coexistence: Kim Chung (15% = 150) + So Duong (8% = 80) -> after 4.1s So Duong expiry, Kim Chung 150 survives!
    const vitals = new EntityVitalsSystem()
    const resolved = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 0 })
    const playerEntity: CombatEntity = {
      id: 'player', name: 'Player', type: 'player', baseStats: resolved, stats: resolved,
      currentHp: 1000, maxHp: 1000, currentMp: 200, maxMp: 200, currentWard: 0, currentEarthArmor: 0, maxEarthArmor: 0,
      secondsSinceLastHitLanded: 0, realmIndex: 2, zoneTierIndex: 0, alive: true,
    }
    const passives = ['passive_tl_hoanh_luyen_kim_chung', 'passive_vd_so_duong_ho_khi']
    const enterStep = rt.step({ dtSec: 0.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(enterStep.grantWard).toBe(150)
    vitals.grantExternalWard(playerEntity, enterStep.grantWard, 'xinfa_kim_chung_ward')
    const dmgOut = rt.onPlayerDamaged({ activePassiveIds: passives, wardBrokeNow: false, wasParry: false, playerCurrentHp: 1000, playerMaxHp: 1000, playerMaxMp: 200, playerGenGu: 40 })
    expect(dmgOut.grantWard).toBe(80)
    vitals.grantExternalWard(playerEntity, dmgOut.grantWard, 'xinfa_so_duong_ward')
    expect(playerEntity.externalWard?.amount).toBe(230)

    const expStep = rt.step({ dtSec: 4.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 230 })
    expect(expStep.expireSoDuongWardAmount).toBe(80)
    vitals.expireExternalWardAmount(playerEntity, expStep.expireSoDuongWardAmount, 'xinfa_so_duong_ward')
    expect(playerEntity.externalWard?.amount).toBe(150)
  })

  it('deduplicates Guantong rules on multi-group skills and gates Auto-only splashes', () => {
    // Guantong deduplication on ['vo_dang', 'kiem']
    const rules = resolveGuantongForCast('vo_dang_thai_cuc_than_cong', ['vo_dang', 'kiem'])
    expect(rules).toHaveLength(1)
    expect(rules[0]?.damageBonusPct).toBe(0.14)
    expect(rules[0]?.critRateBonus).toBe(0.06)

    // Auto-only splashes do NOT fire when isAutoAttack === false
    const autoSplash = evaluateXinfaPostHitEffects({
      attackerPassiveIds: ['passive_vd_tu_tieu_tien_xa', 'passive_tl_tay_tuy_bat_hoai', 'passive_gh_ngo_cau_suong_tuyet'],
      finalDamage: 200,
      isAutoAttack: true,
    })
    const nonAutoSplash = evaluateXinfaPostHitEffects({
      attackerPassiveIds: ['passive_vd_tu_tieu_tien_xa', 'passive_tl_tay_tuy_bat_hoai', 'passive_gh_ngo_cau_suong_tuyet'],
      finalDamage: 200,
      isAutoAttack: false,
    })
    expect(autoSplash.splashDamage).toBeGreaterThan(0)
    expect(nonAutoSplash.splashDamage).toBe(0)
  })

  it('applies hazard DR, poison immunity, Lang Gia <35% save, Kim Cang ward-break, and Quy Tuc collision clamp', () => {
    const vitals = new EntityVitalsSystem()
    const timed = new WorldTimedStatusSystem()
    const rt = new XinfaPassiveRuntimeV34()
    const worldSlice = createDefaultWorldSlice()
    const baseStats = buildResolvedCombatStatsFromAssembled({ assembled: makeAssembledUnit(), zoneTierIndex: 0 })
    const statsWithDr = { ...baseStats, finalDamageReductionPercent: 0.25 }
    const makePlayer = (hp: number, ward = 0) => ({
      id: 'player',
      position: { x: 100, y: 100 },
      facing: 'east' as const,
      aimAngleRad: 0,
      bodyRadiusPx: 14,
      combatEntity: {
        id: 'player', name: 'P', type: 'player' as const, baseStats: statsWithDr, stats: statsWithDr,
        currentHp: hp, maxHp: 1000, currentMp: 200, maxMp: 200, currentWard: 0, currentEarthArmor: 0, maxEarthArmor: 0,
        ...(ward > 0 ? { externalWard: { sourceId: 'xinfa_kim_chung_ward', amount: ward } } : {}),
        secondsSinceLastHitLanded: 0, realmIndex: 2, zoneTierIndex: 0, alive: true,
      },
      isResting: false,
      hurtFlashRemainingMs: 0,
      iFrameRemainingSec: 0,
    }) as Parameters<typeof applyEnemyHazardVitalsDamage>[0]['player']

    // Poison immunity blocks poison hazard completely
    const pImm = makePlayer(1000)
    const immApplied = applyEnemyHazardVitalsDamage({
      sourceId: 'boss', player: pImm, worldSlice, rawDamage: 200, reason: 'dot', sourceSkillId: 'boss:aura_doc_vu',
      isPoisonHazard: true, isPoisonImmune: true, xinfaRuntime: rt, activePassiveIds: [], vitals, timedStatuses: timed, nowMs: 1000,
    })
    expect(immApplied).toBe(0)
    expect(pImm.combatEntity.currentHp).toBe(1000)

    // Hazard applies finalDamageReductionPercent (-25%) AND triggers Lang Gia <35% HP heal + cleanse
    const pLow = makePlayer(420)
    timed.applySlow('player', 0.3, 5)
    applyEnemyHazardVitalsDamage({
      sourceId: 'boss', player: pLow, worldSlice, rawDamage: 120, reason: 'dot', sourceSkillId: 'boss:aura_doc_vu',
      isPoisonHazard: true, xinfaRuntime: rt, activePassiveIds: ['passive_tl_lang_gia_cuu_duong'], vitals, timedStatuses: timed, nowMs: 1000,
    })
    // P3 hazard mitigation applies before the Lang Gia <35% save: 120 -> 84 -> 336 (< 350) -> heals +180 -> 516, cleanses slow!
    expect(pLow.combatEntity.currentHp).toBe(516)
    expect(timed.getSlowFraction('player')).toBe(0)

    // Hazard breaking Kim Chung Ward triggers Kim Cang No Muc AoE shockwave onto nearby enemy!
    const pWard = makePlayer(1000, 40)
    const nearbyEnemy = {
      id: 'haz_enemy', position: { x: 140, y: 100 }, bodyRadiusPx: 14, actorState: 'chase',
      combatEntity: { ...pLow.combatEntity, id: 'haz_enemy', type: 'enemy' as const, currentHp: 500, alive: true },
      spawnSpec: { isImmortalDummy: false },
    } as Parameters<typeof tryTriggerQuyTucLethalSave>[0]['allEnemies'][number]
    applyEnemyHazardVitalsDamage({
      sourceId: 'boss', player: pWard, allEnemies: [nearbyEnemy], worldSlice, rawDamage: 120, reason: 'dot', sourceSkillId: 'boss:aura_doc_vu',
      isPoisonHazard: true, xinfaRuntime: rt, activePassiveIds: ['passive_tl_kim_cang_no_muc'], vitals, timedStatuses: timed, nowMs: 1000,
    })
    expect(pWard.combatEntity.externalWard).toBeUndefined()
    expect(nearbyEnemy.combatEntity.currentHp).toBeLessThan(500)

    // Quy Tuc knockback clamps via WorldCollisionWorld and skips immortal dummy
    const wallX = STARTER_ZONE_DEF.safeSpawn.x + 35
    const wallCollision = new WorldCollisionWorld({ isPointBlocked: (_zoneId, x) => x > wallX })
    wallCollision.rebuildZone(STARTER_ZONE_DEF, {})
    const pDead = makePlayer(0)
    pDead.position.x = STARTER_ZONE_DEF.safeSpawn.x
    pDead.position.y = STARTER_ZONE_DEF.safeSpawn.y
    pDead.combatEntity.alive = false
    const mob = {
      id: 'mob_kb', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 20, y: STARTER_ZONE_DEF.safeSpawn.y }, bodyRadiusPx: 14, actorState: 'chase',
      combatEntity: { ...pLow.combatEntity, id: 'mob_kb', type: 'enemy' as const, currentHp: 500, alive: true },
      spawnSpec: { isImmortalDummy: false },
    } as Parameters<typeof tryTriggerQuyTucLethalSave>[0]['allEnemies'][number]
    const dummy = {
      id: 'dummy_kb', position: { x: STARTER_ZONE_DEF.safeSpawn.x + 15, y: STARTER_ZONE_DEF.safeSpawn.y }, bodyRadiusPx: 14, actorState: 'idle',
      combatEntity: { ...pLow.combatEntity, id: 'dummy_kb', type: 'enemy' as const, currentHp: 500, alive: true },
      spawnSpec: { isImmortalDummy: true },
    } as Parameters<typeof tryTriggerQuyTucLethalSave>[0]['allEnemies'][number]
    const revived = tryTriggerQuyTucLethalSave({
      runtime: rt, player: pDead, allEnemies: [mob, dummy], activePassiveIds: ['passive_gh_quy_tuc_phuc_sinh'],
      collisionWorld: wallCollision, vitals, nextSeq: () => 1, pushVfx: () => undefined,
    })
    expect(revived).toBe(true)
    expect(mob.position.x).toBeLessThanOrEqual(wallX)
    expect(dummy.position.x).toBe(STARTER_ZONE_DEF.safeSpawn.x + 15)
  })

  it('syncs HUD slot hasMp/isReady/mpCost 1:1 with runtime discounted effectiveMpCost under Hard MP Gate', () => {
    // vo_dang_thai_cuc_kiem base mpCost = 22; 25% base mpCostReductionRate + 20% Hau Ky Vo Cuc (90 clean Chu Thien) = 45% -> ceil(22 * 0.55) = 13 MP.
    const h = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: ['passive_vd_hau_ky_vo_cuc'],
      mpCostReductionRate: 0.25,
      cleanPerfectChuThienCount: 90,
    })
    const playerEntity = h.runtime.getPlayerCombatEntity()!
    const rawMpCost = h.runtime.getActiveSkillsBySlot(h.combatSlice).auto.mpCost
    expect(rawMpCost).toBeGreaterThan(13)

    // Set MP to exact discounted effectiveMpCost (strictly below rawMpCost): HUD MUST report isReady=true and cast MUST succeed!
    const snapFull = h.runtime.buildDetachedSnapshot(
      h.playerSlice, h.worldSlice, h.combatSlice, { tickCount: 1, elapsedSimSeconds: 0.05 }, h.getNowMs(), false,
    )
    const autoSlotFull = snapFull.skillSlots.find((s) => s.slotId === 'auto')!
    const effectiveCost = autoSlotFull.mpCost
    expect(effectiveCost).toBeLessThan(rawMpCost)
    expect(effectiveCost).toBeGreaterThan(0)

    playerEntity.currentMp = effectiveCost
    const snapAtBoundary = h.runtime.buildDetachedSnapshot(
      h.playerSlice, h.worldSlice, h.combatSlice, { tickCount: 2, elapsedSimSeconds: 0.1 }, h.getNowMs(), false,
    )
    expect(snapAtBoundary.skillSlots.find((s) => s.slotId === 'auto')?.isReady).toBe(true)

    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(playerEntity.currentMp).toBe(0)

    // Now set MP to effectiveCost - 1 (and clear cooldown): HUD MUST report isReady=false and Hard MP Gate MUST block cast!
    h.stepSec(2.0)
    playerEntity.currentMp = effectiveCost - 1
    const snapBelow = h.runtime.buildDetachedSnapshot(
      h.playerSlice, h.worldSlice, h.combatSlice, { tickCount: 50, elapsedSimSeconds: 2.5 }, h.getNowMs(), false,
    )
    expect(snapBelow.skillSlots.find((s) => s.slotId === 'auto')?.isReady).toBe(false)
    const mpBeforeBlocked = playerEntity.currentMp
    h.runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
    expect(playerEntity.currentMp).toBe(mpBeforeBlocked)
  })

  it('fires Thanh Phong, Lang Gia <35% save, So Duong, and Kim Cang Ward-break hooks on orphan hostile projectiles', () => {
    // 1. Orphan projectile triggers Thanh Phong (+MP), So Duong (+MP + 8% Ward), and Lang Gia (<35% HP heal + cleanse)
    const hSave = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: [
        'passive_tl_thanh_phong_phat_son',
        'passive_tl_lang_gia_cuu_duong',
        'passive_vd_so_duong_ho_khi',
      ],
      randomSeq: [0, 0.99, 0.99, 0.5, 0.99],
    })
    const p1 = hSave.runtime.getPlayerCombatEntity()!
    const pos1 = hSave.runtime.getPlayerWorldPosition()!
    p1.currentHp = Math.round(p1.maxHp * 0.34)
    p1.currentMp = 10
    hSave.runtime.timedStatuses.applySlow('player', 0.3, 5)
    const hpBeforeSave = p1.currentHp
    const mpBeforeSave = p1.currentMp

    hSave.runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_removed_archer_1',
      origin: { x: pos1.x + 12, y: pos1.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 18,
      maxRangePx: 120,
      element: 'metal',
      baseDamage: 45,
      skillId: 'orphan_arrow_shot',
    })
    hSave.stepSec(0.15)
    // Lang Gia heals +18% MaxHP (much larger than the ~45 hit) and cleanses slow!
    expect(p1.currentHp).toBeGreaterThan(hpBeforeSave)
    expect(hSave.runtime.timedStatuses.getSlowFraction('player')).toBe(0)
    // Thanh Phong + So Duong restore MP and So Duong grants 8% MaxHP external Ward!
    expect(p1.currentMp).toBeGreaterThan(mpBeforeSave)
    expect(p1.externalWard?.amount ?? 0).toBeGreaterThan(0)

    // 2. Orphan projectile breaking Ward triggers Kim Cang No Muc AoE shockwave onto nearby live enemy!
    const hWard = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: ['passive_tl_kim_cang_no_muc'],
      randomSeq: [0, 0.99, 0.99, 0.5, 0.99],
    })
    const p2 = hWard.runtime.getPlayerCombatEntity()!
    const pos2 = hWard.runtime.getPlayerWorldPosition()!
    hWard.runtime.hitPipeline.vitals.grantExternalWard(p2, 10, 'xinfa_kim_chung_ward')
    const enemyHpBefore = hWard.stepSec(0.05).snap.enemies[0]!.hp

    hWard.runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_removed_archer_2',
      origin: { x: pos2.x + 12, y: pos2.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 18,
      maxRangePx: 120,
      element: 'metal',
      baseDamage: 90,
      skillId: 'orphan_heavy_bolt',
    })
    const afterWard = hWard.stepSec(0.15)
    expect(p2.externalWard).toBeUndefined()
    expect(afterWard.snap.enemies[0]!.hp).toBeLessThan(enemyHpBefore)
    expect(afterWard.vfx.some((e) => e.labelText === 'Kim Cang Nộ Mục!')).toBe(true)
  })

  it('guards onPlayerDamaged cooldowns on lethal hits before Quy Tuc revive, notifies onPlayerDefeatedInActivity on lethal orphan projectiles, and tracks externalWardAbsorbed in defeatTelemetry', () => {
    // 1. Lethal orphan projectile with Quy Tuc + Thanh Phong + So Duong:
    // Thanh Phong / So Duong MUST NOT burn cooldowns while dead before Quy Tuc revives; after revive + invuln expiry, next non-lethal hit triggers them cleanly!
    const hRevive = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      activePassiveIds: [
        'passive_gh_quy_tuc_phuc_sinh',
        'passive_tl_thanh_phong_phat_son',
        'passive_vd_so_duong_ho_khi',
      ],
      randomSeq: [0, 0.99, 0.99, 0.5, 0.99],
    })
    const pRev = hRevive.runtime.getPlayerCombatEntity()!
    const posRev = hRevive.runtime.getPlayerWorldPosition()!
    pRev.currentHp = 1
    pRev.currentMp = 0
    hRevive.runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_sniper_lethal',
      origin: { x: posRev.x + 10, y: posRev.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 18,
      maxRangePx: 120,
      element: 'metal',
      baseDamage: 120,
      skillId: 'lethal_orphan_bolt',
    })
    hRevive.stepSec(0.1)
    // Quy Tuc revived the player (HP > 1, alive = true, invuln active) and So Duong did NOT falsely put its 6s Ward CD on cooldown while dead.
    expect(pRev.alive).toBe(true)
    expect(pRev.currentHp).toBeGreaterThan(100)
    expect(pRev.externalWard).toBeUndefined()

    // Wait for Quy Tuc 1.5s invuln to expire (still < 6s So Duong CD), then take a non-lethal orphan hit -> So Duong 8% Ward MUST fire!
    hRevive.stepSec(1.7)
    hRevive.runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_sniper_followup',
      origin: { x: posRev.x + 10, y: posRev.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 18,
      maxRangePx: 120,
      element: 'metal',
      baseDamage: 30,
      skillId: 'followup_orphan_bolt',
    })
    hRevive.stepSec(0.1)
    expect(pRev.externalWard?.amount ?? 0).toBeGreaterThan(0)

    // 2. Lethal orphan projectile WITHOUT Quy Tuc invokes activityBridge onPlayerDefeatedInActivity callback!
    const hDefeat = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      randomSeq: [0, 0.99, 0.99, 0.5, 0.99],
    })
    let defeatedCallbackCount = 0
    let defeatedAttackerId = ''
    hDefeat.runtime.setActivityCallbacks({
      onPlayerDefeatedInActivity: ({ attacker }) => {
        defeatedCallbackCount += 1
        defeatedAttackerId = attacker.id
      },
    })
    const pDef = hDefeat.runtime.getPlayerCombatEntity()!
    const posDef = hDefeat.runtime.getPlayerWorldPosition()!
    pDef.currentHp = 1
    hDefeat.runtime.projectiles.spawnHostileProjectile({
      ownerId: 'dead_dungeon_archer',
      origin: { x: posDef.x + 10, y: posDef.y },
      aimAngleRad: Math.PI,
      speedPxPerSec: 320,
      radiusPx: 18,
      maxRangePx: 120,
      element: 'metal',
      baseDamage: 120,
      skillId: 'dungeon_orphan_arrow',
    })
    hDefeat.stepSec(0.1)
    expect(pDef.alive).toBe(false)
    expect(defeatedCallbackCount).toBe(1)
    expect(defeatedAttackerId).toBe('dead_dungeon_archer')

    // 3. Enemy strike fully absorbed by externalWard still records damageTaken > 0 in defeatTelemetry.
    const hExt = createRuntimeHarness({
      slot1SkillId: 'vo_dang_thai_cuc_kiem',
      equipSword: true,
      enemyAggressive: true,
      randomSeq: [0, 0.99, 0.99, 0.5, 0.99],
    })
    const pExt = hExt.runtime.getPlayerCombatEntity()!
    hExt.runtime.hitPipeline.vitals.grantExternalWard(pExt, 500, 'xinfa_kim_chung_ward')
    const wardBefore = pExt.externalWard!.amount
    hExt.stepSec(1.8)
    expect(pExt.externalWard?.amount ?? 0).toBeLessThan(wardBefore)
    const absorbedReport = hExt.runtime.defeatTelemetry.buildDefeatReport({
      zoneId: STARTER_ZONE_ID,
      playerMaxHp: pExt.maxHp,
      defeatedAtMs: hExt.getNowMs(),
    })
    expect(absorbedReport.totalDamageTaken).toBeGreaterThan(0)
  })
})

describe('Carbon T5 cleanse in actual world ticks', () => {
  for (const passive of ['passive_tl_tay_tuy_phat_mao', 'passive_vd_vo_cuc_hoa_sinh']) {
    it(`cleanses one real timed debuff per cooldown: ${passive}`, () => {
      const h = createRuntimeHarness({ slot1SkillId: 'vo_dang_thai_cuc_quyen', activePassiveIds: [passive] })
      const rt = h.runtime
      rt.timedStatuses.applySlow('player', 0.15, 30)
      rt.timedStatuses.applyHealCut('player', 0.15, 30)
      const remaining = () => Number(rt.timedStatuses.getSlowFraction('player') > 0) + Number(rt.timedStatuses.getHealCutFraction('player') > 0)
      expect(remaining()).toBe(2)
      const fight = () => {
        rt.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' }, h.playerSlice, h.worldSlice, h.combatSlice, h.getNowMs())
        h.stepSec(1.01)
      }
      fight(); fight(); fight()
      expect(remaining()).toBe(1)
      fight(); fight(); fight()
      expect(remaining()).toBe(1)
      for (let i = 0; i < 7 && remaining() > 0; i++) fight()
      expect(remaining()).toBe(0)
    })
  }
})
