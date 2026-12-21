// Comprehensive unit tests for Phuong An 2 (Organic Growth & Automatic Canh Gioi) + Equipment 2B.
import { describe, expect, it } from 'vitest'
import viLocale from '../../locales/vi.json'
import enLocale from '../../locales/en.json'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { NPC_DIALOGUE_PROFILES } from '../../data/npcs/npcDialogueRegistry'
import { ConvoyEscortRuntime, CONVOY_ESCORT_ROUTES } from '../convoy/ConvoyEscortRuntime'
import { computeDailySilverCapFromLucCanSum } from '../contracts/professionEconomy'
import { createDefaultDungeonRewardSlice, enterDungeon } from '../dungeon/DungeonSystem'
import { DungeonArenaRuntime } from '../dungeon/DungeonArenaRuntime'
import {
  computeTrainingDrillOutcome,
  createInitialDuongThanhState,
  isTrainingDrillAtCap,
} from '../duong-thanh/DuongThanhSystem'
import {
  BASE_COMBAT_STAMINA_MAX,
  computeCombatStaminaMaxFromSelfGenGu,
  createInitialResourcePoolsState,
  getResourcePoolMax,
} from '../economy/ResourcePoolsV3'
import { createDefaultSilverLedger, creditSilver } from '../economy/SilverLedger'
import { switchEquipmentPage, unlockEquipmentPage } from '../equipment/ChienBaoPhoSystem'
import { addEquipmentToBag, createDefaultEquipmentSlice, equipItemFromBag } from '../equipment/EquipmentSystem'
import { resolveBareHandWeaponFallback } from '../equipment/EquipmentV3Policy'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { GLOBAL_LUC_CAN_TOTAL_CAP, GLOBAL_WEAPON_MASTERY_CAP, createInitialLayer0BaseStats, createInitialWeaponMasteries } from './CompactRealmCaps'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { TimeAuthority } from '../idle/TimeAuthority'
import {
  buildKyNgo4bAssassinWaveSpecs,
  buildKyNgo9dBossSpec,
} from '../ky-ngo/KyNgoCombatTrialHelper'
import { KY_NGO_LATE_CHAIN_STEPS } from '../ky-ngo/KyNgoCatalogLateChains'
import { createDefaultKyNgoPlayerSlice } from '../ky-ngo/KyNgoContracts'
import { rollOrFetchLocalKyNgoSpawn } from '../ky-ngo/LocalKyNgoDirectorStub'
import { createInitialMingJiState, getMaxSubMingJiSlots, inscribeOrSwapMingJi, recordMingJiTelemetry } from '../mingji/MingJiSystem'
import { evaluateNpcCondition } from '../npc/NpcInteractionEngine'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { SectExitTrialRuntime } from '../sect/SectExitTrialRuntime'
import { createInitialBodyChaptersV3State, MERIDIAN_IDS } from '../body/BodyMeridiansV3'
import { createInitialCombatEntity } from '../world-combat/WorldCombatSpawnSync'
import type { WorldClockState } from '../world/WorldClock'
import { createInitialXinfaPersistedState } from '../xinfa/XinfaContracts'
import { getMaxSubScrollSlots } from '../xinfa/XinfaDeck'
import {
  computeSelfCultivatedBaseStats,
  computeSmoothBaseHpFromSelfGenGu,
  computeSmoothBaseMpFromSelfNeiLi,
  evaluateEquipmentStatRequirement,
  resolveAutomaticRealmTitle,
} from './SelfCultivatedStats'

