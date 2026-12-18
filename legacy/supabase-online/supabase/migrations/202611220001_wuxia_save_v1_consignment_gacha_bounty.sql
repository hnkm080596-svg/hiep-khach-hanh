-- Greenfield Save v1, Consignment Market (10% tax, 2% deposit, 48h),
-- Server-Authoritative Outfit Gacha (30/90/180 pity), and Wanted Level A Bounty Ledger.
-- Target platform: Supabase PostgreSQL 15+ (plain ASCII comments only).

CREATE OR REPLACE FUNCTION public._check_save_payload(p_payload jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_player jsonb;
  v_sect jsonb;
  v_multi jsonb;
  v_realm text;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(p_payload -> 'clock') <> 'object'
     OR jsonb_typeof(p_payload -> 'player') <> 'object'
     OR jsonb_typeof(p_payload -> 'world') <> 'object'
     OR jsonb_typeof(p_payload -> 'combat') <> 'object' THEN
    RETURN false;
  END IF;

  v_player := p_payload -> 'player';
  v_realm := v_player ->> 'realmId';
  IF v_realm NOT IN (
    'postnatal',
    'innate',
    'grandmaster',
    'great_grandmaster',
    'martial_sovereign',
    'martial_monarch'
  ) THEN
    RETURN false;
  END IF;

  IF COALESCE((v_player ->> 'insightCurrent')::numeric, -1) < 0
     OR COALESCE((v_player ->> 'totalInsightGained')::numeric, -1)
        < COALESCE((v_player ->> 'insightCurrent')::numeric, 0) THEN
    RETURN false;
  END IF;

  IF COALESCE((v_player ->> 'staminaCurrent')::numeric, -1) < 0
     OR COALESCE((v_player ->> 'staminaMax')::numeric, 0) <= 0
     OR COALESCE((v_player ->> 'staminaCurrent')::numeric, 0)
        > COALESCE((v_player ->> 'staminaMax')::numeric, 0) THEN
    RETURN false;
  END IF;

  IF p_payload ? 'sect' THEN
    v_sect := p_payload -> 'sect';
    IF jsonb_typeof(v_sect) <> 'object' THEN
      RETURN false;
    END IF;
    IF COALESCE((v_sect ->> 'satKhi')::numeric, -1) < 0 THEN
      RETURN false;
    END IF;
    IF (v_sect -> 'activeSectId') = 'null'::jsonb
       AND (v_sect -> 'rankId') <> 'null'::jsonb THEN
      RETURN false;
    END IF;
  END IF;

  IF p_payload ? 'multiplayer' THEN
    v_multi := p_payload -> 'multiplayer';
    IF jsonb_typeof(v_multi) <> 'object' THEN
      RETURN false;
    END IF;
    IF COALESCE((v_multi ->> 'stolenContrabandSilver')::numeric, -1) < 0
       OR COALESCE((v_multi ->> 'wantedBountySilver')::numeric, -1) < 0
       OR COALESCE((v_multi ->> 'duelWins')::numeric, -1) < 0
       OR COALESCE((v_multi ->> 'coopClears')::numeric, -1) < 0 THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$$;

CREATE TABLE IF NOT EXISTS public.character_saves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version = 1),
  version bigint NOT NULL DEFAULT 1 CHECK (version >= 1),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_character_saves_user UNIQUE (user_id),
  CONSTRAINT chk_character_saves_v1_payload CHECK (public._check_save_payload(payload))
);

ALTER TABLE public.character_saves ENABLE ROW LEVEL SECURITY;

CREATE POLICY character_saves_owner_select
  ON public.character_saves FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY character_saves_owner_insert
  ON public.character_saves FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public._check_save_payload(payload));

CREATE POLICY character_saves_owner_update
  ON public.character_saves FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id AND public._check_save_payload(payload));

