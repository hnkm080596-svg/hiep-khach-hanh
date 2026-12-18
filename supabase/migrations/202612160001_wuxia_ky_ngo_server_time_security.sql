-- =============================================================================
-- Wuxia Server-Authoritative Ky Ngo Clock, Weather & Zone Unlock Security (Wave 1)
-- Hardens public.ky_ngo_roll_or_fetch_v1 against client time/weather/zone spoofing
-- and filters Wave-2 locked sect zones on the database boundary.
-- =============================================================================

-- Authoritative zone weather derivation matching ws3dLivingWorldTypes.ts & ws3dProtoCatalog.ts.
-- Season index matches AUTO_SEASON_DURATION_SEC (1440s/day): 0=spring, 1=summer, 2=autumn, 3=winter.
CREATE OR REPLACE FUNCTION public._ky_ngo_server_zone_weather(
  p_zone_id TEXT,
  p_season_idx INTEGER
)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN p_zone_id = 'dong_phu_vo_luong_son' THEN 'clear'
    ELSE CASE (COALESCE(p_season_idx, 1) % 4)
      WHEN 0 THEN 'cherry-blossoms'
      WHEN 2 THEN 'falling-leaves'
      WHEN 3 THEN 'snow'
      ELSE CASE p_zone_id
        WHEN 'road_hiem_dia_tay_nam' THEN 'rain'
        WHEN 'foot_vo_dang' THEN 'mist'
        WHEN 'sect_vo_dang' THEN 'mist'
        WHEN 'town_hac_thuy' THEN 'mist'
        WHEN 'vo_luong_son' THEN 'mist'
        WHEN 'dao_hiep_khach' THEN 'mist'
        WHEN 'road_so_cap_giang_nam' THEN 'falling-leaves'
        WHEN 'sect_tung_son_thieu_lam' THEN 'falling-leaves'
        WHEN 'sect_dao_hoa_dao' THEN 'cherry-blossoms'
        WHEN 'sect_ngu_doc' THEN 'spores'
        ELSE 'clear'
      END
    END
  END;
$$;

-- Hardened RPC 1: Derives UTC game time, lunar day, season/weather, and unlockedZoneIds strictly
-- from server wall clock + character_saves_v3. Client-supplied time/weather/available_zone_ids are ignored.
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
  v_step_cd_ms CONSTANT BIGINT := 45 * 60 * 1000;
  v_day_dur_sec CONSTANT DOUBLE PRECISION := 1440.0;
  v_locked_wave2_zones CONSTANT TEXT[] := ARRAY['sect_cai_bang', 'sect_dao_hoa_dao', 'sect_ngu_doc'];
  v_stats RECORD;
  v_state RECORD;
  v_active RECORD;
  v_save_payload JSONB;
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
  -- Deprecated spoofable client parameters (p_available_zone_ids, p_world_time_of_day_01,
  -- p_world_day_count, p_weather) are intentionally ignored.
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

  -- Authoritative unlockedZoneIds + currentZoneId read strictly from character_saves_v3.
  SELECT payload INTO v_save_payload
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

  v_saved_zone_id := COALESCE(
    NULLIF(v_save_payload->'slices'->'world'->>'currentZoneId', ''),
    NULLIF(v_save_payload->'world'->>'currentZoneId', ''),
    'zone_starter_courtyard'
  );

  SELECT COALESCE(array_agg(DISTINCT z), ARRAY['zone_starter_courtyard', 'tieu_vien_gia_vien']::TEXT[])
  INTO v_unlocked_zones
  FROM jsonb_array_elements_text(
    COALESCE(
      v_save_payload->'slices'->'world'->'unlockedZoneIds',
      v_save_payload->'world'->'unlockedZoneIds',
      '["zone_starter_courtyard","tieu_vien_gia_vien"]'::jsonb
    )
  ) AS z
  WHERE z IS NOT NULL AND length(trim(z)) > 0;

  IF COALESCE(array_length(v_unlocked_zones, 1), 0) = 0 THEN
    v_unlocked_zones := ARRAY['zone_starter_courtyard', 'tieu_vien_gia_vien']::TEXT[];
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
    v_auth_zones := ARRAY['zone_starter_courtyard', 'tieu_vien_gia_vien']::TEXT[];
  END IF;

  IF p_current_zone_id IS NOT NULL AND p_current_zone_id = ANY(v_auth_zones) THEN
    v_effective_current_zone_id := p_current_zone_id;
  ELSE
    v_effective_current_zone_id := v_auth_zones[1];
  END IF;

  -- Authoritative UTC server game clock (WORLD_DAY_DURATION_SEC = 1440s).
  -- Align with NIGHT_SHICHEN_IDS (tuat, hoi, ty, suu, dan = 19:00..05:00 solar = 13/24..23/24).
  v_tod01 := (v_now_sec / v_day_dur_sec) - floor(v_now_sec / v_day_dur_sec);
  v_server_day_count := GREATEST(1, floor(v_now_sec / v_day_dur_sec)::INTEGER + 1);
  v_season_idx := ((v_server_day_count - 1) % 4);
  v_is_night := v_tod01 >= (13.0 / 24.0) AND v_tod01 < (23.0 / 24.0);
  v_lunar_day := ((v_server_day_count - 1) % 30) + 1;
  v_is_moonlit_date := v_is_night AND v_lunar_day BETWEEN 13 AND 17;

  SELECT COALESCE(jsonb_agg(row_to_json(c)), '[]'::jsonb)
  INTO v_candidates
  FROM public._ky_ngo_step_catalog() AS c
  WHERE NOT (c.step_id = ANY(v_state.completed_step_ids))
    AND COALESCE((v_state.step_cooldown_until_ms->>c.step_id)::BIGINT, 0) <= v_now_ms
    AND v_stats.fu_yuan >= c.min_fu_yuan
    AND (c.min_realm IS NULL OR v_player_realm_rank >= public._ky_ngo_realm_rank(c.min_realm))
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

REVOKE ALL ON FUNCTION public._ky_ngo_server_zone_weather(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) TO authenticated;
