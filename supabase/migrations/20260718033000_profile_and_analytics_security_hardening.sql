-- Restore a real profile column boundary after later blanket grants reopened
-- phone, gender and payout fields through the Data API.
REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM anon, authenticated;

GRANT SELECT (
  id, username, display_name, avatar_url, bio_public, city, created_at,
  display_tier, is_public, is_verified
) ON public.profiles TO anon;

GRANT SELECT (
  id, username, display_name, avatar_url, bio, bio_public, city, created_at,
  updated_at, display_tier, is_public, is_verified, onboarded, onboarded_at,
  can_organize, organizer_approved_at, verified_at, verified_by,
  verified_trigger, verification_celebrated_at, journey_dismissed_at,
  fit_pref, jersey_size, payout_bank_verified_at
) ON public.profiles TO authenticated;

GRANT INSERT (
  id, username, display_name, avatar_url, bio, bio_public, city, is_public,
  onboarded, onboarded_at, journey_dismissed_at, fit_pref, jersey_size,
  gender, phone, allow_ai_calls, ai_call_trial_session_id,
  arena_pro_trial_session_id
) ON public.profiles TO authenticated;

GRANT UPDATE (
  username, display_name, avatar_url, bio, bio_public, city, is_public,
  onboarded, onboarded_at, journey_dismissed_at, fit_pref, jersey_size,
  gender, phone, allow_ai_calls, ai_call_trial_session_id,
  arena_pro_trial_session_id, verification_celebrated_at
) ON public.profiles TO authenticated;

GRANT ALL ON public.profiles TO service_role;

-- Owner-only read path for fields intentionally absent from public profile
-- projections. SECURITY DEFINER is safe because the row key is auth.uid().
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
    p.gender,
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

-- A phone change always invalidates the old verification server-side. Clients
-- can edit their number but cannot grant themselves a verified timestamp.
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

-- These events are written by authenticated server paths. Removing client
-- INSERT prevents analytics poisoning while service_role remains available.
DROP POLICY IF EXISTS "auth insert scan analytics" ON public.payment_scan_analytics;
REVOKE INSERT ON public.payment_scan_analytics FROM anon, authenticated;

DROP POLICY IF EXISTS "banner_events_insert_all" ON public.store_banner_events;
REVOKE INSERT ON public.store_banner_events FROM anon, authenticated;

-- Pin every linter-reported function path. pgmq is explicit because the email
-- wrappers call that extension schema by name.
ALTER FUNCTION public.enqueue_email(text, jsonb)
  SET search_path = pg_catalog, public, pgmq;
ALTER FUNCTION public.read_email_batch(text, integer, integer)
  SET search_path = pg_catalog, public, pgmq;
ALTER FUNCTION public.delete_email(text, bigint)
  SET search_path = pg_catalog, public, pgmq;
ALTER FUNCTION public.move_to_dlq(text, text, bigint, jsonb)
  SET search_path = pg_catalog, public, pgmq;
ALTER FUNCTION public.tg_organizer_payouts_set_updated()
  SET search_path = pg_catalog, public;
ALTER FUNCTION public.tg_touch_updated_at()
  SET search_path = pg_catalog, public;
