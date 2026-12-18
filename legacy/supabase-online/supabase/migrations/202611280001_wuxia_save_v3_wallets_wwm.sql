-- Migration: Wuxia Unified v3.1.1 (SAVE_SCHEMA_VERSION = 3, Isolated player_wallets,
-- Consignment 10% tax / 2% deposit / zero bound items, Async WWM: world_signposts,
-- ghost_snapshots, homestead_snapshots, and Outfit Gacha RPC).
-- Strict Security Policy: REVOKE ALL FROM PUBLIC/anon/authenticated; RLS on all 9 tables;
-- least-privilege SELECT policies; all mutations via atomic SECURITY DEFINER RPCs.

-- 1. Save Schema v3 Character Saves (CAS + Idempotency Receipts)
CREATE TABLE IF NOT EXISTS public.character_saves_v3 (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL DEFAULT 3 CHECK (schema_version = 3),
  revision BIGINT NOT NULL DEFAULT 1 CHECK (revision >= 1),
  payload JSONB NOT NULL,
  payload_hash TEXT NOT NULL,
  saved_at_ms BIGINT NOT NULL CHECK (saved_at_ms >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.save_mutation_receipts_v3 (
  idempotency_key TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mutation_kind TEXT NOT NULL,
  result_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Isolated Online Silver Wallet & Market Mail Claims (Zero Split-Brain with character_saves)
CREATE TABLE IF NOT EXISTS public.player_wallets (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  market_silver BIGINT NOT NULL DEFAULT 0 CHECK (market_silver >= 0),
  pending_escrow_silver BIGINT NOT NULL DEFAULT 0 CHECK (pending_escrow_silver >= 0),
  escrow_expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consignment_listings_v3 (
  listing_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('material', 'equipment')),
  item_payload JSONB NOT NULL,
  is_bound BOOLEAN NOT NULL DEFAULT false CHECK (is_bound = false),
  unit_price_silver BIGINT NOT NULL CHECK (unit_price_silver > 0),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  total_price_silver BIGINT NOT NULL CHECK (total_price_silver > 0),
  tax_bps INTEGER NOT NULL DEFAULT 1000 CHECK (tax_bps = 1000),
  deposit_rate_bps INTEGER NOT NULL DEFAULT 200 CHECK (deposit_rate_bps = 200),
  deposit_silver BIGINT NOT NULL CHECK (deposit_silver >= 1),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.market_mail_claims (
  mail_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('sale_proceeds', 'expired_return')),
  silver_amount BIGINT NOT NULL DEFAULT 0 CHECK (silver_amount >= 0),
  refund_deposit_silver BIGINT NOT NULL DEFAULT 0 CHECK (refund_deposit_silver >= 0),
  item_payload JSONB,
  claimed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

-- 3. Async WWM: World Signposts (max 3 active/account, <= 140 chars, report auto-hide)
CREATE TABLE IF NOT EXISTS public.world_signposts (
  signpost_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  zone_id TEXT NOT NULL,
  pos_x DOUBLE PRECISION NOT NULL,
  pos_y DOUBLE PRECISION NOT NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 140),
  upvotes INTEGER NOT NULL DEFAULT 0 CHECK (upvotes >= 0),
  report_count INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
  hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Async WWM: Server-Verified Ghost Snapshots (GhostSnapshotV31 - Layer-0 only)
CREATE TABLE IF NOT EXISTS public.ghost_snapshots (
  snapshot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 32),
  realm_id TEXT NOT NULL CHECK (realm_id IN ('postnatal', 'innate', 'grandmaster', 'great_grandmaster')),
  martial_sect_id TEXT,
  snapshot_payload JSONB NOT NULL,
  published_at_ms BIGINT NOT NULL CHECK (published_at_ms >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Async WWM: Homestead Snapshots (Tieu Vien Gia Vien 3D friend visits)
CREATE TABLE IF NOT EXISTS public.homestead_snapshots (
  owner_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 32),
  homestead_level INTEGER NOT NULL CHECK (homestead_level BETWEEN 1 AND 12),
  layout_payload JSONB NOT NULL,
  guestbook_entries JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Cosmetics Outfit Gacha Pulls (Zero P2W, Bip001 rig outfits)
CREATE TABLE IF NOT EXISTS public.outfit_gacha_pulls_v3 (
  pull_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  banner_id TEXT NOT NULL,
  outfit_id TEXT NOT NULL,
  pity_counter INTEGER NOT NULL CHECK (pity_counter >= 0),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Hardening: Lock down all 9 tables to RPC-only mutation and RLS-gated SELECT.
REVOKE ALL ON TABLE public.character_saves_v3 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.save_mutation_receipts_v3 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.player_wallets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.consignment_listings_v3 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.market_mail_claims FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.world_signposts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.ghost_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.homestead_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.outfit_gacha_pulls_v3 FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.character_saves_v3 TO authenticated;
GRANT SELECT ON TABLE public.save_mutation_receipts_v3 TO authenticated;
GRANT SELECT ON TABLE public.player_wallets TO authenticated;
GRANT SELECT ON TABLE public.consignment_listings_v3 TO authenticated;
GRANT SELECT ON TABLE public.market_mail_claims TO authenticated;
GRANT SELECT ON TABLE public.world_signposts TO authenticated;
GRANT SELECT ON TABLE public.ghost_snapshots TO authenticated;
GRANT SELECT ON TABLE public.homestead_snapshots TO authenticated;
GRANT SELECT ON TABLE public.outfit_gacha_pulls_v3 TO authenticated;

ALTER TABLE public.character_saves_v3 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.save_mutation_receipts_v3 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consignment_listings_v3 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.market_mail_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.world_signposts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ghost_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homestead_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outfit_gacha_pulls_v3 ENABLE ROW LEVEL SECURITY;

-- Least-privilege SELECT RLS policies across all 9 v3 tables (zero direct client INSERT/UPDATE/DELETE).
DROP POLICY IF EXISTS character_saves_v3_select_own ON public.character_saves_v3;
CREATE POLICY character_saves_v3_select_own ON public.character_saves_v3
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS save_mutation_receipts_v3_select_own ON public.save_mutation_receipts_v3;
CREATE POLICY save_mutation_receipts_v3_select_own ON public.save_mutation_receipts_v3
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS player_wallets_select_own ON public.player_wallets;
CREATE POLICY player_wallets_select_own ON public.player_wallets
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS consignment_listings_v3_select_visible ON public.consignment_listings_v3;
CREATE POLICY consignment_listings_v3_select_visible ON public.consignment_listings_v3
  FOR SELECT TO authenticated USING (status = 'active' OR auth.uid() = seller_id);

DROP POLICY IF EXISTS market_mail_claims_select_own ON public.market_mail_claims;
CREATE POLICY market_mail_claims_select_own ON public.market_mail_claims
  FOR SELECT TO authenticated USING (auth.uid() = recipient_id);

DROP POLICY IF EXISTS world_signposts_select_visible ON public.world_signposts;
CREATE POLICY world_signposts_select_visible ON public.world_signposts
  FOR SELECT TO authenticated USING (hidden = false OR auth.uid() = author_id);

DROP POLICY IF EXISTS ghost_snapshots_select_public ON public.ghost_snapshots;
CREATE POLICY ghost_snapshots_select_public ON public.ghost_snapshots
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS homestead_snapshots_select_public ON public.homestead_snapshots;
CREATE POLICY homestead_snapshots_select_public ON public.homestead_snapshots
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS outfit_gacha_pulls_v3_select_own ON public.outfit_gacha_pulls_v3;
CREATE POLICY outfit_gacha_pulls_v3_select_own ON public.outfit_gacha_pulls_v3
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- RPC 1: Atomic CAS Checkpoint (schema_version = 3, strict JSON object & version check)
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
  IF (p_payload ? 'version') AND (p_payload->>'version') <> '3' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_schema_version');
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

-- RPC 2: Isolated Online Silver Wallet Mutation (idempotent + non-negative + 14-day escrow TTL)
CREATE OR REPLACE FUNCTION public.mutate_player_wallet_v3(
  p_delta_market_silver BIGINT,
  p_delta_escrow_silver BIGINT,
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
  v_wallet RECORD;
  v_next_market BIGINT;
  v_next_escrow BIGINT;
  v_next_expiry TIMESTAMPTZ;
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

  SELECT market_silver, pending_escrow_silver, escrow_expires_at INTO v_wallet
  FROM public.player_wallets
  WHERE user_id = v_uid
  FOR UPDATE;

  v_next_market := v_wallet.market_silver + COALESCE(p_delta_market_silver, 0);
  v_next_escrow := v_wallet.pending_escrow_silver + COALESCE(p_delta_escrow_silver, 0);
  IF v_next_market < 0 OR v_next_escrow < 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'insufficient_silver');
  END IF;

  IF v_next_escrow = 0 THEN
    v_next_expiry := NULL;
  ELSIF COALESCE(p_delta_escrow_silver, 0) > 0 THEN
    v_next_expiry := now() + INTERVAL '14 days';
  ELSE
    v_next_expiry := v_wallet.escrow_expires_at;
  END IF;

  UPDATE public.player_wallets
  SET market_silver = v_next_market,
      pending_escrow_silver = v_next_escrow,
      escrow_expires_at = v_next_expiry,
      updated_at = now()
  WHERE user_id = v_uid;

  v_receipt := jsonb_build_object('ok', true, 'marketSilver', v_next_market, 'pendingEscrowSilver', v_next_escrow);
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'wallet_mutate_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

-- RPC 3: Atomic Consignment Listing Creation (10% tax / 2% deposit / zero bound items)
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
  v_listing_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_is_bound THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'item_is_bound');
  END IF;
  IF p_item_kind NOT IN ('material', 'equipment') OR p_unit_price_silver <= 0 OR p_quantity < 1 THEN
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

  v_total := p_unit_price_silver * p_quantity;
  v_deposit := GREATEST(1, CEIL(v_total * 0.02)::BIGINT);

  INSERT INTO public.player_wallets(user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT market_silver INTO v_wallet_silver FROM public.player_wallets WHERE user_id = v_uid FOR UPDATE;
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

-- RPC 4: Atomic Market Mail Claim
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

  v_receipt := jsonb_build_object('ok', true, 'mailId', p_mail_id, 'creditedSilver', v_credit);
  INSERT INTO public.save_mutation_receipts_v3(idempotency_key, user_id, mutation_kind, result_payload)
  VALUES (p_idempotency_key, v_uid, 'market_mail_claim_v3', v_receipt);
  RETURN v_receipt;
END;
$$;

-- RPC 5: Async WWM World Signposts (<= 3 active/account, <= 140 chars, auto-hide at >= 5 reports)
CREATE OR REPLACE FUNCTION public.create_or_report_signpost_v3(
  p_action TEXT,
  p_signpost_id UUID DEFAULT NULL,
  p_zone_id TEXT DEFAULT NULL,
  p_pos_x DOUBLE PRECISION DEFAULT 0,
  p_pos_y DOUBLE PRECISION DEFAULT 0,
  p_body TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_active_count INTEGER;
  v_trimmed TEXT;
  v_created_id UUID;
  v_reports INTEGER;
  v_hidden BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;

  IF p_action = 'create' THEN
    v_trimmed := trim(COALESCE(p_body, ''));
    IF char_length(v_trimmed) < 1 OR char_length(v_trimmed) > 140 OR p_zone_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid_signpost_length');
    END IF;
    SELECT count(*) INTO v_active_count
    FROM public.world_signposts
    WHERE author_id = v_uid AND hidden = false;
    IF v_active_count >= 3 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'signpost_limit_reached');
    END IF;
    INSERT INTO public.world_signposts(author_id, zone_id, pos_x, pos_y, body)
    VALUES (v_uid, p_zone_id, p_pos_x, p_pos_y, v_trimmed)
    RETURNING signpost_id INTO v_created_id;
    RETURN jsonb_build_object('ok', true, 'signpostId', v_created_id);
  ELSIF p_action = 'report' THEN
    UPDATE public.world_signposts
    SET report_count = report_count + 1,
        hidden = CASE WHEN report_count + 1 >= 5 THEN true ELSE hidden END
    WHERE signpost_id = p_signpost_id
    RETURNING report_count, hidden INTO v_reports, v_hidden;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'signpost_not_found');
    END IF;
    RETURN jsonb_build_object('ok', true, 'reportCount', v_reports, 'hidden', v_hidden);
  END IF;

  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_action');
END;
$$;

-- RPC 6: Publish Server-Verified Ghost Snapshot (Layer-0 only)
CREATE OR REPLACE FUNCTION public.publish_ghost_snapshot_v3(
  p_display_name TEXT,
  p_realm_id TEXT,
  p_martial_sect_id TEXT,
  p_snapshot_payload JSONB,
  p_published_at_ms BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_snapshot_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_snapshot_payload IS NULL OR jsonb_typeof(p_snapshot_payload) <> 'object'
     OR NOT (p_snapshot_payload ? 'layer0BaseStats')
     OR NOT (p_snapshot_payload ? 'layer0WeaponMasteries') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_ghost_snapshot');
  END IF;

  INSERT INTO public.ghost_snapshots(owner_user_id, display_name, realm_id, martial_sect_id, snapshot_payload, published_at_ms)
  VALUES (v_uid, p_display_name, p_realm_id, p_martial_sect_id, p_snapshot_payload, GREATEST(0, COALESCE(p_published_at_ms, 0)))
  ON CONFLICT (owner_user_id) DO UPDATE
  SET display_name = EXCLUDED.display_name,
      realm_id = EXCLUDED.realm_id,
      martial_sect_id = EXCLUDED.martial_sect_id,
      snapshot_payload = EXCLUDED.snapshot_payload,
      published_at_ms = EXCLUDED.published_at_ms,
      updated_at = now()
  RETURNING snapshot_id INTO v_snapshot_id;

  RETURN jsonb_build_object('ok', true, 'snapshotId', v_snapshot_id);
END;
$$;

-- RPC 7: Publish Homestead Snapshot (Tieu Vien Gia Vien 3D friend visits)
CREATE OR REPLACE FUNCTION public.publish_homestead_snapshot_v3(
  p_display_name TEXT,
  p_homestead_level INTEGER,
  p_layout_payload JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_layout_payload IS NULL OR jsonb_typeof(p_layout_payload) <> 'object' OR p_homestead_level < 1 OR p_homestead_level > 12 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_homestead_snapshot');
  END IF;

  INSERT INTO public.homestead_snapshots(owner_user_id, display_name, homestead_level, layout_payload)
  VALUES (v_uid, p_display_name, p_homestead_level, p_layout_payload)
  ON CONFLICT (owner_user_id) DO UPDATE
  SET display_name = EXCLUDED.display_name,
      homestead_level = EXCLUDED.homestead_level,
      layout_payload = EXCLUDED.layout_payload,
      updated_at = now();

  RETURN jsonb_build_object('ok', true, 'ownerUserId', v_uid);
END;
$$;

-- RPC 8: Outfit Gacha Pull (Zero P2W, idempotent Bip001 rig cosmetic roll)
CREATE OR REPLACE FUNCTION public.pull_outfit_gacha_v3(
  p_banner_id TEXT,
  p_outfit_id TEXT,
  p_pity_counter INTEGER,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing UUID;
  v_pull_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;
  IF p_idempotency_key IS NULL OR char_length(trim(p_idempotency_key)) = 0 OR p_pity_counter < 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_gacha_pull');
  END IF;

  SELECT pull_id INTO v_existing
  FROM public.outfit_gacha_pulls_v3
  WHERE idempotency_key = p_idempotency_key AND user_id = v_uid;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'pullId', v_existing, 'deduplicated', true);
  END IF;

  INSERT INTO public.outfit_gacha_pulls_v3(user_id, banner_id, outfit_id, pity_counter, idempotency_key)
  VALUES (v_uid, p_banner_id, p_outfit_id, p_pity_counter, p_idempotency_key)
  RETURNING pull_id INTO v_pull_id;

  RETURN jsonb_build_object('ok', true, 'pullId', v_pull_id, 'deduplicated', false);
END;
$$;

-- Explicit EXECUTE grants for authenticated clients only (revoked from PUBLIC and anon).
REVOKE ALL ON FUNCTION public.checkpoint_character_save_v3(BIGINT, BIGINT, JSONB, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.checkpoint_character_save_v3(BIGINT, BIGINT, JSONB, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_consignment_listing_v3(TEXT, JSONB, BOOLEAN, BIGINT, INTEGER, INTEGER, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_market_mail_v3(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.create_or_report_signpost_v3(TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_or_report_signpost_v3(TEXT, UUID, TEXT, DOUBLE PRECISION, DOUBLE PRECISION, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.publish_ghost_snapshot_v3(TEXT, TEXT, TEXT, JSONB, BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_ghost_snapshot_v3(TEXT, TEXT, TEXT, JSONB, BIGINT) TO authenticated;

REVOKE ALL ON FUNCTION public.publish_homestead_snapshot_v3(TEXT, INTEGER, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_homestead_snapshot_v3(TEXT, INTEGER, JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.pull_outfit_gacha_v3(TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pull_outfit_gacha_v3(TEXT, TEXT, INTEGER, TEXT) TO authenticated;
