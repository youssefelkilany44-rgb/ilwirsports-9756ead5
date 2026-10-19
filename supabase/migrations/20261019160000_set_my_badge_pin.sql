-- ============================================================================
-- Phase C, review row R6 — badge pin write path.
--
-- Defect: setBadgePin updated public.user_achievements.pinned directly. The
-- table has only SELECT ("user_achievements read own") and INSERT ("user_
-- achievements insert own") policies (20260603053807), so the UPDATE matched
-- 0 rows and the server function still returned ok:true. The pin never saved.
--
-- Fix: a narrow SECURITY DEFINER RPC. It changes `pinned` and nothing else,
-- and only on the caller's own row (user_id = auth.uid()), so it can only pin
-- a badge the caller already holds. The 3-pin cap is still enforced by the
-- BEFORE UPDATE trigger user_achievements_pin_limit (20260613083731), which
-- runs for the definer too. No RLS policy is added, changed or dropped.
--
-- Forward-only and idempotent. Apply with lock_timeout 8 s. The owner applies
-- it; agents never apply migrations.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '8s';

CREATE OR REPLACE FUNCTION public.set_my_badge_pin(_code text, _pinned boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _uid uuid := auth.uid();
  _changed integer;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;
  IF _pinned IS NULL OR NULLIF(btrim(_code), '') IS NULL THEN
    RAISE EXCEPTION 'INVALID_BADGE' USING ERRCODE = '22023';
  END IF;

  -- The only column written is `pinned`. The WHERE clause is the authority:
  -- another user's code matches no row, and so does a badge not yet earned.
  UPDATE public.user_achievements AS ua
     SET pinned = _pinned
   WHERE ua.user_id = _uid
     AND ua.code = _code;
  GET DIAGNOSTICS _changed = ROW_COUNT;

  RETURN _changed > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_badge_pin(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_badge_pin(text, boolean) TO authenticated, service_role;

COMMENT ON FUNCTION public.set_my_badge_pin(text, boolean) IS
  'Pin or unpin one of the caller''s own earned badges. Writes only user_achievements.pinned. Returns false when the caller holds no such badge. The 3-pin cap is enforced by user_achievements_pin_limit.';

COMMIT;
