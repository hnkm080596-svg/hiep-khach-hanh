-- Phuong An 2 Organic Growth & Zero-Realm-Gate SQL Migration
-- Replaces discontinuous base HP/MP realm tables with continuous smooth GenGu/NeiLi curves,
-- removes min_realm gating from _ky_ngo_step_catalog & ky_ngo_roll_or_fetch_v1,
-- and syncs organic self-NeiLi / Six-Art requirements for kn_06b, kn_07a..c, and kn_08a..c.
-- Preserves _ky_ngo_read_authoritative_stats & _ky_ngo_step_catalog return column signatures cleanly.

CREATE OR REPLACE FUNCTION public._ky_ngo_smooth_base_hp(p_gen_gu DOUBLE PRECISION)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT round(600.0 + 0.057 * power(GREATEST(0.0, COALESCE(p_gen_gu, 0.0) - 20.0), 2));
$$;

CREATE OR REPLACE FUNCTION public._ky_ngo_smooth_base_mp(p_nei_li DOUBLE PRECISION)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT round(120.0 + 0.0056 * power(GREATEST(0.0, COALESCE(p_nei_li, 0.0) - 25.0), 2));
$$;

-- Remove discontinuous realm step jumps while preserving legacy signature.
CREATE OR REPLACE FUNCTION public._ky_ngo_realm_base_hp(p_realm_id TEXT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 600.0::DOUBLE PRECISION;
$$;

CREATE OR REPLACE FUNCTION public._ky_ngo_realm_base_mp(p_realm_id TEXT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 120.0::DOUBLE PRECISION;
$$;

CREATE OR REPLACE FUNCTION public._ky_ngo_step_organic_requirements(p_step_id TEXT)
RETURNS TABLE(
  min_self_nei_li DOUBLE PRECISION,
  min_six_art_key TEXT,
  min_six_art_score DOUBLE PRECISION
)
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    CASE COALESCE(p_step_id, '')
      WHEN 'kn_07b' THEN 35.0
      WHEN 'kn_07c' THEN 35.0
      WHEN 'kn_08a' THEN 75.0
      WHEN 'kn_08b' THEN 75.0
      WHEN 'kn_08c' THEN 90.0
      ELSE 0.0
    END,
    CASE COALESCE(p_step_id, '')
      WHEN 'kn_06b' THEN 'cam_nghe'
      WHEN 'kn_07a' THEN 'ky_nghe'
      ELSE NULL
    END,
    CASE COALESCE(p_step_id, '')
      WHEN 'kn_06b' THEN 20.0
      WHEN 'kn_07a' THEN 15.0
      ELSE 0.0
    END;
$$;

CREATE OR REPLACE FUNCTION public._ky_ngo_read_authoritative_stats(p_uid UUID)
RETURNS TABLE(
  wu_xing DOUBLE PRECISION,
  fu_yuan DOUBLE PRECISION,
  nei_li DOUBLE PRECISION,
  gen_gu DOUBLE PRECISION,
  est_max_hp DOUBLE PRECISION,
  est_max_mp DOUBLE PRECISION,
  est_du_resist DOUBLE PRECISION,
  is_poison_immune BOOLEAN,
  has_wu_xing BOOLEAN,
  silver_balance DOUBLE PRECISION,
  amkhi_mastery DOUBLE PRECISION,
  cong_tuong_score DOUBLE PRECISION,
  materials JSONB,
  realm_id TEXT,
  story_flags JSONB,
  has_save BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payload JSONB;
  v_unit_stats JSONB;
  v_layer0 JSONB;
  v_masteries JSONB;
  v_six_arts JSONB;
  v_equipped JSONB;
  v_xinfa JSONB;
  v_realm TEXT;
  v_flags JSONB;
  v_hp_curve DOUBLE PRECISION;
  v_flat_hp DOUBLE PRECISION := 0.0;
  v_hp_pct DOUBLE PRECISION := 0.0;
  v_du_total DOUBLE PRECISION := 0.0;
  v_item JSONB;
  v_affix JSONB;
  v_wallet RECORD;
  v_has_van_doc_equipped BOOLEAN := false;
  v_has_bach_doc_passive BOOLEAN := false;
BEGIN
  SELECT payload INTO v_payload
  FROM public.character_saves_v3
  WHERE user_id = p_uid;

  has_save := FOUND AND v_payload IS NOT NULL;
  v_unit_stats := COALESCE(
    v_payload->'unitStatsV3',
    v_payload->'slices'->'unitStatsV3',
    '{}'::jsonb
  );
  v_layer0 := COALESCE(v_unit_stats->'layer0BaseStats', '{}'::jsonb);
  v_masteries := COALESCE(v_unit_stats->'layer0WeaponMasteries', '{}'::jsonb);
  v_six_arts := COALESCE(
    v_payload->'slices'->'sixArtsHomestead'->'sixArts',
    v_payload->'sixArtsHomestead'->'sixArts',
    '{}'::jsonb
  );
  v_equipped := COALESCE(
    v_payload->'slices'->'equipment'->'equipped',
    v_payload->'equipment'->'equipped',
    '{}'::jsonb
  );
  v_xinfa := COALESCE(
    v_payload->'slices'->'xinfaV3',
    v_payload->'xinfaV3',
    '{}'::jsonb
  );
  v_realm := COALESCE(
    v_unit_stats->>'realmId',
    v_payload->'slices'->'player'->>'realmId',
    'postnatal'
  );
  v_flags := COALESCE(
    v_payload->'slices'->'world'->'storyFlags',
    v_payload->'world'->'storyFlags',
    '{}'::jsonb
  );

  has_wu_xing := has_save AND (v_layer0 ? 'wuXing') AND NULLIF(v_layer0->>'wuXing', '') IS NOT NULL;
  wu_xing := COALESCE(NULLIF(v_layer0->>'wuXing', '')::DOUBLE PRECISION, 0);
  fu_yuan := COALESCE(NULLIF(v_layer0->>'fuYuan', '')::DOUBLE PRECISION, 0);
  nei_li := COALESCE(NULLIF(v_layer0->>'neiLi', '')::DOUBLE PRECISION, 0);
  gen_gu := COALESCE(NULLIF(v_layer0->>'genGu', '')::DOUBLE PRECISION, 0);

  IF jsonb_typeof(v_equipped) = 'object' THEN
    FOR v_item IN SELECT value FROM jsonb_each(v_equipped) WHERE jsonb_typeof(value) = 'object' LOOP
      IF jsonb_typeof(v_item->'v3SubAffixes') = 'array' THEN
        FOR v_affix IN SELECT value FROM jsonb_array_elements(v_item->'v3SubAffixes') LOOP
          IF v_affix->>'statKey' = 'maxHp' AND COALESCE(v_affix->>'kind', 'flat') = 'flat' THEN
            v_flat_hp := v_flat_hp + COALESCE(NULLIF(v_affix->>'value', '')::DOUBLE PRECISION, 0);
          ELSIF v_affix->>'statKey' = 'maxHpPct' THEN
            v_hp_pct := v_hp_pct + COALESCE(NULLIF(v_affix->>'value', '')::DOUBLE PRECISION, 0);
          ELSIF v_affix->>'statKey' IN ('du', 'pianxiangDu') THEN
            v_du_total := v_du_total + COALESCE(NULLIF(v_affix->>'value', '')::DOUBLE PRECISION, 0);
          END IF;
        END LOOP;
      END IF;
    END LOOP;
  END IF;

  v_has_van_doc_equipped :=
    COALESCE(v_xinfa->'xinfaDeck'->>'mainScrollId', '') = 'giang_ho_van_doc_chan_kinh'
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements_text(COALESCE(v_xinfa->'xinfaDeck'->'subScrollIds', '[]'::jsonb)) AS sid
      WHERE sid = 'giang_ho_van_doc_chan_kinh'
    );
  v_has_bach_doc_passive := v_has_van_doc_equipped AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(v_xinfa->'unlockedPassiveIds', '[]'::jsonb)) AS pid
    WHERE pid = 'passive_gh_bach_doc_bat_xam'
  );
  IF v_has_van_doc_equipped THEN
    v_du_total := v_du_total + 40.0;
  END IF;

  -- Smooth Phuong An 2 base HP/MP anchored to self GenGu / NeiLi (matching SelfCultivatedStats.ts & UnitStatAssembler.ts).
  v_hp_curve := floor(1.0463 * power(GREATEST(0.0, gen_gu), 2.1747) * 0.1);
  est_max_hp := GREATEST(
    1.0,
    round((public._ky_ngo_smooth_base_hp(gen_gu) + v_hp_curve + v_flat_hp) * (1.0 + GREATEST(-0.5, v_hp_pct)))
  );
  est_max_mp := public._ky_ngo_smooth_base_mp(nei_li)
    + floor(7.3109 * power(GREATEST(0.0, nei_li), 1.2712) * 0.1);
  est_du_resist := GREATEST(0.0, v_du_total);
  is_poison_immune := est_du_resist >= 150.0 OR v_has_bach_doc_passive;

  SELECT market_silver, wallet_initialized INTO v_wallet
  FROM public.player_wallets
  WHERE user_id = p_uid;
  IF FOUND AND v_wallet.wallet_initialized THEN
    silver_balance := GREATEST(0.0, COALESCE(v_wallet.market_silver, 0)::DOUBLE PRECISION);
  ELSE
    silver_balance := COALESCE(
      NULLIF(v_payload->'slices'->'equipment'->>'silver', '')::DOUBLE PRECISION,
      NULLIF(v_payload->'equipment'->>'silver', '')::DOUBLE PRECISION,
      NULLIF(v_unit_stats->>'silverBalance', '')::DOUBLE PRECISION,
      0
    );
  END IF;
  amkhi_mastery := COALESCE(NULLIF(v_masteries->>'amkhi', '')::DOUBLE PRECISION, 0);
  cong_tuong_score := COALESCE(NULLIF(v_six_arts->'cong_tuong'->>'score', '')::DOUBLE PRECISION, 0);
  materials := COALESCE(
    v_payload->'slices'->'equipment'->'materials',
    v_payload->'equipment'->'materials',
    '{}'::jsonb
  );
  realm_id := v_realm;
  story_flags := v_flags;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public._ky_ngo_step_catalog()
