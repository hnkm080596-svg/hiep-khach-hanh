// Comprehensive v3.5 verification suite for Items #6, #8, and #13:
// - Item #6: XINFA_BALANCE_CONFIG (x5 Insight, x2 Time, node-type weights, decoupled Root Lv2+ duration)
// - Item #8: All 15 Heart Method Root 2s HP/MP regen, in/out-of-combat ticks, 0 baseline combat regen, buff conversion
// - Item #13: Multi-axis Realm simulation (Min-0, Day-1 Cheese, Day-7 Weapon/Hoarding Cheese, M1/M2/M3 x 4 archetypes)
//             and one-time realmRecalibratedV35 legacy save migration preserving claimed achievements.

import { describe, expect, it } from 'vitest'
import { createInitialBodyChaptersV3State, MERIDIAN_IDS, ORGAN_IDS, type BodyChaptersV3State } from '../body/BodyMeridiansV3'
import { applyCombatModifiersToAssembledStats, buildResolvedCombatStatsFromAssembled } from '../combat/assembledCombatAdapter'
import { DEFAULT_ORIGIN_ID } from '../../data/character/originsCatalog'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { HEART_METHOD_SCROLLS_V3, MARTIAL_SKILL_MANUALS_V3, XINFA_SCROLL_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { createInitialSessionSlices, parseAndValidateRestoreBundle } from '../orchestration/SessionRestoreHelper'
import { SAVE_SCHEMA_VERSION } from '../foundation/saveContracts'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from './CompactRealmCaps'
import { evaluateAutomaticRealmProgress } from './SelfCultivatedStats'
import { assembleUnitStats } from './UnitStatAssembler'
import { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { computeNodeUpgradeCosts, resolveBaseInsightCostForNodeLevel, resolveUnscaledBaseInsightCostForNodeLevel } from '../xinfa/TalentGraph'
import {
  createInitialXinfaPersistedState,
  DEFAULT_STARTER_BASIC_SKILL_ID,
  STARTER_XINFA_ROOT_NODE_ID,
  STARTER_XINFA_SCROLL_ID,
  XINFA_BALANCE_CONFIG,
  type ScrollGraphProgress,
  type XinfaPersistedState,
} from '../xinfa/XinfaContracts'
import { resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { computeNodeLearningDuration } from '../xinfa/XinfaLearningJobs'

function makeGraph(scrollId: string, nodeLevels: Readonly<Record<string, number>>): ScrollGraphProgress {
  return { nodeLevels: { ...nodeLevels }, netPaidInsight: 0, netPaidCombatExp: 0, spellJingjieLevels: {} }
}

function makeBodyState(rankCompleted: 0 | 1 | 2 | 3, organsRank: number, cuuChuyenStep: number, kimCangLevel = 0): BodyChaptersV3State {
  const b = createInitialBodyChaptersV3State()
  b.toiCotLevel = rankCompleted * 6
  for (const m of MERIDIAN_IDS) b.meridianRanks[m] = rankCompleted
  b.cuuChuyenStep = cuuChuyenStep
  b.organRanks = Object.fromEntries(ORGAN_IDS.map((o) => [o, organsRank])) as BodyChaptersV3State['organRanks']
  b.kimCangLevel = kimCangLevel
  return b
}

function seedScrollWithPaidLevels(scrollId: string, rootLv: number, nodeLv: number, maxNonRoot = 3): ScrollGraphProgress {
  const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)!
  const levels: Record<string, number> = {}
  let added = 0
  for (const n of scroll.nodes) {
    if (n.isRoot) levels[n.nodeId] = rootLv
    else if (added < maxNonRoot) {
      levels[n.nodeId] = Math.min(n.maxLevel, nodeLv)
      added += 1
    }
  }
  return makeGraph(scrollId, levels)
}

function makeXinfaState(mainScrollId: string | null, subScrollIds: readonly string[], graphs: Readonly<Record<string, ScrollGraphProgress>>): XinfaPersistedState {
  const state = createInitialXinfaPersistedState(DEFAULT_STARTER_BASIC_SKILL_ID)
  state.ownedScrollIds = [...new Set([STARTER_XINFA_SCROLL_ID, ...Object.keys(graphs)])]
  state.xinfaDeck = { mainScrollId, subScrollIds: [...subScrollIds] }
  state.scrollGraphsById = { ...graphs }
  return state
}

describe('Item #6: XINFA_BALANCE_CONFIG x5 Insight, x2 Time & decoupled Root Lv2+ duration', () => {
  it('applies exact node-type Insight weights, x5 Insight, 1x combatExp, and x2 duration across all 42 manuals', () => {
    expect(XINFA_BALANCE_CONFIG.insightCostMultiplierK).toBe(5)
    expect(XINFA_BALANCE_CONFIG.durationMultiplierK).toBe(2)
    expect(XINFA_BALANCE_CONFIG.combatExpMultiplierK).toBe(1)
    expect(XINFA_BALANCE_CONFIG.nodeTypeInsightWeights).toEqual({ stat: 1.0, root: 1.5, skill: 2.0, passive: 2.5 })
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(42)

    for (const scroll of XINFA_SCROLL_CATALOG_V3) {
      const root = scroll.nodes.find((n) => n.isRoot)!
      const lv1Costs = computeNodeUpgradeCosts({ scrollTier: scroll.tier, node: root, targetLevel: 1 })
      expect(lv1Costs.insightCost).toBe(0)
      expect(lv1Costs.combatExpCost).toBe(0)
      const lv1Dur = computeNodeLearningDuration(root, 0, 1, scroll.tier)
      expect(lv1Dur.baseDurationSec).toBe(10)
      expect(lv1Dur.effectiveDurationSec).toBe(10)

      // Root Lv2+ Insight scales by root weight (1.5) * K (5) = 7.5x, while duration scales strictly by 2x (NOT 10x).
      const unscaledLv2 = resolveUnscaledBaseInsightCostForNodeLevel(scroll.tier, root, 2)
      const scaledLv2 = resolveBaseInsightCostForNodeLevel(scroll.tier, root, 2)
      expect(scaledLv2).toBe(Math.round(unscaledLv2 * 1.5 * 5))
      const durLv2 = computeNodeLearningDuration(root, 0, 2, scroll.tier)
      expect(durLv2.baseDurationSec).toBeLessThanOrEqual(5130)
      const expected1xLv2 = Math.max(30, Math.min(2565, Math.round(Math.max(30, Math.min(900, Math.round((unscaledLv2 / 1.35) * 0.5))) * 1.35)))
      expect(Math.abs(durLv2.baseDurationSec - expected1xLv2 * 2)).toBeLessThanOrEqual(2)

      // Non-root stat (1.0x), skill (2.0x), passive (2.5x).
      for (const n of scroll.nodes) {
        if (n.isRoot) continue
        const unscaled = resolveUnscaledBaseInsightCostForNodeLevel(scroll.tier, n, 1)
        const scaled = resolveBaseInsightCostForNodeLevel(scroll.tier, n, 1)
        const expectedW = n.type === 1 ? 2.0 : n.type === 3 ? 2.5 : 1.0
        expect(scaled).toBe(Math.round(unscaled * expectedW * 5))
        if (n.type === 1) {
          const c = computeNodeUpgradeCosts({ scrollTier: scroll.tier, node: n, targetLevel: 1 })
          expect(c.combatExpCost).toBe(n.combatExpCostPerLevel)
        }
      }
    }
  })
})

describe('Item #8: All 15 Heart Method Root 2s regen, in/OOC ticks & combat baseline disable', () => {
  it('assigns non-zero tailored Root 2s HP/MP regen to all 15 Heart Methods and 0 to all 27 Martial Skills', () => {
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(15)
    expect(MARTIAL_SKILL_MANUALS_V3).toHaveLength(27)

    for (const hm of HEART_METHOD_SCROLLS_V3) {
      const root = hm.nodes.find((n) => n.isRoot)!
      expect(root.flatStats?.flatHpRegenPerTick ?? 0).toBeGreaterThan(0)
      expect(root.flatStats?.flatMpRegenPerTick ?? 0).toBeGreaterThan(0)
    }
    for (const ms of MARTIAL_SKILL_MANUALS_V3) {
      for (const n of ms.nodes) {
        expect(n.flatStats?.flatHpRegenPerTick ?? 0).toBe(0)
        expect(n.flatStats?.flatMpRegenPerTick ?? 0).toBe(0)
      }
    }

    // Starter co_ban_noi_cong Lv1 already yields visible non-zero +4 HP / +3 MP per 2s tick.
    const starterState = createInitialXinfaPersistedState(DEFAULT_STARTER_BASIC_SKILL_ID)
    const deck = resolveXinfaDeckEffects({ state: starterState, selfCultivatedNeiLi: 10 })
    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: deck.contributions,
    })
    expect(assembled.flatHpRegenPerTick).toBe(4)
    expect(assembled.flatMpRegenPerTick).toBe(3)
  })

  it('converts timed hpRegenPerSecond/mpRegenPerSecond consumables into 2s ticks without OOC double-healing', () => {
    const base = assembleUnitStats({ realmId: 'postnatal', layer0BaseStats: createInitialLayer0BaseStats(), layer0WeaponMasteries: createInitialWeaponMasteries() })
    const wineMods = [
      { id: 'wine_hp', sourceId: 'wine', sourceType: 'buff' as const, stat: 'hpRegenPerSecond' as const, flat: 5 },
      { id: 'wine_mp', sourceId: 'wine', sourceType: 'buff' as const, stat: 'mpRegenPerSecond' as const, flat: 4 },
    ]
    const buffed = applyCombatModifiersToAssembledStats(base, wineMods)
    expect(buffed.flatHpRegenPerTick).toBe(base.flatHpRegenPerTick + 10)
    expect(buffed.flatMpRegenPerTick).toBe(base.flatMpRegenPerTick + 8)
    const resolvedNoBuff = buildResolvedCombatStatsFromAssembled({ assembled: base, zoneTierIndex: 0 })
    const resolvedWithBuff = buildResolvedCombatStatsFromAssembled({ assembled: base, zoneTierIndex: 0, timedModifiers: wineMods })
    expect(resolvedWithBuff.hpRegenPerSecond).toBe(resolvedNoBuff.hpRegenPerSecond)
    expect(resolvedWithBuff.mpRegenPerSecond).toBe(resolvedNoBuff.mpRegenPerSecond)

    const runtime = new WorldCombatRuntime({
      catalog: { skillsBySlot: VO_MON_SKILL_BY_SLOT, getSpawnsForZone: () => [], getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] },
      random: () => 0.4,
    })
    const slices = createInitialSessionSlices(1_000, STARTER_ZONE_DEF)
    slices.professionEconomy!.activeConsumableBuffs = [
      {
        consumableId: 'wine_test',
        nameKey: 'test.wine',
        isAlcohol: true,
        expiresAtMs: 60_000,
        insightBonusMultiplier: 1,
        statModifiers: wineMods,
      },
    ]
    runtime.setM2Context({
      progression: createDefaultProgressionSlice(),
      equipment: createDefaultEquipmentSlice(),
      equippedCombatKitId: 'vo_mon_basic',
      sectRegistry: createDefaultMartialSectRegistry(),
      professionEconomy: slices.professionEconomy,
      runtimeNowMs: 1_000,
      getV3AssembledStats: () => base,
      xinfaLoadout: { slot1: DEFAULT_STARTER_BASIC_SKILL_ID, slotQ: null },
      xinfaLearnedSkillIds: [DEFAULT_STARTER_BASIC_SKILL_ID],
    })
    runtime.resetZoneRuntime({ ...STARTER_ZONE_DEF, id: 'zone_du_tien_dao' }, slices.player, slices.world, slices.combat, 1_000)
    const pEnt = runtime.getPlayerCombatEntity()!
    runtime.hitPipeline.vitals.applyDirectDamage(pEnt, 200, 'damage', 'test')
    runtime.hitPipeline.vitals.spendMp(pEnt, 60, 'test')
    const hp0 = pEnt.currentHp
    const mp0 = pEnt.currentMp
    runtime.tick(1.0, slices.player, slices.world, slices.combat, 2_000)
    runtime.tick(1.0, slices.player, slices.world, slices.combat, 3_000)
    // 2s OOC regen = 2s baseline regen + single 2s periodic tick (+10 HP / +8 MP), NOT double-counted +20 / +16.
    expect(pEnt.currentHp - hp0).toBe(Math.floor(resolvedNoBuff.hpRegenPerSecond * 2) + 10)
    expect(pEnt.currentMp - mp0).toBe(Math.floor(resolvedNoBuff.mpRegenPerSecond * 2) + 8)
  })

  it('fires 2s Xinfa ticks both in-combat and OOC while keeping baseline regen strictly OOC', () => {
    const runtime = new WorldCombatRuntime({
      catalog: { skillsBySlot: VO_MON_SKILL_BY_SLOT, getSpawnsForZone: () => [], getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id] },
      random: () => 0.4,
    })
    const slices = createInitialSessionSlices(1_000, STARTER_ZONE_DEF)
    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [{ sourceId: 'hm_root', layer: 5, flatStats: { flatHpRegenPerTick: 12, flatMpRegenPerTick: 8 } }],
    })
    runtime.setM2Context({
      progression: createDefaultProgressionSlice(),
      equipment: createDefaultEquipmentSlice(),
      equippedCombatKitId: 'vo_mon_basic',
      sectRegistry: createDefaultMartialSectRegistry(),
      getV3AssembledStats: () => assembled,
      xinfaLoadout: { slot1: DEFAULT_STARTER_BASIC_SKILL_ID, slotQ: null },
      xinfaLearnedSkillIds: [DEFAULT_STARTER_BASIC_SKILL_ID],
    })
    runtime.resetZoneRuntime({ ...STARTER_ZONE_DEF, id: 'zone_du_tien_dao' }, slices.player, slices.world, slices.combat, 1_000)
    const pEnt = runtime.getPlayerCombatEntity()!
    runtime.hitPipeline.vitals.applyDirectDamage(pEnt, 60, 'damage', 'test')
    runtime.hitPipeline.vitals.spendMp(pEnt, 40, 'test')
    const pActor = (runtime as unknown as { playerActor: { combatStanceRemainingSec: number } }).playerActor
    pActor.combatStanceRemainingSec = 5.0
    const hp0 = pEnt.currentHp
    const mp0 = pEnt.currentMp
    runtime.tick(1.0, slices.player, slices.world, slices.combat, 2_000)
    expect(pEnt.currentHp).toBe(hp0)
    expect(pEnt.currentMp).toBe(mp0)
    runtime.tick(1.0, slices.player, slices.world, slices.combat, 3_000)
    expect(pEnt.currentHp - hp0).toBe(12)
    expect(pEnt.currentMp - mp0).toBe(8)
  })
})

