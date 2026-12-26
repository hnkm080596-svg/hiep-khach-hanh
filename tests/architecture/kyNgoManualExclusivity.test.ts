// Permanent architectural guard enforcing Wave 6A Ky Ngo exclusivity for all 9 locked legendary manuals.
// Asserts ZERO leak vectors in Bi Canh dungeons, Wuxia Quest catalog, NPC teaching, Merchant shop, and Scheduled 3D spots.

import { describe, expect, it } from 'vitest'
import { UNALIGNED_TAN_TU_SCROLL_POOL } from '@/core/dungeon/DungeonArenaRuntime'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import {
  KY_NGO_EXCLUSIVE_SCROLL_IDS,
  KY_NGO_EXCLUSIVE_SCROLL_LIST,
} from '@/core/ky-ngo/KyNgoContracts'
import { SCHEDULED_3D_ENCOUNTER_SPOTS } from '@/core/world/WorldScheduleSystem'
import { NPC_DIALOGUE_PROFILES } from '@/data/npcs/npcDialogueRegistry'
import { NPC_TEACHING_PROFILES } from '@/data/npcs/npcTeachingCatalog'
import { WUXIA_QUEST_CATALOG } from '@/data/quests/wuxiaQuestCatalog'
import { STARTER_MERCHANT_CATALOG } from '@/data/shops/starterMerchantCatalog'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'
import { readRepoFile } from './helpers/scanFiles'