RETURNS TABLE(
  step_id TEXT,
  chain_id TEXT,
  is_final_step BOOLEAN,
  reward_scroll_id TEXT,
  required_prev_steps TEXT[],
  time_window TEXT,
  min_realm TEXT,
  min_fu_yuan INTEGER,
  min_wu_xing INTEGER,
  max_wu_xing_exclusive INTEGER,
  spawn_zones TEXT[],
  spawn_points JSONB,
  valid_choices JSONB,
  normal_reward JSONB,
  secret_reward JSONB
)
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT * FROM (VALUES
    (
      'kn_01', 'kn_01_van_doc', true, 'giang_ho_van_doc_chan_kinh', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, 10, NULL,
      ARRAY['road_so_cap_giang_nam','road_hiem_dia_tay_nam'],
      '{"road_so_cap_giang_nam":{"x":1640,"y":1020},"road_hiem_dia_tay_nam":{"x":938,"y":1599}}'::jsonb,
      '{"kn_01_channel_qi":{"kind":"secret","minNeiLi":18,"minMaxMp":220,"fuYuanDelta":4,"drainCurrentMpFraction":0.6,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["fight_curea_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_01.outcomeLowWuXing","lowWuXingReward":{"silver":140,"insight":130,"materials":{"cam_thao":3,"duong_quy":2}},"lowWuXingSfxIds":["fight_curea_001"],"innerQiFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_01.outcomeBacklash","defeatSourceId":"kn_01_venom_backlash","defeatReasonKey":"world.kyNgo.defeat.kn01VenomBacklash","combatEffect":{"sourceId":"kn_01_venom_backlash","drainCurrentMpFraction":1.0,"vfxBurstKind":"ky_ngo_venom_backlash"},"sfxIds":["bighurt","collapse"]}},"kn_01_loot_leave":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_01.outcomeLootLeave","sfxIds":["uise_common_reward01"]}}'::jsonb,
      '{"silver":95,"materials":{"cam_thao":2,"duong_quy":1}}'::jsonb,
      '{"silver":180,"insight":220,"materials":{"cam_thao":3,"duong_quy":2},"sixArtsExp":{"doc_thuat":80}}'::jsonb
    ),
    (
      'kn_02', 'kn_02_man_thien', true, 'giang_ho_man_thien_hoa_vu', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, 15, NULL,
      ARRAY['town_lac_duong','town_gia_hung'],
      '{"town_lac_duong":{"x":2392,"y":1135},"town_gia_hung":{"x":2510,"y":1210}}'::jsonb,
      '{"kn_02_box_left":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_box_center":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_box_right":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":140,"weaponMasteryExp":{"amkhi":8}}'::jsonb,
      '{"silver":220,"insight":240,"weaponMasteryExp":{"amkhi":12}}'::jsonb
    ),
    (
      'kn_03', 'kn_03_that_luat', true, 'giang_ho_that_luat_doan_hon_tieu', ARRAY[]::TEXT[],
      'night', NULL::TEXT, 0, 20, NULL,
      ARRAY['town_gia_hung','zone_starter_courtyard'],
      '{"town_gia_hung":{"x":2425,"y":1330},"zone_starter_courtyard":{"x":2380,"y":1270}}'::jsonb,
      '{"kn_03_duet_guqin":{"kind":"secret","requiresMinigame":true,"heroClip":"art_cam_nghe","successVfxBurstKind":"ky_ngo_soundwave_harmony","successSfxIds":["sfx_guqin_wave","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_03.outcomeLowWuXing","lowWuXingReward":{"silver":180,"sixArtsExp":{"cam_nghe":90}},"lowWuXingSfxIds":["sfx_guqin_wave","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_03.outcomeFailBacklash","heroClip":"hurt","combatEffect":{"sourceId":"kn_03_snapped_string_backlash","nonLethalHpDamageFraction":0.5,"internalInjuryDurationSec":6.0,"internalInjurySlowFraction":0.2,"internalInjuryHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["sfx_guqin_wave","bighurt"]}},"kn_03_listen_quietly":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_03.outcomeListen","sfxIds":["sfx_flute_wave","uise_common_reward01"]},"kn_03_leave":{"kind":"leave"}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":45}}'::jsonb,
      '{"silver":240,"insight":280,"sixArtsExp":{"cam_nghe":120},"weaponMasteryExp":{"amluat":10}}'::jsonb
    ),
    (
      'kn_04a', 'kn_04_than_chieu', false, 'giang_ho_than_chieu_cong', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['town_hac_thuy','town_lac_duong','road_so_cap_giang_nam'],
      '{"town_hac_thuy":{"x":1260,"y":1555},"town_lac_duong":{"x":1860,"y":1220},"road_so_cap_giang_nam":{"x":1280,"y":1080}}'::jsonb,
      '{"kn_04a_give_medicine_or_wine":{"kind":"secret","heroClip":"drink_wine","fuYuanDelta":5,"requiredAnyItemIds":["kim_sang_duoc","ruou_thieu_dao_tu","ruou_nu_nhi_hong","ruou_truc_diep_thanh","ruou_do_khang","ruou_hau_nhi","ruou_tuy_sinh_mong_tu"],"consumeRequiredItem":true,"successSfxIds":["fight_curea_001","uise_common_reward01"],"missingItemFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_04a.outcomeMissingItem","sfxIds":["uise_common_cancel01"]}},"kn_04a_pass_by":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_04a.outcomePassBy","sfxIds":["uise_common_cancel01"]},"kn_04a_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":120,"insight":110}'::jsonb,
      '{"silver":140,"insight":160,"fuYuanDelta":5,"storyFlags":["kn_04a_dinh_dien_oath"]}'::jsonb
    ),
    (
      'kn_04b', 'kn_04_than_chieu', true, 'giang_ho_than_chieu_cong', ARRAY['kn_04a'],
      'any', NULL::TEXT, 0, 35, NULL,
      ARRAY['road_hiem_dia_tay_nam','road_so_cap_giang_nam'],
      '{"road_hiem_dia_tay_nam":{"x":1000,"y":1570},"road_so_cap_giang_nam":{"x":3050,"y":1080}}'::jsonb,
      '{"kn_04b_defend_prisoner":{"kind":"secret","requiresCombat":true,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_04b.outcomeLowWuXing","lowWuXingReward":{"silver":240,"insight":280},"lowWuXingSfxIds":["uise_common_reward01"],"chainedFallbackNarrativeKey":"kyNgo.steps.kn_04b.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"combatFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_04b.outcomeCombatFailed","sfxIds":["uise_common_cancel01"]}},"kn_04b_stay_out":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_04b.outcomeStayOut","sfxIds":["uise_common_cancel01"]},"kn_04b_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":180,"insight":160}'::jsonb,
      '{"silver":320,"insight":420}'::jsonb
    ),
    (
      'kn_05a', 'kn_05_bao_vu', false, 'giang_ho_bao_vu_le_hoa_cham', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['road_so_cap_giang_nam','town_lac_duong'],
      '{"road_so_cap_giang_nam":{"x":2100,"y":1085},"town_lac_duong":{"x":980,"y":1200}}'::jsonb,
      '{"kn_05a_reclaim_blueprint":{"kind":"secret","requiresCombat":true,"fuYuanDelta":4,"successClueKey":"kyNgo.steps.kn_05a.clue","successSfxIds":["q_blacksmith_01","uise_common_reward01"],"combatFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_05a.outcomeCombatFailed","sfxIds":["uise_common_cancel01"]}},"kn_05a_walk_away":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_05a.outcomeWalkAway","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"silver":120}'::jsonb,
      '{"sixArtsExp":{"cong_tuong":120},"materials":{"tinh_luyen_thiet":2},"fuYuanDelta":4}'::jsonb
    ),
    (
      'kn_05b', 'kn_05_bao_vu', true, 'giang_ho_bao_vu_le_hoa_cham', ARRAY['kn_05a'],
      'any', NULL::TEXT, 0, 55, NULL,
      ARRAY['town_lac_duong','town_gia_hung'],
      '{"town_lac_duong":{"x":1120,"y":1940},"town_gia_hung":{"x":2960,"y":1190}}'::jsonb,
      '{"kn_05b_forge_mechanism":{"kind":"secret","heroClip":"art_cong_tuong","minCongTuong":100,"minAmkhi":80,"requiredMaterials":{"huyen_thiet_tinh":4,"doan_bao_thach":2},"consumeRequiredMaterials":true,"craftFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_05b.outcomeCraftFail","clueKey":"kyNgo.steps.kn_05b.clueCraft","reward":{"materials":{"tinh_luyen_thiet":1}},"sfxIds":["uise_common_cancel01"]},"chainedFallbackNarrativeKey":"kyNgo.steps.kn_05b.outcomeNoPredecessor","chainedFallbackSfxIds":["q_blacksmith_01","uise_common_reward01"],"successVfxBurstKind":"ky_ngo_needle_burst","successSfxIds":["uise_party_craftforge01","sfx_dart_throw","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_05b.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_05b.clueWuXing","lowWuXingReward":{"silver":320,"sixArtsExp":{"cong_tuong":120},"weaponMasteryExp":{"amkhi":120}},"lowWuXingSfxIds":["uise_party_craftforge01","uise_common_reward01"]},"kn_05b_decline_craft":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_05b.outcomeDecline","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"materials":{"tinh_luyen_thiet":2,"doan_bao_thach":1}}'::jsonb,
      '{"weaponMasteryExp":{"amkhi":120}}'::jsonb
    ),
    (
      'kn_06a', 'kn_06_bich_hai', false, 'giang_ho_bich_hai_trieu_sinh_khuc', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['town_gia_hung'],
      '{"town_gia_hung":{"x":1940,"y":1330}}'::jsonb,
      '{"kn_06a_play_go":{"kind":"secret","requiresMinigame":true,"heroClip":"art_ky_nghe","successClueKey":"kyNgo.steps.kn_06a.clue","successSfxIds":["sfx_flute_wave","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_06a.outcomeGoFail","sfxIds":["uise_common_cancel01"]}},"kn_06a_watch_game":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_06a.outcomeWatchGame","sfxIds":["uise_common_reward01"]}}'::jsonb,
      '{"sixArtsExp":{"ky_nghe":45}}'::jsonb,
      '{"silver":240,"sixArtsExp":{"ky_nghe":120}}'::jsonb
    ),
    (
      'kn_06b', 'kn_06_bich_hai', true, 'giang_ho_bich_hai_trieu_sinh_khuc', ARRAY['kn_06a'],
      'moonlit_night', NULL::TEXT, 0, 60, NULL,
      ARRAY['town_gia_hung','tieu_vien_gia_vien'],
      '{"town_gia_hung":{"x":2495,"y":1330},"tieu_vien_gia_vien":{"x":1460,"y":1780}}'::jsonb,
      '{"kn_06b_harmonize_tide":{"kind":"secret","requiresMinigame":true,"heroClip":"art_cam_nghe","chainedFallbackNarrativeKey":"kyNgo.steps.kn_06b.outcomeNoPredecessor","chainedFallbackSfxIds":["sfx_flute_wave","uise_common_reward01"],"successVfxBurstKind":"ky_ngo_tidal_wave","successSfxIds":["sfx_climax_bich_hai","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_06b.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_06b.clueWuXing","lowWuXingReward":{"silver":360,"sixArtsExp":{"cam_nghe":150}},"lowWuXingSfxIds":["sfx_climax_bich_hai","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_06b.outcomeFail","sfxIds":["sfx_flute_wave","uise_common_cancel01"]}},"kn_06b_depart_moonlight":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_06b.outcomeDepart","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":120}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":150}}'::jsonb
    ),
    (
      'kn_07a', 'kn_07_lang_ba', false, 'giang_ho_lang_ba_vi_bo', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['road_hiem_dia_tay_nam','vo_luong_son'],
      '{"road_hiem_dia_tay_nam":{"x":2592,"y":1106},"vo_luong_son":{"x":3634,"y":1518}}'::jsonb,
      '{"kn_07a_solve_lac_thu":{"kind":"secret","requiresMinigame":true,"successClueKey":"kyNgo.steps.kn_07a.clue","successSfxIds":["uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_07a.outcomeFail","sfxIds":["uise_common_cancel01"]}},"kn_07a_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":160}'::jsonb,
      '{"insight":320,"sixArtsExp":{"ky_nghe":120}}'::jsonb
    ),
    (
      'kn_07b', 'kn_07_lang_ba', false, 'giang_ho_lang_ba_vi_bo', ARRAY['kn_07a'],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['road_hiem_dia_tay_nam'],
      '{"road_hiem_dia_tay_nam":{"x":2281,"y":527}}'::jsonb,
      '{"kn_07b_follow_crane_mist":{"kind":"secret","chainedFallbackNarrativeKey":"kyNgo.steps.kn_07b.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"successClueKey":"kyNgo.steps.kn_07b.clueSuccess","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["btse_levelup01"]},"kn_07b_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":180,"materials":{"cam_thao":3,"duong_quy":2}}'::jsonb,
      '{"insight":360,"storyFlags":["unlocked_vo_luong_son","ky_ngo_7b_opened_cavern"]}'::jsonb
    ),
    (
      'kn_07c', 'kn_07_lang_ba', true, 'giang_ho_lang_ba_vi_bo', ARRAY['kn_07a','kn_07b'],
      'any', NULL::TEXT, 0, 70, NULL,
      ARRAY['dong_phu_vo_luong_son'],
      '{"dong_phu_vo_luong_son":{"x":1932,"y":1517}}'::jsonb,
      '{"kn_07c_kneel_100":{"kind":"secret","requiresMinigame":true,"heroClip":"kneel_pray","chainedFallbackNarrativeKey":"kyNgo.steps.kn_07c.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_07c.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_07c.clueWuXing","lowWuXingReward":{"insight":420},"lowWuXingSfxIds":["uise_common_reward01"],"minigameFail":{"status":"aborted","narrativeKey":"kyNgo.steps.kn_07c.outcomeAbort","sfxIds":["uise_common_cancel01"]}},"kn_07c_inspect_pedestal":{"kind":"lethal","defeatSourceId":"kn_07c_statue_trap","defeatReasonKey":"kyNgo.defeatReasons.statueTrap","combatEffect":{"sourceId":"kn_07c_statue_trap","vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]},"kn_07c_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":260}'::jsonb,
      '{"insight":680}'::jsonb
    ),
    (
      'kn_08a', 'kn_08_bac_minh', false, 'giang_ho_bac_minh_than_cong', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['vo_luong_son','road_hiem_dia_tay_nam'],
      '{"vo_luong_son":{"x":3450,"y":1669},"road_hiem_dia_tay_nam":{"x":2542,"y":814}}'::jsonb,
      '{"kn_08a_contemplate_void":{"kind":"secret","successClueKey":"kyNgo.steps.kn_08a.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["sfx_climax_taiji_chime","uise_common_reward01"]},"kn_08a_force_dominion":{"kind":"wrong","narrativeKey":"kyNgo.steps.kn_08a.outcomeWrong","sfxIds":["uise_common_cancel01"]},"kn_08a_recite_dogma":{"kind":"wrong","narrativeKey":"kyNgo.steps.kn_08a.outcomeWrong","sfxIds":["uise_common_cancel01"]},"kn_08a_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":160}'::jsonb,
      '{"insight":380}'::jsonb
    ),
    (
      'kn_08b', 'kn_08_bac_minh', false, 'giang_ho_bac_minh_than_cong', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 0, NULL, NULL,
      ARRAY['vo_luong_son','road_hiem_dia_tay_nam'],
      '{"vo_luong_son":{"x":1886,"y":2025},"road_hiem_dia_tay_nam":{"x":1815,"y":1589}}'::jsonb,
      '{"kn_08b_reverse_channel_qi":{"kind":"secret","minNeiLi":55,"minMaxMp":550,"drainCurrentMpFraction":0.8,"fuYuanDelta":5,"successClueKey":"kyNgo.steps.kn_08b.clueSuccess","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["fight_curea_001","uise_common_reward01"],"innerQiFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_08b.outcomeBacklash","defeatSourceId":"kn_08b_qi_backlash","defeatReasonKey":"kyNgo.defeatReasons.bacMinhBacklash","combatEffect":{"sourceId":"kn_08b_qi_backlash","drainCurrentMpFraction":1.0,"vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["bighurt","collapse"]}},"kn_08b_step_back":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_08b.outcomeStepBack","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"insight":180}'::jsonb,
      '{"insight":460,"fuYuanDelta":5,"storyFlags":["ky_ngo_8b_inner_cipher"]}'::jsonb
    ),
    (
      'kn_08c', 'kn_08_bac_minh', true, 'giang_ho_bac_minh_than_cong', ARRAY['kn_08a','kn_08b'],
      'any', NULL::TEXT, 0, 80, NULL,
      ARRAY['dong_phu_vo_luong_son'],
      '{"dong_phu_vo_luong_son":{"x":1932,"y":656}}'::jsonb,
      '{"kn_08c_trigger_sat_tran":{"kind":"secret","requiresMinigame":true,"chainedFallbackNarrativeKey":"kyNgo.steps.kn_08c.outcomeNoPredecessor","chainedFallbackSfxIds":["sfx_climax_taiji_chime","uise_common_reward01"],"successSfxIds":["btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_08c.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_08c.clueWuXing","lowWuXingReward":{"insight":640,"materials":{"thien_son_tuyet_lien":3,"ngu_hanh_tinh_hoa":3}},"lowWuXingSfxIds":["uise_common_reward01"],"minigameFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_08c.outcomeSatTranFail","sfxIds":["uise_common_cancel01"]}},"kn_08c_step_away":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_08c.outcomeStepAway","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"silver":320,"materials":{"thien_son_tuyet_lien":2,"ngu_hanh_tinh_hoa":2}}'::jsonb,
      '{"silver":640,"insight":800}'::jsonb
    ),
    (
      'kn_09a', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 40, NULL, NULL,
      ARRAY['town_gia_hung','town_lac_duong'],
      '{"town_gia_hung":{"x":1620,"y":1210},"town_lac_duong":{"x":1420,"y":1220}}'::jsonb,
      '{"kn_09a_share_silver_food":{"kind":"secret","requiredSilver":50,"consumeRequiredSilver":true,"fuYuanDelta":6,"successClueKey":"kyNgo.steps.kn_09a.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["uise_common_reward01"],"silverFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_09a.outcomeInsufficientSilver","sfxIds":["uise_common_cancel01"]}},"kn_09a_pass_by":{"kind":"leave"}}'::jsonb,
      '{"silver":0,"insight":120}'::jsonb,
      '{"silver":0,"insight":680,"fuYuanDelta":6,"storyFlags":["has_huyen_thiet_lenh"]}'::jsonb
    ),
    (
      'kn_09b', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY['kn_09a'],
      'any', NULL::TEXT, 40, NULL, NULL,
      ARRAY['town_gia_hung','town_lac_duong'],
      '{"town_gia_hung":{"x":2820,"y":1180},"town_lac_duong":{"x":3180,"y":1220}}'::jsonb,
      '{"kn_09b_drink_laba_porridge":{"kind":"secret","heroClip":"drink_wine","labaMinMaxHp":2200,"labaMinGenGu":45,"labaMinDuResist":35,"labaAllowPoisonImmune":true,"labaPoisonFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_09b.outcomePoisoned","heroClip":"drink_wine","defeatSourceId":"kn_09b_laba_poison","defeatReasonKey":"kyNgo.defeatReasons.labaPoison","combatEffect":{"sourceId":"kn_09b_laba_poison","vfxBurstKind":"ky_ngo_venom_backlash"},"sfxIds":["Drink01","bighurt","collapse"]},"chainedFallbackNarrativeKey":"kyNgo.steps.kn_09b.outcomeSurvivedNoToken","chainedFallbackSfxIds":["Drink01","uise_common_select01"],"successClueKey":"kyNgo.steps.kn_09b.clueUnlocked","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["Drink01","uise_common_reward01"]},"kn_09b_decline_bowl":{"kind":"leave"}}'::jsonb,
      '{"silver":240,"insight":520}'::jsonb,
      '{"silver":320,"insight":960,"storyFlags":["unlocked_dao_hiep_khach"]}'::jsonb
    ),
    (
      'kn_09c', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY[]::TEXT[],
      'any', NULL::TEXT, 40, NULL, NULL,
      ARRAY['dao_hiep_khach'],
      '{"dao_hiep_khach":{"x":2898,"y":450}}'::jsonb,
      '{"kn_09c_study_poem_meaning":{"kind":"lethal","narrativeKey":"kyNgo.steps.kn_09c.outcomePoemDeviation","defeatSourceId":"kn_09c_poem_qi_deviation","defeatReasonKey":"kyNgo.defeatReasons.qiDeviation","combatEffect":{"sourceId":"kn_09c_poem_qi_deviation","vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["burst","bighurt","collapse"]},"kn_09c_trace_raw_strokes":{"kind":"secret","lethalHighWuXingExclusive":10,"highWuXingFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_09c.outcomeLiterateDeviation","defeatSourceId":"kn_09c_literate_qi_deviation","defeatReasonKey":"kyNgo.defeatReasons.literateQiDeviation","combatEffect":{"sourceId":"kn_09c_literate_qi_deviation","vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["burst","bighurt","collapse"]},"successClueKey":"kyNgo.steps.kn_09c.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["sfx_climax_taiji_chime","btse_levelup01"]},"kn_09c_leave_wall":{"kind":"leave"}}'::jsonb,
      '{"silver":0,"insight":420}'::jsonb,
      '{"silver":0,"insight":1450,"storyFlags":["ky_ngo_9c_stone_wall_awakened"]}'::jsonb
    ),
    (
      'kn_09d', 'kn_09_thai_huyen', true, 'giang_ho_thai_huyen_than_cong', ARRAY['kn_09c'],
      'any', NULL::TEXT, 40, NULL, 10,
      ARRAY['dao_hiep_khach'],
      '{"dao_hiep_khach":{"x":2898,"y":684}}'::jsonb,
      '{"kn_09d_duel_stone_phantom":{"kind":"secret","requiresCombat":true,"combatFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_09d.outcomeCombatFailed","sfxIds":["uise_common_cancel01"]},"chainedFallbackNarrativeKey":"kyNgo.steps.kn_09d.outcomeDormantStone","chainedFallbackSfxIds":["uise_common_select01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_09d.outcomeGateBlocked","lowWuXingReward":{"silver":400,"insight":900},"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["sfx_boss_defeat_gong","btse_levelup01"]},"kn_09d_withdraw_summit":{"kind":"leave"}}'::jsonb,
      '{"silver":0,"insight":640}'::jsonb,
      '{"silver":880,"insight":2400,"storyFlags":["ky_ngo_9d_thai_huyen_unlocked"]}'::jsonb
    )
  ) AS t(
    step_id, chain_id, is_final_step, reward_scroll_id, required_prev_steps,
    time_window, min_realm, min_fu_yuan, min_wu_xing, max_wu_xing_exclusive,
    spawn_zones, spawn_points, valid_choices, normal_reward, secret_reward
  );
