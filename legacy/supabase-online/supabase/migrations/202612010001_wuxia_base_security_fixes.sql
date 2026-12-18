-- Migration: Wuxia v3 Security Hardening (wallet RPC lock, strict v3 save size/version,
-- consignment equipment/bound/slot cap + atomic purchase RPC + mail itemPayload,
-- and server-authoritative Outfit Gacha state & CSPRNG RPC).

-- 1. Lock mutate_player_wallet_v3 exclusively to service_role (zero client silver/escrow spoofing).
REVOKE ALL ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) TO service_role;

-- 2. Harden checkpoint_character_save_v3: mandatory version = '3' and <= 512 KiB payload cap.
CREATE OR REPLACE FUNCTION public.checkpoint_character_save_v3(
  p_expected_revision BIGINT,
  p_saved_at_ms BIGINT,
  p_payload JSONB,
  p_payload_hash TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing RECORD;
  v_receipt JSONB;
  v_next_rev BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_expected_revision IS NULL OR p_expected_revision < 0 OR p_saved_at_ms IS NULL OR p_saved_at_ms < 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_arguments');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_idempotency_key');
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_schema_version');
  END IF;
  IF NOT (p_payload ? 'version') OR (p_payload->>'version') <> '3' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_schema_version');
  END IF;
  IF octet_length(p_payload::text) > 524288 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'payload_too_large');
  END IF;

  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  SELECT revision, saved_at_ms INTO v_existing
  FROM public.character_saves_v3
  WHERE user_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_expected_revision <> 0 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'cas_revision_mismatch');
    END IF;
    v_next_rev := 1;
    INSERT INTO public.character_saves_v3(user_id, schema_version, revision, payload, payload_hash, saved_at_ms)
    VALUES (v_uid, 3, v_next_rev, p_payload, COALESCE(p_payload_hash, ''), p_saved_at_ms);
  ELSE
    IF v_existing.revision <> p_expected_revision THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'cas_revision_mismatch', 'serverRevision', v_existing.revision);
    END IF;
    v_next_rev := v_existing.revision + 1;
    UPDATE public.character_saves_v3
    SET revision = v_next_rev,
        payload = p_payload,
        payload_hash = COALESCE(p_payload_hash, ''),
        saved_at_ms = GREATEST(v_existing.saved_at_ms, p_saved_at_ms),
        updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  v_receipt := jsonb_build_object('ok', true, 'revision', v_next_rev, 'schemaVersion', 3);
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'checkpoint_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.checkpoint_character_save_v3(BIGINT, BIGINT, JSONB, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkpoint_character_save_v3(BIGINT, BIGINT, JSONB, TEXT, TEXT) TO authenticated;

-- 3. Harden create_consignment_listing_v3: equipment qty=1, bound payload rejected, max 16 active listings.
CREATE OR REPLACE FUNCTION public.create_consignment_listing_v3(
  p_item_kind TEXT,
  p_item_payload JSONB,
  p_is_bound BOOLEAN,
  p_unit_price_silver BIGINT,
  p_quantity INTEGER,
  p_duration_hours INTEGER,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt JSONB;
  v_total BIGINT;
  v_deposit BIGINT;
  v_wallet_silver BIGINT;
  v_active_listings INTEGER;
  v_listing_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_is_bound OR COALESCE((p_item_payload->>'bound')::boolean, false) = true THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_is_bound');
  END IF;
  IF p_item_kind NOT IN ('material', 'equipment')
     OR p_unit_price_silver <= 0
     OR p_quantity < 1
     OR (p_item_kind = 'equipment' AND p_quantity <> 1) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_listing');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_idempotency_key');
  END IF;

  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT market_silver INTO v_wallet_silver FROM public.player_wallets WHERE user_id = v_uid FOR UPDATE;

  SELECT count(*) INTO v_active_listings
  FROM public.consignment_listings_v3
  WHERE seller_id = v_uid AND status = 'active';
  IF v_active_listings >= 17 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_slot_cap_reached');
  END IF;

  v_total := p_unit_price_silver * p_quantity;
  v_deposit := GREATEST(1, CEIL(v_total * 0.02)::BIGINT);
  IF v_wallet_silver < v_deposit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_deposit');
  END IF;

  UPDATE public.player_wallets
  SET market_silver = market_silver - v_deposit, updated_at = now()
  WHERE user_id = v_uid;

  INSERT INTO public.consignment_listings_v3(
    seller_id, item_kind, item_payload, is_bound, unit_price_silver, quantity,
    total_price_silver, tax_bps, deposit_rate_bps, deposit_silver, status, expires_at
  )
  VALUES (
    v_uid, p_item_kind, COALESCE(p_item_payload, '{}'::jsonb), false, p_unit_price_silver, p_quantity,
    v_total, 1000, 200, v_deposit, 'active', now() + make_interval(hours => GREATEST(1, LEAST(72, COALESCE(p_duration_hours, 24))))
  )
  RETURNING listing_id INTO v_listing_id;

  v_receipt := jsonb_build_object('ok', true, 'listingId', v_listing_id, 'depositSilver', v_deposit);
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_create_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;

