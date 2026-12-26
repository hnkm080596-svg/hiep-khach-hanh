// Unit & integration tests for Wuxia v3.8 Tay Tuy Kinh (thieu_lam_tay_tuy_kinh) T5 Heart Method,
// 7-node DAG, 3 zero-Le-Khi passives, Hard MP Gate safety cutoff (<25% MaxMP), Guantong, Aoyi,
// -2 effective Le Khi weight relief in evaluateShaolinPhatPhapGauge, book cover, and 3D Aura.

import { describe, expect, it } from 'vitest'
import type { CombatEntity } from '../contracts/combat'
import { EventBus } from '../foundation/eventBus'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createDefaultSectSlice, evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { evaluateShaolinPhatPhapGauge, thieuLamModule } from '../sect/modules/thieu_lam/thieuLamModule'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { ensureScrollGraph } from '../xinfa/TalentGraph'
import { createInitialXinfaPersistedState } from '../xinfa/XinfaContracts'
import { equipMainScroll, equipSubScroll, resolveGuantongForCast, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { AOYI_CATALOG_V3, GUANTONG_CATALOG_V3, getRootNodeForScroll, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import { wuxiaXinfaBookUrl } from '../../ui/wuxiaChrome'
import { resolveHeartMethodAuraSpec } from '../../game/ws3d/ws3dHeartMethodAuraSpecs'
import { resolveHeartGroundSealMode } from '../../game/ws3d/ws3dHeartMethodGroundSeal'
import { EntityVitalsSystem } from './EntityVitalsSystem'
import { evaluateHeartMethodAuraVisualState } from './HeartMethodAuraStateV34'
import { evaluateXinfaPostHitEffects } from './XinfaCombatEffectsV3'
import { XinfaPassiveRuntimeV34 } from './XinfaPassiveRuntimeV34'

function createMockPlayerEntity(maxHp = 1000, maxMp = 200): CombatEntity {
  const base = assembleUnitStats({
    realmId: 'innate',
    layer0BaseStats: createInitialLayer0BaseStats(),
    layer0WeaponMasteries: createInitialWeaponMasteries(),
    contributions: [],
  })
  return {
    id: 'player_tay_tuy',
    faction: 'player',
    alive: true,
    currentHp: maxHp,
    maxHp,
    currentMp: maxMp,
    maxMp,
    currentWard: 0,
    maxWard: maxHp,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 0,
    stats: base,
  } as unknown as CombatEntity
}

describe('Dot A: Tay Tuy Kinh (thieu_lam_tay_tuy_kinh) DAG, Combat Runtime V3.4 & Shaolin Gauge Relief', () => {
  it('registers thieu_lam_tay_tuy_kinh as T5 yang (0.28 Chu Thien/s) with 7 DAG nodes, 3 passives, book & 3D aura, and excludes it from Tang Kinh Cac codex', () => {
    const scroll = XINFA_SCROLLS_BY_ID.get('thieu_lam_tay_tuy_kinh')!
    expect(scroll).toBeDefined()
    expect(scroll.manualCategory).toBe('heart_method')
    expect(scroll.tier).toBe(5)
    expect(scroll.primaryPianxiang).toBe('yang')
    expect(scroll.chuThienPerSec).toBeCloseTo(0.28, 4)
    expect(scroll.enablesExchangePianxiang).toBe(false)
    expect(scroll.requiredAffiliation).toBe('thieu_lam')
    expect(scroll.nodes.map((n) => n.nodeId)).toEqual([
      'tltt_root',
      'tltt_phat_mao',
      'tltt_tinh_tuy',
      'tltt_hue_kha',
      'tltt_psv_phat_mao',
      'tltt_psv_linh_tuy',
      'tltt_psv_pham_thien',
    ])
    const root = getRootNodeForScroll(scroll)!
    expect(root.nameKey).toBe('xinfa.nodes.tltt_dat_ma_root')
    expect(root.flatStats?.flatHpRegenPerTick).toBe(20)
    expect(root.flatStats?.flatMpRegenPerTick).toBe(18)

    // Strictly NOT sold on Tang Kinh Cac shelf (Tier B unique quest manual).
    const codexIds = (thieuLamModule.heartMethods.v3CodexScrolls ?? []).map((c) => c.scrollId)
    expect(codexIds).not.toContain('thieu_lam_tay_tuy_kinh')

    // Book cover, Dao Lv 5 Aura, and Buddhist Lotus Ground Seal mode 2.
    expect(wuxiaXinfaBookUrl('yang', 'thieu_lam_tay_tuy_kinh')).toBe(
      '/assets/ui/wuxia-ui/xinfa/books/thieu_lam_tay_tuy_kinh.png',
    )
    expect(resolveHeartMethodAuraSpec('thieu_lam_tay_tuy_kinh')?.shroudArchetype).toBe(16)
    expect(resolveHeartGroundSealMode('thieu_lam_tay_tuy_kinh')).toBe(2)
  })

  it('passive_tl_tay_tuy_phat_mao grants 2.5% HP / 3.5% MP 2s turn regen, cleanses 1 debuff on 6s ICD, and reduces effective Le Khi weight by -2 (30 load)', () => {
    const pDef = SHARED_PASSIVES_BY_ID_V3.get('passive_tl_tay_tuy_phat_mao')!
    expect(pDef.mainOnly).toBe(false)
    expect(pDef.pctStats).toMatchObject({ regenHpTurnPct: 0.025, regenMpTurnPct: 0.035 })

    // 6s ICD debuff cleanse on 2s pulses in combat.
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_tay_tuy_phat_mao']
    const s2 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s2.cleansedSingleDebuff).toBe(true)
    expect(rt.getTayTuyCleanseIcdRemainingSec()).toBeCloseTo(6.0, 3)

    // Pulses at t=4s and t=6s are inside 6s ICD -> blocked.
    const s4 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s4.cleansedSingleDebuff).toBe(false)
    const s6 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s6.cleansedSingleDebuff).toBe(false)

    // At t=8s (6s elapsed since t=2s), ICD clears and cleanses again.
    const s8 = rt.step({
      dtSec: 2.0,
      inCombat: true,
      activePassiveIds: passives,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerCurrentWard: 0,
      playerHasCleansableDebuff: true,
    })
    expect(s8.cleansedSingleDebuff).toBe(true)

    // Shaolin gauge relief: Dich Can Kinh full passives (weight 2+3+2 = 7 = 105 load) overflow 95 Phat Phap (-10 margin = le_khi_phan_phe),
    // but adding Tay Tuy Phat Mao (weight 0, -2 relief) lowers effective weight to 5 (75 load -> +20 margin = phat_quang_ho_the!).
    const xuatState = thieuLamModule.createDefaultState({ branch: 'xuat_gia' })
    xuatState.phatPhapPoints = 95
    const withoutTayTuy = evaluateShaolinPhatPhapGauge(xuatState, 0, 7)
    expect(withoutTayTuy.stateId).toBe('le_khi_phan_phe')
    expect(withoutTayTuy.marginValue).toBe(-10)

    const withTayTuy = evaluateShaolinPhatPhapGauge(xuatState, 0, 7, undefined, [
      'passive_tl_tay_tuy_phat_mao',
      'passive_tl_thien_dinh_linh_tuy',
      'passive_tl_pham_thien_tao_hoa',
    ])
    expect(withTayTuy.secondaryValue).toBe(5)
    expect(withTayTuy.marginValue).toBe(20)
    expect(withTayTuy.stateId).toBe('phat_quang_ho_the')

    // End-to-end through MartialSectSystem.evaluateActiveSectCombatGauge (Rule A13 pure port).
    const registry = createDefaultMartialSectRegistry()
    const sectSlice = createDefaultSectSlice()
    sectSlice.activeSectId = 'thieu_lam'
    const tucState = thieuLamModule.createDefaultState({ branch: 'tuc_gia' })
    tucState.phatPhapPoints = 45
    sectSlice.sectStateById.thieu_lam = tucState as unknown as Record<string, unknown>
    const progSlice = createDefaultProgressionSlice()
    const tucGauge = evaluateActiveSectCombatGauge(sectSlice, progSlice, registry, [
      'passive_tl_ban_nhuoc_pha_chuong', // weight 3
      'passive_tl_dich_can_tay_tuy', // weight 2 -> total raw 5 (75 load > 45 cap without relief)
      'passive_tl_tay_tuy_phat_mao', // -2 relief -> effective 3 (45 load -> margin 0, no backlash!)
    ])
    expect(tucGauge.secondaryValue).toBe(3)
    expect(tucGauge.marginValue).toBe(0)
    expect(tucGauge.stateId).toBe('dieu_hoa')
  })

  it('passive_tl_thien_dinh_linh_tuy grants +14% Yang/Rou damage, absorbs 18% damage at 2.5 dmg/MP, and strictly cuts off below 25% MaxMP (0 Hard MP Gate lock)', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const passives = ['passive_tl_thien_dinh_linh_tuy']

    // +14% damage for Yang and Rou, 0% for Gang/Yin/Du.
    expect(
      rt.evaluatePreHit({
        activePassiveIds: passives,
        skillSlotId: 'auto',
        skillPianxiang: 'yang',
        targetId: 'e1',
        targetIsSlowed: false,
        playerMpRatio: 0.8,
      }).extraTotalDamagePct,
    ).toBeCloseTo(0.14, 4)
    expect(
      rt.evaluatePreHit({
        activePassiveIds: passives,
        skillSlotId: 'auto',
        skillPianxiang: 'rou',
        targetId: 'e1',
        targetIsSlowed: false,
        playerMpRatio: 0.8,
      }).extraTotalDamagePct,
    ).toBeCloseTo(0.14, 4)
    expect(
      rt.evaluatePreHit({
        activePassiveIds: passives,
        skillSlotId: 'auto',
        skillPianxiang: 'gang',
        targetId: 'e1',
        targetIsSlowed: false,
        playerMpRatio: 0.8,
      }).extraTotalDamagePct,
    ).toBe(0)

    // At 50% MP -> 18% mana shield active with 2.5 dmg/MP and 25% floor.
    const vitals = new EntityVitalsSystem(new EventBus(), () => 0)
    const entity = createMockPlayerEntity(1000, 200)
    entity.currentMp = 54 // 27% MP (only 4 MP above the 50 MP = 25% safety floor -> max 10 damage absorbable!)
    const mods27 = rt.evaluateIncomingDamageModifiers({
      activePassiveIds: passives,
      incomingPianxiang: 'gang',
      playerMpRatio: entity.currentMp / entity.maxMp,
    })
    expect(mods27.manaShieldFraction).toBeCloseTo(0.18, 4)
    expect(mods27.manaShieldDamagePerMp).toBeCloseTo(2.5, 4)
    expect(mods27.manaShieldMinMpFloorFraction).toBeCloseTo(0.25, 4)

    // Taking a massive 500-damage hit at 54/200 MP absorbs ONLY 10 damage (spending 4 MP) and stops squarely at 50/200 MP (25.0%), NEVER draining MP below 25%!
    const res = vitals.resolveLandedHitAbsorbAndDamage(entity, {
      incomingDamage: 500,
      manaShieldFraction: mods27.manaShieldFraction,
      manaShieldDamagePerMp: mods27.manaShieldDamagePerMp,
      manaShieldMinMpFloorFraction: mods27.manaShieldMinMpFloorFraction,
      reason: 'damage',
      sourceId: 'boss',
    })
    expect(res.manaShieldAbsorbed).toBeCloseTo(10, 4)
    expect(entity.currentMp).toBeCloseTo(50, 4) // Exact 25% MaxMP preserved for [1] Auto!

    // Once MP drops below 25% (e.g. 48/200 = 24% after casting a skill), manaShieldFraction cuts off hard to 0,
    // stays 0 at 32% hysteresis recovery, and re-engages cleanly once MP >= 40%.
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
        playerMpRatio: 0.32,
      }).manaShieldFraction,
    ).toBe(0)
    expect(
      rt.evaluateIncomingDamageModifiers({
        activePassiveIds: passives,
        incomingPianxiang: 'gang',
        playerMpRatio: 0.4,
      }).manaShieldFraction,
    ).toBeCloseTo(0.18, 4)
  })

  it('passive_tl_pham_thien_tao_hoa activates strictly in Main slot (<30% HP or >25% MaxHP hit, 28s CD -> 22% Ward 5s + 160px shockwave + 15% heal eff)', () => {
    const xinfaState = createInitialXinfaPersistedState()
    xinfaState.ownedScrollIds.push('thieu_lam_dich_can_kinh', 'thieu_lam_tay_tuy_kinh')
    const dcGraph = ensureScrollGraph(xinfaState, 'thieu_lam_dich_can_kinh')
    dcGraph.nodeLevels.tldc_root = 5
    const ttGraph = ensureScrollGraph(xinfaState, 'thieu_lam_tay_tuy_kinh')
    for (const id of [
      'tltt_root',
      'tltt_phat_mao',
      'tltt_tinh_tuy',
      'tltt_hue_kha',
      'tltt_psv_phat_mao',
      'tltt_psv_linh_tuy',
      'tltt_psv_pham_thien',
    ]) {
      ttGraph.nodeLevels[id] = id.includes('_psv_') ? 1 : 5
    }

    // When Tay Tuy Kinh is in Sub slot, XinfaDeck excludes MainOnly passive_tl_pham_thien_tao_hoa!
    equipMainScroll({ state: xinfaState, scrollId: 'thieu_lam_dich_can_kinh' })
    equipSubScroll({ state: xinfaState, scrollId: 'thieu_lam_tay_tuy_kinh', selfCultivatedNeiLi: 150 })
    const subDeck = resolveXinfaDeckEffects({ state: xinfaState, selfCultivatedNeiLi: 150 })
    expect(subDeck.autoActivePassiveIds).toContain('passive_tl_tay_tuy_phat_mao')
    expect(subDeck.autoActivePassiveIds).toContain('passive_tl_thien_dinh_linh_tuy')
    expect(subDeck.autoActivePassiveIds).not.toContain('passive_tl_pham_thien_tao_hoa')
    expect(subDeck.activeAoyiCombos.map((a) => a.aoyiId)).toContain('aoyi_thieu_lam_dat_ma_nhi_kinh')

    // Swap Tay Tuy Kinh into Main slot -> MainOnly passive_tl_pham_thien_tao_hoa activates!
    equipMainScroll({ state: xinfaState, scrollId: 'thieu_lam_tay_tuy_kinh' })
    const mainDeck = resolveXinfaDeckEffects({ state: xinfaState, selfCultivatedNeiLi: 150 })
    expect(mainDeck.autoActivePassiveIds).toContain('passive_tl_pham_thien_tao_hoa')

    const rt = new XinfaPassiveRuntimeV34()
    const passives = mainDeck.autoActivePassiveIds

    // Even if tag is passed, non-matching mainScrollId blocks trigger.
    const blockedSub = rt.onPlayerDamaged({
      activePassiveIds: passives,
      mainScrollId: 'thieu_lam_dich_can_kinh',
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 250,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 60,
      damageTaken: 300,
    })
    expect(blockedSub.grantWard).toBe(0)

    // In Main slot: <30% HP triggers 22% MaxHP Ward (220), 160px shockwave, and +15% healingEffectivenessPercent for 5s on 28s CD.
    const proc = rt.onPlayerDamaged({
      activePassiveIds: passives,
      mainScrollId: 'thieu_lam_tay_tuy_kinh',
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 280,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 60,
      damageTaken: 120,
    })
    expect(proc.grantWard).toBe(220)
    expect(proc.wardBreakShockwaveRadiusPx).toBe(160)
    expect(proc.wardBreakShockwaveDamage).toBeGreaterThanOrEqual(335)
    expect(rt.getPhamThienCooldownRemainingSec()).toBeCloseTo(28, 3)

    const liveMods = rt.buildLiveCombatStatModifiers({
      activePassiveIds: passives,
      mainScrollId: 'thieu_lam_tay_tuy_kinh',
      playerMpRatio: 0.8,
      playerHasWard: true,
    })
    expect(liveMods.find((m) => m.stat === 'healingEffectivenessPercent')?.percent).toBeCloseTo(0.15, 4)

    // Aura reacts at Dao Lv 5.
    const aura = evaluateHeartMethodAuraVisualState({
      ...rt.getAuraSignals(),
      mainScrollId: 'thieu_lam_tay_tuy_kinh',
      mainScrollRootLevel: 5,
      playerHpRatio: 0.28,
      playerMpRatio: 0.8,
      playerWardRatio: 0.22,
      inCombat: true,
      isResting: false,
    })
    expect(aura?.tier).toBe(5)
    expect(aura?.reactiveIntensity01).toBe(1)

    // Second hit inside 28s CD does not re-trigger; after 5.1s unabsorbed ward expires cleanly.
    const insideCd = rt.onPlayerDamaged({
      activePassiveIds: passives,
      mainScrollId: 'thieu_lam_tay_tuy_kinh',
      wardBrokeNow: false,
      wasParry: false,
      playerCurrentHp: 200,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerGenGu: 60,
      damageTaken: 300,
    })
    expect(insideCd.grantWard).toBe(0)

    rt.step({ dtSec: 0.1, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 220 })
    const expStep = rt.step({ dtSec: 5.0, inCombat: true, activePassiveIds: passives, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 220 })
    expect(expStep.expireSoDuongWard).toBe(true)
    expect(expStep.expireSoDuongWardAmount).toBe(220)
  })

  it('activates Guantong gt_tay_tuy_shaolin (+13% dmg, +8% armorPen, 15% Auto MP refund with 1.0s ICD) and both Aoyi combos', () => {
    const gt = resolveGuantongForCast('thieu_lam_tay_tuy_kinh', 'thieu_lam')
    expect(gt).toHaveLength(1)
    expect(gt[0]).toMatchObject({
      ruleId: 'gt_tay_tuy_shaolin',
      damageBonusPct: 0.13,
      armorPenBonus: 0.08,
      injectedEffectIds: ['tay_tuy_pham_am_hoi_mach'],
    })
    expect(GUANTONG_CATALOG_V3.some((r) => r.ruleId === 'gt_tay_tuy_shaolin')).toBe(true)

    const postAuto = evaluateXinfaPostHitEffects({
      guantongEffectIds: ['tay_tuy_pham_am_hoi_mach'],
      finalDamage: 300,
      skillMpCost: 20,
      isAutoAttack: true,
    })
    expect(postAuto.qiRestored).toBe(3)
    const postNonAuto = evaluateXinfaPostHitEffects({
      guantongEffectIds: ['tay_tuy_pham_am_hoi_mach'],
      finalDamage: 300,
      skillMpCost: 20,
      isAutoAttack: false,
    })
    expect(postNonAuto.qiRestored).toBe(0)

    const rt = new XinfaPassiveRuntimeV34()
    expect(rt.tryConsumeTayTuyGuantongMpRefund()).toBe(true)
    expect(rt.tryConsumeTayTuyGuantongMpRefund()).toBe(false)
    rt.step({ dtSec: 1.05, inCombat: true, playerMaxHp: 1000, playerMaxMp: 200, playerCurrentWard: 0 })
    expect(rt.tryConsumeTayTuyGuantongMpRefund()).toBe(true)

    expect(AOYI_CATALOG_V3.find((a) => a.aoyiId === 'aoyi_thieu_lam_dat_ma_nhi_kinh')).toMatchObject({
      requiredScrollIds: ['thieu_lam_dich_can_kinh', 'thieu_lam_tay_tuy_kinh'],
      grantsImmunityToDebuffs: true,
    })
    expect(AOYI_CATALOG_V3.find((a) => a.aoyiId === 'aoyi_thieu_lam_cuu_duong_tay_tuy')).toMatchObject({
      requiredScrollIds: ['thieu_lam_tay_tuy_kinh', 'thieu_lam_cuu_duong_cong'],
    })
  })
})