$$;

CREATE OR REPLACE FUNCTION public.ky_ngo_roll_or_fetch_v1(
  p_current_zone_id TEXT,
  p_available_zone_ids TEXT[] DEFAULT NULL,
  p_world_time_of_day_01 DOUBLE PRECISION DEFAULT NULL,
  p_world_day_count INTEGER DEFAULT NULL,
  p_weather TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now_sec DOUBLE PRECISION := extract(epoch FROM now())::DOUBLE PRECISION;
  v_now_ms BIGINT := (v_now_sec * 1000.0)::BIGINT;
  v_ttl_ms CONSTANT BIGINT := 18 * 60 * 1000;
  v_step_cd_ms CONSTANT BIGINT := 14400000;
  v_day_dur_sec CONSTANT DOUBLE PRECISION := 1440.0;
  v_locked_wave2_zones CONSTANT TEXT[] := ARRAY['sect_cai_bang', 'sect_dao_hoa_dao', 'sect_ngu_doc'];
  v_stats RECORD;
  v_state RECORD;
  v_active RECORD;
  v_save_payload JSONB;
  v_six_arts JSONB;
  v_saved_zone_id TEXT;
  v_unlocked_zones TEXT[];
  v_auth_zones TEXT[];
  v_effective_current_zone_id TEXT;
  v_expired_prev BOOLEAN := false;
  v_tod01 DOUBLE PRECISION;
  v_server_day_count INTEGER;
  v_season_idx INTEGER;
  v_is_night BOOLEAN;
  v_lunar_day INTEGER;
  v_is_moonlit_date BOOLEAN;
  v_candidates JSONB;
  v_cand_count INTEGER;
  v_picked JSONB;
  v_spawn_zone TEXT;
  v_spawn_pt JSONB;
  v_pos_x DOUBLE PRECISION;
  v_pos_y DOUBLE PRECISION;
  v_new_spawn_id UUID;
  v_miss_backoff_ms BIGINT;
BEGIN
  -- Deprecated spoofable client parameters (p_available_zone_ids, p_world_time_of_day_01,
  -- p_world_day_count, p_weather) are intentionally ignored.
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;

  INSERT INTO public.player_ky_ngo_state(user_id, next_roll_eligible_at_ms)
  VALUES (v_uid, v_now_ms + 7200000 + public._ky_ngo_csprng_int(1800001)::BIGINT)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.player_ky_ngo_state
  WHERE user_id = v_uid
  FOR UPDATE;

  SELECT * INTO v_stats FROM public._ky_ngo_read_authoritative_stats(v_uid);

  SELECT * INTO v_active
  FROM public.player_ky_ngo_spawns
  WHERE user_id = v_uid AND status = 'active'
  FOR UPDATE;

  IF FOUND THEN
    IF v_now_ms < v_active.expires_at_ms THEN
      RETURN jsonb_build_object(
        'ok', true,
        'spawnedNow', false,
        'expiredPrevious', false,
        'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
        'activeSpawn', jsonb_build_object(
          'spawnId', v_active.spawn_id::TEXT,
          'stepId', v_active.step_id,
          'chainId', v_active.chain_id,
          'zoneId', v_active.zone_id,
          'position', jsonb_build_object('x', v_active.pos_x, 'y', v_active.pos_y),
          'spawnedAtMs', v_active.spawned_at_ms,
          'expiresAtMs', v_active.expires_at_ms,
          'engaged', false,
          'source', 'server_rpc'
        )
      );
    END IF;

    UPDATE public.player_ky_ngo_spawns
    SET status = 'expired', resolved_at_ms = v_now_ms, resolution_status = 'expired'
    WHERE spawn_id = v_active.spawn_id;

    UPDATE public.player_ky_ngo_state
    SET step_cooldown_until_ms = jsonb_set(
          step_cooldown_until_ms,
          ARRAY[v_active.step_id],
          to_jsonb(v_now_ms + v_step_cd_ms),
          true
        ),
        next_roll_eligible_at_ms = v_now_ms + public._ky_ngo_next_cooldown_ms(v_stats.fu_yuan),
        roll_nonce = roll_nonce + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_state;
    v_expired_prev := true;
  END IF;

  IF v_state.next_roll_eligible_at_ms = 0 AND v_state.roll_nonce = 0 THEN
    UPDATE public.player_ky_ngo_state
    SET next_roll_eligible_at_ms = v_now_ms + 7200000 + public._ky_ngo_csprng_int(1800001)::BIGINT,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_state;
    RETURN jsonb_build_object(
      'ok', true,
      'spawnedNow', false,
      'expiredPrevious', v_expired_prev,
      'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
      'activeSpawn', NULL
    );
  END IF;

  IF v_now_ms < v_state.next_roll_eligible_at_ms THEN
    RETURN jsonb_build_object(
      'ok', true,
      'spawnedNow', false,
      'expiredPrevious', v_expired_prev,
      'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
      'activeSpawn', NULL
    );
  END IF;

  SELECT payload INTO v_save_payload
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

  v_six_arts := COALESCE(
    v_save_payload->'slices'->'sixArtsHomestead'->'sixArts',
    v_save_payload->'sixArtsHomestead'->'sixArts',
    '{}'::jsonb
  );

  v_saved_zone_id := COALESCE(
    NULLIF(v_save_payload->'slices'->'world'->>'currentZoneId', ''),
    NULLIF(v_save_payload->'world'->>'currentZoneId', ''),
    'tieu_vien_gia_vien'
  );

  SELECT COALESCE(array_agg(DISTINCT z), ARRAY['tieu_vien_gia_vien']::TEXT[])
  INTO v_unlocked_zones
  FROM jsonb_array_elements_text(
    COALESCE(
      v_save_payload->'slices'->'world'->'unlockedZoneIds',
      v_save_payload->'world'->'unlockedZoneIds',
      '["tieu_vien_gia_vien"]'::jsonb
    )
  ) AS z
  WHERE z IS NOT NULL AND length(trim(z)) > 0;

  IF COALESCE(array_length(v_unlocked_zones, 1), 0) = 0 THEN
    v_unlocked_zones := ARRAY['tieu_vien_gia_vien']::TEXT[];
  END IF;

  IF NOT (v_saved_zone_id = ANY(v_unlocked_zones)) THEN
    v_unlocked_zones := array_append(v_unlocked_zones, v_saved_zone_id);
  END IF;

  SELECT COALESCE(array_agg(DISTINCT z), ARRAY[]::TEXT[])
  INTO v_auth_zones
  FROM unnest(v_unlocked_zones) AS z
  WHERE NOT (z = ANY(v_locked_wave2_zones))
    AND (
      public._ky_ngo_zone_unlock_flag(z) IS NULL
      OR COALESCE((v_stats.story_flags->>public._ky_ngo_zone_unlock_flag(z))::BOOLEAN, false) = true
    );

  IF COALESCE(array_length(v_auth_zones, 1), 0) = 0 THEN
    v_auth_zones := ARRAY['tieu_vien_gia_vien']::TEXT[];
  END IF;

  IF p_current_zone_id IS NOT NULL AND p_current_zone_id = ANY(v_auth_zones) THEN
    v_effective_current_zone_id := p_current_zone_id;
  ELSE
    v_effective_current_zone_id := v_auth_zones[1];
  END IF;

  v_tod01 := (v_now_sec / v_day_dur_sec) - floor(v_now_sec / v_day_dur_sec);
  v_server_day_count := GREATEST(1, floor(v_now_sec / v_day_dur_sec)::INTEGER + 1);
  v_season_idx := ((v_server_day_count - 1) % 4);
  v_is_night := v_tod01 >= (13.0 / 24.0) AND v_tod01 < (23.0 / 24.0);
  v_lunar_day := ((v_server_day_count - 1) % 30) + 1;
  v_is_moonlit_date := v_is_night AND v_lunar_day BETWEEN 13 AND 17;

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb)
  INTO v_candidates
  FROM public._ky_ngo_step_catalog() AS c
  CROSS JOIN LATERAL public._ky_ngo_step_organic_requirements(c.step_id) AS req
  WHERE NOT (c.step_id = ANY(v_state.completed_step_ids))
    AND COALESCE((v_state.step_cooldown_until_ms->>c.step_id)::BIGINT, 0) <= v_now_ms
    AND v_stats.fu_yuan >= c.min_fu_yuan
    AND v_stats.nei_li >= req.min_self_nei_li
    AND (
      req.min_six_art_key IS NULL
      OR COALESCE(NULLIF(v_six_arts->req.min_six_art_key->>'score', '')::DOUBLE PRECISION, 0) >= req.min_six_art_score
    )
    AND NOT EXISTS (
      SELECT 1 FROM unnest(public._ky_ngo_step_required_story_flags(c.step_id)) AS rf
      WHERE COALESCE((v_stats.story_flags->>rf)::BOOLEAN, false) IS NOT TRUE
    )
    AND EXISTS (
      SELECT 1 FROM unnest(c.spawn_zones) AS sz
      WHERE sz = ANY(v_auth_zones)
        AND (
          c.time_window = 'any'
          OR (c.time_window = 'night' AND v_is_night)
          OR (
            c.time_window = 'moonlit_night'
            AND v_is_moonlit_date
            AND lower(trim(public._ky_ngo_server_zone_weather(sz, v_season_idx))) NOT IN ('rain', 'storm', 'heavy_rain', 'fog', 'mist')
          )
        )
    );

  v_cand_count := jsonb_array_length(v_candidates);
  IF v_cand_count <= 0 THEN
    UPDATE public.player_ky_ngo_state
    SET next_roll_eligible_at_ms = GREATEST(next_roll_eligible_at_ms, v_now_ms + 300000),
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_state;
    RETURN jsonb_build_object(
      'ok', true,
      'spawnedNow', false,
      'expiredPrevious', v_expired_prev,
      'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
      'activeSpawn', NULL
    );
  END IF;

  IF public._ky_ngo_csprng_int(10000) >= 2000 THEN
    v_miss_backoff_ms := 1200000 + public._ky_ngo_csprng_int(600001)::BIGINT;
    UPDATE public.player_ky_ngo_state
    SET next_roll_eligible_at_ms = v_now_ms + v_miss_backoff_ms,
        roll_nonce = roll_nonce + 1,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_state;
    RETURN jsonb_build_object(
      'ok', true,
      'spawnedNow', false,
      'expiredPrevious', v_expired_prev,
      'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
      'activeSpawn', NULL
    );
  END IF;

  v_picked := v_candidates->(public._ky_ngo_csprng_int(v_cand_count));
  SELECT sz INTO v_spawn_zone
  FROM jsonb_array_elements_text(v_picked->'spawn_zones') AS sz
  WHERE sz = ANY(v_auth_zones)
    AND (
      (v_picked->>'time_window') <> 'moonlit_night'
      OR lower(trim(public._ky_ngo_server_zone_weather(sz, v_season_idx))) NOT IN ('rain', 'storm', 'heavy_rain', 'fog', 'mist')
    )
  ORDER BY (CASE WHEN sz = v_effective_current_zone_id THEN 0 ELSE 1 END)
  LIMIT 1;

  v_spawn_pt := COALESCE(v_picked->'spawn_points'->v_spawn_zone, '{"x":1600,"y":1200}'::jsonb);
  v_pos_x := COALESCE((v_spawn_pt->>'x')::DOUBLE PRECISION, 1600.0);
  v_pos_y := COALESCE((v_spawn_pt->>'y')::DOUBLE PRECISION, 1200.0);

  INSERT INTO public.player_ky_ngo_spawns(
    user_id, step_id, chain_id, zone_id, pos_x, pos_y, status, spawned_at_ms, expires_at_ms
  )
  VALUES (
    v_uid,
    v_picked->>'step_id',
    v_picked->>'chain_id',
    v_spawn_zone,
    v_pos_x,
    v_pos_y,
    'active',
    v_now_ms,
    v_now_ms + v_ttl_ms
  )
  RETURNING spawn_id INTO v_new_spawn_id;

  UPDATE public.player_ky_ngo_state
  SET next_roll_eligible_at_ms = GREATEST(next_roll_eligible_at_ms, v_now_ms + v_ttl_ms + public._ky_ngo_next_cooldown_ms(v_stats.fu_yuan)),
      roll_nonce = roll_nonce + 1,
      updated_at = now()
  WHERE user_id = v_uid
  RETURNING * INTO v_state;

  RETURN jsonb_build_object(
    'ok', true,
    'spawnedNow', true,
    'expiredPrevious', v_expired_prev,
    'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
    'activeSpawn', jsonb_build_object(
      'spawnId', v_new_spawn_id::TEXT,
      'stepId', v_picked->>'step_id',
      'chainId', v_picked->>'chain_id',
      'zoneId', v_spawn_zone,
      'position', jsonb_build_object('x', v_pos_x, 'y', v_pos_y),
      'spawnedAtMs', v_now_ms,
      'expiresAtMs', v_now_ms + v_ttl_ms,
      'engaged', false,
      'source', 'server_rpc'
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public._ky_ngo_smooth_base_hp(DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_smooth_base_mp(DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_step_organic_requirements(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_realm_base_hp(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_realm_base_mp(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_read_authoritative_stats(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_step_catalog() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) TO authenticated;