CREATE OR REPLACE FUNCTION public.checkpoint_character_save_cas(
  p_expected_version bigint,
  p_payload jsonb
)
RETURNS TABLE (
  ok boolean,
  new_version bigint,
  conflict boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_next bigint;
BEGIN
  IF v_uid IS NULL OR NOT public._check_save_payload(p_payload) THEN
    RETURN QUERY SELECT false, 0::bigint, false;
    RETURN;
  END IF;

  IF p_expected_version = 0 THEN
    INSERT INTO public.character_saves (user_id, schema_version, version, payload, updated_at)
    VALUES (v_uid, 1, 1, p_payload, now())
    ON CONFLICT (user_id) DO NOTHING
    RETURNING version INTO v_next;

    IF v_next IS NULL THEN
      SELECT version INTO v_next FROM public.character_saves WHERE user_id = v_uid;
      RETURN QUERY SELECT false, COALESCE(v_next, 0::bigint), true;
      RETURN;
    END IF;

    RETURN QUERY SELECT true, v_next, false;
    RETURN;
  END IF;

  UPDATE public.character_saves
  SET version = version + 1,
      payload = p_payload,
      updated_at = now()
  WHERE user_id = v_uid
    AND version = p_expected_version
  RETURNING version INTO v_next;

  IF v_next IS NULL THEN
    SELECT version INTO v_next FROM public.character_saves WHERE user_id = v_uid;
    RETURN QUERY SELECT false, COALESCE(v_next, 0::bigint), true;
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_next, false;
END;
$$;

CREATE TABLE IF NOT EXISTS public.consignment_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  buyer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  item_payload jsonb NOT NULL,
  asking_price_silver bigint NOT NULL CHECK (asking_price_silver > 0),
  listing_deposit_silver bigint NOT NULL CHECK (listing_deposit_silver >= 0),
  tax_rate_bps integer NOT NULL DEFAULT 1000 CHECK (tax_rate_bps = 1000),
  deposit_rate_bps integer NOT NULL DEFAULT 200 CHECK (deposit_rate_bps = 200),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sold', 'cancelled', 'expired')),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '48 hours'),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
);

ALTER TABLE public.consignment_listings ENABLE ROW LEVEL SECURITY;

CREATE POLICY consignment_listings_authenticated_read
  ON public.consignment_listings FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY consignment_listings_seller_insert
  ON public.consignment_listings FOR INSERT
  WITH CHECK (auth.uid() = seller_user_id);

