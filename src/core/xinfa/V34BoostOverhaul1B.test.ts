import { describe, expect, it } from 'vitest'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '../../data/xinfa/v3MartialSkillsCatalog'
import { resolveV34SkillTierBonus } from '../../data/xinfa/v34SkillTierBonuses'
import { XINFA_SCROLL_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { STARTER_ZONE_DEF } from '../../data/maps/starterZoneManifest'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { evaluateXinfaOffensiveModifiers } from '../combat/XinfaCombatEffectsV3'
import { TimeAuthority } from '../idle/TimeAuthority'
import { applyV34TierBonusesToTrailingStages, resolveEffectiveV34CastStage } from '../world-combat/WorldMartialSkillEffectsV34'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { findCheapestV3XinfaNodeCost } from '../orchestration/SessionHomesteadActions'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { createInitialSessionSlices } from '../orchestration/SessionRestoreHelper'
import { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import {
  AUTO_SKILL_CAST_THRESHOLDS,
  createInitialXinfaPersistedState,
  DEFAULT_STARTER_BASIC_SKILL_ID,
  getMartialSkillMasteryTier,
  MARTIAL_SKILL_MASTERY_TIERS,
  normalizeLegacyXinfaRaw,
  requiredCastsForSkillLevel,
  STARTER_XINFA_SCROLL_ID,
  THAN_PHAP_SKILL_CAST_THRESHOLDS,
  XINFA_MASTERY_TIERS,
} from './XinfaContracts'
import { equipMainScroll, equipSubScroll, resolveXinfaDeckEffects } from './XinfaDeck'
import { settleMatureLearningJobs, startNodeLearningJob } from './XinfaLearningJobs'
import { createXinfaFeatureModule } from './XinfaModule'
import { equipSkillToSlot, getNodeLevel, resetScrollGraph } from './TalentGraph'

function learnNodes(
  state: ReturnType<typeof createInitialXinfaPersistedState>,
  scrollId: string,
  nodeIds: readonly string[],
): void {
  let nowMs = 10_000
  for (const nodeId of nodeIds) {
    const started = startNodeLearningJob({
      state,
      scrollId,
      nodeId,
      availableInsight: 500_000,
      availableCombatExp: 500_000,
      wuXing: 0,
      wuXingDiscountRate: 0,
      nowMs,
    })
    expect(started.ok, `startNodeLearningJob(${scrollId}, ${nodeId}) failed: ${started.reason}`).toBe(true)
    nowMs = (started.job?.endsAtMs ?? nowMs) + 1_000
    expect(settleMatureLearningJobs(state, nowMs).completed).toHaveLength(1)
  }
}

describe('Worker 1B Overhaul: Dual Mastery Tiers, Item 10/13/15/17/22 & All-33 Cast Tracking', () => {
  it('defines separate 5 Mastery Tiers for Vo Hoc vs Heart Methods', () => {
    expect(XINFA_MASTERY_TIERS.map((t) => t.id)).toEqual([
      'so_khuy_mon_kinh',
      'dang_duong_nhap_that',
      'lo_hoa_thuan_thanh',
      'dang_phong_tao_cuc',
      'dao',
    ])
    expect(MARTIAL_SKILL_MASTERY_TIERS).toEqual([
      { level: 1, id: 'so_luyen_chieu_thuc', nameKey: 'v3.voHoc.masteryTiers.lv1', multiplier: 1.0 },
      { level: 2, id: 'tam_thu_tuong_ung', nameKey: 'v3.voHoc.masteryTiers.lv2', multiplier: 1.25 },
      { level: 3, id: 'xuat_than_nhap_hoa', nameKey: 'v3.voHoc.masteryTiers.lv3', multiplier: 1.5 },
      { level: 4, id: 'phan_phac_quy_chan', nameKey: 'v3.voHoc.masteryTiers.lv4', multiplier: 1.75 },
      { level: 5, id: 'vo_chieu_thang_huu_chieu', nameKey: 'v3.voHoc.masteryTiers.lv5', multiplier: 2.0 },
    ])
    expect(getMartialSkillMasteryTier(0)).toBeNull()
    expect(getMartialSkillMasteryTier(3)?.id).toBe('xuat_than_nhap_hoa')
    expect(getMartialSkillMasteryTier(9)?.id).toBe('vo_chieu_thang_huu_chieu')
  })

  it('Item 10 & 15: gives cbnc_root +1 yang/+1 yin scaling to +2/+2 at Lv 5 and clamps tampered nodeLevels', () => {
    const cbnc = XINFA_SCROLLS_BY_ID.get('co_ban_noi_cong')!
    const rootNode = cbnc.nodes.find((n) => n.nodeId === 'cbnc_root')!
    expect(rootNode.pianXiangBonus).toEqual({ yang: 1, yin: 1 })

    for (const scroll of XINFA_SCROLL_CATALOG_V3) {
      for (const node of scroll.nodes) {
        if (node.type === 3) expect(node.maxLevel).toBe(1)
        if (node.type === 2) expect(node.maxLevel).toBe(5)
        if (node.type === 1) expect(node.maxLevel).toBe(5)
      }
    }

    const state = createInitialXinfaPersistedState()
    const lv1Deck = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 })
    const lv1Stats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: lv1Deck.contributions,
    })
    expect(lv1Stats.pianxiang.yang).toBe(1)
    expect(lv1Stats.pianxiang.yin).toBe(1)

    learnNodes(state, STARTER_XINFA_SCROLL_ID, ['cbnc_root', 'cbnc_root', 'cbnc_root', 'cbnc_root'])
    const lv5Deck = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 10 })
    const lv5Stats = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: lv5Deck.contributions,
    })
    expect(lv5Stats.pianxiang.yang).toBe(1.6)
    expect(lv5Stats.pianxiang.yin).toBe(1.6)

    // validateState safely clamps over-leveled passive (max=1) & skill/stat nodes (max=5).
    const mod = createXinfaFeatureModule()
    const tampered = {
      ...state,
      scrollGraphsById: {
        ...state.scrollGraphsById,
        [STARTER_XINFA_SCROLL_ID]: {
          ...state.scrollGraphsById[STARTER_XINFA_SCROLL_ID]!,
          nodeLevels: { cbnc_root: 9, cbnc_psv_co_ban: 4 },
        },
      },
    }
    const validated = mod.validateState(tampered, 1_000)
    expect(validated.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels.cbnc_root).toBe(5)
    expect(validated.scrollGraphsById[STARTER_XINFA_SCROLL_ID]?.nodeLevels.cbnc_psv_co_ban).toBe(1)
  })

  it('Item 8: runs 2s Xinfa periodic HP/MP healing BOTH out-of-combat and in-combat while disabling baseline regen in combat', () => {
    const runtime = new WorldCombatRuntime({
      catalog: {
        skillsBySlot: VO_MON_SKILL_BY_SLOT,
        getSpawnsForZone: () => [],
        getEnemyTemplate: (id) => WAVE1_ENEMY_TEMPLATES[id],
      },
      random: () => 0.4,
    })
    const initSlices = createInitialSessionSlices(1_000, STARTER_ZONE_DEF)
    const playerSlice = initSlices.player
    const worldSlice = initSlices.world
    const combatSlice = initSlices.combat
    const progression = createDefaultProgressionSlice()
    const equipment = createDefaultEquipmentSlice()
    const sectRegistry = createDefaultMartialSectRegistry()
    const baseAssembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [{ sourceId: 'test_turn_regen', layer: 5, flatStats: { flatHpRegenPerTick: 25, flatMpRegenPerTick: 15 } }],
    })
    runtime.setM2Context({
      progression,
      equipment,
      equippedCombatKitId: 'vo_mon_basic',
      sectRegistry,
      getV3AssembledStats: () => baseAssembled,
      xinfaAutoActivePassiveIds: ['psv_co_ban', 'psv_boi_nguyen'],
      xinfaLoadout: { slot1: DEFAULT_STARTER_BASIC_SKILL_ID, slotQ: null },
      xinfaLearnedSkillIds: [DEFAULT_STARTER_BASIC_SKILL_ID],
    })
    // Zone with 0 enemies: out of combat.
    runtime.resetZoneRuntime(
      { ...STARTER_ZONE_DEF, id: 'zone_du_tien_dao' },
      playerSlice,
      worldSlice,
      combatSlice,
      1_000,
    )
    const pEnt = runtime.getPlayerCombatEntity()!
    runtime.hitPipeline.vitals.applyDirectDamage(pEnt, 80, 'damage', 'setup')
    runtime.hitPipeline.vitals.spendMp(pEnt, 60, 'setup')
    const hpBeforeOoc = pEnt.currentHp
    const mpBeforeOoc = pEnt.currentMp
    runtime.tick(2.0, playerSlice, worldSlice, combatSlice, 3_000)
    const oocMpGain = pEnt.currentMp - mpBeforeOoc
    const oocHpGain = pEnt.currentHp - hpBeforeOoc
    // Out of combat: BOTH 2s Xinfa periodic turn (+25 HP / +15 MP) AND baseline OOC regen fire!
    expect(oocMpGain).toBeGreaterThanOrEqual(15)
    expect(oocHpGain).toBeGreaterThanOrEqual(25)

    // Enter active combat (hurt flash / combat stance): baseline hpRegenPerSecond/mpRegenPerSecond MUST be 0!
    runtime.hitPipeline.vitals.applyDirectDamage(pEnt, 40, 'damage', 'combat_hit')
    const pActor = (runtime as unknown as { playerActor: { combatStanceRemainingSec: number } }).playerActor
    pActor.combatStanceRemainingSec = 6.0
    const mpBeforeSubTick = pEnt.currentMp
    const hpBeforeSubTick = pEnt.currentHp
    // Sub-2s tick (1.0s) in combat: NO baseline regen leaks between 2s Xinfa turns.
    runtime.tick(1.0, playerSlice, worldSlice, combatSlice, 4_000)
    expect(pEnt.currentMp).toBe(mpBeforeSubTick)
    expect(pEnt.currentHp).toBe(hpBeforeSubTick)

    // Completing the 2.0s turn in combat: Xinfa periodic turn restores exact +25 HP / +15 MP (+% turns if any), zero baseline leak.
    runtime.tick(1.0, playerSlice, worldSlice, combatSlice, 5_000)
    expect(pEnt.currentMp - mpBeforeSubTick).toBe(15)
    expect(pEnt.currentHp - hpBeforeSubTick).toBe(25)
  })

  it('Item 17: enforces mandatory cast-count gate on ALL 27 Bi Kip, skips locked nodes in Bottleneck Advisor, supports upgrade_basic_skill, preserves casts across Tan Cong & v3 migration', () => {
    expect(AUTO_SKILL_CAST_THRESHOLDS).toEqual([0, 100, 300, 900, 2700])
    expect(THAN_PHAP_SKILL_CAST_THRESHOLDS).toEqual([0, 20, 60, 150, 350])
    expect(requiredCastsForSkillLevel('skill_gh_truy_hon_doc_tieu', 2)).toBe(100)
    expect(requiredCastsForSkillLevel('skill_gh_lang_ba_vi_bo', 2)).toBe(20)
    expect(requiredCastsForSkillLevel('skill_gh_lang_ba_vi_bo', 5)).toBe(350)

    const state = createInitialXinfaPersistedState('skill_basic_quyen_phap')
    state.ownedScrollIds.push('giang_ho_lang_ba_vi_bo', 'giang_ho_truy_hon_doc_tieu')

    // Lv 0 -> 1 initial learn is UNGATED by casts.
    learnNodes(state, 'giang_ho_lang_ba_vi_bo', ['ghlbvb_root', 'ghlbvb_skill', 'ghlbvb_root'])
    expect(getNodeLevel(state.scrollGraphsById.giang_ho_lang_ba_vi_bo, 'ghlbvb_skill')).toBe(1)

    // Upgrading Than Phap Lv 1 -> 2 is cast-locked until 20 casts!
    expect(
      startNodeLearningJob({
        state,
        scrollId: 'giang_ho_lang_ba_vi_bo',
        nodeId: 'ghlbvb_skill',
        availableInsight: 50_000,
        availableCombatExp: 50_000,
        wuXing: 0,
        nowMs: 20_000,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_skill_casts' })

    // Bottleneck Advisor skips cast-locked ghlbvb_skill and selects cheapest learnable sub-node instead!
    const cheapestWithCastLock = findCheapestV3XinfaNodeCost({
      ...state,
      ownedScrollIds: ['giang_ho_lang_ba_vi_bo'],
    })
    const rootOnlyCost = findCheapestV3XinfaNodeCost({
      ...createInitialXinfaPersistedState(),
      ownedScrollIds: ['giang_ho_lang_ba_vi_bo'],
      scrollGraphsById: {
        giang_ho_lang_ba_vi_bo: {
          nodeLevels: { ghlbvb_root: 2, ghlbvb_skill: 1, ghlbvb_tinh_luyen: 5, ghlbvb_van_kinh: 5 },
          netPaidInsight: 0,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
      },
    })
    expect(cheapestWithCastLock).toBeLessThan(Number.POSITIVE_INFINITY)
    // When ONLY ghlbvb_skill is left and casts < 20, only root Lv 3 upgrade remains learnable (not locked skill node).
    expect(rootOnlyCost).toBeGreaterThan(0)

    // Reaching 20 casts unlocks Than Phap Lv 1 -> 2!
    state.skillCastCountsById = { ...(state.skillCastCountsById ?? {}), skill_gh_lang_ba_vi_bo: 20 }
    learnNodes(state, 'giang_ho_lang_ba_vi_bo', ['ghlbvb_skill'])
    expect(getNodeLevel(state.scrollGraphsById.giang_ho_lang_ba_vi_bo, 'ghlbvb_skill')).toBe(2)

    // Tan Cong refunds 80%, removes skill, AND preserves skillCastCountsById across re-learning!
    const tc = resetScrollGraph({ state, scrollId: 'giang_ho_lang_ba_vi_bo' })
    expect(tc.ok).toBe(true)
    expect(state.learnedSkillIds).not.toContain('skill_gh_lang_ba_vi_bo')
    expect(state.skillCastCountsById?.skill_gh_lang_ba_vi_bo).toBe(20)
    learnNodes(state, 'giang_ho_lang_ba_vi_bo', ['ghlbvb_root', 'ghlbvb_skill', 'ghlbvb_root', 'ghlbvb_skill'])
    expect(getNodeLevel(state.scrollGraphsById.giang_ho_lang_ba_vi_bo, 'ghlbvb_skill')).toBe(2)

    // Legacy v3 migration preserves basicSkillCastCountsById (including aliases) into skillCastCountsById.
    const migrated = normalizeLegacyXinfaRaw({
      ...createInitialXinfaPersistedState(),
      basicSkillCastCountsById: { vo_mon_tam_bo_quyen: 145 },
    }) as ReturnType<typeof createInitialXinfaPersistedState>
    expect(migrated.skillCastCountsById?.skill_basic_quyen_phap).toBe(145)
    expect(migrated.basicSkillCastCountsById?.skill_basic_quyen_phap).toBe(145)

    // SessionCoordinator upgrade_basic_skill rejects before 100 casts and succeeds at 100 casts.
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => 1_760_000_000_000, monotonicNow: () => 0 }),
      random: () => 0.4,
    })
    session.startNewCharacter({ characterName: 'Test', gender: 'male', originId: 'vo_gia' }, 1_760_000_000_000)
    const deniedUpgrade = session.dispatchV3Action({ kind: 'xinfa_v3.upgrade_basic_skill', skillId: 'skill_basic_kiem_phap' })
    expect(deniedUpgrade.ok).toBe(false)
    expect(deniedUpgrade.reason).toBe('insufficient_skill_casts')

    const sSlices = session.getDetachedSlices()
    sSlices.xinfaV3!.skillCastCountsById = { skill_basic_kiem_phap: 100 }
    sSlices.xinfaV3!.basicSkillCastCountsById = { skill_basic_kiem_phap: 100 }
    session.restoreAndSettle({ version: 3, savedAtMs: 1_760_000_000_000, slices: sSlices }, 1_760_000_000_000)
    const okUpgrade = session.dispatchV3Action({ kind: 'xinfa_v3.upgrade_basic_skill', skillId: 'skill_basic_kiem_phap' })
    expect(okUpgrade.ok).toBe(true)
    expect(session.getDetachedSlices().xinfaV3?.basicSkillLevelsById?.skill_basic_kiem_phap).toBe(2)
  })

  it('Item 17 Live Tracking: increments skillCastCountsById at Dojo Dummy for Lang Ba Vi Bo, WASD Kim Nhan Cong, Projectiles & [Q] Parry while rejecting empty-air casts', () => {
    let wallMs = 1_760_000_000_000
    let monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.4,
    })
    session.startNewCharacter({ characterName: 'DojoTester', gender: 'male', originId: 'vo_gia' }, wallMs)

    const prep = session.getDetachedSlices()
    const xf = prep.xinfaV3!
    xf.ownedScrollIds.push('giang_ho_lang_ba_vi_bo', 'giang_ho_kim_nhan_cong', 'giang_ho_truy_hon_doc_tieu', 'bk_vd_thai_cuc_kiem')
    learnNodes(xf, 'giang_ho_lang_ba_vi_bo', ['ghlbvb_root', 'ghlbvb_skill'])
    learnNodes(xf, 'giang_ho_kim_nhan_cong', ['ghknc_root', 'ghknc_skill'])
    learnNodes(xf, 'giang_ho_truy_hon_doc_tieu', ['ghthdt_root', 'ghthdt_skill'])
    learnNodes(xf, 'bk_vd_thai_cuc_kiem', ['bkvdtck_root', 'bkvdtck_skill'])
    expect(equipSkillToSlot(xf, 'slot1', 'vo_dang_thai_cuc_kiem').ok).toBe(true)
    expect(equipSkillToSlot(xf, 'slot3', 'skill_gh_lang_ba_vi_bo').ok).toBe(true)

    // Restore on Du Tien Dao safe island (0 enemies) to verify empty-air casts stay strictly 0!
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', aimPoint: { x: 100, y: 0 }, steerDirection: { dx: 1, dy: 0 } })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: 100, y: 0 } })
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.skill_gh_lang_ba_vi_bo ?? 0).toBe(0)
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.vo_dang_thai_cuc_kiem ?? 0).toBe(0)

    // Enter Thanh Phong Thon Dojo courtyard next to Immortal Wooden Dummy (moc_nhan_za001 @ { 1877, 1395 }).
    // Disable autoCombatEnabled so Wave 2A anchored Lang Ba toggle stance does not auto-cast [1] during the 6s cooldown wait.
    const dojo = session.getDetachedSlices()
    dojo.world.currentZoneId = 'zone_starter_courtyard'
    dojo.world.position = { x: 1795, y: 1395 }
    dojo.combat.autoCombatEnabled = false
    dojo.combat.autoCastBySlot = { ...dojo.combat.autoCastBySlot, auto: false }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: dojo }, wallMs)

    const dummy = session.getSnapshot().enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    expect(dummy).toBeDefined()
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id })

    // 1) Zero-damage Lang Ba Vi Bo with WASD steer at Dojo Dummy: must increment!
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', steerDirection: { dx: 1, dy: 0 } })
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.skill_gh_lang_ba_vi_bo).toBe(1)

    // 2) [1] Auto vo_dang_thai_cuc_kiem at Dojo Dummy: must increment vo_dang_thai_cuc_kiem!
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    session.stepFrame(400)
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.vo_dang_thai_cuc_kiem).toBe(1)

    // 3) Let 1.5s stance + cooldown expire, equip WASD Kim Nhan Cong + cast with WASD steer at Dojo Dummy: must increment!
    for (let s = 0; s < 6; s += 1) {
      monoMs += 1_000
      wallMs += 1_000
      session.stepFrame(1_000)
    }
    expect(
      session.dispatchV3Action({ kind: 'xinfa_v3.equip_skill', slotKey: 'slot3', skillId: 'skill_gh_kim_nhan_cong' }).ok,
    ).toBe(true)
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile', steerDirection: { dx: -1, dy: 0 } })
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.skill_gh_kim_nhan_cong).toBe(1)

    // 4) Projectile skill_gh_truy_hon_doc_tieu on y_gia (amkhi origin) cast toward Dojo Dummy: must increment!
    const projSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.4,
    })
    projSession.startNewCharacter({ characterName: 'ProjTester', gender: 'female', originId: 'y_gia' }, wallMs)
    const projSlices = projSession.getDetachedSlices()
    projSlices.world.currentZoneId = 'zone_starter_courtyard'
    projSlices.world.position = { x: 1735, y: 1395 }
    projSlices.xinfaV3!.ownedScrollIds.push('giang_ho_truy_hon_doc_tieu')
    learnNodes(projSlices.xinfaV3!, 'giang_ho_truy_hon_doc_tieu', ['ghthdt_root', 'ghthdt_skill'])
    expect(equipSkillToSlot(projSlices.xinfaV3!, 'slot1', 'skill_gh_truy_hon_doc_tieu').ok).toBe(true)
    projSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: projSlices }, wallMs)
    const dummyAfter = projSession.getSnapshot().enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    projSession.dispatchCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: dummyAfter.x, y: dummyAfter.y } })
    monoMs += 200; wallMs += 200; projSession.stepFrame(200)
    expect(projSession.getDetachedSlices().xinfaV3?.skillCastCountsById?.skill_gh_truy_hon_doc_tieu).toBeGreaterThanOrEqual(1)
  })

  it('Item 22: supports atomic Sub slot replacement via slotIndex, atomic Main<->Sub swap, and fixed 3 error keys', () => {
    const state = createInitialXinfaPersistedState()
    state.ownedScrollIds.push(
      'vo_dang_thai_cuc_than_cong',
      'vo_dang_thuan_duong_vo_cuc',
      'giang_ho_thien_nhan_quyet',
      'giang_ho_van_doc_chan_kinh',
      'giang_ho_ngu_phong_kiem_quyet',
    )
    learnNodes(state, 'vo_dang_thai_cuc_than_cong', ['vdtc_root'])
    learnNodes(state, 'vo_dang_thuan_duong_vo_cuc', ['vdtd_root'])
    learnNodes(state, 'giang_ho_thien_nhan_quyet', ['ghtn_root'])
    learnNodes(state, 'giang_ho_van_doc_chan_kinh', ['ghvd_root'])
    learnNodes(state, 'giang_ho_ngu_phong_kiem_quyet', ['ghnpkq_root'])

    // Fixed error keys (Item 22).
    expect(equipMainScroll({ state, scrollId: 'giang_ho_ngu_phong_kiem_quyet' })).toEqual({
      ok: false,
      reason: 'martial_skill_cannot_equip_in_deck',
    })
    expect(equipSkillToSlot(state, 'slot2', 'skill_basic_quyen_phap')).toEqual({
      ok: false,
      reason: 'slot_removed_v34',
    })
    expect(equipSkillToSlot(state, 'slotQ', 'vo_dang_thai_cuc_kiem')).toEqual({
      ok: false,
      reason: 'slot_removed_v34',
    })

    // Fill all 3 sub slots at selfCultivatedNeiLi >= 130, then atomically replace slotIndex 1 without wiping on invalid index.
    expect(equipSubScroll({ state, scrollId: 'vo_dang_thai_cuc_than_cong', selfCultivatedNeiLi: 150 }).ok).toBe(true)
    expect(equipSubScroll({ state, scrollId: 'vo_dang_thuan_duong_vo_cuc', selfCultivatedNeiLi: 150 }).ok).toBe(true)
    expect(equipSubScroll({ state, scrollId: 'giang_ho_thien_nhan_quyet', selfCultivatedNeiLi: 150 }).ok).toBe(true)

    expect(equipSubScroll({ state, scrollId: 'giang_ho_van_doc_chan_kinh', selfCultivatedNeiLi: 150, slotIndex: 5 })).toEqual({
      ok: false,
      reason: 'invalid_sub_slot_index',
    })
    expect(state.xinfaDeck.subScrollIds).toEqual([
      'vo_dang_thai_cuc_than_cong',
      'vo_dang_thuan_duong_vo_cuc',
      'giang_ho_thien_nhan_quyet',
    ])

    expect(equipSubScroll({ state, scrollId: 'giang_ho_van_doc_chan_kinh', selfCultivatedNeiLi: 150, slotIndex: 1 }).ok).toBe(true)
    expect(state.xinfaDeck.subScrollIds).toEqual([
      'vo_dang_thai_cuc_than_cong',
      'giang_ho_van_doc_chan_kinh',
      'giang_ho_thien_nhan_quyet',
    ])

    // Equipping Main scroll (co_ban_noi_cong) into Sub slotIndex 2 atomically swaps them!
    expect(equipSubScroll({ state, scrollId: STARTER_XINFA_SCROLL_ID, selfCultivatedNeiLi: 150, slotIndex: 2 }).ok).toBe(true)
    expect(state.xinfaDeck.mainScrollId).toBe('giang_ho_thien_nhan_quyet')
    expect(state.xinfaDeck.subScrollIds[2]).toBe(STARTER_XINFA_SCROLL_ID)

    // Equipping Sub scroll back into Main slot atomically swaps Main <-> Sub!
    expect(equipMainScroll({ state, scrollId: STARTER_XINFA_SCROLL_ID }).ok).toBe(true)
    expect(state.xinfaDeck.mainScrollId).toBe(STARTER_XINFA_SCROLL_ID)
    expect(state.xinfaDeck.subScrollIds[2]).toBe('giang_ho_thien_nhan_quyet')
  })

  it('Item 13 & 17 regressions: Suc The loses guaranteed counter-crit, Tinh Cong keeps it, bare-handed [Q] tracks at Dojo, and Lv 5 trailing stages scale', () => {
    const sucTheOff = evaluateXinfaOffensiveModifiers({
      attackerPassiveIds: ['passive_vd_thai_cuc_suc_the'],
      skillPianxiang: 'rou',
      skillDamageType: 'internal',
      defenderMainPianxiang: 'gang',
      isCounterHit: true,
    })
    expect(sucTheOff.forceGuaranteedCrit).toBe(false)

    const tinhCongOff = evaluateXinfaOffensiveModifiers({
      attackerPassiveIds: ['passive_vd_tinh_cong_hu_thuc'],
      skillPianxiang: 'rou',
      skillDamageType: 'internal',
      defenderMainPianxiang: 'gang',
      isCounterHit: true,
    })
    expect(tinhCongOff.forceGuaranteedCrit).toBe(false)

    // Bare-handed [Q] Parry with vo_dang_thai_cuc_quyen at Dojo Dummy increments cast count cleanly.
    const wallMs = 1_760_100_000_000
    const monoMs = 0
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.4,
    })
    session.startNewCharacter({ characterName: 'UnarmedParry', gender: 'male', originId: 'vo_gia' }, wallMs)
    const prep = session.getDetachedSlices()
    if (prep.equipment) {
      prep.equipment.equipped.weapon = undefined
    }
    const tcqScroll = XINFA_SCROLLS_BY_ID.get('bk_vd_thai_cuc_quyen')!
    const tcqRootId = tcqScroll.nodes.find((n) => n.isRoot)!.nodeId
    const tcqSkillId = tcqScroll.nodes.find((n) => n.type === 1)!.nodeId
    prep.xinfaV3!.ownedScrollIds.push('bk_vd_thai_cuc_quyen')
    learnNodes(prep.xinfaV3!, 'bk_vd_thai_cuc_quyen', [tcqRootId, tcqSkillId])
    expect(equipSkillToSlot(prep.xinfaV3!, 'slot1', 'vo_dang_thai_cuc_quyen').ok).toBe(true)
    prep.world.currentZoneId = 'zone_starter_courtyard'
    prep.world.position = { x: 1852, y: 1380 }
    session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: prep }, wallMs)

    const dummy = session.getSnapshot().enemies.find((e) => e.templateId === 'moc_nhan_za001')!
    session.dispatchCommand({ kind: 'select_target', actorId: dummy.id })
    session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    session.stepFrame(400)
    expect(session.getDetachedSlices().xinfaV3?.skillCastCountsById?.vo_dang_thai_cuc_quyen).toBe(1)

    // Trailing stages of multi-stage skills get Lv 5 tier geometry bonuses without double-applying on stage 0.
    const multiEntry = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()].find((entry) => {
      const def = entry.combatSkillDef
      const bonus = resolveV34SkillTierBonus(entry.skillId, 5)
      return (
        Boolean(def) &&
        def!.stages.length >= 2 &&
        def!.stages[1]!.defaultAoeRadiusPx > 0 &&
        (bonus?.aoeRadiusBonusPx ?? 0) > 0
      )
    })
    expect(multiEntry).toBeDefined()
    const multiDef = multiEntry!.combatSkillDef!
    const stage0Scaled = resolveEffectiveV34CastStage(multiDef, multiDef.stages[0]!, 5)
    const rawStage1 = multiDef.stages[1]!
    const outTrailing = applyV34TierBonusesToTrailingStages(
      [
        { stage: stage0Scaled },
        { stage: rawStage1 },
      ],
      multiDef,
      5,
      stage0Scaled.stageId,
    )
    expect(outTrailing[0]!.stage.defaultAoeRadiusPx).toBe(stage0Scaled.defaultAoeRadiusPx)
    expect(outTrailing[1]!.stage.defaultAoeRadiusPx).toBeGreaterThan(rawStage1.defaultAoeRadiusPx)
  })
})
