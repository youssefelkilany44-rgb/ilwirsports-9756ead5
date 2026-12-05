-- Migration: 20261205000000_r175_sec_auto_grant_referral_memberships_lockdown_v1.sql
-- Description: Lock down public.auto_grant_referral_memberships (Lovable Security
--   critical: "Some actions can reach other users' records").
--
-- Root cause (two layers):
--   1) GRANTS: the live database allows EXECUTE to `authenticated`
--      (verified via pg_proc.proacl: {postgres=X,service_role=X,authenticated=X}).
--      An early blanket grant (20260530191759: GRANT EXECUTE ON ALL FUNCTIONS IN
--      SCHEMA public TO authenticated) left this SECURITY DEFINER function
--      callable by any signed-in user.
--   2) VACUOUS GUARD: the in-body guard checks `current_user`, but inside a
--      SECURITY DEFINER function current_user is ALWAYS the function owner
--      (postgres), so `current_user NOT IN ('service_role','postgres',...)` is
--      permanently false and the guard never fires.
--
-- Impact: any signed-in user could call the function with chosen arguments and
-- insert active plus-tier rows into public.memberships (free paid benefits)
-- plus rows into public.admin_audit_log.
--
-- Fix (defense in depth):
--   1) REVOKE EXECUTE from PUBLIC/anon/authenticated; GRANT to service_role only.
--   2) Replace the vacuous current_user guard with one based on session_user
--      (distinguishes internal postgres/cron context from PostgREST
--      'authenticator') plus the request JWT role via auth.role().
--
-- Caller compatibility:
--   - pg_cron job 'ilwir-referral-membership-autogrant' runs as postgres:
--     session_user = 'postgres' -> allowed.
--   - PostgREST service_role calls: session_user = 'authenticator',
--     auth.role() = 'service_role' -> allowed.
--   - Signed-in users (authenticated): EXECUTE is revoked outright, and the
--     guard would also reject them (auth.role() = 'authenticated', not admin).

CREATE OR REPLACE FUNCTION public.auto_grant_referral_memberships(_top_n integer DEFAULT 3, _days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _ref_tag text := 'referral-top-' || to_char(now(), 'YYYY-MM');
  _granted int := 0;
  _skipped int := 0;
  _rec record;
  _has_active boolean;
BEGIN
  -- session_user is 'postgres' for internal/cron contexts and 'authenticator'
  -- for PostgREST requests; current_user is always the definer owner here and
  -- cannot distinguish callers. auth.role() reads the request JWT role.
  IF session_user <> 'postgres'
     AND auth.role() IS DISTINCT FROM 'service_role'
     AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  FOR _rec IN
    SELECT user_id
    FROM public.get_top_card_referrers(_days::text || 'd', _top_n)
    WHERE user_id IS NOT NULL
    LIMIT _top_n
  LOOP
    SELECT EXISTS(
      SELECT 1 FROM public.memberships
      WHERE user_id = _rec.user_id
        AND status = 'active'
        AND tier IN ('plus','pro','elite')
        AND (period_end IS NULL OR period_end > now())
    ) INTO _has_active;

    IF _has_active THEN
      _skipped := _skipped + 1;
      CONTINUE;
    END IF;

    INSERT INTO public.memberships(user_id, tier, status, period_start, period_end, provider, provider_ref, cancel_at_period_end)
    VALUES (_rec.user_id, 'plus', 'active', now(), now() + interval '30 days', 'manual', _ref_tag, true)
    ON CONFLICT (user_id, tier) DO NOTHING;

    IF FOUND THEN _granted := _granted + 1; ELSE _skipped := _skipped + 1; END IF;
  END LOOP;

  INSERT INTO public.admin_audit_log(actor_id, action, target_type, target_id, metadata)
  VALUES (NULL, 'referral_membership_autogrant', 'memberships', NULL,
          jsonb_build_object('ref_tag', _ref_tag, 'granted', _granted, 'skipped', _skipped, 'top_n', _top_n, 'days', _days, 'at', now()));

  RETURN jsonb_build_object('granted', _granted, 'skipped', _skipped, 'ref_tag', _ref_tag);
END
$function$;

-- Lock down execution: only the service role may call this function.
REVOKE EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.auto_grant_referral_memberships(integer, integer) TO service_role;
