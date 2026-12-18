-- Migration: Wave 6A Server-Authoritative Per-Player Async Ky Ngo Director & Cloud Save Load RPC.
-- Security Policy:
--   - REVOKE ALL FROM PUBLIC, anon, authenticated on all new tables and internal helpers.
--   - Strict RLS least-privilege SELECT (own rows only).
--   - Consistent lock ordering (player_ky_ngo_state FOR UPDATE -> player_ky_ngo_spawns FOR UPDATE).
--   - All mutations routed exclusively through atomic SECURITY DEFINER RPCs with user-scoped receipt idempotency.
--   - Authoritative permanent Wu Xing, Fu Yuan, Realm, and Story Flags are read directly from public.character_saves_v3.

-- 1. Cloud Save v3 Read RPC (pairs with checkpoint_character_save_v3 from 202611280001)
CREATE OR REPLACE FUNCTION public.load_character_save_v3()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'found', false, 'reason', 'unauthenticated');
  END IF;

  SELECT schema_version, revision, payload, payload_hash, saved_at_ms
  INTO v_row
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', true, 'found', false, 'revision', 0);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'found', true,
    'schemaVersion', v_row.schema_version,
    'revision', v_row.revision,
    'payload', v_row.payload,
    'payloadHash', v_row.payload_hash,
    'savedAtMs', v_row.saved_at_ms
  );
END;
$$;

