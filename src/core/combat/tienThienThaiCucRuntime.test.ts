// Unit & integration tests for Wuxia v3.8 Tien Thien Thai Cuc Dien (vo_dang_tien_thien_thai_cuc_dien) T5 Heart Method,
// 7-node DAG, 3 realtime passives, <25% MaxMP Hard MP Gate cutoff, MainOnly formation trigger, Guantong, Aoyi, and Wudang DR boost.

import { describe, expect, it } from 'vitest'
import type { CombatEntity } from '../contracts/combat'
import { EventBus } from '../foundation/eventBus'
import { evaluateVoDangThaiCucGauge, voDangModule } from '../sect/modules/vo_dang/voDangModule'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { ensureScrollGraph } from '../xinfa/TalentGraph'
import { createInitialXinfaPersistedState } from '../xinfa/XinfaContracts'
import { equipMainScroll, equipSubScroll, resolveGuantongForCast, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { AOYI_CATALOG_V3, GUANTONG_CATALOG_V3, getRootNodeForScroll, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import { resolveHeartMethodAuraSpec } from '../../game/ws3d/ws3dHeartMethodAuraSpecs'
import { resolveHeartGroundSealMode } from '../../game/ws3d/ws3dHeartMethodGroundSeal'
import { wuxiaXinfaBookUrl } from '../../ui/wuxiaChrome'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import { evaluateHeartMethodAuraVisualState } from './HeartMethodAuraStateV34'
import { evaluateXinfaPostHitEffects } from './XinfaCombatEffectsV3'
import { XinfaPassiveRuntimeV34 } from './XinfaPassiveRuntimeV34'

function createMockPlayerEntity(maxHp = 2000, maxMp = 1000, currentMp = 1000): CombatEntity {
  const base = assembleUnitStats({
    realmId: 'innate',
    layer0BaseStats: createInitialLayer0BaseStats(),
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    contributions: [],
  })
  return {
    id: 'player_tien_thien',
    faction: 'player',
    alive: true,
    currentHp: maxHp,
    maxHp,
    currentMp,
    maxMp,
    currentWard: 0,
    maxWard: maxHp,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 0,
    stats: base,
  } as unknown as CombatEntity
}

describe('Dot A (Vo Dang): Tien Thien Thai Cuc Dien (vo_dang_tien_thien_thai_cuc_dien) DAG, Combat Runtime V3.4 & Taiji Harmony', () => {
  it('registers vo_dang_tien_thien_thai_cuc_dien as T5 rou (0.28 Chu Thien/s) with 7 DAG nodes, 3 passives, book & 3D aura, and excludes it from Tang Kinh Cac codex', () => {
    const scroll = XINFA_SCROLLS_BY_ID.get('vo_dang_tien_thien_thai_cuc_dien')!
    expect(scroll).toBeDefined()
    expect(scroll.manualCategory).toBe('heart_method')
    expect(scroll.tier).toBe(5)
    expect(scroll.primaryPianxiang).toBe('rou')
    expect(scroll.chuThienPerSec).toBeCloseTo(0.28, 4)
    expect(scroll.enablesExchangePianxiang).toBe(false)
    expect(scroll.requiredAffiliation).toBe('vo_dang')
    expect(scroll.nodes.map((n) => n.nodeId)).toEqual([
      'vdtt_root',
      'vdtt_vo_cuc',
      'vdtt_luong_nghi',
      'vdtt_tu_tuong',
      'vdtt_psv_vo_cuc',
      'vdtt_psv_van_thuan',
      'vdtt_psv_tien_thien',
    ])
    const root = getRootNodeForScroll(scroll)!
    expect(root.nameKey).toBe('xinfa.nodes.vdtt_root')
    expect(root.flatStats?.flatHpRegenPerTick).toBe(16)
    expect(root.flatStats?.flatMpRegenPerTick).toBe(20)

    const codexIds = (voDangModule.heartMethods.v3CodexScrolls ?? []).map((s) => s.scrollId)
    expect(codexIds).not.toContain('vo_dang_tien_thien_thai_cuc_dien')
    expect(voDangModule.heartMethods.canonicalV3ScrollIds).toContain('vo_dang_tien_thien_thai_cuc_dien')

    expect(wuxiaXinfaBookUrl('rou', 'vo_dang_tien_thien_thai_cuc_dien')).toBe(
      '/assets/ui/wuxia-ui/xinfa/books/vo_dang_tien_thien_thai_cuc_dien.png',
    )
    expect(resolveHeartMethodAuraSpec('vo_dang_tien_thien_thai_cuc_dien')?.shroudArchetype).toBe(17)
    expect(resolveHeartGroundSealMode('vo_dang_tien_thien_thai_cuc_dien')).toBe(1)
  })

  it('passive_vd_vo_cuc_hoa_sinh grants -15% MP cost, 2.5% HP / 4.0% MP 2s turn regen, 6s ICD debuff cleanse, and +2.5% DR in evaluateVoDangThaiCucGauge', () => {
    const pDef = SHARED_PASSIVES_BY_ID_V3.get('passive_vd_vo_cuc_hoa_sinh')!
    expect(pDef).toBeDefined()
    expect(pDef.mainOnly).toBe(false)
    expect(pDef.pctStats).toMatchObject({
      mpCostReductionRate: 0.15,
      regenHpTurnPct: 0.025,
      regenMpTurnPct: 0.04,
    })

    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_vd_vo_cuc_hoa_sinh']
    const s1 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 2000,
      playerMaxMp: 1000,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s1.cleansedSingleDebuff).toBe(true)
    expect(rt.getTienThienCleanseIcdRemainingSec()).toBeCloseTo(6.0, 3)

    const s2 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 2000,
      playerMaxMp: 1000,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s2.cleansedSingleDebuff).toBe(false)

    const vdState = voDangModule.createDefaultState({ initialHiepNghia: 100 })
    vdState.cleanPerfectChuThienCount = 40
    const baseGauge = evaluateVoDangThaiCucGauge(vdState, 0)
    expect(baseGauge.damageReductionFraction).toBe(0.12)
    const boostedGauge = evaluateVoDangThaiCucGauge(vdState, 0, undefined, passives)
    expect(boostedGauge.damageReductionFraction).toBe(0.145)
  })

  it('passive_vd_luong_nghi_van_thuan grants +15% Rou/Yang damage, diverts 16% damage at 2.6 dmg/MP, and cuts off strictly below 25% MaxMP', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_vd_luong_nghi_van_thuan']

    const preRou = rt.evaluatePreHit({
      castGroupId: 'c1',
      skillSlotId: 'auto',
      skillPianxiang: 'rou',
      activePassiveIds: passives,
      targetId: 'mob_1',
      targetIsSlowed: false,
      playerMpRatio: 0.8,
    })
    expect(preRou.extraTotalDamagePct).toBeCloseTo(0.15, 4)

    const preGang = rt.evaluatePreHit({
      castGroupId: 'c2',
      skillSlotId: 'auto',
      skillPianxiang: 'gang',
      activePassiveIds: passives,
      targetId: 'mob_1',
      targetIsSlowed: false,
      playerMpRatio: 0.8,
    })
    expect(preGang.extraTotalDamagePct).toBe(0)

    const incFull = rt.evaluateIncomingDamageModifiers({
      activePassiveIds: passives,
      incomingPianxiang: 'gang',
      playerMpRatio: 0.5,
    })
    expect(incFull.manaShieldFraction).toBeCloseTo(0.16, 4)
    expect(incFull.manaShieldDamagePerMp).toBeCloseTo(2.6, 4)
    expect(incFull.manaShieldMinMpFloorFraction).toBeCloseTo(0.25, 4)

    // Verify EntityVitalsSystem never drains MP below 25% MaxMP (250 / 1000 MP)
    const vitals = new EntityVitalsSystem(new EventBus())
    const entity = createMockPlayerEntity(2000, 1000, 260)
    const res = vitals.resolveLandedHitAbsorbAndDamage(entity, {
      incomingDamage: 800,
      manaShieldFraction: incFull.manaShieldFraction,
      manaShieldDamagePerMp: incFull.manaShieldDamagePerMp,
      manaShieldMinMpFloorFraction: incFull.manaShieldMinMpFloorFraction,
      reason: 'damage',
      sourceId: 'boss',
    })
    expect(res.manaShieldAbsorbed).toBeCloseTo(26, 4)
    expect(entity.currentMp).toBeCloseTo(250, 4)

    expect(
      rt.evaluateIncomingDamageModifiers({
        activePassiveIds: passives,
        incomingPianxiang: 'gang',
        playerMpRatio: 0.24,
      }).manaShieldFraction,
    ).toBe(0)
    expect(
      rt.evaluateIncomingDamageModifiers({
        activePassiveIds: passives,
        incomingPianxiang: 'gang',
        playerMpRatio: 0.31,
      }).manaShieldFraction,
    ).toBe(0)
    expect(
      rt.evaluateIncomingDamageModifiers({
        activePassiveIds: passives,
        incomingPianxiang: 'gang',
        playerMpRatio: 0.38,
      }).manaShieldFraction,
    ).toBeCloseTo(0.16, 4)
  })

  it('passive_vd_tien_thien_thai_cuc activates strictly in Main slot (on [Q] Parry, Dodge, or <35% HP, 24s CD -> 20% Ward 5s + 165px shockwave + 16% AS + 120 Crit)', () => {
    const xinfaState = createInitialXinfaPersistedState()
    xinfaState.ownedScrollIds.push('vo_dang_thuan_duong_vo_cuc', 'vo_dang_tien_thien_thai_cuc_dien')
    const tdGraph = ensureScrollGraph(xinfaState, 'vo_dang_thuan_duong_vo_cuc')
    tdGraph.nodeLevels.vdtd_root = 5
    const ttGraph = ensureScrollGraph(xinfaState, 'vo_dang_tien_thien_thai_cuc_dien')
    for (const id of [
      'vdtt_root',
      'vdtt_vo_cuc',
      'vdtt_luong_nghi',
      'vdtt_tu_tuong',
      'vdtt_psv_vo_cuc',
      'vdtt_psv_van_thuan',
      'vdtt_psv_tien_thien',
    ]) {
      ttGraph.nodeLevels[id] = id.includes('_psv_') ? 1 : 5
    }

    // Sub slot excludes MainOnly passive_vd_tien_thien_thai_cuc
    equipMainScroll({ state: xinfaState, scrollId: 'vo_dang_thuan_duong_vo_cuc' })
    equipSubScroll({ state: xinfaState, scrollId: 'vo_dang_tien_thien_thai_cuc_dien', selfCultivatedNeiLi: 150 })
    const subDeck = resolveXinfaDeckEffects({ state: xinfaState, selfCultivatedNeiLi: 150 })
    expect(subDeck.autoActivePassiveIds).toContain('passive_vd_vo_cuc_hoa_sinh')
    expect(subDeck.autoActivePassiveIds).toContain('passive_vd_luong_nghi_van_thuan')
    expect(subDeck.autoActivePassiveIds).not.toContain('passive_vd_tien_thien_thai_cuc')
    expect(subDeck.activeAoyiCombos.map((a) => a.aoyiId)).toContain('aoyi_vo_dang_tien_thien_vo_cuc')

    // Main slot activates passive_vd_tien_thien_thai_cuc
    equipMainScroll({ state: xinfaState, scrollId: 'vo_dang_tien_thien_thai_cuc_dien' })
    const mainDeck = resolveXinfaDeckEffects({ state: xinfaState, selfCultivatedNeiLi: 150 })
    expect(mainDeck.autoActivePassiveIds).toContain('passive_vd_tien_thien_thai_cuc')

    const rt = new XinfaPassiveRuntimeV34()
    const parryOut = rt.onPlayerDamaged({
      activePassiveIds: mainDeck.autoActivePassiveIds,
      mainScrollId: 'vo_dang_tien_thien_thai_cuc_dien',
      wardBrokeNow: false,
      wasParry: true,
      playerCurrentHp: 1900,
      playerMaxHp: 2000,
      playerMaxMp: 1000,
      playerGenGu: 40,
      damageTaken: 20,
    })
    expect(parryOut.grantWard).toBe(400)
    expect(parryOut.wardBreakShockwaveRadiusPx).toBe(165)
    expect(rt.getTienThienCooldownRemainingSec()).toBeCloseTo(24.0, 3)

    const liveMods = rt.buildLiveCombatStatModifiers({
      activePassiveIds: mainDeck.autoActivePassiveIds,
      mainScrollId: 'vo_dang_tien_thien_thai_cuc_dien',
      playerMpRatio: 0.9,
      playerHasWard: true,
    })
    expect(liveMods.find((m) => m.id === 'xf_tien_thien_as')?.percent).toBeCloseTo(0.16, 4)
    expect(liveMods.find((m) => m.id === 'xf_tien_thien_crit')?.flat).toBe(120)

    const aura = evaluateHeartMethodAuraVisualState({
      ...rt.getAuraSignals(),
      mainScrollId: 'vo_dang_tien_thien_thai_cuc_dien',
      mainScrollRootLevel: 5,
      playerHpRatio: 0.95,
      playerMpRatio: 0.9,
      playerWardRatio: 0.2,
      inCombat: true,
      isResting: false,
    })
    expect(aura?.scrollId).toBe('vo_dang_tien_thien_thai_cuc_dien')
    expect(aura?.tier).toBe(5)
    expect(aura?.stackRatio01).toBeGreaterThan(0.9)
  })

  it('activates Guantong gt_tien_thien_vo_dang (+14% dmg, +6% crit, 18% Auto MP refund with 1.0s ICD + 28% splash) and both Aoyi combos', () => {
    const gt = resolveGuantongForCast('vo_dang_tien_thien_thai_cuc_dien', 'vo_dang')
    expect(gt).toHaveLength(1)
    expect(gt[0]).toMatchObject({
      ruleId: 'gt_tien_thien_vo_dang',
      damageBonusPct: 0.14,
      critRateBonus: 0.06,
      injectedEffectIds: ['tien_thien_luong_nghi_hoi_khi'],
    })
    expect(GUANTONG_CATALOG_V3.some((r) => r.ruleId === 'gt_tien_thien_vo_dang')).toBe(true)

    const postAuto = evaluateXinfaPostHitEffects({
      guantongEffectIds: ['tien_thien_luong_nghi_hoi_khi'],
      finalDamage: 500,
      skillMpCost: 50,
      isAutoAttack: true,
    })
    expect(postAuto.qiRestored).toBe(9)
    expect(postAuto.splashDamage).toBe(140)

    const rt = new XinfaPassiveRuntimeV34()
    expect(rt.canGrantGuantongMpRefund(['tien_thien_luong_nghi_hoi_khi'])).toBe(true)
    expect(rt.canGrantGuantongMpRefund(['tien_thien_luong_nghi_hoi_khi'])).toBe(false)
    rt.step({ dtSec: 1.05, inCombat: true, playerMaxHp: 1000, playerMaxMp: 500, playerCurrentWard: 0 })
    expect(rt.canGrantGuantongMpRefund(['tien_thien_luong_nghi_hoi_khi'])).toBe(true)

    expect(AOYI_CATALOG_V3.find((a) => a.aoyiId === 'aoyi_vo_dang_tien_thien_vo_cuc')).toMatchObject({
      requiredScrollIds: ['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thuan_duong_vo_cuc'],
      grantsImmunityToDebuffs: true,
    })
    expect(AOYI_CATALOG_V3.find((a) => a.aoyiId === 'aoyi_vo_dang_thai_cuc_vien_man')).toMatchObject({
      requiredScrollIds: ['vo_dang_tien_thien_thai_cuc_dien', 'vo_dang_thai_cuc_than_cong'],
    })
  })
})
