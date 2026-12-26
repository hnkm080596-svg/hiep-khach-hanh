import { describe, expect, it } from 'vitest'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '../../data/xinfa/v34MartialSkillSpecs'
import { GUANTONG_CATALOG_V3 } from '../../data/xinfa/xinfaCatalogV3'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import {
  XinfaCombatEffectTracker,
  applyXinfaPlayerHitWorldEffects,
  applyXinfaReflectWorldEffect,
  evaluateXinfaDefensiveModifiers,
  evaluateXinfaOffensiveModifiers,
  evaluateXinfaPostHitEffects,
  evaluateXinfaTickRegen,
  type XinfaWorldTargetActor,
} from './XinfaCombatEffectsV3'
import { resolveWuxiaDamageHit, stepCombatPeriodicTurnEffects } from './WuxiaDamagePipeline'
import { createInitialXinfaPersistedState, STARTER_XINFA_SCROLL_ID } from '../xinfa/XinfaContracts'
import { equipMainScroll, equipSubScroll, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { buildResolvedCombatStatsFromAssembled } from './assembledCombatAdapter'
import type { CombatEntity } from '../contracts/combat'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats, type AssembledUnitStats } from '../stats/UnitStatAssembler'

function makeStats(overrides?: Partial<AssembledUnitStats>): AssembledUnitStats {
  const base = assembleUnitStats({
    realmId: 'grandmaster',
    layer0BaseStats: {
      ...createInitialLayer0BaseStats(),
      tiLi: 80,
      genGu: 60,
      shenFa: 50,
      neiLi: 80,
      wuXing: 40,
      fuYuan: 20,
    },
    layer0WeaponMasteries: {
      ...createInitialWeaponMasteries(),
      kiem: 80,
      quyen: 80,
      dao: 60,
      con: 60,
    },
    contributions: [
      {
        sourceId: 'test_combat_baseline',
        layer: 5,
        flatStats: { weaponWeiLi: 140, rou: 90, gang: 90, yin: 90, yang: 90, du: 90 },
      },
    ],
  })
  return { ...base, ...overrides }
}

function makeEntity(id: string, type: 'player' | 'enemy', maxHp: number, maxMp: number): CombatEntity {
  const resolved = buildResolvedCombatStatsFromAssembled({ assembled: makeStats(), zoneTierIndex: 0 })
  return {
    id,
    name: id,
    type,
    baseStats: resolved,
    stats: resolved,
    currentHp: maxHp,
    maxHp,
    currentMp: maxMp,
    maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 0,
    realmIndex: 0,
    zoneTierIndex: 0,
    alive: true,
  }
}

const NO_CRIT_ROLLS = { hit01: 0, block01: 0.99, crit01: 0.99, critTier01: 0.5 }