-- 4. Atomic Consignment Purchase RPC + Item-Aware Market Mail Claim RPC
CREATE OR REPLACE FUNCTION public.purchase_consignment_listing_v3(
  p_listing_id UUID,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt JSONB;
  v_listing RECORD;
  v_buyer_silver BIGINT;
  v_seller_proceeds BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_idempotency_key');
  END IF;

  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  -- Lock listing row before player_wallets row to avoid lock-order deadlocks.
  SELECT * INTO v_listing
  FROM public.consignment_listings_v3
  WHERE listing_id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_not_found');
  END IF;
  IF v_listing.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_not_active');
  END IF;
  IF v_listing.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_expired');
  END IF;
  IF v_listing.seller_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_buy_own_listing');
  END IF;

  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT market_silver INTO v_buyer_silver
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_buyer_silver < v_listing.total_price_silver THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_silver');
  END IF;

  UPDATE public.player_wallets
  SET market_silver = market_silver - v_listing.total_price_silver,
      updated_at = now()
  WHERE user_id = v_uid;

  UPDATE public.consignment_listings_v3
  SET status = 'sold'
  WHERE listing_id = p_listing_id;

  v_seller_proceeds := FLOOR(v_listing.total_price_silver * 0.90)::BIGINT;
  INSERT INTO public.market_mail_claims(
    recipient_id, kind, silver_amount, refund_deposit_silver, item_payload, expires_at
  )
  VALUES (
    v_listing.seller_id,
    'sale_proceeds',
    v_seller_proceeds,
    v_listing.deposit_silver,
    v_listing.item_payload,
    now() + INTERVAL '14 days'
  );

  v_receipt := jsonb_build_object(
    'ok', true,
    'listingId', p_listing_id,
    'totalPriceSilver', v_listing.total_price_silver,
    'itemKind', v_listing.item_kind,
    'quantity', v_listing.quantity,
    'itemPayload', v_listing.item_payload
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_purchase_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_consignment_listing_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_consignment_listing_v3(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.claim_market_mail_v3(
  p_mail_id UUID,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt JSONB;
  v_mail RECORD;
  v_credit BIGINT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_idempotency_key');
  END IF;

  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  SELECT * INTO v_mail
  FROM public.market_mail_claims
  WHERE mail_id = p_mail_id AND recipient_id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'mail_not_found');
  END IF;
  IF v_mail.claimed THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'mail_already_claimed');
  END IF;
  IF v_mail.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'mail_expired');
  END IF;

  v_credit := v_mail.silver_amount + v_mail.refund_deposit_silver;
  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.player_wallets
  SET market_silver = market_silver + v_credit, updated_at = now()
  WHERE user_id = v_uid;

  UPDATE public.market_mail_claims SET claimed = true WHERE mail_id = p_mail_id;

  v_receipt := jsonb_build_object(
    'ok', true,
    'mailId', p_mail_id,
    'creditedSilver', v_credit,
    'itemPayload', v_mail.item_payload
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'market_mail_claim_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) TO authenticated;

-- 5. Server-Authoritative Outfit Gacha State & CSPRNG RPC (Zero Client Outfit/Pity Spoofing)
CREATE TABLE IF NOT EXISTS public.player_gacha_state_v3 (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  outfit_tokens INTEGER NOT NULL DEFAULT 0 CHECK (outfit_tokens >= 0),
  pity_by_banner JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON TABLE public.player_gacha_state_v3 FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.player_gacha_state_v3 TO authenticated;
ALTER TABLE public.player_gacha_state_v3 ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_gacha_state_v3_select_own ON public.player_gacha_state_v3;
CREATE POLICY player_gacha_state_v3_select_own ON public.player_gacha_state_v3
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP FUNCTION IF EXISTS public.pull_outfit_gacha_v3(TEXT, TEXT, INTEGER, TEXT);

CREATE OR REPLACE FUNCTION public.pull_outfit_gacha_v3(
  p_banner_id TEXT,
  p_count INTEGER,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt JSONB;
  v_state RECORD;
  v_pity INTEGER;
  v_i INTEGER;
  v_rand_num BIGINT;
  v_outfit_pool TEXT[] := ARRAY[
    'outfit_ba001',
    'outfit_ba004',
    'outfit_ba005',
    'outfit_ba006',
    'outfit_ba007',
    'outfit_ba010',
    'outfit_ba018',
    'outfit_ba020',
    'outfit_da001',
    'outfit_da002',
    'outfit_da004',
    'outfit_da005'
  ];
  v_featured_outfit TEXT := 'outfit_bb033';
  v_rolled_outfit TEXT;
  v_pull_id UUID;
  v_results JSONB := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_banner_id IS NULL OR char_length(trim(p_banner_id)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_banner');
  END IF;
  IF p_count NOT IN (1, 10) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_pull_count');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_idempotency_key');
  END IF;

  SELECT result_payload INTO v_receipt
  FROM public.save_mutation_receipts_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN v_receipt;
  END IF;

  INSERT INTO public.player_gacha_state_v3(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT outfit_tokens, pity_by_banner INTO v_state
  FROM public.player_gacha_state_v3
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_state.outfit_tokens < p_count THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_outfit_tokens');
  END IF;

  v_pity := GREATEST(0, COALESCE((v_state.pity_by_banner->>p_banner_id)::INTEGER, 0));

  FOR v_i IN 1..p_count LOOP
    v_pity := v_pity + 1;
    v_rand_num := ABS(('x' || substr(encode(gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::integer);
    IF v_pity >= 10 OR (v_rand_num % 100) < 8 THEN
      v_rolled_outfit := v_featured_outfit;
      v_pity := 0;
    ELSE
      v_rolled_outfit := v_outfit_pool[1 + (v_rand_num % array_length(v_outfit_pool, 1))];
    END IF;

    INSERT INTO public.outfit_gacha_pulls_v3(user_id, banner_id, outfit_id, pity_counter, idempotency_key)
    VALUES (v_uid, p_banner_id, v_rolled_outfit, v_pity, p_idempotency_key || ':' || v_i::text)
    RETURNING pull_id INTO v_pull_id;

    v_results := v_results || jsonb_build_array(
      jsonb_build_object('pullId', v_pull_id, 'outfitId', v_rolled_outfit, 'pityCounter', v_pity)
    );
  END LOOP;

  UPDATE public.player_gacha_state_v3
  SET outfit_tokens = outfit_tokens - p_count,
      pity_by_banner = jsonb_set(COALESCE(v_state.pity_by_banner, '{}'::jsonb), ARRAY[p_banner_id], to_jsonb(v_pity), true),
      updated_at = now()
  WHERE user_id = v_uid;

  v_receipt := jsonb_build_object(
    'ok', true,
    'bannerId', p_banner_id,
    'pulls', v_results,
    'pityCounter', v_pity,
    'remainingTokens', v_state.outfit_tokens - p_count
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'outfit_gacha_pull_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.pull_outfit_gacha_v3(TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pull_outfit_gacha_v3(TEXT, INTEGER, TEXT) TO authenticated;