describe('Wave 6A Architectural Guard: Ky Ngo 9-Manual Exclusivity', () => {
  it('registers all 9 exclusive scroll IDs in XINFA_SCROLLS_BY_ID', () => {
    expect(KY_NGO_EXCLUSIVE_SCROLL_LIST).toHaveLength(9)
    expect(KY_NGO_EXCLUSIVE_SCROLL_IDS.size).toBe(9)
    for (const scrollId of KY_NGO_EXCLUSIVE_SCROLL_LIST) {
      expect(XINFA_SCROLLS_BY_ID.has(scrollId), `Missing scroll def for ${scrollId}`).toBe(true)
    }
  })

  it('excludes all 9 Ky Ngo manuals from UNALIGNED_TAN_TU_SCROLL_POOL (3D Bi Canh)', () => {
    expect(UNALIGNED_TAN_TU_SCROLL_POOL.length).toBeGreaterThan(0)
    for (const scrollId of UNALIGNED_TAN_TU_SCROLL_POOL) {
      expect(
        KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId),
        `Leak in UNALIGNED_TAN_TU_SCROLL_POOL: ${scrollId}`,
      ).toBe(false)
    }
  })

  it('excludes all 9 Ky Ngo manuals from WUXIA_QUEST_CATALOG (including RQ-LEG-01..06)', () => {
    for (const quest of WUXIA_QUEST_CATALOG) {
      const rootScroll = quest.rewards.unlockScrollId
      if (rootScroll) {
        expect(
          KY_NGO_EXCLUSIVE_SCROLL_IDS.has(rootScroll),
          `Leak in quest ${quest.questId}: ${rootScroll}`,
        ).toBe(false)
      }
      for (const branch of quest.branches ?? []) {
        const branchScroll = branch.rewards.unlockScrollId
        if (branchScroll) {
          expect(
            KY_NGO_EXCLUSIVE_SCROLL_IDS.has(branchScroll),
            `Leak in quest ${quest.questId}/${branch.branchId}: ${branchScroll}`,
          ).toBe(false)
        }
      }
    }
  })

  it('excludes all 9 Ky Ngo manuals from NPC_TEACHING_PROFILES and 5-Port NPC_DIALOGUE_PROFILES', () => {
    for (const profile of NPC_TEACHING_PROFILES) {
      for (const scrollId of [
        profile.questChain.rewardScrollId,
        profile.directTeaching.scrollId,
        profile.masterLegacy.scrollId,
      ]) {
        expect(
          KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId),
          `Leak in NPC_TEACHING_PROFILES (${profile.npcId}): ${scrollId}`,
        ).toBe(false)
      }
    }
    for (const dialogue of NPC_DIALOGUE_PROFILES) {
      for (const offer of dialogue.impartOffers) {
        expect(
          KY_NGO_EXCLUSIVE_SCROLL_IDS.has(offer.scrollId),
          `Leak in NPC_DIALOGUE_PROFILES (${dialogue.npcId}): ${offer.scrollId}`,
        ).toBe(false)
      }
    }
  })

  it('excludes all 9 Ky Ngo manuals from STARTER_MERCHANT_CATALOG', () => {
    for (const item of STARTER_MERCHANT_CATALOG) {
      const candidateScrolls = [item.entryId, item.templateId ?? ''].filter(Boolean)
      for (const candidate of candidateScrolls) {
        expect(
          KY_NGO_EXCLUSIVE_SCROLL_IDS.has(candidate),
          `Leak in STARTER_MERCHANT_CATALOG: ${candidate}`,
        ).toBe(false)
      }
    }
  })

  it('removes deterministic RQ-LEG-01..06 spots from SCHEDULED_3D_ENCOUNTER_SPOTS', () => {
    for (const spot of SCHEDULED_3D_ENCOUNTER_SPOTS) {
      expect(
        spot.encounterId.startsWith('RQ-LEG-'),
        `Legacy deterministic spot still present: ${spot.encounterId}`,
      ).toBe(false)
    }
  })

  it.runIf(process.env.HKH_LEGACY_SQL === '1')('[legacy-sql] validates balanced $$ delimiters, valid JSONB literals, and 1:1 kn_01/kn_02 SQL catalog parity', () => {
    const sql = readRepoFile('legacy/supabase-online/supabase/migrations/202612150001_wuxia_ky_ngo_async_director.sql')
    const dollarMatches = sql.match(/\$\$/g) ?? []
    expect(dollarMatches.length).toBeGreaterThan(0)
    expect(dollarMatches.length % 2).toBe(0)

    const jsonbLiterals = [...sql.matchAll(/'(\{[^']*\})'::jsonb/g)].map((m) => m[1] ?? '')
    expect(jsonbLiterals.length).toBeGreaterThan(20)
    const parsedObjects: Record<string, unknown>[] = []
    for (const raw of jsonbLiterals) {
      expect(() => JSON.parse(raw), `Invalid JSONB literal: ${raw.slice(0, 120)}`).not.toThrow()
      parsedObjects.push(JSON.parse(raw) as Record<string, unknown>)
    }

    const kn01Step = getKyNgoStepDef('kn_01')!
    const kn02Step = getKyNgoStepDef('kn_02')!

    const kn01SpawnPoints = parsedObjects.find(
      (obj) => 'road_so_cap_giang_nam' in obj && 'road_hiem_dia_tay_nam' in obj,
    )
    expect(kn01SpawnPoints).toEqual(kn01Step.spawnPointsByZone)

    const kn02SpawnPoints = parsedObjects.find(
      (obj) => 'town_lac_duong' in obj && 'town_gia_hung' in obj,
    )
    expect(kn02SpawnPoints).toEqual(kn02Step.spawnPointsByZone)

    const kn01Choices = parsedObjects.find((obj) => 'kn_01_channel_qi' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(kn01Choices).toBeDefined()
    expect(Object.keys(kn01Choices ?? {})).toEqual(['kn_01_channel_qi', 'kn_01_loot_leave'])
    expect(kn01Choices?.kn_01_channel_qi?.minNeiLi).toBe(18)
    expect(kn01Choices?.kn_01_channel_qi?.minMaxMp).toBe(220)
    expect(kn01Choices?.kn_01_channel_qi?.fuYuanDelta).toBe(4)
    expect(kn01Choices?.kn_01_channel_qi?.drainCurrentMpFraction).toBe(0.6)
    expect(kn01Choices?.kn_01_channel_qi?.successVfxBurstKind).toBe('ky_ngo_qi_channel')
    expect(kn01Choices?.kn_01_channel_qi?.lowWuXingReward).toEqual(
      kn01Step.choices[0]?.lowWuXingReward,
    )
    const kn01InnerQiFail = kn01Choices?.kn_01_channel_qi?.innerQiFail as
      | Record<string, unknown>
      | undefined
    expect(kn01InnerQiFail?.combatEffect).toEqual(
      kn01Step.choices[0]?.onInnerQiFail?.combatEffect,
    )
    expect(kn01InnerQiFail?.sfxIds).toEqual(kn01Step.choices[0]?.onInnerQiFail?.sfxIds)
    expect(kn01InnerQiFail?.defeatSourceId).toBe('kn_01_venom_backlash')
    expect(kn01InnerQiFail?.defeatReasonKey).toBe('world.kyNgo.defeat.kn01VenomBacklash')

    const kn02Choices = parsedObjects.find((obj) => 'kn_02_box_left' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(kn02Choices).toBeDefined()
    expect(Object.keys(kn02Choices ?? {})).toEqual([
      'kn_02_box_left',
      'kn_02_box_center',
      'kn_02_box_right',
      'kn_02_leave',
    ])
    for (const boxId of ['kn_02_box_left', 'kn_02_box_center', 'kn_02_box_right'] as const) {
      const tsBox = kn02Step.choices.find((c) => c.choiceId === boxId)!
      const sqlBox = kn02Choices?.[boxId]
      const sqlAmkhiFail = sqlBox?.amkhiFail as Record<string, unknown> | undefined
      expect(sqlBox?.minAmkhi).toBe(35)
      expect(sqlBox?.lowWuXingReward).toEqual(tsBox.lowWuXingReward)
      expect(sqlAmkhiFail?.heroClip).toBe(tsBox.onWeaponMasteryFail?.triggerHeroClip)
      expect(sqlAmkhiFail?.combatEffect).toEqual(tsBox.onWeaponMasteryFail?.combatEffect)
      expect(sqlAmkhiFail?.sfxIds).toEqual(tsBox.onWeaponMasteryFail?.sfxIds)
    }

    // Wave 6C 1:1 TS <-> SQL parity for kn_03, kn_04a, kn_04b.
    const kn03Step = getKyNgoStepDef('kn_03')!
    const kn04aStep = getKyNgoStepDef('kn_04a')!
    const kn04bStep = getKyNgoStepDef('kn_04b')!

    expect(sql).toMatch(/'kn_03',\s*'kn_03_that_luat',\s*true,\s*'giang_ho_that_luat_doan_hon_tieu',\s*ARRAY\[\]::TEXT\[\],\s*'night'/)
    expect(sql).toMatch(/'kn_04b',\s*'kn_04_than_chieu',\s*true,\s*'giang_ho_than_chieu_cong',\s*ARRAY\['kn_04a'\],\s*'any'/)

    const kn03SpawnPoints = parsedObjects.find(
      (obj) => 'town_gia_hung' in obj && 'zone_starter_courtyard' in obj,
    )
    expect(kn03SpawnPoints).toEqual(kn03Step.spawnPointsByZone)

    const kn04aSpawnPoints = parsedObjects.find(
      (obj) => 'town_hac_thuy' in obj && 'town_lac_duong' in obj && 'road_so_cap_giang_nam' in obj,
    )
    expect(kn04aSpawnPoints).toEqual(kn04aStep.spawnPointsByZone)

    const kn04bSpawnPoints = parsedObjects.find(
      (obj) =>
        'road_hiem_dia_tay_nam' in obj &&
        'road_so_cap_giang_nam' in obj &&
        (obj.road_hiem_dia_tay_nam as { x?: number })?.x === kn04bStep.spawnPointsByZone.road_hiem_dia_tay_nam?.x,
    )
    expect(kn04bSpawnPoints).toEqual(kn04bStep.spawnPointsByZone)

    const kn03Choices = parsedObjects.find((obj) => 'kn_03_duet_guqin' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn03Choices ?? {})).toEqual(['kn_03_duet_guqin', 'kn_03_listen_quietly', 'kn_03_leave'])
    const kn03DuetTs = kn03Step.choices.find((c) => c.choiceId === 'kn_03_duet_guqin')!
    const kn03MgFail = kn03Choices?.kn_03_duet_guqin?.minigameFail as Record<string, unknown> | undefined
    expect(kn03Choices?.kn_03_duet_guqin?.requiresMinigame).toBe(true)
    expect(kn03Choices?.kn_03_duet_guqin?.lowWuXingReward).toEqual(kn03DuetTs.lowWuXingReward)
    expect(kn03MgFail?.combatEffect).toEqual(kn03DuetTs.onMinigameFail?.combatEffect)
    expect(kn03MgFail?.sfxIds).toEqual(kn03DuetTs.onMinigameFail?.sfxIds)

    const kn04aChoices = parsedObjects.find((obj) => 'kn_04a_give_medicine_or_wine' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn04aChoices ?? {})).toEqual(['kn_04a_give_medicine_or_wine', 'kn_04a_pass_by', 'kn_04a_leave'])
    const kn04aGiveTs = kn04aStep.choices.find((c) => c.choiceId === 'kn_04a_give_medicine_or_wine')!
    expect(kn04aChoices?.kn_04a_give_medicine_or_wine?.requiredAnyItemIds).toEqual(kn04aGiveTs.requiredAnyItemIds)
    expect(kn04aChoices?.kn_04a_give_medicine_or_wine?.fuYuanDelta).toBe(5)

    const kn04bChoices = parsedObjects.find((obj) => 'kn_04b_defend_prisoner' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn04bChoices ?? {})).toEqual(['kn_04b_defend_prisoner', 'kn_04b_stay_out', 'kn_04b_leave'])
    const kn04bDefendTs = kn04bStep.choices.find((c) => c.choiceId === 'kn_04b_defend_prisoner')!
    expect(kn04bChoices?.kn_04b_defend_prisoner?.requiresCombat).toBe(true)
    expect(kn04bChoices?.kn_04b_defend_prisoner?.lowWuXingReward).toEqual(kn04bDefendTs.lowWuXingReward)
    expect(kn04bChoices?.kn_04b_defend_prisoner?.chainedFallbackNarrativeKey).toBe(
      kn04bDefendTs.chainedFallbackNarrativeKey,
    )
    expect(sql).toContain('p_minigame_passed IS NOT TRUE')
    expect(sql).toContain('p_combat_won IS NOT TRUE')
    expect(sql).toContain('v_tod01 := COALESCE(p_world_time_of_day_01, 0.25) - floor(COALESCE(p_world_time_of_day_01, 0.25))')

    // Wave 6D 1:1 TS <-> SQL parity for kn_05a, kn_05b, kn_06a, kn_06b.
    const kn05aStep = getKyNgoStepDef('kn_05a')!
    const kn05bStep = getKyNgoStepDef('kn_05b')!
    const kn06aStep = getKyNgoStepDef('kn_06a')!
    const kn06bStep = getKyNgoStepDef('kn_06b')!

    expect(sql).toMatch(/'kn_05a',\s*'kn_05_bao_vu',\s*false,\s*'giang_ho_bao_vu_le_hoa_cham',\s*ARRAY\[\]::TEXT\[\],\s*'any'/)
    expect(sql).toMatch(/'kn_05b',\s*'kn_05_bao_vu',\s*true,\s*'giang_ho_bao_vu_le_hoa_cham',\s*ARRAY\['kn_05a'\],\s*'any'/)
    expect(sql).toMatch(/'kn_06a',\s*'kn_06_bich_hai',\s*false,\s*'giang_ho_bich_hai_trieu_sinh_khuc',\s*ARRAY\[\]::TEXT\[\],\s*'any'/)
    expect(sql).toMatch(/'kn_06b',\s*'kn_06_bich_hai',\s*true,\s*'giang_ho_bich_hai_trieu_sinh_khuc',\s*ARRAY\['kn_06a'\],\s*'moonlit_night'/)

    const kn05aSpawnPoints = parsedObjects.find(
      (obj) =>
        'road_so_cap_giang_nam' in obj &&
        'town_lac_duong' in obj &&
        (obj.road_so_cap_giang_nam as { x?: number })?.x === kn05aStep.spawnPointsByZone.road_so_cap_giang_nam?.x,
    )
    expect(kn05aSpawnPoints).toEqual(kn05aStep.spawnPointsByZone)

    const kn05bSpawnPoints = parsedObjects.find(
      (obj) =>
        'town_lac_duong' in obj &&
        'town_gia_hung' in obj &&
        (obj.town_lac_duong as { x?: number })?.x === kn05bStep.spawnPointsByZone.town_lac_duong?.x,
    )
    expect(kn05bSpawnPoints).toEqual(kn05bStep.spawnPointsByZone)

    const kn06aSpawnPoints = parsedObjects.find(
      (obj) =>
        Object.keys(obj).length === 1 &&
        'town_gia_hung' in obj &&
        (obj.town_gia_hung as { x?: number })?.x === kn06aStep.spawnPointsByZone.town_gia_hung?.x,
    )
    expect(kn06aSpawnPoints).toEqual(kn06aStep.spawnPointsByZone)

    const kn06bSpawnPoints = parsedObjects.find(
      (obj) =>
        'town_gia_hung' in obj &&
        'tieu_vien_gia_vien' in obj &&
        (obj.tieu_vien_gia_vien as { x?: number })?.x === kn06bStep.spawnPointsByZone.tieu_vien_gia_vien?.x,
    )
    expect(kn06bSpawnPoints).toEqual(kn06bStep.spawnPointsByZone)

    const kn05aChoices = parsedObjects.find((obj) => 'kn_05a_reclaim_blueprint' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn05aChoices ?? {})).toEqual(['kn_05a_reclaim_blueprint', 'kn_05a_walk_away'])
    expect(kn05aChoices?.kn_05a_reclaim_blueprint?.requiresCombat).toBe(true)
    expect(kn05aChoices?.kn_05a_reclaim_blueprint?.fuYuanDelta).toBe(4)

    const kn05bChoices = parsedObjects.find((obj) => 'kn_05b_forge_mechanism' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn05bChoices ?? {})).toEqual(['kn_05b_forge_mechanism', 'kn_05b_decline_craft'])
    const kn05bForgeTs = kn05bStep.choices.find((c) => c.choiceId === 'kn_05b_forge_mechanism')!
    expect(kn05bChoices?.kn_05b_forge_mechanism?.minCongTuong).toBe(100)
    expect(kn05bChoices?.kn_05b_forge_mechanism?.minAmkhi).toBe(80)
    expect(kn05bChoices?.kn_05b_forge_mechanism?.requiredMaterials).toEqual(kn05bForgeTs.requiredMaterials)
    expect(kn05bChoices?.kn_05b_forge_mechanism?.consumeRequiredMaterials).toBe(true)
    expect(kn05bChoices?.kn_05b_forge_mechanism?.lowWuXingClueKey).toBe(kn05bForgeTs.lowWuXingClueKey)
    expect(kn05bChoices?.kn_05b_forge_mechanism?.lowWuXingReward).toEqual(kn05bForgeTs.lowWuXingReward)

    const kn06aChoices = parsedObjects.find((obj) => 'kn_06a_play_go' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn06aChoices ?? {})).toEqual(['kn_06a_play_go', 'kn_06a_watch_game'])
    expect(kn06aChoices?.kn_06a_play_go?.requiresMinigame).toBe(true)
    expect(kn06aChoices?.kn_06a_play_go?.heroClip).toBe('art_ky_nghe')

    const kn06bChoices = parsedObjects.find((obj) => 'kn_06b_harmonize_tide' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn06bChoices ?? {})).toEqual(['kn_06b_harmonize_tide', 'kn_06b_depart_moonlight'])
    const kn06bTideTs = kn06bStep.choices.find((c) => c.choiceId === 'kn_06b_harmonize_tide')!
    expect(kn06bChoices?.kn_06b_harmonize_tide?.requiresMinigame).toBe(true)
    expect(kn06bChoices?.kn_06b_harmonize_tide?.successVfxBurstKind).toBe('ky_ngo_tidal_wave')
    expect(kn06bChoices?.kn_06b_harmonize_tide?.lowWuXingClueKey).toBe(kn06bTideTs.lowWuXingClueKey)
    expect(kn06bChoices?.kn_06b_harmonize_tide?.lowWuXingReward).toEqual(kn06bTideTs.lowWuXingReward)
    expect(sql).toContain("COALESCE(v_choice->>'lowWuXingClueKey'")
    expect(sql).toContain("lower(trim(COALESCE(p_weather, 'clear')))")

    // Wave 6F 1:1 TS <-> SQL parity for kn_08a, kn_08b, kn_08c.
    const kn08aStep = getKyNgoStepDef('kn_08a')!
    const kn08bStep = getKyNgoStepDef('kn_08b')!
    const kn08cStep = getKyNgoStepDef('kn_08c')!

    expect(sql).toMatch(/'kn_08a',\s*'kn_08_bac_minh',\s*false,\s*'giang_ho_bac_minh_than_cong',\s*ARRAY\[\]::TEXT\[\],\s*'any',\s*'grandmaster'/)
    expect(sql).toMatch(/'kn_08b',\s*'kn_08_bac_minh',\s*false,\s*'giang_ho_bac_minh_than_cong',\s*ARRAY\[\]::TEXT\[\],\s*'any',\s*'grandmaster'/)
    expect(sql).toMatch(/'kn_08c',\s*'kn_08_bac_minh',\s*true,\s*'giang_ho_bac_minh_than_cong',\s*ARRAY\['kn_08a','kn_08b'\],\s*'any',\s*'grandmaster',\s*0,\s*80/)
    expect(sql).toContain("WHEN 'kn_08c' THEN ARRAY['unlocked_vo_luong_son', 'ky_ngo_7b_opened_cavern']")
    expect(sql).toContain("ELSIF v_choice_kind = 'wrong' THEN")

    const kn08aSpawnPoints = parsedObjects.find(
      (obj) =>
        'vo_luong_son' in obj &&
        'road_hiem_dia_tay_nam' in obj &&
        (obj.vo_luong_son as { x?: number })?.x === kn08aStep.spawnPointsByZone.vo_luong_son?.x,
    )
    expect(kn08aSpawnPoints).toEqual(kn08aStep.spawnPointsByZone)

    const kn08bSpawnPoints = parsedObjects.find(
      (obj) =>
        'vo_luong_son' in obj &&
        'road_hiem_dia_tay_nam' in obj &&
        (obj.vo_luong_son as { x?: number })?.x === kn08bStep.spawnPointsByZone.vo_luong_son?.x,
    )
    expect(kn08bSpawnPoints).toEqual(kn08bStep.spawnPointsByZone)

    const kn08cSpawnPoints = parsedObjects.find(
      (obj) =>
        Object.keys(obj).length === 1 &&
        'dong_phu_vo_luong_son' in obj &&
        (obj.dong_phu_vo_luong_son as { y?: number })?.y === kn08cStep.spawnPointsByZone.dong_phu_vo_luong_son?.y,
    )
    expect(kn08cSpawnPoints).toEqual(kn08cStep.spawnPointsByZone)

    const kn08aChoices = parsedObjects.find((obj) => 'kn_08a_contemplate_void' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn08aChoices ?? {})).toEqual([
      'kn_08a_contemplate_void',
      'kn_08a_force_dominion',
      'kn_08a_recite_dogma',
      'kn_08a_leave',
    ])
    expect(kn08aChoices?.kn_08a_force_dominion?.kind).toBe('wrong')
    expect(kn08aChoices?.kn_08a_recite_dogma?.kind).toBe('wrong')

    const kn08bChoices = parsedObjects.find((obj) => 'kn_08b_reverse_channel_qi' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn08bChoices ?? {})).toEqual(['kn_08b_reverse_channel_qi', 'kn_08b_step_back'])
    expect(kn08bChoices?.kn_08b_reverse_channel_qi?.minNeiLi).toBe(55)
    expect(kn08bChoices?.kn_08b_reverse_channel_qi?.minMaxMp).toBe(550)
    expect(kn08bChoices?.kn_08b_reverse_channel_qi?.drainCurrentMpFraction).toBe(0.8)
    expect(kn08bChoices?.kn_08b_reverse_channel_qi?.fuYuanDelta).toBe(5)

    const kn08cChoices = parsedObjects.find((obj) => 'kn_08c_trigger_sat_tran' in obj) as
      | Record<string, Record<string, unknown>>
      | undefined
    expect(Object.keys(kn08cChoices ?? {})).toEqual(['kn_08c_trigger_sat_tran', 'kn_08c_step_away'])
    const kn08cTs = kn08cStep.choices.find((c) => c.choiceId === 'kn_08c_trigger_sat_tran')!
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.requiresMinigame).toBe(true)
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.successSfxIds).toEqual(kn08cTs.successSfxIds)
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.lowWuXingSfxIds).toEqual(kn08cTs.lowWuXingSfxIds)
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.successVfxBurstKind).toBeUndefined()
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.lowWuXingClueKey).toBe(kn08cTs.lowWuXingClueKey)
    expect(kn08cChoices?.kn_08c_trigger_sat_tran?.lowWuXingReward).toEqual(kn08cTs.lowWuXingReward)
  })

  it('verifies every Wave 6B/6C/6D/6E/6F Ky Ngo SFX key exists in public/assets/audio/audio-manifest.json', () => {
    const manifest = JSON.parse(readRepoFile('public/assets/audio/audio-manifest.json')) as {
      readonly entries: readonly { readonly id: string }[]
    }
    const idSet = new Set(manifest.entries.map((e) => e.id))
    const requiredKeys = [
      'bgm012',
      'bmse_collectpoison01',
      'q_blacksmith_01',
      'uise_party_craftforge01',
      'fight_curea_001',
      'gl_skill_buff_001',
      'bighurt',
      'burst',
      'explode',
      'collapse',
      'sfx_boss_telegraph_crimson',
      'sfx_climax_taiji_chime',
      'sfx_boss_defeat_gong',
      'sfx_dart_throw',
      'sfx_guqin_wave',
      'sfx_flute_wave',
      'sfx_climax_bich_hai',
      'sfx_hit_impact',
      'sfx_enemy_defeat',
      'btse_levelup01',
      'uise_common_reward01',
      'uise_common_select01',
      'uise_common_cancel01',
      'uise_quest_finish01',
      'uise_shop_trade01',
      'bmse_treasurecollect01',
      'bmse_carriage01',
      'Drink01',
      'wind01',
      'ST00',
    ]
    for (const key of requiredKeys) {
      expect(idSet.has(key), `Missing SFX key in audio-manifest.json: ${key}`).toBe(true)
    }

    for (const stepId of ['kn_01', 'kn_02', 'kn_03', 'kn_04a', 'kn_04b', 'kn_05a', 'kn_05b', 'kn_06a', 'kn_06b', 'kn_07a', 'kn_07b', 'kn_07c', 'kn_08a', 'kn_08b', 'kn_08c', 'kn_09a', 'kn_09b', 'kn_09c', 'kn_09d'] as const) {
      const step = getKyNgoStepDef(stepId)!
      if (step.introSfxId) expect(idSet.has(step.introSfxId)).toBe(true)
      for (const c of step.choices) {
        for (const sfx of [
          ...(c.successSfxIds ?? []),
          ...(c.lowWuXingSfxIds ?? []),
          ...(c.normalSfxIds ?? []),
          ...(c.chainedFallbackSfxIds ?? []),
          ...(c.camDaiChallengeConfig?.startSfxId ? [c.camDaiChallengeConfig.startSfxId] : []),
          ...(c.onInnerQiFail?.sfxIds ?? []),
          ...(c.onSixArtFail?.sfxIds ?? []),
          ...(c.onWeaponMasteryFail?.sfxIds ?? []),
          ...(c.onMinigameFail?.sfxIds ?? []),
          ...(c.onCombatFail?.sfxIds ?? []),
          ...(c.onMissingItemFail?.sfxIds ?? []),
          ...(c.onInsufficientSilverFail?.sfxIds ?? []),
          ...(c.onLabaPoisonFail?.sfxIds ?? []),
        ]) {
          expect(idSet.has(sfx), `Unverified SFX key on ${stepId}/${c.choiceId}: ${sfx}`).toBe(true)
        }
      }
    }
  })
})