-- 2. Per-Player Async Ky Ngo Persistent State
CREATE TABLE IF NOT EXISTS public.player_ky_ngo_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_step_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  claimed_manual_scroll_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  next_roll_eligible_at_ms BIGINT NOT NULL DEFAULT 0 CHECK (next_roll_eligible_at_ms >= 0),
  step_cooldown_until_ms JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempt_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  roll_nonce BIGINT NOT NULL DEFAULT 0 CHECK (roll_nonce >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Per-Player Active & Historical Ky Ngo Spawns (strictly <= 1 active spawn per user)
CREATE TABLE IF NOT EXISTS public.player_ky_ngo_spawns (
  spawn_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  step_id TEXT NOT NULL,
  chain_id TEXT NOT NULL,
  zone_id TEXT NOT NULL,
  pos_x DOUBLE PRECISION NOT NULL,
  pos_y DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'resolved', 'aborted', 'expired', 'scripted_defeat')),
  spawned_at_ms BIGINT NOT NULL CHECK (spawned_at_ms >= 0),
  expires_at_ms BIGINT NOT NULL CHECK (expires_at_ms >= spawned_at_ms),
  resolved_at_ms BIGINT,
  resolution_status TEXT,
  resolution_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_player_ky_ngo_spawns_one_active
  ON public.player_ky_ngo_spawns (user_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_player_ky_ngo_spawns_user_created
  ON public.player_ky_ngo_spawns (user_id, created_at DESC);

-- Hardening: Lock down tables to RPC-only mutation and own-row SELECT under RLS.
REVOKE ALL ON TABLE public.player_ky_ngo_state FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.player_ky_ngo_spawns FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.player_ky_ngo_state TO authenticated;
GRANT SELECT ON TABLE public.player_ky_ngo_spawns TO authenticated;

ALTER TABLE public.player_ky_ngo_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_ky_ngo_spawns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_ky_ngo_state_select_own ON public.player_ky_ngo_state;
CREATE POLICY player_ky_ngo_state_select_own ON public.player_ky_ngo_state
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS player_ky_ngo_spawns_select_own ON public.player_ky_ngo_spawns;
CREATE POLICY player_ky_ngo_spawns_select_own ON public.player_ky_ngo_spawns
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Internal Helper A1: Canonical realm tier index (0..5) matching src/core/foundation/realm.ts.
CREATE OR REPLACE FUNCTION public._ky_ngo_realm_rank(p_realm_id TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE COALESCE(p_realm_id, 'postnatal')
    WHEN 'postnatal' THEN 0
    WHEN 'innate' THEN 1
    WHEN 'grandmaster' THEN 2
    WHEN 'great_grandmaster' THEN 3
    WHEN 'martial_sovereign' THEN 4
    WHEN 'martial_monarch' THEN 5
    ELSE 0
  END;
$$;

-- Internal Helper A1b: Canonical realm base HP matching src/core/stats/CompactRealmCaps.ts.
CREATE OR REPLACE FUNCTION public._ky_ngo_realm_base_hp(p_realm_id TEXT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE COALESCE(p_realm_id, 'postnatal')
    WHEN 'postnatal' THEN 600.0
    WHEN 'innate' THEN 1400.0
    WHEN 'grandmaster' THEN 2800.0
    WHEN 'great_grandmaster' THEN 5000.0
    WHEN 'martial_sovereign' THEN 6500.0
    WHEN 'martial_monarch' THEN 8200.0
    ELSE 600.0
  END;
$$;

-- Internal Helper A1c: Canonical realm base MP matching src/core/stats/CompactRealmCaps.ts.
CREATE OR REPLACE FUNCTION public._ky_ngo_realm_base_mp(p_realm_id TEXT)
RETURNS DOUBLE PRECISION
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE COALESCE(p_realm_id, 'postnatal')
    WHEN 'postnatal' THEN 120.0
    WHEN 'innate' THEN 220.0
    WHEN 'grandmaster' THEN 360.0
    WHEN 'great_grandmaster' THEN 540.0
    WHEN 'martial_sovereign' THEN 720.0
    WHEN 'martial_monarch' THEN 920.0
    ELSE 120.0
  END;
$$;

-- Internal Helper A2: Server-side story flag requirement for secret Wave 6E/6G zones.
CREATE OR REPLACE FUNCTION public._ky_ngo_zone_unlock_flag(p_zone_id TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_zone_id
    WHEN 'vo_luong_son' THEN 'unlocked_vo_luong_son'
    WHEN 'dong_phu_vo_luong_son' THEN 'unlocked_vo_luong_son'
    WHEN 'dao_hiep_khach' THEN 'unlocked_dao_hiep_khach'
    ELSE NULL
  END;
$$;

-- Internal Helper A2b: Server-side step-level requiredStoryFlags parity with KyNgoCatalogLateChains.ts.
CREATE OR REPLACE FUNCTION public._ky_ngo_step_required_story_flags(p_step_id TEXT)
RETURNS TEXT[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_step_id
    WHEN 'kn_07c' THEN ARRAY['unlocked_vo_luong_son', 'ky_ngo_7b_opened_cavern']
    WHEN 'kn_08c' THEN ARRAY['unlocked_vo_luong_son', 'ky_ngo_7b_opened_cavern']
    WHEN 'kn_09c' THEN ARRAY['unlocked_dao_hiep_khach']
    WHEN 'kn_09d' THEN ARRAY['unlocked_dao_hiep_khach']
    ELSE ARRAY[]::TEXT[]
  END;
$$;

-- Internal Helper A3: Read authoritative permanent layer0BaseStats, weapon masteries, silver (1-wallet player_wallets),
-- UnitStatAssembler maxHp/duResist/poisonImmune, realmId, and storyFlags from character_saves_v3 + player_wallets.
DROP FUNCTION IF EXISTS public._ky_ngo_read_authoritative_stats(UUID);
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

  -- Sum equipped gear flat maxHp, maxHpPct, and du pianxiang affixes (matching UnitStatAssembler.ts).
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

  -- Exact UnitStatAssembler.ts maxHp & maxMp curve parity.
  v_hp_curve := floor(1.0463 * power(GREATEST(0.0, gen_gu), 2.1747) * 0.1);
  est_max_hp := GREATEST(
    1.0,
    round((public._ky_ngo_realm_base_hp(v_realm) + v_hp_curve + v_flat_hp) * (1.0 + GREATEST(-0.5, v_hp_pct)))
  );
  est_max_mp := public._ky_ngo_realm_base_mp(v_realm)
    + floor(7.3109 * power(GREATEST(0.0, nei_li), 1.2712) * 0.1);
  est_du_resist := GREATEST(0.0, v_du_total);
  is_poison_immune := est_du_resist >= 150.0 OR v_has_bach_doc_passive;

  -- Authoritative 1-wallet player_wallets takes precedence when initialized.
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

-- Internal Helper B: CSPRNG uniform integer in [0, p_bound - 1] via pgcrypto gen_random_bytes.
CREATE OR REPLACE FUNCTION public._ky_ngo_csprng_int(p_bound INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_bytes BYTEA;
  v_raw BIGINT;
BEGIN
  IF p_bound IS NULL OR p_bound <= 1 THEN
    RETURN 0;
  END IF;
  v_bytes := gen_random_bytes(4);
  v_raw := (
    (get_byte(v_bytes, 0)::BIGINT << 24) |
    (get_byte(v_bytes, 1)::BIGINT << 16) |
    (get_byte(v_bytes, 2)::BIGINT << 8) |
    get_byte(v_bytes, 3)::BIGINT
  );
  RETURN (abs(v_raw) % p_bound)::INTEGER;
END;
$$;

-- Internal Helper C: Compute next 25..55 min randomized roll cooldown mildly improved by permanent Fu Yuan.
CREATE OR REPLACE FUNCTION public._ky_ngo_next_cooldown_ms(p_fu_yuan DOUBLE PRECISION)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_min_ms CONSTANT BIGINT := 25 * 60 * 1000;
  v_max_ms CONSTANT BIGINT := 55 * 60 * 1000;
  v_safe_fy DOUBLE PRECISION := GREATEST(0, LEAST(100, COALESCE(p_fu_yuan, 0)));
  v_bonus_ms BIGINT := floor((v_safe_fy / 100.0) * 8 * 60 * 1000)::BIGINT;
  v_eff_max BIGINT := GREATEST(v_min_ms, v_max_ms - v_bonus_ms);
  v_span INTEGER := GREATEST(1, (v_eff_max - v_min_ms)::INTEGER);
BEGIN
  RETURN v_min_ms + public._ky_ngo_csprng_int(v_span)::BIGINT;
END;
$$;

-- Internal Helper D: Server-side step catalog matching KyNgoCatalogEarlyChains.ts & KyNgoCatalogLateChains.ts (19 steps / 9 manuals).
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
      'any', NULL, 0, 10, NULL,
      ARRAY['road_so_cap_giang_nam','road_hiem_dia_tay_nam'],
      '{"road_so_cap_giang_nam":{"x":1640,"y":1020},"road_hiem_dia_tay_nam":{"x":938,"y":1599}}'::jsonb,
      '{"kn_01_channel_qi":{"kind":"secret","minNeiLi":18,"minMaxMp":220,"fuYuanDelta":4,"drainCurrentMpFraction":0.6,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["fight_curea_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_01.outcomeLowWuXing","lowWuXingReward":{"silver":140,"insight":130,"materials":{"cam_thao":3,"duong_quy":2}},"lowWuXingSfxIds":["fight_curea_001"],"innerQiFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_01.outcomeBacklash","defeatSourceId":"kn_01_venom_backlash","defeatReasonKey":"world.kyNgo.defeat.kn01VenomBacklash","combatEffect":{"sourceId":"kn_01_venom_backlash","drainCurrentMpFraction":1.0,"vfxBurstKind":"ky_ngo_venom_backlash"},"sfxIds":["bighurt","collapse"]}},"kn_01_loot_leave":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_01.outcomeLootLeave","sfxIds":["uise_common_reward01"]}}'::jsonb,
      '{"silver":95,"materials":{"cam_thao":2,"duong_quy":1}}'::jsonb,
      '{"silver":180,"insight":220,"materials":{"cam_thao":3,"duong_quy":2},"sixArtsExp":{"doc_thuat":80}}'::jsonb
    ),
    (
      'kn_02', 'kn_02_man_thien', true, 'giang_ho_man_thien_hoa_vu', ARRAY[]::TEXT[],
      'any', NULL, 0, 15, NULL,
      ARRAY['town_lac_duong','town_gia_hung'],
      '{"town_lac_duong":{"x":2392,"y":1135},"town_gia_hung":{"x":2510,"y":1210}}'::jsonb,
      '{"kn_02_box_left":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_box_center":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_box_right":{"kind":"secret","minAmkhi":35,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_02.outcomeLowWuXing","lowWuXingReward":{"silver":140,"weaponMasteryExp":{"amkhi":8}},"lowWuXingSfxIds":["uise_common_reward01"],"amkhiFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_02.outcomeTrap","heroClip":"hurt","combatEffect":{"sourceId":"kn_02_tangmen_needle_trap","nonLethalHpDamageFraction":0.45,"poisonDurationSec":6.0,"poisonSlowFraction":0.15,"poisonHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]}},"kn_02_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":140,"weaponMasteryExp":{"amkhi":8}}'::jsonb,
      '{"silver":220,"insight":240,"weaponMasteryExp":{"amkhi":12}}'::jsonb
    ),
    (
      'kn_03', 'kn_03_that_luat', true, 'giang_ho_that_luat_doan_hon_tieu', ARRAY[]::TEXT[],
      'night', NULL, 0, 20, NULL,
      ARRAY['town_gia_hung','zone_starter_courtyard'],
      '{"town_gia_hung":{"x":2425,"y":1330},"zone_starter_courtyard":{"x":2380,"y":1270}}'::jsonb,
      '{"kn_03_duet_guqin":{"kind":"secret","requiresMinigame":true,"heroClip":"art_cam_nghe","successVfxBurstKind":"ky_ngo_soundwave_harmony","successSfxIds":["sfx_guqin_wave","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_03.outcomeLowWuXing","lowWuXingReward":{"silver":180,"sixArtsExp":{"cam_nghe":90}},"lowWuXingSfxIds":["sfx_guqin_wave","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_03.outcomeFailBacklash","heroClip":"hurt","combatEffect":{"sourceId":"kn_03_snapped_string_backlash","nonLethalHpDamageFraction":0.5,"internalInjuryDurationSec":6.0,"internalInjurySlowFraction":0.2,"internalInjuryHealCutFraction":0.25,"vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["sfx_guqin_wave","bighurt"]}},"kn_03_listen_quietly":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_03.outcomeListen","sfxIds":["sfx_flute_wave","uise_common_reward01"]},"kn_03_leave":{"kind":"leave"}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":45}}'::jsonb,
      '{"silver":240,"insight":280,"sixArtsExp":{"cam_nghe":120},"weaponMasteryExp":{"amluat":10}}'::jsonb
    ),
    (
      'kn_04a', 'kn_04_than_chieu', false, 'giang_ho_than_chieu_cong', ARRAY[]::TEXT[],
      'any', NULL, 0, NULL, NULL,
      ARRAY['town_hac_thuy','town_lac_duong','road_so_cap_giang_nam'],
      '{"town_hac_thuy":{"x":1260,"y":1555},"town_lac_duong":{"x":1860,"y":1220},"road_so_cap_giang_nam":{"x":1280,"y":1080}}'::jsonb,
      '{"kn_04a_give_medicine_or_wine":{"kind":"secret","heroClip":"drink_wine","fuYuanDelta":5,"requiredAnyItemIds":["kim_sang_duoc","ruou_thieu_dao_tu","ruou_nu_nhi_hong","ruou_truc_diep_thanh","ruou_do_khang","ruou_hau_nhi","ruou_tuy_sinh_mong_tu"],"consumeRequiredItem":true,"successSfxIds":["fight_curea_001","uise_common_reward01"],"missingItemFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_04a.outcomeMissingItem","sfxIds":["uise_common_cancel01"]}},"kn_04a_pass_by":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_04a.outcomePassBy","sfxIds":["uise_common_cancel01"]},"kn_04a_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":120,"insight":110}'::jsonb,
      '{"silver":140,"insight":160,"fuYuanDelta":5,"storyFlags":["kn_04a_dinh_dien_oath"]}'::jsonb
    ),
    (
      'kn_04b', 'kn_04_than_chieu', true, 'giang_ho_than_chieu_cong', ARRAY['kn_04a'],
      'any', NULL, 0, 35, NULL,
      ARRAY['road_hiem_dia_tay_nam','road_so_cap_giang_nam'],
      '{"road_hiem_dia_tay_nam":{"x":1000,"y":1570},"road_so_cap_giang_nam":{"x":3050,"y":1080}}'::jsonb,
      '{"kn_04b_defend_prisoner":{"kind":"secret","requiresCombat":true,"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["gl_skill_buff_001","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_04b.outcomeLowWuXing","lowWuXingReward":{"silver":240,"insight":280},"lowWuXingSfxIds":["uise_common_reward01"],"chainedFallbackNarrativeKey":"kyNgo.steps.kn_04b.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"combatFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_04b.outcomeCombatFailed","sfxIds":["uise_common_cancel01"]}},"kn_04b_stay_out":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_04b.outcomeStayOut","sfxIds":["uise_common_cancel01"]},"kn_04b_leave":{"kind":"leave"}}'::jsonb,
      '{"silver":180,"insight":160}'::jsonb,
      '{"silver":320,"insight":420}'::jsonb
    ),
    (
      'kn_05a', 'kn_05_bao_vu', false, 'giang_ho_bao_vu_le_hoa_cham', ARRAY[]::TEXT[],
      'any', NULL, 0, NULL, NULL,
      ARRAY['road_so_cap_giang_nam','town_lac_duong'],
      '{"road_so_cap_giang_nam":{"x":2100,"y":1085},"town_lac_duong":{"x":980,"y":1200}}'::jsonb,
      '{"kn_05a_reclaim_blueprint":{"kind":"secret","requiresCombat":true,"fuYuanDelta":4,"successClueKey":"kyNgo.steps.kn_05a.clue","successSfxIds":["q_blacksmith_01","uise_common_reward01"],"combatFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_05a.outcomeCombatFailed","sfxIds":["uise_common_cancel01"]}},"kn_05a_walk_away":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_05a.outcomeWalkAway","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"silver":120}'::jsonb,
      '{"sixArtsExp":{"cong_tuong":120},"materials":{"tinh_luyen_thiet":2},"fuYuanDelta":4}'::jsonb
    ),
    (
      'kn_05b', 'kn_05_bao_vu', true, 'giang_ho_bao_vu_le_hoa_cham', ARRAY['kn_05a'],
      'any', NULL, 0, 55, NULL,
      ARRAY['town_lac_duong','town_gia_hung'],
      '{"town_lac_duong":{"x":1120,"y":1940},"town_gia_hung":{"x":2960,"y":1190}}'::jsonb,
      '{"kn_05b_forge_mechanism":{"kind":"secret","heroClip":"art_cong_tuong","minCongTuong":100,"minAmkhi":80,"requiredMaterials":{"huyen_thiet_tinh":4,"doan_bao_thach":2},"consumeRequiredMaterials":true,"craftFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_05b.outcomeCraftFail","clueKey":"kyNgo.steps.kn_05b.clueCraft","reward":{"materials":{"tinh_luyen_thiet":1}},"sfxIds":["uise_common_cancel01"]},"chainedFallbackNarrativeKey":"kyNgo.steps.kn_05b.outcomeNoPredecessor","chainedFallbackSfxIds":["q_blacksmith_01","uise_common_reward01"],"successVfxBurstKind":"ky_ngo_needle_burst","successSfxIds":["uise_party_craftforge01","sfx_dart_throw","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_05b.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_05b.clueWuXing","lowWuXingReward":{"silver":320,"sixArtsExp":{"cong_tuong":120},"weaponMasteryExp":{"amkhi":120}},"lowWuXingSfxIds":["uise_party_craftforge01","uise_common_reward01"]},"kn_05b_decline_craft":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_05b.outcomeDecline","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"materials":{"tinh_luyen_thiet":2,"doan_bao_thach":1}}'::jsonb,
      '{"weaponMasteryExp":{"amkhi":120}}'::jsonb
    ),
    (
      'kn_06a', 'kn_06_bich_hai', false, 'giang_ho_bich_hai_trieu_sinh_khuc', ARRAY[]::TEXT[],
      'any', NULL, 0, NULL, NULL,
      ARRAY['town_gia_hung'],
      '{"town_gia_hung":{"x":1940,"y":1330}}'::jsonb,
      '{"kn_06a_play_go":{"kind":"secret","requiresMinigame":true,"heroClip":"art_ky_nghe","successClueKey":"kyNgo.steps.kn_06a.clue","successSfxIds":["sfx_flute_wave","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_06a.outcomeGoFail","sfxIds":["uise_common_cancel01"]}},"kn_06a_watch_game":{"kind":"normal","narrativeKey":"kyNgo.steps.kn_06a.outcomeWatchGame","sfxIds":["uise_common_reward01"]}}'::jsonb,
      '{"sixArtsExp":{"ky_nghe":45}}'::jsonb,
      '{"silver":240,"sixArtsExp":{"ky_nghe":120}}'::jsonb
    ),
    (
      'kn_06b', 'kn_06_bich_hai', true, 'giang_ho_bich_hai_trieu_sinh_khuc', ARRAY['kn_06a'],
      'moonlit_night', 'innate', 0, 60, NULL,
      ARRAY['town_gia_hung','tieu_vien_gia_vien'],
      '{"town_gia_hung":{"x":2495,"y":1330},"tieu_vien_gia_vien":{"x":1460,"y":1780}}'::jsonb,
      '{"kn_06b_harmonize_tide":{"kind":"secret","requiresMinigame":true,"heroClip":"art_cam_nghe","chainedFallbackNarrativeKey":"kyNgo.steps.kn_06b.outcomeNoPredecessor","chainedFallbackSfxIds":["sfx_flute_wave","uise_common_reward01"],"successVfxBurstKind":"ky_ngo_tidal_wave","successSfxIds":["sfx_climax_bich_hai","btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_06b.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_06b.clueWuXing","lowWuXingReward":{"silver":360,"sixArtsExp":{"cam_nghe":150}},"lowWuXingSfxIds":["sfx_climax_bich_hai","uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_06b.outcomeFail","sfxIds":["sfx_flute_wave","uise_common_cancel01"]}},"kn_06b_depart_moonlight":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_06b.outcomeDepart","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":120}}'::jsonb,
      '{"sixArtsExp":{"cam_nghe":150}}'::jsonb
    ),
    (
      'kn_07a', 'kn_07_lang_ba', false, 'giang_ho_lang_ba_vi_bo', ARRAY[]::TEXT[],
      'any', 'innate', 0, NULL, NULL,
      ARRAY['road_hiem_dia_tay_nam','vo_luong_son'],
      '{"road_hiem_dia_tay_nam":{"x":2592,"y":1106},"vo_luong_son":{"x":3634,"y":1518}}'::jsonb,
      '{"kn_07a_solve_lac_thu":{"kind":"secret","requiresMinigame":true,"successClueKey":"kyNgo.steps.kn_07a.clue","successSfxIds":["uise_common_reward01"],"minigameFail":{"status":"minigame_failed","narrativeKey":"kyNgo.steps.kn_07a.outcomeFail","sfxIds":["uise_common_cancel01"]}},"kn_07a_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":160}'::jsonb,
      '{"insight":320,"sixArtsExp":{"ky_nghe":120}}'::jsonb
    ),
    (
      'kn_07b', 'kn_07_lang_ba', false, 'giang_ho_lang_ba_vi_bo', ARRAY['kn_07a'],
      'any', 'innate', 0, NULL, NULL,
      ARRAY['road_hiem_dia_tay_nam'],
      '{"road_hiem_dia_tay_nam":{"x":2281,"y":527}}'::jsonb,
      '{"kn_07b_follow_crane_mist":{"kind":"secret","chainedFallbackNarrativeKey":"kyNgo.steps.kn_07b.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"successClueKey":"kyNgo.steps.kn_07b.clueSuccess","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["btse_levelup01"]},"kn_07b_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":180,"materials":{"cam_thao":3,"duong_quy":2}}'::jsonb,
      '{"insight":360,"storyFlags":["unlocked_vo_luong_son","ky_ngo_7b_opened_cavern"]}'::jsonb
    ),
    (
      'kn_07c', 'kn_07_lang_ba', true, 'giang_ho_lang_ba_vi_bo', ARRAY['kn_07a','kn_07b'],
      'any', 'innate', 0, 70, NULL,
      ARRAY['dong_phu_vo_luong_son'],
      '{"dong_phu_vo_luong_son":{"x":1932,"y":1517}}'::jsonb,
      '{"kn_07c_kneel_100":{"kind":"secret","requiresMinigame":true,"heroClip":"kneel_pray","chainedFallbackNarrativeKey":"kyNgo.steps.kn_07c.outcomeNoPredecessor","chainedFallbackSfxIds":["uise_common_reward01"],"successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_07c.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_07c.clueWuXing","lowWuXingReward":{"insight":420},"lowWuXingSfxIds":["uise_common_reward01"],"minigameFail":{"status":"aborted","narrativeKey":"kyNgo.steps.kn_07c.outcomeAbort","sfxIds":["uise_common_cancel01"]}},"kn_07c_inspect_pedestal":{"kind":"lethal","defeatSourceId":"kn_07c_statue_trap","defeatReasonKey":"kyNgo.defeatReasons.statueTrap","combatEffect":{"sourceId":"kn_07c_statue_trap","vfxBurstKind":"ky_ngo_needle_burst"},"sfxIds":["sfx_dart_throw","bighurt"]},"kn_07c_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":260}'::jsonb,
      '{"insight":680}'::jsonb
    ),
    (
      'kn_08a', 'kn_08_bac_minh', false, 'giang_ho_bac_minh_than_cong', ARRAY[]::TEXT[],
      'any', 'grandmaster', 0, NULL, NULL,
      ARRAY['vo_luong_son','road_hiem_dia_tay_nam'],
      '{"vo_luong_son":{"x":3450,"y":1669},"road_hiem_dia_tay_nam":{"x":2542,"y":814}}'::jsonb,
      '{"kn_08a_contemplate_void":{"kind":"secret","successClueKey":"kyNgo.steps.kn_08a.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["sfx_climax_taiji_chime","uise_common_reward01"]},"kn_08a_force_dominion":{"kind":"wrong","narrativeKey":"kyNgo.steps.kn_08a.outcomeWrong","sfxIds":["uise_common_cancel01"]},"kn_08a_recite_dogma":{"kind":"wrong","narrativeKey":"kyNgo.steps.kn_08a.outcomeWrong","sfxIds":["uise_common_cancel01"]},"kn_08a_leave":{"kind":"leave"}}'::jsonb,
      '{"insight":160}'::jsonb,
      '{"insight":380}'::jsonb
    ),
    (
      'kn_08b', 'kn_08_bac_minh', false, 'giang_ho_bac_minh_than_cong', ARRAY[]::TEXT[],
      'any', 'grandmaster', 0, NULL, NULL,
      ARRAY['vo_luong_son','road_hiem_dia_tay_nam'],
      '{"vo_luong_son":{"x":1886,"y":2025},"road_hiem_dia_tay_nam":{"x":1815,"y":1589}}'::jsonb,
      '{"kn_08b_reverse_channel_qi":{"kind":"secret","minNeiLi":55,"minMaxMp":550,"drainCurrentMpFraction":0.8,"fuYuanDelta":5,"successClueKey":"kyNgo.steps.kn_08b.clueSuccess","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["fight_curea_001","uise_common_reward01"],"innerQiFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_08b.outcomeBacklash","defeatSourceId":"kn_08b_qi_backlash","defeatReasonKey":"kyNgo.defeatReasons.bacMinhBacklash","combatEffect":{"sourceId":"kn_08b_qi_backlash","drainCurrentMpFraction":1.0,"vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["bighurt","collapse"]}},"kn_08b_step_back":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_08b.outcomeStepBack","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"insight":180}'::jsonb,
      '{"insight":460,"fuYuanDelta":5,"storyFlags":["ky_ngo_8b_inner_cipher"]}'::jsonb
    ),
    (
      'kn_08c', 'kn_08_bac_minh', true, 'giang_ho_bac_minh_than_cong', ARRAY['kn_08a','kn_08b'],
      'any', 'grandmaster', 0, 80, NULL,
      ARRAY['dong_phu_vo_luong_son'],
      '{"dong_phu_vo_luong_son":{"x":1932,"y":656}}'::jsonb,
      '{"kn_08c_trigger_sat_tran":{"kind":"secret","requiresMinigame":true,"chainedFallbackNarrativeKey":"kyNgo.steps.kn_08c.outcomeNoPredecessor","chainedFallbackSfxIds":["sfx_climax_taiji_chime","uise_common_reward01"],"successSfxIds":["btse_levelup01"],"lowWuXingNarrativeKey":"kyNgo.steps.kn_08c.outcomeLowWuXing","lowWuXingClueKey":"kyNgo.steps.kn_08c.clueWuXing","lowWuXingReward":{"insight":640,"materials":{"thien_son_tuyet_lien":3,"ngu_hanh_tinh_hoa":3}},"lowWuXingSfxIds":["uise_common_reward01"],"minigameFail":{"status":"combat_failed","narrativeKey":"kyNgo.steps.kn_08c.outcomeSatTranFail","sfxIds":["uise_common_cancel01"]}},"kn_08c_step_away":{"kind":"normal","suppressReward":true,"narrativeKey":"kyNgo.steps.kn_08c.outcomeStepAway","sfxIds":["uise_common_cancel01"]}}'::jsonb,
      '{"silver":320,"materials":{"thien_son_tuyet_lien":2,"ngu_hanh_tinh_hoa":2}}'::jsonb,
      '{"silver":640,"insight":800}'::jsonb
    ),
    (
      'kn_09a', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY[]::TEXT[],
      'any', NULL, 40, NULL, NULL,
      ARRAY['town_gia_hung','town_lac_duong'],
      '{"town_gia_hung":{"x":1620,"y":1210},"town_lac_duong":{"x":1420,"y":1220}}'::jsonb,
      '{"kn_09a_share_silver_food":{"kind":"secret","requiredSilver":50,"consumeRequiredSilver":true,"fuYuanDelta":6,"successClueKey":"kyNgo.steps.kn_09a.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["uise_common_reward01"],"silverFail":{"status":"gate_failed","narrativeKey":"kyNgo.steps.kn_09a.outcomeInsufficientSilver","sfxIds":["uise_common_cancel01"]}},"kn_09a_pass_by":{"kind":"leave"}}'::jsonb,
      '{"silver":0,"insight":120}'::jsonb,
      '{"silver":0,"insight":680,"fuYuanDelta":6,"storyFlags":["has_huyen_thiet_lenh"]}'::jsonb
    ),
    (
      'kn_09b', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY['kn_09a'],
      'any', NULL, 40, NULL, NULL,
      ARRAY['town_gia_hung','town_lac_duong'],
      '{"town_gia_hung":{"x":2820,"y":1180},"town_lac_duong":{"x":3180,"y":1220}}'::jsonb,
      '{"kn_09b_drink_laba_porridge":{"kind":"secret","heroClip":"drink_wine","labaMinMaxHp":2200,"labaMinGenGu":45,"labaMinDuResist":35,"labaAllowPoisonImmune":true,"labaPoisonFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_09b.outcomePoisoned","heroClip":"drink_wine","defeatSourceId":"kn_09b_laba_poison","defeatReasonKey":"kyNgo.defeatReasons.labaPoison","combatEffect":{"sourceId":"kn_09b_laba_poison","vfxBurstKind":"ky_ngo_venom_backlash"},"sfxIds":["Drink01","bighurt","collapse"]},"chainedFallbackNarrativeKey":"kyNgo.steps.kn_09b.outcomeSurvivedNoToken","chainedFallbackSfxIds":["Drink01","uise_common_select01"],"successClueKey":"kyNgo.steps.kn_09b.clueUnlocked","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["Drink01","uise_common_reward01"]},"kn_09b_decline_bowl":{"kind":"leave"}}'::jsonb,
      '{"silver":240,"insight":520}'::jsonb,
      '{"silver":320,"insight":960,"storyFlags":["unlocked_dao_hiep_khach"]}'::jsonb
    ),
    (
      'kn_09c', 'kn_09_thai_huyen', false, 'giang_ho_thai_huyen_than_cong', ARRAY[]::TEXT[],
      'any', NULL, 40, NULL, NULL,
      ARRAY['dao_hiep_khach'],
      '{"dao_hiep_khach":{"x":2898,"y":450}}'::jsonb,
      '{"kn_09c_study_poem_meaning":{"kind":"lethal","narrativeKey":"kyNgo.steps.kn_09c.outcomePoemDeviation","defeatSourceId":"kn_09c_poem_qi_deviation","defeatReasonKey":"kyNgo.defeatReasons.qiDeviation","combatEffect":{"sourceId":"kn_09c_poem_qi_deviation","vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["burst","bighurt","collapse"]},"kn_09c_trace_raw_strokes":{"kind":"secret","lethalHighWuXingExclusive":10,"highWuXingFail":{"status":"scripted_defeat","narrativeKey":"kyNgo.steps.kn_09c.outcomeLiterateDeviation","defeatSourceId":"kn_09c_literate_qi_deviation","defeatReasonKey":"kyNgo.defeatReasons.literateQiDeviation","combatEffect":{"sourceId":"kn_09c_literate_qi_deviation","vfxBurstKind":"ky_ngo_sonic_shatter"},"sfxIds":["burst","bighurt","collapse"]},"successClueKey":"kyNgo.steps.kn_09c.clue","successVfxBurstKind":"ky_ngo_qi_channel","successSfxIds":["sfx_climax_taiji_chime","btse_levelup01"]},"kn_09c_leave_wall":{"kind":"leave"}}'::jsonb,
      '{"silver":0,"insight":420}'::jsonb,
      '{"silver":0,"insight":1450,"storyFlags":["ky_ngo_9c_stone_wall_awakened"]}'::jsonb
    ),
    (
      'kn_09d', 'kn_09_thai_huyen', true, 'giang_ho_thai_huyen_than_cong', ARRAY['kn_09c'],
      'any', NULL, 40, NULL, 10,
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

-- RPC 1: Server-Authoritative Async Ky Ngo Roll / Fetch (anti-reroll-fishing, CSPRNG, 18m TTL, realm & storyFlag checks)
CREATE OR REPLACE FUNCTION public.ky_ngo_roll_or_fetch_v1(
  p_current_zone_id TEXT,
  p_available_zone_ids TEXT[],
  p_world_time_of_day_01 DOUBLE PRECISION,
  p_world_day_count INTEGER,
  p_weather TEXT DEFAULT 'clear'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now_ms BIGINT := (extract(epoch FROM now()) * 1000)::BIGINT;
  v_ttl_ms CONSTANT BIGINT := 18 * 60 * 1000;
  v_step_cd_ms CONSTANT BIGINT := 45 * 60 * 1000;
  v_stats RECORD;
  v_state RECORD;
  v_active RECORD;
  v_expired_prev BOOLEAN := false;
  v_tod01 DOUBLE PRECISION;
  v_is_night BOOLEAN;
  v_lunar_day INTEGER;
  v_is_moonlit BOOLEAN;
  v_player_realm_rank INTEGER;
  v_candidates JSONB;
  v_cand_count INTEGER;
  v_picked JSONB;
  v_spawn_zone TEXT;
  v_spawn_pt JSONB;
  v_pos_x DOUBLE PRECISION;
  v_pos_y DOUBLE PRECISION;
  v_new_spawn_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;

  INSERT INTO public.player_ky_ngo_state(user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.player_ky_ngo_state
  WHERE user_id = v_uid
  FOR UPDATE;

  SELECT * INTO v_stats FROM public._ky_ngo_read_authoritative_stats(v_uid);
  v_player_realm_rank := public._ky_ngo_realm_rank(v_stats.realm_id);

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

  IF v_now_ms < v_state.next_roll_eligible_at_ms THEN
    RETURN jsonb_build_object(
      'ok', true,
      'spawnedNow', false,
      'expiredPrevious', v_expired_prev,
      'nextRollEligibleAtMs', v_state.next_roll_eligible_at_ms,
      'activeSpawn', NULL
    );
  END IF;

  -- Align with NIGHT_SHICHEN_IDS (tuat, hoi, ty, suu, dan = 19:00..05:00 solar = 13/24..23/24).
  v_tod01 := COALESCE(p_world_time_of_day_01, 0.25) - floor(COALESCE(p_world_time_of_day_01, 0.25));
  v_is_night := v_tod01 >= (13.0 / 24.0) AND v_tod01 < (23.0 / 24.0);
  v_lunar_day := ((GREATEST(1, COALESCE(p_world_day_count, 1)) - 1) % 30) + 1;
  v_is_moonlit := v_is_night
    AND v_lunar_day BETWEEN 13 AND 17
    AND lower(trim(COALESCE(p_weather, 'clear'))) NOT IN ('rain', 'storm', 'heavy_rain', 'fog', 'mist');

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb)
  INTO v_candidates
  FROM public._ky_ngo_step_catalog() AS c
  WHERE NOT (c.step_id = ANY(v_state.completed_step_ids))
    AND COALESCE((v_state.step_cooldown_until_ms->>c.step_id)::BIGINT, 0) <= v_now_ms
    AND v_stats.fu_yuan >= c.min_fu_yuan
    AND (c.min_realm IS NULL OR v_player_realm_rank >= public._ky_ngo_realm_rank(c.min_realm))
    AND (
      c.time_window = 'any'
      OR (c.time_window = 'night' AND v_is_night)
      OR (c.time_window = 'moonlit_night' AND v_is_moonlit)
    )
    AND NOT EXISTS (
      SELECT 1 FROM unnest(public._ky_ngo_step_required_story_flags(c.step_id)) AS rf
      WHERE COALESCE((v_stats.story_flags->>rf)::BOOLEAN, false) IS NOT TRUE
    )
    AND EXISTS (
      SELECT 1 FROM unnest(c.spawn_zones) AS sz
      WHERE sz = ANY(COALESCE(p_available_zone_ids, ARRAY[]::TEXT[]))
        AND (
          public._ky_ngo_zone_unlock_flag(sz) IS NULL
          OR COALESCE((v_stats.story_flags->>public._ky_ngo_zone_unlock_flag(sz))::BOOLEAN, false) = true
        )
    );

  v_cand_count := jsonb_array_length(v_candidates);
  IF v_cand_count <= 0 THEN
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
  WHERE sz = ANY(COALESCE(p_available_zone_ids, ARRAY[]::TEXT[]))
    AND (
      public._ky_ngo_zone_unlock_flag(sz) IS NULL
      OR COALESCE((v_stats.story_flags->>public._ky_ngo_zone_unlock_flag(sz))::BOOLEAN, false) = true
    )
  ORDER BY (CASE WHEN sz = p_current_zone_id THEN 0 ELSE 1 END)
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
  SET roll_nonce = roll_nonce + 1, updated_at = now()
  WHERE user_id = v_uid;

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

-- RPC 2: Atomic Ky Ngo Attempt Resolution (strict TTL, catalog choice validation, 1-interaction-per-spawn, Wu Xing gate)
CREATE OR REPLACE FUNCTION public.ky_ngo_resolve_attempt_v1(
  p_spawn_id UUID,
  p_choice_id TEXT,
  p_receipt_id TEXT,
  p_minigame_passed BOOLEAN DEFAULT NULL,
  p_combat_won BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now_ms BIGINT := (extract(epoch FROM now()) * 1000)::BIGINT;
  v_step_cd_ms CONSTANT BIGINT := 45 * 60 * 1000;
  v_scoped_receipt TEXT;
  v_receipt JSONB;
  v_state RECORD;
  v_spawn RECORD;
  v_step RECORD;
  v_stats RECORD;
  v_choice JSONB;
  v_choice_kind TEXT;
  v_prev_ready BOOLEAN;
  v_outcome JSONB;
  v_new_status TEXT := 'resolved';
  v_next_completed TEXT[];
  v_next_claimed TEXT[];
  v_awarded_scroll TEXT := NULL;
  v_next_roll_ms BIGINT;
  v_altruistic_delta INTEGER;
  v_secret_reward JSONB;
  v_low_wuxing_reward JSONB;
  v_combat_effect JSONB := NULL;
  v_inner_qi_fail JSONB;
  v_amkhi_fail JSONB;
  v_craft_fail JSONB;
  v_mg_fail JSONB;
  v_cb_fail JSONB;
  v_missing_item_fail JSONB;
  v_wave6g_fail JSONB;
  v_matched_item_id TEXT := NULL;
  v_consumed_materials JSONB := NULL;
  v_consumed_silver INTEGER := NULL;
  v_effective_silver DOUBLE PRECISION := 0.0;
  v_wallet_row RECORD;
  v_candidate_item_id TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'consumedSpawn', false, 'status', 'no_active_spawn', 'reason', 'unauthenticated');
  END IF;
  IF p_receipt_id IS NULL OR char_length(trim(p_receipt_id)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'consumedSpawn', false, 'status', 'no_active_spawn', 'reason', 'missing_receipt_id');
  END IF;

  v_scoped_receipt := v_uid::TEXT || ':' || trim(p_receipt_id);
  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = v_scoped_receipt AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  INSERT INTO public.player_ky_ngo_state(user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.player_ky_ngo_state
  WHERE user_id = v_uid
  FOR UPDATE;

  SELECT * INTO v_spawn
  FROM public.player_ky_ngo_spawns
  WHERE spawn_id = p_spawn_id AND user_id = v_uid AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false,
      'consumedSpawn', false,
      'status', 'no_active_spawn',
      'narrativeKey', 'kyNgo.outcomes.noActiveSpawn',
      'reason', 'spawn_not_active'
    );
  END IF;

  SELECT * INTO v_stats FROM public._ky_ngo_read_authoritative_stats(v_uid);
  v_next_roll_ms := v_now_ms + public._ky_ngo_next_cooldown_ms(v_stats.fu_yuan);
  v_next_completed := v_state.completed_step_ids;
  v_next_claimed := v_state.claimed_manual_scroll_ids;

  -- Enforce 18m TTL strictly before evaluating any choice.
  IF v_now_ms >= v_spawn.expires_at_ms THEN
    v_new_status := 'expired';
    v_outcome := jsonb_build_object(
      'ok', false,
      'consumedSpawn', true,
      'status', 'aborted',
      'stepId', v_spawn.step_id,
      'chainId', v_spawn.chain_id,
      'narrativeKey', 'kyNgo.outcomes.spawnVanished',
      'nextRollEligibleAtMs', v_next_roll_ms,
      'reason', 'spawn_expired'
    );
  ELSE
    SELECT * INTO v_step
    FROM public._ky_ngo_step_catalog()
    WHERE step_id = v_spawn.step_id;

    v_choice := CASE WHEN v_step.step_id IS NOT NULL AND p_choice_id IS NOT NULL
      THEN v_step.valid_choices->p_choice_id
      ELSE NULL
    END;
    v_choice_kind := v_choice->>'kind';
    v_effective_silver := v_stats.silver_balance;
    IF v_choice IS NOT NULL AND (v_choice ? 'requiredSilver') THEN
      SELECT market_silver, wallet_initialized INTO v_wallet_row
      FROM public.player_wallets
      WHERE user_id = v_uid
      FOR UPDATE;
      IF FOUND AND v_wallet_row.wallet_initialized THEN
        v_effective_silver := GREATEST(0.0, COALESCE(v_wallet_row.market_silver, 0)::DOUBLE PRECISION);
      END IF;
    END IF;

    SELECT COALESCE(bool_and(req = ANY(v_state.completed_step_ids)), true)
    INTO v_prev_ready
    FROM unnest(COALESCE(v_step.required_prev_steps, ARRAY[]::TEXT[])) AS req;

    IF v_choice IS NULL OR v_choice_kind IS NULL THEN
      v_outcome := jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'wrong_choice',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', 'kyNgo.outcomes.wrongChoice',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'invalid_choice'
      );
    ELSIF v_choice_kind = 'leave' THEN
      v_new_status := 'aborted';
      v_outcome := jsonb_build_object(
        'ok', true, 'consumedSpawn', true, 'status', 'aborted',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', 'kyNgo.outcomes.abortedQuietly',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'player_left'
      );
    ELSIF v_choice_kind = 'lethal' THEN
      v_new_status := 'scripted_defeat';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'scripted_defeat',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'narrativeKey', 'kyNgo.steps.' || v_spawn.step_id || '.outcomeLethal'),
        'triggerScriptedDefeat', jsonb_build_object(
          'sourceId', COALESCE(v_choice->>'defeatSourceId', 'ky_ngo_' || v_spawn.step_id || '_lethal'),
          'reasonKey', COALESCE(v_choice->>'defeatReasonKey', 'kyNgo.defeatReasons.qiDeviation')
        ),
        'combatEffect', v_choice->'combatEffect',
        'sfxIds', v_choice->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'scripted_defeat'
      ));
    ELSIF v_choice_kind = 'altruistic' THEN
      v_altruistic_delta := GREATEST(0, LEAST(100 - floor(v_stats.fu_yuan)::INTEGER, COALESCE((v_choice->>'fuYuanDelta')::INTEGER, 2)));
      v_outcome := jsonb_build_object(
        'ok', true, 'consumedSpawn', true, 'status', 'altruistic_success',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', 'kyNgo.steps.' || v_spawn.step_id || '.outcomeAltruistic',
        'reward', v_step.normal_reward || jsonb_build_object('fuYuanDelta', v_altruistic_delta),
        'nextRollEligibleAtMs', v_next_roll_ms
      );
    ELSIF v_choice_kind = 'normal' THEN
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', true, 'consumedSpawn', true, 'status', 'normal_fallback',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'narrativeKey', 'kyNgo.steps.' || v_spawn.step_id || '.outcomeNormal'),
        'clueKey', CASE WHEN COALESCE((v_choice->>'suppressReward')::BOOLEAN, false) THEN NULL ELSE 'kyNgo.steps.' || v_spawn.step_id || '.clue' END,
        'reward', CASE WHEN COALESCE((v_choice->>'suppressReward')::BOOLEAN, false) THEN NULL ELSE v_step.normal_reward END,
        'sfxIds', v_choice->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms
      ));
    ELSIF v_choice_kind = 'wrong' THEN
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'wrong_choice',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'narrativeKey', 'kyNgo.outcomes.wrongChoice'),
        'sfxIds', v_choice->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'wrong_choice'
      ));
    ELSIF p_minigame_passed IS FALSE THEN
      v_mg_fail := v_choice->'minigameFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_mg_fail->>'status', 'minigame_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_mg_fail->>'narrativeKey', 'kyNgo.outcomes.minigameFailed'),
        'triggerHeroClip', v_mg_fail->>'heroClip',
        'combatEffect', v_mg_fail->'combatEffect',
        'sfxIds', v_mg_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'minigame_failed'
      ));
    ELSIF p_combat_won IS FALSE THEN
      v_cb_fail := v_choice->'combatFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_cb_fail->>'status', 'combat_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_cb_fail->>'narrativeKey', 'kyNgo.outcomes.combatFailed'),
        'sfxIds', v_cb_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'combat_failed'
      ));
    ELSIF (v_choice ? 'labaMinMaxHp')
      AND NOT (
        v_stats.est_max_hp >= COALESCE((v_choice->>'labaMinMaxHp')::DOUBLE PRECISION, 2200)
        AND (
          v_stats.gen_gu >= COALESCE((v_choice->>'labaMinGenGu')::DOUBLE PRECISION, 45)
          OR v_stats.est_du_resist >= COALESCE((v_choice->>'labaMinDuResist')::DOUBLE PRECISION, 35)
          OR (COALESCE((v_choice->>'labaAllowPoisonImmune')::BOOLEAN, true) AND v_stats.is_poison_immune)
        )
      )
    THEN
      v_wave6g_fail := v_choice->'labaPoisonFail';
      v_new_status := 'scripted_defeat';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_wave6g_fail->>'status', 'scripted_defeat'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_wave6g_fail->>'narrativeKey', 'kyNgo.steps.kn_09b.outcomePoisoned'),
        'triggerHeroClip', v_wave6g_fail->>'heroClip',
        'triggerScriptedDefeat', jsonb_build_object(
          'sourceId', COALESCE(v_wave6g_fail->>'defeatSourceId', 'kn_09b_laba_poison'),
          'reasonKey', COALESCE(v_wave6g_fail->>'defeatReasonKey', 'kyNgo.defeatReasons.labaPoison')
        ),
        'combatEffect', v_wave6g_fail->'combatEffect',
        'sfxIds', v_wave6g_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'laba_porridge_poison_lethal'
      ));
    ELSIF (v_choice ? 'lethalHighWuXingExclusive')
      AND (
        NOT v_stats.has_wu_xing
        OR v_stats.wu_xing >= COALESCE((v_choice->>'lethalHighWuXingExclusive')::DOUBLE PRECISION, 10)
      )
    THEN
      v_wave6g_fail := v_choice->'highWuXingFail';
      v_new_status := 'scripted_defeat';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_wave6g_fail->>'status', 'scripted_defeat'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_wave6g_fail->>'narrativeKey', 'kyNgo.steps.kn_09c.outcomeLiterateDeviation'),
        'triggerScriptedDefeat', jsonb_build_object(
          'sourceId', COALESCE(v_wave6g_fail->>'defeatSourceId', 'kn_09c_literate_qi_deviation'),
          'reasonKey', COALESCE(v_wave6g_fail->>'defeatReasonKey', 'kyNgo.defeatReasons.literateQiDeviation')
        ),
        'combatEffect', v_wave6g_fail->'combatEffect',
        'sfxIds', v_wave6g_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'wu_xing_literate_qi_deviation'
      ));
    ELSIF NOT v_prev_ready THEN
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', true, 'consumedSpawn', true, 'status', 'normal_fallback',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'chainedFallbackNarrativeKey', 'kyNgo.outcomes.chainedFallback'),
        'clueKey', 'kyNgo.steps.' || v_spawn.step_id || '.clue',
        'reward', v_step.normal_reward,
        'triggerHeroClip', CASE WHEN COALESCE((v_choice->>'requiresMinigame')::BOOLEAN, false) OR (v_choice ? 'requiredMaterials') THEN NULL ELSE v_choice->>'heroClip' END,
        'sfxIds', v_choice->'chainedFallbackSfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'prerequisite_chain_incomplete'
      ));
    ELSIF COALESCE((v_choice->>'requiresCombat')::BOOLEAN, false) AND p_combat_won IS NOT TRUE THEN
      v_cb_fail := v_choice->'combatFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_cb_fail->>'status', 'combat_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_cb_fail->>'narrativeKey', 'kyNgo.outcomes.combatFailed'),
        'sfxIds', v_cb_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'combat_failed'
      ));
    ELSIF (v_choice ? 'requiredSilver')
      AND v_effective_silver < COALESCE((v_choice->>'requiredSilver')::DOUBLE PRECISION, 0)
    THEN
      v_wave6g_fail := v_choice->'silverFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_wave6g_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_wave6g_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'sfxIds', v_wave6g_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'insufficient_silver'
      ));
    ELSIF COALESCE((v_choice->>'requiresMinigame')::BOOLEAN, false) AND p_minigame_passed IS NOT TRUE THEN
      v_mg_fail := v_choice->'minigameFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_mg_fail->>'status', 'minigame_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_mg_fail->>'narrativeKey', 'kyNgo.outcomes.minigameFailed'),
        'triggerHeroClip', v_mg_fail->>'heroClip',
        'combatEffect', v_mg_fail->'combatEffect',
        'sfxIds', v_mg_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'minigame_failed'
      ));
    ELSIF (v_choice ? 'requiredAnyItemIds') AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(v_choice->'requiredAnyItemIds') AS item_id
      WHERE COALESCE(NULLIF(v_stats.materials->>item_id, '')::DOUBLE PRECISION, 0) >= 1
    ) THEN
      v_missing_item_fail := v_choice->'missingItemFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_missing_item_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_missing_item_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'sfxIds', v_missing_item_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'missing_required_item'
      ));
    ELSIF (v_choice ? 'requiredMaterials') AND EXISTS (
      SELECT 1 FROM jsonb_each_text(v_choice->'requiredMaterials') AS req(mat_id, qty_txt)
      WHERE COALESCE(NULLIF(v_stats.materials->>req.mat_id, '')::DOUBLE PRECISION, 0)
        < COALESCE(NULLIF(req.qty_txt, '')::DOUBLE PRECISION, 0)
    ) THEN
      v_craft_fail := COALESCE(v_choice->'craftFail', v_choice->'missingItemFail');
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_craft_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_craft_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'clueKey', v_craft_fail->>'clueKey',
        'reward', v_craft_fail->'reward',
        'sfxIds', v_craft_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'missing_required_materials'
      ));
    ELSIF (v_choice ? 'minCongTuong')
      AND v_stats.cong_tuong_score < COALESCE((v_choice->>'minCongTuong')::DOUBLE PRECISION, 0)
    THEN
      v_craft_fail := v_choice->'craftFail';
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_craft_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_craft_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'clueKey', v_craft_fail->>'clueKey',
        'reward', v_craft_fail->'reward',
        'sfxIds', v_craft_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'insufficient_six_art'
      ));
    ELSIF (v_choice ? 'minNeiLi' OR v_choice ? 'minMaxMp')
      AND NOT (
        (v_choice ? 'minNeiLi' AND v_stats.nei_li >= (v_choice->>'minNeiLi')::DOUBLE PRECISION)
        OR (v_choice ? 'minMaxMp' AND v_stats.est_max_mp >= (v_choice->>'minMaxMp')::DOUBLE PRECISION)
      )
    THEN
      v_inner_qi_fail := v_choice->'innerQiFail';
      IF COALESCE(v_inner_qi_fail->>'status', 'gate_failed') = 'scripted_defeat' THEN
        v_new_status := 'scripted_defeat';
      END IF;
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_inner_qi_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_inner_qi_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'triggerScriptedDefeat', CASE WHEN v_inner_qi_fail ? 'defeatSourceId' THEN jsonb_build_object(
          'sourceId', v_inner_qi_fail->>'defeatSourceId',
          'reasonKey', COALESCE(v_inner_qi_fail->>'defeatReasonKey', 'world.kyNgo.defeat.kn01VenomBacklash')
        ) ELSE NULL END,
        'combatEffect', v_inner_qi_fail->'combatEffect',
        'sfxIds', v_inner_qi_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'insufficient_inner_qi'
      ));
    ELSIF (v_choice ? 'minAmkhi')
      AND v_stats.amkhi_mastery < COALESCE((v_choice->>'minAmkhi')::DOUBLE PRECISION, 0)
    THEN
      v_amkhi_fail := COALESCE(v_choice->'amkhiFail', v_choice->'craftFail');
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true,
        'status', COALESCE(v_amkhi_fail->>'status', 'gate_failed'),
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_amkhi_fail->>'narrativeKey', 'kyNgo.outcomes.gateFailed'),
        'clueKey', v_amkhi_fail->>'clueKey',
        'reward', v_amkhi_fail->'reward',
        'triggerHeroClip', v_amkhi_fail->>'heroClip',
        'combatEffect', v_amkhi_fail->'combatEffect',
        'sfxIds', v_amkhi_fail->'sfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'insufficient_weapon_mastery'
      ));
    ELSIF v_step.min_wu_xing IS NOT NULL AND v_stats.wu_xing < v_step.min_wu_xing THEN
      IF (v_choice ? 'drainCurrentMpFraction') OR (v_choice ? 'successVfxBurstKind') THEN
        v_combat_effect := jsonb_strip_nulls(jsonb_build_object(
          'sourceId', v_spawn.step_id || '_' || p_choice_id,
          'drainCurrentMpFraction', v_choice->'drainCurrentMpFraction',
          'vfxBurstKind', v_choice->>'successVfxBurstKind'
        ));
      END IF;
      IF COALESCE((v_choice->>'consumeRequiredMaterials')::BOOLEAN, false) AND (v_choice ? 'requiredMaterials') THEN
        v_consumed_materials := v_choice->'requiredMaterials';
      END IF;
      v_low_wuxing_reward := COALESCE(v_choice->'lowWuXingReward', v_step.normal_reward);
      IF (v_choice ? 'fuYuanDelta') THEN
        v_altruistic_delta := GREATEST(0, LEAST(100 - floor(v_stats.fu_yuan)::INTEGER, COALESCE((v_choice->>'fuYuanDelta')::INTEGER, 0)));
        v_low_wuxing_reward := v_low_wuxing_reward || jsonb_build_object('fuYuanDelta', v_altruistic_delta);
      END IF;
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'gate_failed',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'lowWuXingNarrativeKey', 'kyNgo.outcomes.gateFailed'),
        'clueKey', COALESCE(v_choice->>'lowWuXingClueKey', 'kyNgo.steps.' || v_spawn.step_id || '.clue'),
        'reward', v_low_wuxing_reward,
        'consumedMaterials', v_consumed_materials,
        'triggerHeroClip', v_choice->>'heroClip',
        'combatEffect', v_combat_effect,
        'sfxIds', v_choice->'lowWuXingSfxIds',
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'wu_xing_below_min'
      ));
    ELSIF v_step.max_wu_xing_exclusive IS NOT NULL
      AND (NOT v_stats.has_wu_xing OR v_stats.wu_xing >= v_step.max_wu_xing_exclusive)
    THEN
      v_low_wuxing_reward := COALESCE(v_choice->'lowWuXingReward', v_step.normal_reward);
      v_outcome := jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'gate_failed',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', 'kyNgo.outcomes.thaiHuyenTooClever',
        'clueKey', 'kyNgo.steps.' || v_spawn.step_id || '.clue',
        'reward', v_low_wuxing_reward,
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'wu_xing_too_high_for_thai_huyen'
      );
    ELSIF v_stats.fu_yuan < v_step.min_fu_yuan THEN
      v_low_wuxing_reward := COALESCE(v_choice->'lowWuXingReward', v_step.normal_reward);
      v_outcome := jsonb_build_object(
        'ok', false, 'consumedSpawn', true, 'status', 'gate_failed',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'narrativeKey', COALESCE(v_choice->>'lowWuXingNarrativeKey', 'kyNgo.outcomes.gateFailed'),
        'clueKey', 'kyNgo.steps.' || v_spawn.step_id || '.clue',
        'reward', v_low_wuxing_reward,
        'nextRollEligibleAtMs', v_next_roll_ms,
        'reason', 'fu_yuan_below_min'
      );
    ELSE
      IF (v_choice ? 'drainCurrentMpFraction') OR (v_choice ? 'successVfxBurstKind') THEN
        v_combat_effect := jsonb_strip_nulls(jsonb_build_object(
          'sourceId', v_spawn.step_id || '_' || p_choice_id,
          'drainCurrentMpFraction', v_choice->'drainCurrentMpFraction',
          'vfxBurstKind', v_choice->>'successVfxBurstKind'
        ));
      END IF;
      IF NOT (v_spawn.step_id = ANY(v_next_completed)) THEN
        v_next_completed := array_append(v_next_completed, v_spawn.step_id);
      END IF;
      IF v_step.is_final_step AND NOT (v_step.reward_scroll_id = ANY(v_next_claimed)) THEN
        v_awarded_scroll := v_step.reward_scroll_id;
        v_next_claimed := array_append(v_next_claimed, v_awarded_scroll);
      END IF;
      v_secret_reward := CASE WHEN v_awarded_scroll IS NOT NULL
        THEN v_step.secret_reward || jsonb_build_object('scrollId', v_awarded_scroll)
        ELSE v_step.secret_reward
      END;
      IF (v_choice ? 'fuYuanDelta') THEN
        v_altruistic_delta := GREATEST(0, LEAST(100 - floor(v_stats.fu_yuan)::INTEGER, COALESCE((v_choice->>'fuYuanDelta')::INTEGER, 0)));
        v_secret_reward := v_secret_reward || jsonb_build_object('fuYuanDelta', v_altruistic_delta);
      END IF;
      IF (v_choice ? 'requiredAnyItemIds') AND COALESCE((v_choice->>'consumeRequiredItem')::BOOLEAN, false) THEN
        FOR v_candidate_item_id IN SELECT jsonb_array_elements_text(v_choice->'requiredAnyItemIds') LOOP
          IF COALESCE(NULLIF(v_stats.materials->>v_candidate_item_id, '')::DOUBLE PRECISION, 0) >= 1 THEN
            v_matched_item_id := v_candidate_item_id;
            EXIT;
          END IF;
        END LOOP;
      END IF;
      IF COALESCE((v_choice->>'consumeRequiredMaterials')::BOOLEAN, false) AND (v_choice ? 'requiredMaterials') THEN
        v_consumed_materials := v_choice->'requiredMaterials';
      END IF;
      IF COALESCE((v_choice->>'consumeRequiredSilver')::BOOLEAN, false) AND (v_choice ? 'requiredSilver') THEN
        v_consumed_silver := GREATEST(0, COALESCE((v_choice->>'requiredSilver')::INTEGER, 0));
        IF v_consumed_silver > 0 THEN
          UPDATE public.player_wallets
          SET market_silver = market_silver - v_consumed_silver,
              updated_at = now()
          WHERE user_id = v_uid
            AND wallet_initialized = true
            AND market_silver >= v_consumed_silver;
        END IF;
      END IF;
      v_outcome := jsonb_strip_nulls(jsonb_build_object(
        'ok', true, 'consumedSpawn', true, 'status', 'secret_success',
        'stepId', v_spawn.step_id, 'chainId', v_spawn.chain_id,
        'completedStepId', v_spawn.step_id,
        'narrativeKey', 'kyNgo.steps.' || v_spawn.step_id || '.outcomeSecret',
        'clueKey', v_choice->>'successClueKey',
        'awardedScrollId', v_awarded_scroll,
        'reward', v_secret_reward,
        'consumedItemId', v_matched_item_id,
        'consumedMaterials', v_consumed_materials,
        'consumedSilver', v_consumed_silver,
        'combatEffect', v_combat_effect,
        'sfxIds', v_choice->'successSfxIds',
        'triggerHeroClip', v_choice->>'heroClip',
        'nextRollEligibleAtMs', v_next_roll_ms
      ));
    END IF;
  END IF;

  -- Strictly consume the active spawn and apply per-step cooldown + randomized next roll window.
  UPDATE public.player_ky_ngo_spawns
  SET status = v_new_status,
      resolved_at_ms = v_now_ms,
      resolution_status = v_outcome->>'status',
      resolution_payload = v_outcome
  WHERE spawn_id = v_spawn.spawn_id;

  UPDATE public.player_ky_ngo_state
  SET completed_step_ids = v_next_completed,
      claimed_manual_scroll_ids = v_next_claimed,
      step_cooldown_until_ms = jsonb_set(
        step_cooldown_until_ms,
        ARRAY[v_spawn.step_id],
        to_jsonb(v_now_ms + v_step_cd_ms),
        true
      ),
      attempt_counts = jsonb_set(
        attempt_counts,
        ARRAY[v_spawn.step_id],
        to_jsonb(COALESCE((attempt_counts->>v_spawn.step_id)::INTEGER, 0) + 1),
        true
      ),
      next_roll_eligible_at_ms = v_next_roll_ms,
      roll_nonce = roll_nonce + 1,
      updated_at = now()
  WHERE user_id = v_uid;

  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (v_scoped_receipt, v_uid, 'ky_ngo_resolve_v1', v_outcome);

  RETURN v_outcome;
