-- Migration: Wuxia v3.2 Unified 1-Wallet P2P Consignment Market
-- Adds player_wallets unified sync tracking, sync_unified_player_wallet_v3 RPC,
-- 3..8 Achievement-scaled listing cap with Thuong Gia 0% deposit and authoritative walletSilver
-- across create/purchase/claim/cancel consignment RPCs.
-- Plain ASCII English comments only. Strict SECURITY DEFINER + authenticated-only EXECUTE grants.

-- 1. Extend player_wallets with unified initialization & daily PvE Silver sync cap tracking.
ALTER TABLE public.player_wallets
  ADD COLUMN IF NOT EXISTS wallet_initialized BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS daily_pve_synced_silver BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pve_sync_day_bucket INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.player_wallets
  DROP CONSTRAINT IF EXISTS chk_player_wallets_daily_pve_synced_silver,
  DROP CONSTRAINT IF EXISTS chk_player_wallets_pve_sync_day_bucket;

ALTER TABLE public.player_wallets
  ADD CONSTRAINT chk_player_wallets_daily_pve_synced_silver CHECK (daily_pve_synced_silver >= 0),
  ADD CONSTRAINT chk_player_wallets_pve_sync_day_bucket CHECK (pve_sync_day_bucket >= 0);

-- Backfill existing non-empty wallets so first unified sync never truncates legacy market_silver > 3500.
UPDATE public.player_wallets
SET wallet_initialized = true
WHERE market_silver > 0;

-- Ensure consignment_listings_v3 deposit constraints allow Thuong Gia 0% deposit.
ALTER TABLE public.consignment_listings_v3
  DROP CONSTRAINT IF EXISTS consignment_listings_v3_deposit_rate_bps_check,
  DROP CONSTRAINT IF EXISTS consignment_listings_v3_deposit_silver_check,
  DROP CONSTRAINT IF EXISTS chk_consignment_listings_v3_deposit_rate_bps,
  DROP CONSTRAINT IF EXISTS chk_consignment_listings_v3_deposit_silver;

ALTER TABLE public.consignment_listings_v3
  ADD CONSTRAINT chk_consignment_listings_v3_deposit_rate_bps CHECK (deposit_rate_bps IN (0, 200)),
  ADD CONSTRAINT chk_consignment_listings_v3_deposit_silver CHECK (deposit_silver >= 0);

