-- 2026-10-12 (Phase D v5, found live): migration 20260718033000 was never
-- applied to production (absent from supabase_migrations.schema_migrations).
-- Its owner-only read path `get_my_profile_sensitive_fields()` therefore did
-- not exist, and every caller (Edit profile, onboarding, data export,
-- notification settings, MCP get_my_profile_summary / contact status) failed.
-- Edit profile loaded gender + phone as blank and Save wrote the blanks back.
--
-- This restores ONLY the additive pieces the app depends on. The rest of
-- 20260718033000 (profiles column grants, analytics INSERT revokes, function
-- search_path pins) is superseded by 20260911055745 or needs its own review,
-- so it is deliberately not replayed here.
SET lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.get_my_profile_sensitive_fields()
RETURNS TABLE(
  gender text,
  phone text,
  phone_verified_at timestamptz,
  allow_ai_calls boolean,
  ai_call_trial_session_id uuid,
  arena_pro_trial_session_id uuid
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT
    p.gender::text,
    p.phone,
    p.phone_verified_at,
    p.allow_ai_calls,
    p.ai_call_trial_session_id,
    p.arena_pro_trial_session_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.get_my_profile_sensitive_fields() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile_sensitive_fields() TO authenticated;

-- A phone change always invalidates the old verification server-side, so a
-- new number can never inherit the previous number's verified timestamp.
CREATE OR REPLACE FUNCTION public.reset_phone_verification_on_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN
    NEW.phone_verified_at := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_reset_phone_verification ON public.profiles;
CREATE TRIGGER trg_profiles_reset_phone_verification
BEFORE UPDATE OF phone ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.reset_phone_verification_on_change();

REVOKE ALL ON FUNCTION public.reset_phone_verification_on_change() FROM PUBLIC, anon, authenticated;
