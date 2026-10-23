-- 022 / lane SEC / T040 — RPC exposure (PD D10-F1..F3).
--
-- Two separate leaks:
--
-- 1. `store_recent_aov_cents` and `store_suggested_gwp_threshold_cents` compute
--    revenue statistics. They were granted to anon + authenticated, so anyone
--    could read the shop's average order value. 20260914060000 already revoked
--    them; this file re-asserts the revoke idempotently so the guarantee does not
--    depend on one earlier migration surviving a replay.
--
-- 2. `has_role(_user_id, _role)` answered for ANY user id. An authenticated
--    user could probe whether another account is an admin — a role oracle, and
--    the input a targeted escalation needs. It now answers for someone else only
--    when the caller themselves holds a staff role; a caller may always ask
--    about themselves. The check is skipped whenever auth.uid() IS NULL, which
--    is service_role AND any anon caller (no JWT): the function then answers for
--    any user id. That is a known gap, recorded as an open finding for the owner
--    (Phase C review); this header describes the code as it is, not as intended.
--
-- Caller inventory (grep `has_role(`, migrations + src, 2026-10-22): 625 policy
-- uses and 234 TypeScript uses. 61 migration call sites pass an id other than
-- `auth.uid()` literally — every one of them passes an `_uid`/`_actor` variable
-- that is itself derived from `auth.uid()` inside a SECURITY DEFINER function
-- (e.g. 20260519083224:55, 20260702210938:79, 20260702214431:22). Those keep
-- working because the id equals the caller. The RLS policies all call
-- `has_role(auth.uid(), …)`, which is the self case.
--
-- "Staff" is expressed as "holds any role other than 'user'" instead of a list of
-- enum labels, so a future role (store_manager, competition_manager, …) is
-- covered without editing this function.
--
-- Forward-only. Idempotent. No data is read, written or dropped.

SET lock_timeout = '8s';

DO $$
BEGIN
  IF to_regprocedure('public.store_recent_aov_cents(integer)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.store_recent_aov_cents(integer) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.store_recent_aov_cents(integer) TO service_role;
  END IF;

  IF to_regprocedure('public.store_suggested_gwp_threshold_cents(integer)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.store_suggested_gwp_threshold_cents(integer) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.store_suggested_gwp_threshold_cents(integer) TO service_role;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
BEGIN
  -- Phase C (owner-approved): an anonymous caller (no JWT, role anon) never learns anyone's
  -- roles. has_role(auth.uid(), …) for anon is has_role(NULL, …) and stays false either way.
  -- Read the PostgREST role claim directly (what auth.role() reads) so this needs no extension.
  IF _caller IS NULL AND coalesce(
       nullif(current_setting('request.jwt.claim.role', true), ''),
       nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
       '') = 'anon' THEN
    RETURN false;
  END IF;
  -- A caller may ask about themselves; service_role may ask about anyone.
  IF _caller IS NOT NULL AND _user_id IS DISTINCT FROM _caller THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
       WHERE ur.user_id = _caller
         AND ur.role::text <> 'user'
    ) THEN
      -- Not staff: the answer is "no" without touching another user's roles.
      RETURN false;
    END IF;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.user_roles
     WHERE user_id = _user_id
       AND (
         role = _role
         OR (_role = 'admin'::public.app_role AND role = 'super_admin'::public.app_role)
       )
  );
END $$;

COMMENT ON FUNCTION public.has_role(uuid, public.app_role) IS
  'Role check. Answers for another user only when the caller holds a staff role; always answers for self; service_role is trusted.';

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO anon, authenticated, service_role;