CREATE OR REPLACE FUNCTION public.purchase_consignment_listing(
  p_listing_id uuid
)
RETURNS TABLE (
  ok boolean,
  reason text,
  gross_silver bigint,
  tax_silver bigint,
  net_payout_silver bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.consignment_listings%ROWTYPE;
  v_tax bigint;
  v_net bigint;
BEGIN
  IF v_uid IS NULL THEN
    RETURN QUERY SELECT false, 'unauthenticated', 0::bigint, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  SELECT * INTO v_row
  FROM public.consignment_listings
  WHERE id = p_listing_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'listing_not_found', 0::bigint, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  IF v_row.status <> 'active' OR v_row.expires_at <= now() THEN
    RETURN QUERY SELECT false, 'listing_unavailable', 0::bigint, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  IF v_row.seller_user_id = v_uid THEN
    RETURN QUERY SELECT false, 'cannot_buy_own_listing', 0::bigint, 0::bigint, 0::bigint;
    RETURN;
  END IF;

  v_tax := FLOOR((v_row.asking_price_silver * v_row.tax_rate_bps) / 10000.0)::bigint;
  v_net := GREATEST(0, v_row.asking_price_silver - v_tax);

  UPDATE public.consignment_listings
  SET status = 'sold',
      buyer_user_id = v_uid,
      settled_at = now()
  WHERE id = p_listing_id;

  RETURN QUERY SELECT true, 'purchased', v_row.asking_price_silver, v_tax, v_net;
END;
$$;

CREATE TABLE IF NOT EXISTS public.outfit_gacha_pulls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  outfit_id text NOT NULL,
  rarity text NOT NULL CHECK (rarity IN ('pham', 'huyen', 'dia', 'thien', 'tuyet_the')),
  pity_since_dia integer NOT NULL CHECK (pity_since_dia BETWEEN 0 AND 30),
  pity_since_thien integer NOT NULL CHECK (pity_since_thien BETWEEN 0 AND 90),
  pity_since_tuyet_the integer NOT NULL CHECK (pity_since_tuyet_the BETWEEN 0 AND 180),
  cosmetic_silk_awarded integer NOT NULL DEFAULT 0 CHECK (cosmetic_silk_awarded >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.outfit_gacha_pulls ENABLE ROW LEVEL SECURITY;

CREATE POLICY outfit_gacha_pulls_owner_read
  ON public.outfit_gacha_pulls FOR SELECT
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.record_outfit_gacha_pull(
  p_outfit_id text,
  p_rarity text,
  p_pity_dia integer,
  p_pity_thien integer,
  p_pity_tuyet_the integer,
  p_cosmetic_silk integer DEFAULT 0
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_effective_rarity text := p_rarity;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  IF p_pity_tuyet_the >= 180 THEN
    v_effective_rarity := 'tuyet_the';
  ELSIF p_pity_thien >= 90 AND v_effective_rarity NOT IN ('thien', 'tuyet_the') THEN
    v_effective_rarity := 'thien';
  ELSIF p_pity_dia >= 30 AND v_effective_rarity IN ('pham', 'huyen') THEN
    v_effective_rarity := 'dia';
  END IF;

  INSERT INTO public.outfit_gacha_pulls (
    user_id,
    outfit_id,
    rarity,
    pity_since_dia,
    pity_since_thien,
    pity_since_tuyet_the,
    cosmetic_silk_awarded
  ) VALUES (
    v_uid,
    p_outfit_id,
    v_effective_rarity,
    CASE WHEN v_effective_rarity IN ('dia', 'thien', 'tuyet_the') THEN 0 ELSE LEAST(30, GREATEST(0, p_pity_dia)) END,
    CASE WHEN v_effective_rarity IN ('thien', 'tuyet_the') THEN 0 ELSE LEAST(90, GREATEST(0, p_pity_thien)) END,
    CASE WHEN v_effective_rarity = 'tuyet_the' THEN 0 ELSE LEAST(180, GREATEST(0, p_pity_tuyet_the)) END,
    GREATEST(0, p_cosmetic_silk)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE TABLE IF NOT EXISTS public.wanted_bounty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  offender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hunter_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  event_kind text NOT NULL CHECK (event_kind IN ('pk_robbery', 'level_a_capture', 'sat_khi_decay')),
  sat_khi_delta integer NOT NULL,
  stolen_contraband_silver bigint NOT NULL DEFAULT 0 CHECK (stolen_contraband_silver >= 0),
  confiscated_silver bigint NOT NULL DEFAULT 0 CHECK (confiscated_silver >= 0),
  fine_paid_silver bigint NOT NULL DEFAULT 0 CHECK (fine_paid_silver >= 0),
  prison_debuff_until timestamptz,
  zone_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.wanted_bounty_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY wanted_bounty_ledger_participant_read
  ON public.wanted_bounty_ledger FOR SELECT
  USING (auth.uid() = offender_user_id OR auth.uid() = hunter_user_id);

CREATE OR REPLACE FUNCTION public.settle_wanted_capture_level_a(
  p_offender_user_id uuid,
  p_confiscated_silver bigint,
  p_fine_paid_silver bigint,
  p_zone_id text,
  p_sat_khi_cleared integer
)
RETURNS TABLE (
  ok boolean,
  ledger_id uuid,
  prison_debuff_until timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_until timestamptz := now() + interval '300 seconds';
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::timestamptz;
    RETURN;
  END IF;

  INSERT INTO public.wanted_bounty_ledger (
    offender_user_id,
    hunter_user_id,
    event_kind,
    sat_khi_delta,
    stolen_contraband_silver,
    confiscated_silver,
    fine_paid_silver,
    prison_debuff_until,
    zone_id
  ) VALUES (
    p_offender_user_id,
    v_uid,
    'level_a_capture',
    -ABS(p_sat_khi_cleared),
    0,
    GREATEST(0, p_confiscated_silver),
    GREATEST(0, p_fine_paid_silver),
    v_until,
    p_zone_id
  )
  RETURNING id INTO v_id;

  RETURN QUERY SELECT true, v_id, v_until;
END;
$$;