describe('Phuong An 2: Organic Growth, 2B Self-Stat Gates & Automatic Canh Gioi', () => {
  it('applies continuous diminishing returns on Luc Can and Weapon Mastery drills up to 300/200 without 60/120/200 walls', () => {
    const dt = createInitialDuongThanhState(1_700_000_000_000)
    dt.moodScore = 70 // 1.0x multiplier

    const gainAt0 = computeTrainingDrillOutcome({
      state: dt,
      drillId: 'khinh_cong',
      status: 'awarded',
      currentBaseStats: { shenFa: 0 },
      nowMs: 1_700_000_000_000,
    }).statGains.shenFa!
    const gainAt12 = computeTrainingDrillOutcome({
      state: dt,
      drillId: 'khinh_cong',
      status: 'awarded',
      currentBaseStats: { shenFa: 12 },
      nowMs: 1_700_000_000_000,
    }).statGains.shenFa!
    const gainAt60 = computeTrainingDrillOutcome({
      state: dt,
      drillId: 'khinh_cong',
      status: 'awarded',
      currentBaseStats: { shenFa: 60 },
      nowMs: 1_700_000_000_000,
    }).statGains.shenFa!

    expect(gainAt0).toBeCloseTo(1.8, 3)
    expect(gainAt12).toBeCloseTo(0.9, 3) // 1.8 / (1 + (12/12)^2.6) = 0.9
    expect(gainAt60).toBeLessThan(gainAt12)
    expect(gainAt60).toBeGreaterThan(0)

    const base = createInitialLayer0BaseStats()
    const masteries = createInitialWeaponMasteries()
    for (const intermediate of [60, 120, 200]) {
      expect(
        isTrainingDrillAtCap({
          drillId: 'khinh_cong',
          baseStats: { ...base, shenFa: intermediate },
          weaponMasteries: masteries,
        }),
      ).toBe(false)
    }
    expect(
      isTrainingDrillAtCap({
        drillId: 'khinh_cong',
        baseStats: { ...base, shenFa: GLOBAL_LUC_CAN_TOTAL_CAP },
        weaponMasteries: masteries,
      }),
    ).toBe(true)

    dt.moodScore = 70
    const w0 = computeTrainingDrillOutcome({
      state: dt,
      drillId: 'dien_vo_binh_khi',
      targetWeaponKey: 'kiem',
      status: 'awarded',
      currentWeaponMasteries: { kiem: 0 },
      nowMs: 1_700_000_000_000,
    }).weaponMasteryGains.kiem!
    dt.moodScore = 70
    const w45 = computeTrainingDrillOutcome({
      state: dt,
      drillId: 'dien_vo_binh_khi',
      targetWeaponKey: 'kiem',
      status: 'awarded',
      currentWeaponMasteries: { kiem: 45 },
      nowMs: 1_700_000_000_000,
    }).weaponMasteryGains.kiem!
    expect(w0).toBeCloseTo(4.0, 3)
    expect(w45).toBeCloseTo(2.0, 3)
    expect(
      isTrainingDrillAtCap({
        drillId: 'dien_vo_binh_khi',
        targetWeaponKey: 'kiem',
        baseStats: base,
        weaponMasteries: { ...masteries, kiem: 120 },
      }),
    ).toBe(false)
    expect(
      isTrainingDrillAtCap({
        drillId: 'dien_vo_binh_khi',
        targetWeaponKey: 'kiem',
        baseStats: base,
        weaponMasteries: { ...masteries, kiem: GLOBAL_WEAPON_MASTERY_CAP },
      }),
    ).toBe(true)
  })

  it('computes smooth Base HP, Base MP, and bare-handed WeiLi with zero realm discontinuities', () => {
    expect(computeSmoothBaseHpFromSelfGenGu(10)).toBe(600)
    expect(computeSmoothBaseHpFromSelfGenGu(20)).toBe(600)
    expect(computeSmoothBaseHpFromSelfGenGu(80)).toBe(Math.round(600 + 0.057 * 60 * 60))
    expect(computeSmoothBaseHpFromSelfGenGu(200)).toBeGreaterThan(computeSmoothBaseHpFromSelfGenGu(80))

    expect(computeSmoothBaseMpFromSelfNeiLi(10)).toBe(120)
    expect(computeSmoothBaseMpFromSelfNeiLi(25)).toBe(120)
    expect(computeSmoothBaseMpFromSelfNeiLi(125)).toBe(Math.round(120 + 0.0056 * 100 * 100))

    const f0 = resolveBareHandWeaponFallback()
    const fHigh = resolveBareHandWeaponFallback({ quyenMastery: 90, selfTiLi: 80, selfNeiLi: 80 })
    expect(fHigh.weaponType).toBe('quyen')
    expect(fHigh.weaponWeiLi).toBeGreaterThan(f0.weaponWeiLi)
  })

  it('enforces Equipment 2B self-stat gates (+15% Masterwork) and strictly excludes Layer-2 gear bonuses', () => {
    const selfStats = computeSelfCultivatedBaseStats({
      layer0BaseStats: { ...createInitialLayer0BaseStats(), genGu: 30, tiLi: 30, shenFa: 30, neiLi: 30 },
    })

    // Equipping T1 armor (+80 genGu bonus in Layer-2) cannot satisfy T2 armor requiring self genGu >= 75.
    const eq = createDefaultEquipmentSlice()
    const t1ArmorWithBonus = createEquipmentItemInstance({
      instanceId: 'armor_t1_genGu_boost',
      templateId: 'armor_t1',
      nameKey: 'n',
      slotId: 'armor',
      tierIndex: 1,
      rarity: 'epic',
      origin: 'crafted',
    })
    t1ArmorWithBonus.baseModifiers.push({ id: 'layer2_genGu_boost', sourceId: 'eq', sourceType: 'equipment', stat: 'vitality', flat: 80 })

    const t2Armor = createEquipmentItemInstance({
      instanceId: 'armor_t2_gate',
      templateId: 'armor_t2',
      nameKey: 'n',
      slotId: 'armor',
      tierIndex: 2,
      rarity: 'rare',
      origin: 'crafted',
    })
    addEquipmentToBag(eq, t1ArmorWithBonus)
    addEquipmentToBag(eq, t2Armor)
    expect(equipItemFromBag(eq, 'armor_t1_genGu_boost', selfStats).ok).toBe(true)

    const blockedBySelfOnly = equipItemFromBag(eq, 'armor_t2_gate', selfStats)
    expect(blockedBySelfOnly).toEqual({
      ok: false,
      reason: 'stat_requirement_unmet',
      statRequirement: {
        met: false,
        statKey: 'genGu',
        requiredValue: 75,
        currentValue: 30,
        isMasterwork: false,
      },
    })

    // Validate all 4 slot->stat mappings and Masterwork +15% thresholds [35, 86, 155].
    const mwSwordT1 = createEquipmentItemInstance({
      instanceId: 'mw_sword_1',
      templateId: 'jian_t1',
      nameKey: 'n',
      slotId: 'weapon',
      weaponType: 'sword',
      tierIndex: 1,
      rarity: 'epic',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
      blueprintPassiveId: 'tuyet_anh_kiem_y',
    })
    expect(evaluateEquipmentStatRequirement(mwSwordT1, selfStats)).toEqual({
      met: false,
      statKey: 'shenFa',
      requiredValue: 35,
      currentValue: 30,
      isMasterwork: true,
    })

    const mwSaberT2 = createEquipmentItemInstance({
      instanceId: 'mw_saber_2',
      templateId: 'dao_t2',
      nameKey: 'n',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 2,
      rarity: 'epic',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
    })
    expect(evaluateEquipmentStatRequirement(mwSaberT2, selfStats)).toMatchObject({
      met: false,
      statKey: 'tiLi',
      requiredValue: 86,
      currentValue: 30,
      isMasterwork: true,
    })

    const mwRingT3 = createEquipmentItemInstance({
      instanceId: 'mw_ring_3',
      templateId: 'ring_t3',
      nameKey: 'n',
      slotId: 'ring',
      tierIndex: 3,
      rarity: 'legendary',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
    })
    expect(evaluateEquipmentStatRequirement(mwRingT3, selfStats)).toMatchObject({
      met: false,
      statKey: 'neiLi',
      requiredValue: 155,
      currentValue: 30,
      isMasterwork: true,
    })
  })

  it('unlocks Xinfa subs, Ming Ji, Combat Stamina, Chien Bao Pho pages, and Silver cap purely from organic stats', () => {
    expect(getMaxSubScrollSlots(49)).toBe(1)
    expect(getMaxSubScrollSlots(50)).toBe(2)
    expect(getMaxSubScrollSlots(130)).toBe(3)

    expect(getMaxSubMingJiSlots(79)).toBe(0)
    expect(getMaxSubMingJiSlots(80)).toBe(1)
    expect(getMaxSubMingJiSlots(150)).toBe(2)

    const mj = createInitialMingJiState()
    recordMingJiTelemetry(mj, 'khi', 100)
    recordMingJiTelemetry(mj, 'tieu', 100)
    recordMingJiTelemetry(mj, 'tam', 100)
    expect(inscribeOrSwapMingJi({ state: mj, targetSlot: 'sub0', wordId: 'tieu', selfCultivatedNeiLi: 79, nowMs: 1_000 }).ok).toBe(false)
    expect(inscribeOrSwapMingJi({ state: mj, targetSlot: 'sub0', wordId: 'tieu', selfCultivatedNeiLi: 80, nowMs: 1_000 }).ok).toBe(true)
    expect(inscribeOrSwapMingJi({ state: mj, targetSlot: 'sub1', wordId: 'tam', selfCultivatedNeiLi: 149, nowMs: 1_000 }).ok).toBe(false)
    expect(inscribeOrSwapMingJi({ state: mj, targetSlot: 'sub1', wordId: 'tam', selfCultivatedNeiLi: 150, nowMs: 1_000 }).ok).toBe(true)

    expect(computeCombatStaminaMaxFromSelfGenGu(10)).toBe(BASE_COMBAT_STAMINA_MAX)
    expect(getResourcePoolMax('combatStamina', 110)).toBe(630)
    expect(createInitialResourcePoolsState(0, 300).combatStamina).toBe(840)

    const eq = createDefaultEquipmentSlice(45_000)
    expect(unlockEquipmentPage(eq, { genGu: 34, tiLi: 34 }).reason).toBe('stat_requirement_unmet')
    expect(unlockEquipmentPage(eq, { genGu: 20, tiLi: 35 }).ok).toBe(true) // tiLi >= 35 opens Page 2
    expect(unlockEquipmentPage(eq, { genGu: 84, tiLi: 120 }).reason).toBe('stat_requirement_unmet') // Page 3 needs genGu >= 85
    expect(unlockEquipmentPage(eq, { genGu: 85, tiLi: 120 }).ok).toBe(true)

    const capLow = computeDailySilverCapFromLucCanSum(15)
    const capHigh = computeDailySilverCapFromLucCanSum(600)
    expect(capLow).toBe(550)
    expect(capHigh).toBe(6_000)
    const ledger = createDefaultSilverLedger(0)
    expect(creditSilver(createDefaultEquipmentSlice(), ledger, 10_000, 'combat', 600, 1_000).credited).toBe(6_000)
  })

  it('keeps all 7 Bi Canh & 3 Ho Tieu open with 0 stamina loss, fixed-difficulty trials, and organic Ky Ngo / NPC predicates', () => {
    const playerSlice = createDefaultPlayerSlice(0)
    playerSlice.realmId = 'postnatal'
    const dungeonSlice = createDefaultDungeonRewardSlice(0)
    const runtime = new DungeonArenaRuntime()
    for (const def of WUXIA_DUNGEONS_CATALOG) {
      expect(enterDungeon({ dungeonId: def.dungeonId, playerSlice, dungeonSlice, nowMs: 1_000 }).ok).toBe(true)
      const pEnt = createInitialCombatEntity({
        id: 'p1', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
        baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
        zoneTierIndex: 0, realmIndex: 0,
      })
      expect(runtime.enterArena({ dungeonId: def.dungeonId, playerEntity: pEnt, previousZoneId: 'town_gia_hung', nowMs: 1_000 }).ok).toBe(true)
      const defeat = runtime.markPlayerDefeated(2_000)
      expect(defeat.staminaLost).toBe(0)
    }

    for (const route of CONVOY_ESCORT_ROUTES) {
      const convoy = new ConvoyEscortRuntime()
      expect(convoy.startEscort({ routeId: route.routeId, playerRealmId: 'postnatal', availableSilver: 5_000 }).ok).toBe(true)
    }

    // Fixed difficulty: changing playerRealmId does not alter enemy HP/attack in Ky Ngo trials or Sect Exit formations.
    const knSpawn = {
      spawnId: 's1', stepId: 'kn_04b' as const, chainId: 'kn_04_than_chieu' as const,
      zoneId: 'town_gia_hung', position: { x: 500, y: 500 },
      spawnedAtMs: 0, expiresAtMs: 100_000, engaged: false, source: 'solo_stub' as const,
    }
    const waveLow = buildKyNgo4bAssassinWaveSpecs({ spawn: knSpawn, zoneId: 'town_gia_hung', anchorPos: { x: 500, y: 500 }, playerRealmId: 'postnatal' })
    const waveHigh = buildKyNgo4bAssassinWaveSpecs({ spawn: knSpawn, zoneId: 'town_gia_hung', anchorPos: { x: 500, y: 500 }, playerRealmId: 'great_grandmaster' })
    expect(waveLow[0]!.combatEntity.maxHp).toBe(waveHigh[0]!.combatEntity.maxHp)
    const bossSpec = buildKyNgo9dBossSpec({ spawn: knSpawn, zoneId: 'dao_hiep_khach', anchorPos: { x: 500, y: 500 } })
    expect(bossSpec.realmId).toBe('grandmaster')

    const sectTrial = new SectExitTrialRuntime()
    const pEnt = createInitialCombatEntity({
      id: 'p1', templateId: 'vo_mon_nam', name: 'Hero', type: 'player',
      baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
      zoneTierIndex: 0, realmIndex: 0,
    })
    expect(sectTrial.startTrial({ formationId: 'chan_vo_that_tiet', playerEntity: pEnt, previousZoneId: 'sect_vo_dang', nowMs: 100 }).ok).toBe(true)
    expect(sectTrial.getActiveWaveEntities()).toHaveLength(7)

    // Organic late Ky Ngo step kn_08a checks minSelfNeiLi >= 75 instead of realmId.
    const kn08a = KY_NGO_LATE_CHAIN_STEPS.find((s) => s.stepId === 'kn_08a')!
    expect(kn08a.eligibility.minSelfNeiLi).toBe(75)
    const knSlice = createDefaultKyNgoPlayerSlice(0)
    const clock: WorldClockState = { worldTimeOfDay01: 0.25, worldDayCount: 1 }
    const missRoll = rollOrFetchLocalKyNgoSpawn({
      slice: knSlice, userId: 'u1', nowMs: 10_000_000, currentZoneId: 'vo_luong_son',
      availableZoneIds: ['vo_luong_son'], clockState: clock, selfCultivatedNeiLi: 40, permanentFuYuan: 0,
      forceTriggerForTest: true, skipInitialCooldownForTest: true,
    })
    expect(missRoll.activeSpawn?.stepId).not.toBe('kn_08a')

    // NPC organic predicates: smith checks minCongTuong >= 30 and Wudang envoy checks minSelfNeiLi >= 45 cleanly.
    const smith = NPC_DIALOGUE_PROFILES.find((p) => p.npcId === 'npc_master_metal')!
    const smithChoice = smith.dialogueNodes.flatMap((n) => n.choices).find((c) => c.choiceId === 'innate_tempering_talk')!
    expect(evaluateNpcCondition(smithChoice.condition, { playerRealmId: 'postnatal', ownedScrollIds: [], affinity: 0, activeSectId: null, playerOriginId: 'vo_gia', completedPrologueStepIds: [], congTuongScore: 20 }).met).toBe(false)
    expect(evaluateNpcCondition(smithChoice.condition, { playerRealmId: 'postnatal', ownedScrollIds: [], affinity: 0, activeSectId: null, playerOriginId: 'vo_gia', completedPrologueStepIds: [], congTuongScore: 30 }).met).toBe(true)

    const sectEnvoy = NPC_DIALOGUE_PROFILES.find((p) => p.npcId === 'npc_gia_hung_thieu_lam_envoy')!
    const wdImpart = sectEnvoy.impartOffers.find((o) => o.offerId === 'sect_gate_impart_kim_nhan')!
    expect(evaluateNpcCondition(wdImpart.condition, { playerRealmId: 'postnatal', ownedScrollIds: [], affinity: 65, activeSectId: 'vo_dang', playerOriginId: 'vo_gia', completedPrologueStepIds: [], selfNeiLi: 30 }).met).toBe(false)
    expect(evaluateNpcCondition(wdImpart.condition, { playerRealmId: 'postnatal', ownedScrollIds: [], affinity: 65, activeSectId: 'vo_dang', playerOriginId: 'vo_gia', completedPrologueStepIds: [], selfNeiLi: 45 }).met).toBe(true)
  })

  it('auto-promotes Canh Gioi across diverse builds, never demotes on Tan Cong, and avoids boot spam', () => {
    const emptyBody = createInitialBodyChaptersV3State()

    // Focused Martial build (tiLi + quyen mastery) reaches Great Grandmaster cleanly.
    const martialGgm = resolveAutomaticRealmTitle(
      {
        layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 220, genGu: 120, shenFa: 110 },
        layer0WeaponMasteries: { ...createInitialWeaponMasteries(), quyen: 170 },
        totalInsightGained: 25_000,
      },
      emptyBody,
      null,
      'postnatal',
    )
    expect(martialGgm).toBe('great_grandmaster')

    // Balanced Body + Meridians build reaches Innate/Grandmaster cleanly.
    const body = createInitialBodyChaptersV3State()
    body.toiCotLevel = 24
    for (const id of MERIDIAN_IDS) body.meridianRanks[id] = 3
    body.cuuChuyenStep = 18
    const bodyRealm = resolveAutomaticRealmTitle(
      {
        layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 45, shenFa: 45, genGu: 45, neiLi: 45, zhiJue: 45, jingJue: 45 },
        layer0WeaponMasteries: createInitialWeaponMasteries(),
        totalInsightGained: 5_000,
      },
      body,
      null,
      'postnatal',
    )
    expect(['grandmaster', 'great_grandmaster']).toContain(bodyRealm)

    // Booting does not spam realm_milestone_advanced, and Tan Cong NEVER demotes realmId.
    const nowMs = 1_700_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    session.bootOrRestore(nowMs)
    expect(session.drainUiFeedbackEvents().some((e) => e.kind === 'realm_milestone_advanced')).toBe(false)

    const slices = session.getDetachedSlices()
    slices.player.realmId = 'innate'
    slices.unitStatsV3!.realmId = 'innate'
    slices.xinfaV3 = {
      ...createInitialXinfaPersistedState(),
      ownedScrollIds: ['co_ban_noi_cong'],
      xinfaDeck: { mainScrollId: 'co_ban_noi_cong', subScrollIds: [] },
      scrollGraphsById: {
        co_ban_noi_cong: {
          nodeLevels: { cbnc_root: 5 },
          netPaidInsight: 500,
          netPaidCombatExp: 0,
          spellJingjieLevels: {},
        },
      },
    }
    session.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)
    expect(session.drainUiFeedbackEvents().some((e) => e.kind === 'realm_milestone_advanced')).toBe(false)

    expect(session.dispatchV3Action({ kind: 'xinfa_v3.tan_cong_scroll', scrollId: 'co_ban_noi_cong' }).ok).toBe(true)
    expect(session.getDetachedSlices().player.realmId).toBe('innate')
    expect(session.getDetachedSlices().unitStatsV3?.realmId).toBe('innate')
  })

  it('auto-promotes Canh Gioi during stepFrame() on timed island drill completion and verifies remaining gear mappings + locales', () => {
    // 1) Verify all remaining slot/weapon stat mappings and Chien Bao Pho page-switch stat gate.
    const self30 = computeSelfCultivatedBaseStats({
      layer0BaseStats: { ...createInitialLayer0BaseStats(), tiLi: 20, shenFa: 20, genGu: 20, neiLi: 20 },
    })
    const remainingCases = [
      { slotId: 'weapon' as const, weaponType: 'spear_staff' as const, expectedStat: 'tiLi' },
      { slotId: 'weapon' as const, weaponType: 'fist' as const, expectedStat: 'tiLi' },
      { slotId: 'weapon' as const, weaponType: 'dual_dagger' as const, expectedStat: 'shenFa' },
      { slotId: 'boots' as const, weaponType: undefined, expectedStat: 'shenFa' },
      { slotId: 'weapon' as const, weaponType: 'hidden_flute' as const, expectedStat: 'neiLi' },
      { slotId: 'necklace' as const, weaponType: undefined, expectedStat: 'neiLi' },
      { slotId: 'helmet' as const, weaponType: undefined, expectedStat: 'genGu' },
    ]
    for (const tc of remainingCases) {
      const item = createEquipmentItemInstance({
        instanceId: `tc_${tc.slotId}_${tc.weaponType ?? 'none'}`,
        templateId: `tpl_${tc.slotId}_${tc.weaponType ?? 'none'}`,
        nameKey: 'n',
        slotId: tc.slotId,
        ...(tc.weaponType ? { weaponType: tc.weaponType } : {}),
        tierIndex: 1,
        rarity: 'rare',
        origin: 'crafted',
      })
      expect(evaluateEquipmentStatRequirement(item, self30)).toMatchObject({
        met: false,
        statKey: tc.expectedStat,
        requiredValue: 30,
        currentValue: 20,
      })
    }
    expect(evaluateEquipmentStatRequirement({ slotId: 'weapon', weaponType: 'hidden_weapon', tierIndex: 1 }, self30).statKey).toBe('shenFa')
    expect(evaluateEquipmentStatRequirement({ slotId: 'weapon', weaponType: 'instrument', tierIndex: 1 }, self30).statKey).toBe('neiLi')

    const eqPageSlice = createDefaultEquipmentSlice(40_000)
    expect(unlockEquipmentPage(eqPageSlice, { genGu: 35, tiLi: 35 }).ok).toBe(true)
    eqPageSlice.equipmentPages![1] = {
      ...(eqPageSlice.equipmentPages?.[1] ?? {}),
      armor: createEquipmentItemInstance({
        instanceId: 'p2_t2_armor',
        templateId: 'armor_t2',
        nameKey: 'n',
        slotId: 'armor',
        tierIndex: 2,
        rarity: 'epic',
        origin: 'crafted',
      }),
    }
    expect(switchEquipmentPage(eqPageSlice, 1, self30)).toMatchObject({
      ok: false,
      reason: 'stat_requirement_unmet',
      statRequirement: { met: false, statKey: 'genGu', requiredValue: 75, currentValue: 20 },
    })

    // 2) Completing timed Du Tien Dao noi_cong drill inside stepFrame() promotes realmId + emits realm_milestone_advanced.
    let wallMs = 1_700_000_000_000
    let monoMs = 0
    const drillSession = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs }),
      random: () => 0.5,
    })
    drillSession.bootOrRestore(wallMs)
    const s = drillSession.getDetachedSlices()
    s.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    s.player.totalInsightGained = 2_500
    s.unitStatsV3!.totalInsightGained = 2_500
    s.unitStatsV3!.layer0BaseStats = {
      ...s.unitStatsV3!.layer0BaseStats,
      tiLi: 24,
      shenFa: 26,
      genGu: 23,
      neiLi: 28.85,
      zhiJue: 22,
      jingJue: 22,
    }
    s.unitStatsV3!.layer0WeaponMasteries = {
      ...s.unitStatsV3!.layer0WeaponMasteries,
      quyen: 54,
    }
    s.bodyChaptersV3!.toiCotLevel = 6
    s.bodyChaptersV3!.cuuChuyenStep = 9
    drillSession.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: s }, wallMs)
    const preDrill = drillSession.getAutomaticRealmProgress()
    expect(preDrill.attainmentScore).toBeGreaterThanOrEqual(160)
    expect(preDrill.selfStats.neiLi).toBeLessThan(30)
    expect(preDrill.resolvedRealmId).toBe('postnatal')
    expect(drillSession.getDetachedSlices().player.realmId).toBe('postnatal')
    drillSession.drainUiFeedbackEvents()

    expect(
      drillSession.dispatchV3Action({
        kind: 'six_arts_homestead_v3.start_island_activity',
        spotId: 'drill_noi_cong_rest',
      }).ok,
    ).toBe(true)
    for (let i = 0; i < 8; i += 1) {
      wallMs += 500
      monoMs += 500
      drillSession.stepFrame(500)
    }
    expect(drillSession.getDetachedSlices().player.realmId).toBe('innate')
    expect(drillSession.getDetachedSlices().unitStatsV3?.realmId).toBe('innate')
    const promotedEvts = drillSession.drainUiFeedbackEvents().filter((e) => e.kind === 'realm_milestone_advanced')
    expect(promotedEvts).toHaveLength(1)
    expect(promotedEvts[0]?.newRealmId).toBe('innate')

    // 3) Locale regression guards: zero stale intermediate realm-cap wording on live error keys.
    expect(viLocale.equipment.storage.errors.stat_at_cap).not.toContain('trần cảnh giới')
    expect(enLocale.equipment.storage.errors.stat_at_cap.toLowerCase()).not.toContain('realm cap')
    expect(viLocale.v3.xinfa.ui.errors.sub_scroll_slots_full).not.toContain('cảnh giới hiện tại')
    expect(enLocale.v3.xinfa.ui.errors.sub_scroll_slots_full.toLowerCase()).not.toContain('for your realm')
  })
})