describe('Item #13: Realm formula simulation across archetypes, anti-cheese & one-time save recalibration', () => {
  it('validates Min-0, Day-1 wide cheese, Day-7 weapon/hoarding cheese, and M1/M2/M3 x 4 archetypes with real catalog manuals', () => {
    const emptyBody = createInitialBodyChaptersV3State()
    const base = createInitialLayer0BaseStats()
    const zeroWep = createInitialWeaponMasteries()

    const cases = [
      {
        name: 'Min-0',
        expectedRealm: 'postnatal',
        expectedFocus: 'balanced',
        unitStats: { layer0BaseStats: { ...base, tiLi: 4, shenFa: 2, genGu: 2, neiLi: 2, zhiJue: 2, jingJue: 2 }, layer0WeaponMasteries: zeroWep, totalInsightGained: 0 },
        body: emptyBody,
        xinfa: makeXinfaState(STARTER_XINFA_SCROLL_ID, [], { [STARTER_XINFA_SCROLL_ID]: makeGraph(STARTER_XINFA_SCROLL_ID, { [STARTER_XINFA_ROOT_NODE_ID]: 1 }) }),
      },
      {
        name: 'Day1-WideCheese',
        expectedRealm: 'postnatal',
        expectedFocus: null,
        unitStats: { layer0BaseStats: { ...base, tiLi: 17, shenFa: 16, genGu: 15, neiLi: 14, zhiJue: 13, jingJue: 13 }, layer0WeaponMasteries: { ...zeroWep, quyen: 14 }, totalInsightGained: 1_500 },
        body: (() => { const b = createInitialBodyChaptersV3State(); b.toiCotLevel = 2; return b })(),
        xinfa: makeXinfaState(STARTER_XINFA_SCROLL_ID, ['giang_ho_huyen_am_tam_phap'], {
          [STARTER_XINFA_SCROLL_ID]: makeGraph(STARTER_XINFA_SCROLL_ID, { [STARTER_XINFA_ROOT_NODE_ID]: 1, cbnc_luyen_hinh: 1 }),
          giang_ho_huyen_am_tam_phap: makeGraph('giang_ho_huyen_am_tam_phap', { ghha_root: 1 }),
          giang_ho_ngu_phong_kiem_quyet: makeGraph('giang_ho_ngu_phong_kiem_quyet', { ghnpkq_root: 1 }),
        }),
      },
      {
        name: 'Day7-WeaponCheese',
        expectedRealm: ['postnatal', 'innate'] as readonly string[],
        expectedFocus: 'martial',
        unitStats: { layer0BaseStats: { ...base, tiLi: 16, shenFa: 14, genGu: 10, neiLi: 8, zhiJue: 8, jingJue: 8 }, layer0WeaponMasteries: { ...zeroWep, kiem: 120 }, totalInsightGained: 3_000 },
        body: emptyBody,
        xinfa: makeXinfaState(STARTER_XINFA_SCROLL_ID, [], { [STARTER_XINFA_SCROLL_ID]: makeGraph(STARTER_XINFA_SCROLL_ID, { [STARTER_XINFA_ROOT_NODE_ID]: 1 }) }),
      },
      {
        name: 'Day7-ShopBookHoarding',
        expectedRealm: 'postnatal',
        expectedFocus: null,
        unitStats: { layer0BaseStats: { ...base, tiLi: 20, shenFa: 18, genGu: 18, neiLi: 16, zhiJue: 14, jingJue: 14 }, layer0WeaponMasteries: { ...zeroWep, kiem: 20 }, totalInsightGained: 4_000 },
        body: emptyBody,
        xinfa: makeXinfaState(STARTER_XINFA_SCROLL_ID, [], {
          [STARTER_XINFA_SCROLL_ID]: makeGraph(STARTER_XINFA_SCROLL_ID, { [STARTER_XINFA_ROOT_NODE_ID]: 1 }),
          ...Object.fromEntries(MARTIAL_SKILL_MANUALS_V3.slice(0, 12).map((m) => [m.scrollId, seedScrollWithPaidLevels(m.scrollId, 1, 1, 1)])),
        }),
      },
      // M1 (Innate) x 4 archetypes
      {
        name: 'M1-Martial',
        expectedRealm: 'innate',
        expectedFocus: 'martial',
        unitStats: { layer0BaseStats: { ...base, tiLi: 34, shenFa: 22, genGu: 12, neiLi: 10, zhiJue: 12, jingJue: 10 }, layer0WeaponMasteries: { ...zeroWep, quyen: 68 }, totalInsightGained: 4_500 },
        body: (() => { const b = createInitialBodyChaptersV3State(); b.toiCotLevel = 3; return b })(),
        xinfa: makeXinfaState('thieu_lam_thien_tong_van_thu', [STARTER_XINFA_SCROLL_ID], {
          thieu_lam_thien_tong_van_thu: seedScrollWithPaidLevels('thieu_lam_thien_tong_van_thu', 2, 1, 2),
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 2, 2, 2),
          bk_tl_la_han_quyen: seedScrollWithPaidLevels('bk_tl_la_han_quyen', 2, 2, 3),
          giang_ho_cuong_phong_dao_phap: seedScrollWithPaidLevels('giang_ho_cuong_phong_dao_phap', 2, 2, 2),
        }),
      },
      {
        name: 'M1-Internal',
        expectedRealm: 'innate',
        expectedFocus: 'internal',
        unitStats: { layer0BaseStats: { ...base, tiLi: 10, shenFa: 12, genGu: 12, neiLi: 36, zhiJue: 14, jingJue: 12 }, layer0WeaponMasteries: { ...zeroWep, kiem: 25 }, totalInsightGained: 5_500 },
        body: (() => { const b = createInitialBodyChaptersV3State(); b.toiCotLevel = 3; return b })(),
        xinfa: makeXinfaState('vo_dang_noi_dan_tam_phap', [STARTER_XINFA_SCROLL_ID], {
          vo_dang_noi_dan_tam_phap: seedScrollWithPaidLevels('vo_dang_noi_dan_tam_phap', 3, 2, 3),
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 2, 2, 3),
          bk_vd_than_mon_thap_tam_kiem: seedScrollWithPaidLevels('bk_vd_than_mon_thap_tam_kiem', 1, 1, 2),
        }),
      },
      {
        name: 'M1-PureInternal',
        expectedRealm: 'innate',
        expectedFocus: 'internal',
        unitStats: { layer0BaseStats: { ...base, tiLi: 8, shenFa: 10, genGu: 10, neiLi: 38, zhiJue: 12, jingJue: 10 }, layer0WeaponMasteries: zeroWep, totalInsightGained: 5_000 },
        body: emptyBody,
        xinfa: makeXinfaState('vo_dang_noi_dan_tam_phap', [STARTER_XINFA_SCROLL_ID], {
          vo_dang_noi_dan_tam_phap: seedScrollWithPaidLevels('vo_dang_noi_dan_tam_phap', 3, 2, 3),
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 2, 2, 2),
        }),
      },
      {
        name: 'M1-Body',
        expectedRealm: 'innate',
        expectedFocus: 'body',
        unitStats: { layer0BaseStats: { ...base, tiLi: 14, shenFa: 10, genGu: 28, neiLi: 10, zhiJue: 10, jingJue: 10 }, layer0WeaponMasteries: { ...zeroWep, quyen: 25 }, totalInsightGained: 3_500 },
        body: makeBodyState(1, 1, 9),
        xinfa: makeXinfaState(STARTER_XINFA_SCROLL_ID, [], {
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 2, 2, 2),
          giang_ho_cuong_phong_dao_phap: seedScrollWithPaidLevels('giang_ho_cuong_phong_dao_phap', 1, 1, 1),
        }),
      },
      {
        name: 'M1-Balanced',
        expectedRealm: 'innate',
        expectedFocus: 'balanced',
        unitStats: { layer0BaseStats: { ...base, tiLi: 28, shenFa: 18, genGu: 24, neiLi: 24, zhiJue: 14, jingJue: 12 }, layer0WeaponMasteries: { ...zeroWep, kiem: 45 }, totalInsightGained: 4_500 },
        body: (() => { const b = makeBodyState(1, 0, 4); b.toiCotLevel = 5; return b })(),
        xinfa: makeXinfaState('vo_dang_noi_dan_tam_phap', [STARTER_XINFA_SCROLL_ID], {
          vo_dang_noi_dan_tam_phap: seedScrollWithPaidLevels('vo_dang_noi_dan_tam_phap', 2, 2, 2),
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 2, 2, 2),
          giang_ho_ngu_phong_kiem_quyet: seedScrollWithPaidLevels('giang_ho_ngu_phong_kiem_quyet', 2, 1, 3),
        }),
      },
      // M2 (Grandmaster) x 4 archetypes
      {
        name: 'M2-Martial',
        expectedRealm: 'grandmaster',
        expectedFocus: 'martial',
        unitStats: { layer0BaseStats: { ...base, tiLi: 78, shenFa: 52, genGu: 24, neiLi: 20, zhiJue: 26, jingJue: 18 }, layer0WeaponMasteries: { ...zeroWep, quyen: 125 }, totalInsightGained: 28_000 },
        body: makeBodyState(1, 1, 9),
        xinfa: makeXinfaState('thieu_lam_thien_tong_van_thu', [STARTER_XINFA_SCROLL_ID], {
          thieu_lam_thien_tong_van_thu: seedScrollWithPaidLevels('thieu_lam_thien_tong_van_thu', 3, 2, 3),
          bk_tl_ban_nhuoc_chuong: seedScrollWithPaidLevels('bk_tl_ban_nhuoc_chuong', 3, 3, 3),
          bk_tl_dai_luc_kim_cang_chuong: seedScrollWithPaidLevels('bk_tl_dai_luc_kim_cang_chuong', 3, 3, 3),
          bk_tl_la_han_quyen: seedScrollWithPaidLevels('bk_tl_la_han_quyen', 3, 2, 3),
          giang_ho_cuong_phong_dao_phap: seedScrollWithPaidLevels('giang_ho_cuong_phong_dao_phap', 3, 2, 3),
        }),
      },
      {
        name: 'Day12-MartialWep165',
        expectedRealm: 'grandmaster',
        expectedFocus: 'martial',
        unitStats: { layer0BaseStats: { ...base, tiLi: 78, shenFa: 52, genGu: 24, neiLi: 20, zhiJue: 26, jingJue: 18 }, layer0WeaponMasteries: { ...zeroWep, quyen: 165 }, totalInsightGained: 28_000 },
        body: makeBodyState(1, 1, 9),
        xinfa: makeXinfaState('thieu_lam_thien_tong_van_thu', [STARTER_XINFA_SCROLL_ID], {
          thieu_lam_thien_tong_van_thu: seedScrollWithPaidLevels('thieu_lam_thien_tong_van_thu', 3, 2, 3),
          bk_tl_ban_nhuoc_chuong: seedScrollWithPaidLevels('bk_tl_ban_nhuoc_chuong', 3, 3, 3),
          bk_tl_dai_luc_kim_cang_chuong: seedScrollWithPaidLevels('bk_tl_dai_luc_kim_cang_chuong', 3, 3, 3),
          bk_tl_la_han_quyen: seedScrollWithPaidLevels('bk_tl_la_han_quyen', 3, 2, 3),
          giang_ho_cuong_phong_dao_phap: seedScrollWithPaidLevels('giang_ho_cuong_phong_dao_phap', 3, 2, 3),
        }),
      },
      {
        name: 'M2-Internal',
        expectedRealm: 'grandmaster',
        expectedFocus: 'internal',
        unitStats: { layer0BaseStats: { ...base, tiLi: 20, shenFa: 26, genGu: 28, neiLi: 80, zhiJue: 34, jingJue: 28 }, layer0WeaponMasteries: { ...zeroWep, kiem: 50 }, totalInsightGained: 35_000 },
        body: makeBodyState(1, 1, 9),
        xinfa: makeXinfaState('vo_dang_cuu_duong_cong', ['vo_dang_noi_dan_tam_phap', STARTER_XINFA_SCROLL_ID], {
          vo_dang_cuu_duong_cong: seedScrollWithPaidLevels('vo_dang_cuu_duong_cong', 4, 3, 3),
          vo_dang_noi_dan_tam_phap: seedScrollWithPaidLevels('vo_dang_noi_dan_tam_phap', 3, 3, 3),
          [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 4, 4, 3),
          bk_vd_than_mon_thap_tam_kiem: seedScrollWithPaidLevels('bk_vd_than_mon_thap_tam_kiem', 2, 2, 2),
        }),
      },
      {
        name: 'M2-Body',
        expectedRealm: 'grandmaster',
        expectedFocus: 'body',
        unitStats: { layer0BaseStats: { ...base, tiLi: 30, shenFa: 20, genGu: 70, neiLi: 22, zhiJue: 18, jingJue: 20 }, layer0WeaponMasteries: { ...zeroWep, quyen: 55 }, totalInsightGained: 22_000 },
        body: makeBodyState(2, 2, 18),
        xinfa: makeXinfaState('thieu_lam_kim_chung_trao', [STARTER_XINFA_SCROLL_ID], {
          thieu_lam_kim_chung_trao: seedScrollWithPaidLevels('thieu_lam_kim_chung_trao', 2, 2, 2),
          bk_tl_la_han_quyen: seedScrollWithPaidLevels('bk_tl_la_han_quyen', 2, 2, 2),
        }),
      },
      {
        name: 'M2-Balanced',
        expectedRealm: 'grandmaster',
        expectedFocus: 'balanced',
        unitStats: { layer0BaseStats: { ...base, tiLi: 76, shenFa: 45, genGu: 56, neiLi: 60, zhiJue: 30, jingJue: 24 }, layer0WeaponMasteries: { ...zeroWep, kiem: 90 }, totalInsightGained: 28_000 },
        body: makeBodyState(2, 1, 14),
        xinfa: makeXinfaState('vo_dang_cuu_duong_cong', ['vo_dang_noi_dan_tam_phap'], {
          vo_dang_cuu_duong_cong: seedScrollWithPaidLevels('vo_dang_cuu_duong_cong', 3, 2, 3),
          vo_dang_noi_dan_tam_phap: seedScrollWithPaidLevels('vo_dang_noi_dan_tam_phap', 3, 2, 2),
          bk_vd_thai_cuc_kiem: seedScrollWithPaidLevels('bk_vd_thai_cuc_kiem', 3, 2, 2),
          giang_ho_ngu_phong_kiem_quyet: seedScrollWithPaidLevels('giang_ho_ngu_phong_kiem_quyet', 3, 2, 3),
        }),
      },
      // M3 (Great Grandmaster) x 4 archetypes
      {
        name: 'M3-Martial',
        expectedRealm: 'great_grandmaster',
        expectedFocus: 'martial',
        unitStats: { layer0BaseStats: { ...base, tiLi: 145, shenFa: 100, genGu: 48, neiLi: 40, zhiJue: 50, jingJue: 38 }, layer0WeaponMasteries: { ...zeroWep, con: 175 }, totalInsightGained: 90_000 },
        body: makeBodyState(2, 2, 18),
        xinfa: makeXinfaState('thieu_lam_kim_chung_trao', ['thieu_lam_thien_tong_van_thu'], {
          thieu_lam_kim_chung_trao: seedScrollWithPaidLevels('thieu_lam_kim_chung_trao', 3, 3, 3),
          bk_tl_tam_gioi_quy_thien: seedScrollWithPaidLevels('bk_tl_tam_gioi_quy_thien', 4, 4, 3),
          bk_tl_phuc_ma_thap_bat_con: seedScrollWithPaidLevels('bk_tl_phuc_ma_thap_bat_con', 4, 4, 3),
          bk_tl_thien_truc_tuyet_dao: seedScrollWithPaidLevels('bk_tl_thien_truc_tuyet_dao', 4, 3, 3),
          bk_tl_vi_da_con: seedScrollWithPaidLevels('bk_tl_vi_da_con', 3, 3, 3),
        }),
      },
      {
        name: 'M3-Internal',
        expectedRealm: 'great_grandmaster',
        expectedFocus: 'internal',
        unitStats: { layer0BaseStats: { ...base, tiLi: 40, shenFa: 48, genGu: 50, neiLi: 148, zhiJue: 60, jingJue: 52 }, layer0WeaponMasteries: { ...zeroWep, kiem: 80 }, totalInsightGained: 110_000 },
        body: makeBodyState(2, 2, 18),
        xinfa: makeXinfaState('vo_dang_thuan_duong_vo_cuc', ['vo_dang_thai_cuc_than_cong', 'vo_dang_cuu_duong_cong'], {
          vo_dang_thuan_duong_vo_cuc: seedScrollWithPaidLevels('vo_dang_thuan_duong_vo_cuc', 5, 4, 3),
          vo_dang_thai_cuc_than_cong: seedScrollWithPaidLevels('vo_dang_thai_cuc_than_cong', 4, 3, 3),
          vo_dang_cuu_duong_cong: seedScrollWithPaidLevels('vo_dang_cuu_duong_cong', 4, 3, 3),
          bk_vd_thai_cuc_kiem: seedScrollWithPaidLevels('bk_vd_thai_cuc_kiem', 3, 2, 2),
        }),
      },
      {
        name: 'M3-Body',
        expectedRealm: 'great_grandmaster',
        expectedFocus: 'body',
        unitStats: { layer0BaseStats: { ...base, tiLi: 60, shenFa: 42, genGu: 138, neiLi: 44, zhiJue: 36, jingJue: 40 }, layer0WeaponMasteries: { ...zeroWep, quyen: 95 }, totalInsightGained: 75_000 },
        body: makeBodyState(3, 3, 27, 4),
        xinfa: makeXinfaState('thieu_lam_kim_chung_trao', ['thieu_lam_thien_tong_van_thu'], {
          thieu_lam_kim_chung_trao: seedScrollWithPaidLevels('thieu_lam_kim_chung_trao', 3, 3, 3),
          bk_tl_dai_luc_kim_cang_chuong: seedScrollWithPaidLevels('bk_tl_dai_luc_kim_cang_chuong', 3, 2, 3),
        }),
      },
      {
        name: 'M3-Balanced',
        expectedRealm: 'great_grandmaster',
        expectedFocus: 'balanced',
        unitStats: { layer0BaseStats: { ...base, tiLi: 136, shenFa: 85, genGu: 105, neiLi: 112, zhiJue: 55, jingJue: 50 }, layer0WeaponMasteries: { ...zeroWep, kiem: 140 }, totalInsightGained: 90_000 },
        body: makeBodyState(3, 2, 24, 2),
        xinfa: makeXinfaState('vo_dang_thai_cuc_than_cong', ['vo_dang_cuu_duong_cong', 'thieu_lam_kim_chung_trao'], {
          vo_dang_thai_cuc_than_cong: seedScrollWithPaidLevels('vo_dang_thai_cuc_than_cong', 4, 3, 3),
          vo_dang_cuu_duong_cong: seedScrollWithPaidLevels('vo_dang_cuu_duong_cong', 3, 3, 3),
          bk_vd_thai_cuc_kiem: seedScrollWithPaidLevels('bk_vd_thai_cuc_kiem', 4, 3, 3),
          bk_vd_thai_cuc_quyen: seedScrollWithPaidLevels('bk_vd_thai_cuc_quyen', 3, 3, 3),
          giang_ho_ngu_phong_kiem_quyet: seedScrollWithPaidLevels('giang_ho_ngu_phong_kiem_quyet', 4, 3, 3),
        }),
      },
    ] as const

    const summaryRows: string[] = []
    const results = cases.map((c) => ({ c, res: evaluateAutomaticRealmProgress(c.unitStats, c.body, c.xinfa, 'postnatal') }))
    for (const { c, res } of results) {
      summaryRows.push(
        `${c.name.padEnd(22)} score=${String(res.attainmentScore).padStart(4)} realm=${res.resolvedRealmId.padEnd(17)} focus=${res.buildFocus.padEnd(8)} maxStat=${Math.max(res.selfStats.tiLi, res.selfStats.shenFa, res.selfStats.genGu, res.selfStats.neiLi, res.selfStats.zhiJue, res.selfStats.jingJue)} mastery=${res.selfStats.highestWeaponMastery}`,
      )
    }
    console.info('[Item13Sim]\n' + summaryRows.join('\n'))
    for (const { c, res } of results) {
      if (Array.isArray(c.expectedRealm)) {
        expect(c.expectedRealm, `${c.name} resolvedRealmId`).toContain(res.resolvedRealmId)
      } else {
        expect(res.resolvedRealmId, `${c.name} resolvedRealmId`).toBe(c.expectedRealm)
      }
      if (c.expectedFocus) {
        expect(res.buildFocus, `${c.name} buildFocus`).toBe(c.expectedFocus)
      }
    }
    expect(summaryRows.length).toBe(cases.length)
  })

  it('recalibrates inflated legacy saves once via realmRecalibratedV35 while preserving claimed achievements and post-load Tan Cong monotonicity', () => {
    const nowMs = 1_700_000_000_000
    const slices = createInitialSessionSlices(nowMs, STARTER_ZONE_DEF)
    // Simulate an inflated Day-1 pre-v3.5 legacy save stuck at 'grandmaster' without realmRecalibratedV35.
    delete slices.player.realmRecalibratedV35
    slices.player.realmId = 'grandmaster'
    slices.player.originId = DEFAULT_ORIGIN_ID
    slices.unitStatsV3!.realmId = 'grandmaster'
    slices.unitStatsV3!.layer0BaseStats = { ...createInitialLayer0BaseStats(), tiLi: 16, shenFa: 15, genGu: 14, neiLi: 12, zhiJue: 10, jingJue: 10 }
    slices.wuxiaContent!.achievementReceipts.ach_grandmaster_legacy = nowMs - 10_000
    slices.wuxiaContent!.unlockedTitleIds.push('title_test_legacy')

    const envelope = { version: SAVE_SCHEMA_VERSION, savedAtMs: nowMs, slices }
    const parsed = parseAndValidateRestoreBundle(envelope)
    expect(parsed.ok).toBe(true)
    expect(parsed.slices?.player.realmId).toBe('postnatal')
    expect(parsed.slices?.unitStatsV3.realmId).toBe('postnatal')
    expect(parsed.slices?.player.realmRecalibratedV35).toBe(true)
    expect(parsed.slices?.wuxiaContent.achievementReceipts.ach_grandmaster_legacy).toBe(nowMs - 10_000)
    expect(parsed.slices?.wuxiaContent.unlockedTitleIds).toContain('title_test_legacy')

    // SessionCoordinator restoreAndSettle also keeps monotonicity intact once realmRecalibratedV35 is true.
    const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }) })
    session.bootOrRestore(nowMs)
    const validInnate = session.getDetachedSlices()
    validInnate.player.realmId = 'innate'
    validInnate.unitStatsV3!.realmId = 'innate'
    validInnate.xinfaV3 = makeXinfaState(STARTER_XINFA_SCROLL_ID, [], {
      [STARTER_XINFA_SCROLL_ID]: seedScrollWithPaidLevels(STARTER_XINFA_SCROLL_ID, 4, 3, 2),
    })
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: validInnate }, nowMs)
    expect(session.dispatchV3Action({ kind: 'xinfa_v3.tan_cong_scroll', scrollId: STARTER_XINFA_SCROLL_ID }).ok).toBe(true)
    expect(session.getDetachedSlices().player.realmId).toBe('innate')
  })
})