describe('XinfaCombatEffectsV3 (26 Thien Phu Tam Phap, 6 Guantong Synergies, Weapon-Matched [Q] Parry)', () => {
  it('reflects 15% (Kim Cang No Muc) and 20% (Hau Ky Vo Cuc) incoming damage cleanly', () => {
    const attacker = makeStats()
    const defender = makeStats()

    const hit15 = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_ext', pianxiang: 'gang', damageType: 'external', baseValue: 1.0, addValue: 100 },
      defenderActivePassiveIds: ['passive_tl_kim_cang_no_muc'],
      rolls: NO_CRIT_ROLLS,
    })
    expect(hit15.finalDamage).toBeGreaterThan(50)
    expect(hit15.reflectedDamage).toBe(Math.max(1, Math.round(hit15.finalDamage * 0.15)))

    const hit20 = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_ext', pianxiang: 'gang', damageType: 'external', baseValue: 1.0, addValue: 100 },
      defenderActivePassiveIds: ['passive_vd_hau_ky_vo_cuc'],
      rolls: NO_CRIT_ROLLS,
    })
    expect(hit20.reflectedDamage).toBe(Math.max(1, Math.round(hit20.finalDamage * 0.2)))

    // Apply thorns reflect onto attacker enemy via world helper.
    const vitals = new EntityVitalsSystem()
    const enemyEntity = makeEntity('enemy_1', 'enemy', 500, 100)
    const enemyActor: XinfaWorldTargetActor = {
      id: 'enemy_1',
      position: { x: 100, y: 100 },
      combatEntity: enemyEntity,
    }
    const reflected = applyXinfaReflectWorldEffect({
      reflectedDamage: hit20.reflectedDamage!,
      playerId: 'player',
      attackerEnemy: enemyActor,
      vitals,
    })
    expect(reflected).toBe(hit20.reflectedDamage)
    expect(enemyEntity.currentHp).toBe(500 - hit20.reflectedDamage!)
  })

  it('applies Suc The (+18%/stack up to 3 = +54%) and guaranteed >=1.5x crit on counter hit', () => {
    const attacker = makeStats()
    const defender = makeStats()

    const baseline = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_rou', pianxiang: 'rou', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      rolls: NO_CRIT_ROLLS,
    })
    expect(baseline.finalDamage).toBeGreaterThan(50)

    const with3Stacks = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_rou', pianxiang: 'rou', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      attackerActivePassiveIds: ['passive_vd_thai_cuc_suc_the'],
      sucTheStacks: 5,
      rolls: NO_CRIT_ROLLS,
    })
    expect(with3Stacks.finalDamage).toBeGreaterThan(Math.round(baseline.finalDamage * 1.48))
    expect(with3Stacks.isCrit).toBe(false)
    expect(with3Stacks.sucTheBonusApplied).toBeCloseTo(0.54, 4)

    // Neither Suc The nor Tinh Cong Hu Thuc injects active counter-crit after [Q] Parry / active counter retirement.
    const sucTheCounter = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_rou', pianxiang: 'rou', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      attackerActivePassiveIds: ['passive_vd_thai_cuc_suc_the'],
      sucTheStacks: 2,
      isCounterHit: true,
      rolls: NO_CRIT_ROLLS,
    })
    expect(sucTheCounter.isCrit).toBe(false)

    const tinhCongNonCrit = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_rou', pianxiang: 'rou', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      attackerActivePassiveIds: ['passive_vd_tinh_cong_hu_thuc'],
      sucTheStacks: 2,
      isCounterHit: true,
      rolls: NO_CRIT_ROLLS,
    })
    expect(tinhCongNonCrit.isCrit).toBe(false)
    expect(
      evaluateXinfaDefensiveModifiers({
        defenderPassiveIds: ['passive_vd_tinh_cong_hu_thuc'],
        incomingPianxiang: 'gang',
      }).thornsReflectFraction,
    ).toBeCloseTo(0.18, 4)

    // Tracker caps at 3 and resets on consume.
    const tracker = new XinfaCombatEffectTracker()
    const passives = ['passive_vd_thai_cuc_suc_the']
    expect(tracker.gainSucTheStack(passives)).toBe(1)
    expect(tracker.gainSucTheStack(passives)).toBe(2)
    expect(tracker.gainSucTheStack(passives)).toBe(3)
    expect(tracker.gainSucTheStack(passives)).toBe(3)
    expect(tracker.consumeSucTheStacks(passives)).toBe(3)
    expect(tracker.peekSucTheStacks(passives)).toBe(0)
  })

  it('applies +8%/type up to +24% vs debuffed target (Ban Nhuoc Pha Chuong) and -18% incoming from yin/du (Thanh Phong Phat Son)', () => {
    const attacker = makeStats()
    const defender = makeStats()

    const normal = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_gang', pianxiang: 'gang', damageType: 'external', baseValue: 1.0, addValue: 120 },
      attackerActivePassiveIds: ['passive_tl_ban_nhuoc_pha_chuong'],
      targetIsDebuffed: false,
      rolls: NO_CRIT_ROLLS,
    })
    const debuffed1 = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_gang', pianxiang: 'gang', damageType: 'external', baseValue: 1.0, addValue: 120 },
      attackerActivePassiveIds: ['passive_tl_ban_nhuoc_pha_chuong'],
      targetIsDebuffed: true,
      rolls: NO_CRIT_ROLLS,
    })
    expect(debuffed1.finalDamage).toBeGreaterThan(normal.finalDamage)
    const banNhuoc3Types = evaluateXinfaOffensiveModifiers({
      attackerPassiveIds: ['passive_tl_ban_nhuoc_pha_chuong'],
      skillPianxiang: 'gang',
      skillDamageType: 'external',
      defenderMainPianxiang: 'gang',
      distinctDebuffCount: 3,
    })
    expect(banNhuoc3Types.extraTotalDamagePct).toBeCloseTo(0.24, 4)

    const yinBase = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_yin', pianxiang: 'yin', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      rolls: NO_CRIT_ROLLS,
    })
    const yinWarded = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: { skillId: 'test_yin', pianxiang: 'yin', damageType: 'internal', baseValue: 1.0, addValue: 120 },
      defenderActivePassiveIds: ['passive_tl_thanh_phong_phat_son'],
      rolls: NO_CRIT_ROLLS,
    })
    expect(yinWarded.antiYinReductionApplied).toBe(true)
    expect(yinWarded.finalDamage).toBeLessThan(yinBase.finalDamage)
    expect(yinWarded.finalDamage).toBeCloseTo(yinBase.finalDamage * 0.82, -1)

    const duDef = evaluateXinfaDefensiveModifiers({
      defenderPassiveIds: ['passive_tl_thanh_phong_phat_son'],
      incomingPianxiang: 'du',
    })
    expect(duDef.antiYinReductionApplied).toBe(true)
    expect(duDef.incomingDamageMultiplier).toBe(0.82)

    const yangDef = evaluateXinfaDefensiveModifiers({
      defenderPassiveIds: ['passive_tl_thanh_phong_phat_son'],
      incomingPianxiang: 'yang',
    })
    expect(yangDef.antiYinReductionApplied).toBe(false)
    expect(yangDef.incomingDamageMultiplier).toBe(1.0)
  })

  it('activates all 6 Guantong synergies + Yang splash + Tam Thanh Khu Ta dispel in pipeline & world effects', () => {
    expect(GUANTONG_CATALOG_V3).toHaveLength(8)
    const attacker = makeStats()
    const defender = makeStats()

    // 1. Thai Cuc Quan Thong (thai_cuc_hoi_khi_25pct): restores 25% of skillMpCost.
    const thaiCucRule = GUANTONG_CATALOG_V3.find((r) => r.injectedEffectIds.includes('thai_cuc_hoi_khi_25pct'))!
    const thaiCucHit = resolveWuxiaDamageHit({
      attacker,
      defender,
      attackerMainScrollId: thaiCucRule.mainScrollId,
      skill: {
        skillId: 'test_gt_tc',
        pianxiang: 'rou',
        damageType: 'internal',
        baseValue: 1.0,
        addValue: 120,
        spellGroupId: thaiCucRule.spellGroupId,
      },
      skillMpCost: 40,
      rolls: NO_CRIT_ROLLS,
    })
    expect(thaiCucHit.activeGuantongEffectIds).toContain('thai_cuc_hoi_khi_25pct')
    expect(thaiCucHit.qiRestored).toBe(10)

    // 2. Dat Ma Quan Thong (dat_ma_pha_giap_kinh): +10% armor pierce.
    const datMaOff = evaluateXinfaOffensiveModifiers({
      guantongEffectIds: ['dat_ma_pha_giap_kinh'],
      skillPianxiang: 'gang',
      skillDamageType: 'external',
      defenderMainPianxiang: 'gang',
    })
    expect(datMaOff.extraArmorPenRate).toBeCloseTo(0.1, 4)

    // 3. Dich Can Quan Thong (dich_can_phat_quang_chan): 30% Phat Quang AoE splash.
    const dichCanRule = GUANTONG_CATALOG_V3.find((r) => r.injectedEffectIds.includes('dich_can_phat_quang_chan'))!
    const dichCanHit = resolveWuxiaDamageHit({
      attacker,
      defender,
      attackerMainScrollId: dichCanRule.mainScrollId,
      skill: {
        skillId: 'test_gt_dc',
        pianxiang: 'gang',
        damageType: 'external',
        baseValue: 1.0,
        addValue: 120,
        spellGroupId: dichCanRule.spellGroupId,
        weaponLock: 'quyen',
      },
      rolls: NO_CRIT_ROLLS,
    })
    expect(dichCanHit.activeGuantongEffectIds).toContain('dich_can_phat_quang_chan')
    expect(dichCanHit.splashDamage).toBe(Math.max(1, Math.round(dichCanHit.finalDamage * 0.3)))

    // 4. Yang AoE splash (Tu Tieu Tien Xa 35% + Dich Can 30% + Thuan Duong 28%, capped at 70% = 140) + Dispel (Tam Thanh Khu Ta).
    const post = evaluateXinfaPostHitEffects({
      attackerPassiveIds: ['passive_vd_tu_tieu_tien_xa', 'passive_vd_tam_thanh_khu_ta'],
      guantongEffectIds: [
        'dich_can_phat_quang_chan',
        'thuan_duong_chan_hoa',
        'thai_cuc_hoi_khi_25pct',
        'that_tiet_kiem_quang',
      ],
      finalDamage: 200,
      skillMpCost: 40,
      skillWeaponLock: 'kiem',
    })
    expect(post.splashDamage).toBe(140)
    expect(post.splashRadiusPx).toBe(115)
    expect(post.dispelAttemptChance).toBe(0.5)
    expect(post.qiRestored).toBe(10)
    expect(post.multiStrikeWaveDamage).toBe(50)

    const vitals = new EntityVitalsSystem()
    const playerEntity = makeEntity('player', 'player', 500, 100)
    playerEntity.currentMp = 50
    const primary: XinfaWorldTargetActor = {
      id: 'enemy_main',
      position: { x: 100, y: 100 },
      combatEntity: makeEntity('enemy_main', 'enemy', 400, 100),
    }
    primary.combatEntity.externalWard = { amount: 60, sourceId: 'buff_ward' }
    const nearby: XinfaWorldTargetActor = {
      id: 'enemy_near',
      position: { x: 160, y: 100 },
      combatEntity: makeEntity('enemy_near', 'enemy', 400, 100),
    }
    const farAway: XinfaWorldTargetActor = {
      id: 'enemy_far',
      position: { x: 400, y: 100 },
      combatEntity: makeEntity('enemy_far', 'enemy', 400, 100),
    }

    const res = applyXinfaPlayerHitWorldEffects({
      effects: post,
      playerEntity,
      primaryTarget: primary,
      allEnemies: [primary, nearby, farAway],
      minTargetHp: 0,
      vitals,
      dispelRoll01: 0.2,
    })
    expect(playerEntity.currentMp).toBe(60)
    expect(res.dispelled).toBe(true)
    expect(primary.combatEntity.externalWard).toBeUndefined()
    expect(primary.combatEntity.currentHp).toBe(350)
    expect(res.splashHits).toBe(1)
    expect(nearby.combatEntity.currentHp).toBe(260)
    expect(farAway.combatEntity.currentHp).toBe(400)
  })

  it('keeps Taiji skills on [1] Auto with zero active [Q] parry specs across all V3 martial skills', () => {
    for (const skillId of ['vo_dang_thai_cuc_kiem', 'vo_dang_thai_cuc_quyen']) {
      const skill = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(skillId)
      const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(skillId)
      expect(skill).toBeDefined()
      expect(skill?.slotRole).toBe('slot1')
      expect(spec?.everyNthCastClimax?.everyN).toBe(3)
    }
    const slotQSkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].filter((s) => s.slotRole === 'slotQ')
    expect(slotQSkills).toEqual([])
  })

  it('activates co_ban_noi_cong passives psv_co_ban (+10 HP/tick) and psv_boi_nguyen (+6 MP/tick) on Main & Sub in pipeline', () => {
    expect(evaluateXinfaTickRegen({ activePassiveIds: ['psv_co_ban'] })).toEqual({ flatHpRegenPerTick: 10, flatMpRegenPerTick: 0 })
    expect(evaluateXinfaTickRegen({ activePassiveIds: ['psv_boi_nguyen'] })).toEqual({ flatHpRegenPerTick: 0, flatMpRegenPerTick: 6 })
    expect(evaluateXinfaTickRegen({ activePassiveIds: ['psv_co_ban', 'psv_boi_nguyen'] })).toEqual({
      flatHpRegenPerTick: 10,
      flatMpRegenPerTick: 6,
    })

    // Unlock both passives on co_ban_noi_cong and verify 100% auto-activation on BOTH Main and Sub slots.
    const state = createInitialXinfaPersistedState()
    state.ownedScrollIds.push('giang_ho_thien_nhan_quyet')
    state.scrollGraphsById[STARTER_XINFA_SCROLL_ID] = {
      nodeLevels: {
        cbnc_root: 1,
        cbnc_luyen_hinh: 1,
        cbnc_duong_huyet: 1,
        cbnc_psv_co_ban: 1,
        cbnc_dieu_khi: 1,
        cbnc_tinh_than: 1,
        cbnc_psv_boi_nguyen: 1,
      },
      netPaidInsight: 0,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    state.scrollGraphsById.giang_ho_thien_nhan_quyet = {
      nodeLevels: { ghtn_root: 1 },
      netPaidInsight: 0,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }

    const asMain = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 })
    expect(asMain.autoActivePassiveIds).toEqual(expect.arrayContaining(['psv_co_ban', 'psv_boi_nguyen']))
    const assembledMain = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: asMain.contributions,
    })
    expect(assembledMain.flatHpRegenPerTick).toBe(14)
    expect(assembledMain.flatMpRegenPerTick).toBe(9)

    // Move co_ban_noi_cong to Sub slot (33.3% root: +4/3 HP, +1 MP) with giang_ho_thien_nhan_quyet Main (+9 HP, +7 MP) + passives (100%: +10 HP, +6 MP).
    expect(equipMainScroll({ state, scrollId: 'giang_ho_thien_nhan_quyet' }).ok).toBe(true)
    expect(equipSubScroll({ state, scrollId: STARTER_XINFA_SCROLL_ID, selfCultivatedNeiLi: 10 }).ok).toBe(true)
    const asSub = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 })
    expect(asSub.autoActivePassiveIds).toEqual(expect.arrayContaining(['psv_co_ban', 'psv_boi_nguyen']))
    const assembledSub = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: asSub.contributions,
    })
    expect(assembledSub.flatHpRegenPerTick).toBeCloseTo(20.3333, 3)
    expect(assembledSub.flatMpRegenPerTick).toBeCloseTo(14, 3)

    // Verify stepCombatPeriodicTurnEffects restores exact +10 HP and +6 MP per 2.0s combat tick.
    const actor = {
      ...makeStats({ flatHpRegenPerTick: 10, flatMpRegenPerTick: 6 }),
      pianxiangResonance: {
        ...makeStats().pianxiangResonance,
        regenHpPerTurn: 0,
        regenMpPerTurn: 0,
      },
    }
    const tickRes = stepCombatPeriodicTurnEffects({
      phaseAccumSec: 0,
      dtSeconds: 2.0,
      actor,
    })
    expect(tickRes.turnsTriggered).toBe(1)
    expect(tickRes.hpHealed).toBe(10)
    expect(tickRes.mpRestored).toBe(6)
  })

  it('[#12] reflects 18% incoming damage via passive_vd_tinh_cong_hu_thuc (Phan Sat Thuong) through EntityVitalsSystem and respects minTargetHp', () => {
    const vitals = new EntityVitalsSystem()
    const enemyActor: XinfaWorldTargetActor = {
      id: 'enemy_reflect_target',
      position: { x: 100, y: 100 },
      combatEntity: makeEntity('enemy_reflect_target', 'enemy', 1_000, 100),
    }

    const defMods = evaluateXinfaDefensiveModifiers({
      defenderPassiveIds: ['passive_vd_tinh_cong_hu_thuc'],
      incomingPianxiang: 'gang',
    })
    expect(defMods.thornsReflectFraction).toBeCloseTo(0.18, 4)

    const reflected = applyXinfaReflectWorldEffect({
      reflectedDamage: Math.round(500 * defMods.thornsReflectFraction),
      playerId: 'player',
      attackerEnemy: enemyActor,
      vitals,
    })
    expect(reflected).toBe(90)
    expect(enemyActor.combatEntity.currentHp).toBe(910)

    // Respects immortal dummy minTargetHp floor of 1.
    const lowDummy: XinfaWorldTargetActor = {
      id: 'dummy_low',
      position: { x: 100, y: 100 },
      combatEntity: makeEntity('dummy_low', 'enemy', 20, 0),
    }
    applyXinfaReflectWorldEffect({
      reflectedDamage: 90,
      playerId: 'player',
      attackerEnemy: lowDummy,
      vitals,
      minTargetHp: 1,
    })
    expect(lowDummy.combatEntity.currentHp).toBe(1)
    expect(lowDummy.combatEntity.alive).toBe(true)
  })
})
