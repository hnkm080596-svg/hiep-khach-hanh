-- Hardening migration for Supabase Testing Readiness:
-- 1) Revoke public/anon/authenticated execution on legacy v1 SECURITY DEFINER RPCs if migration #1 was applied.
-- 2) Include extensions schema in pull_outfit_gacha_v3 search_path so gen_random_bytes resolves on Supabase Hosted.

DO $$
DECLARE
  v_proc_args TEXT;
BEGIN
  FOR v_proc_args IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'checkpoint_character_save_cas',
        'purchase_consignment_listing',
        'record_outfit_gacha_pull',
        'settle_wanted_capture_level_a'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', v_proc_args);
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'pull_outfit_gacha_v3'
  ) THEN
    ALTER FUNCTION public.pull_outfit_gacha_v3(TEXT, INTEGER, TEXT)
      SET search_path = public, extensions;
  END IF;
END
$$;
