-- Additive migration: Ky Ngo >= 2h cooldowns, initial 2h..2.5h grace, 20% CSPRNG trigger with 20..30m miss backoff,
-- and clean empty-save fallback removal (tieu_vien_gia_vien only, never zone_starter_courtyard).
-- Preserves 202612160001 server-authoritative clock/weather/zones and 202612170001 _ky_ngo_zone_unlock_flag.

CREATE OR REPLACE FUNCTION public._ky_ngo_next_cooldown_ms(p_fu_yuan DOUBLE PRECISION)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_min_ms CONSTANT BIGINT := 7200000;
  v_max_ms CONSTANT BIGINT := 14400000;
  v_safe_fy DOUBLE PRECISION := GREATEST(0, LEAST(100, COALESCE(p_fu_yuan, 0)));
  v_bonus_ms BIGINT := floor((v_safe_fy / 100.0) * 60 * 60 * 1000)::BIGINT;
  v_eff_max BIGINT := GREATEST(v_min_ms, v_max_ms - v_bonus_ms);
  v_span INTEGER := GREATEST(1, (v_eff_max - v_min_ms)::INTEGER);
BEGIN
  RETURN v_min_ms + public._ky_ngo_csprng_int(v_span)::BIGINT;
END;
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

  -- Authoritative unlockedZoneIds + currentZoneId read strictly from character_saves_v3.
  SELECT payload INTO v_save_payload
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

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

  -- ~20% CSPRNG trigger roll; misses back off 20..30 min and advance roll_nonce.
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
  v_step_cd_ms CONSTANT BIGINT := 14400000;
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
  v_step_cd_ms CONSTANT BIGINT := 14400000;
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

REVOKE ALL ON FUNCTION public._ky_ngo_next_cooldown_ms(DOUBLE PRECISION) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ky_ngo_resolve_attempt_v1(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ky_ngo_consume_on_abort_v1(UUID, TEXT, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ky_ngo_resolve_attempt_v1(UUID, TEXT, TEXT, BOOLEAN, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ky_ngo_consume_on_abort_v1(UUID, TEXT, TEXT) TO authenticated;