-- 2. RPC: sync_unified_player_wallet_v3
-- Synchronizes local PvE silver and explicit local NPC silver spending into the unified player_wallets row:
-- - First init (wallet_initialized = false): initializes market_silver = GREATEST(v_cur_silver, LEAST(v_clamped_local, 3500)).
-- - Subsequent positive delta: bounded strictly by (5000 - daily_pve_synced_silver) per UTC day.
-- - Negative delta: lowers market_silver ONLY when p_allow_downward_sync = true so passive refreshes
--   from stale tabs or devices never clobber authoritative server P2P proceeds.
DROP FUNCTION IF EXISTS public.sync_unified_player_wallet_v3(BIGINT, TEXT);
DROP FUNCTION IF EXISTS public.sync_unified_player_wallet_v3(BIGINT, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.sync_unified_player_wallet_v3(
  p_local_silver BIGINT,
  p_idempotency_key TEXT,
  p_allow_downward_sync BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_receipt JSONB;
  v_wallet RECORD;
  v_cur_silver BIGINT;
  v_clamped_local BIGINT;
  v_today_bucket INTEGER;
  v_day_bucket INTEGER;
  v_daily_synced BIGINT;
  v_delta BIGINT;
  v_allowed BIGINT;
  v_next_silver BIGINT;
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

  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;

  SELECT market_silver, wallet_initialized, daily_pve_synced_silver, pve_sync_day_bucket
  INTO v_wallet
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  v_cur_silver := GREATEST(0, COALESCE(v_wallet.market_silver, 0));
  v_clamped_local := GREATEST(0, COALESCE(p_local_silver, 0));
  v_today_bucket := FLOOR(EXTRACT(EPOCH FROM now()) / 86400)::INTEGER;

  IF v_today_bucket > v_wallet.pve_sync_day_bucket THEN
    v_day_bucket := v_today_bucket;
    v_daily_synced := 0;
  ELSE
    v_day_bucket := v_wallet.pve_sync_day_bucket;
    v_daily_synced := v_wallet.daily_pve_synced_silver;
  END IF;

  IF NOT v_wallet.wallet_initialized THEN
    v_next_silver := GREATEST(v_cur_silver, LEAST(v_clamped_local, 3500));
  ELSE
    v_delta := v_clamped_local - v_cur_silver;
    IF v_delta > 0 THEN
      v_allowed := LEAST(v_delta, GREATEST(0, 5000 - v_daily_synced));
      v_next_silver := v_cur_silver + v_allowed;
      v_daily_synced := v_daily_synced + v_allowed;
    ELSIF v_delta < 0 AND COALESCE(p_allow_downward_sync, false) THEN
      v_next_silver := v_clamped_local;
    ELSE
      v_next_silver := v_cur_silver;
    END IF;
  END IF;

  UPDATE public.player_wallets
  SET market_silver = v_next_silver,
      wallet_initialized = true,
      daily_pve_synced_silver = v_daily_synced,
      pve_sync_day_bucket = v_day_bucket,
      updated_at = now()
  WHERE user_id = v_uid;

  v_receipt := jsonb_build_object(
    'ok', true,
    'walletSilver', v_next_silver,
    'dailyPveSyncedSilver', v_daily_synced,
    'pveSyncDayBucket', v_day_bucket
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'wallet_sync_unified_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_unified_player_wallet_v3(BIGINT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_unified_player_wallet_v3(BIGINT, TEXT, BOOLEAN) TO authenticated;

-- 3. Upgrade create_consignment_listing_v3:
--    - Derives authoritative originId and Achievement-scaled maxSlots (3..8) strictly from character_saves_v3.
--    - Defaults to 3 slots and 2% deposit if no cloud save row exists (zero client spoofing).
--    - Returns authoritative 'walletSilver' after deposit deduction.
DROP FUNCTION IF EXISTS public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT);
DROP FUNCTION IF EXISTS public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT, TEXT, INTEGER);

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
  v_wallet_after BIGINT;
  v_active_listings INTEGER;
  v_save_payload JSONB;
  v_achievement_receipts JSONB;
  v_achievement_slot_bonus INTEGER;
  v_max_slots INTEGER;
  v_origin_id TEXT;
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
  IF p_item_kind = 'equipment'
     AND (
       (p_item_payload->'equipmentItem'->>'slotId') = 'mount'
       OR (p_item_payload->>'slotId') = 'mount'
     ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'mount_cannot_be_listed');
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
  SELECT market_silver INTO v_wallet_silver
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  -- Authoritative server-side lookup from character_saves_v3 (defaults to 3 slots & 2% deposit if absent).
  SELECT payload INTO v_save_payload
  FROM public.character_saves_v3
  WHERE user_id = v_uid;

  v_achievement_receipts := COALESCE(
    v_save_payload->'slices'->'wuxiaContent'->'achievementReceipts',
    '{}'::jsonb
  );
  IF jsonb_typeof(v_achievement_receipts) <> 'object' THEN
    v_achievement_receipts := '{}'::jsonb;
  END IF;

  v_achievement_slot_bonus :=
    (CASE WHEN v_achievement_receipts ? 'ach_realm_grandmaster' THEN 1 ELSE 0 END) +
    (CASE WHEN v_achievement_receipts ? 'ach_relay_explorer' THEN 1 ELSE 0 END) +
    (CASE WHEN v_achievement_receipts ? 'ach_xinfa_nodes_5' THEN 1 ELSE 0 END) +
    (CASE WHEN v_achievement_receipts ? 'ach_market_merchant' THEN 2 ELSE 0 END);

  v_max_slots := LEAST(8, GREATEST(3, 3 + v_achievement_slot_bonus));

  SELECT count(*) INTO v_active_listings
  FROM public.consignment_listings_v3
  WHERE seller_id = v_uid AND status = 'active';
  IF v_active_listings >= v_max_slots THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_slot_cap_reached', 'maxSlots', v_max_slots);
  END IF;

  v_origin_id := COALESCE(
    NULLIF(trim(v_save_payload->'slices'->'player'->>'originId'), ''),
    NULLIF(trim(v_save_payload->'slices'->'unitStatsV3'->>'originId'), ''),
    ''
  );

  v_total := p_unit_price_silver * p_quantity;
  IF v_origin_id = 'thuong_gia' THEN
    v_deposit_rate_bps := 0;
    v_deposit := 0;
  ELSE
    v_deposit_rate_bps := 200;
    v_deposit := GREATEST(1, CEIL(v_total * 0.02)::BIGINT);
  END IF;

  IF v_deposit > 0 AND v_wallet_silver < v_deposit THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_deposit', 'walletSilver', v_wallet_silver);
  END IF;

  v_wallet_after := v_wallet_silver - v_deposit;
  IF v_deposit > 0 THEN
    UPDATE public.player_wallets
    SET market_silver = v_wallet_after,
        wallet_initialized = true,
        updated_at = now()
    WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.consignment_listings_v3(
    seller_id, item_kind, item_payload, is_bound, unit_price_silver, quantity,
    total_price_silver, tax_bps, deposit_rate_bps, deposit_silver, status, expires_at
  )
  VALUES (
    v_uid,
    p_item_kind,
    COALESCE(p_item_payload, '{}'::jsonb),
    false,
    p_unit_price_silver,
    p_quantity,
    v_total,
    1000,
    v_deposit_rate_bps,
    v_deposit,
    'active',
    now() + make_interval(hours => GREATEST(1, LEAST(72, COALESCE(p_duration_hours, 48))))
  )
  RETURNING listing_id INTO v_listing_id;

  v_receipt := jsonb_build_object(
    'ok', true,
    'listingId', v_listing_id,
    'depositSilver', v_deposit,
    'depositRateBps', v_deposit_rate_bps,
    'walletSilver', v_wallet_after
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_create_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;

-- 4. Upgrade purchase_consignment_listing_v3 to return authoritative walletSilver after deduction.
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
  v_buyer_wallet_after BIGINT;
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
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_silver', 'walletSilver', v_buyer_silver);
  END IF;

  v_buyer_wallet_after := v_buyer_silver - v_listing.total_price_silver;
  UPDATE public.player_wallets
  SET market_silver = v_buyer_wallet_after,
      wallet_initialized = true,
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
    'itemPayload', v_listing.item_payload,
    'walletSilver', v_buyer_wallet_after
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_purchase_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.purchase_consignment_listing_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_consignment_listing_v3(UUID, TEXT) TO authenticated;

-- 5. Upgrade claim_market_mail_v3 to return both 'kind' and authoritative 'walletSilver'.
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
  v_wallet_silver BIGINT;
  v_wallet_after BIGINT;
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
  SELECT market_silver INTO v_wallet_silver
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  v_wallet_after := v_wallet_silver + v_credit;
  UPDATE public.player_wallets
  SET market_silver = v_wallet_after,
      wallet_initialized = true,
      updated_at = now()
  WHERE user_id = v_uid;

  UPDATE public.market_mail_claims SET claimed = true WHERE mail_id = p_mail_id;

  v_receipt := jsonb_build_object(
    'ok', true,
    'mailId', p_mail_id,
    'kind', v_mail.kind,
    'creditedSilver', v_credit,
    'walletSilver', v_wallet_after,
    'itemPayload', v_mail.item_payload
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'market_mail_claim_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) TO authenticated;

-- 6. RPC: cancel_consignment_listing_v3
-- Locks active listing owned by auth.uid(), marks status = 'cancelled', forfeits 2% deposit
-- (refund_deposit_silver = 0), and returns item_payload via market_mail_claims ('expired_return').
CREATE OR REPLACE FUNCTION public.cancel_consignment_listing_v3(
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
  v_wallet_silver BIGINT;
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

  -- Lock listing row before player_wallets row to preserve consistent lock order.
  SELECT * INTO v_listing
  FROM public.consignment_listings_v3
  WHERE listing_id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_not_found');
  END IF;
  IF v_listing.seller_id <> v_uid THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_listing_owner');
  END IF;
  IF v_listing.status <> 'active' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'listing_not_active');
  END IF;

  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT market_silver INTO v_wallet_silver
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  UPDATE public.consignment_listings_v3
  SET status = 'cancelled'
  WHERE listing_id = p_listing_id;

  -- Forfeit 2% deposit (refund_deposit_silver = 0) and deliver item via market_mail_claims.
  INSERT INTO public.market_mail_claims(
    recipient_id, kind, silver_amount, refund_deposit_silver, item_payload, expires_at
  )
  VALUES (
    v_uid,
    'expired_return',
    0,
    0,
    v_listing.item_payload,
    now() + INTERVAL '14 days'
  );

  v_receipt := jsonb_build_object(
    'ok', true,
    'listingId', p_listing_id,
    'forfeitedDepositSilver', v_listing.deposit_silver,
    'walletSilver', v_wallet_silver
  );
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'consignment_cancel_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_consignment_listing_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_consignment_listing_v3(UUID, TEXT) TO authenticated;