END;
$$;

-- RPC 3: Atomic Ky Ngo Spawn Consumption on Modal Dismiss / Combat Flee / Abort
CREATE OR REPLACE FUNCTION public.ky_ngo_consume_on_abort_v1(
  p_spawn_id UUID,
  p_reason TEXT,
  p_receipt_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_now_ms BIGINT := (extract(epoch FROM now()) * 1000)::BIGINT;
  v_step_cd_ms CONSTANT BIGINT := 45 * 60 * 1000;
  v_scoped_receipt TEXT;
  v_receipt JSONB;
  v_state RECORD;
  v_spawn RECORD;
  v_stats RECORD;
  v_next_roll_ms BIGINT;
  v_outcome JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'consumedSpawn', false, 'status', 'no_active_spawn', 'reason', 'unauthenticated');
  END IF;
  IF p_receipt_id IS NULL OR char_length(trim(p_receipt_id)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'consumedSpawn', false, 'status', 'no_active_spawn', 'reason', 'missing_receipt_id');
  END IF;

  v_scoped_receipt := v_uid::TEXT || ':' || trim(p_receipt_id);
  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = v_scoped_receipt AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  -- Acquire player_ky_ngo_state lock BEFORE player_ky_ngo_spawns (consistent lock order, zero deadlock).
  INSERT INTO public.player_ky_ngo_state(user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_state
  FROM public.player_ky_ngo_state
  WHERE user_id = v_uid
  FOR UPDATE;

  SELECT * INTO v_spawn
  FROM public.player_ky_ngo_spawns
  WHERE spawn_id = p_spawn_id AND user_id = v_uid AND status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', false, 'consumedSpawn', false, 'status', 'no_active_spawn',
      'narrativeKey', 'kyNgo.outcomes.noActiveSpawn', 'reason', 'spawn_not_active'
    );
  END IF;

  SELECT * INTO v_stats FROM public._ky_ngo_read_authoritative_stats(v_uid);
  v_next_roll_ms := v_now_ms + public._ky_ngo_next_cooldown_ms(v_stats.fu_yuan);

  v_outcome := jsonb_build_object(
    'ok', true,
    'consumedSpawn', true,
    'status', 'aborted',
    'stepId', v_spawn.step_id,
    'chainId', v_spawn.chain_id,
    'narrativeKey', 'kyNgo.outcomes.abortedQuietly',
    'nextRollEligibleAtMs', v_next_roll_ms,
    'reason', COALESCE(NULLIF(trim(p_reason), ''), 'modal_dismissed')
  );

  UPDATE public.player_ky_ngo_spawns
  SET status = 'aborted',
      resolved_at_ms = v_now_ms,
      resolution_status = 'aborted',
      resolution_payload = v_outcome
  WHERE spawn_id = v_spawn.spawn_id;

  UPDATE public.player_ky_ngo_state
  SET step_cooldown_until_ms = jsonb_set(
        step_cooldown_until_ms,
        ARRAY[v_spawn.step_id],
        to_jsonb(v_now_ms + v_step_cd_ms),
        true
      ),
      attempt_counts = jsonb_set(
        attempt_counts,
        ARRAY[v_spawn.step_id],
        to_jsonb(COALESCE((attempt_counts->>v_spawn.step_id)::INTEGER, 0) + 1),
        true
      ),
      next_roll_eligible_at_ms = v_next_roll_ms,
      roll_nonce = roll_nonce + 1,
      updated_at = now()
  WHERE user_id = v_uid;

  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (v_scoped_receipt, v_uid, 'ky_ngo_abort_v1', v_outcome);

  RETURN v_outcome;
END;
$$;

-- Hardening: Lock down execute privileges on all new functions strictly to authenticated RPC callers.
REVOKE ALL ON FUNCTION public.load_character_save_v3() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public._ky_ngo_realm_rank(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_realm_base_hp(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_realm_base_mp(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_zone_unlock_flag(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_step_required_story_flags(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_read_authoritative_stats(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_csprng_int(INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_next_cooldown_ms(DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._ky_ngo_step_catalog() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ky_ngo_resolve_attempt_v1(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ky_ngo_consume_on_abort_v1(UUID, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.load_character_save_v3() TO authenticated;
GRANT EXECUTE ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ky_ngo_resolve_attempt_v1(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ky_ngo_consume_on_abort_v1(UUID, TEXT, TEXT) TO authenticated;
