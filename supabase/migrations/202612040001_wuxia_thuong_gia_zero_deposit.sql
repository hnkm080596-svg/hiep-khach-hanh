-- Migration: Wuxia v3.2 Thuong Gia 0% Consignment Deposit, Max 16 Active Listing Cap,
-- and Mail Kind Metadata on claim_market_mail_v3.
-- Plain ASCII comments only. Strict SECURITY DEFINER + authenticated-only EXECUTE grants.

-- 1. Relax consignment_listings_v3 deposit CHECK constraints to allow 0% Thuong Gia deposit.
ALTER TABLE public.consignment_listings_v3
  DROP CONSTRAINT IF EXISTS consignment_listings_v3_deposit_rate_bps_check,
  DROP CONSTRAINT IF EXISTS consignment_listings_v3_deposit_silver_check,
  DROP CONSTRAINT IF EXISTS chk_consignment_listings_v3_deposit_rate_bps,
  DROP CONSTRAINT IF EXISTS chk_consignment_listings_v3_deposit_silver;

ALTER TABLE public.consignment_listings_v3
  ADD CONSTRAINT chk_consignment_listings_v3_deposit_rate_bps CHECK (deposit_rate_bps IN (0, 200)),
  ADD CONSTRAINT chk_consignment_listings_v3_deposit_silver CHECK (deposit_silver >= 0);

-- 2. Update create_consignment_listing_v3:
--    - Enforce exact max 16 active listings per seller (>= 16 rejected).
--    - Check authoritative saved originId from character_saves_v3 (fallback to p_item_payload->>'originId')
--      so Thuong Gia pays 0% deposit (deposit_rate_bps = 0, deposit_silver = 0) while others pay 2%.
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
  v_deposit_rate_bps INTEGER;
  v_deposit BIGINT;
  v_wallet_silver BIGINT;
  v_active_listings INTEGER;
  v_saved_origin_id TEXT;
  v_effective_origin_id TEXT;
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
  IF v_active_listings >= 16 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_slot_cap_reached');
  END IF;

  SELECT COALESCE(
    NULLIF(trim(payload->'slices'->'player'->>'originId'), ''),
    NULLIF(trim(payload->'slices'->'unitStatsV3'->>'originId'), ''),
    NULLIF(trim(payload->'player'->>'originId'), '')
  ) INTO v_saved_origin_id
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

  v_effective_origin_id := COALESCE(
    v_saved_origin_id,
    NULLIF(trim(p_item_payload->>'originId'), ''),
    ''
  );

  v_total := p_unit_price_silver * p_quantity;
  IF v_effective_origin_id = 'thuong_gia' THEN
    v_deposit_rate_bps := 0;
    v_deposit := 0;
  ELSE
    v_deposit_rate_bps := 200;
    v_deposit := GREATEST(1, CEIL(v_total * 0.02)::BIGINT);
  END IF;

  IF v_deposit > 0 AND v_wallet_silver < v_deposit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_deposit');
  END IF;

  IF v_deposit > 0 THEN
    UPDATE public.player_wallets
    SET market_silver = market_silver - v_deposit, updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.consignment_listings_v3(
    seller_id, item_kind, item_payload, is_bound, unit_price_silver, quantity,
    total_price_silver, tax_bps, deposit_rate_bps, deposit_silver, status, expires_at
  )
  VALUES (
    v_uid, p_item_kind, COALESCE(p_item_payload, '{}'::jsonb), false, p_unit_price_silver, p_quantity,
    v_total, 1000, v_deposit_rate_bps, v_deposit, 'active', now() + make_interval(hours => GREATEST(1, LEAST(72, COALESCE(p_duration_hours, 24))))
  )
  RETURNING listing_id INTO v_listing_id;

  v_receipt := jsonb_build_object(
    'ok', true,
    'listingId', v_listing_id,
    'depositSilver', v_deposit,
    'depositRateBps', v_deposit_rate_bps
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_create_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;

-- 3. Include mail kind in claim_market_mail_v3 receipt so client cleanly distinguishes
--    sale_proceeds from expired_return item restoration.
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
    'kind', v_mail.kind,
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
