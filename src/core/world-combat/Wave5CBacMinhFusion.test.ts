// Wave 5C integration tests:
// 1) Bac Minh Than Cong (giang_ho_bac_minh_than_cong) DAG parity (15 Heart Methods, 42 manuals, 205 nodes, 34 passives),
//    RQ-LEG-06 + high-tier Bi Canh exclusive acquisition (ZERO Merchant sale), and MainOnly passive isolation.
// 2) Hidden Synergy (Bac Minh x Lang Ba Hop Bich):
//    - Lang Ba alone -> palaceRadiusM = 0.85 (1/2 area), fusion = false
//    - Bac Minh as Sub + Lang Ba ON -> palaceRadiusM = 0.85, fusion = false
//    - Bac Minh as Main + Lang Ba ON -> palaceRadiusM = 1.70 (x2!, 1/2 fused area), fusion = true!
//    - Swapping Main off Bac Minh or toggling Lang Ba OFF immediately drops fusion and restores 1.2m.

import { describe, expect, it } from 'vitest'
import { WAVE1_ENEMY_TEMPLATES } from '../../data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../../data/maps/starterZoneManifest'
import { VO_MON_BASIC_KIT_ID, VO_MON_SKILL_BY_SLOT } from '../../data/martial-arts/voMonBasicKit'
import { WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import { resolveMerchantScrollId, STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import { SHARED_PASSIVES_BY_ID_V3 } from '../../data/xinfa/sharedPassivesV3'
import { HEART_METHOD_SCROLLS_V3, XINFA_SCROLL_CATALOG_V3, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { CANONICAL_XINFA_BOOK_SCROLL_IDS } from '../../ui/wuxiaChrome'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatSlice, PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { UNALIGNED_TAN_TU_SCROLL_POOL } from '../dungeon/DungeonArenaRuntime'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import { registerProductionZone } from '../world/WorldZoneRegistry'
import { createInitialXinfaPersistedState } from '../xinfa/XinfaContracts'
import { equipMainScroll, equipSubScroll, resolveXinfaDeckEffects } from '../xinfa/XinfaDeck'
import { settleMatureLearningJobs, startNodeLearningJob } from '../xinfa/XinfaLearningJobs'
import { WorldCombatRuntime } from './WorldCombatRuntime'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function createFusionHarness(v3MainScrollId: string | null, xinfaAutoActivePassiveIds: readonly string[] = []) {
  const playerSlice: PlayerSlice = {
    realmId: 'great_grandmaster',
    sectId: null,
    baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 80, dexterity: 80, intelligence: 90, attunement: 80, vitality: 80 },
    insightCurrent: 0,
    totalInsightGained: 0,
    combatExp: 0,
    professionExp: 0,
    chuThienRemainderSeconds: 0,
    insightPerSecondBase: 1,
    staminaCurrent: 480,
    staminaMax: 480,
    staminaLastRefillMs: 0,
    spritePackId: 'vo_mon_nam_ba026',
  }
  const worldSlice: WorldSlice = {
    currentZoneId: STARTER_ZONE_ID,
    position: { ...STARTER_ZONE_DEF.safeSpawn },
    facing: 'east',
    unlockedZoneIds: [STARTER_ZONE_ID],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  const combatSlice: CombatSlice = {
    equippedCombatKitId: VO_MON_BASIC_KIT_ID,
    skillLevels: {},
    autoCombatEnabled: false,
    autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
    lastHpRatio: 1,
    lastMpRatio: 1,
  }
  const progression = createDefaultProgressionSlice()
  const equipment = createDefaultEquipmentSlice()

  const runtime = new WorldCombatRuntime({
    catalog: {
      skillsBySlot: VO_MON_SKILL_BY_SLOT,
      getSpawnsForZone: () => [],
      getEnemyTemplate: (templateId) => WAVE1_ENEMY_TEMPLATES[templateId],
    },
    random: () => 0.4,
  })
  let mainScroll: string | null = v3MainScrollId
  let mainScrollRootLevel = 5
  let previewMainScroll: string | null = null
  let passives: readonly string[] = xinfaAutoActivePassiveIds
  const syncCtx = () => {
    runtime.setM2Context({
      progression,
      equipment,
      v3MainScrollId: mainScroll,
      v3MainScrollRootLevel: mainScrollRootLevel,
      previewMainHeartScrollId: previewMainScroll,
      xinfaAutoActivePassiveIds: passives,
      xinfaLoadout: { slot1: 'skill_basic_quyen_phap', slot3: 'skill_gh_lang_ba_vi_bo' },
      xinfaLearnedSkillIds: ['skill_basic_quyen_phap', 'skill_gh_lang_ba_vi_bo'],
      xinfaSkillNodeLevels: { skill_gh_lang_ba_vi_bo: 1 },
    })
  }
  syncCtx()
  let nowMs = 1_700_000_000_000
  runtime.resetZoneRuntime(STARTER_ZONE_DEF, playerSlice, worldSlice, combatSlice, nowMs)
  const ce = runtime.getPlayerCombatEntity()!
  ce.maxMp = 400
  ce.currentMp = 400

  return {
    runtime,
    playerSlice,
    worldSlice,
    combatSlice,
    setMainScroll(nextMain: string | null, nextPassives: readonly string[] = [], nextRootLevel = 5) {
      mainScroll = nextMain
      passives = nextPassives
      mainScrollRootLevel = nextRootLevel
      syncCtx()
    },
    setPreviewMainScroll(nextPreview: string | null) {
      previewMainScroll = nextPreview
      syncCtx()
    },
    tick(dtSec: number) {
      nowMs += Math.round(dtSec * 1000)
      runtime.tick(dtSec, playerSlice, worldSlice, combatSlice, nowMs)
    },
    castAgile() {
      nowMs += 50
      runtime.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' }, playerSlice, worldSlice, combatSlice, nowMs)
    },
    getSnap(includeEvents = false) {
      return runtime.buildDetachedSnapshot(playerSlice, worldSlice, combatSlice, { tickCount: 1, elapsedSimSeconds: 1 }, nowMs, includeEvents)
    },
  }
}

describe('Wave 5C: Bac Minh Than Cong & Hidden Lang Ba x Bac Minh Fusion Synergy', () => {
  it('registers giang_ho_bac_minh_than_cong in unified 42-manual DAG (15 Hearts, 205 nodes, 34 passives), strictly Ky Ngo exclusive (0 Bi Canh / 0 RQ-LEG / 0 Merchant leaks)', () => {
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(17)
    expect(XINFA_SCROLL_CATALOG_V3).toHaveLength(47)
    const totalNodes = XINFA_SCROLL_CATALOG_V3.reduce((acc, s) => acc + s.nodes.length, 0)
    expect(totalNodes).toBe(231)
    expect(SHARED_PASSIVES_BY_ID_V3.size).toBe(40)

    const bm = XINFA_SCROLLS_BY_ID.get('giang_ho_bac_minh_than_cong')!
    expect(bm).toBeDefined()
    expect(bm.manualCategory).toBe('heart_method')
    expect(bm.tier).toBe(5)
    expect(bm.primaryPianxiang).toBe('yin')
    expect(bm.chuThienPerSec).toBeCloseTo(0.28, 4)
    expect(bm.enablesExchangePianxiang).toBe(false)
    expect(bm.sectExclusive).toBeUndefined()
    expect(bm.nodes).toHaveLength(7)
    expect(bm.nodes.filter((n) => n.unlocksSkillId)).toHaveLength(0)
    expect(bm.nodes.filter((n) => n.unlocksPassiveId).map((n) => n.unlocksPassiveId)).toEqual([
      'passive_gh_bac_minh_hap_khi',
      'passive_gh_di_than_quy_hai',
      'passive_gh_bac_minh_bach_xuyen',
    ])

    expect(SHARED_PASSIVES_BY_ID_V3.get('passive_gh_bac_minh_hap_khi')?.mainOnly).toBe(false)
    expect(SHARED_PASSIVES_BY_ID_V3.get('passive_gh_di_than_quy_hai')?.mainOnly).toBe(false)
    expect(SHARED_PASSIVES_BY_ID_V3.get('passive_gh_bac_minh_bach_xuyen')?.mainOnly).toBe(true)

    expect(CANONICAL_XINFA_BOOK_SCROLL_IDS.has('giang_ho_bac_minh_than_cong')).toBe(true)

    // Acquisition: strictly sealed inside async Ky Ngo engine (0 RQ-LEG, 0 Bi Canh, 0 Merchant leaks)!
    expect(KY_NGO_EXCLUSIVE_SCROLL_IDS.has('giang_ho_bac_minh_than_cong')).toBe(true)
    const q6 = WUXIA_QUESTS_BY_ID.get('RQ-LEG-06')
    expect(q6?.tier).toBe('random_legendary')
    expect(q6?.rewards.unlockScrollId).toBeUndefined()
    expect(UNALIGNED_TAN_TU_SCROLL_POOL).not.toContain('giang_ho_bac_minh_than_cong')
    const merchantScrollIds = STARTER_MERCHANT_CATALOG.map((e) => resolveMerchantScrollId(e.entryId)).filter(Boolean)
    expect(merchantScrollIds).not.toContain('giang_ho_bac_minh_than_cong')
  })

  it('enforces MainOnly activation for passive_gh_bac_minh_bach_xuyen in XinfaDeck and caps MP absorption at 6% MaxMP in EntityVitalsSystem', () => {
    const state = createInitialXinfaPersistedState()
    state.ownedScrollIds.push('giang_ho_bac_minh_than_cong')
    let nowMs = 1_700_000_000_000
    for (const nodeId of ['ghbm_root', 'ghbm_hap_khi', 'ghbm_di_than', 'ghbm_bach_xuyen', 'ghbm_psv_hap_khi', 'ghbm_psv_di_than', 'ghbm_psv_bach_xuyen']) {
      const started = startNodeLearningJob({
        state,
        scrollId: 'giang_ho_bac_minh_than_cong',
        nodeId,
        availableInsight: 50_000,
        availableCombatExp: 50_000,
        wuXing: 10,
        nowMs,
      })
      expect(started.ok, `start ${nodeId}`).toBe(true)
      nowMs += 3_600_000
      settleMatureLearningJobs(state, nowMs)
    }

    // Equipped in Sub slot -> hap_khi + di_than active, bach_xuyen (MainOnly) NOT active!
    expect(equipSubScroll({ state, scrollId: 'giang_ho_bac_minh_than_cong', selfCultivatedNeiLi: 150, slotIndex: 0 }).ok).toBe(true)
    const subEval = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 150, activeSectId: null })
    expect(subEval.autoActivePassiveIds).toContain('passive_gh_bac_minh_hap_khi')
    expect(subEval.autoActivePassiveIds).toContain('passive_gh_di_than_quy_hai')
    expect(subEval.autoActivePassiveIds).not.toContain('passive_gh_bac_minh_bach_xuyen')

    // Equipped in Main slot -> ALL 3 passives active!
    expect(equipMainScroll({ state, scrollId: 'giang_ho_bac_minh_than_cong' }).ok).toBe(true)
    const mainEval = resolveXinfaDeckEffects({ state, selfCultivatedNeiLi: 150, activeSectId: null })
    expect(mainEval.autoActivePassiveIds).toContain('passive_gh_bac_minh_bach_xuyen')

    // EntityVitalsSystem enforces 6% MaxMP cap on 18% damage absorption (incoming=1000 -> 18% = 180, capped at 6% of 400 MaxMP = 24).
    const vitals = new EntityVitalsSystem()
    const ent = createInitialCombatEntity({
      id: 'p1', templateId: 'vo_mon_nam', name: 'Test', type: 'player',
      baseStats: { strength: 20, dexterity: 20, intelligence: 20, attunement: 20, vitality: 20 },
      zoneTierIndex: 0, realmIndex: 0,
    })
    ent.maxHp = 2000; ent.currentHp = 2000; ent.maxMp = 400; ent.currentMp = 400; ent.currentWard = 0
    const res = vitals.resolveLandedHitAbsorbAndDamage(ent, {
      incomingDamage: 1000,
      manaShieldFraction: 0.18,
      manaShieldMaxMpFraction: 0.06,
      reason: 'damage',
      sourceId: 'boss',
    })
    expect(res.manaShieldAbsorbed).toBeCloseTo(24, 3)
    expect(ent.currentMp).toBeCloseTo(376, 3)
    expect(res.hpDamage).toBeCloseTo(976, 3)
  })

  it('activates Hidden Synergy (Bac Minh Main + Lang Ba ON -> x2 palaceRadiusM 0.85m -> 1.70m, wide threat auto-dodge, instant revert on swap/off)', () => {
    // 1) Lang Ba alone (co_ban_noi_cong Main) -> 0.85m (1/2 area), fusion = undefined
    const h = createFusionHarness('co_ban_noi_cong')
    h.castAgile()
    const snapAlone = h.getSnap()
    expect(snapAlone.player.langBaStanceActive).toBe(true)
    expect(snapAlone.player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    expect(snapAlone.player.langBaBacMinhFusionActive).toBeUndefined()

    // 2) Bac Minh as Sub (co_ban Main + Bac Minh sub passives) -> still 0.85m, NO fusion!
    h.setMainScroll('co_ban_noi_cong', ['passive_gh_bac_minh_hap_khi', 'passive_gh_di_than_quy_hai'])
    h.tick(0.05)
    const snapSub = h.getSnap()
    expect(snapSub.player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    expect(snapSub.player.langBaBacMinhFusionActive).toBeUndefined()

    // 3) Bac Minh as MAIN below Dao (Lv 4) -> x2 dodge synergy works immediately, while body aura stays hidden until Dao (Lv 5)!
    h.setMainScroll(
      'giang_ho_bac_minh_than_cong',
      ['passive_gh_bac_minh_hap_khi', 'passive_gh_di_than_quy_hai', 'passive_gh_bac_minh_bach_xuyen'],
      4,
    )
    h.tick(0.05)
    const snapBelowDao = h.getSnap()
    expect(snapBelowDao.player.langBaBacMinhFusionActive).toBe(true)
    expect(snapBelowDao.player.heartMethodAura).toBeUndefined()

    // Reaching Dao mastery (Lv 5) unlocks the body Heart Method Aura alongside 2.4m fusion:
    h.setMainScroll(
      'giang_ho_bac_minh_than_cong',
      ['passive_gh_bac_minh_hap_khi', 'passive_gh_di_than_quy_hai', 'passive_gh_bac_minh_bach_xuyen'],
      5,
    )
    h.tick(0.05)
    const snapFused = h.getSnap()
    expect(snapFused.player.langBaStanceActive).toBe(true)
    expect(snapFused.player.langBaPalaceRadiusM).toBeCloseTo(1.7, 2)
    expect(snapFused.player.langBaBacMinhFusionActive).toBe(true)
    expect(snapFused.player.heartMethodAura?.scrollId).toBe('giang_ho_bac_minh_than_cong')

    // 4) Verify solver dodges a wide 0.95m radius ground circle centered on player (impossible at 0.85m, cleanly dodged at 1.7m)!
    const playerPos = h.runtime.getPlayerWorldPosition()!
    const hpBefore = h.runtime.getPlayerCombatEntity()!.currentHp
    h.runtime.activityBridge.registerHostileGroundZone({
      enemyId: 'boss',
      templateId: 'boss_test',
      skillId: 'boss_slam',
      origin: { x: playerPos.x, y: playerPos.y },
      radiusPx: Math.round(0.95 * 46),
      tickIntervalSec: 0.25,
      tickRawDamage: 120,
      durationSec: 1.0,
      element: 'fire',
    })
    h.tick(0.30)
    const afterDodgeSnap = h.getSnap(true)
    expect(h.runtime.getPlayerCombatEntity()!.currentHp).toBe(hpBefore)
    const sidestepEvt = afterDodgeSnap.vfxEvents.find((e) => e.burstKind === 'lang_ba_micro_sidestep')
    expect(sidestepEvt).toBeDefined()
    expect(sidestepEvt?.amount).toBeGreaterThan(0.85)
    expect(sidestepEvt?.amount).toBeLessThanOrEqual(1.71)

    // 5) Swap Main off Bac Minh -> immediately drops fusion & restores 0.85m!
    h.setMainScroll('vo_dang_thai_cuc_than_cong')
    h.tick(0.05)
    const snapUnfused = h.getSnap()
    expect(snapUnfused.player.langBaStanceActive).toBe(true)
    expect(snapUnfused.player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    expect(snapUnfused.player.langBaBacMinhFusionActive).toBeUndefined()

    // 6) Toggle Lang Ba OFF -> stance & fusion both clear cleanly!
    h.setMainScroll('giang_ho_bac_minh_than_cong')
    h.tick(0.3)
    h.castAgile()
    const snapOff = h.getSnap()
    expect(snapOff.player.langBaStanceActive).toBeUndefined()
    expect(snapOff.player.langBaBacMinhFusionActive).toBeUndefined()
  })

  it('activates x2 Cuu Cung dodge range via F9 previewMainHeartScrollId even when real Main is co_ban_noi_cong, and enforces Bach Xuyen 0.6s MP shield ICD + 8% Ward on heavy ground hazards', () => {
    // 1) F9 Live Tuner preview of Bac Minh activates x2 dodge range in live gameplay without mutating Main!
    const h = createFusionHarness('co_ban_noi_cong')
    h.castAgile()
    expect(h.getSnap().player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    h.setPreviewMainScroll('giang_ho_bac_minh_than_cong')
    h.tick(0.05)
    expect(h.getSnap().player.langBaPalaceRadiusM).toBeCloseTo(1.7, 2)
    expect(h.getSnap().player.langBaBacMinhFusionActive).toBe(true)

    const pPos = h.runtime.getPlayerWorldPosition()!
    const hpBefore = h.runtime.getPlayerCombatEntity()!.currentHp
    h.runtime.activityBridge.registerHostileGroundZone({
      enemyId: 'boss_f9',
      templateId: 'boss_test',
      skillId: 'boss_slam',
      origin: { x: pPos.x, y: pPos.y },
      radiusPx: Math.round(0.95 * 46),
      tickIntervalSec: 0.25,
      tickRawDamage: 120,
      durationSec: 1.0,
      element: 'fire',
    })
    h.tick(0.30)
    expect(h.runtime.getPlayerCombatEntity()!.currentHp).toBe(hpBefore)
    h.setPreviewMainScroll(null)
    h.tick(0.05)
    expect(h.getSnap().player.langBaPalaceRadiusM).toBeCloseTo(0.85, 2)
    expect(h.getSnap().player.langBaBacMinhFusionActive).toBeUndefined()

    // 2) Ground hazards enforce Bac Minh Bach Xuyen 0.6s MP shield ICD and heavy-hit 8% MaxHP Ward!
    const h2 = createFusionHarness('giang_ho_bac_minh_than_cong', ['passive_gh_bac_minh_bach_xuyen'])
    const ce = h2.runtime.getPlayerCombatEntity()!
    ce.maxHp = 2000; ce.currentHp = 2000; ce.maxMp = 400; ce.currentMp = 400; ce.currentWard = 0; ce.externalWard = undefined
    const p2 = h2.runtime.getPlayerWorldPosition()!
    h2.runtime.activityBridge.registerHostileGroundZone({
      enemyId: 'boss_haz',
      templateId: 'boss_test',
      skillId: 'boss_fire_pool',
      origin: { x: p2.x, y: p2.y },
      radiusPx: 140,
      tickIntervalSec: 0.25,
      tickRawDamage: 400,
      durationSec: 1.2,
      element: 'fire',
    })
    // First tick @ 0.26s: MP absorbs up to 6% MaxMP AND grants 8% MaxHP Ward on heavy telegraph hazard!
    h2.tick(0.26)
    const ceAfter = h2.runtime.getPlayerCombatEntity()!
    const mpAfterFirst = ceAfter.currentMp
    expect(mpAfterFirst).toBeLessThan(ceAfter.maxMp)
    expect(ceAfter.externalWard?.amount ?? 0).toBe(Math.round(ceAfter.maxHp * 0.08))
    // Second tick @ +0.26s (0.52s total, inside 0.6s MP shield ICD): MP MUST NOT drop further from Bach Xuyen!
    h2.tick(0.26)
    expect(h2.runtime.getPlayerCombatEntity()!.currentMp).toBeGreaterThanOrEqual(mpAfterFirst)
  })
})
